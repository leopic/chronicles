import { router } from 'expo-router';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { Alert, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as syncService from '@/services/syncService';
import { seedDatabase } from '../../../test/database';
import {
  findScreen,
  headerMenuActions,
  launchApp,
  openTab,
  pressHeaderButton,
  pickSort,
  pressHeaderMenuItem,
} from '../../../test/screen';

let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

beforeAll(seedDatabase);

beforeEach(async () => {
  jest.spyOn(Haptics, 'selectionAsync');
  jest.spyOn(Haptics, 'notificationAsync');
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await launchApp();
});

afterEach(async () => {
  mockIsTablet = false;
  jest.restoreAllMocks();
  await syncService.setStoredUsername('e2e-seed');
});

// Taps a choice that is off, then taps it again: one tick, for the one change.
async function expectOneTick(press: () => Promise<unknown>) {
  await press();
  expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  await press();
  expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
}

it.each([
  ['Artists', '(artists)', 'artists-screen', 'Top'],
  ['Venues', '(venues)', 'venues-screen', 'Top'],
  ['Concerts', '(concerts)', 'concerts-screen', 'By Name'],
] as const)('ticks when a %s sort pill changes the sort', async (_tab, tab, testID, pill) => {
  // The pills are the iPad's and Android's; the iPhone's Sort By menu ticks by itself.
  mockIsTablet = true;
  await openTab(tab);
  const list = await findScreen(testID);
  await expectOneTick(() => fireEvent.press(list.getByText(pill)));
});

const PLACES = [
  ['Continents', 'continents-screen', 'Top', 'Most Venues'],
  ['Countries', 'countries-screen', 'Top', 'Most Venues'],
  ['Cities', 'cities-screen', 'Top', 'Most Venues'],
] as const;

// The pills are the iPad's and Android's, as on the tabs' lists.
describe.each([
  ['the iPad', true, 'ios'],
  ['Android', false, 'android'],
] as const)('on %s', (_layout, tablet, os) => {
  it.each(PLACES)('ticks when a sort pill on %s changes the sort', async (place, testID, pill) => {
    mockIsTablet = tablet;
    const platform = jest.replaceProperty(Platform, 'OS', os);
    try {
      await openTab('(venues)');
      await findScreen('venues-screen');
      // Neither has the globe menu.
      await act(async () => router.push(`/(venues)/${place.toLowerCase()}`));
      const list = await findScreen(testID);
      await expectOneTick(() => fireEvent.press(list.getByText(pill)));
    } finally {
      platform.restore();
    }
  });
});

it.each(PLACES)(
  'leaves the tick to iOS on the %s Sort By menu',
  async (place, testID, _pill, order) => {
    await openTab('(venues)');
    await findScreen('venues-screen');
    await pressHeaderMenuItem('Browse by place', place);
    await findScreen(testID);
    await pickSort(order);
    expect(headerMenuActions('Sort By').find((action) => action.on)?.title).toBe(order);
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  },
);

// The year sheet is the iPad's and Android's; the iPhone's native year menu ticks by itself.
it('ticks when the year list picks another year', async () => {
  mockIsTablet = true;
  await openTab('(concerts)');
  const concerts = await findScreen('concerts-screen');
  await expectOneTick(async () => {
    await fireEvent.press(
      concerts.queryByLabelText('Filter by year') ?? concerts.getByLabelText('Filtered by 2024'),
    );
    await fireEvent.press(await screen.findByRole('button', { name: '2024' }));
  });
});

it('ticks when the iPad year grid picks another year', async () => {
  mockIsTablet = true;
  await launchApp();
  await expectOneTick(async () =>
    fireEvent.press(await screen.findByRole('button', { name: '2024, 4 shows' })),
  );
});

const RESULTS = [
  ['success', { success: true, pagesProcessed: 1, newConcerts: 0 }],
  ['error', { success: false, pagesProcessed: 0, newConcerts: 0, error: 'offline' }],
] as const;

it.each(RESULTS)(
  'plays the %s pattern when a Dashboard pull to refresh ends that way',
  async (feedback, result) => {
    jest.spyOn(syncService, 'setStoredUsername').mockResolvedValue();
    jest.spyOn(syncService, 'syncConcertData').mockResolvedValue(result);

    // Pull to refresh: the dashboard's scroll view holds its RefreshControl element as a prop.
    const scrollView = screen.container.queryAll((n) => !!n.props.refreshControl)[0];
    await act(async () => {
      await (
        scrollView.props.refreshControl.props as { onRefresh: () => Promise<void> }
      ).onRefresh();
    });

    expect(syncService.syncConcertData).toHaveBeenCalled();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(feedback);
  },
);

it.each(RESULTS)(
  'plays the %s pattern when a Settings sync ends that way',
  async (feedback, result) => {
    jest.spyOn(syncService, 'syncConcertData').mockResolvedValue(result);
    await pressHeaderButton('Open settings');

    await fireEvent.press(await screen.findByLabelText('Sync now'));

    expect(syncService.syncConcertData).toHaveBeenCalled();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(feedback);
  },
);
