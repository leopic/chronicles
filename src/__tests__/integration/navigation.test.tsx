import { fireEvent, screen } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import {
  findNativeHeader,
  findScreen,
  goBackThroughNativeBar,
  launchApp,
  openTab,
  pressHeaderMenuItem,
} from '../../../test/screen';

// Headless counterparts of the seeded Maestro flows (.maestro/02–06), on the
// same fixture. Rows are picked by id rather than position so a sort change
// doesn't silently retarget a test.
beforeAll(seedDatabase);

beforeEach(launchApp);

it('concerts → setlist → back', async () => {
  await openTab('(concerts)');
  const concerts = await findScreen('concerts-screen');
  await fireEvent.press(concerts.getByTestId('concert-set-8'));

  const setlist = await findScreen('setlist-screen');
  expect(setlist.getByText('The Strokes')).toBeOnTheScreen();
  expect(setlist.getByText('Hard to Explain')).toBeOnTheScreen();

  // On a phone the setlist has the native bar's back button.
  await goBackThroughNativeBar('setlist-screen');
  expect(screen).toHaveSegments(['(tabs)', '(concerts)']);
});

it('artists → artist concerts → setlist → back chain', async () => {
  await openTab('(artists)');
  const artists = await findScreen('artists-screen');
  await fireEvent.press(artists.getByTestId('artist-artist-2'));

  const artistConcerts = await findScreen('artist-concerts-screen');
  await fireEvent.press(artistConcerts.getByTestId('artist-concert-set-8'));

  const setlist = await findScreen('setlist-screen');
  expect(setlist.getByText('Someday')).toBeOnTheScreen();

  await goBackThroughNativeBar('setlist-screen');
  // On a phone the artist has the native bar's back button.
  await goBackThroughNativeBar('artist-concerts-screen');
  expect(screen).toHaveSegments(['(tabs)', '(artists)']);
});

it('venues → venue concerts → setlist → back chain', async () => {
  await openTab('(venues)');
  const venues = await findScreen('venues-screen');
  await fireEvent.press(venues.getByTestId('venue-venue-2'));

  const venueConcerts = await findScreen('venue-concerts-screen');
  await fireEvent.press(venueConcerts.getByTestId('venue-concert-set-6'));

  const setlist = await findScreen('setlist-screen');
  expect(setlist.getByText('Kraftwerk')).toBeOnTheScreen();

  await goBackThroughNativeBar('setlist-screen');
  // On a phone the venue has the native bar's back button.
  await goBackThroughNativeBar('venue-concerts-screen');
  expect(screen).toHaveSegments(['(tabs)', '(venues)']);
});

it('venues → countries → back', async () => {
  await openTab('(venues)');
  await findScreen('venues-screen');
  await pressHeaderMenuItem('Browse by place', 'Countries');

  const countries = await findScreen('countries-screen');
  expect(countries.getByText('Germany')).toBeOnTheScreen();

  await goBackThroughNativeBar('countries-screen');
  expect(screen).toHaveSegments(['(tabs)', '(venues)']);
});

it('venues → continents → continent detail → back chain', async () => {
  await openTab('(venues)');
  await findScreen('venues-screen');
  await pressHeaderMenuItem('Browse by place', 'Continents');

  const continents = await findScreen('continents-screen');
  await fireEvent.press(continents.getByTestId('continent-Europe'));
  expect(screen).toHaveSegments(['(tabs)', '(venues)', 'continent-detail']);

  // On a phone it has the native large title and back button, like the list it opens from.
  await findScreen('continent-detail-screen');
  expect(findNativeHeader('Europe')?.props).toMatchObject({ largeTitle: true, hidden: false });
  await goBackThroughNativeBar('continent-detail-screen');
  await goBackThroughNativeBar('continents-screen');
  expect(screen).toHaveSegments(['(tabs)', '(venues)']);
});

it.each([
  ['Continents', 'continents-screen', /^\d+ continents?$/],
  ['Countries', 'countries-screen', /^\d+ countr(y|ies)$/],
  ['Cities', 'cities-screen', /^\d+ cit(y|ies)$/],
])('venues → %s shows its header and goes back', async (title, screenId, subtitle) => {
  await openTab('(venues)');
  await findScreen('venues-screen');
  await pressHeaderMenuItem('Browse by place', title);

  // On a phone the title is the native large title, with the count under it in the list.
  const list = await findScreen(screenId);
  expect(findNativeHeader(title)?.props).toMatchObject({ largeTitle: true, hidden: false });
  expect(list.getByText(subtitle)).toBeOnTheScreen();

  await goBackThroughNativeBar(screenId);
  expect(screen).toHaveSegments(['(tabs)', '(venues)']);
});
