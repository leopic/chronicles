import { Platform } from 'react-native';
import type { TFunction } from 'i18next';
import type { Widget, WidgetTimelineEntry } from 'expo-widgets';
import { dbOperations } from '@/database/operations';
import { chronicleDark, chronicleLight } from '@/utils/colors';
import ConcertCountWidget, {
  type ConcertCountWidgetProps,
  type CountWidgetPalette,
  type CountWidgetYear,
} from './ConcertCountWidget';
import { toAndroidSnapshot } from './androidSnapshot';
import type { ConcertCountAndroidProps } from './ConcertCountWidget.android';

/** The most bars the widget shows: the years before them still count in the total. */
export const COUNT_WIDGET_YEARS = 20;

type Palette = { [K in keyof typeof chronicleLight]: string };

const number = (value: number) => value.toLocaleString('en-US');

const countPalette = (colors: Palette): CountWidgetPalette => ({
  background: colors.background,
  accent: colors.accent,
  text: colors.textPrimary,
  muted: colors.textSecondary,
  bar: colors.textDisabled,
});

/** The numbers the widget is built from (getDashboardStats has them all). */
export type ConcertCounts = {
  totalConcerts: number;
  topArtist: { name: string; count: number } | null;
  concertsByYear: { year: string; count: number }[];
};

/**
 * The widget's props in `year`: every concert, the year's so far, and a bar per year up to it,
 * years without a concert too, the last COUNT_WIDGET_YEARS at most.
 */
export function concertCountProps(
  counts: ConcertCounts,
  year: number,
  t: TFunction,
): ConcertCountWidgetProps {
  // A malformed date has no 4-digit year; a concert after `year` has no bar yet, and can't be
  // the busiest year.
  const counted = counts.concertsByYear.filter(
    (row) => /^\d{4}$/.test(row.year) && Number(row.year) <= year,
  );
  const byYear = new Map(counted.map((row) => [Number(row.year), row.count]));
  const known = [...byYear.keys()];
  const first =
    known.length > 0 ? Math.max(Math.min(...known), year - COUNT_WIDGET_YEARS + 1) : year;
  const years: CountWidgetYear[] = known.length
    ? Array.from({ length: year - first + 1 }, (_, i) => ({
        label: `’${String(first + i).slice(2)}`,
        count: byYear.get(first + i) ?? 0,
      }))
    : [];
  // The busiest of all years up to `year`, not only those with a bar; the first on a tie.
  const busiest = counted.reduce<{ year: string; count: number } | null>(
    (best, row) => (!best || row.count > best.count ? row : best),
    null,
  );
  return {
    heading: t('dashboard.countWidgetHeading'),
    total: number(counts.totalConcerts),
    totalLabel: t('dashboard.countWidgetAllTime'),
    thisYear: number(byYear.get(year) ?? 0),
    thisYearLabel: t('dashboard.countWidgetInYear', { year }),
    years,
    firstYear: String(first),
    lastYear: String(year),
    chartLabel: busiest
      ? t('dashboard.countWidgetChart', {
          first,
          last: year,
          busiest: busiest.year,
          shows: number(busiest.count),
        })
      : '',
    busiestYear: busiest?.year ?? '',
    busiestLine: busiest
      ? t('dashboard.countWidgetBusiest', { count: busiest.count, shows: number(busiest.count) })
      : '',
    topArtist: counts.topArtist?.name ?? '',
    topArtistLine: counts.topArtist
      ? t('dashboard.countWidgetSeenMost', {
          count: counts.topArtist.count,
          times: number(counts.topArtist.count),
        })
      : '',
    thisYearCount: byYear.get(year) ?? 0,
    busiestCount: busiest?.count ?? 0,
    url: 'chronicles:///',
    light: countPalette(chronicleLight),
    dark: countPalette(chronicleDark),
  };
}

/**
 * Today's numbers, and next year's from its first midnight: "in 2027" starts at 0 with the app
 * closed.
 */
export async function buildConcertCountTimeline(
  now: Date,
  t: TFunction,
): Promise<WidgetTimelineEntry<ConcertCountWidgetProps>[]> {
  const counts = await dbOperations.getDashboardStats();
  const year = now.getFullYear();
  return [
    { date: now, props: concertCountProps(counts, year, t) },
    { date: new Date(year + 1, 0, 1), props: concertCountProps(counts, year + 1, t) },
  ];
}

// One update at a time: a slow one that finished last would leave older numbers. The last one
// asked for runs last, so its numbers win.
let updating: Promise<void> = Promise.resolve();

/**
 * Gives the widget its numbers: on iOS as a timeline, on Android as one snapshot that holds every
 * entry (Android widgets have no timeline, see androidSnapshot.ts).
 */
export function updateConcertCountWidget(t: TFunction, now = new Date()): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return Promise.resolve();
  updating = updating.then(async () => {
    try {
      const timeline = await buildConcertCountTimeline(now, t);
      if (Platform.OS === 'android') {
        // On Android `ConcertCountWidget` is the Glance layout's widget (ConcertCountWidget.android.tsx).
        (ConcertCountWidget as unknown as Widget<ConcertCountAndroidProps>).updateSnapshot(
          toAndroidSnapshot(timeline),
        );
      } else {
        ConcertCountWidget.updateTimeline(timeline);
      }
    } catch (error) {
      console.warn('Failed to update the concert count widget:', error);
    }
  });
  return updating;
}
