import { databaseManager } from '@/database/database';
import { DatabaseOperations } from '@/database/operations';
import { getTestDatabase, openDatabaseAsync } from '../../../test/expoSqliteNode';

// An install from before #390 has an artists table without imageSearchedAt: start-up adds it, and
// its artists with no photo get one more search.
beforeAll(async () => {
  await openDatabaseAsync();
  getTestDatabase().exec(`
    CREATE TABLE artists (mbid TEXT PRIMARY KEY, tmid INTEGER, name TEXT, sortName TEXT,
      disambiguation TEXT, url TEXT, imageUrl TEXT, imageColor TEXT);
    INSERT INTO artists (mbid, name, imageUrl) VALUES ('old-blank', 'Searched Before', '');`);
  await databaseManager.initialize();
});

it('adds imageSearchedAt to an old artists table', async () => {
  const cols = getTestDatabase().prepare(`PRAGMA table_info(artists)`).all() as { name: string }[];
  expect(cols.map((c) => c.name)).toContain('imageSearchedAt');
  expect((await new DatabaseOperations().getArtistsWithoutImages()).map((a) => a.mbid)).toEqual([
    'old-blank',
  ]);
});
