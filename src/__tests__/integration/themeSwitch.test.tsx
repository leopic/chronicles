import { act, screen } from 'expo-router/testing-library';
import { chronicleDark, chronicleLight } from '@/utils/colors';
import { seedDatabase } from '../../../test/database';
import { findScreen, launchApp, layOutLists, openTab, pickSort } from '../../../test/screen';

// The system theme, switchable while a screen is open, as when the user flips dark mode on.
const mockSchemeListeners = new Set<() => void>();
let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => {
  const { useSyncExternalStore } = jest.requireActual('react');
  const subscribe = (listener: () => void) => {
    mockSchemeListeners.add(listener);
    return () => mockSchemeListeners.delete(listener);
  };
  return { __esModule: true, default: () => useSyncExternalStore(subscribe, () => mockScheme) };
});

async function switchTheme(scheme: 'light' | 'dark') {
  await act(async () => {
    mockScheme = scheme;
    mockSchemeListeners.forEach((listener) => listener());
  });
}

beforeAll(async () => {
  await seedDatabase();
});

afterEach(async () => {
  await switchTheme('light');
});

// A list draws a row again only when its data or extraData changes. Rows styled from the
// screen's StyleSheet kept the old theme's text color: dark names on a dark background.
function expectTextColor(text: string, color: string) {
  const nodes = screen.getAllByText(text);
  expect(nodes.length).toBeGreaterThan(0);
  nodes.forEach((node) => expect(node).toHaveStyle({ color }));
}

it.each([
  ['artists', '(artists)', 'artists-screen', 'Radiohead'],
  ['concerts', '(concerts)', 'concerts-screen', 'Kraftwerk'],
  ['venues', '(venues)', 'venues-screen', 'Columbiahalle'],
] as const)('redraws the %s list rows in the new theme', async (_, tab, screenId, text) => {
  await launchApp();
  await openTab(tab);
  await findScreen(screenId);
  await layOutLists();
  expectTextColor(text, chronicleLight.textPrimary);

  await switchTheme('dark');
  await layOutLists();
  expectTextColor(text, chronicleDark.textPrimary);
});

it('redraws the concerts By Name rows in the new theme', async () => {
  await launchApp();
  await openTab('(concerts)');
  await findScreen('concerts-screen');
  await pickSort('Artist');
  await layOutLists();
  expectTextColor('Kraftwerk', chronicleLight.textPrimary);

  await switchTheme('dark');
  await layOutLists();
  expectTextColor('Kraftwerk', chronicleDark.textPrimary);
});
