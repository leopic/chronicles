import React from 'react';
import { useTranslation } from 'react-i18next';
import CitiesMapView from '@/components/CitiesMapView';
import MapScreen from '@/components/MapScreen';

export default function CitiesMapScreen() {
  const { t } = useTranslation();
  return (
    <MapScreen title={t('map.title')} subtitle={t('map.subtitle')}>
      <CitiesMapView />
    </MapScreen>
  );
}
