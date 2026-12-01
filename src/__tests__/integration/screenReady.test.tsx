import { act, waitFor } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { inTab, launchApp, openTab } from '../../../test/screen';

const mockMarkInteractive = jest.fn();
jest.mock('expo-observe', () => ({
  ...jest.requireActual('expo-observe'),
  useObserve: () => ({ markInteractive: mockMarkInteractive }),
}));

beforeAll(seedDatabase);

// EAS Observe's per-screen TTI: a screen is ready when its data replaced the skeleton, not when
// the skeleton drew.
it('marks a screen ready only once its data has loaded', async () => {
  await launchApp();
  let release!: () => void;
  const getAllSetlists = dbOperations.getAllSetlists.bind(dbOperations);
  const held = jest.spyOn(dbOperations, 'getAllSetlists').mockImplementation(
    (...args) =>
      new Promise((resolve) => {
        release = () => resolve(getAllSetlists(...args));
      }),
  );
  try {
    mockMarkInteractive.mockClear();
    await openTab('(concerts)');
    await waitFor(() => expect(inTab('Concerts', 'loading-skeleton-scroll')).toHaveLength(1));
    expect(mockMarkInteractive).not.toHaveBeenCalled();

    await act(async () => release());
    await waitFor(() => expect(mockMarkInteractive).toHaveBeenCalled());
  } finally {
    held.mockRestore();
  }
});
