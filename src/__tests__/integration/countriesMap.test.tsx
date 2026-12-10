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

// Seed: Germany has Berlin (4 concerts), the United States New York (2), the United Kingdom
// London (2).
beforeAll(async () => {
  await seedDatabase();
  getTestDatabase().exec(`
    -- London without coordinates: the United Kingdom has no city to stand on, so no pin.
    UPDATE cities SET coordsLat = NULL, coordsLong = NULL WHERE name = 'London';
    -- Germany: Munich has a point but fewer concerts than Berlin; Hamburg has no point, and
    -- its concert still counts for Germany.
    INSERT INTO cities (id, name, state, stateCode, countryCode, coordsLat, coordsLong)
    VALUES ('city-muc', 'Munich', 'Bavaria', 'BY', 'DE', 48.14, 11.58),
           ('city-ham', 'Hamburg', 'Hamburg', 'HH', 'DE', NULL, NULL);
    INSERT INTO venues (id, name, cityId, url)
    VALUES ('venue-muc', 'Backstage', 'city-muc', 'https://www.setlist.fm/venue/muc.html'),
           ('venue-ham', 'Molotow', 'city-ham', 'https://www.setlist.fm/venue/ham.html');
    INSERT INTO setlists (id, artistMbid, venueId, eventDate, url)
    VALUES ('set-muc', 'artist-1', 'venue-muc', '01-06-2023', 'https://www.setlist.fm/setlist/muc.html'),
           ('set-ham', 'artist-1', 'venue-ham', '02-06-2023', 'https://www.setlist.fm/setlist/ham.html');
  `);
});

beforeEach(() => {
  mockIsTablet = false;
});

async function openMap() {
  await launchApp();
  await act(async () => router.push('/(venues)/countries-map'));
  return findScreen('map-screen');
}

async function openCountries() {
  await launchApp();
  await act(async () => router.navigate('/(venues)/countries'));
  return findScreen('countries-screen');
}

it('pins each country once on its busiest city, with all its concerts, busiest first', async () => {
  const map = await openMap();
  const markers = await map.findAllByTestId('native-marker');
  expect(markers.map((marker) => marker.props.accessibilityLabel)).toEqual([
    'Germany, 6 concerts',
    'United States, 2 concerts',
  ]);
  // On Berlin, not Munich: the city with the most concerts.
  expect(markers[0].props.coordinate).toEqual({ latitude: 52.52, longitude: 13.405 });
  const germany = within(screen.getByTestId('map-pin-DE'));
  expect(germany.getByText('Germany')).toBeOnTheScreen();
  expect(germany.getByText('6')).toBeOnTheScreen();
  expect(markers.map((marker) => marker.props.zIndex)).toEqual([6, 2]);
});

it('opens from the Countries bar, under a see-through bar, and goes back to Countries', async () => {
  await openCountries();
  await pressHeaderButton('Show countries on a map');
  await findScreen('map-screen');
  expect(findNativeHeader('Countries Map')?.props).toMatchObject({
    hidden: false,
    hideBackButton: false,
    largeTitle: false,
    translucent: true,
    color: chronicleLight.accent,
  });
  await goBackThroughNativeBar('map-screen');
  expect(await findScreen('countries-screen')).toBeTruthy();
});

it('opens from the button in the iPad header, which keeps its own back button', async () => {
  mockIsTablet = true;
  const countries = await openCountries();
  await fireEvent.press(countries.getByTestId('countries-map-button'));
  const map = await findScreen('map-screen');
  expect(map.getByText('Countries Map')).toBeOnTheScreen();
  expect(map.getByTestId('back-button')).toBeOnTheScreen();
  expect(findNativeHeader('Countries Map')).toBeUndefined();
});

it("opens a country's screen from its pin", async () => {
  const map = await openMap();
  const [germany] = await map.findAllByTestId('native-marker');
  await act(async () => germany.props.onPress());
  expect(await findScreen('country-detail-screen')).toBeTruthy();
  expect(screen).toHaveSearchParams({ country: 'Germany' });
});

it('starts on the busiest stretch of countries, no closer than a continent', async () => {
  const map = (await openMap()).getByTestId('native-map');
  // Berlin and New York are too far apart to fit: Germany (6 concerts) beats the United States
  // (2). One pin alone stays continent-wide, not zoomed to Berlin's streets.
  expect(map.props.initialRegion).toEqual({
    latitude: 52.52,
    longitude: 13.405,
    latitudeDelta: 30,
    longitudeDelta: 30,
  });
});

it('turns off the Google directions buttons a pin tap shows (an Android-only prop)', async () => {
  // A pin tap opens the country's screen instead.
  const map = (await openMap()).getByTestId('native-map');
  expect(map.props.toolbarEnabled).toBe(false);
});

// Last: it gives London its point back, which the tests above rely on it not having.
it('starts around the busiest stretch of countries, not centred on the busiest one', async () => {
  getTestDatabase().exec(
    `UPDATE cities SET coordsLat = 51.5074, coordsLong = -0.1278 WHERE name = 'London'`,
  );
  const map = (await openMap()).getByTestId('native-map');
  // Germany and the United Kingdom fit together (New York is an ocean away): the map starts
  // between Berlin and London. They sit closer than a continent, so it starts that wide.
  expect(map.props.initialRegion.latitude).toBeCloseTo((52.52 + 51.5074) / 2, 2);
  expect(map.props.initialRegion.longitude).toBeCloseTo((13.405 - 0.1278) / 2, 2);
});
