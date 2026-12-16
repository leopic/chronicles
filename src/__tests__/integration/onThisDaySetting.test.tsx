import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { dbOperations } from '@/database/operations';
import {
  loadShowOnThisDayCard,
  resetShowOnThisDayCardForTests,
  setShowOnThisDayCard,
} from '@/settings/onThisDayCard';
import { seedDatabase } from '../../../test/database';
import { launchApp, pressHeaderButton } from '../../../test/screen';

// The "On this day" card on the dashboard is a device setting: on by default, off from
// Settings → Display for people who have the widget.
// Seed: set-1 is Radiohead on 15-03-2024, so on Mar 15, 2026 it is 2 years ago.

const CARD = '2 years ago today: Radiohead';

beforeAll(seedDatabase);
beforeEach(() => {
  // Only Date is faked: the database calls still need real timers.
  jest.useFakeTimers({
    now: new Date(2026, 2, 15),
    doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'],
  });
});
afterEach(async () => {
  jest.useRealTimers();
  await setShowOnThisDayCard(true);
});

it('shows the card by default', async () => {
  await launchApp();
  expect(await screen.findByLabelText(CARD)).toBeOnTheScreen();
});

it('hides the card once it is switched off in Settings → Display, and keeps it off', async () => {
  await launchApp();
  expect(await screen.findByLabelText(CARD)).toBeOnTheScreen();

  await pressHeaderButton('Open settings');
  await fireEvent.press(await screen.findByTestId('settings-display-row'));
  const toggle = await screen.findByTestId('display-on-this-day-switch');
  expect(toggle.props.value).toBe(true);
  await fireEvent(toggle, 'valueChange', false);

  await act(async () => router.dismissTo('/(home)'));
  await waitFor(() => expect(screen.queryByLabelText(CARD)).not.toBeOnTheScreen());
  expect(await dbOperations.getMetadata('showOnThisDayCard')).toBe('false');
});

it('reads a stored "off" on launch, with the dashboard data', async () => {
  await dbOperations.upsertMetadata('showOnThisDayCard', 'false');
  resetShowOnThisDayCardForTests();
  await launchApp();
  expect(await screen.findByRole('header', { name: '2025' })).toBeOnTheScreen();
  expect(screen.queryByLabelText(CARD)).not.toBeOnTheScreen();
});

it('keeps a change made while an older read is still running', async () => {
  await dbOperations.upsertMetadata('showOnThisDayCard', 'true');
  resetShowOnThisDayCardForTests();
  const staleRead = loadShowOnThisDayCard();
  await setShowOnThisDayCard(false);
  // The read saw "true" before the change landed; it must not bring it back.
  expect(await staleRead).toBe(false);
});
