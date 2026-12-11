import { Image } from 'expo-image';
import { Observe } from 'expo-observe';
import { dbOperations } from '@/database/operations';
import { storeArtistPhotoColor } from '@/services/artistColorService';
import { forEachPaced } from '@/utils/forEachPaced';

const FETCH_TIMEOUT_MS = 5000;
// Deezer allows 50 searches per 5 seconds. At most 8 artists at a time, and a search starts at
// most every 120 ms (about 8 a second), so a sync's own searches stay under it.
const MAX_IN_FLIGHT = 8;
const MIN_SEARCH_GAP_MS = 120;
// Deezer counts its quota over 5 seconds: after "Quota limit exceeded", a search waits that out
// and tries once more.
const QUOTA_RETRY_MS = 5000;
const DEEZER_QUOTA_ERROR = 4;
// A photo download that hangs gives up its slot after this, so it can't hold up a sync.
const PHOTO_TIMEOUT_MS = 10000;
// v2: the photo comes only from a hit with the artist's name (#381), so a photo saved by v1 can
// be another artist's and is searched again.
export const IMAGE_SOURCE_VERSION = 'deezer-v2';
// Hits to look through for the artist's name: the band Sleep is hit 12 for "Sleep". Of 73 names
// tried, 69 had their match in the first 10 and 71 in the first 15 or 25.
const SEARCH_LIMIT = 25;

// Deezer's photo path for an artist without a photo: the MD5 of an empty string. A removed photo
// redirects there too, to the grey "no photo" image.
const NO_PHOTO_HASH = 'd41d8cd98f00b204e9800998ecf8427e';

/**
 * The part of a name that tells two artists apart: no case, accents, spaces or punctuation, no
 * leading "The", and "&" and "+" read as "and". A name of only punctuation ("!!!") stays as it is.
 */
export function artistNameKey(name: string): string {
  const lower = name.trim().toLowerCase();
  // Deezer has "The Bridge City Sinners" for setlist.fm's "Bridge City Sinners". "The The" keeps
  // its "The", so it stays apart from "The".
  const key = lower
    .replace(/^the\s+(?!the$)/, '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[&+]/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, '');
  return key || lower;
}

type DeezerArtist = { name?: string; picture_medium?: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Every Deezer search waits its turn here, a sync's and a screen's alike: one start per gap keeps
// them under Deezer's quota together. A screen's own searches used to come on top of a sync's
// paced ones, and right after an update cleared every photo, Deezer refused some (#381).
let lastSearchStart = -Infinity;
// Quota answers so far, for the photo report: a pass reports the ones that came while it ran,
// from any search (a screen's too), and a refused retry counts again.
let quotaRefusals = 0;
let searchTurns = Promise.resolve();
function waitForSearchTurn(): Promise<void> {
  searchTurns = searchTurns.then(async () => {
    // Capped at the gap: a clock set back would otherwise hold every search for that long.
    const wait = Math.min(lastSearchStart + MIN_SEARCH_GAP_MS - Date.now(), MIN_SEARCH_GAP_MS);
    if (wait > 0) await sleep(wait);
    lastSearchStart = Date.now();
  });
  return searchTurns;
}

export function resetSearchPacingForTests(): void {
  lastSearchStart = -Infinity;
  searchTurns = Promise.resolve();
}

// A Deezer search's hits, or undefined when the search failed (no network, a timeout, an error
// status): then nothing is known.
async function searchDeezer<T>(
  path: string,
  query: string,
  retryOnQuota = true,
): Promise<T[] | undefined> {
  await waitForSearchTurn();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(
      `https://api.deezer.com/${path}?q=${encodeURIComponent(query)}&limit=${SEARCH_LIMIT}`,
      {
        signal: controller.signal,
      },
    );
    clearTimeout(timer);
    if (!resp.ok) return undefined;
    const data = await resp.json();
    // Deezer answers an error (its quota, say) with 200 and an `error` object: the search failed.
    if (data?.error) {
      if (data.error.code === DEEZER_QUOTA_ERROR) quotaRefusals++;
      if (!retryOnQuota || data.error.code !== DEEZER_QUOTA_ERROR) return undefined;
      await sleep(QUOTA_RETRY_MS);
      return searchDeezer<T>(path, query, false);
    }
    return data?.data ?? [];
  } catch {
    clearTimeout(timer);
    return undefined;
  }
}

function isUsablePhoto(photo: string | undefined): photo is string {
  return !!photo && !photo.includes('default') && !photo.includes(NO_PHOTO_HASH);
}

/**
 * Fetches an artist thumbnail from the Deezer search API using the artist name.
 * Returns null if no match is found or the artist has no photo on Deezer, and undefined when the
 * search failed (no network, a timeout, an error status): then nothing is known, and nothing is
 * saved, so a later lookup searches again.
 */
async function fetchImageUrlFromDeezer(artistName: string): Promise<string | null | undefined> {
  const hits = await searchDeezer<DeezerArtist>('search/artist', artistName.trim());
  if (!hits) return undefined;
  // The first hit can be another artist: "Godspeed You! Black Emperor" finds "Black Emperor"
  // first, and a user saw PJ Harvey's photo on Grinderman (#381). No photo beats a wrong one.
  const key = artistNameKey(artistName);
  // Deezer can list one name twice, the first without a photo: take the first that has one.
  // picture_medium is 250×250 — plenty for our circular avatars
  const url = hits
    .filter((hit) => typeof hit.name === 'string' && artistNameKey(hit.name) === key)
    .map((hit) => hit.picture_medium)
    .find(isUsablePhoto);
  return url ?? null;
}

/**
 * Finds the artist's photo through a song they played. Deezer's search for "<artist> <song>"
 * finds artists its name search misses (the band Sleep, by "Dragonaut"), and a track with both
 * the artist's name and the song's title is that artist, not another act with the same name.
 * Returns null or undefined as fetchImageUrlFromDeezer does.
 */
async function fetchImageUrlBySong(
  artistName: string,
  song: string,
): Promise<string | null | undefined> {
  const hits = await searchDeezer<{ title?: string; artist?: DeezerArtist }>(
    'search',
    `${artistName.trim()} ${song.trim()}`,
  );
  if (!hits) return undefined;
  const artistKey = artistNameKey(artistName);
  const songKey = artistNameKey(song);
  const url = hits
    .filter(
      (hit) =>
        typeof hit.title === 'string' &&
        // A live or remastered take keeps the title first: "Dragonaut (Live)".
        artistNameKey(hit.title).startsWith(songKey) &&
        typeof hit.artist?.name === 'string' &&
        artistNameKey(hit.artist.name) === artistKey,
    )
    .map((hit) => hit.artist?.picture_medium)
    .find(isUsablePhoto);
  return url ?? null;
}

// With no photo by name, the song search, if the user saw the artist play a song of their own.
async function fetchImageUrlBySignatureSong(
  mbid: string,
  name: string,
): Promise<string | null | undefined> {
  const song = await dbOperations.getArtistSignatureSong(mbid);
  return song ? fetchImageUrlBySong(name, song) : null;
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

  const byName = await fetchImageUrlFromDeezer(name);
  const url = byName === null ? await fetchImageUrlBySignatureSong(mbid, name) : byName;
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

// `work`, or `fallback` once `ms` pass; the timer is cleared as soon as either wins.
function withTimeout<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((r) => {
    timer = setTimeout(() => r(fallback), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

type PhotoPassSource = 'sync' | 'backfill';

/**
 * Tells Observe how a photo pass went and how many of the library's artists still have no photo,
 * so blank photos show up in the dashboard, not only in a tester's report (#381). One event per
 * pass. The body lists the artists left without a photo by MusicBrainz id, not by name.
 */
function startPhotoReport(source: PhotoPassSource, searched: number) {
  const quotaBefore = quotaRefusals;
  const counts = { byName: 0, bySong: 0, noPhoto: 0, failed: 0 };
  const blank: string[] = [];
  return {
    count(mbid: string, url: string | null | undefined, by: 'name' | 'song') {
      if (url === undefined) {
        counts.failed++;
        blank.push(`${mbid} failed`);
      } else if (url === null) {
        counts.noPhoto++;
        blank.push(`${mbid} no match`);
      } else if (by === 'name') counts.byName++;
      else counts.bySong++;
    },
    // An artist whose work threw (its song lookup, say) lands in no count, so the counts can add
    // up to less than `searched`.
    async send() {
      try {
        const library = await dbOperations.getArtistPhotoCounts();
        Observe.logEvent('artist.photos', {
          // At most 100 lines: a first sync can search hundreds of artists.
          body: blank.slice(0, 100).join('\n'),
          attributes: {
            source,
            searched,
            ...counts,
            quotaRefusals: quotaRefusals - quotaBefore,
            libraryWithPhoto: library.withPhoto,
            libraryNoPhoto: library.noPhoto,
            libraryNotLooked: library.notLooked,
          },
        });
      } catch {
        // Only a report: it never stops a sync.
      }
    },
  };
}

/**
 * Finds, downloads and colors the photos of the given artists: the Deezer link is stored, the
 * photo goes into the image cache and its color is stored, so the screens show them at once.
 * Calls onProgress with a running (done, total) count after each artist; an artist found by a
 * song counts once its song search ends.
 */
export async function fetchAndStoreArtistImages(
  artists: Array<{ mbid: string; name: string }>,
  onProgress?: (done: number, total: number) => void,
  source: PhotoPassSource = 'sync',
): Promise<void> {
  let done = 0;
  const report = startPhotoReport(source, artists.length);
  const progress = () => {
    done++;
    onProgress?.(done, artists.length);
  };
  const store = async (mbid: string, url: string | null | undefined, by: 'name' | 'song') => {
    report.count(mbid, url, by);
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
  };
  // The song searches run after the name searches, paced the same way: one paced pass for both
  // would start two searches per artist and could go over Deezer's limit.
  const bySong: Array<{ mbid: string; name: string; song: string }> = [];
  await forEachPaced(artists, MAX_IN_FLIGHT, MIN_SEARCH_GAP_MS, async ({ mbid, name }) => {
    let deferred = false;
    try {
      const url = await fetchImageUrlFromDeezer(name);
      if (url === null) {
        const song = await dbOperations.getArtistSignatureSong(mbid);
        if (song) {
          deferred = true;
          bySong.push({ mbid, name, song });
          return;
        }
      }
      await store(mbid, url, 'name');
    } finally {
      if (!deferred) progress();
    }
  });
  await forEachPaced(bySong, MAX_IN_FLIGHT, MIN_SEARCH_GAP_MS, async ({ mbid, name, song }) => {
    try {
      await store(mbid, await fetchImageUrlBySong(name, song), 'song');
    } finally {
      progress();
    }
  });
  await report.send();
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
      await fetchAndStoreArtistImages(artists, undefined, 'backfill');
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
