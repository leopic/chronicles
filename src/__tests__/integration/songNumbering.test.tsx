import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { dbOperations } from '@/database/operations';
import { resetSongNumberingForTests } from '@/settings/songNumbering';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, pressHeaderButton } from '../../../test/screen';

// Song numbers run through the whole show by default, so the encore goes on from the main
// set. Settings → Display can start them at 01 in every set, as setlist.fm draws its sets.
// Seed: set-1 (Radiohead) has 4 songs in the main set and 2 in the encore. set-5 gets an empty
// set and then a second set that opens with a tape: the empty one is not shown and takes no
// number, the tape takes one.

beforeAll(async () => {
  await seedDatabase();
  getTestDatabase().exec(`
    INSERT INTO sets (id, setlistId, name, songOrder) VALUES (200, 'set-5', 'Empty', 1);
    INSERT INTO sets (id, setlistId, name, songOrder) VALUES (201, 'set-5', 'Second', 2);
    INSERT INTO songs (setId, name, tape, songOrder) VALUES (201, 'Intro Tape', 1, 0);
    INSERT INTO songs (setId, name, songOrder) VALUES (201, 'Creep', 1);
  `);
});
beforeEach(async () => {
  await dbOperations.upsertMetadata('songNumbering', 'show');
  resetSongNumberingForTests();
});

async function openSetlist(id = 'set-1', lastSong = 'Karma Police') {
  await act(async () => router.navigate(`/(concerts)/${id}`));
  const setlist = await findScreen('setlist-screen');
  expect(await setlist.findByText(lastSong)).toBeOnTheScreen();
  return setlist;
}

it('numbers the songs through the whole show by default', async () => {
  await launchApp();
  const setlist = await openSetlist();
  expect(setlist.getByText('04')).toBeOnTheScreen();
  // The encore's first song, read by VoiceOver as 5.
  expect(setlist.getByText('05')).toHaveAccessibleName('5');
  expect(setlist.getByText('06')).toBeOnTheScreen();
  expect(setlist.getAllByText('01')).toHaveLength(1);
});

it('starts every set at 01 once Settings → Display says so, and stores the choice', async () => {
  await launchApp();
  await pressHeaderButton('Open settings');
  await fireEvent.press(await screen.findByTestId('settings-display-row'));
  const show = await screen.findByTestId('display-numbering-show');
  const perSet = screen.getByTestId('display-numbering-set');
  expect(show).toBeChecked();
  expect(perSet).not.toBeChecked();

  await fireEvent.press(perSet);
  await waitFor(() => expect(screen.getByTestId('display-numbering-set')).toBeChecked());
  expect(screen.getByTestId('display-numbering-show')).not.toBeChecked();
  expect(await dbOperations.getMetadata('songNumbering')).toBe('set');

  const setlist = await openSetlist();
  expect(setlist.getAllByText('01')).toHaveLength(2);
  expect(setlist.queryByText('05')).not.toBeOnTheScreen();
});

it('reads a stored "per set" when the app starts', async () => {
  await dbOperations.upsertMetadata('songNumbering', 'set');
  resetSongNumberingForTests();
  await launchApp();
  const setlist = await openSetlist();
  await waitFor(() => expect(setlist.getAllByText('01')).toHaveLength(2));
});

it('skips an empty set and counts a tape, through the whole show and per set', async () => {
  await launchApp();
  let setlist = await openSetlist('set-5', 'Creep');
  // Main set 01–03, the tape 04, Creep 05.
  expect(setlist.getByText('04')).toBeOnTheScreen();
  expect(setlist.getByText('05')).toBeOnTheScreen();
  expect(setlist.queryByText('Empty')).not.toBeOnTheScreen();

  await dbOperations.upsertMetadata('songNumbering', 'set');
  resetSongNumberingForTests();
  await launchApp();
  setlist = await openSetlist('set-5', 'Creep');
  await waitFor(() => expect(setlist.getAllByText('01')).toHaveLength(2));
  expect(setlist.getAllByText('02')).toHaveLength(2);
  expect(setlist.queryByText('04')).not.toBeOnTheScreen();
});
