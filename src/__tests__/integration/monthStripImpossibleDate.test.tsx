import { router } from 'expo-router';
import { act } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp } from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
});

beforeEach(async () => {
  global.fetch = jest.fn(async () => ({ ok: false })) as unknown as typeof fetch;
});

// Setlist.fm dates are plain DD-MM-YYYY strings; one whose day doesn't exist in its month
// must not crash the setlist screen.
it.each(['31-04-2024', '00-04-2024'])('opens a setlist dated %s', async (date) => {
  getTestDatabase().exec(`UPDATE setlists SET eventDate = '${date}' WHERE id = 'set-1'`);
  await launchApp();

  await act(async () => router.push('/(concerts)/set-1'));
  const screen = await findScreen('setlist-screen');

  expect(screen.getByText('Radiohead')).toBeOnTheScreen();
});
