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
  // How much the place counts when not every pin fits (pinsToFit): its concerts. Default 1.
  weight?: number;
}

// The view to start from: centred on the first pin (the busiest place), wide enough for a
// continent; the rest is a pan away.
export const START_SPAN = 30;

export function startRegion(pins: MapPin[]): Region {
  const [first] = pins;
  return {
    latitude: first?.latitude ?? 51,
    longitude: first?.longitude ?? 10,
    latitudeDelta: START_SPAN,
    longitudeDelta: START_SPAN,
  };
}

// The view around one city: wide enough for its neighbours (Berlin with Potsdam and Leipzig),
// close enough that their pills don't pile up.
const CITY_SPAN = 3;

export function cityRegion(pin: MapPin): Region {
  return {
    latitude: pin.latitude,
    longitude: pin.longitude,
    latitudeDelta: CITY_SPAN,
    longitudeDelta: CITY_SPAN,
  };
}

// The view that shows every pin, with a margin so the edge pills aren't cut off. One pin (or
// pins close together) still gets a city-wide view, not a street. Used by the artist map, where
// every place matters as much as the busiest one. It does not wrap the date line: pins in
// Tokyo and Los Angeles span the Atlantic side.
const FIT_MARGIN = 1.5;
const FIT_MIN_SPAN = 0.5;

// minSpan: the closest it zooms in (START_SPAN keeps a lone country's pin from zooming to its city).
export function fitRegion(pins: MapPin[], minSpan = FIT_MIN_SPAN): Region {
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
    latitudeDelta: Math.min(Math.max((north - south) * FIT_MARGIN, minSpan), 180),
    longitudeDelta: Math.min(Math.max((east - west) * FIT_MARGIN, minSpan), 360),
  };
}

// Whether to fit the map to the pins once it has its size (PlacesMap): not one pin, and not pins
// closer together than minSpan (two countries next door), which the fit would zoom in past.
export function fitPinsOnReady(pins: MapPin[], minSpan = FIT_MIN_SPAN): boolean {
  if (pins.length < 2) return false;
  const { latitudeDelta, longitudeDelta } = fitRegion(pins, minSpan);
  return latitudeDelta > minSpan || longitudeDelta > minSpan;
}

// Room around the fitted pins, in points: half a long pill ("Hamburg · 2024, 2026") at the
// sides, the see-through bar above and the tab bar below.
export const FIT_EDGE_PADDING = { top: 140, right: 90, bottom: 140, left: 90 };

// MapKit won't zoom a portrait phone out past about 89° of longitude from code (a pinch goes
// further), and the edge padding takes about half of that. Pins wider apart than this can't
// all show with their labels.
const MAX_FIT_SPAN = 45;

// The pins to start the map on: all of them when they fit, else the stretch of longitude
// MAX_FIT_SPAN wide that holds the most concerts (Foo Fighters: the four European cities, not
// an ocean with half pills at both edges). The rest are a pan away.
export function pinsToFit(pins: MapPin[]): MapPin[] {
  const byLongitude = [...pins].sort((a, b) => a.longitude - b.longitude);
  const first = byLongitude[0];
  const last = byLongitude[byLongitude.length - 1];
  if (!first || last.longitude - first.longitude <= MAX_FIT_SPAN) return pins;

  let best: MapPin[] = [];
  let bestWeight = -1;
  byLongitude.forEach((west, start) => {
    const stretch = byLongitude
      .slice(start)
      .filter((pin) => pin.longitude - west.longitude <= MAX_FIT_SPAN);
    const weight = stretch.reduce((sum, pin) => sum + (pin.weight ?? 1), 0);
    // Ties go to more places, then to the stretch found first (the western one).
    if (weight > bestWeight || (weight === bestWeight && stretch.length > best.length)) {
      best = stretch;
      bestWeight = weight;
    }
  });
  return best;
}
