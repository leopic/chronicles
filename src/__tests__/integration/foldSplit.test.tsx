import { act, renderHook } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { useTabletLayout } from '@/utils/tablet';

// #407: on the open iPhone Duo held sideways, the split between list and detail sits on the fold.
const mockVerticalFold = jest.fn();
jest.mock('../../../modules/fold-region', () => ({
  __esModule: true,
  default: { verticalFold: () => mockVerticalFold() },
}));
const mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => mockInsets,
}));
beforeEach(() => {
  mockVerticalFold.mockReset();
  Object.assign(mockInsets, { right: 0, left: 0 });
});

// The open Duo sideways: 951 pt wide, the fold (margins included) around x = 475.
const DUO_OPEN = { width: 951, height: 669, scale: 3, fontScale: 1 };
const IPAD = { width: 1194, height: 834, scale: 2, fontScale: 1 };

async function setWindow(window: typeof DUO_OPEN) {
  await act(async () => {
    Dimensions.set({ window, screen: window });
  });
}

it('puts the split on the middle of the fold', async () => {
  await setWindow(DUO_OPEN);
  mockVerticalFold.mockResolvedValue({ x: 465, width: 20 });
  const { result } = await renderHook(() => useTabletLayout());
  await act(async () => {});
  expect(result.current).toEqual({ isTablet: true, sidebarWidth: 475, splitAtFold: true });
});

// Turned the other way, the camera inset is on the left, and the split screens start after it.
it('puts the split on the fold when the left safe area moves the screen', async () => {
  await setWindow(DUO_OPEN);
  Object.assign(mockInsets, { left: 84 });
  mockVerticalFold.mockResolvedValue({ x: 455, width: 40 });
  const { result } = await renderHook(() => useTabletLayout());
  await act(async () => {});
  expect(result.current.sidebarWidth).toBe(475 - 84);
});

it('keeps the 360 pt sidebar on a screen with no fold', async () => {
  await setWindow(IPAD);
  mockVerticalFold.mockResolvedValue(null);
  const { result } = await renderHook(() => useTabletLayout());
  await act(async () => {});
  expect(result.current).toEqual({ isTablet: true, sidebarWidth: 360, splitAtFold: false });
});

it('keeps the sidebar when the fold cannot be read', async () => {
  mockVerticalFold.mockRejectedValue(new Error('no window'));
  const { result } = await renderHook(() => useTabletLayout());
  await act(async () => {});
  expect(result.current.sidebarWidth).toBe(360);
});

it('reads the fold again when the window changes, and once for every screen', async () => {
  await setWindow(IPAD);
  mockVerticalFold.mockResolvedValue(null);
  const first = await renderHook(() => useTabletLayout());
  const second = await renderHook(() => useTabletLayout());
  await act(async () => {});
  expect(mockVerticalFold).toHaveBeenCalledTimes(1);

  // Unfolded and turned sideways: the fold shows up, and both screens split on it.
  mockVerticalFold.mockResolvedValue({ x: 465, width: 20 });
  await setWindow(DUO_OPEN);
  await act(async () => {});
  expect(mockVerticalFold).toHaveBeenCalledTimes(2);
  expect(first.result.current.sidebarWidth).toBe(475);
  expect(second.result.current.sidebarWidth).toBe(475);

  // Folded again: back to the sidebar.
  mockVerticalFold.mockResolvedValue(null);
  await setWindow(IPAD);
  await act(async () => {});
  expect(first.result.current.sidebarWidth).toBe(360);
});

it('ignores an older read that finishes after a newer one', async () => {
  let finishOld: (fold: unknown) => void = () => {};
  mockVerticalFold.mockReturnValueOnce(new Promise((resolve) => (finishOld = resolve)));
  const { result } = await renderHook(() => useTabletLayout());

  mockVerticalFold.mockResolvedValue(null);
  await setWindow(IPAD);
  await act(async () => {});
  // The first read, from before the change, comes back last with a fold that is gone.
  await act(async () => finishOld({ x: 465, width: 20 }));
  expect(result.current.sidebarWidth).toBe(360);
});
