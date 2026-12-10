import { useContext, useRef, useState } from 'react';
import {
  Platform,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useChronicleColors } from './colors';
import { SOFT_TOP_EDGE, type ScreenOptions } from './largeTitle';
import { Type } from './typography';

/**
 * The native bar for a detail screen that shows its own big title in the page, where a long name
 * can wrap next to a tile or photo (a one-line large title cuts it off). The bar is transparent,
 * with the back button, and its small title shows once the page's title has scrolled under it,
 * as in Music and the App Store. iOS 26 draws the bar's glass edge over the content.
 *
 * Give the scroll view onScroll, scrollEventThrottle and contentInsetAdjustmentBehavior=
 * "automatic", and the page's title row onTitleLayout; that row's parent must sit at the top of
 * the scroll content. A title nested deeper (a name in a text block in a row) gives each level,
 * outermost first, onTitlePartLayout(level, levels, event): their offsets add up to where it ends.
 * Android gets the Material top app bar that lifts on scroll: transparent over the page (and the
 * artist's photo) at rest, in the page's color with its title once the page's title is under it.
 * Android has no automatic inset, so the scroll content starts with a contentTop spacer (0 on iOS).
 * The back button takes tintColor, else the theme accent, as the screens' own back buttons did.
 */
export function useScrollTitle(title: string, tintColor?: string) {
  const colors = useChronicleColors();
  const tint = tintColor ?? colors.accent;
  // Where the scroll view rests at its top: under the bar iOS insets it, so above 0. Only the
  // first offset above 0 counts, as in useScrollViewTop; a pull to refresh goes further.
  const rest = useRef(0);
  const titleBottom = useRef(Number.POSITIVE_INFINITY);
  const titleParts = useRef<{ y: number; height: number }[]>([]);
  const [titleUnderBar, setTitleUnderBar] = useState(false);
  // Read the context, not useHeaderHeight, which throws outside a navigator with a header.
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const contentTop = Platform.OS === 'ios' ? 0 : headerHeight;

  const onTitlePartLayout = (level: number, levels: number, event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    titleParts.current[level] = { y, height };
    const parts = titleParts.current.slice(0, levels);
    if (parts.length < levels || parts.includes(undefined as never)) return;
    titleBottom.current = parts.reduce((top, part) => top + part.y, 0) + parts[levels - 1].height;
  };
  const onTitleLayout = (event: LayoutChangeEvent) => onTitlePartLayout(0, 1, event);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { y } = event.nativeEvent.contentOffset;
    if (rest.current === 0 && y < 0) rest.current = y;
    setTitleUnderBar(y - rest.current + contentTop >= titleBottom.current);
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
          ...SOFT_TOP_EDGE,
        }
      : {
          headerShown: true,
          // Android draws a transparent title color in full, so the bar gets no title at rest.
          title: titleUnderBar ? title : '',
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: tint,
          headerStyle: { backgroundColor: titleUnderBar ? colors.background : 'transparent' },
          headerTitleStyle: { fontFamily: Type.headline.fontFamily, color: colors.textPrimary },
        };

  return { options, onScroll, onTitleLayout, onTitlePartLayout, contentTop };
}

export type ScrollTitle = ReturnType<typeof useScrollTitle>;
