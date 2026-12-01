import { HStack, Image, Rectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  aspectRatio,
  background,
  clipShape,
  clipped,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  padding,
  resizable,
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
  /** "Columbiahalle". */
  venue: string;
  /** "Berlin · Mar 15, 2023". */
  cityDate: string;
  /** The tour's name, or empty. */
  tour: string;
  /** The artist's photo in the shared widgets folder (a file URI), or empty. */
  photo: string;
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
  const palette = environment.colorScheme === 'dark' ? props.dark : props.light;
  const small = environment.widgetFamily === 'systemSmall';
  // The widget has no content margins (see app.config.js), so the photo reaches its edges.
  const inset = 16;
  // As large as the widget lets it be (SwiftUI's .infinity can't cross from JS).
  const fill = frame({ maxWidth: 1000, maxHeight: 1000 });
  const photo = (
    <Image uiImage={props.photo} modifiers={[resizable(), aspectRatio({ contentMode: 'fill' })]} />
  );
  const heading = (
    <Text
      modifiers={[
        font({ size: 11, weight: 'bold' }),
        foregroundStyle(palette.accent),
        lineLimit(1),
      ]}
    >
      {small ? props.headingShort : props.heading}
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
      {props.artistName}
    </Text>
  );
  const line = (text: string, color: string, strong = false) => (
    <Text
      modifiers={[
        font({ size: 13, weight: strong ? 'semibold' : 'regular' }),
        foregroundStyle(color),
        lineLimit(1),
      ]}
    >
      {text}
    </Text>
  );

  // Small, with a photo: the photo fills it and fades into the background at the bottom,
  // under the artist and how long ago. The heading sits on a chip at the top.
  if (small && props.artistName && props.photo) {
    return (
      <ZStack
        alignment="topLeading"
        modifiers={[containerBackground(palette.background, 'widget'), widgetURL(props.url)]}
      >
        <ZStack modifiers={[fill, clipped()]}>{photo}</ZStack>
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
        <VStack alignment="leading" spacing={2} modifiers={[padding({ all: inset - 2 }), fill]}>
          <Text
            modifiers={[
              font({ size: 10, weight: 'bold' }),
              foregroundStyle(palette.accent),
              lineLimit(1),
              padding({ horizontal: 7, vertical: 3 }),
              background(palette.background),
              clipShape('capsule'),
            ]}
          >
            {props.headingShort}
          </Text>
          <Spacer />
          {artist}
          {line(props.yearsAgo, palette.muted, true)}
        </VStack>
      </ZStack>
    );
  }

  // Medium, with a photo: the photo on the left, fading into the details on the right.
  if (!small && props.artistName && props.photo) {
    return (
      <HStack
        spacing={0}
        modifiers={[containerBackground(palette.background, 'widget'), widgetURL(props.url)]}
      >
        <ZStack modifiers={[frame({ minWidth: 140, maxWidth: 140, maxHeight: 1000 }), clipped()]}>
          {photo}
          <Rectangle
            modifiers={[
              foregroundStyle({
                type: 'linearGradient',
                // Full background before the edge, so no line shows where the text starts.
                colors: [palette.backgroundClear, palette.background, palette.background],
                startPoint: { x: 0.3, y: 0.5 },
                endPoint: { x: 1, y: 0.5 },
              }),
            ]}
          />
        </ZStack>
        <VStack
          alignment="leading"
          spacing={2}
          modifiers={[padding({ vertical: inset, trailing: inset, leading: 4 }), fill]}
        >
          {heading}
          <Spacer />
          {artist}
          {props.venue ? line(props.venue, palette.text, true) : null}
          {props.cityDate ? line(props.cityDate, palette.muted) : null}
          {props.tour ? line(props.tour, palette.accent) : null}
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
        widgetURL(props.url),
        padding({ all: inset }),
        fill,
      ]}
    >
      {heading}
      <Spacer />
      {props.artistName ? (
        <VStack alignment="leading" spacing={2}>
          {artist}
          {small ? line(props.yearsAgo, palette.muted, true) : null}
          {!small && props.venue ? line(props.venue, palette.text, true) : null}
          {!small && props.cityDate ? line(props.cityDate, palette.muted) : null}
          {!small && props.tour ? line(props.tour, palette.accent) : null}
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
