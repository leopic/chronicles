import { fireEvent } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
  // A guest whose artist row is missing (a sync stores the guest's mbid only):
  // the join gives the guest a null name.
  getTestDatabase().exec(
    `PRAGMA foreign_keys = OFF;
     UPDATE songs SET withArtistMbid = 'guest-not-in-artists' WHERE id = (SELECT MIN(id) FROM songs
       WHERE setId IN (SELECT id FROM sets WHERE setlistId = 'set-1'));`,
  );
});

it('opens a setlist whose guest is not in the artists table', async () => {
  await launchApp();
  await openTab('(concerts)');
  const concerts = await findScreen('concerts-screen');
  await fireEvent.press(concerts.getByTestId('concert-set-1'));

  const setlist = await findScreen('setlist-screen');
  expect(setlist.getByText('15 Step')).toBeOnTheScreen();
});
