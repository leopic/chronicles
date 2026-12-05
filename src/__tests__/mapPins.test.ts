import { fitRegion, startRegion, type MapPin } from '@/components/mapPins';

const pin = (key: string, latitude: number, longitude: number): MapPin => ({
  key,
  latitude,
  longitude,
  label: key,
  accessibilityLabel: key,
});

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
