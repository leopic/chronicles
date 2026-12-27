import { useContext, useSyncExternalStore } from 'react';
import { Dimensions, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import FoldRegion, { type Fold } from '../../modules/fold-region';

const TABLET_BREAKPOINT = 768;
const SIDEBAR_WIDTH = 360;

// The fold of an open foldable iPhone held sideways (the iPhone Duo), read once per window size
// and shared by every screen. Folding, unfolding and turning the phone all change the window size.
let fold: Fold | null = null;
const listeners = new Set<() => void>();
let stopWatching: (() => void) | null = null;
// Only the newest read counts: an older one can finish after it.
let lastRead = 0;

function readFold() {
  if (!FoldRegion) return;
  const read = ++lastRead;
  FoldRegion.verticalFold()
    .then((next) => {
      if (read !== lastRead) return;
      if (next?.x === fold?.x && next?.width === fold?.width) return;
      fold = next;
      listeners.forEach((listener) => listener());
    })
    // No fold to split at: the layout keeps its sidebar.
    .catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!stopWatching) {
    // react-doctor-disable-next-line react-doctor/rn-no-dimensions-get -- a store outside React: one native read per size change for every screen; the hook still renders from useWindowDimensions
    const subscription = Dimensions.addEventListener('change', readFold);
    stopWatching = () => subscription.remove();
    readFold();
  }
  return () => {
    listeners.delete(listener);
    // No screen left to tell: stop, and read afresh for the next one.
    if (listeners.size === 0) {
      stopWatching?.();
      stopWatching = null;
      fold = null;
      lastRead++;
    }
  };
}

const getFold = () => fold;

export function useTabletLayout() {
  const { width } = useWindowDimensions();
  const currentFold = useSyncExternalStore(subscribe, getFold);
  // The fold is in window points, but the split screens start after the left safe area: turned
  // the other way, the Duo's camera inset is on the left.
  // Read from the context, not useSafeAreaInsets: that throws in a component drawn on its own.
  const leftInset = useContext(SafeAreaInsetsContext)?.left ?? 0;
  const isTablet = width >= TABLET_BREAKPOINT;
  // On the open Duo the list takes the half left of the fold and the detail the other (#407),
  // so the fold doesn't cut through the detail. The iPad has no fold and keeps its sidebar.
  const sidebarWidth = currentFold
    ? Math.round(currentFold.x + currentFold.width / 2 - leftInset)
    : SIDEBAR_WIDTH;
  // Screens that split in other shares (the dashboard's halves) move their divider to the fold too.
  return { isTablet, sidebarWidth, splitAtFold: currentFold !== null };
}
