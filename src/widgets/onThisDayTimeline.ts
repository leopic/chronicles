import { Platform } from 'react-native';
import type { TFunction } from 'i18next';
import type { WidgetTimelineEntry } from 'expo-widgets';
import { dbOperations } from '@/database/operations';
import { artistTint } from '@/utils/artistTint';
import { chronicleDark, chronicleLight } from '@/utils/colors';
import { formatDate } from '@/utils/date';
import OnThisDayWidget, { type OnThisDayWidgetProps, type WidgetPalette } from './OnThisDayWidget';
import { pruneWidgetPhotos, widgetArtistArt, type WidgetArtistArt } from './widgetArt';

type Palette = { [K in keyof typeof chronicleLight]: string };

// The accent is the artist's photo color when it has one, as on the artist's screens.
const widgetPalette = (colors: Palette, photoColor = ''): WidgetPalette => ({
  background: colors.background,
  // The photo fades into the background from this (the background, see-through), as the artist
  // screen's hero does.
  backgroundClear: `${colors.background}00`,
  accent: photoColor ? artistTint(photoColor, colors).accent : colors.accent,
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

  // One photo per artist, however many days show them.
  const mbids = new Set<string>();
  for (const concert of concerts) if (concert?.artistMbid) mbids.add(concert.artistMbid);
  const art = new Map<string, WidgetArtistArt>(
    await Promise.all([...mbids].map(async (mbid) => [mbid, await widgetArtistArt(mbid)] as const)),
  );
  pruneWidgetPhotos(new Map([...art].map(([mbid, { photo }]) => [mbid, photo])));

  const colors = { light: widgetPalette(chronicleLight), dark: widgetPalette(chronicleDark) };
  return dates.map((date, i) => {
    const concert = concerts[i];
    if (concert) {
      const { photo, color } = (concert.artistMbid && art.get(concert.artistMbid)) || {
        photo: '',
        color: '',
      };
      return {
        date,
        props: {
          heading: t('dashboard.onThisDay', { count: concert.yearsAgo }),
          headingShort: t('dashboard.widgetHeading'),
          yearsAgo: t('dashboard.yearsAgo', { count: concert.yearsAgo }),
          // The joins can come back empty; a null can't reach the widget.
          artistName: concert.artistName ?? '',
          venue: concert.venueName ?? '',
          cityDate: [concert.cityName, formatDate(concert.eventDate)].filter(Boolean).join(' · '),
          tour: concert.tourName ?? '',
          photo,
          emptyTitle: t('dashboard.widgetEmpty'),
          nextLine: '',
          url: `chronicles:///concert/${concert.setlistId}`,
          light: widgetPalette(chronicleLight, color),
          dark: widgetPalette(chronicleDark, color),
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
        venue: '',
        cityDate: '',
        tour: '',
        photo: '',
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

// One update at a time: two at once (start and a sync) would download the same photo twice and
// could delete what the other just saved. The last one asked for runs last, so its days win.
let updating: Promise<void> = Promise.resolve();

/** Gives the widget the next days (iOS only: Android widgets have no timeline). */
export function updateOnThisDayWidget(t: TFunction, now = new Date()): Promise<void> {
  if (Platform.OS !== 'ios') return Promise.resolve();
  updating = updating.then(async () => {
    try {
      OnThisDayWidget.updateTimeline(await buildOnThisDayTimeline(now, t));
    } catch (error) {
      console.warn('Failed to update the On this day widget:', error);
    }
  });
  return updating;
}
