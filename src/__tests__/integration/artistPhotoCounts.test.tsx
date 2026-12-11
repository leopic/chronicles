import { DatabaseOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';

// The library totals of the Observe photo report (#381).
beforeAll(async () => {
  await seedDatabase();
  const db = getTestDatabase();
  db.exec(`UPDATE artists SET imageUrl = NULL`);
  db.exec(`INSERT INTO artists (mbid, name, imageUrl) VALUES
    ('count-photo-1', 'With Photo 1', 'https://cdn.example/1.jpg'),
    ('count-photo-2', 'With Photo 2', 'https://cdn.example/2.jpg'),
    ('count-blank', 'Searched, Nothing', ''),
    ('', 'No Mbid', ''),
    ('count-nameless', '', '')`);
});

it('counts artists with a photo, without one, and not looked up yet', async () => {
  const seeded = (
    getTestDatabase()
      .prepare(`SELECT COUNT(*) AS n FROM artists WHERE mbid LIKE 'artist-%'`)
      .get() as {
      n: number;
    }
  ).n;
  expect(await new DatabaseOperations().getArtistPhotoCounts()).toEqual({
    withPhoto: 2,
    noPhoto: 1,
    // The seeded artists, reset to "not looked up"; no mbid or no name doesn't count.
    notLooked: seeded,
  });
});
