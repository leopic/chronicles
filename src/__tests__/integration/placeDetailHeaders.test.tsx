import { router } from 'expo-router';
import { act, screen, waitFor } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { findNativeHeader, findScreen, launchApp } from '../../../test/screen';

// Flipped per test: the phone layout is the default.
let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

beforeAll(seedDatabase);

afterEach(() => {
  mockIsTablet = false;
});

async function openContinent() {
  await launchApp();
  await act(async () => router.push('/(venues)/continent-detail?continentName=Europe'));
}

// A place screen has the native large title and back button on a phone, like the list it opens
// from. Without them, a swipe back brought the list's bar (and its search field) in at once,
// over the screen that was still leaving.
describe('continent detail', () => {
  it('has the native large title and back button on a phone', async () => {
    await openContinent();
    const detail = await findScreen('continent-detail-screen');

    expect(findNativeHeader('Europe')?.props).toMatchObject({
      largeTitle: true,
      hidden: false,
      hideBackButton: false,
    });
    expect(detail.queryByTestId('back-button')).not.toBeOnTheScreen();
    // Seed: Germany and the United Kingdom.
    expect(detail.getByText('2 countries')).toBeOnTheScreen();
  });

  it('shows the title while the countries load', async () => {
    const load = jest
      .spyOn(dbOperations, 'getCountriesWithStats')
      .mockReturnValue(new Promise(() => {}));
    try {
      await openContinent();

      await waitFor(() =>
        expect(findNativeHeader('Europe')?.props).toMatchObject({
          largeTitle: true,
          hidden: false,
        }),
      );
      expect(screen.queryByTestId('continent-detail-screen')).not.toBeOnTheScreen();
    } finally {
      load.mockRestore();
    }
  });

  it('keeps its own header on the iPad', async () => {
    mockIsTablet = true;
    await openContinent();
    const detail = await findScreen('continent-detail-screen');

    expect(findNativeHeader('Europe')).toBeUndefined();
    expect(detail.getByTestId('back-button')).toBeOnTheScreen();
    expect(detail.getByText('Europe')).toBeOnTheScreen();
  });
});
