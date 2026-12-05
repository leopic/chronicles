import { screen, within } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

// The map is a native WebView, which Jest cannot load.
jest.mock('@/components/CitiesMapView', () => () => null);

// Seed: 4 shows in 2024, 4 in 2025.
beforeAll(seedDatabase);

function today(date: Date) {
  // Only Date is faked: the database calls still need real timers.
  jest.useFakeTimers({
    now: date,
    doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'],
  });
}

beforeEach(launchApp);
afterEach(() => jest.useRealTimers());

async function openConcertYears() {
  await openTab('(stats)');
  const stats = await findScreen('stats-screen');
  return within(stats.getByTestId('concert-years'));
}

it('runs from the first show to this year, a year without shows as a quiet one', async () => {
  today(new Date(2026, 7, 1));
  const years = await openConcertYears();

  expect(years.getByText('CONCERT YEARS')).toBeOnTheScreen();
  expect(years.getByText('3 years · 1 quiet')).toBeOnTheScreen();
  expect(years.getByLabelText('2024: 4 shows')).toBeOnTheScreen();
  expect(years.getByLabelText('2025: 4 shows')).toBeOnTheScreen();
  expect(years.getByLabelText('2026: no shows')).toBeOnTheScreen();
  expect(within(years.getByTestId('concert-year-2026')).getByText("'26")).toBeOnTheScreen();
});

it('ends on this year when the last show was this year', async () => {
  today(new Date(2025, 11, 31));
  const years = await openConcertYears();

  expect(years.getByText('2 years · 0 quiet')).toBeOnTheScreen();
  expect(years.queryByTestId('concert-year-2026')).not.toBeOnTheScreen();
});

describe('with older concerts', () => {
  // 2012–13, then nothing until the fixture's 2024–25; a show without a usable date stays out.
  beforeAll(() => {
    getTestDatabase().exec(`
      INSERT INTO setlists (id, artistMbid, venueId, eventDate, url) VALUES
        ('old-1', 'artist-1', 'venue-1', '14-04-2012', 'https://www.setlist.fm/setlist/old-1.html'),
        ('old-2', 'artist-2', 'venue-2', '13-09-2013', 'https://www.setlist.fm/setlist/old-2.html'),
        ('bad-1', 'artist-3', 'venue-3', '', 'https://www.setlist.fm/setlist/bad-1.html');
    `);
  });
  afterAll(() => {
    getTestDatabase().exec(`DELETE FROM setlists WHERE id IN ('old-1', 'old-2', 'bad-1')`);
  });

  it('shows the gap between them as quiet years', async () => {
    today(new Date(2026, 7, 1));
    const years = await openConcertYears();

    expect(years.getByText('15 years · 11 quiet')).toBeOnTheScreen();
    expect(years.getByLabelText('2012: 1 show')).toBeOnTheScreen();
    expect(years.getByLabelText('2018: no shows')).toBeOnTheScreen();
  });
});

// Deletes setlists of the shared DB and never restores them: keep this block last.
describe('with a single concert', () => {
  beforeAll(() => {
    const db = getTestDatabase();
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`DELETE FROM setlists WHERE id <> 'set-8'`);
    db.exec('PRAGMA foreign_keys = ON');
  });

  it('shows one cell when it was this year', async () => {
    today(new Date(2025, 7, 1));
    const years = await openConcertYears();

    expect(years.getByText('1 year · 0 quiet')).toBeOnTheScreen();
    expect(years.getByLabelText('2025: 1 show')).toBeOnTheScreen();
  });

  it('leaves the section out once the last concert goes away', async () => {
    today(new Date(2026, 7, 1));
    const db = getTestDatabase();
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('DELETE FROM setlists');
    db.exec('PRAGMA foreign_keys = ON');
    await openTab('(stats)');

    expect(await screen.findByText('Nothing to chart yet')).toBeOnTheScreen();
    expect(screen.queryByTestId('concert-years')).not.toBeOnTheScreen();
  });
});
