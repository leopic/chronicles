import { fireEvent } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
  // setlist.fm doesn't always send a sort name: the column is nullable.
  getTestDatabase().exec(`UPDATE artists SET sortName = NULL WHERE mbid ='artist-2';`);
});

beforeEach(launchApp);

it('opens the concerts of an artist that has no sort name', async () => {
  await openTab('(artists)');
  const artists = await findScreen('artists-screen');
  await fireEvent.press(artists.getByTestId('artist-artist-2'));

  const concerts = await findScreen('artist-concerts-screen');
  expect(concerts.getByTestId('artist-name')).toBeOnTheScreen();
  expect(concerts.queryByText(/Filed under/)).not.toBeOnTheScreen();
});
