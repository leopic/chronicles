import { Directory, File } from 'expo-file-system';
import { widgetsDirectory } from 'expo-widgets';
import { dbOperations } from '@/database/operations';
import { storeArtistPhotoColor } from '@/services/artistColorService';
import { getArtistImageUri } from '@/services/artistImageService';
import { deezerPhotoUrl } from '@/utils/deezerPhoto';
import { isPlaceholderPhoto } from '@/utils/photoColor';

// The widget is at most ~170 pt tall: 500 px is sharp at 3x without a big file.
const WIDGET_PHOTO_SIZE = 500;

/** An artist's photo and its color, for the widget. Empty strings when there is none. */
export type WidgetArtistArt = { photo: string; color: string };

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
export async function widgetArtistArt(mbid: string): Promise<WidgetArtistArt> {
  try {
    const imageUrl = await getArtistImageUri(mbid);
    if (!imageUrl) return { photo: '', color: '' };
    await storeArtistPhotoColor(mbid, imageUrl);
    const color = (await dbOperations.getArtistImageColor(mbid)) ?? '';
    const file = new File(widgetsDirectory, photoFileName(mbid, imageUrl));
    if (!file.exists) {
      await File.downloadFileAsync(deezerPhotoUrl(imageUrl, WIDGET_PHOTO_SIZE), file, {
        idempotent: true,
      });
      // Deezer sends its grey "no photo" image for some artists, and now and then for an artist
      // that has a photo. The widget shows no photo then; the next update tries again. A file
      // that can't be read goes too, or it would "exist" from then on.
      let keep = false;
      try {
        keep = !isPlaceholderPhoto(new Uint8Array(await file.arrayBuffer()));
      } catch {
        // Not a readable JPEG: deleted below.
      }
      if (!keep) {
        file.delete();
        return { photo: '', color };
      }
    }
    return { photo: file.uri, color };
  } catch {
    return { photo: '', color: '' };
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
      if (current === undefined || (current !== '' && current !== item.uri)) item.delete();
    }
  } catch {
    // An old photo left behind is harmless.
  }
}
