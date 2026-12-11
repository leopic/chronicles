import {
  artistNameKey,
  backfillMissingArtistImages,
  fetchAndStoreArtistImages,
  IMAGE_SOURCE_VERSION,
  forgetArtistImageUri,
  getArtistImageUri,
  resetSearchPacingForTests,
} from '@/services/artistImageService';
import { dbOperations } from '@/database/operations';
import { storeArtistPhotoColor } from '@/services/artistColorService';
import { Image } from 'expo-image';
import { Observe } from 'expo-observe';

jest.mock('expo-image', () => ({ Image: { prefetch: jest.fn().mockResolvedValue(true) } }));
jest.mock('expo-observe', () => ({ Observe: { logEvent: jest.fn() } }));
jest.mock('@/services/artistColorService', () => ({
  storeArtistPhotoColor: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/database/operations', () => ({
  dbOperations: {
    getArtistByMbid: jest.fn(),
    updateArtistImageUrl: jest.fn(),
    clearArtistImageUrl: jest.fn(),
    getMetadata: jest.fn(),
    upsertMetadata: jest.fn(),
    clearAllArtistImages: jest.fn(),
    getArtistsWithoutImages: jest.fn().mockResolvedValue([]),
    getArtistSignatureSong: jest.fn(),
    getArtistPhotoCounts: jest.fn(),
  },
}));

const PHOTO = 'https://cdn-images.dzcdn.net/images/artist/abc/250x250-000000-80-0-0.jpg';

beforeEach(() => {
  jest.clearAllMocks();
  resetSearchPacingForTests();
  // Not looked up yet.
  (dbOperations.getArtistByMbid as jest.Mock).mockResolvedValue({ mbid: 'a', name: 'Lagwagon' });
  (dbOperations.getArtistSignatureSong as jest.Mock).mockResolvedValue(null);
  (dbOperations.getArtistPhotoCounts as jest.Mock).mockResolvedValue({
    withPhoto: 40,
    noPhoto: 2,
    notLooked: 1,
  });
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
it.each<[string, () => Promise<unknown>]>([
  ['no network', () => Promise.reject(new TypeError('Network request failed'))],
  ['an error status', () => Promise.resolve({ ok: false, status: 429 })],
  // Deezer's quota answer: 200, with an error object and no artists.
  [
    'an error from Deezer',
    () =>
      Promise.resolve({
        ok: true,
        json: async () => ({
          error: { type: 'Exception', message: 'Quota limit exceeded', code: 4 },
        }),
      }),
  ],
])('saves nothing when the search fails (%s), so it searches again later', async (_, fail) => {
  global.fetch = jest.fn(fail) as unknown as typeof fetch;
  // Fake timers: a quota answer waits 5 s before its one retry.
  jest.useFakeTimers();
  try {
    const lookup = getArtistImageUri('a');
    await jest.advanceTimersByTimeAsync(10000);
    expect(await lookup).toBeNull();
  } finally {
    jest.useRealTimers();
  }
  expect(dbOperations.updateArtistImageUrl).not.toHaveBeenCalled();
});

describe("Deezer's quota", () => {
  const QUOTA = {
    ok: true,
    json: async () => ({ error: { type: 'Exception', message: 'Quota limit exceeded', code: 4 } }),
  };
  const FOUND = {
    ok: true,
    json: async () => ({ data: [{ name: 'Lagwagon', picture_medium: PHOTO }] }),
  };
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('waits out the quota and searches once more', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce(QUOTA).mockResolvedValueOnce(FOUND);
    const lookup = getArtistImageUri('a');
    await jest.advanceTimersByTimeAsync(4900);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(200);
    expect(await lookup).toBe(PHOTO);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('gives up after one retry and saves nothing', async () => {
    global.fetch = jest.fn().mockResolvedValue(QUOTA);
    const lookup = getArtistImageUri('a');
    await jest.advanceTimersByTimeAsync(20000);
    expect(await lookup).toBeNull();
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(dbOperations.updateArtistImageUrl).not.toHaveBeenCalled();
  });

  // Right after an update cleared every photo, the screens' searches came on top of the sync's
  // paced ones and went over Deezer's quota (#381).
  it('waits no longer than the gap when the clock is set back', async () => {
    global.fetch = jest.fn().mockResolvedValue(FOUND);
    await getArtistImageUri('a');
    jest.setSystemTime(Date.now() - 60 * 60 * 1000);
    const next = getArtistImageUri('b');
    await jest.advanceTimersByTimeAsync(200);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    await next;
  });

  it("paces a screen's searches together with a sync's", async () => {
    const starts: number[] = [];
    global.fetch = jest.fn(async () => {
      starts.push(Date.now());
      return FOUND;
    }) as unknown as typeof fetch;
    (dbOperations.getArtistByMbid as jest.Mock).mockImplementation(async (mbid: string) => ({
      mbid,
      name: 'Lagwagon',
    }));
    const sync = fetchAndStoreArtistImages(artistsNamed(4));
    const screens = Promise.all(['s1', 's2', 's3'].map((mbid) => getArtistImageUri(mbid)));
    await jest.advanceTimersByTimeAsync(5000);
    await Promise.all([sync, screens]);
    expect(starts).toHaveLength(7);
    const gaps = starts.slice(1).map((start, i) => start - starts[i]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(120);
  });
});

// Deezer's first hit can be another artist (#381).
it("takes the photo of the hit with the artist's name, not the first hit", async () => {
  (dbOperations.getArtistByMbid as jest.Mock).mockResolvedValue({ mbid: 'a', name: 'Grinderman' });
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      data: [
        { name: 'PJ Harvey', picture_medium: 'https://cdn.example/pj.jpg' },
        { name: 'Grinderman', picture_medium: PHOTO },
      ],
    }),
  });
  expect(await getArtistImageUri('a')).toBe(PHOTO);
  expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('limit=25'), expect.anything());
});

it('takes the next hit with the same name when the first has no photo', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      data: [
        {
          name: 'Lagwagon',
          picture_medium:
            'https://cdn-images.dzcdn.net/images/artist/d41d8cd98f00b204e9800998ecf8427e/250x250-000000-80-0-0.jpg',
        },
        { name: 'Lagwagon', picture_medium: PHOTO },
      ],
    }),
  });
  expect(await getArtistImageUri('a')).toBe(PHOTO);
});

it("finds no photo when no hit has the artist's name", async () => {
  (dbOperations.getArtistByMbid as jest.Mock).mockResolvedValue({
    mbid: 'a',
    name: 'Godspeed You! Black Emperor',
  });
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ data: [{ name: 'Black Emperor', picture_medium: PHOTO }] }),
  });
  expect(await getArtistImageUri('a')).toBeNull();
  expect(dbOperations.updateArtistImageUrl).toHaveBeenCalledWith('a', '');
});

it.each([
  ['Håkan Hellström', 'Hakan Hellstrom'],
  ['Hannah Storm', 'Hannah storm'],
  ['Florence + the Machine', 'Florence and The Machine'],
  ['Simon & Garfunkel', 'Simon and Garfunkel'],
  ["Guns N' Roses", 'Guns N Roses'],
  [' AC/DC ', 'ACDC'],
  ['The Strokes', 'Strokes'],
  ['Bridge City Sinners', 'The Bridge City Sinners'],
  ['КИНО', 'кино'],
  ['ＹＯＡＳＯＢＩ', 'YOASOBI'],
])('reads %j and %j as the same artist', (a, b) => {
  expect(artistNameKey(a)).toBe(artistNameKey(b));
});

it.each([
  ['Godspeed You! Black Emperor', 'Black Emperor'],
  ['Grinderman', 'PJ Harvey'],
  ['!!!', '!!'],
  ['ずっと真夜中でいいのに。', 'ずっと真夜中'],
  ['The The', 'The'],
])('reads %j and %j as different artists', (a, b) => {
  expect(artistNameKey(a)).not.toBe(artistNameKey(b));
});

// Photos saved before the name check can be another artist's (#381): search them all again.
it('clears the photos saved before the name check, once', async () => {
  (dbOperations.getMetadata as jest.Mock).mockResolvedValue('deezer-v1');
  await backfillMissingArtistImages();
  expect(dbOperations.clearAllArtistImages).toHaveBeenCalledTimes(1);
  expect(dbOperations.upsertMetadata).toHaveBeenCalledWith('imageSource', 'deezer-v2');
  expect(IMAGE_SOURCE_VERSION).toBe('deezer-v2');

  jest.clearAllMocks();
  (dbOperations.getMetadata as jest.Mock).mockResolvedValue('deezer-v2');
  (dbOperations.getArtistsWithoutImages as jest.Mock).mockResolvedValue([]);
  await backfillMissingArtistImages();
  expect(dbOperations.clearAllArtistImages).not.toHaveBeenCalled();
});

describe('by a song the artist played', () => {
  const SONG_PHOTO = 'https://cdn-images.dzcdn.net/images/artist/sleep/250x250-000000-80-0-0.jpg';
  const track = (title: string, artist: string, photo = SONG_PHOTO) => ({
    title,
    artist: { name: artist, picture_medium: photo },
  });
  // The name search finds no "Sleep"; the song search answers with `tracks`.
  const deezer = (tracks: unknown[] | 'fail') =>
    (global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/search/artist')) {
        return {
          ok: true,
          json: async () => ({ data: [{ name: 'Lana Del Rey', picture_medium: PHOTO }] }),
        };
      }
      if (tracks === 'fail') throw new TypeError('Network request failed');
      return { ok: true, json: async () => ({ data: tracks }) };
    }) as unknown as typeof fetch);

  beforeEach(() => {
    (dbOperations.getArtistByMbid as jest.Mock).mockResolvedValue({ mbid: 'a', name: 'Sleep' });
    (dbOperations.getArtistSignatureSong as jest.Mock).mockResolvedValue('Dragonaut');
  });

  it("takes the photo of the track's artist when both the name and the title match", async () => {
    deezer([track('Dragonaut (Live)', 'Sleep')]);
    expect(await getArtistImageUri('a')).toBe(SONG_PHOTO);
    expect(dbOperations.getArtistSignatureSong).toHaveBeenCalledWith('a');
    expect((global.fetch as jest.Mock).mock.calls[1][0]).toContain(
      `/search?q=${encodeURIComponent('Sleep Dragonaut')}`,
    );
    expect(dbOperations.updateArtistImageUrl).toHaveBeenCalledWith('a', SONG_PHOTO);
  });

  it.each([
    ['another artist plays the song', [track('Dragonaut', 'Sleep Token')]],
    ['the artist, but another song', [track('Aquarian', 'Sleep')]],
    [
      'the artist has no photo',
      [track('Dragonaut', 'Sleep', 'https://cdn.example/d41d8cd98f00b204e9800998ecf8427e/x.jpg')],
    ],
  ])('finds no photo when %s', async (_, tracks) => {
    deezer(tracks);
    expect(await getArtistImageUri('a')).toBeNull();
    expect(dbOperations.updateArtistImageUrl).toHaveBeenCalledWith('a', '');
  });

  it('searches no song when the user saw the artist play none of their own', async () => {
    (dbOperations.getArtistSignatureSong as jest.Mock).mockResolvedValue(null);
    deezer([track('Dragonaut', 'Sleep')]);
    expect(await getArtistImageUri('a')).toBeNull();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('saves nothing when the song search of a sync fails, and still counts the artist', async () => {
    deezer('fail');
    const progress: number[] = [];
    await fetchAndStoreArtistImages([{ mbid: 'a', name: 'Sleep' }], (done) => progress.push(done));
    expect(dbOperations.updateArtistImageUrl).not.toHaveBeenCalled();
    expect(progress).toEqual([1]);
  });

  it('saves nothing when the song search fails, so it searches again later', async () => {
    deezer('fail');
    expect(await getArtistImageUri('a')).toBeNull();
    expect(dbOperations.updateArtistImageUrl).not.toHaveBeenCalled();
  });

  // Two searches in one paced pass would start two per artist and could go over Deezer's limit.
  it('runs the song searches of a sync after all its name searches, and counts each artist once', async () => {
    deezer([track('Dragonaut', 'Sleep')]);
    const progress: number[] = [];
    await fetchAndStoreArtistImages(
      [
        { mbid: 'a', name: 'Sleep' },
        { mbid: 'b', name: 'Sleep' },
      ],
      (done) => progress.push(done),
    );
    const kinds = (global.fetch as jest.Mock).mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes('/search'))
      .map((url) => (url.includes('/search/artist') ? 'name' : 'song'));
    expect(kinds).toEqual(['name', 'name', 'song', 'song']);
    expect(progress).toEqual([1, 2]);
    expect(dbOperations.updateArtistImageUrl).toHaveBeenCalledWith('a', SONG_PHOTO);
    expect(dbOperations.updateArtistImageUrl).toHaveBeenCalledWith('b', SONG_PHOTO);
  });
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

const artistsNamed = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ mbid: `m${i}`, name: `Band ${i}` }));

it('downloads each found photo and stores its color during a sync', async () => {
  await fetchAndStoreArtistImages([{ mbid: 'a', name: 'Lagwagon' }]);

  expect(dbOperations.updateArtistImageUrl).toHaveBeenCalledWith('a', PHOTO);
  expect(Image.prefetch).toHaveBeenCalledWith(PHOTO, 'disk');
  expect(storeArtistPhotoColor).toHaveBeenCalledWith('a', PHOTO);
});

it('still counts an artist whose photo download fails', async () => {
  (Image.prefetch as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  const progress = jest.fn();
  await fetchAndStoreArtistImages([{ mbid: 'a', name: 'Lagwagon' }], progress);
  expect(progress).toHaveBeenLastCalledWith(1, 1);
});

describe('pacing', () => {
  // Fake timers drive Date.now too, so the pacing is exact and the tests don't race the clock.
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const searchTaking = (ms: number) =>
    jest.fn(async () => {
      await new Promise((r) => setTimeout(r, ms));
      return { ok: true, json: async () => ({ data: [] }) };
    }) as unknown as typeof fetch;

  it('searches at most 8 artists at a time', async () => {
    let running = 0;
    let mostRunning = 0;
    const slow = searchTaking(5000);
    global.fetch = jest.fn(async (...args: Parameters<typeof fetch>) => {
      running++;
      mostRunning = Math.max(mostRunning, running);
      try {
        return await slow(...args);
      } finally {
        running--;
      }
    }) as unknown as typeof fetch;

    const sync = fetchAndStoreArtistImages(artistsNamed(12));
    await jest.advanceTimersByTimeAsync(20000);
    await sync;

    expect(global.fetch).toHaveBeenCalledTimes(12);
    // Searches outlast 8 starts, so the limit, not the gap, is what holds them at 8.
    expect(mostRunning).toBe(8);
  });

  it('starts a search at most every 120 ms', async () => {
    const starts: number[] = [];
    const quick = searchTaking(10);
    global.fetch = jest.fn((...args: Parameters<typeof fetch>) => {
      starts.push(Date.now());
      return quick(...args);
    }) as unknown as typeof fetch;

    const sync = fetchAndStoreArtistImages(artistsNamed(5));
    await jest.advanceTimersByTimeAsync(2000);
    await sync;

    const gaps = starts.slice(1).map((at, i) => at - starts[i]);
    expect(gaps).toEqual([120, 120, 120, 120]);
  });

  it('keeps going past a slow search instead of waiting for it', async () => {
    let releaseSlow: () => void = () => {};
    global.fetch = jest.fn((url: string) =>
      url.includes('Slow')
        ? new Promise((r) => {
            releaseSlow = () => r({ ok: true, json: async () => ({ data: [] }) });
          })
        : Promise.resolve({ ok: true, json: async () => ({ data: [] }) }),
    ) as unknown as typeof fetch;
    const progress = jest.fn();

    const sync = fetchAndStoreArtistImages(
      [{ mbid: 's', name: 'Slow' }, ...artistsNamed(10)],
      progress,
    );
    // The other 10 finish while the slow one still runs; in batches of 8, 3 would wait for it.
    await jest.advanceTimersByTimeAsync(3000);
    expect(progress).toHaveBeenLastCalledWith(10, 11);

    releaseSlow();
    await jest.advanceTimersByTimeAsync(0);
    await sync;
    expect(progress).toHaveBeenLastCalledWith(11, 11);
  });

  it('gives up on a photo download that hangs, so the sync still ends', async () => {
    (Image.prefetch as jest.Mock).mockReturnValueOnce(new Promise(() => {}));
    const progress = jest.fn();

    const sync = fetchAndStoreArtistImages([{ mbid: 'a', name: 'Lagwagon' }], progress);
    await jest.advanceTimersByTimeAsync(10000);
    await sync;

    expect(Image.prefetch).toHaveBeenCalledWith(PHOTO, 'disk');
    expect(progress).toHaveBeenLastCalledWith(1, 1);
  });
});

// Blank photos show up in the Observe dashboard, not only in a tester's report (#381).
describe('the Observe report', () => {
  const answers: Record<string, unknown> = {
    Lagwagon: { data: [{ name: 'Lagwagon', picture_medium: PHOTO }] },
    Sleep: { data: [{ name: 'Lana Del Rey', picture_medium: PHOTO }] },
    Water: { data: [] },
  };
  beforeEach(() => {
    global.fetch = jest.fn(async (url: string) => {
      const q = new URL(url).searchParams.get('q') ?? '';
      if (q === 'Broken') throw new TypeError('Network request failed');
      if (url.includes('/search/artist')) return { ok: true, json: async () => answers[q] };
      // The song search, for Sleep.
      return {
        ok: true,
        json: async () => ({
          data: [{ title: 'Dragonaut', artist: { name: 'Sleep', picture_medium: PHOTO } }],
        }),
      };
    }) as unknown as typeof fetch;
    (dbOperations.getArtistSignatureSong as jest.Mock).mockImplementation(async (mbid: string) =>
      mbid === 'sleep' ? 'Dragonaut' : null,
    );
  });

  const ARTISTS = [
    { mbid: 'lagwagon', name: 'Lagwagon' },
    { mbid: 'sleep', name: 'Sleep' },
    { mbid: 'water', name: 'Water' },
    { mbid: 'broken', name: 'Broken' },
  ];

  it('sends one event per sync, with how each artist went and the library totals', async () => {
    await fetchAndStoreArtistImages(ARTISTS);
    expect(Observe.logEvent).toHaveBeenCalledTimes(1);
    expect(Observe.logEvent).toHaveBeenCalledWith('artist.photos', {
      body: 'water no match\nbroken failed',
      attributes: {
        source: 'sync',
        searched: 4,
        byName: 1,
        bySong: 1,
        noPhoto: 1,
        failed: 1,
        quotaRefusals: 0,
        libraryWithPhoto: 40,
        libraryNoPhoto: 2,
        libraryNotLooked: 1,
      },
    });
  });

  it('lists at most 100 blank artists in the body', async () => {
    jest.useFakeTimers();
    try {
      const sync = fetchAndStoreArtistImages(
        Array.from({ length: 150 }, (_, i) => ({ mbid: `w${i}`, name: 'Water' })),
      );
      await jest.advanceTimersByTimeAsync(60000);
      await sync;
    } finally {
      jest.useRealTimers();
    }
    const [, event] = (Observe.logEvent as jest.Mock).mock.calls[0];
    expect(event.body.split('\n')).toHaveLength(100);
    expect(event.attributes).toEqual(expect.objectContaining({ searched: 150, noPhoto: 150 }));
  });

  it('tags the start-up search as the backfill', async () => {
    (dbOperations.getMetadata as jest.Mock).mockResolvedValue(IMAGE_SOURCE_VERSION);
    (dbOperations.getArtistsWithoutImages as jest.Mock).mockResolvedValue(ARTISTS.slice(0, 1));
    await backfillMissingArtistImages();
    expect(Observe.logEvent).toHaveBeenCalledWith(
      'artist.photos',
      expect.objectContaining({ attributes: expect.objectContaining({ source: 'backfill' }) }),
    );
  });

  it("counts Deezer's quota answers, also the ones a retry got past", async () => {
    jest.useFakeTimers();
    try {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ error: { message: 'Quota limit exceeded', code: 4 } }),
        })
        .mockResolvedValue({ ok: true, json: async () => answers.Lagwagon });
      const sync = fetchAndStoreArtistImages(ARTISTS.slice(0, 1));
      await jest.advanceTimersByTimeAsync(10000);
      await sync;
    } finally {
      jest.useRealTimers();
    }
    expect(Observe.logEvent).toHaveBeenCalledWith(
      'artist.photos',
      expect.objectContaining({
        attributes: expect.objectContaining({ byName: 1, quotaRefusals: 1 }),
      }),
    );
  });

  it('never stops a sync when the report fails', async () => {
    (Observe.logEvent as jest.Mock).mockImplementationOnce(() => {
      throw new Error('observe down');
    });
    await expect(fetchAndStoreArtistImages(ARTISTS.slice(0, 1))).resolves.toBeUndefined();
    expect(dbOperations.updateArtistImageUrl).toHaveBeenCalledWith('lagwagon', PHOTO);
  });
});
