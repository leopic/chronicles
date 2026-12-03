import { dbOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';

// "On this day" looks for a concert within a week of the day in a past year. The window has to
// wrap over New Year, and Feb 29 has to land on Feb 28 in other years (#246). Runs the real SQL
// on the seed (no seeded show is near these dates) plus the shows each test adds.

beforeAll(seedDatabase);
// Each test removes its shows: one near New Year matches every later year's window too.
const added: string[] = [];
afterEach(() => {
  jest.useRealTimers();
  for (const id of added.splice(0))
    getTestDatabase().exec(`DELETE FROM setlists WHERE id = '${id}'`);
});

const addShow = (id: string, eventDate: string) => {
  added.push(id);
  getTestDatabase().exec(
    `INSERT INTO setlists (id, artistMbid, venueId, eventDate, url)
     VALUES ('${id}', 'artist-1', 'venue-1', '${eventDate}', 'https://example.com/${id}')`,
  );
};

const onThisDay = async (today: Date) => {
  // Only Date is faked: the database calls still need real timers.
  jest.useFakeTimers({
    now: today,
    doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'],
  });
  return dbOperations.getOnThisDayConcert();
};

it('finds a January concert in late December', async () => {
  addShow('jan-2', '02-01-2025');
  expect(await onThisDay(new Date(2026, 11, 28))).toMatchObject({
    setlistId: 'jan-2',
    yearsAgo: 2,
    // Five days off: "around this date".
    exactDay: false,
  });
});

it('finds a December concert in early January', async () => {
  addShow('dec-28', '28-12-2023');
  expect(await onThisDay(new Date(2025, 0, 2))).toMatchObject({
    setlistId: 'dec-28',
    yearsAgo: 1,
  });
});

// The most recent concert comes first, by its real date: a Jan 2 concert seen on Dec 28 is
// further from the day, but later than one on Dec 30 of the year before.
it('lists the most recent concert first across New Year', async () => {
  addShow('dec-30', '30-12-2024');
  addShow('jan-2', '02-01-2025');
  await onThisDay(new Date(2026, 11, 28));
  expect((await dbOperations.getOnThisDayConcerts()).map((m) => m.setlistId)).toEqual([
    'jan-2',
    'dec-30',
  ]);
});

it('keeps a fixed order for concerts on the same date', async () => {
  addShow('same-day-b', '10-06-2020');
  addShow('same-day-a', '10-06-2020');
  await onThisDay(new Date(2026, 5, 10));
  expect((await dbOperations.getOnThisDayConcerts()).map((m) => m.setlistId)).toEqual([
    'same-day-a',
    'same-day-b',
  ]);
});

it('skips a concert from a few days ago across New Year', async () => {
  addShow('last-week', '29-12-2029');
  expect(await onThisDay(new Date(2030, 0, 2))).toBeNull();
});

it('matches Feb 29 with Feb 28 in a year without one', async () => {
  addShow('feb-28', '28-02-2019');
  addShow('mar-1', '01-03-2019');
  await onThisDay(new Date(2032, 1, 29));
  // Mar 1 is the later concert, so it comes first.
  expect(await dbOperations.getOnThisDayConcerts()).toEqual([
    expect.objectContaining({ setlistId: 'mar-1', exactDay: false }),
    // Feb 29 is Feb 28 in 2019: "on this day".
    expect.objectContaining({ setlistId: 'feb-28', exactDay: true }),
  ]);
});

it('matches Feb 29 with Feb 28 on the tablet year panel too', async () => {
  addShow('feb-28', '28-02-2019');
  addShow('mar-1', '01-03-2019');
  jest.useFakeTimers({
    now: new Date(2032, 1, 29),
    doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'],
  });
  expect(await dbOperations.getOnThisDayConcertForYear('2019')).toMatchObject({
    setlistId: 'feb-28',
    exactDay: true,
  });
});

it('says whether a show is on the date or near it', async () => {
  addShow('on-the-day', '10-06-2021');
  expect(await onThisDay(new Date(2026, 5, 10))).toMatchObject({
    setlistId: 'on-the-day',
    exactDay: true,
  });
  expect(await onThisDay(new Date(2026, 5, 12))).toMatchObject({
    setlistId: 'on-the-day',
    exactDay: false,
  });
});

it('says whether a show is on the date on the tablet year panel too', async () => {
  addShow('near-the-day', '12-06-2021');
  jest.useFakeTimers({
    now: new Date(2026, 5, 10),
    doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'],
  });
  expect(await dbOperations.getOnThisDayConcertForYear('2021')).toMatchObject({
    setlistId: 'near-the-day',
    exactDay: false,
  });
});
