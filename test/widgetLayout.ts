import { PlatformColor } from 'react-native';
import type { WidgetEnvironment } from 'expo-widgets';
import * as SwiftUI from '@expo/ui/swift-ui';
import * as modifiers from '@expo/ui/swift-ui/modifiers';
import * as Compose from '@expo/ui/jetpack-compose';
import * as composeModifiers from '@expo/ui/jetpack-compose/modifiers';

/** An element of a widget layout's tree. */
export type WidgetNode = { type?: unknown; key?: unknown; props?: Record<string, unknown> };

// A JSX factory that builds plain elements (expo-widgets' bundle/index.ts does the same).
const element = (type: unknown, { key, ...props }: Record<string, unknown>) => ({
  type,
  key,
  props,
});
// What the widget runtime puts in scope: SwiftUI on iOS, Jetpack Compose on Android
// (expo-widgets' bundle/ui-globals.ts and ui-globals.android.ts).
const runtimeScope = (ui: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries({
      ...ui,
      PlatformColor,
      _jsx: element,
      _jsxs: element,
    }).filter(([name]) => /^[A-Za-z_$][\w$]*$/.test(name)),
  );
const scope = runtimeScope({ ...SwiftUI, ...modifiers });
const androidScope = runtimeScope({ ...Compose, ...composeModifiers });

const run = <Props>(widget: unknown, names: Record<string, unknown>) => {
  const source = (widget as { layout: string }).layout;
  return new Function(...Object.keys(names), `return (${source});`)(...Object.values(names)) as (
    props: Props,
    environment: WidgetEnvironment,
  ) => unknown;
};

/**
 * The layout as the widget runtime runs it: the source the 'widget' directive made of it (the
 * expo-widgets mock keeps it), with @expo/ui in scope.
 */
export function widgetLayout<Props>(widget: unknown) {
  return run<Props>(widget, scope);
}

/** An Android widget's layout (a *.android.tsx file), with Jetpack Compose in scope. */
export function androidWidgetLayout<Props>(widget: unknown) {
  return run<Props>(widget, androidScope);
}

/** Every element in the layout's tree, without rendering it (as the widget runtime walks it). */
export const widgetElements = (node: unknown): WidgetNode[] => {
  if (Array.isArray(node)) return node.flatMap(widgetElements);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const found = node as WidgetNode;
  return [found, ...widgetElements(found.props?.children)];
};

/** The text of every Text in the tree, in order. */
export const widgetTexts = (tree: unknown) =>
  widgetElements(tree)
    .map((e) => e.props?.children)
    .filter((c): c is string => typeof c === 'string');

export const widgetEnvironment = (widgetFamily: string, colorScheme = 'light') =>
  ({ widgetFamily, colorScheme }) as unknown as WidgetEnvironment;
