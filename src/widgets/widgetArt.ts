import { Directory, File } from 'expo-file-system';
import { Observe } from 'expo-observe';
import { widgetsDirectory } from 'expo-widgets';
import { dbOperations } from '@/database/operations';
import { storeArtistPhotoColor } from '@/services/artistColorService';
import { forgetArtistImageUri, getArtistImageUri } from '@/services/artistImageService';
import { deezerPhotoUrl } from '@/utils/deezerPhoto';
import { isPlaceholderPhoto } from '@/utils/photoColor';

// The widget is at most ~170 pt tall: 500 px is sharp at 3x without a big file.
const WIDGET_PHOTO_SIZE = 500;

/**
 * An artist's photo and its color, for the widget. Empty strings when there is none; `problem`
 * then says why (sent to Observe, see reportWidgetPhotos).
 */
export type WidgetArtistArt = { photo: string; color: string; problem?: string };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// The photo's URL in the file name: a new photo gets a new file, so the widget never shows the
// old one.
function photoFileName(mbid: string, imageUrl: string) {
  let hash = 0;
  for (const char of imageUrl) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return `artist-${mbid}-${(hash >>> 0).toString(36)}.jpg`;
}

/**
 * The artist's photo, saved where the widget can read it (the widget runtime can't download),
 * and its color. Best effort: no photo, a placeholder, no network or no color give empty strings.
 */
export function widgetArtistArt(mbid: string): Promise<WidgetArtistArt> {
  return artistArt(mbid, true);
}

async function artistArt(mbid: string, searchAgain: boolean): Promise<WidgetArtistArt> {
  // The step that failed, for the report: the photo is best effort, so a failure is silent here.
  let step = 'lookup';
  try {
    const imageUrl = await getArtistImageUri(mbid);
    if (!imageUrl) return { photo: '', color: '', problem: 'none: no photo found' };
    step = 'color';
    await storeArtistPhotoColor(mbid, imageUrl);
    const color = (await dbOperations.getArtistImageColor(mbid)) ?? '';
    step = 'file';
    const file = new File(widgetsDirectory, photoFileName(mbid, imageUrl));
    if (!file.exists) {
      step = 'download';
      await File.downloadFileAsync(deezerPhotoUrl(imageUrl, WIDGET_PHOTO_SIZE), file, {
        idempotent: true,
      });
      // Deezer sends its grey "no photo" image for some artists, and now and then for an artist
      // that has a photo. The widget shows no photo then; the next update tries again. A file
      // that can't be read goes too, or it would "exist" from then on.
      step = 'check';
      let keep = false;
      let placeholder = false;
      let problem = `placeholder: ${imageUrl}`;
      try {
        placeholder = isPlaceholderPhoto(new Uint8Array(await file.arrayBuffer()));
        keep = !placeholder;
      } catch (error) {
        // Not a readable JPEG: deleted below.
        problem = `unreadable: ${message(error)}`;
      }
      if (!keep) {
        file.delete();
        // A grey image: the link may be dead (Deezer removed the photo). Forget it and search
        // Deezer again, once. When the photo was fine and Deezer only sent grey this once, the
        // search finds the same link.
        if (searchAgain && placeholder) {
          await forgetArtistImageUri(mbid).catch(() => {});
          const retried = await artistArt(mbid, false);
          // The report says it was a retry: a dead link, or Deezer's grey image this once.
          return retried.problem ? { ...retried, problem: `retried, ${retried.problem}` } : retried;
        }
        return { photo: '', color, problem };
      }
    }
    return { photo: file.uri, color };
  } catch (error) {
    return { photo: '', color: '', problem: `${step}: ${message(error)}` };
  }
}

/**
 * Tells Observe how many artists the widget got a photo for, and why the others got none: the
 * widget has no logs of its own, and a release build shows none. One event per update. A photo
 * the update saved but that is gone afterwards (deleted by the pruning) counts as missing too.
 */
export function reportWidgetPhotos(art: Map<string, WidgetArtistArt>) {
  try {
    const missing: string[] = [];
    for (const [mbid, { photo, problem }] of art) {
      if (!photo) missing.push(`${mbid} ${problem ?? 'unknown'}`);
      // The file name only: the folder is the same for all, and long.
      else if (!new File(photo).exists) missing.push(`${mbid} gone: ${photo.split('/').pop()}`);
    }
    Observe.logEvent('widget.photos', {
      body: missing.join('\n'),
      attributes: { artists: art.size, missing: missing.length },
    });
  } catch {
    // Only a report: it never stops the widget update.
  }
}

/**
 * Deletes the artist photos the widget no longer needs: artists that left its days (all of them
 * after Clear All Data), and an artist's old photo once a new one is saved. An artist whose photo
 * failed this time keeps the one it has.
 */
export function pruneWidgetPhotos(photos: Map<string, string>) {
  try {
    for (const item of new Directory(widgetsDirectory).list()) {
      if (!(item instanceof File) || !item.name.startsWith('artist-')) continue;
      // artist-<mbid>-<hash>.jpg; the hash (base 36) has no dash.
      const mbid = item.name.slice('artist-'.length, item.name.lastIndexOf('-'));
      const current = photos.get(mbid);
      // By file name, not URI: on a device, a file saved this update can be file:///private/var/…
      // while the listing says file:///var/… for the same file (iOS drops /private only for a
      // path that exists). Comparing URIs deleted every new photo right after its download.
      const currentName = current?.slice(current.lastIndexOf('/') + 1);
      if (current === undefined || (current !== '' && currentName !== item.name)) item.delete();
    }
  } catch {
    // An old photo left behind is harmless.
  }
}
