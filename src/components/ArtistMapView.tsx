import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import { formatYearSpans } from '@/utils/yearSpans';
import MapPinsView from './MapPinsView';
import type { MapPin } from './mapPins';

// Every city where you saw the artist, as a pill with the years: "Hamburg · 2024, 2026". No
// count, and the map starts with every city in view, or the busiest stretch of them when they
// are too far apart for MapKit (pinsToFit). A pin opens nothing: the city's screen lives in the
// Venues tab.
export default function ArtistMapView({ artistMbid }: { artistMbid: string }) {
  const { t } = useTranslation();

  const loadPins = useCallback(async (): Promise<MapPin[]> => {
    const cities = await dbOperations.getArtistCityMapPins(artistMbid);
    return cities.map((city) => {
      // No concert with a date there: the city alone.
      const years = formatYearSpans((city.years ?? '').split(',').map(Number));
      return {
        key: city.id,
        latitude: city.latitude,
        longitude: city.longitude,
        label: years ? `${city.city} · ${years}` : city.city,
        accessibilityLabel: years ? `${city.city}, ${years}` : city.city,
        weight: city.concertCount,
      };
    });
  }, [artistMbid]);

  return (
    <MapPinsView
      loadPins={loadPins}
      emptyTitle={t('map.noArtistCities')}
      emptySubtitle={t('map.noDataSubtitle')}
      fitAll
    />
  );
}
