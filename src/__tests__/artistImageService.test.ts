import {
  fetchAndStoreArtistImages,
  forgetArtistImageUri,
  getArtistImageUri,
} from '@/services/artistImageService';
import { dbOperations } from '@/database/operations';

jest.mock('@/database/operations', () => ({
  dbOperations: {
    getArtistByMbid: jest.fn(),
    updateArtistImageUrl: jest.fn(),
    clearArtistImageUrl: jest.fn(),
  },
}));

const PHOTO = 'https://cdn-images.dzcdn.net/images/artist/abc/250x250-000000-80-0-0.jpg';

beforeEach(() => {
  jest.clearAllMocks();
  // Not looked up yet.
  (dbOperations.getArtistByMbid as jest.Mock).mockResolvedValue({ mbid: 'a', name: 'Lagwagon' });
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ data: [{ name: 'Lagwagon', picture_medium: PHOTO }] }),
  });
});

it('searches Deezer once when many rows ask for the same artist at once', async () => {
  const urls = await Promise.all([1, 2, 3].map(() => getArtistImageUri('a')));

  expect(urls).toEqual([PHOTO, PHOTO, PHOTO]);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(dbOperations.updateArtistImageUrl).toHaveBeenCalledTimes(1);
});

it('searches again on a later call', async () => {
  await getArtistImageUri('a');
  await getArtistImageUri('a');

  expect(global.fetch).toHaveBeenCalledTimes(2);
});

// A removed photo, or none: Deezer's path is then the MD5 of an empty string.
it('finds no photo when Deezer gives its empty photo', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      data: [
        {
          name: 'Lagwagon',
          picture_medium:
            'https://cdn-images.dzcdn.net/images/artist/d41d8cd98f00b204e9800998ecf8427e/250x250-000000-80-0-0.jpg',
        },
      ],
    }),
  });
  expect(await getArtistImageUri('a')).toBeNull();
  expect(dbOperations.updateArtistImageUrl).toHaveBeenCalledWith('a', '');
});

// A failed search tells nothing: saving "no photo" then would hide the artist's photo for good.
it.each([
  ['no network', () => Promise.reject(new TypeError('Network request failed'))],
  ['an error status', () => Promise.resolve({ ok: false, status: 429 })],
])('saves nothing when the search fails (%s), so it searches again later', async (_, fail) => {
  global.fetch = jest.fn(fail) as unknown as typeof fetch;
  expect(await getArtistImageUri('a')).toBeNull();
  expect(dbOperations.updateArtistImageUrl).not.toHaveBeenCalled();
});

it('forgets the saved photo of one artist', async () => {
  await forgetArtistImageUri('a');
  expect(dbOperations.clearArtistImageUrl).toHaveBeenCalledWith('a');
});

it('saves nothing for the artists whose search fails during a sync, and still counts them', async () => {
  global.fetch = jest.fn(() =>
    Promise.reject(new TypeError('Network request failed')),
  ) as unknown as typeof fetch;
  const progress = jest.fn();
  await fetchAndStoreArtistImages(
    [
      { mbid: 'a', name: 'Lagwagon' },
      { mbid: 'b', name: 'IDLES' },
    ],
    progress,
  );
  expect(dbOperations.updateArtistImageUrl).not.toHaveBeenCalled();
  expect(progress).toHaveBeenLastCalledWith(2, 2);
});
