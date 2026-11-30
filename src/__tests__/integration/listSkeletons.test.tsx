import { Platform } from 'react-native';
import { render } from '@testing-library/react-native';
import { screen, waitFor } from 'expo-router/testing-library';
import ListSkeleton from '@/components/skeletons/ListSkeleton';
import { dbOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { findNativeHeader, headerSearchBar, inTab, launchApp, openTab } from '../../../test/screen';

let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

beforeAll(seedDatabase);

// Each list tab: its route, tab label, native title, and the query that holds it in loading.
const tabs = [
  {
    tab: 'artists',
    label: 'Artists',
    title: 'Artists',
    load: 'getArtistsWithStats',
    search: 'Search artists...',
  },
  {
    tab: 'venues',
    label: 'Venues',
    title: 'Venues',
    load: 'getVenuesWithStats',
    search: 'Search venues, cities, countries...',
  },
  {
    tab: 'concerts',
    label: 'Concerts',
    title: 'My Concerts',
    load: 'getAllSetlists',
    search: 'Search by artist, venue, city...',
  },
] as const;

// The phone shows the native title while the list loads, so the title doesn't pop in when
// the rows arrive. The skeleton's rows scroll under it, like the list that follows.
describe.each(tabs)('$tab loading', ({ tab, label, title, load, search }) => {
  // Held for the test only; restoreAllMocks would also undo the setup's console.warn filter.
  let held: jest.SpyInstance;
  beforeEach(() => {
    held = jest.spyOn(dbOperations, load).mockReturnValue(new Promise<never>(() => {}));
  });
  afterEach(() => held.mockRestore());

  it('sits under the large title on a phone', async () => {
    mockIsTablet = false;
    await launchApp();
    await openTab(`(${tab})`);
    await waitFor(() => expect(inTab(label, 'loading-skeleton-scroll')).toHaveLength(1));
    expect(inTab(label, 'loading-skeleton-scroll')[0]).toHaveProp(
      'contentInsetAdjustmentBehavior',
      'automatic',
    );
    expect(findNativeHeader(title)?.props).toMatchObject({ largeTitle: true, hidden: false });
  });

  // The native search bar is laid out with the first scroll view (see HeaderSearchBar).
  it('has the native search bar on a phone', async () => {
    mockIsTablet = false;
    await launchApp();
    await openTab(`(${tab})`);
    await waitFor(() => expect(inTab(label, 'loading-skeleton-scroll')).toHaveLength(1));
    expect(headerSearchBar(search)).toBeDefined();
  });

  // On a phone the order is a Sort By menu in the native bar, so pills would go away on load.
  it('has no sort pills on a phone', async () => {
    mockIsTablet = false;
    await launchApp();
    await openTab(`(${tab})`);
    await waitFor(() => expect(inTab(label, 'loading-skeleton-scroll')).toHaveLength(1));
    expect(inTab(label, 'loading-skeleton-sort')).toHaveLength(0);
  });

  // Android has no native menu, so its list keeps the pills (see sortMenuInHeader).
  it('keeps its sort pills on Android', async () => {
    mockIsTablet = false;
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      await launchApp();
      await openTab(`(${tab})`);
      await waitFor(() => expect(inTab(label, 'loading-skeleton-scroll')).toHaveLength(1));
      expect(inTab(label, 'loading-skeleton-sort')).toHaveLength(1);
      // Android has no search field in the bar: the list keeps its own.
      expect(inTab(label, 'loading-skeleton-search')).toHaveLength(1);
    } finally {
      platform.restore();
    }
  });

  it('keeps its own header on iPad', async () => {
    mockIsTablet = true;
    await launchApp();
    await openTab(`(${tab})`);
    await waitFor(() => expect(inTab(label, 'loading-skeleton')).toHaveLength(1));
    expect(inTab(label, 'loading-skeleton-scroll')).toHaveLength(0);
    expect(findNativeHeader(title)).toBeUndefined();
    expect(inTab(label, 'loading-skeleton-sort')).toHaveLength(1);
    expect(inTab(label, 'loading-skeleton-search')).toHaveLength(1);
  });
});

// The place lists (continents, countries, cities and their details) have no search field, so
// their loading rows draw none either, also where the field would sit in the list.
describe('a list without search', () => {
  it('draws no search field on Android', async () => {
    mockIsTablet = false;
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      await render(<ListSkeleton cardCount={3} underLargeTitle />);
      expect(screen.getByTestId('loading-skeleton-scroll')).toBeOnTheScreen();
      expect(screen.queryByTestId('loading-skeleton-search')).not.toBeOnTheScreen();
    } finally {
      platform.restore();
    }
  });

  it('draws no search field on the iPad', async () => {
    mockIsTablet = true;
    await render(<ListSkeleton variant="sort" />);
    expect(screen.getByTestId('loading-skeleton-sort')).toBeOnTheScreen();
    expect(screen.queryByTestId('loading-skeleton-search')).not.toBeOnTheScreen();
  });
});
