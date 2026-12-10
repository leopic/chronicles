import { within } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { findScreen, launchApp, openTab } from '../../../test/screen';

// The map is a native WebView, which Jest cannot load.
jest.mock('@/components/CitiesMapView', () => () => null);

// Seed: 4 shows in 2024, 4 in 2025.
beforeAll(seedDatabase);
beforeEach(launchApp);
afterEach(() => jest.useRealTimers());

it('opens Stats when the last show is dated after this year', async () => {
  // A setlist dated in a later year than the device clock: thisYear - lastYear is negative.
  jest.useFakeTimers({
    now: new Date(2024, 7, 1),
    doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'],
  });

  await openTab('(stats)');
  const stats = await findScreen('stats-screen');
  const years = within(stats.getByTestId('concert-years'));

  expect(years.getByText('2 years · 0 quiet')).toBeOnTheScreen();
  expect(years.getByLabelText('2024: 4 shows')).toBeOnTheScreen();
  expect(years.getByLabelText('2025: 4 shows')).toBeOnTheScreen();
});
