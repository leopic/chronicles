import { fireEvent } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
  // A venue page whose name holds a "%" that is not an escape: decoding it throws.
  getTestDatabase().exec(`
    UPDATE venues
    SET url = 'https://www.setlist.fm/venue/100%-club-london-england-3bd6b0d4.html'
    WHERE id = 'venue-2';
  `);
});

beforeEach(async () => {
  await launchApp();
});

it('opens a setlist whose venue page name has a malformed escape', async () => {
  await openTab('(concerts)');
  const concerts = await findScreen('concerts-screen');
  await fireEvent.press(concerts.getByTestId('concert-set-2'));
  const screen = await findScreen('setlist-screen');

  expect(await screen.findByTestId('setlist-venue-link')).toHaveTextContent(
    'setlist.fm · 100%-club-london-england',
  );
});
