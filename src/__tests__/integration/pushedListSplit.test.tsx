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
  expect(list.getByTestId('artist-concert-set-1')).toHaveStyle({
    backgroundColor: expect.any(String),
  });
});

it("opens a concert next to the venue's list", async () => {
  const list = await openPushed('/(venues)/concerts', 'venue-1');
  const pane = list.getByTestId('split-setlist');
  expect(within(pane).getByText('Select a concert')).toBeOnTheScreen();

  await fireEvent.press(list.getByTestId('venue-concert-set-1'));

  expect(await within(pane).findByText('15 Step')).toBeOnTheScreen();
  expect(screen.getByTestId('venue-concerts-screen')).toBeOnTheScreen();
  expect(list.getByTestId('venue-concert-set-1')).toBeOnTheScreen();
});

it('keeps the phone as it was: no split, a row opens the setlist screen', async () => {
  mockIsTablet = false;
  const list = await openPushed('/(venues)/concerts', 'venue-1');
  expect(list.queryByTestId('split-setlist')).not.toBeOnTheScreen();

  await fireEvent.press(list.getByTestId('venue-concert-set-1'));

  expect(await screen.findByTestId('setlist-title')).toBeOnTheScreen();
  expect(screen.queryByTestId('split-setlist')).not.toBeOnTheScreen();
});
