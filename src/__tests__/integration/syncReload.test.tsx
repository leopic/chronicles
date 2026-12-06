import { router } from 'expo-router';
import { act, screen, within } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

// A sync can end while another tab is open (start it on the dashboard, switch tabs). That
// tab must reload then, not only the next time it gets focus. The dashboard ends a sync with
// notifySyncComplete; keep the real one so the test can call it.
let mockNotifySyncComplete: () => void = () => {};
jest.mock('@/contexts/SyncContext', () => {
  const actual = jest.requireActual('@/contexts/SyncContext');
  return {
    ...actual,
    useSyncContext: () => {
      const context = actual.useSyncContext();
      mockNotifySyncComplete = context.notifySyncComplete;
      return context;
    },
  };
});

// The map is a native WebView, which Jest cannot load.
jest.mock('@/components/CitiesMapView', () => () => null);

beforeAll(seedDatabase);
beforeEach(async () => {
  getTestDatabase().exec(`
    DELETE FROM setlists WHERE id IN ('set-new', 'set-tokyo');
    DELETE FROM artists WHERE mbid = 'artist-new';
    DELETE FROM venues WHERE id IN ('venue-new', 'venue-tokyo');
    DELETE FROM cities WHERE id = 'city-tokyo';
    DELETE FROM countries WHERE code = 'JP';
  `);
  await launchApp();
});

// What a sync writes: a new artist with one show, at a new venue in Berlin.
function addSyncedShow() {
  getTestDatabase().exec(`
    INSERT INTO artists (mbid, name, sortName) VALUES ('artist-new', 'Portishead', 'Portishead');
    INSERT INTO venues (id, name, cityId) VALUES ('venue-new', 'Tempodrom', 'city-2');
    INSERT INTO setlists (id, artistMbid, venueId, eventDate) VALUES ('set-new', 'artist-new', 'venue-new', '01-06-2025');
  `);
}

// The sync ends: notifySyncComplete stores Date.now(), which the test clock holds still.
async function endSync() {
  jest.setSystemTime(Date.now() + 60_000);
  await act(async () => mockNotifySyncComplete());
}

type Tab = '(concerts)' | '(artists)' | '(venues)' | '(stats)';

// The new show on each tab: a new row, or on stats the total-shows card going from 8 to 9.
const cases = [
  ['(concerts)', 'concerts-screen', 'Portishead'],
  ['(artists)', 'artists-screen', 'Portishead'],
  ['(venues)', 'venues-screen', 'Tempodrom'],
  ['(stats)', 'stats-screen', '9'],
] as const;

// Stats shows numbers, so read the one in the total-shows card, not any "9" on the screen.
async function showsNew(testID: string, added: string) {
  const current = await findScreen(testID);
  if (testID !== 'stats-screen') return current.queryByText(added) !== null;
  for (let node = current.getByText('total shows').parent; node; node = node.parent) {
    if (node.props.accessible === true) return within(node).queryByText(added) !== null;
  }
  return false;
}

it.each(cases)('reloads %s when a sync ends while it is open', async (tab, testID, added) => {
  await openTab(tab);
  expect(await showsNew(testID, added)).toBe(false);

  addSyncedShow();
  await endSync();

  // The reload reads the database asynchronously; its new rows need a layout to show.
  await act(async () => {});
  expect(await showsNew(testID, added)).toBe(true);
});

it.each(cases)('reloads %s when it gets focus again', async (tab, testID, added) => {
  await openTab(tab);
  expect(await showsNew(testID, added)).toBe(false);
  const other: Tab = tab === '(concerts)' ? '(artists)' : '(concerts)';
  await openTab(other);

  addSyncedShow();
  await openTab(tab);

  await act(async () => {});
  expect(screen.getByTestId(testID)).toBeVisible();
  expect(await showsNew(testID, added)).toBe(true);
});

// Only the dashboard syncs on a pull, so the screens a tab opens reload when a sync ends.
// What a sync writes for them: a show by an artist we know, and a show in a new continent.
function addSyncedShowsForDetails() {
  getTestDatabase().exec(`
    INSERT INTO venues (id, name, cityId) VALUES ('venue-new', 'Tempodrom', 'city-2');
    INSERT INTO setlists (id, artistMbid, venueId, eventDate) VALUES ('set-new', 'artist-1', 'venue-new', '01-06-2025');
    INSERT INTO countries (code, name) VALUES ('JP', 'Japan');
    INSERT INTO cities (id, name, stateCode, countryCode) VALUES ('city-tokyo', 'Tokyo', '13', 'JP');
    INSERT INTO venues (id, name, cityId) VALUES ('venue-tokyo', 'Budokan', 'city-tokyo');
    INSERT INTO setlists (id, artistMbid, venueId, eventDate) VALUES ('set-tokyo', 'artist-2', 'venue-tokyo', '02-06-2025');
  `);
}

const detailCases = [
  [
    "an artist's concerts",
    { pathname: '/(artists)/concerts', params: { artist: 'artist-1' } },
    'artist-concerts-screen',
    'Tempodrom',
  ],
  [
    "a city's venues",
    { pathname: '/(venues)/city-detail', params: { city: 'Berlin', country: 'Germany' } },
    'city-detail-screen',
    'Tempodrom',
  ],
  ['the continents', { pathname: '/(venues)/continents', params: {} }, 'continents-screen', 'Asia'],
] as const;

describe('detail screens', () => {
  it.each(detailCases)('reloads %s when a sync ends', async (_name, href, testID, added) => {
    await act(async () => router.navigate(href));
    const detail = await findScreen(testID);
    expect(detail.queryByText(added)).not.toBeOnTheScreen();

    addSyncedShowsForDetails();
    await endSync();

    await act(async () => {});
    expect(await detail.findByText(added)).toBeOnTheScreen();
  });

  it.each(detailCases)('has no pull to refresh on %s', async (_name, href, testID) => {
    await act(async () => router.navigate(href));
    await findScreen(testID);
    expect(screen.getByTestId(testID).queryAll((n) => !!n.props.refreshControl)).toHaveLength(0);
  });
});

// Stats never had one.
it.each(cases.filter(([tab]) => tab !== '(stats)').map(([tab, testID]) => [tab, testID] as const))(
  'has no pull to refresh on %s: the dashboard is the one place that syncs',
  async (tab, testID) => {
    await openTab(tab);
    await findScreen(testID);
    expect(screen.getByTestId(testID).queryAll((n) => !!n.props.refreshControl)).toHaveLength(0);
  },
);

// The other side of the checks above: the same query finds the dashboard's pull.
it('keeps the pull to refresh on the dashboard', async () => {
  await findScreen('dashboard-screen');
  expect(screen.getByTestId('dashboard-scroll').props.refreshControl).toBeTruthy();
});
