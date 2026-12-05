import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import { Space } from '@/utils/spacing';
import PlacesMap from './PlacesMap';
import type { MapPin } from './mapPins';

// Every city with a concert, as one pill with its concert count. setlist.fm gives coordinates
// per city, not per venue, so a pin per venue stacked every venue of a city on one point.
export default function CitiesMapView() {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  const router = useRouter();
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
        const cities = await dbOperations.getCityMapPins();
        if (cancelled) return;
        setPins(
          cities.map((city) => ({
            key: city.id,
            latitude: city.latitude,
            longitude: city.longitude,
            label: city.city,
            count: city.concertCount,
            accessibilityLabel: `${city.city}, ${t('common.concert', { count: city.concertCount })}`,
            onPress: () =>
              router.push({
                pathname: '/(venues)/city-detail',
                params: { city: city.city, country: city.country },
              }),
          })),
        );
      } catch (error) {
        console.error('Failed to load cities for the map:', error);
        if (!cancelled) {
          Alert.alert(t('common.error'), t('map.loadFailed'));
          setFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t, router]);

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
        <Text style={styles.emptyText}>{t('map.noData')}</Text>
        <Text style={styles.emptySubtext}>{t('map.noDataSubtitle')}</Text>
      </View>
    );
  }

  return <PlacesMap pins={pins} />;
}
