import {
  fitPinsOnReady,
  fitRegion,
  pinsToFit,
  startRegion,
  type MapPin,
} from '@/components/mapPins';

const pin = (key: string, latitude: number, longitude: number, weight?: number): MapPin => ({
  key,
  latitude,
  longitude,
  label: key,
  accessibilityLabel: key,
  weight,
});

const keys = (pins: MapPin[]) => pins.map((p) => p.key).sort();

it('fits every pin, with a margin around them', () => {
  // Berlin and Hamburg.
  const region = fitRegion([pin('ber', 52.52, 13.4), pin('ham', 53.55, 9.99)]);
  expect(region.latitude).toBeCloseTo(53.035);
  expect(region.longitude).toBeCloseTo(11.695);
  expect(region.latitudeDelta).toBeCloseTo(1.03 * 1.5);
  expect(region.longitudeDelta).toBeCloseTo(3.41 * 1.5);
});

it('shows a whole city around a single pin', () => {
  expect(fitRegion([pin('ber', 52.52, 13.4)])).toEqual({
    latitude: 52.52,
    longitude: 13.4,
    latitudeDelta: 0.5,
    longitudeDelta: 0.5,
  });
});

it('falls back to the default start without pins', () => {
  expect(fitRegion([])).toEqual(startRegion([]));
});

it('never asks for more than the whole globe', () => {
  const region = fitRegion([pin('a', -80, -170), pin('b', 80, 170)]);
  expect(region.latitudeDelta).toBe(180);
  expect(region.longitudeDelta).toBe(360);
});

describe('pinsToFit', () => {
  it('keeps every pin when they fit', () => {
    const pins = [pin('ber', 52.5, 13.4), pin('ldn', 51.5, -0.1), pin('vie', 48.2, 16.4)];
    expect(pinsToFit(pins)).toBe(pins);
  });

  // Foo Fighters: four European cities, Mexico City and San José.
  it('keeps the stretch with the most concerts when they are too far apart', () => {
    const pins = [
      pin('mex', 19.4, -99.1, 2),
      pin('sjo', 9.9, -84.1, 1),
      pin('man', 53.5, -2.2, 1),
      pin('ber', 60.4, 5.3, 1),
      pin('hor', 55.9, 9.9, 1),
      pin('vie', 48.2, 16.4, 1),
    ];
    expect(keys(pinsToFit(pins))).toEqual(['ber', 'hor', 'man', 'vie']);
  });

  it('weighs the concerts, not the number of places', () => {
    const pins = [pin('nyc', 40.7, -74, 5), pin('ber', 52.5, 13.4, 1), pin('ham', 53.5, 10, 1)];
    expect(keys(pinsToFit(pins))).toEqual(['nyc']);
  });

  it('keeps pins exactly 45° apart together', () => {
    const pins = [pin('west', 50, -20), pin('east', 50, 25)];
    expect(pinsToFit(pins)).toBe(pins);
  });

  it('breaks a tie in concerts by more places, then the western stretch', () => {
    const pins = [pin('a', 0, -100, 2), pin('b', 0, 0, 1), pin('c', 0, 10, 1)];
    expect(keys(pinsToFit(pins))).toEqual(['b', 'c']);
    expect(keys(pinsToFit([pin('w', 0, -100), pin('e', 0, 0)]))).toEqual(['w']);
  });

  it('keeps an empty list empty', () => {
    expect(pinsToFit([])).toEqual([]);
  });
});

it('zooms one pin in no closer than the minimum span it is given', () => {
  expect(fitRegion([pin('ber', 52.52, 13.4)], 30)).toEqual({
    latitude: 52.52,
    longitude: 13.4,
    latitudeDelta: 30,
    longitudeDelta: 30,
  });
});

it('fits the map to pins far enough apart, not to one pin or neighbours closer than the span', () => {
  const berlin = pin('ber', 52.52, 13.4);
  expect(fitPinsOnReady([berlin])).toBe(false);
  // Amsterdam and Brussels: fitting them would zoom a countries map in to two cities.
  const amsterdam = pin('ams', 52.37, 4.9);
  const brussels = pin('bru', 50.85, 4.35);
  expect(fitPinsOnReady([amsterdam, brussels], 30)).toBe(false);
  expect(fitPinsOnReady([amsterdam, brussels])).toBe(true);
  // Lisbon and Helsinki: wider than a continent's span.
  expect(fitPinsOnReady([pin('lis', 38.7, -9.1), pin('hel', 60.2, 24.9)], 30)).toBe(true);
});
