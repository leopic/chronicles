import { Linking } from 'react-native';
import { fireEvent } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp, openTab } from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
  // A venue page as setlist.fm writes it, with an escaped letter and the venue's id, and a
  // venue without one.
  getTestDatabase().exec(`
    UPDATE venues
    SET url = 'https://www.setlist.fm/venue/k%C3%B6ln-arena-cologne-germany-23d6b0d3.html'
    WHERE id = 'venue-3';
    UPDATE venues SET url = NULL WHERE id = 'venue-4';
  `);
});

beforeEach(async () => {
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await launchApp();
});

async function openSetlist(id: string) {
  await openTab('(concerts)');
  const concerts = await findScreen('concerts-screen');
  await fireEvent.press(concerts.getByTestId(`concert-${id}`));
  return findScreen('setlist-screen');
}

it("links to the venue's setlist.fm page under the venue", async () => {
  const screen = await openSetlist('set-1');

  const link = await screen.findByTestId('setlist-venue-link');
  expect(link).toHaveTextContent('setlist.fm · madison-square-garden');
  expect(link).toHaveAccessibleName('Open the venue on setlist.fm');

  await fireEvent.press(link);
  expect(Linking.openURL).toHaveBeenCalledWith(
    'https://www.setlist.fm/venue/madison-square-garden.html',
  );
});

it('shows the page name with its letters, without the id', async () => {
  const screen = await openSetlist('set-3');

  expect(await screen.findByTestId('setlist-venue-link')).toHaveTextContent(
    'setlist.fm · köln-arena-cologne-germany',
  );
});

it('shows no link for a venue without a page', async () => {
  const screen = await openSetlist('set-4');

  expect(await screen.findByText('Astra')).toBeOnTheScreen();
  expect(screen.queryByTestId('setlist-venue-link')).not.toBeOnTheScreen();
});
