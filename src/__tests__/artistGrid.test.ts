import { buildArtistGrid, gridItemName } from '@/components/artists/artistGrid';
import type { ArtistWithStats } from '@/components/artists/types';
import { buildLetterIndex } from '@/utils/letterIndex';

const artist = (name: string): ArtistWithStats => ({
  mbid: name.toLowerCase(),
  name,
  concertCount: 1,
  venues: [],
});
const names = (items: ReturnType<typeof buildArtistGrid>) =>
  items.map((item) =>
    item.kind === 'header' ? `# ${item.letter}` : item.artists.map((a) => a.name).join(' '),
  );

it('lays the artists out in rows of three when not sorted by name', () => {
  const grid = buildArtistGrid(['A', 'B', 'C', 'D'].map(artist), false);
  expect(names(grid)).toEqual(['A B C', 'D']);
});

it('starts each letter with a heading and its own rows when sorted by name', () => {
  const grid = buildArtistGrid(
    [
      '2 Minutos',
      'AFI',
      'Alkaline Trio',
      'Anti-Flag',
      'At the Drive-In',
      'Ásgeir',
      'Bad Religion',
    ].map(artist),
    true,
  );
  expect(names(grid)).toEqual([
    '# #',
    '2 Minutos',
    '# A',
    'AFI Alkaline Trio Anti-Flag',
    'At the Drive-In Ásgeir',
    '# B',
    'Bad Religion',
  ]);
});

// The A–Z strip jumps to the first item filed under a letter: on the grid, its heading.
it('sends each letter of the strip to its heading', () => {
  const grid = buildArtistGrid(['AFI', 'Anti-Flag', 'Bad Religion', 'Cave In'].map(artist), true);
  const { letters, firstIndex } = buildLetterIndex(grid, gridItemName);
  expect(letters).toEqual(['A', 'B', 'C']);
  for (const letter of letters) {
    expect(grid[firstIndex.get(letter) ?? -1]).toMatchObject({ kind: 'header', letter });
  }
});

it('keeps every key unique, also when a letter comes back later in the order', () => {
  const grid = buildArtistGrid(['Abba', 'Blur', 'Air'].map(artist), true);
  const keys = grid.map((item) => item.key);
  expect(new Set(keys).size).toBe(keys.length);
});

it('makes no rows for no artists', () => {
  expect(buildArtistGrid([], true)).toEqual([]);
  expect(buildArtistGrid([], false)).toEqual([]);
});
