import { requireOptionalNativeModule } from 'expo';

export interface FoundPlace {
  name: string;
  latitude: number;
  longitude: number;
}

interface VenueSearchModule {
  searchPlace(
    query: string,
    latitude: number,
    longitude: number,
    radiusMeters: number,
  ): Promise<FoundPlace | null>;
}

// Apple Maps search, iOS only: null on Android and on the web, which keep the city's point.
export default requireOptionalNativeModule<VenueSearchModule>('VenueSearch');

// The error code the module throws when Apple asks it to slow down.
export const THROTTLED = 'ERR_THROTTLED';
