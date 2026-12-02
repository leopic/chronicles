import { View } from 'react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import ArtistsLayout from '../../../app/(tabs)/(artists)/_layout';
import ConcertsLayout from '../../../app/(tabs)/(concerts)/_layout';
import VenuesLayout from '../../../app/(tabs)/(venues)/_layout';
import StatsLayout from '../../../app/(tabs)/(stats)/_layout';
import HomeLayout from '../../../app/(tabs)/(home)/_layout';
import { findNativeHeader, headerSearchBar } from '../../../test/screen';

let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));
afterEach(() => {
  mockIsTablet = false;
});

// A tab's large title and search field come from its layout, so iOS builds the header with
// both before the screen renders. When the screen added the field a render later, iOS
// collapsed the large title and the list jumped on the tab's first visit (#286). The screen
// here is blank: everything in the header comes from the layout.
const blankScreen = () => <View testID="blank" />;

it.each([
  ['Artists', ArtistsLayout, 'Search artists...'],
  ['My Concerts', ConcertsLayout, 'Search by artist, venue, city...'],
  ['Venues', VenuesLayout, 'Search venues, cities, countries...'],
])(
  'builds the %s header with its large title and search field',
  async (title, Layout, placeholder) => {
    await renderRouter({ _layout: Layout, index: blankScreen });
    expect(await screen.findByTestId('blank')).toBeOnTheScreen();
    expect(findNativeHeader(title)?.props).toMatchObject({ largeTitle: true, hidden: false });
    expect(headerSearchBar(placeholder)).toBeDefined();
  },
);

it.each([
  ['Stats', StatsLayout],
  ['Chronicles', HomeLayout],
])('builds the %s header with its large title', async (title, Layout) => {
  await renderRouter({ _layout: Layout, index: blankScreen });
  expect(await screen.findByTestId('blank')).toBeOnTheScreen();
  expect(findNativeHeader(title)?.props).toMatchObject({ largeTitle: true, hidden: false });
});

it.each([
  ['Stats', StatsLayout],
  ['Chronicles', HomeLayout],
])('leaves the %s header to the screen on an iPad', async (title, Layout) => {
  mockIsTablet = true;
  await renderRouter({ _layout: Layout, index: blankScreen });
  expect(await screen.findByTestId('blank')).toBeOnTheScreen();
  expect(findNativeHeader(title)).toBeUndefined();
});

it('leaves the header alone on an iPad, which draws its own search field', async () => {
  mockIsTablet = true;
  await renderRouter({ _layout: ArtistsLayout, index: blankScreen });
  expect(await screen.findByTestId('blank')).toBeOnTheScreen();
  expect(headerSearchBar('Search artists...')).toBeUndefined();
});
