import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import { resetShowSongPlayCountsForTests } from '@/settings/songPlayCounts';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import {
  findNativeHeader,
  findScreen,
  headerButtonLabels,
  launchApp,
  pressHeaderButton,
} from '../../../test/screen';

// "heard 2×" next to a song heard before is hidden until the button in the setlist's bar turns
// it on; the choice is stored on the device.

let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

beforeAll(async () => {
  await seedDatabase();
  // Radiohead also played Karma Police and Nude at set-1, so at set-5 both are heard twice.
  getTestDatabase().exec(`
    INSERT INTO songs (setId, name, songOrder)
    VALUES ((SELECT id FROM sets WHERE setlistId = 'set-5'), 'Karma Police', 3),
           ((SELECT id FROM sets WHERE setlistId = 'set-5'), 'Nude', 4);
  `);
});

beforeEach(async () => {
  mockIsTablet = false;
  await dbOperations.upsertMetadata('showSongPlayCounts', 'false');
  resetShowSongPlayCountsForTests();
});

async function openSetlist(id: string) {
  await launchApp();
  await act(async () => router.navigate(`/(concerts)/${id}`));
  return findScreen('setlist-screen');
}

it('hides the play counts until the bar button shows them, and stores the choice', async () => {
  const setlist = await openSetlist('set-5');
  expect(await setlist.findByText('No Surprises')).toBeOnTheScreen();
  expect(setlist.queryByText('heard 2×')).not.toBeOnTheScreen();

  await pressHeaderButton('Show play counts');
  await waitFor(() => expect(screen.getAllByText('heard 2×')).toHaveLength(2));
  expect(screen.getAllByLabelText('heard 2 times')).toHaveLength(2);
  expect(await dbOperations.getMetadata('showSongPlayCounts')).toBe('true');

  await pressHeaderButton('Hide play counts');
  await waitFor(() => expect(screen.queryByText('heard 2×')).not.toBeOnTheScreen());
  expect(await dbOperations.getMetadata('showSongPlayCounts')).toBe('false');
});

it('reads a stored "on" when the app starts', async () => {
  await dbOperations.upsertMetadata('showSongPlayCounts', 'true');
  resetShowSongPlayCountsForTests();
  await openSetlist('set-5');
  await waitFor(() => expect(screen.getAllByText('heard 2×')).toHaveLength(2));
});

it('has no button on a setlist without a song heard before', async () => {
  const setlist = await openSetlist('set-2');
  expect(await setlist.findByTestId('setlist-scroll')).toBeOnTheScreen();
  // The bar is there (with its back button); only the play counts button is missing.
  expect(findNativeHeader('The Strokes')).toBeDefined();
  expect(headerButtonLabels('The Strokes')).not.toContain('Show play counts');
});

it('has no button in the iPad bar on a setlist without a song heard before', async () => {
  mockIsTablet = true;
  const setlist = await openSetlist('set-2');
  expect(await setlist.findByTestId('setlist-scroll')).toBeOnTheScreen();
  expect(setlist.queryByTestId('play-counts-button')).not.toBeOnTheScreen();
});

it('has the button in its own bar on the iPad', async () => {
  mockIsTablet = true;
  const setlist = await openSetlist('set-5');
  const button = await setlist.findByTestId('play-counts-button');
  expect(button).not.toBeSelected();
  expect(button).toHaveAccessibleName('Show play counts');

  await fireEvent.press(button);
  await waitFor(() => expect(screen.getAllByText('heard 2×')).toHaveLength(2));
  expect(screen.getByTestId('play-counts-button')).toBeSelected();
  expect(screen.getByTestId('play-counts-button')).toHaveAccessibleName('Hide play counts');
});
