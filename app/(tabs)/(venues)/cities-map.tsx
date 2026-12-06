import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams, usePreventZoomTransitionDismissal } from 'expo-router';
import { useTranslation } from 'react-i18next';
import CitiesMapView from '@/components/CitiesMapView';
import MapScreen from '@/components/MapScreen';
import CityMapZoomTarget from '@/components/venues/CityMapZoomTarget';

// How far in from the leading edge a swipe back can start, as with a pushed screen.
const EDGE_SWIPE_WIDTH = 24;

export default function CitiesMapScreen() {
  const { t } = useTranslation();
  // A city's map card opens the map on that city.
  const { city } = useLocalSearchParams<{ city?: string }>();
  const focusCityId = [city].flat()[0];
  // Opened from a city's map card, the screen zooms in, and a zoomed screen closes on a pinch or
  // a swipe down: a map's own zoom and pan. Only a gesture from the leading edge closes it (the
  // usual swipe back), or the back button.
  usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { maxX: EDGE_SWIPE_WIDTH } });
  return (
    <MapScreen title={t('map.title')} subtitle={t('map.subtitle')}>
      <View style={styles.fill}>
        <CitiesMapView focusCityId={focusCityId} />
        {/* The card's zoom lands here (iOS); opened from the Cities list, there's no card. */}
        {focusCityId && <CityMapZoomTarget />}
      </View>
    </MapScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
