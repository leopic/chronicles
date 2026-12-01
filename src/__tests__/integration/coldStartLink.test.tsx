import { router } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { findScreen } from '../../../test/screen';

beforeAll(seedDatabase);

// The widget opens chronicles:///concert/<id>. With the app closed, that link starts the app at
// the concert's route; the launch then opens the Dashboard (iOS would bring back the last tab)
// and must keep the concert on top of it.
it('opens the concert from a link when the app was closed', async () => {
  await renderRouter('./app', { initialUrl: '/concert/set-1' });
  // The launch effect runs once the database is ready.
  await act(() => jest.runOnlyPendingTimersAsync());
  const setlist = await findScreen('setlist-screen');
  expect(setlist.getByText('In Rainbows Tour')).toBeOnTheScreen();
  expect(screen).toHavePathname('/concert/set-1');

  // Back leads to the Dashboard, the bottom of its tab: no second concert under it.
  await act(() => router.back());
  await findScreen('dashboard-screen');
  expect(screen).toHavePathname('/');
  expect(router.canGoBack()).toBe(false);
});
