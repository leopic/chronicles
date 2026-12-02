import { fireEvent } from 'expo-router/testing-library';
import { DatabaseOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
  // A song stored without a position (the column is nullable). Not the set's first song, so a
  // fallback to position 0 would collide with it.
  getTestDatabase().exec(`UPDATE songs SET songOrder = NULL WHERE id = (
    SELECT s.id FROM songs s JOIN sets st ON st.id = s.setId
    WHERE st.setlistId = 'set-1' AND s.songOrder > 0 LIMIT 1)`);
});

it('opens a setlist that has a song without a position', async () => {
  await launchApp();
  await openTab('(concerts)');
  const concerts = await findScreen('concerts-screen');
  await fireEvent.press(concerts.getByTestId('concert-set-1'));
  const setlist = await findScreen('setlist-screen');
  expect(setlist.getByText('Radiohead')).toBeOnTheScreen();
});

// As position 0 it would share its key with the set's first song and change that song's count.
it('counts plays only for songs with a position, one row per position', async () => {
  const rows = await new DatabaseOperations().getSongPlayCounts('set-1');
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((row) => row.songOrder !== null)).toBe(true);
  const keys = rows.map((row) => `${row.setId}:${row.songOrder}`);
  expect(new Set(keys).size).toBe(keys.length);
});
