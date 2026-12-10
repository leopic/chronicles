import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import { Space } from '@/utils/spacing';
import PlacesMap from './PlacesMap';
import type { Region } from 'react-native-maps';
import type { MapPin } from './mapPins';

interface MapPinsViewProps {
  // Reads the pins from the database. Keep it stable (useCallback): a new one loads again.
  loadPins: () => Promise<MapPin[]>;
  // Shown when no place has a point to pin.
  emptyTitle: string;
  emptySubtitle: string;
  // Start with every pin in view (see PlacesMap).
  fitAll?: boolean;
  // See PlacesMap.
  fitMinSpan?: number;
  // Where to start, once the pins are in (see PlacesMap's region).
  regionFor?: (pins: MapPin[]) => Region | undefined;
}

// A places map with its loading, empty and error states, shared by the cities, countries and artist maps.
export default function MapPinsView({
  loadPins,
  emptyTitle,
  emptySubtitle,
  fitAll = false,
  fitMinSpan,
  regionFor,
}: MapPinsViewProps) {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  const styles = StyleSheet.create({
    centered: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: Space.s48,
      backgroundColor: colors.background,
    },
    loadingText: { ...Type.body, marginTop: Space.s12, color: colors.textSecondary },
    emptyText: {
      ...Type.headline,
      color: colors.textPrimary,
      textAlign: 'center',
      marginBottom: Space.s12,
    },
    emptySubtext: { ...Type.subheadline, color: colors.textSecondary, textAlign: 'center' },
  });

  const [pins, setPins] = useState<MapPin[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await loadPins();
        if (!cancelled) setPins(loaded);
      } catch (error) {
        console.error('Failed to load the map pins:', error);
        if (!cancelled) {
          Alert.alert(t('common.error'), t('map.loadFailed'));
          setFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadPins, t]);

  if (failed) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>{t('map.loadFailed')}</Text>
      </View>
    );
  }

  if (pins === null) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.loadingText}>{t('map.loading')}</Text>
      </View>
    );
  }

  if (pins.length === 0) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>{emptyTitle}</Text>
        <Text style={styles.emptySubtext}>{emptySubtitle}</Text>
      </View>
    );
  }

  return (
    <PlacesMap pins={pins} fitAll={fitAll} fitMinSpan={fitMinSpan} region={regionFor?.(pins)} />
  );
}
