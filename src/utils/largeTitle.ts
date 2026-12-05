import type { ComponentProps } from 'react';
import { Platform } from 'react-native';
import type { Stack } from 'expo-router';
import { useChronicleColors } from './colors';
import { Type } from './typography';

export type ScreenOptions = Exclude<
  NonNullable<ComponentProps<typeof Stack.Screen>['options']>,
  (...args: never[]) => unknown
>;

/**
 * No header, for a tab root's iPad, empty or loading-on-iPad branch. The search tabs set a
 * search field in their layout (SearchTabStack), so a branch without one removes it here.
 */
export const NO_HEADER: ScreenOptions = { headerShown: false, headerSearchBarOptions: undefined };

/**
 * The blur under the bar when content scrolls beneath it (iOS 26). Left on automatic, iOS picks
 * the hard style on some screens: a frosted panel with a line, where the rows stop. Soft fades
 * the rows out under the bar on every screen.
 */
export const SOFT_TOP_EDGE: ScreenOptions = { scrollEdgeEffects: { top: 'soft' } };

/**
 * Header options for a tab's root screen: the iOS large title, which collapses into the bar
 * as the list scrolls (Settings, Mail). The bar is transparent, so iOS 26 draws its glass edge.
 * The screen's list needs contentInsetAdjustmentBehavior="automatic" to start below the title
 * and to tell the header how far it scrolled. Android gets a plain, solid bar (see below).
 */
export function useLargeTitleOptions(title: string): ScreenOptions {
  const colors = useChronicleColors();
  // Android has no large title, and contentInsetAdjustmentBehavior is iOS only: a transparent
  // bar there sat on top of the content. So Android gets a plain bar in the screen's color.
  if (Platform.OS !== 'ios') {
    return {
      headerShown: true,
      title,
      headerShadowVisible: false,
      headerStyle: { backgroundColor: colors.background },
      headerTitleStyle: { fontFamily: Type.headline.fontFamily, color: colors.textPrimary },
    };
  }
  return {
    headerShown: true,
    title,
    headerLargeTitleEnabled: true,
    headerTransparent: true,
    headerShadowVisible: false,
    headerLargeTitleShadowVisible: false,
    headerLargeStyle: { backgroundColor: 'transparent' },
    headerLargeTitleStyle: { fontFamily: Type.largeTitle.fontFamily, color: colors.textPrimary },
    headerTitleStyle: { fontFamily: Type.headline.fontFamily, color: colors.textPrimary },
    ...SOFT_TOP_EDGE,
  };
}

/**
 * Header options for a map, as in Apple Maps: a transparent bar with a small title and the
 * glass back button, and the map running under them to the top edge. A large title would never
 * collapse there (a map doesn't scroll). Android gets the plain, solid bar of a list.
 */
export function useMapBarOptions(title: string): ScreenOptions {
  const colors = useChronicleColors();
  const solid: ScreenOptions = {
    headerShown: true,
    title,
    headerShadowVisible: false,
    headerTintColor: colors.accent,
    headerStyle: { backgroundColor: colors.background },
    headerTitleStyle: { fontFamily: Type.headline.fontFamily, color: colors.textPrimary },
  };
  if (Platform.OS !== 'ios') return solid;
  return {
    ...solid,
    headerLargeTitleEnabled: false,
    headerTransparent: true,
    headerStyle: { backgroundColor: 'transparent' },
  };
}
