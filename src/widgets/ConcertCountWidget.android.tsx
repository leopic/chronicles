import { Box, Column, LinearProgressIndicator, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  fillMaxSize,
  fillMaxWidth,
  height,
  openURL,
  padding,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { AndroidWidgetSnapshot } from './androidSnapshot';
import type { ConcertCountWidgetProps } from './ConcertCountWidget';

// Metro picks this file on Android (see OnThisDayWidget.android.tsx); the props types live in the
// iOS file.
export type {
  ConcertCountWidgetProps,
  CountWidgetPalette,
  CountWidgetYear,
} from './ConcertCountWidget';

export type ConcertCountAndroidProps = AndroidWidgetSnapshot<ConcertCountWidgetProps>;

// How many concerts you've seen. Android doesn't tell the widget its size, so one layout fits
// every size from 2×2 up: the two counts at the top; at the bottom a bar as wide as the widget,
// this year against the busiest year, then the busiest year and the artist seen most. A chart of
// a bar per year can't share out the width in Glance (no weight), so it isn't drawn here.
// react-doctor-disable-next-line react-doctor/no-high-complexity-react-function -- the 'widget' directive turns only this function into source for the widget runtime (babel-preset-expo widgets-plugin), so its layouts can't move to helpers outside it
const ConcertCountWidget = (props: ConcertCountAndroidProps, environment: WidgetEnvironment) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  // Before the app has given it any numbers, the widget asks to open the app, in the Chronicle
  // colors written out (src/utils/colors.ts): it can't import the app's strings or colors.
  /* eslint-disable i18next/no-literal-string -- the widget runtime has no i18n; once the app
     has run, its translated strings arrive as props. */
  if (!props?.entries?.length) {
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
          CONCERTS
        </Text>
        <Text color={dark ? '#dde4f5' : '#08101e'} style={{ fontSize: 15, fontWeight: 'bold' }}>
          Open Chronicles to count your concerts
        </Text>
      </Column>
    );
  }
  /* eslint-enable i18next/no-literal-string */
  // This year's numbers: the last entry that has started ("in 2027" from its first midnight).
  const now = Date.now();
  let entry = props.entries[0];
  for (const next of props.entries) if (next.start <= now) entry = next;
  const counts = entry.props;
  const palette = dark ? counts.dark : counts.light;
  const busiest = counts.busiestCount ?? 0;
  const progress = busiest > 0 ? Math.min(1, (counts.thisYearCount ?? 0) / busiest) : 0;
  const count = (value: string, label: string, size: number, color: string) => (
    <Column>
      <Text color={color} style={{ fontSize: size, fontWeight: 'bold' }} maxLines={1}>
        {value}
      </Text>
      <Text color={palette.muted} style={{ fontSize: 11 }} maxLines={1}>
        {label}
      </Text>
    </Column>
  );
  const line = (strong: string, rest: string) => (
    <Text color={palette.muted} style={{ fontSize: 12 }} maxLines={1}>
      {`${strong} · ${rest}`}
    </Text>
  );
  return (
    <Box modifiers={[fillMaxSize(), background(palette.background), openURL(counts.url)]}>
      <Column modifiers={[fillMaxWidth(), padding(16, 14, 16, 0)]}>
        <Text color={palette.accent} style={{ fontSize: 11, fontWeight: 'bold' }}>
          {counts.heading}
        </Text>
        <Row verticalAlignment="bottom" modifiers={[padding(0, 6, 0, 0)]}>
          {count(counts.total, counts.totalLabel, 32, palette.text)}
          <Spacer modifiers={[width(18)]} />
          {count(counts.thisYear, counts.thisYearLabel, 22, palette.accent)}
        </Row>
      </Column>
      {counts.busiestYear ? (
        <Box contentAlignment="bottomStart" modifiers={[fillMaxSize(), padding(16, 0, 16, 14)]}>
          <Column modifiers={[fillMaxWidth()]}>
            <LinearProgressIndicator
              progress={progress}
              color={palette.accent}
              trackColor={palette.bar}
              modifiers={[fillMaxWidth(), height(6)]}
            />
            <Spacer modifiers={[height(6)]} />
            {line(counts.busiestYear, counts.busiestLine)}
            {counts.topArtist ? line(counts.topArtist, counts.topArtistLine) : null}
          </Column>
        </Box>
      ) : null}
    </Box>
  );
};

export default createWidget('ConcertCount', ConcertCountWidget);
