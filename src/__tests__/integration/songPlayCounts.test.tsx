import { DatabaseOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';

// "heard N×" on a setlist counts the shows up to and including that one (#358): on that night
// it was the Nth time, whatever came later.
const ARTIST = 'mbid-heard';

// Four shows of one artist, each with "Silly Girl". As dd-MM-yyyy strings, '09-12-2016' sorts
// after '01-01-2017', so a plain string compare would put the shows in the wrong order. Two
// shows share a day (a double set).
const SHOWS = [
  { id: 'heard-a', date: '01-01-2017' },
  { id: 'heard-b', date: '09-12-2016' },
  { id: 'heard-c', date: '05-05-2018' },
  { id: 'heard-d', date: '05-05-2018' },
  // A show stored with no date: it counts itself, and no other show counts it.
  { id: 'heard-e', date: null },
];

beforeAll(async () => {
  await seedDatabase();
  const db = getTestDatabase();
  db.exec(`INSERT INTO artists (mbid, name) VALUES ('${ARTIST}', 'Heard Band')`);
  for (const show of SHOWS) {
    db.exec(
      `INSERT INTO setlists (id, artistMbid, eventDate) VALUES ('${show.id}', '${ARTIST}', ${show.date ? `'${show.date}'` : 'NULL'})`,
    );
    db.exec(`INSERT INTO sets (setlistId, songOrder) VALUES ('${show.id}', 0)`);
    db.exec(`INSERT INTO songs (setId, name, songOrder)
      VALUES ((SELECT id FROM sets WHERE setlistId = '${show.id}'), 'Silly Girl', 0)`);
  }
});

const plays = async (setlistId: string) =>
  (await new DatabaseOperations().getSongPlayCounts(setlistId)).map((row) => row.plays);

it('counts only the shows up to that one, in date order', async () => {
  expect(await plays('heard-b')).toEqual([1]);
  expect(await plays('heard-a')).toEqual([2]);
});

it('breaks a same-day tie by setlist id, so each show gets its own count', async () => {
  expect(await plays('heard-c')).toEqual([3]);
  expect(await plays('heard-d')).toEqual([4]);
});

it('counts a show with no date as its own first time, and leaves it out of the others', async () => {
  expect(await plays('heard-e')).toEqual([1]);
  expect(await plays('heard-d')).toEqual([4]);
});
