import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { seedDatabase } from '../../../test/database';
import { findScreen, launchApp, pressHeaderButton } from '../../../test/screen';

beforeAll(seedDatabase);
beforeEach(launchApp);

type Node = { type: unknown; props: Record<string, unknown>; parent: Node | null };

// The native screen that presents a node (a modal one for a sheet).
const screenOf = (node: Node) => {
  let parent = node.parent;
  while (parent && parent.type !== 'RNSScreen' && parent.type !== 'RNSModalScreen') {
    parent = parent.parent;
  }
  return parent;
};

// On a phone the badge is a button in the native bar.
const pressBadge = () => pressHeaderButton('Show recognition for this concert');

// The badge opens the sheet in the tab the setlist is in: each tab's stack has the route.
it.each([
  ['(home)', '/(home)/concert/set-1'],
  ['(concerts)', '/(concerts)/set-1'],
  ['(artists)', '/(artists)/set-1'],
  ['(venues)', '/(venues)/set-1'],
] as const)('opens the recognition sheet in %s as a native form sheet', async (tab, href) => {
  await act(async () => router.push(href));
  await findScreen('setlist-screen');
  await pressBadge();

  const sheet = await screen.findByTestId('recognition-sheet');
  expect(screen).toHaveSegments(['(tabs)', tab, 'recognition', '[id]']);
  expect(screenOf(sheet as unknown as Node)?.props).toMatchObject({
    stackPresentation: 'formSheet',
    sheetGrabberVisible: true,
  });
  expect(await screen.findByText('1st Radiohead show')).toBeOnTheScreen();

  await fireEvent.press(screen.getByTestId('recognition-done-button'));
  await waitFor(() => expect(screen.queryByTestId('recognition-sheet')).not.toBeOnTheScreen());
  expect(screen).toHaveSegments(segmentsOf(tab));
});

// The setlist route each tab opens.
const segmentsOf = (tab: string) =>
  tab === '(home)' ? ['(tabs)', tab, 'concert', '[id]'] : ['(tabs)', tab, '[id]'];

it('opens one sheet for a quick second tap', async () => {
  await act(async () => router.push('/(concerts)/set-1'));
  await findScreen('setlist-screen');
  await pressBadge();
  await pressBadge();
  await screen.findByTestId('recognition-sheet');

  await fireEvent.press(screen.getByTestId('recognition-done-button'));

  await waitFor(() => expect(screen.queryByTestId('recognition-sheet')).not.toBeOnTheScreen());
  expect(screen).toHaveSegments(segmentsOf('(concerts)'));
});

// A link to a concert that isn't there has nothing to show.
it('closes the sheet for an unknown concert', async () => {
  await act(async () => router.push('/(concerts)/set-1'));
  await findScreen('setlist-screen');
  await act(async () => router.push('/(concerts)/recognition/missing'));

  await waitFor(() => expect(screen).toHaveSegments(segmentsOf('(concerts)')));
  expect(screen.queryByTestId('recognition-sheet')).not.toBeOnTheScreen();
});
