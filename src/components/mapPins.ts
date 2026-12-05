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
