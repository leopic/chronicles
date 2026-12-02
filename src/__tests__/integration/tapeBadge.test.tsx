import { fireEvent } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
  // A tape stored as 2 (not the 1 a sync writes) on the first song of set-1.
  getTestDatabase().exec(
    `UPDATE songs SET tape = 2 WHERE id = (SELECT MIN(id) FROM songs WHERE setId IN
       (SELECT id FROM sets WHERE setlistId = 'set-1'))`,
  );
});

it('opens a setlist whose song has a tape value without a badge definition', async () => {
  await launchApp();
  await openTab('(concerts)');
  const concerts = await findScreen('concerts-screen');
  await fireEvent.press(concerts.getByTestId('concert-set-1'));

  const setlist = await findScreen('setlist-screen');
  expect(setlist.getByText('15 Step')).toBeOnTheScreen();
  expect(setlist.queryByText('Tape', { exact: false })).not.toBeOnTheScreen();
});
