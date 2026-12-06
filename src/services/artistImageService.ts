import { Image } from 'expo-image';
import { dbOperations } from '@/database/operations';
import { storeArtistPhotoColor } from '@/services/artistColorService';

const FETCH_TIMEOUT_MS = 5000;
// Deezer allows 50 searches per 5 seconds. At most 8 artists at a time, and a search starts at
// most every 120 ms (about 8 a second), so a sync's own searches stay under it.
const MAX_IN_FLIGHT = 8;
const MIN_SEARCH_GAP_MS = 120;
// A photo download that hangs gives up its slot after this, so it can't hold up a sync.
const PHOTO_TIMEOUT_MS = 10000;
const IMAGE_SOURCE_VERSION = 'deezer-v1';

// Deezer's photo path for an artist without a photo: the MD5 of an empty string. A removed photo
// redirects there too, to the grey "no photo" image.
const NO_PHOTO_HASH = 'd41d8cd98f00b204e9800998ecf8427e';

/**
 * Fetches an artist thumbnail from the Deezer search API using the artist name.
 * Returns null if no match is found or the artist has no photo on Deezer, and undefined when the
 * search failed (no network, a timeout, an error status): then nothing is known, and nothing is
 * saved, so a later lookup searches again.
 */
async function fetchImageUrlFromDeezer(artistName: string): Promise<string | null | undefined> {
  const query = encodeURIComponent(artistName.trim());
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(`https://api.deezer.com/search/artist?q=${query}&limit=1`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return undefined;
    const data = await resp.json();
    // Deezer answers an error (its quota, say) with 200 and an `error` object: the search failed.
    if (data?.error) return undefined;
    const artist = data?.data?.[0];
    if (!artist) return null;
    // picture_medium is 250×250 — plenty for our circular avatars
    const url: string | undefined = artist.picture_medium;
    if (!url || url.includes('default') || url.includes(NO_PHOTO_HASH)) return null;
    return url;
  } catch {
    clearTimeout(timer);
    return undefined;
  }
}

// Rows, cards and screens can ask for the same artist at once: one Deezer search each.
const lookups = new Map<string, Promise<string | null>>();

/**
 * Returns the image URL for an artist, checking the SQLite cache first.
 * On first access, fetches from Deezer and persists the result.
 * Returns null if no image exists for this artist.
 */
export function getArtistImageUri(mbid: string): Promise<string | null> {
  const pending = lookups.get(mbid);
  if (pending) return pending;
  const lookup = lookUpArtistImageUri(mbid).finally(() => lookups.delete(mbid));
  lookups.set(mbid, lookup);
  return lookup;
}

async function lookUpArtistImageUri(mbid: string): Promise<string | null> {
  const artist = await dbOperations.getArtistByMbid(mbid);

  // A non-null string means already resolved ('' = tried, no image found).
  if (typeof artist?.imageUrl === 'string') {
    return artist.imageUrl || null;
  }

  // Not yet fetched — resolve via Deezer using the artist name.
  const name = artist?.name;
  if (!name) return null;

  const url = await fetchImageUrlFromDeezer(name);
  if (url === undefined) return null;
  await dbOperations.updateArtistImageUrl(mbid, url ?? '');
  return url;
}

/**
 * Forgets a photo link that now gives Deezer's grey "no photo" image (Deezer removed the photo),
 * so the next lookup searches again and finds the artist's current photo, if any.
 */
export function forgetArtistImageUri(mbid: string): Promise<void> {
  return dbOperations.clearArtistImageUrl(mbid);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// `work`, or `fallback` once `ms` pass; the timer is cleared as soon as either wins.
function withTimeout<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((r) => {
    timer = setTimeout(() => r(fallback), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * Runs `work` on each item, at most `limit` at a time, starting one at most every `gapMs`. A slot
 * takes the next item as soon as it is free, so one slow item doesn't hold the others back.
 */
async function forEachPaced<T>(
  items: readonly T[],
  limit: number,
  gapMs: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  let lastStart = -Infinity;
  // Starts queue up here, one after another, so two slots never start in the same gap.
  let starts = Promise.resolve();
  const waitForTurn = () => {
    starts = starts.then(async () => {
      const wait = lastStart + gapMs - Date.now();
      if (wait > 0) await sleep(wait);
      lastStart = Date.now();
    });
    return starts;
  };
  const slot = async () => {
    while (next < items.length) {
      const item = items[next++];
      await waitForTurn();
      await work(item).catch(() => {});
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, slot));
}

/**
 * Finds, downloads and colors the photos of the given artists: the Deezer link is stored, the
 * photo goes into the image cache and its color is stored, so the screens show them at once.
 * Calls onProgress with a running (done, total) count after each artist.
 */
export async function fetchAndStoreArtistImages(
  artists: Array<{ mbid: string; name: string }>,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  let done = 0;
  await forEachPaced(artists, MAX_IN_FLIGHT, MIN_SEARCH_GAP_MS, async ({ mbid, name }) => {
    try {
      const url = await fetchImageUrlFromDeezer(name);
      if (url !== undefined) await dbOperations.updateArtistImageUrl(mbid, url ?? '');
      if (url) {
        // Both are best effort: a screen fetches what is missing when it shows the photo.
        await Promise.all([
          withTimeout(
            Image.prefetch(url, 'disk').catch(() => false),
            PHOTO_TIMEOUT_MS,
            false,
          ),
          storeArtistPhotoColor(mbid, url),
        ]);
      }
    } finally {
      done++;
      onProgress?.(done, artists.length);
    }
  });
}

/**
 * Fetches images for any artists that don't have one yet or previously failed.
 * On first run after a source change, resets all existing images so they are
 * re-fetched from Deezer. Safe to fire-and-forget on app startup.
 */
export async function backfillMissingArtistImages(): Promise<void> {
  try {
    // One-time migration: clear images fetched from a previous source.
    const currentSource = await dbOperations.getMetadata('imageSource');
    if (currentSource !== IMAGE_SOURCE_VERSION) {
      await dbOperations.clearAllArtistImages();
      await dbOperations.upsertMetadata('imageSource', IMAGE_SOURCE_VERSION);
    }

    const artists = await dbOperations.getArtistsWithoutImages();
    if (artists.length > 0) {
      await fetchAndStoreArtistImages(artists);
    }
  } catch {
    // silently ignore — best-effort background task
  }
}

/**
 * Resets all stored image URLs so they will be re-fetched on next access.
 */
export async function clearArtistImageCache(): Promise<void> {
  await dbOperations.clearAllArtistImages();
  await dbOperations.upsertMetadata('imageSource', '');
}
