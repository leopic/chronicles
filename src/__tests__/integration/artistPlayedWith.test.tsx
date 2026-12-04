import { fireEvent } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

// Guest spots as a sync stores them: the song's `with` artist. Radiohead and The Strokes
// each joined the other, Arctic Monkeys had Radiohead on stage and joined The Strokes,
// and Daft Punk joined Arctic Monkeys.
const withGuest = (song: string, setlistId: string, guest: string) =>
  `UPDATE songs SET withArtistMbid = '${guest}' WHERE name = '${song}'
     AND setId IN (SELECT id FROM sets WHERE setlistId = '${setlistId}');`;

beforeAll(async () => {
  await seedDatabase();
  getTestDatabase().exec(
    [
      withGuest('Nude', 'set-1', 'artist-2'),
      withGuest('Reptilia', 'set-2', 'artist-1'),
      withGuest('Last Nite', 'set-2', 'artist-4'),
      withGuest('R U Mine?', 'set-4', 'artist-1'),
      withGuest('505', 'set-4', 'artist-3'),
    ].join('\n'),
  );
});

beforeEach(launchApp);

async function openArtist(mbid: string) {
  await openTab('(artists)');
  const artists = await findScreen('artists-screen');
  await fireEvent.press(artists.getByTestId(`artist-${mbid}`));
  return findScreen('artist-concerts-screen');
}

it('names the artists who played with two artists that guested for each other', async () => {
  const radiohead = await openArtist('artist-1');
  expect(radiohead.getByTestId('artist-played-with')).toHaveTextContent(
    'Played with Arctic Monkeys, The Strokes and 1 more',
  );
});

it('names the artists who played with one of the guests, closest first', async () => {
  const daftPunk = await openArtist('artist-3');
  expect(daftPunk.getByTestId('artist-played-with')).toHaveTextContent(
    'Played with Arctic Monkeys, Radiohead and 1 more',
  );
});

it('shows no line for an artist without guest spots', async () => {
  const kraftwerk = await openArtist('artist-5');
  expect(kraftwerk.getByTestId('artist-name')).toHaveTextContent('Kraftwerk');
  expect(kraftwerk.queryByTestId('artist-played-with')).not.toBeOnTheScreen();
});
