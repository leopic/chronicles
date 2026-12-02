import { Platform, StyleSheet } from 'react-native';
import { screen } from 'expo-router/testing-library';
import { tabBarRoom } from '@/components/ui';
import { Space, TAB_BAR_PADDING } from '@/utils/spacing';
import { seedDatabase } from '../../../test/database';
import { findScreen, launchApp, openTab } from '../../../test/screen';

// Flipped per test: the phone layout is the default.
let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

beforeAll(seedDatabase);

afterEach(() => {
  mockIsTablet = false;
});

// The room under the end of the screen's main list.
const endRoom = (screenId: string) => {
  const [scroller] = screen
    .getByTestId(screenId)
    .queryAll((n) => n.type === 'RCTScrollView' && !n.props.horizontal);
  return StyleSheet.flatten(scroller?.props.contentContainerStyle).paddingBottom;
};

// iOS already insets a phone's lists by the floating tab bar (contentInsetAdjustmentBehavior=
// "automatic"). The bar's room on top of that left a gap as tall as the bar at the end of every
// long screen, so those lists end with a normal margin.
describe('room at the end of a long screen', () => {
  it.each([
    ['Dashboard', null, 'dashboard-screen'],
    ['Concerts', '(concerts)', 'concerts-screen'],
    ['Artists', '(artists)', 'artists-screen'],
    ['Venues', '(venues)', 'venues-screen'],
    ['Stats', '(stats)', 'stats-screen'],
  ] as const)('is a normal margin on the %s tab of a phone', async (_name, tab, screenId) => {
    await launchApp();
    if (tab) await openTab(tab);
    await findScreen(screenId);
    expect(endRoom(screenId)).toBe(Space.s16);
  });

  it("keeps the bar's room on a tablet list, which iOS doesn't inset", async () => {
    mockIsTablet = true;
    await launchApp();
    await openTab('(concerts)');
    await findScreen('concerts-screen');
    expect(endRoom('concerts-screen')).toBe(TAB_BAR_PADDING);
  });

  it("keeps the bar's room on Android, where nothing insets the list", () => {
    const os = Platform.OS;
    Platform.OS = 'android';
    try {
      expect(tabBarRoom(true)).toEqual({ paddingBottom: TAB_BAR_PADDING });
    } finally {
      Platform.OS = os;
    }
  });
});
