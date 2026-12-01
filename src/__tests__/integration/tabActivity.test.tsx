import { screen } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { findScreen, launchApp, openTab } from '../../../test/screen';

beforeAll(seedDatabase);
beforeEach(launchApp);

// A tab you leave is hidden with React Activity (`activityEnabled` on NativeTabs): it stays
// mounted with its state, its effects stop, and a sync or a theme change renders it only at
// low priority.
it('hides the tab you left and keeps it for when you come back', async () => {
  await openTab('(artists)');
  await findScreen('artists-screen');

  await openTab('(concerts)');
  await findScreen('concerts-screen');
  expect(screen.queryByTestId('artists-screen')).not.toBeOnTheScreen();
  expect(screen.getByTestId('artists-screen', { includeHiddenElements: true })).toBeTruthy();

  await openTab('(artists)');
  expect(await findScreen('artists-screen')).toBeTruthy();
  expect(screen.queryByTestId('concerts-screen')).not.toBeOnTheScreen();
});
