import { useEffect, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import { useSyncContext } from '@/contexts/SyncContext';
import { useChronicleColors } from '@/utils/colors';
import { Space } from '@/utils/spacing';
import { Corner } from '@/utils/radius';
import PlacesMap from '../PlacesMap';
import { cityRegion, type MapPin } from '../mapPins';
import { toCityPins } from '../cityPins';
// Tall enough for the city and a ring of neighbours, short enough that the venues start above
// the fold.
import { MAP_CARD_HEIGHT } from './cityMapCardSize';
import { ZoomLinkContext, ZoomSource } from '../ui';

// Only the cities the card can show, with a margin for a pill that hangs in from the edge: a
// MapKit marker is a view, and a city's screen needs no marker for every city you've been to.
const NEARBY_SPAN = 12;

function nearby(pins: MapPin[], here: { latitude: number; longitude: number }) {
  return pins.filter(
    (pin) =>
      Math.abs(pin.latitude - here.latitude) <= NEARBY_SPAN / 2 &&
      Math.abs(pin.longitude - here.longitude) <= NEARBY_SPAN / 2,
  );
}

interface Props {
  city: string;
  country: string;
}

// A city's place on the map, with the cities around it, as a still picture. A tap opens the
// cities map there: on iOS the card grows into it (zoom transition) and shrinks back on the way
// out. A city without coordinates from setlist.fm shows no card.
export default function CityMapCard({ city, country }: Props) {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  const { lastSyncTimestamp } = useSyncContext();
  const [map, setMap] = useState<{ cityId: string; pins: MapPin[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cities = await dbOperations.getCityMapPins();
        // The screen lists every city of that name in the country (the two Portlands); the busiest
        // one's point stands for them.
        const here = cities.find((c) => c.city === city && c.country === country);
        if (!cancelled)
          setMap(here ? { cityId: here.id, pins: nearby(toCityPins(cities, t), here) } : null);
      } catch (error) {
        // The venues below still show; the card is extra.
        console.error('Failed to load the city map:', error);
        if (!cancelled) setMap(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [city, country, lastSyncTimestamp, t]);

  const pin = map?.pins.find((p) => p.key === map.cityId);
  if (!map || !pin) return null;

  const styles = StyleSheet.create({
    card: {
      height: MAP_CARD_HEIGHT,
      marginHorizontal: Space.edge,
      marginTop: Space.s8,
      marginBottom: Space.s12,
      ...Corner.md,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    fill: { flex: 1 },
  });

  return (
    // The size sits on a view around the link: the link's child can drop the Pressable's style.
    <View style={styles.card}>
      <ZoomLinkContext value>
        <Link href={{ pathname: '/(venues)/cities-map', params: { city: map.cityId } }} asChild>
          <Pressable
            testID="city-map-card"
            style={styles.fill}
            accessibilityRole="button"
            // Link sets role="link", which wins over accessibilityRole; the card opens a screen,
            // like the rows, so it's a button.
            role="button"
            accessibilityLabel={t('map.openCity', { city })}
          >
            {/* The map grows into the cities map. It is a picture here: its pins and gestures
              don't take the touch from the card. */}
            <ZoomSource>
              <View
                testID="city-map-card-picture"
                style={StyleSheet.absoluteFill}
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <PlacesMap pins={map.pins} region={cityRegion(pin)} still />
              </View>
            </ZoomSource>
          </Pressable>
        </Link>
      </ZoomLinkContext>
    </View>
  );
}
