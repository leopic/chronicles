import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import ArtistMapView from '@/components/ArtistMapView';
import MapScreen from '@/components/MapScreen';

// The back button already names the artist, so the title is the map's; the name comes with the
// link for the iPad's subtitle.
export default function ArtistMapScreen() {
  const { t } = useTranslation();
  const { artist, name } = useLocalSearchParams<{ artist: string; name?: string }>();
  return (
    <MapScreen title={t('map.title')} subtitle={t('map.artistSubtitle', { name })}>
      <ArtistMapView artistMbid={artist} />
    </MapScreen>
  );
}
