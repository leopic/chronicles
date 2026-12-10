import { Platform } from 'react-native';

/**
 * On a phone the bar holds the way into continents, countries and cities: one globe button with
 * a native menu (VenueToolbar), like the Dashboard's sync and settings. On Android that is the
 * Material top app bar's menu ('@expo/ui' draws it). The iPad has no native header, so it keeps
 * VenueGeoStrip in the list.
 */
export const geoMenuInHeader = (underLargeTitle: boolean) =>
  underLargeTitle && (Platform.OS === 'ios' || Platform.OS === 'android');
