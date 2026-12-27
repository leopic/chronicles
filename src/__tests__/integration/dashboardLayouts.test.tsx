import { Alert, StyleSheet } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import * as syncService from '@/services/syncService';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import {
  findNativeHeader,
  findScreen,
  headerButtonLabels,
  inTab,
  launchApp,
} from '../../../test/screen';
import { formatDate } from '@/utils/date';
import { Radius } from '@/utils/radius';

// Each test picks the layout; the mock reads the flag when the hook runs.
let mockIsTablet = false;
// The open iPhone Duo held sideways: its fold at x = 475 (#407).
let mockSplitAtFold = false;
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({
    isTablet: mockIsTablet,
    sidebarWidth: mockSplitAtFold ? 475 : 360,
    splitAtFold: mockSplitAtFold,
  }),
}));

beforeAll(seedDatabase);

// Seed: 4 shows in 2024 (Mar, Jun, Sep, Nov) and 4 in 2025 (Jan, Feb, Mar, May).
// Nothing here depends on today's date: the seed has no show on this day and no milestone
// besides the first show, which the "first concert" entry already covers.

type Instance = ReturnType<typeof screen.getByText>;

type DotState = 'empty' | 'peak' | 'full';

// The 12 month dots in a year chapter, January first.
function monthDots(chapter: Instance): DotState[] {
  const dotStyle = (node: Instance) => StyleSheet.flatten(node.props.style) ?? {};
  return (
    chapter
      // Month dots are round, 7 pt, and 8 pt for the busiest month.
      .queryAll(
        (node) =>
          dotStyle(node).borderRadius === Radius.full && [7, 8].includes(dotStyle(node).width),
      )
      .map((dot) => {
        const style = dotStyle(dot);
        if (style.width === 8) return 'peak';
        return style.opacity === 0.45 ? 'full' : 'empty';
      })
  );
}

// iOS ties the large title to the first scroll view it sees, so the loading skeleton sits
// under it too; otherwise the dashboard opens with the title collapsed.
it('loads under the large title on a phone', async () => {
  mockIsTablet = false;
  const load = jest.spyOn(dbOperations, 'getDashboardStats').mockReturnValue(new Promise(() => {}));
  try {
    await renderRouter('./app', { initialUrl: '/' });
    await waitFor(() => expect(inTab('Dashboard', 'loading-skeleton-scroll')).toHaveLength(1));
    expect(inTab('Dashboard', 'loading-skeleton-scroll')[0]).toHaveProp(
      'contentInsetAdjustmentBehavior',
      'automatic',
    );
    expect(findNativeHeader('Chronicles')?.props).toMatchObject({
      largeTitle: true,
      hidden: false,
    });
  } finally {
    // Later tests load for real.
    load.mockRestore();
  }
});

describe('phone layout', () => {
  beforeEach(async () => {
    mockIsTablet = false;
    await launchApp();
  });

  it('shows every year on the timeline, newest first, with its show count', async () => {
    expect(await screen.findByText('2025')).toBeOnTheScreen();
    expect(screen.getByText('2024')).toBeOnTheScreen();
    expect(screen.getAllByText(/^20\d\d$/).map((node) => node.props.children)).toEqual([
      '2025',
      '2024',
    ]);
    expect(screen.getAllByText('4 shows')).toHaveLength(2);
  });

  it('puts the most recent and the first show ever on the timeline', async () => {
    const mostRecent = await screen.findByLabelText(
      `Most recent, The Strokes, ${formatDate('10-05-2025')}`,
    );
    expect(within(mostRecent).getByText('The Strokes')).toBeOnTheScreen();
    expect(
      screen.getByLabelText(`1ST SHOW: Radiohead, ${formatDate('15-03-2024')}`),
    ).toBeOnTheScreen();
  });

  it('marks the months with shows in the dot row of a year', async () => {
    const chapter = (await screen.findByText('2024')).parent;
    expect(chapter).not.toBeNull();
    expect(monthDots(chapter as Instance)).toEqual([
      'empty',
      'empty',
      'peak',
      'empty',
      'empty',
      'peak',
      'empty',
      'empty',
      'peak',
      'empty',
      'peak',
      'empty',
    ]);
  });
});

describe('tablet layout', () => {
  beforeEach(async () => {
    mockIsTablet = true;
    await launchApp();
  });

  it('splits in halves, or at the fold of an open Duo', async () => {
    const grid = await screen.findByTestId('dashboard-year-grid');
    expect(StyleSheet.flatten(grid.props.style)).toMatchObject({ flex: 1 });
    expect(StyleSheet.flatten(grid.props.style).width).toBeUndefined();

    mockSplitAtFold = true;
    try {
      await launchApp();
      const atFold = await screen.findByTestId('dashboard-year-grid');
      expect(StyleSheet.flatten(atFold.props.style)).toMatchObject({ width: 475, flexGrow: 0 });
      expect(StyleSheet.flatten(atFold.props.style).flex).toBeUndefined();
      // The top bar's divider sits on the fold too, over the grid's.
      const title = screen.getByTestId('dashboard-top-bar-title');
      expect(StyleSheet.flatten(title.props.style)).toMatchObject({ width: 475 });
    } finally {
      mockSplitAtFold = false;
    }
  });

  it('shows a tile per year and the newest year in the panel', async () => {
    expect(await screen.findByLabelText('2025, 4 shows')).toBeOnTheScreen();
    expect(screen.getByLabelText('2024, 4 shows')).toBeOnTheScreen();
    // Tile and panel heading.
    expect(screen.getAllByText('2025')).toHaveLength(2);
    expect(screen.getAllByText('2024')).toHaveLength(1);
  });

  it('opens an older year in the panel with its stats and highlights', async () => {
    await fireEvent.press(await screen.findByLabelText('2024, 4 shows'));

    // Tile and panel heading.
    expect(await screen.findAllByText('2024')).toHaveLength(2);
    expect(screen.getAllByText('2025')).toHaveLength(1);

    // Stat cards: shows, countries, cities, peak month count.
    expect(screen.getByText('4')).toBeOnTheScreen();
    expect(screen.getAllByText('3')).toHaveLength(2);
    expect(screen.getByText('1')).toBeOnTheScreen();
    expect(screen.getByText('countries')).toBeOnTheScreen();

    // Radiohead (first concert) shows as a highlight and in the year's show list.
    expect(screen.getByText('HIGHLIGHTS')).toBeOnTheScreen();
    expect(screen.getByText(formatDate('15-03-2024'))).toBeOnTheScreen();
    expect(screen.getAllByText('Radiohead')).toHaveLength(2);
  });

  // #406: a concert opens in the panel, next to the year grid, not on its own screen.
  const kraftwerk = `Kraftwerk, Columbiahalle · ${formatDate('14-02-2025')}`;

  it('opens a show in the panel and goes back to the year', async () => {
    await fireEvent.press(await screen.findByLabelText(kraftwerk));

    // set-6 opens with "Autobahn"; the year grid is still there.
    expect(await screen.findByText('Autobahn')).toBeOnTheScreen();
    expect(screen.getByTestId('pane-setlist')).toBeOnTheScreen();
    expect(screen.getByLabelText('2024, 4 shows')).toBeOnTheScreen();
    expect(screen).toHaveSegments(['(tabs)', '(home)']);

    await fireEvent.press(screen.getByLabelText('Go back'));
    expect(screen.queryByText('Autobahn')).not.toBeOnTheScreen();
    expect(screen.getByLabelText(kraftwerk)).toBeOnTheScreen();
  });

  it('opens a highlight in the panel too', async () => {
    // The Strokes, the year's most recent show (set-8), opens with "Someday".
    await fireEvent.press(await screen.findByLabelText(`The Strokes, ${formatDate('10-05-2025')}`));
    expect(await screen.findByText('Someday')).toBeOnTheScreen();
    expect(screen.getByTestId('pane-setlist')).toBeOnTheScreen();
  });

  it('shows the picked year again, not the open show', async () => {
    await fireEvent.press(await screen.findByLabelText(kraftwerk));
    expect(await screen.findByText('Autobahn')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('2024, 4 shows'));
    expect(screen.queryByTestId('pane-setlist')).not.toBeOnTheScreen();
    expect(await screen.findAllByText('2024')).toHaveLength(2);
  });
});

describe('the large title', () => {
  beforeEach(async () => {
    mockIsTablet = false;
    await launchApp();
  });

  // A scroll view's RefreshControl, as pull to refresh reaches it: the phone timeline's by
  // default, or the one with `testID`.
  const pullToRefresh = async (testID = 'dashboard-scroll') => {
    const scrollView = screen.getByTestId(testID);
    await act(async () => {
      await (
        scrollView.props.refreshControl.props as { onRefresh: () => Promise<void> }
      ).onRefresh();
    });
  };

  // The dashboard reloads after a sync; a sync that finds nothing new stands in for one.
  async function syncByPulling() {
    jest
      .spyOn(syncService, 'syncConcertData')
      .mockResolvedValue({ success: true, newConcerts: 0, pagesProcessed: 0 });
    await pullToRefresh();
    jest.restoreAllMocks();
  }

  // The app's name is the native large title, which collapses into the bar as the timeline
  // scrolls. Without the automatic inset the timeline starts under the bar and the title
  // never collapses.
  it('is the native large title on a phone, with the timeline under it', async () => {
    const dashboard = await findScreen('dashboard-screen');
    expect(findNativeHeader('Chronicles')?.props).toMatchObject({
      largeTitle: true,
      hidden: false,
    });
    expect(headerButtonLabels('Chronicles')).toEqual(['Open settings']);
    expect(dashboard.getByTestId('dashboard-scroll')).toHaveProp(
      'contentInsetAdjustmentBehavior',
      'automatic',
    );
    expect(dashboard.getByText('8 shows · 5 artists · 3 countries')).toBeOnTheScreen();
  });

  it('syncs on pull to refresh, with no sync button', async () => {
    const sync = jest
      .spyOn(syncService, 'syncConcertData')
      .mockResolvedValue({ success: true, newConcerts: 0, pagesProcessed: 0 });
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    try {
      await findScreen('dashboard-screen');
      expect(screen.queryByLabelText('Sync concert data')).not.toBeOnTheScreen();
      await pullToRefresh();
      expect(sync).toHaveBeenCalledWith('e2e-seed');
    } finally {
      jest.restoreAllMocks();
    }
  });

  // A screen's header options outlive the branch that set them, so the tablet layout turns
  // the phone's large title off again. Its own top bar shows the name and the buttons.
  it('drops the large title when the layout turns into the tablet one', async () => {
    await findScreen('dashboard-screen');
    expect(findNativeHeader('Chronicles')?.props.hidden).toBe(false);
    mockIsTablet = true;
    await syncByPulling();
    const dashboard = await findScreen('dashboard-screen');

    expect(await dashboard.findByLabelText('2025, 4 shows')).toBeOnTheScreen();
    expect(dashboard.getByText('Chronicles')).toBeOnTheScreen();
    expect(dashboard.getByLabelText('Open settings')).toBeOnTheScreen();
    expect(findNativeHeader('Chronicles')?.props.hidden).toBe(true);

    // With no sync button in its top bar, pulling the year grid is how an iPad syncs.
    const sync = jest
      .spyOn(syncService, 'syncConcertData')
      .mockResolvedValue({ success: true, newConcerts: 0, pagesProcessed: 0 });
    try {
      await pullToRefresh('dashboard-year-grid');
      expect(sync).toHaveBeenCalledWith('e2e-seed');
    } finally {
      jest.restoreAllMocks();
    }
  });

  // The same for the empty state (a sync can find the history gone), which syncs on pull to
  // refresh too: its top bar has no sync button.
  // Deletes the setlists of the shared DB and never restores them: keep this test last.
  it('drops the large title when the last concert goes away', async () => {
    await findScreen('dashboard-screen');
    expect(findNativeHeader('Chronicles')?.props.hidden).toBe(false);
    const db = getTestDatabase();
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('DELETE FROM setlists');
    db.exec('PRAGMA foreign_keys = ON');
    await syncByPulling();

    expect(await screen.findByText('Your chronicle starts here')).toBeOnTheScreen();
    expect(screen.getByText('Chronicles')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Sync concert data')).not.toBeOnTheScreen();
    expect(findNativeHeader('Chronicles')?.props.hidden).toBe(true);

    // A new user with no concerts syncs by pulling the empty state.
    const sync = jest
      .spyOn(syncService, 'syncConcertData')
      .mockResolvedValue({ success: true, newConcerts: 0, pagesProcessed: 0 });
    try {
      await pullToRefresh('dashboard-empty-scroll');
      expect(sync).toHaveBeenCalledWith('e2e-seed');
    } finally {
      jest.restoreAllMocks();
    }
  });
});
