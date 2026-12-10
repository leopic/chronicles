import { router } from 'expo-router';
import { act, screen } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findNativeHeader, findScreen, launchApp } from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
  // A country whose code isn't two capital letters, so it has no flag emoji.
  getTestDatabase().exec(`
    PRAGMA foreign_keys = OFF;
    UPDATE countries SET code = 'de' WHERE code = 'DE';
    UPDATE cities SET countryCode = 'de' WHERE countryCode = 'DE';
  `);
});

beforeEach(launchApp);

it('opens a country whose code has no flag without crashing', async () => {
  await act(async () =>
    router.navigate({ pathname: '/(venues)/country-detail', params: { country: 'Germany' } }),
  );
  await findScreen('country-detail-screen');
  expect(screen.getAllByText('Germany').length).toBeGreaterThan(0);
  // The cities have loaded, and no flag joined the title.
  expect(await screen.findByText('1 city')).toBeOnTheScreen();
  expect(screen.queryByText(/[\u{1F1E6}-\u{1F1FF}]/u)).not.toBeOnTheScreen();
  expect(findNativeHeader('Germany')).toBeDefined();
});
