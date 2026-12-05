import React from 'react';
import { useTranslation } from 'react-i18next';
import CountriesMapView from '@/components/CountriesMapView';
import MapScreen from '@/components/MapScreen';

export default function CountriesMapScreen() {
  const { t } = useTranslation();
  return (
    <MapScreen title={t('map.countriesTitle')} subtitle={t('map.countriesSubtitle')}>
      <CountriesMapView />
    </MapScreen>
  );
}
