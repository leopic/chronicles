import { router } from 'expo-router';
import { act } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp } from '../../../test/screen';

// setlist.fm can send a venue without a name or a URL; SQLite returns those as null, not
// undefined, so destructuring defaults don't apply.
beforeAll(async () => {
  await seedDatabase();
  getTestDatabase().exec(`UPDATE venues SET name = NULL, url = NULL WHERE id = 'venue-2';`);
});

beforeEach(launchApp);

it('opens a venue stored without a name or a URL without crashing', async () => {
  await act(async () => router.push('/(venues)/concerts?venue=venue-2'));
  const venue = await findScreen('venue-concerts-screen');

  expect(venue.getByTestId('venue-title')).toBeOnTheScreen();
  expect(venue.queryByTestId('venue-setlistfm-link')).not.toBeOnTheScreen();
});
