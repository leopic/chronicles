import { fireEvent } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
  // A song stored without a position (the column is nullable).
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
