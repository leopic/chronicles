import { cloneElement, useState, type ReactElement } from 'react';
import { Platform, StyleSheet, type PressableProps } from 'react-native';
import { Link, useRouter, type Href } from 'expo-router';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useChronicleColors } from '@/utils/colors';

/** A long-press menu action: a label, an SF Symbol, and the screen it opens. */
export type RowMenuAction = { label: string; icon: SFSymbol; href: Href };

type Props = {
  /** Where the row goes. Without one (the iPad, which opens a side pane) the row renders as is. */
  href?: Href;
  /** The row: a Pressable that does not navigate itself. */
  children: ReactElement<PressableProps>;
  /** Actions under the long-press preview, e.g. "Open artist". */
  menu?: RowMenuAction[];
};

/**
 * Opens a row's screen through a Link, so a long press on iOS peeks at that screen first.
 * The Link answers the tap: the row inside must not navigate in its own onPress as well,
 * or the screen opens twice (Link's Slot calls both handlers).
 */
export default function RowLink({ href, children, menu }: Props) {
  const [pressed, setPressed] = useState(false);
  const router = useRouter();
  const colors = useChronicleColors();
  if (!href) return children;
  // Android answers a tap with the Material ripple, not the row's own pressed look.
  const android = Platform.OS === 'android';

  // Link's Slot merges styles as `{ ...linkStyle, ...rowStyle }`: a Pressable's style function
  // spreads to nothing and the row loses its whole style. So resolve it here, flat (Slot also
  // throws on a style array), with the pressed state the Pressable would have passed.
  const { style, onPressIn, onPressOut, accessibilityRole } = children.props;
  const row = cloneElement(children, {
    style: StyleSheet.flatten(
      typeof style === 'function' ? style({ pressed: pressed && !android }) : style,
    ),
    android_ripple: android ? { color: colors.accentSoft } : undefined,
    onPressIn: (event) => {
      setPressed(true);
      onPressIn?.(event);
    },
    onPressOut: (event) => {
      setPressed(false);
      onPressOut?.(event);
    },
    // Link sets role="link", which wins over accessibilityRole. Rows that open a screen are
    // buttons everywhere else in the app, so keep the row's own role.
    role: accessibilityRole as PressableProps['role'],
  });
  return (
    <Link href={href} asChild>
      <Link.Trigger>{row}</Link.Trigger>
      <Link.Preview />
      {menu && menu.length > 0 && (
        <Link.Menu>
          {menu.map((action) => (
            <Link.MenuAction
              key={action.label}
              icon={action.icon}
              onPress={() => router.push(action.href)}
            >
              {action.label}
            </Link.MenuAction>
          ))}
        </Link.Menu>
      )}
    </Link>
  );
}
