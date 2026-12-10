import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import MapPinsView from './MapPinsView';
import { START_SPAN, type MapPin } from './mapPins';

// Every country with a concert, as one pill with its concert count, on its busiest city
// (setlist.fm has no country coordinates).
export default function CountriesMapView() {
  const { t } = useTranslation();
  const router = useRouter();

  const loadPins = useCallback(async (): Promise<MapPin[]> => {
    const countries = await dbOperations.getCountryMapPins();
    return countries.map((country) => ({
      key: country.code,
      latitude: country.latitude,
      longitude: country.longitude,
      label: country.country,
      count: country.concertCount,
      weight: country.concertCount,
      accessibilityLabel: `${country.country}, ${t('common.concert', { count: country.concertCount })}`,
      onPress: () =>
        router.push({
          pathname: '/(venues)/country-detail',
          params: { country: country.country },
        }),
    }));
  }, [t, router]);

  return (
    <MapPinsView
      loadPins={loadPins}
      emptyTitle={t('map.noCountries')}
      emptySubtitle={t('map.noCountriesSubtitle')}
      // A handful of countries: start with them all in view, not on the busiest one with a
      // continent of sea around it. Too far apart, the busiest stretch of them (pinsToFit).
      fitAll
      fitMinSpan={START_SPAN}
    />
  );
}
