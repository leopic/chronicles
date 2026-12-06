import { router } from 'expo-router';
import { act, fireEvent, screen } from 'expo-router/testing-library';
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

// Seed: Berlin has 4 concerts, New York 2, London 2.
beforeAll(async () => {
  await seedDatabase();
  // A city setlist.fm sent without coordinates has no point to pin.
  getTestDatabase().exec(
    `UPDATE cities SET coordsLat = NULL, coordsLong = NULL WHERE name = 'London';`,
  );
});

async function openCity(city: string, country: string) {
  await launchApp();
  await act(async () =>
    router.navigate({ pathname: '/(venues)/city-detail', params: { city, country } }),
  );
  return findScreen('city-detail-screen');
}

it('shows the city on a still map, with the cities around it', async () => {
  const city = await openCity('New York', 'United States');
  const card = await city.findByTestId('city-map-card');
  expect(card.props.accessibilityLabel).toBe('Show New York on the cities map');

  // The map is hidden from VoiceOver: the card reads as one button.
  const hidden = { includeHiddenElements: true };
  const map = await city.findByTestId('native-map', hidden);
  // Centred on the city, not on the busiest one (Berlin), close enough to name its neighbours.
  expect(map.props.initialRegion).toEqual({
    latitude: 40.7128,
    longitude: -74.006,
    latitudeDelta: 3,
    longitudeDelta: 3,
  });
  // A picture: no panning, zooming or map controls.
  expect(map.props).toMatchObject({
    scrollEnabled: false,
    zoomEnabled: false,
    rotateEnabled: false,
    pitchEnabled: false,
    showsCompass: false,
    showsScale: false,
  });
  // The other cities are there too (off the card's edge here); a pin opens nothing.
  const pins = city.getAllByTestId('native-marker', hidden);
  expect(pins.map((pin) => pin.props.accessibilityLabel)).toEqual([
    'Berlin, 4 concerts',
    'New York, 2 concerts',
  ]);
  expect(pins.every((pin) => pin.props.onPress === undefined)).toBe(true);
});

it('shows no card for a city without coordinates', async () => {
  const city = await openCity('London', 'United Kingdom');
  // The venues load with the card's query; once they show, the card has had its answer.
  await city.findByText(/United Kingdom · /);
  await act(async () => {});
  expect(city.queryByTestId('city-map-card')).not.toBeOnTheScreen();
});

it('opens the cities map on the city', async () => {
  const city = await openCity('New York', 'United States');
  await fireEvent.press(await city.findByTestId('city-map-card'));
  const map = await findScreen('map-screen');
  expect((await map.findByTestId('native-map')).props.initialRegion).toMatchObject({
    latitude: 40.7128,
    longitude: -74.006,
  });
  // The full map's pins still open their city.
  const pins = map.getAllByTestId('native-marker');
  expect(pins.every((pin) => typeof pin.props.onPress === 'function')).toBe(true);
  expect(screen).toHaveSearchParams({ city: expect.any(String) });
});
