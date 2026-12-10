import { Platform } from 'react-native';
import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { findNativeHeader, findScreen, headerButtonLabels, launchApp } from '../../../test/screen';

// Flipped per test: the phone layout is the default. resizeWindow flips it on an open screen,
// as an iPad window that grows past the phone width does.
let mockIsTablet = false;
const mockWindowListeners = new Set<() => void>();
jest.mock('@/utils/tablet', () => {
  const { useSyncExternalStore } = jest.requireActual('react');
  const subscribe = (listener: () => void) => {
    mockWindowListeners.add(listener);
    return () => mockWindowListeners.delete(listener);
  };
  return {
    useTabletLayout: () => ({
      isTablet: useSyncExternalStore(subscribe, () => mockIsTablet),
      sidebarWidth: 360,
    }),
  };
});

async function resizeWindow(tablet: boolean) {
  mockIsTablet = tablet;
  await act(async () => mockWindowListeners.forEach((listener) => listener()));
}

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
    expect(list.queryByText('Germany · 2 venues')).not.toBeOnTheScreen();
  });
});

// A venue's name can be long, and a one-line large title cuts it off. So on a phone the native bar
// holds just the back button, and the page has the name, where it can wrap, and the visits. The
// bar shows the name once it has scrolled under it.
describe('venue', () => {
  const href = '/(venues)/concerts?venue=venue-2';

  async function openVenue() {
    await launchApp();
    await act(async () => router.push(href));
    return findScreen('venue-concerts-screen');
  }

  it('has the native bar and back button on a phone, with the name in the page', async () => {
    const venue = await openVenue();
    const timeline = within(venue.getByTestId('venue-concerts-scroll'));

    expect(findNativeHeader('Columbiahalle')?.props).toMatchObject({
      hidden: false,
      hideBackButton: false,
      largeTitle: false,
      translucent: true,
      titleColor: 'transparent',
    });
    expect(venue.queryByTestId('back-button')).not.toBeOnTheScreen();
    expect(timeline.getByTestId('venue-title')).toHaveTextContent('Columbiahalle');
    expect(timeline.getByText(/^\d+ visits?/)).toBeOnTheScreen();
    expect(screen.getByTestId('venue-concerts-scroll')).toHaveProp(
      'contentInsetAdjustmentBehavior',
      'automatic',
    );
  });

  it('shows the name in the bar once it has scrolled under it', async () => {
    const venue = await openVenue();
    const scroll = venue.getByTestId('venue-concerts-scroll');
    const titleColor = () => findNativeHeader('Columbiahalle')?.props.titleColor;
    // The title row is 40 pt high at the top of the page, which rests 106 pt under the bar.
    await fireEvent(venue.getByTestId('venue-title'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 40 } },
    });
    const scrollTo = (y: number) =>
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } });

    await scrollTo(-106);
    expect(titleColor()).toBe('transparent');
    // A pull to refresh goes past the rest offset; the top stays where the page rested.
    await scrollTo(-180);
    expect(titleColor()).toBe('transparent');
    await scrollTo(-106 + 50);
    expect(titleColor()).not.toBe('transparent');
    await scrollTo(-106 + 20);
    expect(titleColor()).toBe('transparent');
  });

  it('shows the bar while the concerts load', async () => {
    const loading = jest
      .spyOn(dbOperations, 'getSetlistsByVenue')
      .mockReturnValue(new Promise<never>(() => {}));
    try {
      await launchApp();
      await act(async () => router.push(href));

      // The venue comes before its concerts, so the name is there while they load.
      await waitFor(() =>
        expect(findNativeHeader('Columbiahalle')?.props).toMatchObject({ hidden: false }),
      );
      expect(screen.queryByTestId('venue-concerts-screen')).not.toBeOnTheScreen();
    } finally {
      loading.mockRestore();
    }
  });

  // Android: the Material top app bar, transparent with no title at rest, with the name once the
  // page's name has scrolled under it. The page starts below the bar (no automatic inset there).
  it('lifts the bar with the name on scroll on Android', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const venue = await openVenue();
      const scroll = venue.getByTestId('venue-concerts-scroll');
      expect(findNativeHeader('')?.props).toMatchObject({ hidden: false, translucent: true });
      expect(findNativeHeader('Columbiahalle')).toBeUndefined();
      expect(venue.getByTestId('venue-title')).toHaveTextContent('Columbiahalle');

      // The name sits 200 dp into the page, 40 dp high, under the bar's spacer.
      await fireEvent(venue.getByTestId('venue-title'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 200, width: 300, height: 40 } },
      });
      const scrollTo = (y: number) =>
        fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } });
      await scrollTo(0);
      expect(findNativeHeader('Columbiahalle')).toBeUndefined();
      await scrollTo(240);
      expect(findNativeHeader('Columbiahalle')?.props).toMatchObject({ translucent: true });
    } finally {
      platform.restore();
    }
  });

  it('keeps its own header on the iPad', async () => {
    mockIsTablet = true;
    const venue = await openVenue();
    const timeline = within(venue.getByTestId('venue-concerts-scroll'));

    expect(findNativeHeader('Columbiahalle')).toBeUndefined();
    expect(venue.getByTestId('back-button')).toBeOnTheScreen();
    expect(venue.getByTestId('venue-title')).toHaveTextContent('Columbiahalle');
    expect(timeline.queryByTestId('venue-title')).not.toBeOnTheScreen();
  });
});

// The artist works like the venue: the native bar with the back button (in the artist's tint), the
// name in the page over the photo, and in the bar once it has scrolled under it.
describe('artist', () => {
  const href = '/(artists)/concerts?artist=artist-1';

  async function openArtist() {
    await launchApp();
    await act(async () => router.push(href));
    return findScreen('artist-concerts-screen');
  }

  it('has the native bar and back button on a phone, with the name in the page', async () => {
    const artist = await openArtist();
    const timeline = within(artist.getByTestId('artist-concerts-scroll'));

    expect(findNativeHeader('Radiohead')?.props).toMatchObject({
      hidden: false,
      hideBackButton: false,
      largeTitle: false,
      translucent: true,
      titleColor: 'transparent',
    });
    expect(artist.queryByTestId('back-button')).not.toBeOnTheScreen();
    expect(within(timeline.getByTestId('artist-title')).getByText('Radiohead')).toBeOnTheScreen();
    expect(timeline.getByText(/^\d+ concerts? · /)).toBeOnTheScreen();
    expect(screen.getByTestId('artist-concerts-scroll')).toHaveProp(
      'contentInsetAdjustmentBehavior',
      'automatic',
    );
  });

  it('shows the name in the bar once it has scrolled under it', async () => {
    const artist = await openArtist();
    const scroll = artist.getByTestId('artist-concerts-scroll');
    const titleColor = () => findNativeHeader('Radiohead')?.props.titleColor;
    // The row (4 pt down) holds the avatar and a text block (10 pt into the row), with the 34 pt
    // name 6 pt into the block: the name ends 54 pt into the page, the row much later. Inner
    // views lay out first.
    const layout = async (testID: string, y: number, height: number) =>
      fireEvent(artist.getByTestId(testID), 'layout', {
        nativeEvent: { layout: { x: 0, y, width: 300, height } },
      });
    await layout('artist-name', 6, 34);
    await layout('artist-text', 10, 80);
    await layout('artist-title', 4, 100);
    const scrollTo = (y: number) =>
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } });

    await scrollTo(-106);
    expect(titleColor()).toBe('transparent');
    await scrollTo(-106 + 50);
    expect(titleColor()).toBe('transparent');
    // The name is under the bar; the rest of the row isn't yet.
    await scrollTo(-106 + 56);
    expect(titleColor()).not.toBe('transparent');

    // The text block moves 20 pt down (the avatar grew): so does the name.
    await layout('artist-text', 30, 80);
    await scrollTo(-106 + 56);
    expect(titleColor()).toBe('transparent');
    await scrollTo(-106 + 76);
    expect(titleColor()).not.toBe('transparent');
  });

  it('shows the bar while the concerts load', async () => {
    const loading = jest
      .spyOn(dbOperations, 'getSetlistsByArtist')
      .mockReturnValue(new Promise<never>(() => {}));
    try {
      await launchApp();
      await act(async () => router.push(href));

      await waitFor(() =>
        expect(findNativeHeader('Radiohead')?.props).toMatchObject({ hidden: false }),
      );
      expect(screen.queryByTestId('artist-concerts-screen')).not.toBeOnTheScreen();
    } finally {
      loading.mockRestore();
    }
  });

  it('keeps its own header on the iPad', async () => {
    mockIsTablet = true;
    const artist = await openArtist();
    const timeline = within(artist.getByTestId('artist-concerts-scroll'));

    expect(findNativeHeader('Radiohead')).toBeUndefined();
    expect(artist.getByTestId('back-button')).toBeOnTheScreen();
    expect(artist.getByText(/^\d+ concerts? · /)).toBeOnTheScreen();
    expect(timeline.queryByText(/^\d+ concerts? · /)).not.toBeOnTheScreen();
  });
});

// The setlist works like the artist: the native bar with the back button (in the artist's tint)
// and the recognition badge, the name at the top of the page over the venue and date, and in
// the bar once it has scrolled under it.
describe('setlist', () => {
  const href = '/(concerts)/set-1';
  const badge = 'Show recognition for this concert';

  async function openSetlist() {
    await launchApp();
    await act(async () => router.push(href));
    return findScreen('setlist-screen');
  }

  it('has the native bar, back button and badge on a phone, with the name in the page', async () => {
    const setlist = await openSetlist();
    const page = within(setlist.getByTestId('setlist-scroll'));

    expect(findNativeHeader('Radiohead')?.props).toMatchObject({
      hidden: false,
      hideBackButton: false,
      largeTitle: false,
      translucent: true,
      titleColor: 'transparent',
    });
    expect(setlist.queryByTestId('back-button')).not.toBeOnTheScreen();
    expect(within(page.getByTestId('setlist-title')).getByText('Radiohead')).toBeOnTheScreen();
    expect(page.getByText('In Rainbows Tour')).toBeOnTheScreen();
    await waitFor(() => expect(headerButtonLabels('Radiohead')).toContain(badge));
    expect(setlist.queryByTestId('recognition-badge')).not.toBeOnTheScreen();
    expect(screen.getByTestId('setlist-scroll')).toHaveProp(
      'contentInsetAdjustmentBehavior',
      'automatic',
    );
  });

  it('shows the name in the bar once it has scrolled under it', async () => {
    const setlist = await openSetlist();
    const scroll = setlist.getByTestId('setlist-scroll');
    const titleColor = () => findNativeHeader('Radiohead')?.props.titleColor;
    // The name is 40 pt high at the top of the page, which rests 106 pt under the bar.
    await fireEvent(setlist.getByTestId('setlist-title'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 40 } },
    });
    const scrollTo = (y: number) =>
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } });

    await scrollTo(-106);
    expect(titleColor()).toBe('transparent');
    await scrollTo(-106 + 50);
    expect(titleColor()).not.toBe('transparent');
    await scrollTo(-106 + 20);
    expect(titleColor()).toBe('transparent');
  });

  it('shows the bar while the setlist loads', async () => {
    const loading = jest
      .spyOn(dbOperations, 'getSetlistById')
      .mockReturnValue(new Promise<never>(() => {}));
    try {
      await launchApp();
      await act(async () => router.push(href));

      // The skeleton sits under the bar, as the setlist will.
      await waitFor(() =>
        expect(screen.getByTestId('setlist-skeleton-scroll')).toHaveProp(
          'contentInsetAdjustmentBehavior',
          'automatic',
        ),
      );
      expect(findNativeHeader('')?.props).toMatchObject({ hidden: false, translucent: true });
    } finally {
      loading.mockRestore();
    }
  });

  // On its own: a setlist still loading under it would have a bar titled '' too.
  it('shows the bar when the setlist is not there', async () => {
    await launchApp();
    await act(async () => router.push('/(concerts)/missing'));

    expect(await screen.findByText('Setlist not found')).toBeOnTheScreen();
    expect(findNativeHeader('')?.props).toMatchObject({ hidden: false, translucent: true });
  });

  // Android has no glass buttons in the bar: the badge is the setlist's own, on the right. The
  // bar is transparent over the photo, with no title until the page's name is under it.
  it('has a transparent bar and the badge on Android', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      await openSetlist();

      expect(findNativeHeader('')?.props).toMatchObject({ hidden: false, translucent: true });
      expect(findNativeHeader('Radiohead')).toBeUndefined();
      expect(await screen.findByTestId('recognition-badge')).toBeOnTheScreen();
      expect(headerButtonLabels('')).not.toContain(badge);
    } finally {
      platform.restore();
    }
  });

  it('keeps its own header on the iPad', async () => {
    mockIsTablet = true;
    const setlist = await openSetlist();

    expect(findNativeHeader('Radiohead')).toBeUndefined();
    expect(setlist.getByTestId('back-button')).toBeOnTheScreen();
    expect(await setlist.findByTestId('recognition-badge')).toBeOnTheScreen();
    expect(setlist.queryByTestId('setlist-title')).not.toBeOnTheScreen();
  });
});

// Header options outlive the render that set them, so every layout sets its own: a window that
// grows to the iPad width hides the bar (the screen draws its own back row), and shrinking
// brings it back.
describe.each([
  { screen: 'continent', href: '/(venues)/continent-detail?continentName=Europe', title: 'Europe' },
  { screen: 'country', href: '/(venues)/country-detail?country=Germany', title: '🇩🇪 Germany' },
  { screen: 'city', href: '/(venues)/city-detail?city=Berlin&country=Germany', title: 'Berlin' },
  { screen: 'venue', href: '/(venues)/concerts?venue=venue-2', title: 'Columbiahalle' },
  { screen: 'artist', href: '/(artists)/concerts?artist=artist-1', title: 'Radiohead' },
  { screen: 'setlist', href: '/(concerts)/set-1', title: 'Radiohead' },
] as const)('$screen across the iPad width', ({ href, title }) => {
  it('hides the native bar on the iPad width and shows it again on the phone width', async () => {
    await launchApp();
    await act(async () => router.push(href));
    await waitFor(() => expect(findNativeHeader(title)?.props.hidden).toBe(false));
    expect(screen.queryByTestId('back-button')).not.toBeOnTheScreen();

    await resizeWindow(true);
    expect(await screen.findByTestId('back-button')).toBeOnTheScreen();
    expect(findNativeHeader(title)?.props.hidden ?? true).toBe(true);

    await resizeWindow(false);
    await waitFor(() => expect(findNativeHeader(title)?.props.hidden).toBe(false));
    expect(screen.queryByTestId('back-button')).not.toBeOnTheScreen();
  });
});
