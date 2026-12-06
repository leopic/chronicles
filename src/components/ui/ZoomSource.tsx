import { cloneElement, createContext, use, type ReactElement } from 'react';
import { Platform, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Link } from 'expo-router';

/** True inside a RowLink that opens a screen: only there can a photo zoom into it. */
export const ZoomLinkContext = createContext(false);

// Link.AppleZoom renders nothing where its native view is missing (Jest, the old architecture),
// so the photo would vanish: keep the plain photo there. Same check as expo-router's.
const zoomViewsAvailable =
  Platform.OS === 'ios' && (globalThis as { RN$Bridgeless?: boolean }).RN$Bridgeless === true;

type Child = ReactElement<{ style?: StyleProp<ViewStyle> }>;

/**
 * The photo in a row that grows into the next screen's hero (iOS zoom transition). Outside a
 * RowLink with a screen (the iPad's side pane) it is just the photo. One per row: expo-router
 * throws on a second zoom source under the same Link.
 */
export default function ZoomSource({ children }: { children: Child }) {
  const inLink = use(ZoomLinkContext);
  if (!inLink || !zoomViewsAvailable) return children;
  // Link.AppleZoom passes its child through a Slot, which throws on a style array: flatten it.
  const child = cloneElement(children, { style: StyleSheet.flatten(children.props.style) });
  return <Link.AppleZoom>{child}</Link.AppleZoom>;
}
