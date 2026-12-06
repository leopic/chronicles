import { useEffect, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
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
const MAP_CARD_HEIGHT = 180;

interface Props {
  city: string;
  country: string;
}

// A city's place on the map, with the cities around it, as a still picture. A tap opens the
// cities map there. A city without coordinates from setlist.fm shows no card.
export default function CityMapCard({ city, country }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useChronicleColors();
  const { lastSyncTimestamp } = useSyncContext();
  const [map, setMap] = useState<{ cityId: string; pins: MapPin[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cities = await dbOperations.getCityMapPins();
        const here = cities.find((c) => c.city === city && c.country === country);
        if (!cancelled) setMap(here ? { cityId: here.id, pins: toCityPins(cities, t) } : null);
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
  });

  return (
    <Pressable
      testID="city-map-card"
      style={({ pressed }) => [styles.card, { opacity: pressed ? 0.8 : 1 }]}
      onPress={() =>
        router.push({ pathname: '/(venues)/cities-map', params: { city: map.cityId } })
      }
      accessibilityRole="button"
      accessibilityLabel={t('map.openCity', { city })}
    >
      {/* The map is a picture here: its pins and gestures don't take the touch from the card. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden>
        <PlacesMap pins={map.pins} region={cityRegion(pin)} still />
      </View>
    </Pressable>
  );
}
