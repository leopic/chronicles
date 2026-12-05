import { StyleSheet, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { chronicleLight } from '@/utils/colors';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import {
  findNativeHeader,
  findScreen,
  launchApp,
  openTab,
  pressHeaderButton,
} from '../../../test/screen';

beforeAll(async () => {
  await seedDatabase();
  // What a sync adds that the seed lacks: a tape intro, a guest, a song heard at two
  // Radiohead concerts, and a last-edit stamp.
  getTestDatabase().exec(`
    UPDATE songs SET tape = 1 WHERE setId = 1 AND name = '15 Step';
    UPDATE songs SET withArtistMbid = 'artist-2' WHERE setId = 1 AND name = 'Nude';
    INSERT INTO songs (setId, name, songOrder) VALUES (6, 'Bodysnatchers', 3);
    UPDATE setlists SET lastUpdated = '2024-03-20T10:00:00.000+0000' WHERE id = 'set-1';
  `);
});

beforeEach(launchApp);

it('shows the tape, guests, month strip and repeat songs on a setlist', async () => {
  await openTab('(concerts)');
  const concerts = await findScreen('concerts-screen');
  await fireEvent.press(concerts.getByTestId('concert-set-1'));

  const setlist = await findScreen('setlist-screen');
  expect(setlist.getByText('Tape')).toBeOnTheScreen();
  // Madison Square Garden: New York is the city and the state; the name is said once.
  expect(setlist.getByText('New York, United States')).toBeOnTheScreen();
  expect(setlist.getByText('With The Strokes')).toBeOnTheScreen();
  // 15 March: 14 days before, 16 after. VoiceOver skips it; the date line says the same.
  const strip = `${'·'.repeat(14)}●${'·'.repeat(16)}`;
  expect(setlist.getByText(strip, { includeHiddenElements: true })).toBeOnTheScreen();
  expect(setlist.queryByText(strip)).not.toBeOnTheScreen();
  // The play counts show once the bar button turns them on.
  await pressHeaderButton('Show play counts');
  expect(await setlist.findByText('heard 2×')).toBeOnTheScreen();
  expect(setlist.getByLabelText('heard 2 times')).toBeOnTheScreen();
  // Back to the default, so the next tests start with the counts hidden.
  await pressHeaderButton('Hide play counts');
});

it('reads a song with its number', async () => {
  await openTab('(concerts)');
  const concerts = await findScreen('concerts-screen');
  await fireEvent.press(concerts.getByTestId('concert-set-1'));

  const setlist = await findScreen('setlist-screen');
  let row = setlist.getByText('15 Step').parent;
  while (row && row.props.accessible !== true) row = row.parent;
  expect(row).not.toBeNull();
  // Read as "1", not "zero one".
  expect(within(row as NonNullable<typeof row>).getByLabelText('1')).toBeOnTheScreen();
});

// Berlin and New York are each a city and a state; the name is said once.
it('says a place once on the artist and venue concert lists', async () => {
  await openTab('(artists)');
  const artists = await findScreen('artists-screen');
  await fireEvent.press(artists.getByTestId('artist-artist-1'));
  const artistConcerts = await findScreen('artist-concerts-screen');
  expect(artistConcerts.getByText('Berlin, Germany')).toBeOnTheScreen();
  expect(artistConcerts.getByText('New York, United States')).toBeOnTheScreen();

  await openTab('(venues)');
  const venues = await findScreen('venues-screen');
  await fireEvent.press(venues.getByTestId('venue-venue-2'));
  const venueConcerts = await findScreen('venue-concerts-screen');
  expect(venueConcerts.getAllByText('Berlin, Germany').length).toBeGreaterThan(0);
  expect(venueConcerts.queryByText('Berlin, Berlin, Germany')).not.toBeOnTheScreen();
});

// Both lines were dropped: the sort letter and the edit date told little about the concerts.
it('shows neither the filing letter nor the setlist edit date on an artist', async () => {
  await act(async () =>
    router.navigate({ pathname: '/(artists)/concerts', params: { artist: 'artist-1' } }),
  );
  const artist = await findScreen('artist-concerts-screen');
  expect(artist.getByText(/^\d+ concerts? · /)).toBeOnTheScreen();
  expect(artist.queryByText(/^Filed under/)).not.toBeOnTheScreen();
  expect(artist.queryByText(/^Setlist edited/)).not.toBeOnTheScreen();
});

it('shows the venue initials and its setlist.fm page', async () => {
  await openTab('(venues)');
  const venues = await findScreen('venues-screen');
  await fireEvent.press(venues.getByTestId('venue-venue-1'));

  const venue = await findScreen('venue-concerts-screen');
  expect(venue.getByText('MSG')).toBeOnTheScreen();
  expect(venue.getByText('setlist.fm/venue/madison-square-garden.html')).toBeOnTheScreen();
});

// The city keeps its coordinates in the database, but the screen no longer prints them.
it('shows no city coordinates, and the country flag', async () => {
  await act(async () =>
    router.navigate({
      pathname: '/(venues)/city-detail',
      params: { city: 'New York', country: 'United States' },
    }),
  );
  expect(await screen.findByText(/^United States · /)).toBeOnTheScreen();
  expect(screen.queryByText(/°[NS]/)).not.toBeOnTheScreen();

  await act(async () =>
    router.navigate({ pathname: '/(venues)/country-detail', params: { country: 'Germany' } }),
  );
  // On a phone the name and flag are the native large title.
  await waitFor(() => expect(findNativeHeader('🇩🇪 Germany')).toBeDefined());
});

// Every tab opens the same setlist screen, so the message looks the same in each.
it.each(['/(concerts)', '/(artists)', '/(venues)', '/(home)/concert'])(
  'shows "Setlist not found" in the middle of the screen in %s',
  async (tab) => {
    await act(async () => router.navigate(`${tab}/no-such-setlist`));
    const message = await screen.findByText('Setlist not found');
    const page = StyleSheet.flatten(message.parent?.props.style as ViewStyle);
    expect(page?.justifyContent).toBe('center');
    expect(StyleSheet.flatten(message.props.style).color).toBe(chronicleLight.accent);
  },
);
