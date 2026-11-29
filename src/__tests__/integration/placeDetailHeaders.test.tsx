import { router } from 'expo-router';
import { act, screen, waitFor, within } from 'expo-router/testing-library';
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

// A place screen has the native large title and back button on a phone, like the list it opens
// from. Without them, a swipe back brought the list's bar (and its search field) in at once,
// over the screen that was still leaving.
describe.each([
  {
    place: 'continent detail',
    href: '/(venues)/continent-detail?continentName=Europe',
    testID: 'continent-detail-screen',
    // Seed: Germany and the United Kingdom.
    title: 'Europe',
    loadingTitle: 'Europe',
    subtitle: '2 countries',
    load: 'getCountriesWithStats',
  },
  {
    place: 'country detail',
    href: '/(venues)/country-detail?country=Germany',
    testID: 'country-detail-screen',
    // The flag joins the title once the cities, which hold the country code, have loaded.
    title: '🇩🇪 Germany',
    loadingTitle: 'Germany',
    subtitle: '1 city',
    load: 'getCitiesWithStats',
  },
  {
    place: 'city detail',
    href: '/(venues)/city-detail?city=Berlin&country=Germany',
    testID: 'city-detail-screen',
    // Seed: Columbiahalle and Astra.
    title: 'Berlin',
    loadingTitle: 'Berlin',
    subtitle: 'Germany · 2 venues',
    load: 'getVenuesWithStats',
  },
  {
    place: 'venue',
    href: '/(venues)/concerts?venue=venue-2',
    testID: 'venue-concerts-screen',
    title: 'Columbiahalle',
    // The venue comes before its concerts, so the name is there while they load.
    loadingTitle: 'Columbiahalle',
    subtitle: /^\d+ visits?/,
    load: 'getSetlistsByVenue',
  },
] as const)('$place', ({ href, testID, title, loadingTitle, subtitle, load }) => {
  async function open() {
    await launchApp();
    await act(async () => router.push(href));
  }

  it('has the native large title and back button on a phone', async () => {
    await open();
    const detail = await findScreen(testID);

    expect(findNativeHeader(title)?.props).toMatchObject({
      largeTitle: true,
      hidden: false,
      hideBackButton: false,
    });
    expect(detail.queryByTestId('back-button')).not.toBeOnTheScreen();
    expect(detail.getByText(subtitle)).toBeOnTheScreen();
  });

  it('shows the title while the list loads', async () => {
    const loading = jest.spyOn(dbOperations, load).mockReturnValue(new Promise<never>(() => {}));
    try {
      await open();

      await waitFor(() =>
        expect(findNativeHeader(loadingTitle)?.props).toMatchObject({
          largeTitle: true,
          hidden: false,
        }),
      );
      expect(screen.queryByTestId(testID)).not.toBeOnTheScreen();
    } finally {
      loading.mockRestore();
    }
  });

  it('keeps its own header on the iPad', async () => {
    mockIsTablet = true;
    await open();
    const detail = await findScreen(testID);

    expect(findNativeHeader(title)).toBeUndefined();
    expect(detail.getByTestId('back-button')).toBeOnTheScreen();
    expect(detail.getByText(title)).toBeOnTheScreen();
  });
});

// The city's details (country, venue count, coordinates) sit under the phone's native title at
// the top of the list, which starts below the title; the iPad keeps them in its header.
describe('city details', () => {
  const href = '/(venues)/city-detail?city=Berlin&country=Germany';

  it('are at the top of the list on a phone', async () => {
    await launchApp();
    await act(async () => router.push(href));
    const list = within((await findScreen('city-detail-screen')).getByTestId('city-venues-scroll'));

    expect(list.getByText('Germany · 2 venues')).toBeOnTheScreen();
    expect(list.getByText(/°N/)).toBeOnTheScreen();
    expect(screen.getByTestId('city-venues-scroll')).toHaveProp(
      'contentInsetAdjustmentBehavior',
      'automatic',
    );
  });

  it('are in the header on the iPad', async () => {
    mockIsTablet = true;
    await launchApp();
    await act(async () => router.push(href));
    const detail = await findScreen('city-detail-screen');
    const list = within(detail.getByTestId('city-venues-scroll'));

    expect(detail.getByText('Germany · 2 venues')).toBeOnTheScreen();
    expect(detail.getByText(/°N/)).toBeOnTheScreen();
    expect(list.queryByText('Germany · 2 venues')).not.toBeOnTheScreen();
  });
});

// The venue's tile, visits and setlist.fm link sit under the phone's native title at the top of
// the timeline; the iPad keeps them in its header.
describe('venue details', () => {
  const href = '/(venues)/concerts?venue=venue-2';
  const link = 'setlist.fm/venue/columbiahalle.html';

  it('are at the top of the timeline on a phone', async () => {
    await launchApp();
    await act(async () => router.push(href));
    const timeline = within(
      (await findScreen('venue-concerts-screen')).getByTestId('venue-concerts-scroll'),
    );

    expect(timeline.getByText('C')).toBeOnTheScreen();
    expect(timeline.getByText(/^\d+ visits?/)).toBeOnTheScreen();
    expect(timeline.getByText(link)).toBeOnTheScreen();
    expect(screen.getByTestId('venue-concerts-scroll')).toHaveProp(
      'contentInsetAdjustmentBehavior',
      'automatic',
    );
  });

  it('are in the header on the iPad', async () => {
    mockIsTablet = true;
    await launchApp();
    await act(async () => router.push(href));
    const venue = await findScreen('venue-concerts-screen');
    const timeline = within(venue.getByTestId('venue-concerts-scroll'));

    expect(venue.getByText(link)).toBeOnTheScreen();
    expect(timeline.queryByText(link)).not.toBeOnTheScreen();
  });
});
