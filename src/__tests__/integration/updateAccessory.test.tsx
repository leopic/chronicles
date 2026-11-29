import { Platform } from 'react-native';
import { fireEvent, screen } from 'expo-router/testing-library';
import * as Updates from 'expo-updates';
import { seedDatabase } from '../../../test/database';
import { launchApp } from '../../../test/screen';

// An update has downloaded.
jest.mock('expo-updates', () => ({
  isEnabled: true,
  channel: 'preview',
  useUpdates: () => ({
    currentlyRunning: { isEmbeddedLaunch: true },
    isUpdatePending: true,
    isRestarting: false,
    downloadedUpdate: { updateId: 'u1' },
  }),
  reloadAsync: jest.fn(() => Promise.resolve()),
  checkForUpdateAsync: jest.fn(() => Promise.resolve({ isAvailable: false })),
  fetchUpdateAsync: jest.fn(() => Promise.resolve({ isNew: false })),
}));

// react-native-screens reads the iOS version once, as it loads: it draws the tab bar's bottom
// accessory only from iOS 26.
jest.mock('react-native-screens/lib/commonjs/components/helpers/PlatformUtils', () => ({
  isIOS26OrHigher: true,
}));

beforeAll(seedDatabase);

beforeEach(() => {
  jest.spyOn(Platform, 'Version', 'get').mockReturnValue('26.0');
});

afterEach(() => {
  jest.restoreAllMocks();
});

// Like the Music app's mini player: above the tab bar, and next to it when it shrinks. iOS
// keeps a copy for each place and shows one.
it('offers the restart in the tab bar accessory on iOS 26', async () => {
  await launchApp();

  const [regular, inline] = await screen.findAllByTestId('update-accessory');
  expect(screen.queryByTestId('update-banner')).not.toBeOnTheScreen();
  // Next to the shrunk bar there is room for the restart only.
  expect(regular).toHaveTextContent(/Later/);
  expect(inline).not.toHaveTextContent(/Later/);

  // Both copies restart.
  const restarts = screen.getAllByRole('button', { name: 'Restart' });
  expect(restarts).toHaveLength(2);
  for (const restart of restarts) await fireEvent.press(restart);
  expect(Updates.reloadAsync).toHaveBeenCalledTimes(2);
});

it('takes the accessory away when the update is put off', async () => {
  await launchApp();

  const laters = await screen.findAllByRole('button', { name: 'Later' });
  expect(laters).toHaveLength(1);
  for (const later of laters) await fireEvent.press(later);
  expect(screen.queryAllByTestId('update-accessory')).toHaveLength(0);
});

// An iPad has its tab bar at the top: the card floats above the bottom edge instead.
it('keeps the floating card on an iPad', async () => {
  jest.spyOn(Platform as { isPad: boolean }, 'isPad', 'get').mockReturnValue(true);
  await launchApp();

  expect(await screen.findByTestId('update-banner')).toBeOnTheScreen();
  expect(screen.queryAllByTestId('update-accessory')).toHaveLength(0);
});
