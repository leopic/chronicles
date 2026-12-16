import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import { resetShowSongPlayCountsForTests } from '@/settings/songPlayCounts';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findNativeHeader, findScreen, headerButtonLabels, launchApp } from '../../../test/screen';

// "heard 2×" next to a song heard before is hidden until Settings → Display turns it on; the
// choice is stored on the device. The setlist's bar has no button for it.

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

async function switchPlayCounts(value: boolean) {
  await act(async () => router.navigate('/(home)/display'));
  const toggle = await screen.findByTestId('display-play-counts-switch');
  expect(toggle.props.value).toBe(!value);
  await fireEvent(toggle, 'valueChange', value);
}

it('hides the play counts until Settings → Display shows them, and stores the choice', async () => {
  const setlist = await openSetlist('set-5');
  expect(await setlist.findByText('No Surprises')).toBeOnTheScreen();
  expect(setlist.queryByText('heard 2×')).not.toBeOnTheScreen();

  await switchPlayCounts(true);
  expect(await dbOperations.getMetadata('showSongPlayCounts')).toBe('true');
  await act(async () => router.navigate('/(concerts)/set-5'));
  await waitFor(() => expect(screen.getAllByText('heard 2×')).toHaveLength(2));
  expect(screen.getAllByLabelText('heard 2 times')).toHaveLength(2);

  await switchPlayCounts(false);
  expect(await dbOperations.getMetadata('showSongPlayCounts')).toBe('false');
  await act(async () => router.navigate('/(concerts)/set-5'));
  await waitFor(() => expect(screen.queryByText('heard 2×')).not.toBeOnTheScreen());
});

it('reads a stored "on" when the app starts', async () => {
  await dbOperations.upsertMetadata('showSongPlayCounts', 'true');
  resetShowSongPlayCountsForTests();
  await openSetlist('set-5');
  await waitFor(() => expect(screen.getAllByText('heard 2×')).toHaveLength(2));
});

it('keeps only the recognition badge in the phone bar', async () => {
  const setlist = await openSetlist('set-5');
  expect(await setlist.findByText('No Surprises')).toBeOnTheScreen();
  expect(findNativeHeader('Radiohead')).toBeDefined();
  const labels = headerButtonLabels('Radiohead');
  expect(labels).not.toContain('Show play counts');
  expect(labels).not.toContain('Hide play counts');
  expect(screen.queryByTestId('play-counts-button')).not.toBeOnTheScreen();
});

it('has no play counts button in the iPad bar', async () => {
  mockIsTablet = true;
  const setlist = await openSetlist('set-5');
  expect(await setlist.findByText('No Surprises')).toBeOnTheScreen();
  expect(setlist.queryByTestId('play-counts-button')).not.toBeOnTheScreen();
});
