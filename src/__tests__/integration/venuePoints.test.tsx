import { dbOperations } from '@/database/operations';
import { locateVenues } from '@/services/venuePointService';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';

// Apple Maps stand-in: answers by the venue name at the start of the query.
const mockSearchPlace = jest.fn();
jest.mock('../../../modules/venue-search', () => ({
  __esModule: true,
  default: { searchPlace: (...args: unknown[]) => mockSearchPlace(...args) },
  THROTTLED: 'ERR_THROTTLED',
}));

const answers: Record<string, { name: string; latitude: number; longitude: number } | null> = {
  'Madison Square Garden': {
    name: 'Madison Square Garden',
    latitude: 40.7505,
    longitude: -73.9934,
  },
  Columbiahalle: { name: 'Columbiahalle', latitude: 52.4848, longitude: 13.3918 },
  // Apple answers with the city itself: not the venue.
  'O2 Arena': { name: 'London', latitude: 51.5074, longitude: -0.1278 },
  Astra: null,
};

async function locate() {
  const run = locateVenues();
  await jest.runAllTimersAsync();
  await run;
}

beforeEach(async () => {
  await seedDatabase();
  // One database per file: drop what earlier tests added on top of the seed.
  getTestDatabase().exec(`
    DELETE FROM venue_points;
    DELETE FROM venues WHERE id NOT IN ('venue-1', 'venue-2', 'venue-3', 'venue-4');
  `);
  mockSearchPlace.mockReset();
  mockSearchPlace.mockImplementation(async (query: string) => answers[query.split(', ')[0]]);
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

it('stores a point for each venue Apple Maps finds, and "none" for the rest', async () => {
  await locate();

  expect(mockSearchPlace).toHaveBeenCalledWith('Columbiahalle, Berlin', 52.52, 13.405, 30_000);
  expect(await dbOperations.getVenuePoint('venue-1')).toEqual({
    status: 'found',
    lat: 40.7505,
    long: -73.9934,
    matchedName: 'Madison Square Garden',
  });
  expect(await dbOperations.getVenuePoint('venue-2')).toEqual(
    expect.objectContaining({ status: 'found', matchedName: 'Columbiahalle' }),
  );
  expect(await dbOperations.getVenuePoint('venue-3')).toEqual({ status: 'none' });
  expect(await dbOperations.getVenuePoint('venue-4')).toEqual({ status: 'none' });
});

it('searches only venues it has not searched before', async () => {
  await locate();
  expect(mockSearchPlace).toHaveBeenCalledTimes(4);

  // A later sync brings one new venue: only that one is searched.
  getTestDatabase().exec(
    `INSERT INTO venues (id, name, cityId, url) VALUES ('venue-5', 'Lido', 'city-2', '')`,
  );
  mockSearchPlace.mockClear();
  await locate();

  expect(mockSearchPlace).toHaveBeenCalledTimes(1);
  expect(mockSearchPlace).toHaveBeenCalledWith('Lido, Berlin', 52.52, 13.405, 30_000);
});

it('keeps a venue whose search failed for the next sync', async () => {
  mockSearchPlace.mockRejectedValueOnce(Object.assign(new Error('offline'), { code: 'ERR_X' }));
  await locate();

  expect(await dbOperations.getVenuesToLocate()).toHaveLength(1);
});

it('skips venues whose city has no point', async () => {
  getTestDatabase().exec(`
    INSERT INTO cities (id, name, countryCode) VALUES ('city-9', 'Nowhere', 'DE');
    INSERT INTO venues (id, name, cityId, url) VALUES ('venue-9', 'Somewhere Hall', 'city-9', '');
  `);

  const ids = (await dbOperations.getVenuesToLocate()).map((v) => v.id);

  expect(ids).not.toContain('venue-9');
  expect(ids).toHaveLength(4);
});

it('keeps the points when a sync rewrites the venue rows', async () => {
  await locate();
  await dbOperations.insertVenue({
    id: 'venue-2',
    name: 'Columbiahalle',
    cityId: 'city-2',
    url: '',
  });

  expect(await dbOperations.getVenuePoint('venue-2')).toEqual(
    expect.objectContaining({ status: 'found' }),
  );
});

it('stores nothing for a venue cleared while its search ran', async () => {
  await dbOperations.storeVenuePoint('venue-gone', { status: 'none' });

  expect(await dbOperations.getVenuePoint('venue-gone')).toBeNull();
});

it('forgets the points when all data is cleared', async () => {
  await locate();
  await dbOperations.clearAllData();

  const left = getTestDatabase().prepare('SELECT COUNT(*) AS n FROM venue_points').get() as {
    n: number;
  };
  expect(left.n).toBe(0);
});
