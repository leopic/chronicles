import { Button, HStack, Image, Rectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  aspectRatio,
  background,
  buttonStyle,
  clipShape,
  clipped,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  opacity,
  padding,
  resizable,
  widgetAccentedRenderingMode,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import { PlatformColor } from 'react-native';

/** The colors the widget uses, from the Chronicle palette (see onThisDayTimeline.ts). */
export type WidgetPalette = {
  background: string;
  /** The background, see-through: where the photo's fade starts. */
  backgroundClear: string;
  /** The artist's photo color when known, else the theme accent. */
  accent: string;
  text: string;
  muted: string;
};

/** One concert the widget can show; a day can have several (see `more`). */
export type WidgetMatch = {
  /**
   * "ON THIS DAY · 3 YEARS AGO" for a concert on the date, "AROUND THIS DATE · 3 YEARS AGO" for
   * one a few days off, "AROUND THIS DATE" on a day without a concert.
   */
  heading: string;
  /** "ON THIS DAY" or "AROUND THIS DATE", for the small widget, which says how long ago under
   * the artist. */
  headingShort: string;
  /** "3 years ago"; empty on a day without a concert. */
  yearsAgo: string;
  /** The concert's artist; empty on a day without one. */
  artistName: string;
  /** "Columbiahalle". */
  venue: string;
  /** "Berlin · Mar 15, 2023". */
  cityDate: string;
  /** The tour's name, or empty. */
  tour: string;
  /** The artist's photo in the shared widgets folder (a file URI), or empty. */
  photo: string;
  /** "2 of 3" when the day has several concerts, else empty. */
  position: string;
  /** Opens the concert in the app (or the app on a day without one). */
  url: string;
  light: WidgetPalette;
  dark: WidgetPalette;
};

/**
 * One day of the home screen widget: its best concert, flat, and the others in `more`. The app
 * builds these (strings already translated, colors from the palette): the widget runs in its
 * own runtime and can't read the database or i18n.
 * Only strings, numbers and lists of them: a null can't cross into the native side, so "none"
 * is an empty string.
 */
export type OnThisDayWidgetProps = WidgetMatch & {
  /** "No concert around this date", for a day without one. */
  emptyTitle: string;
  /** "Next: Dec 14 · Radiohead", the next day in the timeline that has a concert. */
  nextLine: string;
  /** The day's other concerts, in the Dashboard's order. */
  more: WidgetMatch[];
  /** Which concert shows: 0 is the flat one, n is `more[n - 1]`. The button moves it on. */
  page: number;
  /** VoiceOver's name for the button. */
  nextLabel: string;
};

// The concert you saw around this day in an earlier year, as on the Dashboard card: the heading
// at the top, the artist at the bottom, over the artist's photo when there is one. Small: how
// long ago under the artist. Medium: the venue, city, date and tour.
// react-doctor-disable-next-line react-doctor/no-high-complexity-react-function -- the 'widget' directive turns only this function into source for the widget runtime (babel-preset-expo widgets-plugin), so its layouts can't move to helpers outside it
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
          padding({ all: 16 }),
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
  // The concert on show: the most recent one, or the one the button stepped to. A day saved before
  // the button existed has no `more`.
  const more = props.more ?? [];
  const total = 1 + more.length;
  const page = Math.min(props.page ?? 0, total - 1);
  const shown: WidgetMatch = page > 0 ? more[page - 1] : props;
  const palette = environment.colorScheme === 'dark' ? shown.dark : shown.light;
  // Days saved before each concert had its own short heading keep it once, flat.
  const headingShort = shown.headingShort || props.headingShort;
  const small = environment.widgetFamily === 'systemSmall';
  // The tinted and clear home screens (iOS 18+): iOS drops the background and draws every shape
  // in one color, so a photo or a filled shape turns into a white block. There the photo stays a
  // dimmed grey picture, and the fade and the chips' backgrounds go.
  const accented = environment.widgetRenderingMode === 'accented';
  // A chip's background: on the tinted screens it would cover its own text.
  const chip = accented ? [] : [background(palette.background)];
  // The widget has no content margins (see app.config.js), so the photo reaches its edges.
  const inset = 16;
  // As large as the widget lets it be (SwiftUI's .infinity can't cross from JS).
  const fill = frame({ maxWidth: 1000, maxHeight: 1000 });
  const photo = (
    <Image
      uiImage={shown.photo}
      modifiers={[
        resizable(),
        aspectRatio({ contentMode: 'fill' }),
        widgetAccentedRenderingMode('desaturated'),
        // Dimmed, so the text over it still reads.
        ...(accented ? [opacity(0.5)] : []),
      ]}
    />
  );
  // "2 of 3 ›": shows the day's next concert, in the widget (iOS 17 runs the press here and
  // keeps the returned props). After the last, the first again. A tap anywhere else opens the
  // concert on show.
  const nextButton =
    total > 1 ? (
      <Button
        target="next-match"
        onPress={() => ({ page: (page + 1) % total })}
        modifiers={[
          buttonStyle('plain'),
          // The label replaces the visible text, so it says the position too.
          accessibilityLabel(`${props.nextLabel}, ${shown.position}`),
        ]}
      >
        <HStack
          spacing={3}
          modifiers={[padding({ horizontal: 7, vertical: 3 }), ...chip, clipShape('capsule')]}
        >
          <Text
            modifiers={[
              font({ size: 10, weight: 'bold' }),
              foregroundStyle(palette.text),
              monospacedDigit(),
            ]}
          >
            {shown.position}
          </Text>
          {/* Sized like its text: the widget runtime can't import IconSize. */}
          <Image
            systemName="chevron.right"
            color={palette.accent}
            modifiers={[font({ size: 9, weight: 'bold' })]}
          />
        </HStack>
      </Button>
    ) : null;
  const heading = (
    <Text
      modifiers={[
        font({ size: 11, weight: 'bold' }),
        foregroundStyle(palette.accent),
        // The medium widget's text has half the width next to the photo: shrink a little first,
        // then wrap ("AROUND THIS DATE · 5 YEARS AGO" doesn't fit one line there).
        lineLimit(small ? 1 : 2),
        minimumScaleFactor(0.8),
      ]}
    >
      {small ? headingShort : shown.heading}
    </Text>
  );
  const artist = (
    <Text
      modifiers={[
        font({ size: small ? 19 : 22, weight: 'bold' }),
        foregroundStyle(palette.text),
        lineLimit(2),
      ]}
    >
      {shown.artistName}
    </Text>
  );
  const line = (text: string, color: string, strong = false, lines = 1) => (
    <Text
      modifiers={[
        font({ size: 13, weight: strong ? 'semibold' : 'regular' }),
        foregroundStyle(color),
        lineLimit(lines),
        minimumScaleFactor(0.8),
      ]}
    >
      {text}
    </Text>
  );

  // Small: the top has no room next to the heading, so the button sits next to how long ago.
  const yearsAgoRow = (
    <HStack spacing={4}>
      {line(shown.yearsAgo, palette.muted, true)}
      <Spacer />
      {nextButton}
    </HStack>
  );

  // Small, with a photo: the photo fills it and fades into the background at the bottom,
  // under the artist and how long ago. The heading sits on a chip at the top.
  if (small && shown.artistName && shown.photo) {
    return (
      <ZStack
        alignment="topLeading"
        modifiers={[containerBackground(palette.background, 'widget'), widgetURL(shown.url)]}
      >
        <ZStack modifiers={[fill, clipped()]}>{photo}</ZStack>
        {accented ? null : (
          <Rectangle
            modifiers={[
              foregroundStyle({
                type: 'linearGradient',
                colors: [palette.backgroundClear, palette.backgroundClear, palette.background],
                startPoint: { x: 0.5, y: 0 },
                endPoint: { x: 0.5, y: 0.85 },
              }),
            ]}
          />
        )}
        <VStack alignment="leading" spacing={2} modifiers={[padding({ all: inset - 2 }), fill]}>
          <Text
            modifiers={[
              font({ size: 10, weight: 'bold' }),
              foregroundStyle(palette.accent),
              lineLimit(1),
              padding({ horizontal: 7, vertical: 3 }),
              ...chip,
              clipShape('capsule'),
            ]}
          >
            {headingShort}
          </Text>
          <Spacer />
          {artist}
          {yearsAgoRow}
        </VStack>
      </ZStack>
    );
  }

  // Medium, with a photo: the photo fills the left half with a hard edge, the details the right.
  // A fade hid part of the photo; at half the width the (square) photo shows almost whole.
  // Both halves ask for all the room, so SwiftUI splits the width evenly. A tour name rarely
  // fits that half on one line, so it gets two.
  // The button sits on the photo's corner: the details' half has no room left for it.
  if (!small && shown.artistName && shown.photo) {
    return (
      <HStack
        spacing={0}
        modifiers={[containerBackground(palette.background, 'widget'), widgetURL(shown.url)]}
      >
        <ZStack alignment="topLeading" modifiers={[fill, clipped()]}>
          {photo}
          {nextButton ? (
            <HStack modifiers={[padding({ all: inset - 2 })]}>{nextButton}</HStack>
          ) : null}
        </ZStack>
        <VStack alignment="leading" spacing={2} modifiers={[padding({ all: inset }), fill]}>
          {heading}
          <Spacer />
          {artist}
          {shown.venue ? line(shown.venue, palette.text, true) : null}
          {shown.cityDate ? line(shown.cityDate, palette.muted) : null}
          {shown.tour ? line(shown.tour, palette.accent, false, 2) : null}
        </VStack>
      </HStack>
    );
  }

  // No photo (or no concert): the text on the background.
  return (
    <VStack
      alignment="leading"
      spacing={2}
      modifiers={[
        containerBackground(palette.background, 'widget'),
        widgetURL(shown.url),
        padding({ all: inset }),
        fill,
      ]}
    >
      <HStack spacing={4}>
        {heading}
        <Spacer />
        {small ? null : nextButton}
      </HStack>
      <Spacer />
      {shown.artistName ? (
        <VStack alignment="leading" spacing={2}>
          {artist}
          {small ? yearsAgoRow : null}
          {!small && shown.venue ? line(shown.venue, palette.text, true) : null}
          {!small && shown.cityDate ? line(shown.cityDate, palette.muted) : null}
          {!small && shown.tour ? line(shown.tour, palette.accent) : null}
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
  );
};

export default createWidget('OnThisDay', OnThisDayWidget);
