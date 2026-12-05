import { router } from 'expo-router';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { chronicleLight } from '@/utils/colors';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import {
  findNativeHeader,
  findScreen,
  goBackThroughNativeBar,
  launchApp,
  pressHeaderButton,
} from '../../../test/screen';

// Each test picks the layout; the mock reads the flag when the hook runs.
let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

// Apple Maps can't run under Jest: plain views stand in, holding the region and the pins.
jest.mock('react-native-maps', () => {
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const MapView = (props: object) => createElement(View, { testID: 'native-map', ...props });
  const Marker = (props: object) =>
    createElement(View, { testID: 'native-marker', accessible: true, ...props });
  return { __esModule: true, default: MapView, Marker };
});

// The Android map's WebView has no native module under Jest; the iOS map is the one shown.
jest.mock('react-native-webview', () => ({ WebView: () => null }));

// Seed: Berlin has 4 concerts at two venues (Columbiahalle, Astra), New York 2, London 2.
beforeAll(async () => {
  await seedDatabase();
  // A city setlist.fm sent without coordinates has no point to pin.
  getTestDatabase().exec(`
    UPDATE cities SET coordsLat = NULL, coordsLong = NULL WHERE name = 'London';
    -- Two cities with one name in one country: two pins, not one between them.
    INSERT INTO cities (id, name, state, stateCode, countryCode, coordsLat, coordsLong)
    VALUES ('city-pdx', 'Portland', 'Oregon', 'OR', 'US', 45.52, -122.68),
           ('city-pwm', 'Portland', 'Maine', 'ME', 'US', 43.66, -70.26);
    INSERT INTO venues (id, name, cityId, url)
    VALUES ('venue-pdx', 'Crystal Ballroom', 'city-pdx', 'https://www.setlist.fm/venue/pdx.html'),
           ('venue-pwm', 'State Theatre', 'city-pwm', 'https://www.setlist.fm/venue/pwm.html');
    INSERT INTO setlists (id, artistMbid, venueId, eventDate, url)
    VALUES ('set-pdx', 'artist-1', 'venue-pdx', '01-06-2023', 'https://www.setlist.fm/setlist/pdx.html'),
           ('set-pwm', 'artist-1', 'venue-pwm', '02-06-2023', 'https://www.setlist.fm/setlist/pwm.html');
  `);
});

beforeEach(() => {
  mockIsTablet = false;
});

async function openMap() {
  await launchApp();
  await act(async () => router.push('/(venues)/cities-map'));
  return findScreen('map-screen');
}

async function openCities() {
  await launchApp();
  await act(async () => router.navigate('/(venues)/cities'));
  return findScreen('cities-screen');
}

it('pins each city once, with its concert count, busiest first', async () => {
  const map = await openMap();
  const markers = await map.findAllByTestId('native-marker');
  expect(markers.map((marker) => marker.props.accessibilityLabel)).toEqual([
    'Berlin, 4 concerts',
    'New York, 2 concerts',
    'Portland, 1 concert',
    'Portland, 1 concert',
  ]);
  expect(
    markers
      .slice(2)
      .map((marker) => marker.props.coordinate.latitude)
      .sort(),
  ).toEqual([43.66, 45.52]);
  const berlin = within(screen.getByTestId('map-pin-city-2'));
  expect(berlin.getByText('Berlin')).toBeOnTheScreen();
  expect(berlin.getByText('4')).toBeOnTheScreen();
  expect(markers[0].props.coordinate).toEqual({ latitude: 52.52, longitude: 13.405 });
  // Busier places draw on top, so a big city's pill isn't hidden under a small neighbour's.
  expect(markers.map((marker) => marker.props.zIndex)).toEqual([4, 2, 1, 1]);
});

it('starts on the busiest city', async () => {
  const map = await openMap();
  expect((await map.findByTestId('native-map')).props.initialRegion).toMatchObject({
    latitude: 52.52,
    longitude: 13.405,
  });
});

// The map moved from Stats to the Cities screen, as a button in its bar.
it('opens from the Cities bar, under a see-through bar, and goes back to Cities', async () => {
  await openCities();
  await pressHeaderButton('Show cities on a map');
  await findScreen('map-screen');
  // The map runs under the bar, as in Apple Maps; the glass back button sits over it.
  expect(findNativeHeader('Cities Map')?.props).toMatchObject({
    hidden: false,
    hideBackButton: false,
    largeTitle: false,
    translucent: true,
    // The back button in the theme accent, as on the other screens (tests run in light).
    color: chronicleLight.accent,
  });
  await goBackThroughNativeBar('map-screen');
  expect(await findScreen('cities-screen')).toBeTruthy();
});

it('opens from the button in the iPad header, which keeps its own back button', async () => {
  mockIsTablet = true;
  const cities = await openCities();
  await fireEvent.press(cities.getByTestId('cities-map-button'));
  const map = await findScreen('map-screen');
  expect(map.getByTestId('back-button')).toBeOnTheScreen();
  expect(findNativeHeader('Cities Map')).toBeUndefined();
});

it("opens a city's screen from its pin", async () => {
  const map = await openMap();
  const [berlin] = await map.findAllByTestId('native-marker');
  await act(async () => berlin.props.onPress());
  expect(await findScreen('city-detail-screen')).toBeTruthy();
  expect(screen).toHaveSearchParams({ city: 'Berlin', country: 'Germany' });
});
