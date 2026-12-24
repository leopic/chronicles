import { ScrollView } from 'react-native';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import * as syncService from '@/services/syncService';
import { MAX_PAGES } from '@/components/dashboard/OnThisDayPager';
import { formatDate } from '@/utils/date';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { launchApp } from '../../../test/screen';

// Several past shows can fall around today's date. The Dashboard shows them all: the phone's
// card becomes pages to swipe, and the iPad lists each one in its year.
// Seed: set-1 is Radiohead on 15-03-2024. Today is Mar 15, 2026; the tests add three more shows.

let mockIsTablet = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: mockIsTablet, sidebarWidth: 360 }),
}));

beforeAll(seedDatabase);

const added: string[] = [];
const addShow = (id: string, artistMbid: string, venueId: string, eventDate: string) => {
  added.push(id);
  getTestDatabase().exec(
    `INSERT INTO setlists (id, artistMbid, venueId, eventDate, url)
     VALUES ('${id}', '${artistMbid}', '${venueId}', '${eventDate}', 'https://example.com/${id}')`,
  );
};

beforeEach(() => {
  mockIsTablet = false;
  // Only Date is faked: the database calls still need real timers.
  jest.useFakeTimers({
    now: new Date(2026, 2, 15),
    doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'],
  });
});
afterEach(() => {
  jest.useRealTimers();
  for (const id of added.splice(0))
    getTestDatabase().exec(`DELETE FROM setlists WHERE id = '${id}'`);
});

const addThreeMatches = () => {
  addShow('otd-strokes', 'artist-2', 'venue-2', '14-03-2022'); // a day off
  addShow('otd-daft-punk', 'artist-3', 'venue-3', '15-03-2020'); // the same day
  addShow('otd-arctic', 'artist-4', 'venue-4', '17-03-2024'); // two days off
};

it('lists every match, the most recent concert first', async () => {
  addThreeMatches();
  const matches = await dbOperations.getOnThisDayConcerts();
  // Arctic Monkeys are two days off but two days later than Radiohead, so they come first.
  expect(matches.map((m) => [m.setlistId, m.yearsAgo])).toEqual([
    ['otd-arctic', 2],
    ['set-1', 2],
    ['otd-strokes', 4],
    ['otd-daft-punk', 6],
  ]);
  // The iPad top bar shows the first one.
  expect(await dbOperations.getOnThisDayConcert()).toMatchObject({ setlistId: 'otd-arctic' });
});

it('shows one card, with no pages, when one show matches', async () => {
  await launchApp();
  expect(await screen.findByLabelText('2 years ago today: Radiohead')).toBeOnTheScreen();
  expect(screen.queryByTestId('on-this-day-pager')).toBeNull();
});

const dot = (n: number) =>
  screen.getByTestId(`on-this-day-dot-${n}`, { includeHiddenElements: true }).props
    .accessibilityState.selected;
const dots = (count: number) => Array.from({ length: count }, (_, i) => dot(i + 1));

// 400 pt pages: page n rests at x = (n - 1) * 400.
async function swipeToPage(n: number) {
  await fireEvent(screen.getByTestId('on-this-day-pager'), 'layout', {
    nativeEvent: { layout: { width: 400, height: 100, x: 0, y: 0 } },
  });
  await fireEvent(screen.getByTestId('on-this-day-pages'), 'momentumScrollEnd', {
    nativeEvent: { contentOffset: { x: (n - 1) * 400, y: 0 } },
  });
}

// The dashboard reloads after a sync; a sync that finds nothing new stands in for one.
async function syncByPulling() {
  jest
    .spyOn(syncService, 'syncConcertData')
    .mockResolvedValue({ success: true, newConcerts: 0, pagesProcessed: 0 });
  const scroll = screen.getByTestId('dashboard-scroll');
  await act(async () => {
    await (scroll.props.refreshControl.props as { onRefresh: () => Promise<void> }).onRefresh();
  });
  jest.restoreAllMocks();
}

it('pages through every match on a phone', async () => {
  addThreeMatches();
  await launchApp();

  for (const label of [
    '2 years ago this week: Arctic Monkeys, 1 of 4',
    '2 years ago today: Radiohead, 2 of 4',
    '4 years ago this week: The Strokes, 3 of 4',
    '6 years ago today: Daft Punk, 4 of 4',
  ])
    expect(await screen.findByLabelText(label)).toBeOnTheScreen();
  // A swipe stops on a whole page.
  expect(screen.getByTestId('on-this-day-pages').props).toMatchObject({
    horizontal: true,
    pagingEnabled: true,
  });

  expect(dots(4)).toEqual([true, false, false, false]);
  await swipeToPage(3);
  await waitFor(() => expect(dots(4)).toEqual([false, false, true, false]));
});

it('moves back to the start of the page when the width changes', async () => {
  addThreeMatches();
  await launchApp();
  await screen.findByTestId('on-this-day-pager');
  await swipeToPage(2);
  const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
  try {
    // Turned to landscape: the pages grow to 800 pt, page 2 starts at 800.
    await fireEvent(screen.getByTestId('on-this-day-pager'), 'layout', {
      nativeEvent: { layout: { width: 800, height: 100, x: 0, y: 0 } },
    });
    expect(scrollTo).toHaveBeenCalledWith({ x: 800, animated: false });
  } finally {
    scrollTo.mockRestore();
  }
});

it('keeps a dot on when a sync leaves fewer pages than the one shown', async () => {
  addThreeMatches();
  await launchApp();
  await screen.findByTestId('on-this-day-pager');
  await swipeToPage(4);
  await waitFor(() => expect(dots(4)).toEqual([false, false, false, true]));

  getTestDatabase().exec(`DELETE FROM setlists WHERE id IN ('otd-strokes', 'otd-arctic')`);
  await syncByPulling();
  await waitFor(() => expect(dots(2)).toEqual([false, true]));
  expect(screen.queryByTestId('on-this-day-dot-3', { includeHiddenElements: true })).toBeNull();
});

it(`shows at most ${MAX_PAGES} pages`, async () => {
  // Mar 8 to Mar 22, 2015: every day of the ±7-day window: 15 matches, 16 with set-1.
  for (let day = 8; day <= 22; day++)
    addShow(`otd-${day}`, 'artist-5', 'venue-1', `${String(day).padStart(2, '0')}-03-2015`);
  expect((await dbOperations.getOnThisDayConcerts()).length).toBeGreaterThan(MAX_PAGES);
  await launchApp();
  expect(await screen.findByLabelText(/, 1 of 10$/)).toBeOnTheScreen();
  expect(
    screen.queryByTestId(`on-this-day-dot-${MAX_PAGES + 1}`, { includeHiddenElements: true }),
  ).toBeNull();
});

it('lists each match among the year highlights on an iPad', async () => {
  addThreeMatches();
  mockIsTablet = true;
  await launchApp();
  // The top bar shows the most recent match.
  expect(await screen.findByLabelText('2 years ago this week: Arctic Monkeys')).toBeOnTheScreen();

  await fireEvent.press(await screen.findByLabelText('2024, 5 shows'));
  // Arctic Monkeys shows twice in 2024: in the highlights and in the year's shows.
  const arctic = `Arctic Monkeys, Astra · ${formatDate('17-03-2024')}`;
  await waitFor(() => expect(screen.getAllByLabelText(arctic)).toHaveLength(2));
});

it('lists a match in the iPad highlights rather than as "also on this day"', async () => {
  addThreeMatches();
  mockIsTablet = true;
  await launchApp();
  await fireEvent.press(await screen.findByLabelText('2020, 1 show'));
  const daftPunk = `Daft Punk, O2 Arena · ${formatDate('15-03-2020')}`;
  await waitFor(() => expect(screen.getAllByLabelText(daftPunk)).toHaveLength(2));
  expect(screen.queryByLabelText('Also 6 years ago today: Daft Punk')).toBeNull();
});

// A show on today's date says "on this day"; one a few days off says "around this date".
it('says "around this date" for a show a few days off', async () => {
  addThreeMatches();
  await launchApp();
  // Radiohead is on the date; The Strokes are a day off.
  expect(await screen.findByText('2 YEARS AGO TODAY')).toBeOnTheScreen();
  expect(screen.getByText('4 YEARS AGO THIS WEEK')).toBeOnTheScreen();
});

it('says "around this date" in the iPad top bar too', async () => {
  // A day after Radiohead's date: the only match, a day off.
  jest.setSystemTime(new Date(2026, 2, 16));
  mockIsTablet = true;
  await launchApp();
  expect(await screen.findByLabelText('2 years ago this week: Radiohead')).toBeOnTheScreen();
  expect(screen.getByText('2 YRS AGO THIS WEEK')).toBeOnTheScreen();
});

// #406: the top bar's card opens the show in the year panel too, not on its own screen.
it('opens the iPad top bar card in the year panel', async () => {
  jest.setSystemTime(new Date(2026, 2, 16));
  mockIsTablet = true;
  await launchApp();
  await fireEvent.press(await screen.findByLabelText('2 years ago this week: Radiohead'));
  // Radiohead's set-1 opens with "15 Step".
  expect(await screen.findByText('15 Step')).toBeOnTheScreen();
  expect(screen.getByTestId('pane-setlist')).toBeOnTheScreen();
  expect(screen).toHaveSegments(['(tabs)', '(home)']);
});

// The year panel also finds this year's shows, which the card leaves out (they are not in a past
// year): one two days ago shows as "also around this date".
it('says "also around this date" on the iPad year panel for a show a few days off', async () => {
  addShow('otd-this-year', 'artist-2', 'venue-2', '13-03-2026');
  mockIsTablet = true;
  await launchApp();
  await fireEvent.press(await screen.findByLabelText('2026, 1 show'));
  expect(await screen.findByLabelText('Also 0 years ago this week: The Strokes')).toBeOnTheScreen();
  expect(screen.getByText('ALSO THIS WEEK')).toBeOnTheScreen();
});
