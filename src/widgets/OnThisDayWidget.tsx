import { HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  lineLimit,
  padding,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import { PlatformColor } from 'react-native';

/** The colors the widget uses, from the Chronicle palette (see onThisDayTimeline.ts). */
export type WidgetPalette = {
  background: string;
  accent: string;
  text: string;
  muted: string;
};

/**
 * One day of the home screen widget. The app builds these (strings already translated, colors
 * from the palette): the widget runs in its own runtime and can't read the database or i18n.
 * Only strings: a null can't cross into the native side, so "none" is an empty string.
 */
export type OnThisDayWidgetProps = {
  /** "ON THIS DAY · 3 YEARS AGO", or "ON THIS DAY" on a day without a concert. */
  heading: string;
  /** "ON THIS DAY", for the small widget, which says how long ago under the artist. */
  headingShort: string;
  /** "3 years ago"; empty on a day without a concert. */
  yearsAgo: string;
  /** The concert's artist; empty on a day without one. */
  artistName: string;
  /** "Columbiahalle · Mar 15, 2023". */
  detail: string;
  /** "No concert on this day", for a day without one. */
  emptyTitle: string;
  /** "Next: Dec 14 · Radiohead", the next day in the timeline that has a concert. */
  nextLine: string;
  /** Opens the concert in the app (or the app on a day without one). */
  url: string;
  light: WidgetPalette;
  dark: WidgetPalette;
};

// The concert you saw around this day in an earlier year, as on the Dashboard card: the heading
// at the top, the artist at the bottom. Small: how long ago under the artist. Medium: the venue
// and date.
const OnThisDayWidget = (props: OnThisDayWidgetProps, environment: WidgetEnvironment) => {
  'widget';
  // Before the app has given it any days (just added, or in the widget gallery), the widget has
  // no props: it asks to open the app, in system colors. It can't import the app's strings.
  /* eslint-disable i18next/no-literal-string -- the widget runtime has no i18n; once the app
     has run, its translated strings arrive as props. */
  if (!props?.light) {
    return (
      <HStack
        modifiers={[
          containerBackground(PlatformColor('systemBackground'), 'widget'),
          widgetURL('chronicles:///'),
        ]}
      >
        <VStack alignment="leading" spacing={4}>
          <Text
            modifiers={[
              font({ size: 11, weight: 'semibold' }),
              foregroundStyle(PlatformColor('systemBlue')),
            ]}
          >
            ON THIS DAY
          </Text>
          <Text
            modifiers={[
              font({ size: 15, weight: 'semibold' }),
              foregroundStyle(PlatformColor('label')),
              padding({ top: 4 }),
            ]}
          >
            Open Chronicles to see today&apos;s concert
          </Text>
          <Spacer />
        </VStack>
        <Spacer />
      </HStack>
    );
  }
  /* eslint-enable i18next/no-literal-string */
  const palette = environment.colorScheme === 'dark' ? props.dark : props.light;
  const small = environment.widgetFamily === 'systemSmall';
  return (
    <HStack modifiers={[containerBackground(palette.background, 'widget'), widgetURL(props.url)]}>
      <VStack alignment="leading" spacing={4}>
        <Text
          modifiers={[
            font({ size: 11, weight: 'semibold' }),
            foregroundStyle(palette.accent),
            lineLimit(1),
          ]}
        >
          {small ? props.headingShort : props.heading}
        </Text>
        <Spacer />
        {props.artistName ? (
          <VStack alignment="leading" spacing={2}>
            <Text
              modifiers={[
                font({ size: small ? 20 : 24, weight: 'bold' }),
                foregroundStyle(palette.text),
                lineLimit(2),
              ]}
            >
              {props.artistName}
            </Text>
            <Text modifiers={[font({ size: 13 }), foregroundStyle(palette.muted), lineLimit(2)]}>
              {small ? props.yearsAgo : props.detail}
            </Text>
          </VStack>
        ) : (
          <VStack alignment="leading" spacing={2}>
            <Text
              modifiers={[
                font({ size: 15, weight: 'semibold' }),
                foregroundStyle(palette.text),
                lineLimit(2),
              ]}
            >
              {props.emptyTitle}
            </Text>
            {props.nextLine ? (
              <Text modifiers={[font({ size: 12 }), foregroundStyle(palette.muted), lineLimit(2)]}>
                {props.nextLine}
              </Text>
            ) : null}
          </VStack>
        )}
      </VStack>
      <Spacer />
    </HStack>
  );
};

export default createWidget('OnThisDay', OnThisDayWidget);
