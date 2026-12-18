import { Platform } from 'react-native';
import { Rectangle } from '@expo/ui/swift-ui';
import { waitFor } from 'expo-router/testing-library';
import i18n from '@/i18n';
import { chronicleDark, chronicleLight } from '@/utils/colors';
import ConcertCountWidget, { type ConcertCountWidgetProps } from '@/widgets/ConcertCountWidget';
import { dbOperations } from '@/database/operations';
import {
  buildConcertCountTimeline,
  COUNT_WIDGET_YEARS,
  concertCountProps,
  type ConcertCounts,
  updateConcertCountWidget,
} from '@/widgets/concertCountTimeline';
import { seedDatabase } from '../../../test/database';
import { findScreen, launchApp } from '../../../test/screen';
import {
  widgetElements,
  widgetEnvironment,
  widgetLayout,
  widgetTexts,
} from '../../../test/widgetLayout';

beforeAll(seedDatabase);

const t = i18n.t.bind(i18n);
const updateTimeline = ConcertCountWidget.updateTimeline as jest.Mock;

// Seed: 4 concerts in 2024 and 4 in 2025; Radiohead, The Strokes and Arctic Monkeys twice each.
describe('the count widget numbers', () => {
  it('counts every concert and this year, with a bar per year up to this one', async () => {
    const [today] = await buildConcertCountTimeline(new Date(2026, 2, 1, 9, 30), t);
    expect(today.props).toMatchObject({
      heading: 'CONCERTS',
      total: '8',
      totalLabel: 'all time',
      thisYear: '0',
      thisYearLabel: 'in 2026',
      // 2026 has no concert yet: its bar is there, empty.
      years: [
        { label: '’24', count: 4 },
        { label: '’25', count: 4 },
        { label: '’26', count: 0 },
      ],
      firstYear: '2024',
      lastYear: '2026',
      // A tie: the first year wins.
      busiestYear: '2024',
      busiestLine: 'busiest year, 4 shows',
      chartLabel: 'Concerts per year from 2024 to 2026. Most in 2024: 4.',
      topArtistLine: 'seen most, 2 times',
      url: 'chronicles:///',
    });
    expect(['Radiohead', 'The Strokes', 'Arctic Monkeys']).toContain(today.props.topArtist);
  });

  it('counts this year so far', async () => {
    const [today] = await buildConcertCountTimeline(new Date(2025, 5, 1), t);
    expect(today.props).toMatchObject({ thisYear: '4', thisYearLabel: 'in 2025' });
    expect(today.props.years.at(-1)).toEqual({ label: '’25', count: 4 });
  });

  // The widget can't count by itself: the app gives it next year's numbers in advance.
  it('starts next year at 0 on its first midnight', async () => {
    const now = new Date(2026, 11, 4, 18, 0);
    const timeline = await buildConcertCountTimeline(now, t);
    expect(timeline.map((entry) => entry.date)).toEqual([now, new Date(2027, 0, 1)]);
    expect(timeline[1].props).toMatchObject({ thisYear: '0', thisYearLabel: 'in 2027' });
    expect(timeline[1].props.years.at(-1)).toEqual({ label: '’27', count: 0 });
  });

  it('takes its colors from the palette, light and dark', async () => {
    const [today] = await buildConcertCountTimeline(new Date(2026, 2, 1), t);
    expect(today.props.light).toEqual({
      background: chronicleLight.background,
      accent: chronicleLight.accent,
      text: chronicleLight.textPrimary,
      muted: chronicleLight.textSecondary,
      bar: chronicleLight.textDisabled,
    });
    expect(today.props.dark.accent).toBe(chronicleDark.accent);
  });

  const counts = (byYear: Record<string, number>, total?: number): ConcertCounts => ({
    totalConcerts: total ?? Object.values(byYear).reduce((a, b) => a + b, 0),
    topArtist: null,
    concertsByYear: Object.entries(byYear).map(([year, count]) => ({ year, count })),
  });

  it('keeps a year without a concert between two with one', () => {
    const props = concertCountProps(counts({ 2019: 3, 2022: 5 }), 2023, t);
    expect(props.years.map((year) => year.count)).toEqual([3, 0, 0, 5, 0]);
  });

  it(`shows the last ${COUNT_WIDGET_YEARS} years at most, and counts the older ones`, () => {
    const props = concertCountProps(counts({ 1990: 7, 2000: 1, 2026: 2 }), 2026, t);
    expect(props.years).toHaveLength(COUNT_WIDGET_YEARS);
    expect(props.firstYear).toBe(String(2026 - COUNT_WIDGET_YEARS + 1));
    expect(props.total).toBe('10');
    // The busiest year can be older than the bars.
    expect(props.busiestYear).toBe('1990');
  });

  it('leaves out a malformed year and gives a later concert no bar yet', () => {
    const props = concertCountProps(counts({ '': 1, '20x5': 1, 2025: 2, 2027: 1 }, 5), 2026, t);
    expect(props.years.map((year) => year.label)).toEqual(['’25', '’26']);
    expect(props.total).toBe('5');
  });

  it('has no bars and no busiest year without concerts', () => {
    const props = concertCountProps(counts({}), 2026, t);
    expect(props).toMatchObject({
      total: '0',
      thisYear: '0',
      years: [],
      busiestYear: '',
      busiestLine: '',
      chartLabel: '',
      topArtist: '',
    });
  });

  it('gives the busiest year no later than this year', () => {
    const props = concertCountProps(counts({ 2025: 2, 2027: 9 }), 2026, t);
    expect(props.busiestYear).toBe('2025');
  });

  it('writes the busiest year and the artist seen most with a separator too', () => {
    const props = concertCountProps(
      { ...counts({ 2026: 1200 }), topArtist: { name: 'Radiohead', count: 1500 } },
      2026,
      t,
    );
    expect(props.busiestLine).toBe('busiest year, 1,200 shows');
    expect(props.topArtistLine).toBe('seen most, 1,500 times');
    expect(props.chartLabel).toBe('Concerts per year from 2026 to 2026. Most in 2026: 1,200.');
  });

  it('writes a big count with a separator', () => {
    expect(concertCountProps(counts({ 2026: 1200 }), 2026, t).total).toBe('1,200');
  });
});

describe('the app', () => {
  beforeEach(() => updateTimeline.mockClear());

  it('gives the count widget its numbers when it starts', async () => {
    await launchApp();
    await waitFor(() => expect(updateTimeline).toHaveBeenCalled());
    expect(updateTimeline.mock.calls[0][0][0].props.total).toBe('8');
  });

  // Start and a sync can ask at once: the one asked for last gives the widget its numbers last.
  it('runs one update at a time', async () => {
    let finishFirst = () => {};
    const real = dbOperations.getDashboardStats.bind(dbOperations);
    const stats = jest.spyOn(dbOperations, 'getDashboardStats');
    // The first update reads slowly; the second must still give its numbers after it.
    stats.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (finishFirst = resolve));
      return { ...(await real()), totalConcerts: 1 };
    });
    try {
      const first = updateConcertCountWidget(t, new Date(2026, 2, 1));
      const second = updateConcertCountWidget(t, new Date(2026, 2, 1));
      // The second waits: only the first has read so far.
      await waitFor(() => expect(stats).toHaveBeenCalledTimes(1));
      finishFirst();
      await Promise.all([first, second]);
      expect(updateTimeline.mock.calls.map((call) => call[0][0].props.total)).toEqual(['1', '8']);
    } finally {
      stats.mockRestore();
    }
  });

  // Android widgets have no timeline: today's numbers and next year's, in one snapshot.
  it('gives the Android count widget its numbers in one snapshot', async () => {
    const updateSnapshot = ConcertCountWidget.updateSnapshot as jest.Mock;
    updateSnapshot.mockClear();
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      await launchApp();
      await findScreen('dashboard-screen');
      await waitFor(() => expect(updateSnapshot).toHaveBeenCalled());
      expect(updateTimeline).not.toHaveBeenCalled();
      const { entries, page } = updateSnapshot.mock.lastCall?.[0] ?? {};
      expect(page).toBe(0);
      expect(entries).toHaveLength(2);
      const nextYear = new Date(entries[1].start);
      expect([nextYear.getMonth(), nextYear.getDate(), nextYear.getHours()]).toEqual([0, 1, 0]);
      expect(entries[1].props.thisYearCount).toBe(0);
    } finally {
      platform.restore();
    }
  });
});

describe('the count widget layout', () => {
  const layout = widgetLayout<ConcertCountWidgetProps>(ConcertCountWidget);
  const counts2 = (byYear: Record<string, number>): ConcertCounts => ({
    totalConcerts: Object.values(byYear).reduce((a, b) => a + b, 0),
    topArtist: null,
    concertsByYear: Object.entries(byYear).map(([year, count]) => ({ year, count })),
  });
  const fifteenYears = Object.fromEntries(
    Array.from({ length: 15 }, (_, i) => [2012 + i, i === 11 ? 31 : i + 1]),
  );
  const props = concertCountProps(
    {
      totalConcerts: 214,
      topArtist: { name: 'Radiohead', count: 9 },
      concertsByYear: Object.entries(fifteenYears).map(([year, count]) => ({ year, count })),
    },
    2026,
    t,
  );
  // The numbers on the bars: short numbers (not years), apart from the all-time count.
  const barNumbers = (tree: unknown) =>
    widgetTexts(tree).filter((text) => /^\d{1,3}$/.test(text) && text !== '214');
  // The bars: every Rectangle but the 1-point rule.
  const bars = (tree: unknown) =>
    widgetElements(tree).filter(
      (e) => e.type === Rectangle && !JSON.stringify(e.props?.modifiers).includes('"height":1}'),
    );

  it('shows all time and this year, without bars, when small', () => {
    const tree = layout(props, widgetEnvironment('systemSmall'));
    expect(widgetTexts(tree)).toEqual(['CONCERTS', '214', 'all time', '15', 'in 2026']);
    expect(bars(tree)).toHaveLength(0);
  });

  it('numbers only the busiest year and this year when medium', () => {
    const tree = layout(props, widgetEnvironment('systemMedium'));
    expect(bars(tree)).toHaveLength(15);
    // 31 in 2023, and 15 in 2026 (also the "in 2026" count).
    expect(barNumbers(tree)).toEqual(['15', '31', '15']);
    expect(widgetTexts(tree)).toEqual(expect.arrayContaining(['2012', '2026']));
    expect(widgetTexts(tree)).not.toContain('’12');
  });

  it('numbers and names every bar when large, with the busiest year and the artist seen most', () => {
    const tree = layout(props, widgetEnvironment('systemLarge'));
    expect(bars(tree)).toHaveLength(15);
    expect(widgetTexts(tree)).toEqual(expect.arrayContaining(['’12', '’26', '31', '1']));
    // A number on each bar, and this year's count.
    expect(barNumbers(tree)).toHaveLength(15 + 1);
    expect(widgetTexts(tree).filter((text) => text.startsWith('’'))).toHaveLength(15);
    expect(widgetTexts(tree)).toEqual(
      expect.arrayContaining(['2023', 'busiest year, 31 shows', 'Radiohead', 'seen most, 9 times']),
    );
  });

  it('names every year when large with 15 bars, and only the ends with 16', () => {
    const years = (n: number) =>
      concertCountProps(
        {
          totalConcerts: n,
          topArtist: null,
          concertsByYear: [{ year: String(2026 - n + 1), count: n }],
        },
        2026,
        t,
      );
    const named = (tree: unknown) => widgetTexts(tree).filter((text) => text.startsWith('’'));
    expect(named(layout(years(15), widgetEnvironment('systemLarge')))).toHaveLength(15);
    expect(named(layout(years(16), widgetEnvironment('systemLarge')))).toHaveLength(0);
  });

  // A bar's height, from its modifiers.
  const heightOf = (bar: { props?: Record<string, unknown> }) =>
    (bar.props?.modifiers as { height?: number }[]).find((m) => m.height !== undefined)?.height;

  it('keeps a sliver for a year without a concert, and scales the rest to the busiest', () => {
    const tree = layout(
      concertCountProps(counts2({ 2024: 10, 2025: 0, 2026: 5 }), 2026, t),
      widgetEnvironment('systemMedium'),
    );
    const [busiest, none, half] = bars(tree).map(heightOf);
    expect(none).toBe(2);
    expect(half).toBe((busiest as number) / 2);
    expect(busiest).toBe(84);
  });

  it('gives the busiest bar the height that fits, medium and large', () => {
    const tallest = (family: string) =>
      Math.max(...bars(layout(props, widgetEnvironment(family))).map((b) => heightOf(b) ?? 0));
    expect(tallest('systemMedium')).toBe(84);
    // Room for 16-20 bars and the year row on the smallest iPhone's large widget.
    expect(tallest('systemLarge')).toBe(116);
  });

  // The row of bars, by its VoiceOver label.
  const barRow = (tree: unknown) =>
    widgetElements(tree).find((e) =>
      JSON.stringify(e.props?.modifiers ?? []).includes(props.chartLabel),
    );

  it('keeps the bar row at its full height, so the tallest columns neither shrink nor sink', () => {
    const modifiers = JSON.stringify(
      barRow(layout(props, widgetEnvironment('systemLarge')))?.props?.modifiers,
    );
    expect(modifiers).toContain('"vertical":true');
  });

  it('makes the bar row one VoiceOver element with the summary', () => {
    const modifiers = JSON.stringify(
      barRow(layout(props, widgetEnvironment('systemMedium')))?.props?.modifiers,
    );
    expect(modifiers).toContain('"ignore"');
    expect(modifiers).toContain(props.chartLabel);
  });

  it('paints the earlier bars in the bar color', () => {
    const [first] = bars(layout(props, widgetEnvironment('systemMedium')));
    expect(JSON.stringify(first.props?.modifiers)).toContain(props.light.bar);
  });

  it('names only the first and last year when large with more than 15 years', () => {
    const many = concertCountProps(
      { totalConcerts: 20, topArtist: null, concertsByYear: [{ year: '2007', count: 20 }] },
      2026,
      t,
    );
    const tree = layout(many, widgetEnvironment('systemLarge'));
    expect(bars(tree)).toHaveLength(20);
    expect(widgetTexts(tree)).toEqual(expect.arrayContaining(['2007', '2026']));
    expect(widgetTexts(tree)).not.toContain('’07');
  });

  it('tells VoiceOver what the bars show', () => {
    const tree = layout(props, widgetEnvironment('systemMedium'));
    expect(JSON.stringify(tree)).toContain(
      'Concerts per year from 2012 to 2026. Most in 2023: 31.',
    );
  });

  it('paints this year in the accent, light and dark', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const json = JSON.stringify(layout(props, widgetEnvironment('systemMedium', scheme)));
      expect(json).toContain(props[scheme].accent);
      expect(json).toContain(props[scheme].bar);
      expect(json).not.toContain(props[scheme === 'light' ? 'dark' : 'light'].accent);
    }
  });

  it('shows only the counts without concerts, whatever the size', () => {
    const empty = concertCountProps(
      { totalConcerts: 0, topArtist: null, concertsByYear: [] },
      2026,
      t,
    );
    for (const family of ['systemSmall', 'systemMedium', 'systemLarge']) {
      const tree = layout(empty, widgetEnvironment(family));
      expect(widgetTexts(tree)).toEqual(['CONCERTS', '0', 'all time', '0', 'in 2026']);
    }
  });

  it('opens the app', () => {
    expect(JSON.stringify(layout(props, widgetEnvironment('systemSmall')))).toContain(
      'chronicles:///',
    );
  });

  // Just added, before the app has run: no props.
  it('asks to open the app before it has numbers', () => {
    const tree = layout(
      undefined as unknown as ConcertCountWidgetProps,
      widgetEnvironment('systemSmall'),
    );
    expect(widgetTexts(tree)).toContain('Open Chronicles to count your concerts');
  });
});
