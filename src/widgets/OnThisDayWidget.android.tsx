import { Box, Column, Image, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  clickable,
  cornerRadius,
  fillMaxSize,
  fillMaxWidth,
  padding,
  openURL,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { AndroidWidgetSnapshot } from './androidSnapshot';
import type { OnThisDayWidgetProps, WidgetMatch } from './OnThisDayWidget';

// Metro picks this file on Android, so `import OnThisDayWidget from './OnThisDayWidget'` gets the
// Glance layout there and the SwiftUI one on iOS. The props types live in the iOS file; this one
// only re-exports them (type exports leave nothing at runtime).
export type { OnThisDayWidgetProps, WidgetMatch, WidgetPalette } from './OnThisDayWidget';

export type OnThisDayAndroidProps = AndroidWidgetSnapshot<OnThisDayWidgetProps>;

// The concert you saw around this day in an earlier year, as on iOS. Android doesn't tell the
// widget its size, so one layout fits every size from 2×2 up: the artist's photo fills the
// widget, and the heading, the artist and one line of details sit on a band at the bottom, in the
// background color (Glance draws no gradient, so no fade). Lines that don't fit are cut.
// react-doctor-disable-next-line react-doctor/no-high-complexity-react-function -- the 'widget' directive turns only this function into source for the widget runtime (babel-preset-expo widgets-plugin), so its layouts can't move to helpers outside it
const OnThisDayWidget = (props: OnThisDayAndroidProps, environment: WidgetEnvironment) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  // Before the app has given it any days (just added, or in the widget picker), the widget asks
  // to open the app. It can't import the app's strings or colors, so the colors are the Chronicle
  // background, accent and text written out (src/utils/colors.ts).
  /* eslint-disable i18next/no-literal-string -- the widget runtime has no i18n; once the app
     has run, its translated strings arrive as props. */
  // Today: the last entry that has started (the widget has the next days too). Past the last day
  // the app gave (it hasn't run for a month), the widget asks to open it again, as at first.
  const now = Date.now();
  const entries = props?.entries ?? [];
  let day = entries[0];
  for (const entry of entries) if (entry.start <= now) day = entry;
  const stale = !day || now >= entries[entries.length - 1].start + 24 * 60 * 60 * 1000;
  if (stale) {
    return (
      <Column
        modifiers={[
          fillMaxSize(),
          background(dark ? '#08090f' : '#f2f6fc'),
          padding(16, 16, 16, 16),
          openURL('chronicles:///'),
        ]}
      >
        <Text color={dark ? '#00e8ff' : '#0077cc'} style={{ fontSize: 11, fontWeight: 'bold' }}>
          ON THIS DAY
        </Text>
        <Text color={dark ? '#dde4f5' : '#08101e'} style={{ fontSize: 15, fontWeight: 'bold' }}>
          Open Chronicles to see today&apos;s concert
        </Text>
      </Column>
    );
  }
  /* eslint-enable i18next/no-literal-string */
  const today = day.props;
  // A day with several concerts moves on to the next every 2 hours of the clock, as iOS does
  // (ROTATE_HOURS in onThisDayTimeline.ts: the widget runtime can't import it), and on each press
  // of the button. Presses from another day don't count.
  const more = today.more ?? [];
  const total = 1 + more.length;
  const step = Math.floor(new Date(now).getHours() / 2);
  const presses = props.pageStart === day.start ? (props.page ?? 0) : 0;
  const page = (presses + step) % total;
  const shown: WidgetMatch = page > 0 ? more[page - 1] : today;
  const palette = dark ? shown.dark : shown.light;
  // The band: the background, a little see-through, so the photo shows at its edge.
  const band = `${palette.background}E6`;
  const details = shown.artistName
    ? [shown.venue, shown.cityDate].filter(Boolean).join(' · ')
    : today.nextLine;
  return (
    <Box
      contentAlignment="bottomStart"
      modifiers={[fillMaxSize(), background(palette.background), openURL(shown.url)]}
    >
      {shown.artistName && shown.photo ? (
        <Image source={{ uri: shown.photo }} contentScale="crop" modifiers={[fillMaxSize()]} />
      ) : null}
      <Column modifiers={[fillMaxWidth(), background(band), padding(14, 10, 14, 12)]}>
        <Text color={palette.accent} style={{ fontSize: 10, fontWeight: 'bold' }} maxLines={1}>
          {shown.artistName ? shown.heading : today.heading}
        </Text>
        <Text color={palette.text} style={{ fontSize: 18, fontWeight: 'bold' }} maxLines={1}>
          {shown.artistName || today.emptyTitle}
        </Text>
        {details ? (
          <Text color={palette.muted} style={{ fontSize: 12 }} maxLines={1}>
            {details}
          </Text>
        ) : null}
      </Column>
      {/* "2 of 3 ›" in the top corner: shows the day's next concert. A tap anywhere else opens
          the concert on show. */}
      {total > 1 ? (
        <Box contentAlignment="topEnd" modifiers={[fillMaxSize(), padding(10, 10, 10, 10)]}>
          <Box
            modifiers={[
              background(palette.background),
              cornerRadius(12),
              padding(8, 4, 8, 4),
              clickable(() => ({ page: presses + 1, pageStart: day.start })),
            ]}
          >
            <Text color={palette.text} style={{ fontSize: 10, fontWeight: 'bold' }}>
              {`${shown.position} ›`}
            </Text>
          </Box>
        </Box>
      ) : null}
    </Box>
  );
};

export default createWidget('OnThisDay', OnThisDayWidget);
