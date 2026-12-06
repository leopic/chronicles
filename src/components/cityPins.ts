import type { TFunction } from 'i18next';
import type { CityMapPin } from '@/database/operations';
import type { MapPin } from './mapPins';

// One pill per city with its concert count, shared by the cities map and a city's map card.
export function toCityPins(
  cities: CityMapPin[],
  t: TFunction,
  onPress?: (city: CityMapPin) => void,
): MapPin[] {
  return cities.map((city) => ({
    key: city.id,
    latitude: city.latitude,
    longitude: city.longitude,
    label: city.city,
    count: city.concertCount,
    accessibilityLabel: `${city.city}, ${t('common.concert', { count: city.concertCount })}`,
    onPress: onPress && (() => onPress(city)),
  }));
}
