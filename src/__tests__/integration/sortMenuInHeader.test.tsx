import { Platform } from 'react-native';
import { waitFor } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import {
  findNativeHeader,
  findScreen,
  headerMenuActions,
  inTab,
  launchApp,
  openTab,
  pickSort,
  pressHeaderMenuItem,
} from '../../../test/screen';

// Flipped per test: the phone layout is the default.
let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

beforeAll(seedDatabase);

afterEach(() => {
  mockIsTablet = false;
  jest.restoreAllMocks();
});

const TABS = [
  ['Concerts', '(concerts)', 'concerts-screen', ['Most Recent', 'Artist']],
  ['Artists', '(artists)', 'artists-screen', ['Most Recent', 'Most Concerts', 'Name']],
  ['Venues', '(venues)', 'venues-screen', ['Most Recent', 'Most Visits', 'Name']],
] as const;

// On an iPhone the order is picked from one Sort By menu in the bar, like the Music app's
// library, and no pills sit above the list.
it.each(TABS)('puts the %s order in a Sort By menu', async (_name, tab, screenId, titles) => {
  await launchApp();
  await openTab(tab);
  const list = await findScreen(screenId);

  expect(headerMenuActions('Sort By')).toEqual(
    titles.map((title, index) => ({ title, subtitle: undefined, on: index === 0 })),
  );
  expect(list.queryByText('By Name')).not.toBeOnTheScreen();

  const last = titles[titles.length - 1];
  await pickSort(last);
  expect(headerMenuActions('Sort By').filter((action) => action.on)).toEqual([
    { title: last, subtitle: undefined, on: true },
  ]);
});

const PLACES = [
  ['Continents', 'continents-screen', 'getContinentsWithStats', ['Most Recent', 'Most Venues']],
  ['Countries', 'countries-screen', 'getCountriesWithStats', ['Name', 'Most Venues']],
  ['Cities', 'cities-screen', 'getCitiesWithStats', ['Name', 'Most Venues']],
] as const;

// The place lists the globe menu opens, the same way, under their own native title.
it.each(PLACES)('puts the %s order in a Sort By menu', async (place, screenId, _load, titles) => {
  await launchApp();
  await openTab('(venues)');
  await findScreen('venues-screen');
  await pressHeaderMenuItem('Browse by place', place);
  const list = await findScreen(screenId);

  expect(findNativeHeader(place)?.props).toMatchObject({ largeTitle: true, hidden: false });
  expect(headerMenuActions('Sort By')).toEqual(
    titles.map((title, index) => ({ title, subtitle: undefined, on: index === 0 })),
  );
  expect(list.queryByText('Top')).not.toBeOnTheScreen();

  await pickSort(titles[1]);
  expect(headerMenuActions('Sort By').filter((action) => action.on)).toEqual([
    { title: titles[1], subtitle: undefined, on: true },
  ]);
});

it.each(PLACES)(
  'shows the %s title and Sort By menu while it loads',
  async (place, _id, load, titles) => {
    // The load never ends.
    jest.spyOn(dbOperations, load).mockReturnValue(new Promise(() => {}) as never);
    await launchApp();
    await openTab('(venues)');
    await findScreen('venues-screen');
    await pressHeaderMenuItem('Browse by place', place);

    // The Venues list has loaded: the skeleton is the place list's.
    await waitFor(() => expect(inTab('Venues', 'loading-skeleton-scroll')).toHaveLength(1));
    expect(findNativeHeader(place)?.props).toMatchObject({ largeTitle: true, hidden: false });
    // The place list's own menu, not the Venues list's under it.
    expect(headerMenuActions('Sort By').map((action) => action.title)).toEqual(titles);
  },
);

// VoiceOver hears the order that is on with the button, not only inside the menu.
it.each(TABS)('names the %s order on the Sort By button', async (name, tab, screenId, titles) => {
  await launchApp();
  await openTab(tab);
  await findScreen(screenId);
  const title = name === 'Concerts' ? 'My Concerts' : name;
  const sortLabel = () =>
    (
      findNativeHeader(title)?.props.headerRightBarButtonItems as { accessibilityLabel: string }[]
    ).find((item) => item.accessibilityLabel.startsWith('Sort By'))?.accessibilityLabel;

  expect(sortLabel()).toBe(`Sort By, ${titles[0]}`);
  const last = titles[titles.length - 1];
  await pickSort(last);
  expect(sortLabel()).toBe(`Sort By, ${last}`);
});

// The bar is there while the list loads, so its buttons don't pop in when the list arrives.
const LOADS = [
  ['Concerts', '(concerts)', 'getAllSetlists'],
  ['Artists', '(artists)', 'getArtistsWithStats'],
  ['Venues', '(venues)', 'getVenuesWithStats'],
] as const;

// Opens the tab with a load that never ends. Every tab mounts at launch, so it starts before.
const openWhileLoading = async (
  tab: (typeof LOADS)[number][1],
  load: (typeof LOADS)[number][2],
) => {
  jest.spyOn(dbOperations, load).mockReturnValue(new Promise(() => {}) as never);
  await launchApp();
  await openTab(tab);
};

describe('while the list loads', () => {
  it.each(LOADS)('shows the %s Sort By menu', async (name, tab, load) => {
    await openWhileLoading(tab, load);
    expect(inTab(name, 'loading-skeleton')).not.toHaveLength(0);
    expect(headerMenuActions('Sort By')).not.toHaveLength(0);
  });

  it('shows the Concerts year menu', async () => {
    await openWhileLoading('(concerts)', 'getAllSetlists');
    expect(headerMenuActions('Filter by year')).toEqual([
      { title: 'All Years', subtitle: undefined, on: true },
    ]);
  });

  it('shows the Venues globe menu, with no counts yet', async () => {
    await openWhileLoading('(venues)', 'getVenuesWithStats');
    expect(headerMenuActions('Browse by place')).toEqual([
      { title: 'Continents', subtitle: undefined, on: false },
      { title: 'Countries', subtitle: undefined, on: false },
      { title: 'Cities', subtitle: undefined, on: false },
    ]);
  });
});

// The iPad has no native header, and Android no native menu without '@expo/ui'.
describe.each([
  ['the iPad', true, 'ios'],
  ['Android', false, 'android'],
] as const)('on %s', (_layout, tablet, os) => {
  it.each(TABS)('keeps the %s sort pills', async (_name, tab, screenId) => {
    mockIsTablet = tablet;
    const platform = jest.replaceProperty(Platform, 'OS', os);
    try {
      await launchApp();
      await openTab(tab);
      const list = await findScreen(screenId);
      expect(list.getByText('By Name')).toBeOnTheScreen();
      expect(headerMenuActions('Sort By')).toEqual([]);
    } finally {
      platform.restore();
    }
  });

  it.each(LOADS)('keeps the %s bar empty while the list loads', async (name, tab, load) => {
    mockIsTablet = tablet;
    const platform = jest.replaceProperty(Platform, 'OS', os);
    try {
      await openWhileLoading(tab, load);
      expect(inTab(name, 'loading-skeleton')).not.toHaveLength(0);
      expect(headerMenuActions('Sort By')).toEqual([]);
    } finally {
      platform.restore();
    }
  });
});
