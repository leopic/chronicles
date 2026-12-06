// The root layout initialises i18n; tests that render mock routes don't load it.
import '@/i18n';

jest.mock('expo-constants', () => ({
  expoConfig: { extra: { setlistfmApiKey: 'test-api-key' } },
}));

// expo-asset 58.0.16 reads `AssetRegistry` from `react-native`, but jest-expo 58.0.11
// only mocks `react-native/asset-registry`, so vector-icons' font load finds an empty
// registry. Point the root export at jest-expo's mock; drop this once jest-expo does.
jest.mock('react-native/src/private/assets/AssetRegistry', () => ({
  AssetRegistry: jest.requireMock('react-native/asset-registry'),
}));

// EAS Observe runs its real JS, so the tests see what it really records. Its native metrics
// module swaps for the package's own no-op web implementation: jest-expo 58.0.14's mock of it
// predates methods Observe calls (setNetworkTracesConfig, a session's addMetric).
jest.mock('../node_modules/expo-app-metrics/build/module', () =>
  jest.requireActual('../node_modules/expo-app-metrics/build/module.web'),
);

// Apple Maps can't run under Jest: plain views stand in, holding the region and the pins. A
// city's screen has a map card, so every screen test needs it; a test can mock its own.
jest.mock('react-native-maps', () => {
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const MapView = (props: object) => createElement(View, { testID: 'native-map', ...props });
  const Marker = (props: object) =>
    createElement(View, { testID: 'native-marker', accessible: true, ...props });
  return { __esModule: true, default: MapView, Marker };
});

// The Android map's WebView has no native module under Jest; the iOS map is the one shown.
jest.mock('react-native-webview', () => ({ WebView: () => null }));

// The dev menu is a native module with no JS fallback.
jest.mock('expo-dev-client', () => ({ registerDevMenuItems: jest.fn() }));

// The home screen widget lives in its own iOS extension; Jest has no native side for it. Each
// widget records the timeline the app gives it, so tests can read it, and keeps its layout: the
// source the widget runtime runs (the 'widget' directive turns the function into a string).
jest.mock('expo-widgets', () => ({
  createWidget: (name: string, layout: string) => ({
    name,
    layout,
    updateTimeline: jest.fn(),
    updateSnapshot: jest.fn(),
    reload: jest.fn(),
    getTimeline: jest.fn(async () => []),
  }),
  widgetsDirectory: 'file:///widgets/',
}));

// The widget's artist photos are files in the app group: none under Jest.
jest.mock('@/widgets/widgetArt', () => ({
  widgetArtistArt: jest.fn(async () => ({ photo: '', color: '' })),
  pruneWidgetPhotos: jest.fn(),
  reportWidgetPhotos: jest.fn(),
}));

// DatabaseManager logs its init steps through console.warn; they're noise here.
const warn = console.warn;
jest.spyOn(console, 'warn').mockImplementation((message, ...rest) => {
  if (typeof message === 'string' && message.startsWith('Database ')) return;
  warn(message, ...rest);
});

// A Link with Link.Preview renders through expo-router's native preview view, and without
// that view (Jest) it renders null: the whole row is gone. Stand in a host element that keeps
// the row and the view's props, so tests can tap the row and see the preview is wired.
jest.mock('expo-router/build/link/preview/native', () => {
  const { createElement } = jest.requireActual('react');
  return {
    ...jest.requireActual('expo-router/build/link/preview/native'),
    NativeLinkPreview: (props: object) => createElement('NativeLinkPreview', props),
    // Link.Menu's actions, the same way: their title, icon and onSelected, for rowMenuActions.
    NativeLinkPreviewAction: (props: object) => createElement('NativeLinkPreviewAction', props),
  };
});
