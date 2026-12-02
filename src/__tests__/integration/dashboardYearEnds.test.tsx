import { screen } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { launchApp } from '../../../test/screen';

// Every year on the phone timeline shows its first and its last show, next to the all-time
// landmarks (1st, 50th… show), and lists each show once.
// Seed: 2024 = set-1 Radiohead (Mar 15, the 1st show) … set-4 Arctic Monkeys (Nov 5);
// 2025 = set-5 Radiohead (Jan 20) … set-8 The Strokes (May 10, the most recent).

beforeAll(seedDatabase);
beforeEach(() => {
  // A day with no seeded show near it, so "on this day" stays out. Only Date is faked: the
  // database calls still need real timers.
  jest.useFakeTimers({
    now: new Date(2026, 7, 1),
    doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'],
  });
});
afterEach(() => jest.useRealTimers());

it('finds the first and the last show of each year', async () => {
  const ends = await dbOperations.getYearEndConcerts();
  expect(Object.keys(ends).sort()).toEqual(['2024', '2025']);
  expect(ends['2024'].first).toMatchObject({ setlistId: 'set-1', artistName: 'Radiohead' });
  expect(ends['2024'].last).toMatchObject({ setlistId: 'set-4', venueId: 'venue-4' });
  expect(ends['2025'].first.setlistId).toBe('set-5');
  expect(ends['2025'].last.setlistId).toBe('set-8');
});

it('gives a year with one show the same show at both ends', async () => {
  getTestDatabase().exec(
    `INSERT INTO setlists (id, artistMbid, venueId, eventDate, url)
     VALUES ('solo-2019', 'artist-3', 'venue-3', '01-06-2019', 'https://example.com/solo')`,
  );
  try {
    const ends = await dbOperations.getYearEndConcerts();
    expect(ends['2019'].first.setlistId).toBe('solo-2019');
    expect(ends['2019'].last.setlistId).toBe('solo-2019');
  } finally {
    getTestDatabase().exec(`DELETE FROM setlists WHERE id = 'solo-2019'`);
  }
});

it('shows every year from its last show to its first, each show once', async () => {
  await launchApp();
  expect(await screen.findByLabelText('Most recent, The Strokes, May 10, 2025')).toBeOnTheScreen();
  expect(screen.getByLabelText('First show of 2025, Radiohead, Jan 20, 2025')).toBeOnTheScreen();
  expect(screen.getByLabelText('Last show of 2024, Arctic Monkeys, Nov 5, 2024')).toBeOnTheScreen();
  // The year's first show is the 1st show ever: listed once, as the landmark.
  expect(screen.getByLabelText('1ST SHOW: Radiohead, Mar 15, 2024')).toBeOnTheScreen();
  expect(screen.queryByLabelText(/^First show of 2024/)).not.toBeOnTheScreen();
  expect(screen.queryAllByLabelText(/Radiohead, Mar 15, 2024$/)).toHaveLength(1);
});

it('keeps "Most recent" on one of two shows on the latest day', async () => {
  getTestDatabase().exec(
    `INSERT INTO setlists (id, artistMbid, venueId, eventDate, url) VALUES
       ('tie-a', 'artist-3', 'venue-3', '01-06-2026', 'https://example.com/tie-a'),
       ('tie-b', 'artist-5', 'venue-3', '01-06-2026', 'https://example.com/tie-b')`,
  );
  try {
    await launchApp();
    // Ties go by setlist id, so the last show of the day is tie-b (Kraftwerk).
    expect(await screen.findByLabelText('Most recent, Kraftwerk, Jun 1, 2026')).toBeOnTheScreen();
    expect(screen.getByLabelText('First show of 2026, Daft Punk, Jun 1, 2026')).toBeOnTheScreen();
  } finally {
    getTestDatabase().exec(`DELETE FROM setlists WHERE id IN ('tie-a', 'tie-b')`);
  }
});
