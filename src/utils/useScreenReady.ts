import { useEffect } from 'react';
import { useObserve } from 'expo-observe';

/**
 * Tells EAS Observe the screen is usable: its data has loaded and replaced the skeleton. That
 * is the screen's TTI (`eas observe:routes`, "Nav TTI"); without it Observe only knows when the
 * first frame drew. Observe keeps the first call per navigation.
 */
export function useScreenReady(ready: boolean) {
  const { markInteractive } = useObserve();
  useEffect(() => {
    if (ready) markInteractive();
  }, [ready, markInteractive]);
}
