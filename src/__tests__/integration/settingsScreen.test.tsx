import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import * as syncService from '@/services/syncService';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { router } from 'expo-router';
import { findNativeHeader, launchApp, pressHeaderButton } from '../../../test/screen';

// Flipped per test: the phone layout is the default.
let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

beforeAll(seedDatabase);

beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest
    .spyOn(syncService, 'syncConcertData')
    .mockResolvedValue({ success: true, pagesProcessed: 1, newConcerts: 0 });
});

afterEach(async () => {
  mockIsTablet = false;
  jest.restoreAllMocks();
  await syncService.setStoredUsername('e2e-seed');
});

async function openSettings() {
  await launchApp();
  await pressHeaderButton('Open settings');
  await screen.findByText('Account');
}

it('shows the account, sync, about and data sections', async () => {
  await openSettings();

  for (const label of ['Account', 'Sync', 'About', 'Data']) {
    expect(await screen.findByText(label)).toBeOnTheScreen();
  }
  expect(await screen.findByText('e2e-seed')).toBeOnTheScreen();
  expect(screen.getByText('Last synced')).toBeOnTheScreen();
  expect(screen.queryByText('Never')).not.toBeOnTheScreen();
  expect(screen.getByText('setlist.fm')).toBeOnTheScreen();
});

it('syncs the stored username from the sync row and reports the result', async () => {
  await openSettings();
  await screen.findByText('e2e-seed');

  await fireEvent.press(screen.getByLabelText('Sync now'));

  await waitFor(() => expect(syncService.syncConcertData).toHaveBeenCalledWith('e2e-seed'));
  await waitFor(() =>
    expect(Alert.alert).toHaveBeenCalledWith('Up to Date', 'No new concerts found.'),
  );
});

it('saves a changed username and syncs with it', async () => {
  await openSettings();
  await screen.findByText('e2e-seed');

  await fireEvent.press(screen.getByText('Change'));
  await fireEvent.changeText(screen.getByDisplayValue('e2e-seed'), '  other-user ');
  await fireEvent.press(screen.getByText('Save'));

  expect(await screen.findByText('other-user')).toBeOnTheScreen();
  await waitFor(() => expect(syncService.syncConcertData).toHaveBeenCalledWith('other-user'));
  expect(await syncService.getStoredUsername()).toBe('other-user');
  expect(screen.queryByDisplayValue('other-user')).not.toBeOnTheScreen();
});

it('leaves the username alone when the edit is cancelled', async () => {
  await openSettings();
  await screen.findByText('e2e-seed');

  await fireEvent.press(screen.getByText('Change'));
  await fireEvent.changeText(screen.getByDisplayValue('e2e-seed'), 'discarded');
  await fireEvent.press(screen.getByLabelText('Cancel'));

  expect(await screen.findByText('e2e-seed')).toBeOnTheScreen();
  expect(screen.queryByDisplayValue('discarded')).not.toBeOnTheScreen();
  expect(syncService.syncConcertData).not.toHaveBeenCalled();
});

// On a phone, the native large title and the bar's back button, like the Dashboard.
it('has the native title and back button on a phone', async () => {
  await openSettings();

  expect(findNativeHeader('Settings')?.props).toMatchObject({
    largeTitle: true,
    hidden: false,
    hideBackButton: false,
  });
  expect(screen.queryByLabelText('Go back')).not.toBeOnTheScreen();
  // The sections start below the title, which collapses as they scroll.
  expect(screen.getByTestId('settings-scroll')).toHaveProp(
    'contentInsetAdjustmentBehavior',
    'automatic',
  );
});

// Header options outlive the branch that set them: an iPad window that grows past the phone
// width must hide the native bar, or it sits above the iPad's own header.
it('hides the native bar when the window grows to the iPad layout', async () => {
  await openSettings();
  mockIsTablet = true;
  // Any change renders the screen again.
  await fireEvent.press(screen.getByText('Change'));

  expect(findNativeHeader('Settings')?.props.hidden).toBe(true);
  expect(screen.getByLabelText('Go back')).toBeOnTheScreen();
});

// The back button reads the Dashboard's title, also when its empty state hides the bar: the
// phone's loading branch set it, and options outlive the branch that set them.
it('gives the back button the Dashboard title from the empty state', async () => {
  const db = getTestDatabase();
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('DELETE FROM setlists');
  db.exec('PRAGMA foreign_keys = ON');
  try {
    await launchApp();
    expect(await screen.findByText('Your chronicle starts here')).toBeOnTheScreen();
    expect(findNativeHeader('Chronicles')?.props.hidden).toBe(true);
  } finally {
    await seedDatabase();
  }
});

// The iPad keeps its own header, as its Dashboard does.
it('goes back to the dashboard from its own header on the iPad', async () => {
  mockIsTablet = true;
  await launchApp();
  await act(async () => router.push('/(home)/settings'));
  await screen.findByText('Account');
  expect(findNativeHeader('Settings')).toBeUndefined();
  expect(screen.getByText('Settings')).toBeOnTheScreen();
  expect(
    screen.getByTestId('settings-scroll').props.contentInsetAdjustmentBehavior,
  ).toBeUndefined();

  await fireEvent.press(screen.getByLabelText('Go back'));

  await waitFor(() => expect(screen.queryByText('Account')).not.toBeOnTheScreen());
  expect(screen.getByTestId('dashboard-screen')).toBeOnTheScreen();
});

it('disables the sync button while a sync runs', async () => {
  let finishSync: (result: syncService.SyncResult) => void = () => undefined;
  jest.spyOn(syncService, 'syncConcertData').mockReturnValue(
    new Promise((resolve) => {
      finishSync = resolve;
    }),
  );
  await openSettings();
  await screen.findByText('e2e-seed');

  await fireEvent.press(screen.getByLabelText('Sync now'));

  expect(await screen.findByText('Syncing…')).toBeOnTheScreen();
  expect(screen.getByLabelText('Sync now')).toBeDisabled();
  await fireEvent.press(screen.getByLabelText('Sync now'));
  expect(syncService.syncConcertData).toHaveBeenCalledTimes(1);

  await act(async () => finishSync({ success: true, pagesProcessed: 1, newConcerts: 0 }));
  await waitFor(() =>
    expect(Alert.alert).toHaveBeenCalledWith('Up to Date', 'No new concerts found.'),
  );
  expect(await screen.findByText('Sync Now')).toBeOnTheScreen();
  expect(screen.getByLabelText('Sync now')).toBeEnabled();
});

it('saves the username from the keyboard Done key', async () => {
  await openSettings();
  await screen.findByText('e2e-seed');

  await fireEvent.press(screen.getByText('Change'));
  const input = screen.getByDisplayValue('e2e-seed');
  await fireEvent.changeText(input, 'other-user');
  await fireEvent(input, 'submitEditing');

  await waitFor(() => expect(syncService.syncConcertData).toHaveBeenCalledWith('other-user'));
  expect(await screen.findByText('other-user')).toBeOnTheScreen();
});

it('does not save an empty username', async () => {
  await openSettings();
  await screen.findByText('e2e-seed');

  await fireEvent.press(screen.getByText('Change'));
  await fireEvent.changeText(screen.getByDisplayValue('e2e-seed'), '   ');
  await fireEvent.press(screen.getByText('Save'));

  expect(screen.getByDisplayValue('   ')).toBeOnTheScreen();
  expect(syncService.syncConcertData).not.toHaveBeenCalled();
  expect(await syncService.getStoredUsername()).toBe('e2e-seed');
});

it('shows an alert when the sync fails', async () => {
  jest
    .spyOn(syncService, 'syncConcertData')
    .mockResolvedValue({ success: false, pagesProcessed: 0, newConcerts: 0, error: 'Boom' });
  await openSettings();
  await screen.findByText('e2e-seed');

  await fireEvent.press(screen.getByLabelText('Sync now'));

  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Sync Failed', 'Boom'));
});

it('updates "Last synced" after a sync', async () => {
  await openSettings();
  await screen.findByText('e2e-seed');

  jest
    .spyOn(dbOperations, 'getLastFetchedAt')
    .mockResolvedValue(new Date(Date.now() - 5 * 60 * 1000));
  await fireEvent.press(screen.getByLabelText('Sync now'));

  expect(await screen.findByText('5 minutes ago')).toBeOnTheScreen();
});

// The version row is plain text: no long-press, and no Demo screen to open.
it('has no hidden Demo screen behind the version', async () => {
  await openSettings();
  expect(screen).toHavePathname('/settings');
  await act(async () => fireEvent(screen.getByTestId('settings-version'), 'longPress'));
  expect(screen).toHavePathname('/settings');

  await act(async () => router.push('/(home)/demo'));
  expect(screen.queryByTestId('demo-screen')).not.toBeOnTheScreen();
});
