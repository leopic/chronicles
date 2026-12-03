import { router } from 'expo-router';
import { act, screen } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { launchApp } from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
  // Venues stored without a setlist.fm URL or a name (SQLite returns null, not undefined).
  getTestDatabase().exec(`UPDATE venues SET url = NULL WHERE id = 'venue-2';`);
  getTestDatabase().exec(`UPDATE venues SET url = NULL, name = NULL WHERE id = 'venue-1';`);
});

beforeEach(launchApp);

it('opens a venue that has no setlist.fm URL without crashing', async () => {
  await act(async () =>
    router.navigate({ pathname: '/(venues)/concerts', params: { venue: 'venue-2' } }),
  );
  expect(await screen.findByTestId('venue-concerts-screen')).toBeOnTheScreen();
  expect(screen.getByText('Columbiahalle')).toBeOnTheScreen();
  expect(screen.queryByTestId('venue-setlistfm-link')).not.toBeOnTheScreen();
});

it('opens a venue that has no name and no URL without crashing', async () => {
  await act(async () =>
    router.navigate({ pathname: '/(venues)/concerts', params: { venue: 'venue-1' } }),
  );
  expect(await screen.findByTestId('venue-concerts-screen')).toBeOnTheScreen();
  expect(screen.queryByTestId('venue-setlistfm-link')).not.toBeOnTheScreen();
});
