import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { ScrollView } from 'react-native';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import {
  findScreen,
  focusHeaderSearch,
  launchApp,
  openTab,
  pickSort,
  pressHeaderMenuItem,
  typeInHeaderSearch,
} from '../../../test/screen';

beforeAll(seedDatabase);

// Search, year and sort sit above the list. New results must start at the top, not where
// the user had scrolled to in the old ones.

// Under Jest, ScrollView is React Native's mock: every instance shares one scrollTo jest.fn,
// LegendList's inner ScrollView too.
const scrollTo = ScrollView.prototype.scrollTo as jest.Mock;

beforeEach(async () => {
  await launchApp();
  scrollTo.mockClear();
});

// Scroll the screen's list to y, as a drag would. The seed lists are short, so the
// content size is set by hand.
async function scrollDown(screenId: string, y: number) {
  const [list] = screen
    .getByTestId(screenId)
    .queryAll((n) => n.type === 'RCTScrollView' && !n.props.horizontal);
  await fireEvent.scroll(list, {
    nativeEvent: {
      contentOffset: { x: 0, y },
      contentSize: { width: 390, height: 20000 },
      layoutMeasurement: { width: 390, height: 844 },
    },
  });
}

const scrolledToTop = (animated: boolean) =>
  waitFor(() =>
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ y: 0, animated })),
  );

describe.each([
  ['concerts', '(concerts)', 'concerts-screen', 'Artist'],
  ['artists', '(artists)', 'artists-screen', 'Most Concerts'],
  ['venues', '(venues)', 'venues-screen', 'Most Visits'],
] as const)('the %s list', (_name, tab, screenId, order) => {
  it('animates back to the top when the sort changes near the top', async () => {
    await openTab(tab);
    await findScreen(screenId);
    await scrollDown(screenId, 400);

    await pickSort(order);

    await scrolledToTop(true);
  });

  it('jumps instead of animating from more than two screens down', async () => {
    await openTab(tab);
    await findScreen(screenId);
    await scrollDown(screenId, 3000);

    await pickSort(order);

    await scrolledToTop(false);
  });
});

describe.each([
  ['continents', 'Continents', 'continents-screen', 'Most Venues'],
  ['countries', 'Countries', 'countries-screen', 'Most Venues'],
  ['cities', 'Cities', 'cities-screen', 'Most Venues'],
] as const)('the %s list', (_name, menuItem, screenId, order) => {
  // A plain ScrollView draws every row, so it animates even from far down.
  it('animates back to the top when the sort changes', async () => {
    await openTab('(venues)');
    await findScreen('venues-screen');
    await pressHeaderMenuItem('Browse by place', menuItem);
    await findScreen(screenId);
    await scrollDown(screenId, 3000);

    await pickSort(order);

    await scrolledToTop(true);
  });
});

describe.each([
  ['concerts', '(concerts)', 'concerts-screen', 'Search by artist, venue, city...'],
  ['artists', '(artists)', 'artists-screen', 'Search artists...'],
  ['venues', '(venues)', 'venues-screen', 'Search venues, cities, countries...'],
] as const)('the %s list', (_name, tab, screenId, placeholder) => {
  // Once, as the search opens: iOS then moves the list up under the search field. A scroll on
  // each letter pinned it under the large title the search hid, with a gap above the results.
  it('goes back to the top when the search opens, and stays put while typing', async () => {
    await openTab(tab);
    await findScreen(screenId);
    await scrollDown(screenId, 3000);

    await focusHeaderSearch(placeholder);
    await scrolledToTop(false);

    scrollTo.mockClear();
    await typeInHeaderSearch(placeholder, 'a');
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

// Under its native large title the artists list rests above offset 0: iOS insets it by the
// bar and reports that offset once as it lays the list out. The top is there, not at 0, or
// the title collapses halfway.
describe('the artists list under its large title', () => {
  const REST = -168;

  beforeEach(async () => {
    await openTab('(artists)');
    await findScreen('artists-screen');
    await scrollDown('artists-screen', REST);
  });

  it('animates back to its top when the sort changes near the top', async () => {
    await scrollDown('artists-screen', 400);
    await pickSort('Most Concerts');
    await waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith(
        expect.objectContaining({ y: REST, animated: true }),
      ),
    );
  });

  // The list unmounts in the empty state ("Clear All Data") and a new one mounts after a sync.
  it('finds the top of a list that mounts again', async () => {
    const db = getTestDatabase();
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('DELETE FROM setlists');
    await openTab('(concerts)');
    await openTab('(artists)');
    expect(await screen.findByText('No artists yet')).toBeOnTheScreen();
    await seedDatabase();
    db.exec('PRAGMA foreign_keys = ON');
    await openTab('(concerts)');
    await openTab('(artists)');
    await (await findScreen('artists-screen')).findByTestId('artists-list');
    await scrollDown('artists-screen', REST);
    await scrollDown('artists-screen', 3000);

    await focusHeaderSearch('Search artists...');

    await waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith(
        expect.objectContaining({ y: REST, animated: false }),
      ),
    );
  });

  it('jumps back to its top when the search opens far down', async () => {
    await scrollDown('artists-screen', 3000);
    await focusHeaderSearch('Search artists...');
    await waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith(
        expect.objectContaining({ y: REST, animated: false }),
      ),
    );
  });
});

// The place lists are plain ScrollViews (see useScrollViewTop), and rest the same way.
describe.each([
  ['Continents', 'continents-screen'],
  ['Countries', 'countries-screen'],
  ['Cities', 'cities-screen'],
] as const)('the %s list under its large title', (place, screenId) => {
  const REST = -168;

  it('animates back to its top when the sort changes', async () => {
    await openTab('(venues)');
    await findScreen('venues-screen');
    await pressHeaderMenuItem('Browse by place', place);
    await findScreen(screenId);
    await scrollDown(screenId, REST);
    await scrollDown(screenId, 3000);

    await pickSort('Most Venues');

    await waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith(
        expect.objectContaining({ y: REST, animated: true }),
      ),
    );
  });
});

describe('the concerts list under its large title', () => {
  const REST = -168;

  beforeEach(async () => {
    await openTab('(concerts)');
    await findScreen('concerts-screen');
    await scrollDown('concerts-screen', REST);
  });

  it('animates back to its top when the sort changes near the top', async () => {
    await scrollDown('concerts-screen', 400);
    await pickSort('Artist');
    await waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith(
        expect.objectContaining({ y: REST, animated: true }),
      ),
    );
  });

  it('jumps back to its top when the search opens far down', async () => {
    await scrollDown('concerts-screen', 3000);
    await focusHeaderSearch('Search by artist, venue, city...');
    await waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith(
        expect.objectContaining({ y: REST, animated: false }),
      ),
    );
  });

  it('jumps back to its top when a year is picked far down', async () => {
    await scrollDown('concerts-screen', 3000);
    await pressHeaderMenuItem('Filter by year', '2024');
    await waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith(
        expect.objectContaining({ y: REST, animated: false }),
      ),
    );
  });
});

describe('the venues list under its large title', () => {
  const REST = -168;

  beforeEach(async () => {
    await openTab('(venues)');
    await findScreen('venues-screen');
    await scrollDown('venues-screen', REST);
  });

  it('animates back to its top when the sort changes near the top', async () => {
    await scrollDown('venues-screen', 400);
    await pickSort('Most Visits');
    await waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith(
        expect.objectContaining({ y: REST, animated: true }),
      ),
    );
  });

  it('jumps back to its top when the search opens far down', async () => {
    await scrollDown('venues-screen', 3000);
    await focusHeaderSearch('Search venues, cities, countries...');
    await waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith(
        expect.objectContaining({ y: REST, animated: false }),
      ),
    );
  });
});

it('goes back to the top of the concerts when a year is picked', async () => {
  await openTab('(concerts)');
  const concerts = await findScreen('concerts-screen');
  await scrollDown('concerts-screen', 3000);

  await pressHeaderMenuItem('Filter by year', '2024');

  expect(await concerts.findByText('4 concerts in 2024')).toBeOnTheScreen();
  await scrolledToTop(false);
});
