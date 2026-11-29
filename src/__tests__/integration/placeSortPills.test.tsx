import { Platform } from 'react-native';
import { router } from 'expo-router';
import { act, fireEvent } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { findScreen, headerMenuActions, launchApp, openTab } from '../../../test/screen';

// Flipped per test: the phone layout is the default.
let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

beforeAll(seedDatabase);

afterEach(() => {
  mockIsTablet = false;
});

// The pills are the iPad's and Android's; an iPhone picks the order from the Sort By menu (see
// sortMenuInHeader.test.tsx).
describe.each([
  ['the iPad', true, 'ios'],
  ['Android', false, 'android'],
] as const)('on %s', (_layout, tablet, os) => {
  // VoiceOver reads each sort pill as a button with its name, and says which one is on.
  it.each([
    ['continents', 'continents-screen', 'Most Recent', 'Top'],
    ['countries', 'countries-screen', 'By Name', 'Top'],
    ['cities', 'cities-screen', 'By Name', 'Top'],
  ] as const)(
    'names the %s sort pills and marks the one that is on',
    async (place, testID, on, off) => {
      mockIsTablet = tablet;
      const platform = jest.replaceProperty(Platform, 'OS', os);
      try {
        await launchApp();
        await openTab('(venues)');
        await findScreen('venues-screen');
        // Neither has the globe menu.
        await act(async () => router.push(`/(venues)/${place}`));
        const list = await findScreen(testID);

        expect(list.getByRole('button', { name: on })).toBeSelected();
        expect(list.getByRole('button', { name: off })).not.toBeSelected();
        expect(headerMenuActions('Sort By')).toEqual([]);

        await fireEvent.press(list.getByRole('button', { name: off }));

        expect(list.getByRole('button', { name: off })).toBeSelected();
        expect(list.getByRole('button', { name: on })).not.toBeSelected();
      } finally {
        platform.restore();
      }
    },
  );
});
