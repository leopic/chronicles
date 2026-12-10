import { dbOperations } from '@/database/operations';
import { resetListSortsForTests } from '@/settings/listSort';
import { seedDatabase } from '../../../test/database';
import {
  findScreen,
  headerMenuActions,
  launchApp,
  openTab,
  pickSort,
  pressHeaderMenuItem,
} from '../../../test/screen';

// Each list keeps the order picked last across app starts (src/settings/listSort.ts): stored on
// the device, read before the tabs show. test/integration.listSorts.ts clears it between tests.

beforeAll(seedDatabase);

const picked = () =>
  headerMenuActions('Sort By')
    .filter((action) => action.on)
    .map((a) => a.title);

// A fresh start: the orders in memory are gone, only the stored ones are left. The first app
// stays mounted (an unmount leaves expo-router unable to launch again), but both copies read the
// same store, so only the load at start can bring the order back.
async function restart() {
  resetListSortsForTests();
  await launchApp();
}

async function openPlace(place: string, screenId: string) {
  await openTab('(venues)');
  await findScreen('venues-screen');
  await pressHeaderMenuItem('Browse by place', place);
  await findScreen(screenId);
}

const TABS = [
  ['Concerts', '(concerts)', 'concerts-screen', 'Artist', 'concerts', 'alphabetical'],
  ['Artists', '(artists)', 'artists-screen', 'Name', 'artists', 'alphabetical'],
  ['Venues', '(venues)', 'venues-screen', 'Most Visits', 'venues', 'top'],
] as const;

it.each(TABS)(
  'keeps the %s order after a restart',
  async (_name, tab, screenId, title, list, value) => {
    await launchApp();
    await openTab(tab);
    await findScreen(screenId);
    await pickSort(title);
    expect(await dbOperations.getMetadata(`sort.${list}`)).toBe(value);

    await restart();
    await openTab(tab);
    await findScreen(screenId);
    expect(picked()).toEqual([title]);
  },
);

const PLACES = [
  ['Continents', 'continents-screen', 'Most Venues', 'continents', 'top'],
  ['Countries', 'countries-screen', 'Most Venues', 'countries', 'top'],
  ['Cities', 'cities-screen', 'Most Venues', 'cities', 'top'],
] as const;

it.each(PLACES)(
  'keeps the %s order after a restart',
  async (place, screenId, title, list, value) => {
    await launchApp();
    await openPlace(place, screenId);
    await pickSort(title);
    expect(await dbOperations.getMetadata(`sort.${list}`)).toBe(value);

    await restart();
    await openPlace(place, screenId);
    expect(picked()).toEqual([title]);
  },
);

it('keeps each list to its own order', async () => {
  await launchApp();
  await openTab('(artists)');
  await findScreen('artists-screen');
  await pickSort('Name');

  await restart();
  await openTab('(venues)');
  await findScreen('venues-screen');
  expect(picked()).toEqual(['Most Recent']);
});

// A value the list doesn't offer (from an older or newer app) falls back to the default.
it.each([
  ['unknown', 'loudest'],
  ['offered by other lists only', 'top'],
])('opens in the default order when the stored one is %s', async (_case, value) => {
  await launchApp();
  await dbOperations.upsertMetadata('sort.concerts', value);
  await restart();
  await openTab('(concerts)');
  await findScreen('concerts-screen');
  expect(picked()).toEqual(['Most Recent']);
});
