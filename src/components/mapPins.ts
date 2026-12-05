import type { Region } from 'react-native-maps';

// One pin on a places map: a pill with a name ("Berlin") and an optional count badge.
export interface MapPin {
  key: string;
  latitude: number;
  longitude: number;
  label: string;
  count?: number;
  // What VoiceOver reads for the pin, e.g. "Berlin, 164 concerts".
  accessibilityLabel: string;
  // Opens the place's screen.
  onPress?: () => void;
}

// The view to start from: centred on the first pin (the busiest place), wide enough for a
// continent; the rest is a pan away.
const START_SPAN = 30;

export function startRegion(pins: MapPin[]): Region {
  const [first] = pins;
  return {
    latitude: first?.latitude ?? 51,
    longitude: first?.longitude ?? 10,
    latitudeDelta: START_SPAN,
    longitudeDelta: START_SPAN,
  };
}

// The view that shows every pin, with a margin so the edge pills aren't cut off. One pin (or
// pins close together) still gets a city-wide view, not a street. Used by the artist map, where
// every place matters as much as the busiest one. It does not wrap the date line: pins in
// Tokyo and Los Angeles span the Atlantic side.
const FIT_MARGIN = 1.5;
const FIT_MIN_SPAN = 0.5;

export function fitRegion(pins: MapPin[]): Region {
  if (pins.length === 0) return startRegion(pins);
  const latitudes = pins.map((pin) => pin.latitude);
  const longitudes = pins.map((pin) => pin.longitude);
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  const west = Math.min(...longitudes);
  const east = Math.max(...longitudes);
  return {
    latitude: (south + north) / 2,
    longitude: (west + east) / 2,
    // MapKit rejects a span past the whole globe.
    latitudeDelta: Math.min(Math.max((north - south) * FIT_MARGIN, FIT_MIN_SPAN), 180),
    longitudeDelta: Math.min(Math.max((east - west) * FIT_MARGIN, FIT_MIN_SPAN), 360),
  };
}

// Room around the fitted pins, in points: half a long pill ("Hamburg · 2024, 2026") at the
// sides, the see-through bar above and the tab bar below.
export const FIT_EDGE_PADDING = { top: 140, right: 90, bottom: 140, left: 90 };
