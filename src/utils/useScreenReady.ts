import { useEffect, useRef } from 'react';
import { useObserve } from 'expo-observe';

/**
 * Tells EAS Observe the screen is usable: its data has loaded and replaced the skeleton. That
 * is the screen's TTI (`eas observe:routes`, "Nav TTI"); without it Observe only knows when the
 * first frame drew.
 *
 * Once per screen: useObserve's markInteractive changes with every navigation, and a later call
 * (say, after coming back to a screen left while it loaded) would count the time away as load
 * time.
 */
export function useScreenReady(ready: boolean) {
  const { markInteractive } = useObserve();
  const marked = useRef(false);
  useEffect(() => {
    if (!ready || marked.current) return;
    marked.current = true;
    void markInteractive();
  }, [ready, markInteractive]);
}
