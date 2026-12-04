import { PlatformColor } from 'react-native';
import type { WidgetEnvironment } from 'expo-widgets';
import * as SwiftUI from '@expo/ui/swift-ui';
import * as modifiers from '@expo/ui/swift-ui/modifiers';

/** An element of a widget layout's tree. */
export type WidgetNode = { type?: unknown; key?: unknown; props?: Record<string, unknown> };

// A JSX factory that builds plain elements (expo-widgets' bundle/index.ts does the same).
const element = (type: unknown, { key, ...props }: Record<string, unknown>) => ({
  type,
  key,
  props,
});
const scope = Object.fromEntries(
  Object.entries({
    ...SwiftUI,
    ...modifiers,
    PlatformColor,
    _jsx: element,
    _jsxs: element,
  }).filter(([name]) => /^[A-Za-z_$][\w$]*$/.test(name)),
);

/**
 * The layout as the widget runtime runs it: the source the 'widget' directive made of it (the
 * expo-widgets mock keeps it), with @expo/ui in scope.
 */
export function widgetLayout<Props>(widget: unknown) {
  const source = (widget as { layout: string }).layout;
  return new Function(...Object.keys(scope), `return (${source});`)(...Object.values(scope)) as (
    props: Props,
    environment: WidgetEnvironment,
  ) => unknown;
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
