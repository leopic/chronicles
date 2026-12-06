// `mockSearch.missing` stands in for Android, where the native module doesn't exist.
const mockSearch = { missing: false, module: { searchPlace: jest.fn() } };
jest.mock('../../modules/venue-search', () => ({
  __esModule: true,
  get default() {
    return mockSearch.missing ? null : mockSearch.module;
  },
  THROTTLED: 'ERR_THROTTLED',
}));

jest.mock('@/database/operations', () => ({
  dbOperations: {
    getVenuesToLocate: jest.fn(),
    storeVenuePoint: jest.fn().mockResolvedValue(undefined),
  },
}));

import { dbOperations, type VenueToLocate } from '@/database/operations';
import { locateVenues, trustedPoint } from '@/services/venuePointService';

const search = mockSearch.module.searchPlace;
const db = dbOperations as jest.Mocked<typeof dbOperations>;

// Cologne's city point.
const venue = (id: string, name: string): VenueToLocate => ({
  id,
  name,
  cityName: 'Cologne',
  cityLat: 50.9333,
  cityLong: 6.95,
});

const place = (name: string, latitude = 50.95, longitude = 6.98) => ({ name, latitude, longitude });

// Runs locateVenues to the end, moving the fake clock through the 1.5 s gaps.
async function locate() {
  const run = locateVenues();
  await jest.runAllTimersAsync();
  await run;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockSearch.missing = false;
});

afterEach(() => {
  jest.useRealTimers();
});

describe('trustedPoint', () => {
  const v = venue('v1', 'Live Music Hall');

  it('keeps a match that shares a word with the venue and lies near the city', () => {
    expect(trustedPoint(v, place('Live Music Hall'))).toEqual({
      status: 'found',
      lat: 50.95,
      long: 6.98,
      matchedName: 'Live Music Hall',
    });
  });

  it('compares words without accents or case', () => {
    expect(trustedPoint(venue('v2', 'Blücherplatz'), place('BLUCHERPLATZ'))).toEqual(
      expect.objectContaining({ status: 'found' }),
    );
  });

  it('needs the full name when every word of it is generic', () => {
    expect(trustedPoint(v, place('Music Hall'))).toEqual({ status: 'none' });
  });

  it.each([
    ['no result', null],
    ['a street with another name', place('S Rockhill Ln')],
    ['a car park', place('Public Parking')],
    ['the city itself', place('Cologne')],
    ['a place more than 40 km away', place('Live Music Hall', 51.5, 6.95)],
  ])('drops %s', (_case, found) => {
    expect(trustedPoint(v, found)).toEqual({ status: 'none' });
  });

  it('drops a match on a generic word alone', () => {
    expect(trustedPoint(venue('v4', 'O2 Arena'), place('Uber Arena'))).toEqual({ status: 'none' });
  });

  it('drops the city even when the venue name holds it', () => {
    expect(trustedPoint(venue('v3', 'Cologne Arena'), place('Cologne'))).toEqual({
      status: 'none',
    });
  });
});

describe('locateVenues', () => {
  it('searches each venue by name and city near the city point, and stores the result', async () => {
    db.getVenuesToLocate.mockResolvedValue([
      venue('v1', 'Live Music Hall'),
      venue('v2', 'Nowhere Club'),
    ]);
    search.mockImplementation(async (query: string) =>
      query.startsWith('Live') ? place('Live Music Hall') : null,
    );

    await locate();

    expect(search).toHaveBeenCalledWith('Live Music Hall, Cologne', 50.9333, 6.95, 30_000);
    expect(db.storeVenuePoint).toHaveBeenCalledWith(
      'v1',
      expect.objectContaining({ status: 'found', matchedName: 'Live Music Hall' }),
    );
    expect(db.storeVenuePoint).toHaveBeenCalledWith('v2', { status: 'none' });
  });

  it('stores nothing when a search fails, so the next sync tries again', async () => {
    db.getVenuesToLocate.mockResolvedValue([venue('v1', 'Live Music Hall')]);
    search.mockRejectedValue(Object.assign(new Error('offline'), { code: 'ERR_UNKNOWN' }));

    await locate();

    expect(db.storeVenuePoint).not.toHaveBeenCalled();
  });

  it('stops starting searches once Apple throttles', async () => {
    db.getVenuesToLocate.mockResolvedValue(
      Array.from({ length: 6 }, (_, i) => venue(`v${i}`, 'Live Music Hall')),
    );
    search.mockRejectedValueOnce(Object.assign(new Error('slow down'), { code: 'ERR_THROTTLED' }));
    search.mockResolvedValue(place('Live Music Hall'));

    await locate();

    // The first search is throttled before the second slot's turn comes: nothing more starts.
    expect(search).toHaveBeenCalledTimes(1);
    expect(db.storeVenuePoint).not.toHaveBeenCalled();
  });

  it('stops after 3 failed searches in a row, for example offline', async () => {
    db.getVenuesToLocate.mockResolvedValue(
      Array.from({ length: 10 }, (_, i) => venue(`v${i}`, 'Live Music Hall')),
    );
    search.mockRejectedValue(Object.assign(new Error('offline'), { code: 'ERR_UNKNOWN' }));

    await locate();

    expect(search).toHaveBeenCalledTimes(3);
  });

  it('keeps going when failures are not in a row', async () => {
    db.getVenuesToLocate.mockResolvedValue(
      Array.from({ length: 6 }, (_, i) => venue(`v${i}`, 'Live Music Hall')),
    );
    const offline = Object.assign(new Error('offline'), { code: 'ERR_UNKNOWN' });
    search
      .mockRejectedValueOnce(offline)
      .mockRejectedValueOnce(offline)
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(offline)
      .mockRejectedValueOnce(offline)
      .mockResolvedValueOnce(null);

    await locate();

    expect(search).toHaveBeenCalledTimes(6);
  });

  it('starts searches at most 1.5 s apart', async () => {
    db.getVenuesToLocate.mockResolvedValue(
      Array.from({ length: 3 }, (_, i) => venue(`v${i}`, 'Live Music Hall')),
    );
    search.mockResolvedValue(null);

    const run = locateVenues();
    await jest.advanceTimersByTimeAsync(0);
    expect(search).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1499);
    expect(search).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(search).toHaveBeenCalledTimes(2);
    await jest.runAllTimersAsync();
    await run;
    expect(search).toHaveBeenCalledTimes(3);
  });

  it('runs once at a time: a second call joins the running one', async () => {
    db.getVenuesToLocate.mockResolvedValueOnce([venue('v1', 'Live Music Hall')]);
    db.getVenuesToLocate.mockResolvedValue([]);
    search.mockResolvedValue(null);

    const first = locateVenues();
    const second = locateVenues();
    await jest.runAllTimersAsync();
    await Promise.all([first, second]);

    expect(second).toBe(first);
    // The searches never overlap: one venue, one search.
    expect(search).toHaveBeenCalledTimes(1);

    // Once done, a later sync starts a fresh run.
    db.getVenuesToLocate.mockClear();
    await locate();
    expect(db.getVenuesToLocate).toHaveBeenCalledTimes(1);
  });

  it('makes one more pass when a sync ends during a run', async () => {
    db.getVenuesToLocate
      .mockResolvedValueOnce([venue('v1', 'Live Music Hall')])
      .mockResolvedValueOnce([venue('v2', 'Gloria Theater')])
      .mockResolvedValue([]);
    search.mockResolvedValue(null);

    const first = locateVenues();
    // A second sync ends while the first run searches.
    const second = locateVenues();
    await jest.runAllTimersAsync();
    await first;

    expect(second).toBe(first);
    expect(search).toHaveBeenCalledWith('Gloria Theater, Cologne', 50.9333, 6.95, 30_000);
    expect(db.getVenuesToLocate).toHaveBeenCalledTimes(2);
  });

  it('makes no extra pass after a run stopped on a throttle', async () => {
    db.getVenuesToLocate.mockResolvedValue([venue('v1', 'Live Music Hall')]);
    search.mockRejectedValue(Object.assign(new Error('slow down'), { code: 'ERR_THROTTLED' }));

    const first = locateVenues();
    locateVenues();
    await jest.runAllTimersAsync();
    await first;

    expect(db.getVenuesToLocate).toHaveBeenCalledTimes(1);
  });

  it('starts a fresh run for a call made right after a run ends', async () => {
    db.getVenuesToLocate.mockResolvedValue([]);

    const first = locateVenues();
    await jest.runAllTimersAsync();
    await first;
    const second = locateVenues();

    expect(second).not.toBe(first);
    await second;
    expect(db.getVenuesToLocate).toHaveBeenCalledTimes(2);
  });

  it('does nothing where the search module is missing (Android)', async () => {
    mockSearch.missing = true;

    await locateVenues();

    expect(db.getVenuesToLocate).not.toHaveBeenCalled();
  });
});
