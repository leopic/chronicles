import { useRef, useState } from 'react';
import {
  Platform,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useChronicleColors } from './colors';
import type { ScreenOptions } from './largeTitle';
import { Type } from './typography';

/**
 * The native bar for a detail screen that shows its own big title in the page, where a long name
 * can wrap next to a tile or photo (a one-line large title cuts it off). The bar is transparent,
 * with the back button, and its small title shows once the page's title has scrolled under it,
 * as in Music and the App Store. iOS 26 draws the bar's glass edge over the content.
 *
 * Give the scroll view onScroll, scrollEventThrottle and contentInsetAdjustmentBehavior=
 * "automatic", and the page's title row onTitleLayout; that row's parent must sit at the top of
 * the scroll content. Android gets a plain, solid bar with the title (see largeTitle.ts). The
 * back button takes tintColor, else the theme accent, as the screens' own back buttons did.
 */
export function useScrollTitle(title: string, tintColor?: string) {
  const colors = useChronicleColors();
  const tint = tintColor ?? colors.accent;
  // Where the scroll view rests at its top: under the bar iOS insets it, so above 0. Only the
  // first offset above 0 counts, as in useScrollViewTop; a pull to refresh goes further.
  const rest = useRef(0);
  const titleBottom = useRef(Number.POSITIVE_INFINITY);
  const [titleUnderBar, setTitleUnderBar] = useState(false);

  const onTitleLayout = (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    titleBottom.current = y + height;
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { y } = event.nativeEvent.contentOffset;
    if (rest.current === 0 && y < 0) rest.current = y;
    setTitleUnderBar(y - rest.current >= titleBottom.current);
  };

  const options: ScreenOptions =
    Platform.OS === 'ios'
      ? {
          headerShown: true,
          // Kept while hidden, so the next screen's back button still reads it.
          title,
          headerTransparent: true,
          headerShadowVisible: false,
          headerLargeTitleEnabled: false,
          headerTintColor: tint,
          headerTitleStyle: {
            fontFamily: Type.headline.fontFamily,
            color: titleUnderBar ? colors.textPrimary : 'transparent',
          },
        }
      : {
          headerShown: true,
          title,
          headerShadowVisible: false,
          headerTintColor: tint,
          headerStyle: { backgroundColor: colors.background },
          headerTitleStyle: { fontFamily: Type.headline.fontFamily, color: colors.textPrimary },
        };

  return { options, onScroll, onTitleLayout };
}
