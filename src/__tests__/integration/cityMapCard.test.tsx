import { router } from 'expo-router';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp } from '../../../test/screen';

// Seed: Berlin has 4 concerts, New York 2, London 2.
beforeAll(async () => {
  await seedDatabase();
  getTestDatabase().exec(`
    -- A city setlist.fm sent without coordinates has no point to pin.
    UPDATE cities SET coordsLat = NULL, coordsLong = NULL WHERE name = 'London';
    -- Two cities with one name in one country; the one in Maine is New York's neighbour.
    INSERT INTO cities (id, name, state, stateCode, countryCode, coordsLat, coordsLong)
    VALUES ('city-pdx', 'Portland', 'Oregon', 'OR', 'US', 45.52, -122.68),
           ('city-pwm', 'Portland', 'Maine', 'ME', 'US', 43.66, -70.26);
    INSERT INTO venues (id, name, cityId, url)
    VALUES ('venue-pdx', 'Crystal Ballroom', 'city-pdx', 'https://www.setlist.fm/venue/pdx.html'),
           ('venue-pwm', 'State Theatre', 'city-pwm', 'https://www.setlist.fm/venue/pwm.html');
    INSERT INTO setlists (id, artistMbid, venueId, eventDate, url)
    VALUES ('set-pdx', 'artist-1', 'venue-pdx', '01-06-2023', 'https://www.setlist.fm/setlist/pdx.html'),
           ('set-pdx2', 'artist-1', 'venue-pdx', '02-06-2023', 'https://www.setlist.fm/setlist/pdx2.html'),
           ('set-pwm', 'artist-1', 'venue-pwm', '03-06-2023', 'https://www.setlist.fm/setlist/pwm.html');
  `);
});

afterEach(() => jest.restoreAllMocks());

// The card reads the city pins once the venues are in; resolves when that read is done.
function cityPinsRead() {
  const real = dbOperations.getCityMapPins.bind(dbOperations);
  let done: Promise<unknown> = Promise.resolve();
  jest.spyOn(dbOperations, 'getCityMapPins').mockImplementation(() => {
    const read = real();
    done = read;
    return read;
  });
  return () => done;
}

async function openCity(city: string, country: string) {
  await launchApp();
  await act(async () =>
    router.navigate({ pathname: '/(venues)/city-detail', params: { city, country } }),
  );
  return findScreen('city-detail-screen');
}

// The map is hidden from VoiceOver (the card reads as one button), so queries ask for it.
const hidden = { includeHiddenElements: true };

it('shows the city on a still map, with the cities around it', async () => {
  const city = await openCity('New York', 'United States');
  const card = await city.findByTestId('city-map-card');
  expect(card.props.accessibilityLabel).toBe('Show New York on the cities map');

  // VoiceOver and touches see only the card, not the map in it.
  expect(city.queryByTestId('native-map')).not.toBeOnTheScreen();
  expect(city.getByTestId('city-map-card-picture', hidden).props).toMatchObject({
    pointerEvents: 'none',
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
  });

  const map = city.getByTestId('native-map', hidden);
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
  // The neighbours only (Portland, Maine), not Berlin or Oregon; a pin opens nothing.
  const pins = city.getAllByTestId('native-marker', hidden);
  expect(pins.map((pin) => pin.props.coordinate)).toEqual([
    { latitude: 40.7128, longitude: -74.006 },
    { latitude: 43.66, longitude: -70.26 },
  ]);
  expect(pins.every((pin) => pin.props.onPress === undefined)).toBe(true);
});

it('shows no card for a city without coordinates', async () => {
  const read = cityPinsRead();
  const city = await openCity('London', 'United Kingdom');
  await city.findByText(/United Kingdom · /);
  await act(async () => {
    await read();
  });
  expect(dbOperations.getCityMapPins).toHaveBeenCalled();
  expect(city.queryByTestId('city-map-card')).not.toBeOnTheScreen();
});

it('shows the card once the same read answers for a city with coordinates', async () => {
  const read = cityPinsRead();
  const city = await openCity('New York', 'United States');
  await city.findByText(/United States · /);
  await act(async () => {
    await read();
  });
  expect(city.getByTestId('city-map-card')).toBeOnTheScreen();
});

it('opens the cities map on the city', async () => {
  const city = await openCity('New York', 'United States');
  await fireEvent.press(await city.findByTestId('city-map-card'));
  const map = await findScreen('map-screen');
  expect((await map.findByTestId('native-map')).props.initialRegion).toMatchObject({
    latitude: 40.7128,
    longitude: -74.006,
  });
  expect(screen).toHaveSearchParams({ city: 'city-1' });
  // The full map's pins still open their city.
  const pins = map.getAllByTestId('native-marker');
  expect(pins.every((pin) => typeof pin.props.onPress === 'function')).toBe(true);
});
