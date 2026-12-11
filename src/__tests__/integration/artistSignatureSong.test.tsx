import { DatabaseOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';

// The song Deezer finds an artist by when their name doesn't (#381): the one the user saw them
// play most often, leaving out covers and tapes.
beforeAll(async () => {
  await seedDatabase();
  const db = getTestDatabase();
  db.exec(
    `INSERT INTO artists (mbid, name) VALUES ('mbid-sleep', 'Sleep'), ('mbid-covers', 'Covers Only'), ('mbid-other', 'Black Sabbath')`,
  );
  const shows: Array<[string, string, Array<[string, string]>]> = [
    // [setlist, artist, [song, kind]]
    [
      'sig-1',
      'mbid-sleep',
      [
        ['Holy Mountain', 'cover'],
        ['Dragonaut', ''],
        ['Intro', 'tape'],
      ],
    ],
    [
      'sig-2',
      'mbid-sleep',
      [
        ['Holy Mountain', 'cover'],
        [' dragonaut ', ''],
        ['Intro', 'tape'],
      ],
    ],
    [
      'sig-3',
      'mbid-sleep',
      [
        ['Holy Mountain', 'cover'],
        ['Aquarian', ''],
        ['Intro', 'tape'],
      ],
    ],
    ['sig-4', 'mbid-covers', [['Holy Mountain', 'cover']]],
  ];
  for (const [id, artist, songs] of shows) {
    db.exec(`INSERT INTO setlists (id, artistMbid) VALUES ('${id}', '${artist}')`);
    db.exec(`INSERT INTO sets (setlistId, songOrder) VALUES ('${id}', 0)`);
    songs.forEach(([name, kind], i) =>
      db.exec(`INSERT INTO songs (setId, name, songOrder, coverArtistMbid, tape)
        VALUES ((SELECT id FROM sets WHERE setlistId = '${id}'), '${name}', ${i},
          ${kind === 'cover' ? "'mbid-other'" : 'NULL'}, ${kind === 'tape' ? 1 : 'NULL'})`),
    );
  }
});

const song = (mbid: string) => new DatabaseOperations().getArtistSignatureSong(mbid);

it('takes the song played most often, counting case and spaces as the same song', async () => {
  expect(await song('mbid-sleep')).toBe('Dragonaut');
});

it('leaves out covers and tapes, even when they were played more', async () => {
  expect(await song('mbid-covers')).toBeNull();
});

it('finds nothing for an artist with no setlists', async () => {
  expect(await song('mbid-none')).toBeNull();
});
