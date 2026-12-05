import { router } from 'expo-router';
import { act, screen, within } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp } from '../../../test/screen';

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

async function openMap() {
  await launchApp();
  await act(async () => router.push('/(stats)/map'));
  return findScreen('map-screen');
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
