import { DatabaseOperations, PHOTO_SEARCH_RETRY_MS } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';

// An artist with no photo is searched again only after 30 days, not on every start (#390).
const NOW = Date.UTC(2026, 11, 12);
const DAY = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  await seedDatabase();
  const db = getTestDatabase();
  db.exec(`UPDATE artists SET imageUrl = 'https://cdn.example/seeded.jpg'`);
  db.exec(`INSERT INTO artists (mbid, name, imageUrl, imageSearchedAt) VALUES
    ('retry-never', 'Never Looked Up', NULL, NULL),
    ('retry-recent', 'Searched Yesterday', '', ${NOW - DAY}),
    ('retry-old', 'Searched Long Ago', '', ${NOW - PHOTO_SEARCH_RETRY_MS}),
    ('retry-undated', 'Searched Before The Date Was Kept', '', NULL),
    ('retry-future', 'Searched While The Clock Was Ahead', '', ${NOW + 300 * DAY}),
    ('retry-photo', 'Has A Photo', 'https://cdn.example/old.jpg', ${NOW - 400 * DAY})`);
});

it('searches again only the artists never looked up or with no photo for 30 days', async () => {
  const mbids = (await new DatabaseOperations().getArtistsWithoutImages(NOW))
    .map((a) => a.mbid)
    .sort();
  expect(mbids).toEqual(['retry-future', 'retry-never', 'retry-old', 'retry-undated']);
});

it('stamps the search, so a "no photo" result waits 30 days', async () => {
  const ops = new DatabaseOperations();
  await ops.updateArtistImageUrl('retry-never', '');
  const row = getTestDatabase()
    .prepare(`SELECT imageSearchedAt FROM artists WHERE mbid = 'retry-never'`)
    .get() as { imageSearchedAt: number };
  expect(row.imageSearchedAt).toBeGreaterThan(Date.now() - 60_000);
  const mbids = (await ops.getArtistsWithoutImages()).map((a) => a.mbid);
  expect(mbids).not.toContain('retry-never');
});
