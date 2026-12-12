import { dataProcessor } from '@/services/dataProcessor';
import type { Setlist, SetlistsResponse } from '@/types/api';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';

// A sync that brings a new concert keeps the photo of its artists (#392), and the fields a
// credit leaves out (#394).
const PHOTO = 'https://cdn.example/radiohead.jpg';
const SEARCHED_AT = Date.UTC(2026, 11, 1);

beforeAll(async () => {
  await seedDatabase();
  getTestDatabase().exec(
    `UPDATE artists SET imageUrl = '${PHOTO}', imageColor = '#123456',
       imageSearchedAt = ${SEARCHED_AT} WHERE mbid = 'artist-1';
     UPDATE artists SET tmid = 42, disambiguation = 'NYC band' WHERE mbid = 'artist-2'`,
  );
});

function artistRow() {
  return getTestDatabase()
    .prepare(
      `SELECT name, url, imageUrl, imageColor, imageSearchedAt FROM artists WHERE mbid = 'artist-1'`,
    )
    .get();
}

it('keeps the photo, color and search stamp of an artist a new concert brings again', async () => {
  const setlist = {
    id: 'sync-keeps-photo-1',
    eventDate: '01-12-2026',
    artist: {
      mbid: 'artist-1',
      name: 'Radiohead (renamed)',
      sortName: 'Radiohead',
      url: 'https://www.setlist.fm/setlists/radiohead-new.html',
    },
    venue: {
      id: 'sync-keeps-photo-venue',
      name: 'Some Hall',
      city: {
        id: 'sync-keeps-photo-city',
        name: 'Somewhere',
        country: { code: 'DE', name: 'Germany' },
      },
    },
    sets: {
      set: [
        {
          song: [
            { name: 'Airbag' },
            { name: 'Wish You Were Here', cover: { mbid: 'sync-new-cover', name: 'Pink Floyd' } },
          ],
        },
      ],
    },
  } as unknown as Setlist;

  expect(
    await dataProcessor.importSetlistsFromResponse({ setlist: [setlist] } as SetlistsResponse),
  ).toBe(1);

  expect(artistRow()).toEqual({
    // The setlist.fm fields follow the sync…
    name: 'Radiohead (renamed)',
    url: 'https://www.setlist.fm/setlists/radiohead-new.html',
    // …and the photo columns stay.
    imageUrl: PHOTO,
    imageColor: '#123456',
    imageSearchedAt: SEARCHED_AT,
  });
});

it('still adds an artist it has never seen, with no photo yet', () => {
  expect(
    getTestDatabase()
      .prepare(`SELECT name, imageUrl FROM artists WHERE mbid = 'sync-new-cover'`)
      .get(),
  ).toEqual({ name: 'Pink Floyd', imageUrl: null });
});

// A credit that leaves fields out keeps the stored ones (#394).
it('keeps the sort name and URL a cover credit leaves out', async () => {
  const setlist = {
    id: 'sync-partial-credit-1',
    eventDate: '02-12-2026',
    artist: { mbid: 'artist-3', name: 'Daft Punk' },
    venue: {
      id: 'sync-keeps-photo-venue',
      name: 'Some Hall',
      city: {
        id: 'sync-keeps-photo-city',
        name: 'Somewhere',
        country: { code: 'DE', name: 'Germany' },
      },
    },
    sets: {
      set: [{ song: [{ name: 'Last Nite', cover: { mbid: 'artist-2', name: 'The Strokes' } }] }],
    },
  } as unknown as Setlist;

  expect(
    await dataProcessor.importSetlistsFromResponse({ setlist: [setlist] } as SetlistsResponse),
  ).toBe(1);

  expect(
    getTestDatabase()
      .prepare(
        `SELECT tmid, name, sortName, disambiguation, url FROM artists WHERE mbid = 'artist-2'`,
      )
      .get(),
  ).toEqual({
    tmid: 42,
    name: 'The Strokes',
    sortName: 'Strokes, The',
    disambiguation: 'NYC band',
    url: 'https://www.setlist.fm/setlists/the-strokes.html',
  });
});
