import { router } from 'expo-router';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import {
  findNativeHeader,
  findScreen,
  goBackThroughNativeBar,
  headerButtonLabels,
  launchApp,
  pressHeaderButton,
} from '../../../test/screen';

// Each test picks the layout; the mock reads the flag when the hook runs.
let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

// Apple Maps can't run under Jest: plain views stand in, holding the region and the pins. The
// map is a class, as the real one, so PlacesMap's ref reaches fitToCoordinates.
const mockFitToCoordinates = jest.fn();
jest.mock('react-native-maps', () => {
  const { Component, createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  class MapView extends Component<object> {
    fitToCoordinates(...args: unknown[]) {
      mockFitToCoordinates(...args);
    }
    render() {
      return createElement(View, { testID: 'native-map', ...this.props });
    }
  }
  const Marker = (props: object) =>
    createElement(View, { testID: 'native-marker', accessible: true, ...props });
  return { __esModule: true, default: MapView, Marker };
});

// The Android map's WebView has no native module under Jest; the iOS map is the one shown.
jest.mock('react-native-webview', () => ({ WebView: () => null }));

const MAP_LABEL = 'Show where you saw them on a map';

// Seed: Radiohead played New York (2024) and Berlin (2025); Kraftwerk only Berlin, once.
beforeAll(async () => {
  await seedDatabase();
  getTestDatabase().exec(`
    -- Two more Berlin years make a run of three: 2025–2027.
    INSERT INTO setlists (id, artistMbid, venueId, eventDate, url)
    VALUES ('set-rh-26', 'artist-1', 'venue-4', '01-06-2026', 'https://www.setlist.fm/setlist/rh26.html'),
           ('set-rh-27', 'artist-1', 'venue-2', '01-06-2027', 'https://www.setlist.fm/setlist/rh27.html'),
           -- London without coordinates: no pin.
           ('set-rh-ldn', 'artist-1', 'venue-3', '01-07-2026', 'https://www.setlist.fm/setlist/rhldn.html');
    UPDATE cities SET coordsLat = NULL, coordsLong = NULL WHERE name = 'London';
  `);
});

beforeEach(() => {
  mockIsTablet = false;
  mockFitToCoordinates.mockClear();
});

async function openArtist(artist: string) {
  await launchApp();
  await act(async () => router.navigate({ pathname: '/(artists)/concerts', params: { artist } }));
  return findScreen('artist-concerts-screen');
}

async function openMap(artist = 'artist-1', name = 'Radiohead') {
  await launchApp();
  await act(async () =>
    router.push({ pathname: '/(artists)/artist-map', params: { artist, name } }),
  );
  return findScreen('map-screen');
}

it('pins each city once, with the years and no count', async () => {
  const map = await openMap();
  const markers = await map.findAllByTestId('native-marker');
  expect(markers.map((marker) => marker.props.accessibilityLabel)).toEqual([
    'Berlin, 2025–2027',
    'New York, 2024',
  ]);
  const berlin = within(screen.getByTestId('map-pin-city-2'));
  expect(berlin.getByText('Berlin · 2025–2027')).toBeOnTheScreen();
  expect(berlin.queryByText('3')).toBeNull();
});

it('starts with every city in view', async () => {
  const map = await openMap();
  const region = (await map.findByTestId('native-map')).props.initialRegion;
  expect(region.latitude).toBeCloseTo((40.7128 + 52.52) / 2);
  expect(region.longitude).toBeCloseTo((-74.006 + 13.405) / 2);
  // Wide enough for both, with a margin.
  expect(region.longitudeDelta).toBeGreaterThan(13.405 + 74.006);
  // Once the map has its size, it fits the pins themselves, with room for the pills.
  await act(async () => (await map.findByTestId('native-map')).props.onMapReady());
  expect(mockFitToCoordinates).toHaveBeenCalledWith(
    [
      { latitude: 52.52, longitude: 13.405 },
      { latitude: 40.7128, longitude: -74.006 },
    ],
    expect.objectContaining({ animated: false, edgePadding: expect.any(Object) }),
  );
});

it("opens from the artist's bar, under the map's title, and goes back", async () => {
  await openArtist('artist-1');
  await screen.findByTestId('artist-name');
  // The same check as for the artist seen once below, so that one can't pass on a missing bar.
  expect(headerButtonLabels('Radiohead')).toContain(MAP_LABEL);
  await pressHeaderButton(MAP_LABEL);
  await findScreen('map-screen');
  // The back button names the artist, so the title doesn't again.
  expect(findNativeHeader('Cities Map')?.props).toMatchObject({ translucent: true });
  await goBackThroughNativeBar('map-screen');
  expect(await findScreen('artist-concerts-screen')).toBeTruthy();
});

it('has no map for an artist seen once', async () => {
  await openArtist('artist-5');
  expect(await screen.findByTestId('artist-name')).toHaveTextContent('Kraftwerk');
  expect(headerButtonLabels('Kraftwerk')).not.toContain(MAP_LABEL);
});

it('opens from the button in the iPad header', async () => {
  mockIsTablet = true;
  const artist = await openArtist('artist-1');
  await fireEvent.press(await artist.findByTestId('artist-map-button'));
  const map = await findScreen('map-screen');
  expect(map.getByText('Every city you saw Radiohead in')).toBeOnTheScreen();
  expect(map.getByTestId('back-button')).toBeOnTheScreen();
});

it("doesn't zoom a single city to its streets", async () => {
  // Kraftwerk: Berlin only.
  const map = await openMap('artist-5', 'Kraftwerk');
  await act(async () => (await map.findByTestId('native-map')).props.onMapReady());
  expect(mockFitToCoordinates).not.toHaveBeenCalled();
  expect((await map.findByTestId('native-map')).props.initialRegion).toMatchObject({
    latitudeDelta: 0.5,
    longitudeDelta: 0.5,
  });
});
