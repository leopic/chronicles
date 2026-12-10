import { Platform } from 'react-native';
import { screen } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { findNativeHeader, findScreen, launchApp, openTab } from '../../../test/screen';

let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

beforeAll(seedDatabase);

type MenuItem = {
  accessibilityLabel?: string;
  icon?: { name?: string };
  menu?: { items: { title?: string; subtitle?: string }[] };
};

/** The globe menu in the Venues header, as the native header gets it. */
const globeMenu = () =>
  (
    (findNativeHeader('Venues')?.props.headerRightBarButtonItems as MenuItem[] | undefined) ?? []
  ).find((item) => item.accessibilityLabel === 'Browse by place');

const stripButtons = () =>
  ['nav-continents', 'nav-countries', 'nav-cities'].filter((id) => screen.queryByTestId(id));

// The three ways into places looked like the sort chips under them. On an iPhone they're one
// globe menu in the bar; the seed has 2 continents, 3 countries and 3 cities.
it('puts continents, countries and cities in a header menu on an iPhone', async () => {
  mockIsTablet = false;
  await launchApp();
  await openTab('(venues)');
  await findScreen('venues-screen');
  expect(globeMenu()?.menu?.items.map(({ title, subtitle }) => [title, subtitle])).toEqual([
    ['Continents', '2 continents'],
    ['Countries', '3 countries'],
    ['Cities', '3 cities'],
  ]);
  expect(stripButtons()).toEqual([]);
});

// Android has the same globe menu in its top app bar ('@expo/ui' draws it), and keeps the sort
// chips in the list: no Sort menu in the bar.
it('puts them in a header menu on Android too, without a sort menu', async () => {
  mockIsTablet = false;
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  try {
    await launchApp();
    await openTab('(venues)');
    await findScreen('venues-screen');
    expect(globeMenu()?.menu?.items.map(({ title }) => title)).toEqual([
      'Continents',
      'Countries',
      'Cities',
    ]);
    expect(stripButtons()).toEqual([]);
    const items = (findNativeHeader('Venues')?.props.headerRightBarButtonItems ?? []) as MenuItem[];
    expect(items.map(({ accessibilityLabel }) => accessibilityLabel)).toEqual(['Browse by place']);
  } finally {
    platform.restore();
  }
});

// The iPad has no native header.
it('keeps the buttons in the list on the iPad', async () => {
  mockIsTablet = true;
  await launchApp();
  await openTab('(venues)');
  await findScreen('venues-screen');
  expect(stripButtons()).toEqual(['nav-continents', 'nav-countries', 'nav-cities']);
  expect(globeMenu()).toBeUndefined();
});
