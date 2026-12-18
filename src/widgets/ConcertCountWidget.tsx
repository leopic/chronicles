import { HStack, Rectangle, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityElement,
  accessibilityLabel,
  clipShape,
  containerBackground,
  fixedSize,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import { PlatformColor } from 'react-native';

/** The colors the count widget uses, from the Chronicle palette (see concertCountTimeline.ts). */
export type CountWidgetPalette = {
  background: string;
  accent: string;
  text: string;
  muted: string;
  /** The bars before this year. */
  bar: string;
};

/** One bar: a year and its concerts. */
export type CountWidgetYear = {
  /** "’23". */
  label: string;
  count: number;
};

/**
 * What the concert count widget shows. The app builds it (strings already translated): the widget
 * runs in its own runtime and can't read the database or i18n. Only strings, numbers and lists
 * of them: a null can't cross into the native side, so "none" is an empty string.
 */
export type ConcertCountWidgetProps = {
  /** "CONCERTS". */
  heading: string;
  /** "214", every concert. */
  total: string;
  /** "all time". */
  totalLabel: string;
  /** "18", this year's concerts so far. */
  thisYear: string;
  /** "in 2026". */
  thisYearLabel: string;
  /** One per year, oldest first, years without a concert too; the last is this year. */
  years: CountWidgetYear[];
  /** "2012", the first bar's year. */
  firstYear: string;
  /** "2026", this year. */
  lastYear: string;
  /** VoiceOver's reading of the bars: "Concerts per year from 2012 to 2026. Most in 2023: 31." */
  chartLabel: string;
  /** "2023", the year with the most concerts; empty without concerts. */
  busiestYear: string;
  /** "busiest year, 31 shows". */
  busiestLine: string;
  /** The artist seen most often; empty without one. */
  topArtist: string;
  /** "seen most, 9 times". */
  topArtistLine: string;
  /** This year's concerts and the busiest year's, as numbers: Android's bar compares them. */
  thisYearCount: number;
  busiestCount: number;
  /** Opens the app. */
  url: string;
  light: CountWidgetPalette;
  dark: CountWidgetPalette;
};

// How many concerts you've seen, and when. Small: all time and this year. Medium: the same and a
// bar per year, with the numbers of the busiest year and this year. Large: both numbers side by
// side, a number on each bar, and the busiest year and the artist seen most.
// react-doctor-disable-next-line react-doctor/no-high-complexity-react-function -- the 'widget' directive turns only this function into source for the widget runtime (babel-preset-expo widgets-plugin), so its layouts can't move to helpers outside it
const ConcertCountWidget = (props: ConcertCountWidgetProps, environment: WidgetEnvironment) => {
  'widget';
  // Before the app has given it any numbers (just added, or in the widget gallery), the widget
  // has no props: it asks to open the app, in system colors. It can't import the app's strings.
  /* eslint-disable i18next/no-literal-string -- the widget runtime has no i18n; once the app
     has run, its translated strings arrive as props. */
  if (!props?.light) {
    return (
      <VStack
        alignment="leading"
        spacing={4}
        modifiers={[
          containerBackground(PlatformColor('systemBackground'), 'widget'),
          widgetURL('chronicles:///'),
          frame({ maxWidth: 1000, maxHeight: 1000, alignment: 'topLeading' }),
        ]}
      >
        <Text
          modifiers={[
            font({ size: 11, weight: 'semibold' }),
            foregroundStyle(PlatformColor('systemBlue')),
          ]}
        >
          CONCERTS
        </Text>
        <Text
          modifiers={[
            font({ size: 15, weight: 'semibold' }),
            foregroundStyle(PlatformColor('label')),
          ]}
        >
          Open Chronicles to count your concerts
        </Text>
      </VStack>
    );
  }
  /* eslint-enable i18next/no-literal-string */
  const palette = environment.colorScheme === 'dark' ? props.dark : props.light;
  const family = environment.widgetFamily;
  const years = props.years ?? [];
  const last = years.length - 1;
  const max = Math.max(1, ...years.map((year) => year.count));
  // The first of the busiest years: the bar the medium widget numbers besides this year's.
  const peak = years.findIndex((year) => year.count === max);
  const fill = frame({ maxWidth: 1000, maxHeight: 1000, alignment: 'topLeading' });
  // The tallest bar's height. Inside the function: the widget runtime sees nothing outside it.
  const mediumBars = 84;
  const largeBars = 116;

  const heading = (
    <Text
      modifiers={[
        font({ size: 11, weight: 'bold' }),
        foregroundStyle(palette.accent),
        lineLimit(1),
      ]}
    >
      {props.heading}
    </Text>
  );
  // A count and what it counts, "214" over "all time". Four digits still fit the small widget.
  // The sizes keep each layout within the widget's height on the smallest iPhone (SE: about 123
  // points inside the margins when medium, 313 when large): taller, and iOS shrinks every text
  // (minimumScaleFactor) to make it fit.
  const count = (value: string, label: string, size: number, color: string) => (
    <VStack alignment="leading" spacing={0}>
      <Text
        modifiers={[
          font({ size, weight: 'bold' }),
          foregroundStyle(color),
          monospacedDigit(),
          lineLimit(1),
          minimumScaleFactor(0.5),
        ]}
      >
        {value}
      </Text>
      <Text
        modifiers={[
          font({ size: 12, weight: 'medium' }),
          foregroundStyle(palette.muted),
          lineLimit(1),
          minimumScaleFactor(0.8),
        ]}
      >
        {label}
      </Text>
    </VStack>
  );
  // A bar per year, this year's in the accent color. `height` is the tallest bar's. The medium
  // widget numbers only the busiest year and this year (more would crowd it); the large one
  // numbers every bar and names every year.
  const label = (text: string, color: string, size: number, bold = false) => (
    <Text
      modifiers={[
        font({ size, weight: bold ? 'bold' : 'semibold' }),
        foregroundStyle(color),
        monospacedDigit(),
        lineLimit(1),
        minimumScaleFactor(0.6),
      ]}
    >
      {text}
    </Text>
  );
  const bars = (height: number, everyBar: boolean) => (
    <HStack
      alignment="bottom"
      spacing={everyBar ? 4 : 3}
      modifiers={[
        // Its full height: squeezed, the tallest columns shrank their numbers and sank.
        fixedSize({ vertical: true }),
        // One element for VoiceOver: the label, not each bar's number.
        accessibilityElement('ignore'),
        accessibilityLabel(props.chartLabel),
      ]}
    >
      {years.map((year, i) => {
        const now = i === last;
        const numbered = everyBar || now || i === peak;
        return (
          <VStack key={year.label} spacing={2} modifiers={[frame({ maxWidth: 1000 })]}>
            {numbered
              ? label(String(year.count), now ? palette.accent : palette.muted, 9, now)
              : null}
            {/* A year without a concert keeps a sliver, so the gap reads as a year. */}
            <Rectangle
              modifiers={[
                foregroundStyle(now ? palette.accent : palette.bar),
                frame({ height: Math.max(2, Math.round((year.count / max) * height)) }),
                frame({ maxWidth: 1000 }),
                clipShape('roundedRectangle', 2),
              ]}
            />
            {everyBar ? label(year.label, now ? palette.accent : palette.muted, 9, now) : null}
          </VStack>
        );
      })}
    </HStack>
  );
  // "2012 … 2026" under the medium widget's bars: no room for every year.
  const ends = (
    <HStack>
      {label(props.firstYear, palette.muted, 10)}
      <Spacer />
      {label(props.lastYear, palette.accent, 10, true)}
    </HStack>
  );

  if (family === 'systemSmall' || years.length === 0) {
    return (
      <VStack
        alignment="leading"
        spacing={2}
        modifiers={[containerBackground(palette.background, 'widget'), widgetURL(props.url), fill]}
      >
        {heading}
        <Spacer />
        {count(props.total, props.totalLabel, 34, palette.text)}
        <Rectangle modifiers={[foregroundStyle(palette.bar), frame({ height: 1 })]} />
        {count(props.thisYear, props.thisYearLabel, 24, palette.accent)}
      </VStack>
    );
  }

  if (family === 'systemLarge') {
    // Every year has a label only while they fit under their bars.
    const everyBar = years.length <= 15;
    return (
      <VStack
        alignment="leading"
        spacing={8}
        modifiers={[containerBackground(palette.background, 'widget'), widgetURL(props.url), fill]}
      >
        {heading}
        <HStack alignment="top" spacing={28}>
          {count(props.total, props.totalLabel, 40, palette.text)}
          {count(props.thisYear, props.thisYearLabel, 40, palette.accent)}
          <Spacer />
        </HStack>
        <Spacer />
        {bars(largeBars, everyBar)}
        {everyBar ? null : ends}
        <Rectangle modifiers={[foregroundStyle(palette.bar), frame({ height: 1 })]} />
        <VStack alignment="leading" spacing={6}>
          {props.busiestYear ? (
            <HStack spacing={5}>
              {label(props.busiestYear, palette.text, 13, true)}
              {label(props.busiestLine, palette.muted, 13)}
            </HStack>
          ) : null}
          {props.topArtist ? (
            <HStack spacing={5}>
              {label(props.topArtist, palette.text, 13, true)}
              {label(props.topArtistLine, palette.muted, 13)}
            </HStack>
          ) : null}
        </VStack>
      </VStack>
    );
  }

  // Medium: the two counts on the left, the bars on the right.
  return (
    <HStack
      spacing={16}
      modifiers={[containerBackground(palette.background, 'widget'), widgetURL(props.url), fill]}
    >
      <VStack
        alignment="leading"
        spacing={3}
        modifiers={[frame({ width: 104, alignment: 'leading' })]}
      >
        {heading}
        <Spacer />
        {count(props.total, props.totalLabel, 34, palette.text)}
        {count(props.thisYear, props.thisYearLabel, 24, palette.accent)}
      </VStack>
      <VStack spacing={5}>
        <Spacer />
        {bars(mediumBars, false)}
        {ends}
      </VStack>
    </HStack>
  );
};

export default createWidget('ConcertCount', ConcertCountWidget);
