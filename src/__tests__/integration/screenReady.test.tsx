import { router } from 'expo-router';
import { act, screen, waitFor } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { inTab, launchApp, openTab } from '../../../test/screen';

const mockMarkInteractive = jest.fn();
// A new function on every render, as expo-observe's own changes with every navigation: a
// screen must still mark itself ready only once.
jest.mock('expo-observe', () => ({
  ...jest.requireActual('expo-observe'),
  useObserve: () => ({ markInteractive: () => mockMarkInteractive() }),
}));

beforeAll(seedDatabase);

type Query = 'getAllSetlists' | 'getArtistsWithStats' | 'getVenuesWithStats' | 'getYearSummaries';

// Holds `query` until release(): the screen stays on its skeleton.
function hold(query: Query | 'getSetlistById') {
  let release!: () => void;
  const real = (dbOperations[query] as (...args: unknown[]) => Promise<unknown>).bind(dbOperations);
  const spy = jest.spyOn(dbOperations, query).mockImplementation(
    (...args: unknown[]) =>
      new Promise((resolve) => {
        release = () => resolve(real(...args));
      }) as never,
  );
  return { release: () => act(async () => release()), restore: () => spy.mockRestore() };
}

// EAS Observe's per-screen TTI: a screen is ready when its data replaced the skeleton, not when
// the skeleton drew.
describe.each([
  {
    tab: '(concerts)',
    label: 'Concerts',
    query: 'getAllSetlists',
    loading: 'loading-skeleton-scroll',
  },
  {
    tab: '(artists)',
    label: 'Artists',
    query: 'getArtistsWithStats',
    loading: 'loading-skeleton-scroll',
  },
  {
    tab: '(venues)',
    label: 'Venues',
    query: 'getVenuesWithStats',
    loading: 'loading-skeleton-scroll',
  },
  { tab: '(stats)', label: 'Stats', query: 'getYearSummaries', loading: 'stats-loading' },
] as const)('the $label tab', ({ tab, label, query, loading }) => {
  it('marks itself ready once, when its data has loaded', async () => {
    await launchApp();
    const held = hold(query);
    try {
      mockMarkInteractive.mockClear();
      await openTab(tab);
      await waitFor(() => expect(inTab(label, loading)).toHaveLength(1));
      expect(mockMarkInteractive).not.toHaveBeenCalled();

      await held.release();
      await waitFor(() => expect(mockMarkInteractive).toHaveBeenCalledTimes(1));
      await act(async () => {});
      expect(mockMarkInteractive).toHaveBeenCalledTimes(1);
    } finally {
      held.restore();
    }
  });
});

it('marks the setlist ready once, when it has loaded', async () => {
  await launchApp();
  const held = hold('getSetlistById');
  try {
    mockMarkInteractive.mockClear();
    await act(async () => router.navigate('/concert/set-1'));
    await waitFor(() =>
      expect(screen.getAllByTestId('setlist-skeleton-scroll').length).toBeGreaterThan(0),
    );
    expect(mockMarkInteractive).not.toHaveBeenCalled();

    await held.release();
    await waitFor(() => expect(mockMarkInteractive).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(mockMarkInteractive).toHaveBeenCalledTimes(1);
  } finally {
    held.restore();
  }
});

// The Dashboard is the first screen: launchApp waits for its data.
it('marks the Dashboard ready once', async () => {
  mockMarkInteractive.mockClear();
  await launchApp();
  // The root layout's start-up mark and the Dashboard's.
  await waitFor(() => expect(mockMarkInteractive).toHaveBeenCalledTimes(2));
  await act(async () => {});
  expect(mockMarkInteractive).toHaveBeenCalledTimes(2);
});
