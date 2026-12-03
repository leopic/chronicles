const mockFiles = new Map<string, boolean>(); // uri → exists
const mockDownloads: string[] = [];
const mockDeleted: string[] = [];
const mockSources = new Map<string, string>(); // uri → the URL it was downloaded from

jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    name: string;
    // new File(dir, name), or new File(uri) for a saved photo.
    constructor(dir: string, name = '') {
      this.uri = `${dir}${name}`;
      this.name = name || dir.slice(dir.lastIndexOf('/') + 1);
    }
    get exists() {
      return mockFiles.get(this.uri) ?? false;
    }
    delete() {
      mockDeleted.push(this.uri);
      mockFiles.delete(this.uri);
    }
    // The placeholder check below reads this: the URL it came from.
    async arrayBuffer() {
      return new TextEncoder().encode(mockSources.get(this.uri) ?? this.uri).buffer;
    }
    static downloadFileAsync = jest.fn(async (url: string, file: File) => {
      mockDownloads.push(url);
      mockFiles.set(file.uri, true);
      mockSources.set(file.uri, url);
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
jest.mock('expo-observe', () => ({ Observe: { logEvent: jest.fn() } }));
jest.mock('expo-widgets', () => ({ widgetsDirectory: 'file:///group/ExpoWidgets/' }));
jest.mock('@/services/artistImageService', () => ({
  getArtistImageUri: jest.fn(async (mbid: string) =>
    mbid === 'no-photo'
      ? null
      : `https://cdn-images.dzcdn.net/images/artist/${mbid}/250x250-000000-80-0-0.jpg`,
  ),
  forgetArtistImageUri: jest.fn(async () => {}),
}));
// The placeholder check reads the file's bytes: here, the URL it came from.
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
import { forgetArtistImageUri, getArtistImageUri } from '@/services/artistImageService';
import { Observe } from 'expo-observe';
import { pruneWidgetPhotos, reportWidgetPhotos, widgetArtistArt } from '@/widgets/widgetArt';

beforeEach(() => {
  mockFiles.clear();
  mockDownloads.length = 0;
  mockDeleted.length = 0;
  mockSources.clear();
  jest.mocked(Observe.logEvent).mockClear();
  jest.mocked(forgetArtistImageUri).mockClear();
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
  expect(await widgetArtistArt('no-photo')).toEqual({
    photo: '',
    color: '',
    problem: 'none: no photo found',
  });
  (File.downloadFileAsync as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  expect(await widgetArtistArt('abc')).toEqual({
    photo: '',
    color: '',
    problem: 'download: offline',
  });
});

it('gives no photo for a placeholder, and tries again next time', async () => {
  // Each call: the saved link, then the search again, both grey.
  expect(await widgetArtistArt('blank')).toEqual({
    photo: '',
    color: '#cc3300',
    problem:
      'retried, placeholder: https://cdn-images.dzcdn.net/images/artist/blank/250x250-000000-80-0-0.jpg',
  });
  expect(mockDeleted).toHaveLength(2);
  await widgetArtistArt('blank');
  expect(mockDownloads).toHaveLength(4);
});

// Deezer removed the photo: the saved link now gives the grey image, a new search the new photo.
it('forgets a dead photo link and saves the photo a new search finds', async () => {
  jest
    .mocked(getArtistImageUri)
    .mockResolvedValueOnce(
      'https://cdn-images.dzcdn.net/images/artist/blank/250x250-000000-80-0-0.jpg',
    );
  const art = await widgetArtistArt('abc');
  expect(forgetArtistImageUri).toHaveBeenCalledWith('abc');
  expect(art.photo).toMatch(/^file:\/\/\/group\/ExpoWidgets\/artist-abc-\w+\.jpg$/);
  expect(mockDownloads).toEqual([
    'https://cdn-images.dzcdn.net/images/artist/blank/500x500-000000-80-0-0.jpg',
    'https://cdn-images.dzcdn.net/images/artist/abc/500x500-000000-80-0-0.jpg',
  ]);
});

it("deletes a file it can't read, so the next update downloads it again", async () => {
  expect(await widgetArtistArt('broken')).toEqual({
    photo: '',
    color: '#cc3300',
    problem: 'unreadable: not a JPEG',
  });
  // Not a grey image: the link stays.
  expect(forgetArtistImageUri).not.toHaveBeenCalled();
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

  // On a device, a photo saved this update can be file:///private/var/… while the listing says
  // file:///var/…: the same file.
  it('keeps the photo it shows when its URI is written another way', () => {
    pruneWidgetPhotos(
      new Map([
        [a, `file:///private/group/ExpoWidgets/artist-${a}-new.jpg`],
        [b, `${dir}artist-${b}-1.jpg`],
        [c, `${dir}artist-${c}-1.jpg`],
      ]),
    );
    expect(mockDeleted).toEqual([`${dir}artist-${a}-old.jpg`]);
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

describe('the report to Observe', () => {
  it('says which artists got no photo, and why', async () => {
    (File.downloadFileAsync as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    const art = new Map([
      ['abc', await widgetArtistArt('abc')],
      ['def', await widgetArtistArt('def')],
      ['blank', await widgetArtistArt('blank')],
    ]);
    reportWidgetPhotos(art);
    expect(Observe.logEvent).toHaveBeenCalledWith('widget.photos', {
      body: [
        'abc download: offline',
        'blank retried, placeholder: https://cdn-images.dzcdn.net/images/artist/blank/250x250-000000-80-0-0.jpg',
      ].join('\n'),
      attributes: { artists: 3, missing: 2 },
    });
  });

  it('counts a saved photo that is gone again as missing', async () => {
    const art = await widgetArtistArt('abc');
    mockFiles.delete(art.photo);
    reportWidgetPhotos(new Map([['abc', art]]));
    expect(jest.mocked(Observe.logEvent).mock.calls[0][1]?.body).toBe(
      `abc gone: ${art.photo.split('/').pop()}`,
    );
  });

  // Then a photo that doesn't show is the widget's own problem, not a missing file.
  it('says so when every artist has its photo', async () => {
    reportWidgetPhotos(new Map([['abc', await widgetArtistArt('abc')]]));
    expect(Observe.logEvent).toHaveBeenCalledWith('widget.photos', {
      body: '',
      attributes: { artists: 1, missing: 0 },
    });
  });
});
