const mockFiles = new Map<string, boolean>(); // uri → exists
const mockDownloads: string[] = [];
const mockDeleted: string[] = [];

jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    name: string;
    constructor(dir: string, name: string) {
      this.uri = `${dir}${name}`;
      this.name = name;
    }
    get exists() {
      return mockFiles.get(this.uri) ?? false;
    }
    delete() {
      mockDeleted.push(this.uri);
      mockFiles.delete(this.uri);
    }
    async arrayBuffer() {
      return new TextEncoder().encode(this.uri).buffer;
    }
    static downloadFileAsync = jest.fn(async (url: string, file: File) => {
      mockDownloads.push(url);
      mockFiles.set(file.uri, true);
      return file;
    });
  }
  class Directory {
    mockDir: string;
    constructor(mockDir: string) {
      this.mockDir = mockDir;
    }
    list() {
      return [...mockFiles.keys()].map(
        (uri) => new File(this.mockDir, uri.slice(this.mockDir.length)),
      );
    }
  }
  return { File, Directory };
});
jest.mock('expo-widgets', () => ({ widgetsDirectory: 'file:///group/ExpoWidgets/' }));
jest.mock('@/services/artistImageService', () => ({
  getArtistImageUri: jest.fn(async (mbid: string) =>
    mbid === 'no-photo'
      ? null
      : `https://cdn-images.dzcdn.net/images/artist/${mbid}/250x250-000000-80-0-0.jpg`,
  ),
}));
// The placeholder check reads the file's bytes: here, its URI.
jest.mock('@/utils/photoColor', () => ({
  isPlaceholderPhoto: (bytes: Uint8Array) => {
    const uri = new TextDecoder().decode(bytes);
    if (uri.includes('broken')) throw new Error('not a JPEG');
    return uri.includes('blank');
  },
}));
jest.mock('@/services/artistColorService', () => ({ storeArtistPhotoColor: jest.fn() }));
jest.mock('@/database/operations', () => ({
  dbOperations: { getArtistImageColor: jest.fn(async () => '#cc3300') },
}));

import { File } from 'expo-file-system';
import { pruneWidgetPhotos, widgetArtistArt } from '@/widgets/widgetArt';

beforeEach(() => {
  mockFiles.clear();
  mockDownloads.length = 0;
  mockDeleted.length = 0;
});

it('saves the photo where the widget reads it, at the widget size, once', async () => {
  const art = await widgetArtistArt('abc');
  expect(art.color).toBe('#cc3300');
  expect(art.photo).toMatch(/^file:\/\/\/group\/ExpoWidgets\/artist-abc-\w+\.jpg$/);
  expect(mockDownloads).toEqual([
    'https://cdn-images.dzcdn.net/images/artist/abc/500x500-000000-80-0-0.jpg',
  ]);

  expect(await widgetArtistArt('abc')).toEqual(art);
  expect(mockDownloads).toHaveLength(1);
});

it('gives no photo for an artist without one, or when the download fails', async () => {
  expect(await widgetArtistArt('no-photo')).toEqual({ photo: '', color: '' });
  (File.downloadFileAsync as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  expect(await widgetArtistArt('abc')).toEqual({ photo: '', color: '' });
});

it('gives no photo for a placeholder, and tries again next time', async () => {
  expect(await widgetArtistArt('blank')).toEqual({ photo: '', color: '#cc3300' });
  expect(mockDeleted).toHaveLength(1);
  await widgetArtistArt('blank');
  expect(mockDownloads).toHaveLength(2);
});

it("deletes a file it can't read, so the next update downloads it again", async () => {
  expect(await widgetArtistArt('broken')).toEqual({ photo: '', color: '#cc3300' });
  expect(mockDeleted).toHaveLength(1);
  await widgetArtistArt('broken');
  expect(mockDownloads).toHaveLength(2);
});

describe('pruning', () => {
  const dir = 'file:///group/ExpoWidgets/';
  const a = '11111111-1111-1111-1111-111111111111';
  const b = '22222222-2222-2222-2222-222222222222';
  // Not a UUID: the name, not a fixed length, says where the mbid ends.
  const c = 'short-mbid';
  beforeEach(() => {
    for (const name of [`artist-${a}-new.jpg`, `artist-${a}-old.jpg`, `artist-${b}-1.jpg`]) {
      mockFiles.set(`${dir}${name}`, true);
    }
    mockFiles.set(`${dir}artist-${c}-1.jpg`, true);
    mockFiles.set(`${dir}other.json`, true);
  });

  it("deletes an artist's old photo and the artists the widget no longer shows", () => {
    pruneWidgetPhotos(new Map([[a, `${dir}artist-${a}-new.jpg`]]));
    expect(mockDeleted.sort()).toEqual(
      [`${dir}artist-${a}-old.jpg`, `${dir}artist-${b}-1.jpg`, `${dir}artist-${c}-1.jpg`].sort(),
    );
  });

  // A failed download or lookup this time: the widget keeps the photo it has.
  it('keeps the photo of an artist whose download failed', () => {
    pruneWidgetPhotos(
      new Map([
        [b, ''],
        [c, `${dir}artist-${c}-1.jpg`],
      ]),
    );
    expect(mockDeleted).not.toContain(`${dir}artist-${b}-1.jpg`);
    expect(mockDeleted).not.toContain(`${dir}artist-${c}-1.jpg`);
  });
});
