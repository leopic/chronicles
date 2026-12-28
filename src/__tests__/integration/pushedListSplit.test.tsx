import { router } from 'expo-router';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { findScreen, launchApp } from '../../../test/screen';

// #406: an artist's or a venue's concerts, pushed as their own screen (a concert row's menu, a
// city's venues), keep their list on a wide screen and open the setlist next to it.
let mockIsTablet = true;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

beforeAll(seedDatabase);

beforeEach(async () => {
  mockIsTablet = true;
  await launchApp();
});

type Row = ReturnType<typeof screen.getByTestId>;

// The picked row is marked (the soft accent, read out as selected); the others stay plain.
function expectPicked(row: Row) {
  expect(row).toHaveStyle({ backgroundColor: expect.any(String) });
  expect(row).toBeSelected();
}
function expectNotPicked(row: Row) {
  expect(row).not.toHaveStyle({ backgroundColor: expect.any(String) });
  expect(row).not.toBeSelected();
}

async function openPushed(pathname: '/(artists)/concerts' | '/(venues)/concerts', id: string) {
  const params = pathname === '/(artists)/concerts' ? { artist: id } : { venue: id };
  await act(async () => router.navigate({ pathname, params }));
  return findScreen(
    pathname === '/(artists)/concerts' ? 'artist-concerts-screen' : 'venue-concerts-screen',
  );
}

it("opens a concert next to the artist's list", async () => {
  const list = await openPushed('/(artists)/concerts', 'artist-1');
  const pane = list.getByTestId('split-setlist');
  expect(within(pane).getByText('Select a concert')).toBeOnTheScreen();
  // The list is 360 wide, as in the other tabs (the Duo's fold moves it).
  expect(list.getByTestId('split-list')).toHaveStyle({ width: 360 });

  await fireEvent.press(list.getByTestId('artist-concert-set-1'));

  expect(await within(pane).findByText('15 Step')).toBeOnTheScreen();
  // Still the same screen, the list in view.
  expect(screen.getByTestId('artist-concerts-screen')).toBeOnTheScreen();
  expect(list.getByTestId('artist-concert-set-1')).toBeOnTheScreen();
  expectPicked(list.getByTestId('artist-concert-set-1'));
  expectNotPicked(list.getByTestId('artist-concert-set-5'));
});

it("opens a concert next to the venue's list", async () => {
  const list = await openPushed('/(venues)/concerts', 'venue-1');
  const pane = list.getByTestId('split-setlist');
  expect(within(pane).getByText('Select a concert')).toBeOnTheScreen();

  await fireEvent.press(list.getByTestId('venue-concert-set-1'));

  expect(await within(pane).findByText('15 Step')).toBeOnTheScreen();
  expect(screen.getByTestId('venue-concerts-screen')).toBeOnTheScreen();
  expectPicked(list.getByTestId('venue-concert-set-1'));
  expectNotPicked(list.getByTestId('venue-concert-set-8'));
});

it('forgets the picked concert when the screen takes another venue', async () => {
  const list = await openPushed('/(venues)/concerts', 'venue-1');
  await fireEvent.press(list.getByTestId('venue-concert-set-1'));
  expect(await within(list.getByTestId('split-setlist')).findByText('15 Step')).toBeOnTheScreen();

  await act(async () => router.setParams({ venue: 'venue-2' }));

  const pane = (await findScreen('venue-concerts-screen')).getByTestId('split-setlist');
  expect(await within(pane).findByText('Select a concert')).toBeOnTheScreen();
  expect(within(pane).queryByText('15 Step')).not.toBeOnTheScreen();
});

it("keeps the phone's artist list as it was: a row opens the setlist screen", async () => {
  mockIsTablet = false;
  const list = await openPushed('/(artists)/concerts', 'artist-1');
  expect(list.queryByTestId('split-setlist')).not.toBeOnTheScreen();

  await fireEvent.press(list.getByTestId('artist-concert-set-1'));

  expect(await screen.findByTestId('setlist-title')).toBeOnTheScreen();
});

it("keeps the phone's venue list as it was: a row opens the setlist screen", async () => {
  mockIsTablet = false;
  const list = await openPushed('/(venues)/concerts', 'venue-1');
  expect(list.queryByTestId('split-setlist')).not.toBeOnTheScreen();

  await fireEvent.press(list.getByTestId('venue-concert-set-1'));

  expect(await screen.findByTestId('setlist-title')).toBeOnTheScreen();
  expect(screen.queryByTestId('split-setlist')).not.toBeOnTheScreen();
});
