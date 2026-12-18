import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { WidgetEnvironment } from 'expo-widgets';
import OnThisDayWidget, { type OnThisDayAndroidProps } from '@/widgets/OnThisDayWidget.android';
import ConcertCountWidget, {
  type ConcertCountAndroidProps,
} from '@/widgets/ConcertCountWidget.android';
import type { OnThisDayWidgetProps, WidgetMatch, WidgetPalette } from '@/widgets/OnThisDayWidget';
import type { ConcertCountWidgetProps, CountWidgetPalette } from '@/widgets/ConcertCountWidget';
import {
  androidWidgetLayout,
  widgetElements,
  widgetTexts,
  type WidgetNode,
} from '../../../test/widgetLayout';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const withWidgetRefresh = require('../../../plugins/withWidgetRefresh');
const { withUpdatePeriod, REFRESH_MS } = withWidgetRefresh;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { getWidgetInfoResourceName } = require('expo-widgets/plugin/build/android/resourceNames');

// Android widgets get their props as one snapshot of every entry, and their layouts run in
// Glance's widget runtime: one layout for every size, today's entry picked by the clock.

const HOUR = 60 * 60 * 1000;
const midnight = new Date(2026, 11, 18).getTime();
const env = (colorScheme: 'light' | 'dark' = 'light') =>
  ({ colorScheme }) as unknown as WidgetEnvironment;

const palette = (background: string): WidgetPalette => ({
  background,
  backgroundClear: `${background}00`,
  accent: '#0077cc',
  text: '#08101e',
  muted: '#4a6888',
});
const match = (artistName: string, photo = ''): WidgetMatch => ({
  heading: 'ON THIS DAY · 3 YEARS AGO',
  headingShort: 'ON THIS DAY',
  yearsAgo: '3 years ago',
  artistName,
  venue: 'Columbiahalle',
  cityDate: 'Berlin · Dec 18, 2023',
  tour: '',
  photo,
  position: '',
  url: `chronicles:///concert/${artistName}`,
  light: palette('#f2f6fc'),
  dark: palette('#08090f'),
});
const day = (artistName: string, more: WidgetMatch[] = []): OnThisDayWidgetProps => ({
  ...match(artistName, 'file:///widgets/a.jpg'),
  position: more.length ? `1 of ${1 + more.length}` : '',
  emptyTitle: 'No concert around this date',
  nextLine: '',
  more: more.map((m, i) => ({ ...m, position: `${i + 2} of ${1 + more.length}` })),
  page: 0,
  nextLabel: 'Next show around this date',
});
const snapshot = (...days: OnThisDayWidgetProps[]): OnThisDayAndroidProps => ({
  entries: days.map((props, i) => ({ start: midnight + i * 24 * HOUR, props })),
  page: 0,
  pageStart: 0,
});

const onThisDay = androidWidgetLayout<OnThisDayAndroidProps>(OnThisDayWidget);
const count = androidWidgetLayout<ConcertCountAndroidProps>(ConcertCountWidget);
const at = (time: number) => jest.spyOn(Date, 'now').mockReturnValue(time);
const modifiersOf = (node: WidgetNode) =>
  (node.props?.modifiers as { $type: string; eventListener?: () => unknown }[]) ?? [];

afterEach(() => jest.restoreAllMocks());

describe('the Android On this day widget', () => {
  it("shows today's concert, not yesterday's or tomorrow's", () => {
    at(midnight + 24 * HOUR + 5 * 60 * 1000);
    const tree = onThisDay(snapshot(day('Radiohead'), day('Daft Punk'), day('Kraftwerk')), env());
    expect(widgetTexts(tree)).toContain('Daft Punk');
    expect(widgetTexts(tree)).not.toContain('Radiohead');
    expect(widgetTexts(tree)).not.toContain('Kraftwerk');
    expect(widgetTexts(tree)).toContain('Columbiahalle · Berlin · Dec 18, 2023');
    expect(JSON.stringify(tree)).toContain('chronicles:///concert/Daft Punk');
  });

  it('fills the widget with the photo, from its file', () => {
    at(midnight);
    const images = widgetElements(onThisDay(snapshot(day('Radiohead')), env())).filter(
      (e) => (e.props?.source as { uri?: string })?.uri,
    );
    expect(images.map((e) => e.props?.source)).toEqual([{ uri: 'file:///widgets/a.jpg' }]);
    expect(images[0].props?.contentScale).toBe('crop');
  });

  it('draws no photo when the concert has none', () => {
    at(midnight);
    const tree = onThisDay(snapshot({ ...day('Radiohead'), photo: '' }), env());
    expect(widgetElements(tree).some((e) => e.props?.source)).toBe(false);
  });

  it('takes the dark colors on a dark home screen', () => {
    at(midnight);
    const light = JSON.stringify(onThisDay(snapshot(day('Radiohead')), env('light')));
    const dark = JSON.stringify(onThisDay(snapshot(day('Radiohead')), env('dark')));
    expect(light).toContain('#f2f6fc');
    expect(light).not.toContain('#08090f');
    expect(dark).toContain('#08090f');
  });

  it("steps to the day's next concert with the button, and after the last back to the first", () => {
    at(midnight);
    const props = snapshot(day('Radiohead', [match('Daft Punk'), match('Kraftwerk')]));
    const press = widgetElements(onThisDay(props, env()))
      .flatMap(modifiersOf)
      .find((m) => m.$type === 'clickable')?.eventListener;
    expect(press?.()).toEqual({ page: 1, pageStart: midnight });
    const pressed = { ...props, pageStart: midnight };
    expect(widgetTexts(onThisDay({ ...pressed, page: 1 }, env()))).toEqual(
      expect.arrayContaining(['Daft Punk', '2 of 3 ›']),
    );
    expect(widgetTexts(onThisDay({ ...pressed, page: 3 }, env()))).toContain('Radiohead');
  });

  it('moves on to the next concert every 2 hours by itself', () => {
    const props = snapshot(day('Radiohead', [match('Daft Punk')]));
    at(midnight + HOUR);
    expect(widgetTexts(onThisDay(props, env()))).toContain('Radiohead');
    at(midnight + 2 * HOUR);
    expect(widgetTexts(onThisDay(props, env()))).toContain('Daft Punk');
  });

  // Presses yesterday don't move today's widget on: it starts at the most recent concert.
  it('starts each day at its first concert, whatever was pressed the day before', () => {
    const props = {
      ...snapshot(day('Kraftwerk'), day('Radiohead', [match('Daft Punk')])),
      page: 1,
      pageStart: midnight,
    };
    at(midnight + 24 * HOUR + 60 * 1000);
    expect(widgetTexts(onThisDay(props, env()))).toContain('Radiohead');
  });

  // The app hasn't run for longer than the days it gave: no old concert as "today".
  it('asks to open the app once its last day has passed', () => {
    at(midnight + 2 * 24 * HOUR);
    expect(widgetTexts(onThisDay(snapshot(day('Radiohead'), day('Daft Punk')), env()))).toContain(
      "Open Chronicles to see today's concert",
    );
  });

  it('has no button on a day with one concert', () => {
    at(midnight);
    const tree = onThisDay(snapshot(day('Radiohead')), env());
    expect(
      widgetElements(tree).some((e) => modifiersOf(e).some((m) => m.$type === 'clickable')),
    ).toBe(false);
  });

  it('names the next concert on a day without one', () => {
    at(midnight);
    const empty = { ...day(''), photo: '', nextLine: 'Next: Dec 24 · Radiohead' };
    const texts = widgetTexts(onThisDay(snapshot(empty), env()));
    expect(texts).toEqual(
      expect.arrayContaining(['No concert around this date', 'Next: Dec 24 · Radiohead']),
    );
  });

  it('asks to open the app before it has any days', () => {
    expect(widgetTexts(onThisDay({ entries: [], page: 0, pageStart: 0 }, env()))).toContain(
      "Open Chronicles to see today's concert",
    );
    expect(widgetTexts(onThisDay(undefined as never, env()))).toContain(
      "Open Chronicles to see today's concert",
    );
  });
});

describe('the Android count widget', () => {
  const countPalette: CountWidgetPalette = {
    background: '#f2f6fc',
    accent: '#0077cc',
    text: '#08101e',
    muted: '#4a6888',
    bar: '#c0cce0',
  };
  const counts = (thisYear: number, busiest: number): ConcertCountWidgetProps => ({
    heading: 'CONCERTS',
    total: '214',
    totalLabel: 'all time',
    thisYear: String(thisYear),
    thisYearLabel: 'in 2026',
    years: [],
    firstYear: '2012',
    lastYear: '2026',
    chartLabel: '',
    busiestYear: '2019',
    busiestLine: `busiest year, ${busiest} shows`,
    topArtist: 'Radiohead',
    topArtistLine: 'seen most, 6 times',
    thisYearCount: thisYear,
    busiestCount: busiest,
    url: 'chronicles:///',
    light: countPalette,
    dark: countPalette,
  });
  const progressOf = (tree: unknown) =>
    widgetElements(tree).find((e) => typeof e.props?.progress === 'number')?.props?.progress;

  it('shows the counts, the busiest year and the artist seen most', () => {
    at(midnight);
    const tree = count(
      { entries: [{ start: midnight, props: counts(18, 24) }], page: 0, pageStart: 0 },
      env(),
    );
    expect(widgetTexts(tree)).toEqual(
      expect.arrayContaining([
        '214',
        'all time',
        '18',
        'in 2026',
        '2019 · busiest year, 24 shows',
        'Radiohead · seen most, 6 times',
      ]),
    );
  });

  it("fills the bar with this year's share of the busiest year", () => {
    at(midnight);
    expect(
      progressOf(
        count(
          { entries: [{ start: midnight, props: counts(18, 24) }], page: 0, pageStart: 0 },
          env(),
        ),
      ),
    ).toBe(0.75);
  });

  it("starts next year's numbers at its first midnight", () => {
    const entries = [
      { start: midnight, props: counts(18, 24) },
      {
        start: new Date(2027, 0, 1).getTime(),
        props: { ...counts(0, 24), thisYearLabel: 'in 2027' },
      },
    ];
    at(new Date(2027, 0, 1, 0, 30).getTime());
    const tree = count({ entries, page: 0, pageStart: 0 }, env());
    expect(widgetTexts(tree)).toContain('in 2027');
    expect(progressOf(tree)).toBe(0);
  });

  it('asks to open the app before it has any numbers', () => {
    expect(widgetTexts(count({ entries: [], page: 0, pageStart: 0 }, env()))).toContain(
      'Open Chronicles to count your concerts',
    );
  });
});

describe('the Android widget refresh', () => {
  // The mod as prebuild runs it, on widget files like the ones expo-widgets writes.
  const runRefresh = async (files: Record<string, string>) => {
    const root = mkdtempSync(join(tmpdir(), 'widget-refresh-'));
    const xml = join(root, 'app/src/main/res/xml');
    mkdirSync(xml, { recursive: true });
    for (const [name, body] of Object.entries(files)) writeFileSync(join(xml, name), body);
    const config = withWidgetRefresh({ name: 'app', slug: 'app' }, { widgets: ['on_this_day'] });
    await config.mods.android.dangerous({
      ...config,
      modRequest: { platform: 'android', platformProjectRoot: root, projectRoot: root },
    });
    return { read: () => readFileSync(join(xml, 'on_this_day_info.xml'), 'utf8'), root };
  };

  it('sets the redraw period in the files expo-widgets wrote', async () => {
    const { read, root } = await runRefresh({
      'on_this_day_info.xml': '<appwidget-provider android:updatePeriodMillis="0" />',
    });
    expect(read()).toBe(`<appwidget-provider android:updatePeriodMillis="${REFRESH_MS}" />`);
    rmSync(root, { recursive: true });
  });

  it('fails the build when the file or its attribute is missing', async () => {
    await expect(runRefresh({})).rejects.toThrow('is missing');
    await expect(runRefresh({ 'on_this_day_info.xml': '<appwidget-provider />' })).rejects.toThrow(
      'no android:updatePeriodMillis',
    );
  });

  it('sets the redraw period in the widget info', () => {
    expect(withUpdatePeriod('<appwidget-provider android:updatePeriodMillis="0" />')).toBe(
      `<appwidget-provider android:updatePeriodMillis="${REFRESH_MS}" />`,
    );
    expect(REFRESH_MS).toBe(60 * 60 * 1000);
  });

  it('comes before expo-widgets and names its files', () => {
    let plugins: [string, Record<string, unknown>][] = [];
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      plugins = require('../../../app.config.js').expo.plugins;
    });
    const names = plugins.map((p) => (Array.isArray(p) ? p[0] : p));
    // Mods run last-added first: before expo-widgets in the list, it runs after it.
    expect(names.indexOf('./plugins/withWidgetRefresh')).toBeLessThan(
      names.indexOf('expo-widgets'),
    );
    const refresh = plugins.find((p) => p[0] === './plugins/withWidgetRefresh')?.[1] ?? {};
    const widgets = plugins.find((p) => p[0] === 'expo-widgets')?.[1] as {
      enableAndroid: boolean;
      widgets: { name: string; android: unknown }[];
    };
    expect(widgets.enableAndroid).toBe(true);
    expect(refresh.widgets).toEqual(
      widgets.widgets.map((w) => getWidgetInfoResourceName(w).replace(/_info$/, '')),
    );
    expect(widgets.widgets.every((w) => w.android)).toBe(true);
  });
});
