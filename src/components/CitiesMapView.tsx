import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import MapPinsView from './MapPinsView';
import { cityRegion, type MapPin } from './mapPins';
import { toCityPins } from './cityPins';

interface Props {
  // Start on this city (its id), as opened from the city's map card.
  focusCityId?: string;
}

// Every city with a concert, as one pill with its concert count. setlist.fm gives coordinates
// per city, not per venue, so a pin per venue stacked every venue of a city on one point.
export default function CitiesMapView({ focusCityId }: Props) {
  const { t } = useTranslation();
  const router = useRouter();

  const loadPins = useCallback(
    async (): Promise<MapPin[]> =>
      toCityPins(await dbOperations.getCityMapPins(), t, (city) =>
        router.push({
          pathname: '/(venues)/city-detail',
          params: { city: city.city, country: city.country },
        }),
      ),
    [t, router],
  );

  const focused = (pins: MapPin[]) => {
    const pin = pins.find((p) => p.key === focusCityId);
    return pin && cityRegion(pin);
  };

  return (
    <MapPinsView
      loadPins={loadPins}
      emptyTitle={t('map.noData')}
      emptySubtitle={t('map.noDataSubtitle')}
      regionFor={focusCityId ? focused : undefined}
    />
  );
}
