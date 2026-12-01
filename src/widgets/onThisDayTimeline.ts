import { Platform } from 'react-native';
import type { TFunction } from 'i18next';
import type { WidgetTimelineEntry } from 'expo-widgets';
import { dbOperations } from '@/database/operations';
import { chronicleDark, chronicleLight } from '@/utils/colors';
import { formatDate } from '@/utils/date';
import OnThisDayWidget, { type OnThisDayWidgetProps, type WidgetPalette } from './OnThisDayWidget';

type Palette = { [K in keyof typeof chronicleLight]: string };

const widgetPalette = (colors: Palette): WidgetPalette => ({
  background: colors.background,
  accent: colors.accent,
  text: colors.textPrimary,
  muted: colors.textSecondary,
});

/** How many days ahead the widget knows, so it moves on each midnight with the app closed. */
export const TIMELINE_DAYS = 30;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/**
 * One widget entry per day from `from`'s midnight on: that day's "On this day" concert, as the
 * Dashboard picks it. A day without one names the next day in the timeline that has one.
 */
export async function buildOnThisDayTimeline(
  from: Date,
  t: TFunction,
  days = TIMELINE_DAYS,
): Promise<WidgetTimelineEntry<OnThisDayWidgetProps>[]> {
  const first = startOfDay(from);
  const dates = Array.from(
    { length: days },
    (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i),
  );
  const concerts = await Promise.all(dates.map((date) => dbOperations.getOnThisDayConcert(date)));

  const colors = { light: widgetPalette(chronicleLight), dark: widgetPalette(chronicleDark) };
  return dates.map((date, i) => {
    const concert = concerts[i];
    if (concert) {
      return {
        date,
        props: {
          heading: t('dashboard.onThisDay', { count: concert.yearsAgo }),
          headingShort: t('dashboard.widgetHeading'),
          yearsAgo: t('dashboard.yearsAgo', { count: concert.yearsAgo }),
          // The joins can come back empty; a null can't reach the widget.
          artistName: concert.artistName ?? '',
          detail: [concert.venueName, formatDate(concert.eventDate)].filter(Boolean).join(' · '),
          emptyTitle: t('dashboard.widgetEmpty'),
          nextLine: '',
          url: `chronicles:///concert/${concert.setlistId}`,
          ...colors,
        },
      };
    }
    const nextIndex = concerts.findIndex((next, j) => j > i && next !== null);
    const next = nextIndex === -1 ? null : concerts[nextIndex];
    return {
      date,
      props: {
        heading: t('dashboard.widgetHeading'),
        headingShort: t('dashboard.widgetHeading'),
        yearsAgo: '',
        artistName: '',
        detail: '',
        emptyTitle: t('dashboard.widgetEmpty'),
        nextLine: next
          ? t('dashboard.widgetNext', {
              date: dates[nextIndex].toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
              }),
              artist: next.artistName ?? '',
            })
          : '',
        url: 'chronicles:///',
        ...colors,
      },
    };
  });
}

/** Gives the widget the next days (iOS only: Android widgets have no timeline). */
export async function updateOnThisDayWidget(t: TFunction, now = new Date()) {
  if (Platform.OS !== 'ios') return;
  try {
    OnThisDayWidget.updateTimeline(await buildOnThisDayTimeline(now, t));
  } catch (error) {
    console.warn('Failed to update the On this day widget:', error);
  }
}
