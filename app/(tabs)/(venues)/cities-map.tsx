import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import CitiesMapView from '@/components/CitiesMapView';
import MapScreen from '@/components/MapScreen';

export default function CitiesMapScreen() {
  const { t } = useTranslation();
  // A city's map card opens the map on that city.
  const { city } = useLocalSearchParams<{ city?: string }>();
  return (
    <MapScreen title={t('map.title')} subtitle={t('map.subtitle')}>
      <CitiesMapView focusCityId={[city].flat()[0]} />
    </MapScreen>
  );
}
