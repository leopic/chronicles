import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import MapPinsView from './MapPinsView';
import type { MapPin } from './mapPins';

// Every city with a concert, as one pill with its concert count. setlist.fm gives coordinates
// per city, not per venue, so a pin per venue stacked every venue of a city on one point.
export default function CitiesMapView() {
  const { t } = useTranslation();
  const router = useRouter();

  const loadPins = useCallback(async (): Promise<MapPin[]> => {
    const cities = await dbOperations.getCityMapPins();
    return cities.map((city) => ({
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
    }));
  }, [t, router]);

  return (
    <MapPinsView
      loadPins={loadPins}
      emptyTitle={t('map.noData')}
      emptySubtitle={t('map.noDataSubtitle')}
    />
  );
}
