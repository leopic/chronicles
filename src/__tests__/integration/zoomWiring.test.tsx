import { Dimensions } from 'react-native';
import { IMAGE_SOURCE_VERSION } from '@/services/artistImageService';
import { router } from 'expo-router';
import { Space } from '@/utils/spacing';
import { act, fireEvent, within } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

// Jest has no native zoom views, so ZoomSource keeps the plain photo there. Stand markers in for
// expo-router's zoom pieces, and tell ZoomSource the views exist, to see what wraps what. The
// dismissal hook records what a zoomed screen allows.
const mockPreventDismissal = jest.fn();
jest.mock('expo-router', () => {
  const actual = jest.requireActual('expo-router');
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const marker =
    (testID: string) =>
    ({ children }: { children: unknown }) =>
      createElement(View, { testID }, children);
  return {
    ...actual,
    // Called late: the test imports expo-router before mockPreventDismissal is set.
    usePreventZoomTransitionDismissal: (...args: unknown[]) => mockPreventDismissal(...args),
    Link: Object.assign(actual.Link, {
      AppleZoom: marker('apple-zoom'),
      AppleZoomTarget: marker('apple-zoom-target'),
    }),
  };
});

const PHOTO = 'https://cdn.example/artist/x/250x250-000000-80-0-0.jpg';

beforeAll(async () => {
  // ZoomSource reads this once, when it loads, and the app's modules load with launchApp: a
  // static import of a route above would load it too early.
  (globalThis as { RN$Bridgeless?: boolean }).RN$Bridgeless = true;
  await seedDatabase();
  getTestDatabase().exec(`
    INSERT OR REPLACE INTO metadata (key, value) VALUES ('imageSource', '${IMAGE_SOURCE_VERSION}');
    UPDATE artists SET imageUrl = '', imageColor = '';
    UPDATE artists SET imageUrl = '${PHOTO}' WHERE mbid = 'artist-1';
  `);
});

afterAll(() => {
  delete (globalThis as { RN$Bridgeless?: boolean }).RN$Bridgeless;
});

beforeEach(async () => {
  global.fetch = jest.fn(async () => ({ ok: false })) as unknown as typeof fetch;
  await launchApp();
});

it("zooms a grid tile's photo, and only the photo, into the artist screen's hero", async () => {
  await openTab('(artists)');
  const artists = await findScreen('artists-screen');
  const tile = within(artists.getByTestId('artist-artist-1'));

  const zoom = within(tile.getByTestId('apple-zoom'));
  expect(zoom.getByTestId('artist-photo')).toBeTruthy();
  // The name and the count badge stay behind.
  expect(zoom.queryByText('Radiohead')).toBeNull();
  expect(zoom.queryByTestId('artist-tile-count')).toBeNull();

  await fireEvent.press(artists.getByTestId('artist-artist-1'));
  const artist = await findScreen('artist-concerts-screen');
  const target = artist.getByTestId('apple-zoom-target', { includeHiddenElements: true });
  expect(within(target).getByTestId('artist-hero', { includeHiddenElements: true })).toBeTruthy();
});

it("zooms a city's map card into the cities map, which closes only from the leading edge", async () => {
  await act(async () =>
    router.navigate({
      pathname: '/(venues)/city-detail',
      params: { city: 'Berlin', country: 'Germany' },
    }),
  );
  const city = await findScreen('city-detail-screen');
  const card = within(await city.findByTestId('city-map-card'));
  // The map grows into the next screen; it fills the whole of it, so it needs no target.
  const zoom = within(card.getByTestId('apple-zoom', { includeHiddenElements: true }));
  expect(zoom.getByTestId('native-map', { includeHiddenElements: true })).toBeTruthy();

  await fireEvent.press(city.getByTestId('city-map-card'));
  const map = await findScreen('map-screen');
  // It lands on a band of the card's shape in the middle, where the map starts on the city, so
  // the tall map doesn't shrink back over the venues.
  const target = map.getByTestId('apple-zoom-target', { includeHiddenElements: true });
  const band = within(target).getByTestId('city-map-zoom-target', { includeHiddenElements: true });
  // The card's shape: the screen's width, and the card's height scaled to it (the card is the
  // screen less its two edge margins wide, 180 pt high).
  const { width, height } = band.props.style;
  const cardWidth = Dimensions.get('window').width - 2 * Space.edge;
  expect(width).toBe(Dimensions.get('window').width);
  expect(height / width).toBeCloseTo(180 / cardWidth);
  // A pinch or a swipe down is the map's own zoom and pan, not a way out.
  expect(mockPreventDismissal).toHaveBeenCalledWith({
    unstable_dismissalBoundsRect: { maxX: 24 },
  });
});

it('has no zoom target on the cities map opened from the Cities list', async () => {
  await act(async () => router.navigate('/(venues)/cities-map'));
  const map = await findScreen('map-screen');
  expect(map.queryByTestId('apple-zoom-target', { includeHiddenElements: true })).toBeNull();
});
