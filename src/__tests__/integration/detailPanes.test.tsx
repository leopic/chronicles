import { BackHandler } from 'react-native';
import { act, fireEvent } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { findScreen, launchApp, layOutLists, openTab } from '../../../test/screen';

// The detail panes only render on a wide layout (iPad, split view).
jest.mock('@/utils/tablet', () => ({
  useTabletLayout: () => ({ isTablet: true, sidebarWidth: 360 }),
}));

beforeAll(seedDatabase);

beforeEach(launchApp);

it("lists an artist's concerts in the pane, older year group included", async () => {
  await openTab('(artists)');
  const artists = await findScreen('artists-screen');
  await fireEvent.press(artists.getByTestId('artist-artist-1'));
  await layOutLists();

  // Radiohead: set-5 in 2025, set-1 in 2024 (the older group, further down the list).
  expect(await artists.findByText('2025')).toBeOnTheScreen();
  expect(await artists.findByText('2024')).toBeOnTheScreen();
  expect(await artists.findByText('In Rainbows Tour')).toBeOnTheScreen();
  expect(artists.getByText('Madison Square Garden')).toBeOnTheScreen();
  // VoiceOver reads a row's date, venue, place and tour, not its "›" arrow.
  expect(
    artists.getByRole('button', {
      name: 'Mar 15, 2024, Madison Square Garden, New York, United States, In Rainbows Tour',
    }),
  ).toBeOnTheScreen();
  expect(artists.queryAllByRole('button', { name: /›/ })).toHaveLength(0);
  expect(
    artists.getAllByTestId('row-chevron', { includeHiddenElements: true }).length,
  ).toBeGreaterThan(0);
  expect(artists.queryAllByTestId('row-chevron')).toHaveLength(0);
  expect(artists.getAllByText(/^20\d\d$/).map((node) => node.props.children)).toEqual([
    '2025',
    '2024',
  ]);
});

it("lists a venue's concerts in the pane, older year group included", async () => {
  await openTab('(venues)');
  const venues = await findScreen('venues-screen');
  await fireEvent.press(venues.getByTestId('venue-venue-2'));
  await layOutLists();

  // Columbiahalle: set-5 and set-6 in 2025, set-2 in 2024 (the older group).
  expect(await venues.findByText('2025')).toBeOnTheScreen();
  expect(await venues.findByText('2024')).toBeOnTheScreen();
  expect(await venues.findByText('The New Abnormal Tour')).toBeOnTheScreen();
  // Every concert, not just one per year, and the years newest first.
  expect(venues.getByText('Radiohead')).toBeOnTheScreen();
  expect(venues.getByText('Kraftwerk')).toBeOnTheScreen();
  expect(venues.getByText('The Strokes')).toBeOnTheScreen();
  expect(venues.queryAllByRole('button', { name: /›/ })).toHaveLength(0);
  expect(
    venues.getAllByTestId('row-chevron', { includeHiddenElements: true }).length,
  ).toBeGreaterThan(0);
  expect(venues.queryAllByTestId('row-chevron')).toHaveLength(0);
  // Berlin is a city and a state; the name is said once.
  expect(venues.getAllByText('Berlin, Germany').length).toBeGreaterThan(0);
  expect(venues.queryByText('Berlin, Berlin, Germany')).not.toBeOnTheScreen();
  expect(venues.getAllByText(/^20\d\d$/).map((node) => node.props.children)).toEqual([
    '2025',
    '2024',
  ]);
});

// #406: a concert in an artist or venue pane opens in that pane, so the list on the left stays.
describe('a concert opened from a pane', () => {
  const madisonSquareGarden =
    'Mar 15, 2024, Madison Square Garden, New York, United States, In Rainbows Tour';

  it('shows the setlist in the artist pane and goes back to its concerts', async () => {
    await openTab('(artists)');
    const artists = await findScreen('artists-screen');
    await fireEvent.press(artists.getByTestId('artist-artist-1'));
    await layOutLists();
    await fireEvent.press(await artists.findByRole('button', { name: madisonSquareGarden }));

    // set-1's main set opens with "15 Step"; the artist list is still there next to it.
    expect(await artists.findByText('15 Step')).toBeOnTheScreen();
    expect(artists.getByTestId('pane-setlist')).toBeOnTheScreen();
    expect(artists.getByTestId('artist-artist-2')).toBeOnTheScreen();
    // VoiceOver and TalkBack skip the concerts under the setlist.
    expect(artists.queryByRole('button', { name: madisonSquareGarden })).not.toBeOnTheScreen();
    expect(
      artists.getByTestId('pane-content', { includeHiddenElements: true }).props,
    ).toMatchObject({
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    });

    await fireEvent.press(artists.getByLabelText('Go back'));
    expect(artists.queryByText('15 Step')).not.toBeOnTheScreen();
    expect(artists.getByRole('button', { name: madisonSquareGarden })).toBeOnTheScreen();
  });

  it('starts a newly picked artist on its concerts, not on the open setlist', async () => {
    await openTab('(artists)');
    const artists = await findScreen('artists-screen');
    await fireEvent.press(artists.getByTestId('artist-artist-1'));
    await layOutLists();
    await fireEvent.press(await artists.findByRole('button', { name: madisonSquareGarden }));
    expect(await artists.findByText('15 Step')).toBeOnTheScreen();

    await fireEvent.press(artists.getByTestId('artist-artist-2'));
    await layOutLists();
    expect(artists.queryByTestId('pane-setlist')).not.toBeOnTheScreen();
    expect(await artists.findByText('The New Abnormal Tour')).toBeOnTheScreen();
  });

  // Android's Back closes the setlist first, as when it was its own screen.
  it('closes the setlist on Android Back', async () => {
    const back = jest.spyOn(BackHandler, 'addEventListener');
    await openTab('(artists)');
    const artists = await findScreen('artists-screen');
    await fireEvent.press(artists.getByTestId('artist-artist-1'));
    await layOutLists();
    await fireEvent.press(await artists.findByRole('button', { name: madisonSquareGarden }));
    expect(await artists.findByText('15 Step')).toBeOnTheScreen();

    const handlers = back.mock.calls
      .filter(([event]) => event === 'hardwareBackPress')
      .map(([, handler]) => handler);
    expect(handlers.length).toBeGreaterThan(0);
    let handled = false;
    await act(async () => {
      handled = (handlers[handlers.length - 1] as () => boolean | null | undefined)() === true;
    });
    expect(handled).toBe(true);
    expect(artists.queryByText('15 Step')).not.toBeOnTheScreen();
    back.mockRestore();
  });

  it('starts a newly picked venue on its concerts, not on the open setlist', async () => {
    await openTab('(venues)');
    const venues = await findScreen('venues-screen');
    await fireEvent.press(venues.getByTestId('venue-venue-2'));
    await layOutLists();
    await fireEvent.press(await venues.findByRole('button', { name: /Kraftwerk/ }));
    expect(await venues.findByText('Autobahn')).toBeOnTheScreen();

    await fireEvent.press(venues.getByTestId('venue-venue-1'));
    await layOutLists();
    expect(venues.queryByTestId('pane-setlist')).not.toBeOnTheScreen();
    expect(await venues.findByText('In Rainbows Tour')).toBeOnTheScreen();
  });

  it('shows the setlist in the venue pane and goes back to its concerts', async () => {
    await openTab('(venues)');
    const venues = await findScreen('venues-screen');
    await fireEvent.press(venues.getByTestId('venue-venue-2'));
    await layOutLists();
    // Columbiahalle's Kraftwerk show (set-6) opens with "Autobahn".
    await fireEvent.press(await venues.findByRole('button', { name: /Kraftwerk/ }));

    expect(await venues.findByText('Autobahn')).toBeOnTheScreen();
    expect(venues.getByTestId('venue-venue-1')).toBeOnTheScreen();

    await fireEvent.press(venues.getByLabelText('Go back'));
    expect(venues.queryByText('Autobahn')).not.toBeOnTheScreen();
    expect(venues.getByRole('button', { name: /Kraftwerk/ })).toBeOnTheScreen();
  });
});
