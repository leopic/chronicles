import { Platform } from 'react-native';

/**
 * On an iPhone a list's order is picked from a Sort By menu in the native bar (headerSortMenu),
 * like the Music app, so no pills sit under the search field. Android keeps them as Material filter
 * chips under the search field, and the iPad has no native header on these lists, so both keep
 * the sort pills.
 */
export const sortMenuInHeader = (underLargeTitle: boolean) =>
  underLargeTitle && Platform.OS === 'ios';
