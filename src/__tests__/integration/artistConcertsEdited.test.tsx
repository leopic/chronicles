import { fireEvent } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
  // A stamp that isn't a date at all (the edit date is not guaranteed well-formed).
  getTestDatabase().exec(`UPDATE setlists SET lastUpdated = 'not-a-date' WHERE id = 'set-8';`);
});

beforeEach(launchApp);

it('opens an artist whose setlist has an unreadable edit date without crashing', async () => {
  await openTab('(artists)');
  const artists = await findScreen('artists-screen');
  await fireEvent.press(artists.getByTestId('artist-artist-2'));

  const concerts = await findScreen('artist-concerts-screen');
  expect(concerts.getByTestId('artist-concert-set-8')).toBeOnTheScreen();
  expect(concerts.queryByText(/Setlist edited/)).not.toBeOnTheScreen();
});
