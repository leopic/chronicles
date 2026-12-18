import { Platform } from 'react-native';
import type { TFunction } from 'i18next';
import type { Widget, WidgetTimelineEntry } from 'expo-widgets';
import { dbOperations } from '@/database/operations';
import { artistTint } from '@/utils/artistTint';
import { chronicleDark, chronicleLight } from '@/utils/colors';
import { formatDate } from '@/utils/date';
import { aroundThisDate } from '@/utils/aroundThisDate';
import OnThisDayWidget, {
  type OnThisDayWidgetProps,
  type WidgetMatch,
  type WidgetPalette,
} from './OnThisDayWidget';
import { toAndroidSnapshot } from './androidSnapshot';
import type { OnThisDayAndroidProps } from './OnThisDayWidget.android';
import {
  pruneWidgetPhotos,
  reportWidgetPhotos,
  widgetArtistArt,
  type WidgetArtistArt,
} from './widgetArt';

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

/** The most shows one day of the widget steps through: each new artist is a photo to save. */
export const WIDGET_MATCHES_PER_DAY = 5;

/**
 * How often the widget moves on to a day's next concert by itself, in hours. Each step is a
 * timeline entry, made in advance, so iOS switches them with the app closed.
 */
export const ROTATE_HOURS = 2;
const STEPS_PER_DAY = Math.floor(24 / ROTATE_HOURS);

/**
 * How many days, from the first, move on by themselves. Each step is a full copy of the day
 * (~2.6 KB), and iOS reads and rewrites the whole timeline on each button press: 30 days of steps
 * come near 1 MB. Later days keep one entry; the app gives new days each time it opens.
 */
export const ROTATE_DAYS = 7;

/** How many artist photos the widget looks up at once. */
export const PHOTO_BATCH = 8;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/**
 * One widget entry per day from `from`'s midnight on: that day's "On this day" concerts, as the
 * Dashboard lists them, most recent first. The widget shows the first and steps to the others with
 * its button, and by itself (see rotateTimeline). A day without one names the next day in the
 * timeline that has one.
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
  const matchesByDay = await Promise.all(
    dates.map(async (date) =>
      (await dbOperations.getOnThisDayConcerts(date)).slice(0, WIDGET_MATCHES_PER_DAY),
    ),
  );
  const concerts = matchesByDay.map((matches) => matches[0] ?? null);

  // One photo per artist, however many days show them.
  const mbids = new Set<string>();
  for (const matches of matchesByDay)
    for (const concert of matches) if (concert.artistMbid) mbids.add(concert.artistMbid);
  // A few at a time: each photo not saved yet is a download.
  const art = new Map<string, WidgetArtistArt>();
  const all = [...mbids];
  for (let i = 0; i < all.length; i += PHOTO_BATCH) {
    const batch = all.slice(i, i + PHOTO_BATCH);
    const found = await Promise.all(batch.map((mbid) => widgetArtistArt(mbid)));
    batch.forEach((mbid, j) => art.set(mbid, found[j]));
  }
  pruneWidgetPhotos(new Map([...art].map(([mbid, { photo }]) => [mbid, photo])));
  reportWidgetPhotos(art);

  // What the widget shows of one concert; `index` is its place among the day's matches.
  const widgetMatch = (
    concert: (typeof matchesByDay)[number][number],
    index: number,
    total: number,
  ): WidgetMatch => {
    const { photo, color } = (concert.artistMbid && art.get(concert.artistMbid)) || {
      photo: '',
      color: '',
    };
    return {
      heading: t('dashboard.onThisDay', {
        count: concert.yearsAgo,
        context: aroundThisDate(concert),
      }),
      headingShort: t('dashboard.widgetHeading', { context: aroundThisDate(concert) }),
      yearsAgo: t('dashboard.yearsAgo', { count: concert.yearsAgo }),
      // The joins can come back empty; a null can't reach the widget.
      artistName: concert.artistName ?? '',
      venue: concert.venueName ?? '',
      cityDate: [concert.cityName, formatDate(concert.eventDate)].filter(Boolean).join(' · '),
      tour: concert.tourName ?? '',
      photo,
      position: total > 1 ? t('dashboard.onThisDayPosition', { index: index + 1, total }) : '',
      url: `chronicles:///concert/${concert.setlistId}`,
      light: widgetPalette(chronicleLight, color),
      dark: widgetPalette(chronicleDark, color),
    };
  };

  const colors = { light: widgetPalette(chronicleLight), dark: widgetPalette(chronicleDark) };
  return dates.map((date, i) => {
    const matches = matchesByDay[i];
    if (matches.length > 0) {
      const [first, ...rest] = matches.map((concert, index) =>
        widgetMatch(concert, index, matches.length),
      );
      return {
        date,
        props: {
          ...first,
          emptyTitle: t('dashboard.widgetEmpty'),
          nextLine: '',
          more: rest,
          page: 0,
          nextLabel: t('dashboard.widgetNextMatch'),
        },
      };
    }
    const nextIndex = concerts.findIndex((next, j) => j > i && next !== null);
    const next = nextIndex === -1 ? null : concerts[nextIndex];
    return {
      date,
      props: {
        // No show within a week of the date.
        heading: t('dashboard.widgetHeading', { context: 'around' }),
        headingShort: t('dashboard.widgetHeading', { context: 'around' }),
        yearsAgo: '',
        artistName: '',
        venue: '',
        cityDate: '',
        tour: '',
        photo: '',
        position: '',
        more: [],
        page: 0,
        nextLabel: '',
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

/**
 * A day with several concerts, in the first ROTATE_DAYS, gets an entry every ROTATE_HOURS, each a
 * step on, from the most recent at midnight. The button still steps on in between; the next entry goes on from its own
 * page.
 */
export function rotateTimeline(
  timeline: WidgetTimelineEntry<OnThisDayWidgetProps>[],
): WidgetTimelineEntry<OnThisDayWidgetProps>[] {
  return timeline.flatMap((entry, day) => {
    const total = 1 + entry.props.more.length;
    if (total === 1 || day >= ROTATE_DAYS) return [entry];
    const { date } = entry;
    return Array.from({ length: STEPS_PER_DAY }, (_, step) => ({
      date: new Date(date.getFullYear(), date.getMonth(), date.getDate(), step * ROTATE_HOURS),
      props: { ...entry.props, page: step % total },
    }));
  });
}

// One update at a time: two at once (start and a sync) would download the same photo twice and
// could delete what the other just saved. The last one asked for runs last, so its days win.
let updating: Promise<void> = Promise.resolve();

/**
 * Gives the widget the next days: on iOS as a timeline, on Android as one snapshot that holds every
 * day (Android widgets have no timeline, see androidSnapshot.ts). Android's layout steps through a
 * day's concerts by itself, so its days aren't rotated.
 */
export function updateOnThisDayWidget(t: TFunction, now = new Date()): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return Promise.resolve();
  updating = updating.then(async () => {
    try {
      const timeline = await buildOnThisDayTimeline(now, t);
      if (Platform.OS === 'android') {
        // On Android `OnThisDayWidget` is the Glance layout's widget (OnThisDayWidget.android.tsx).
        (OnThisDayWidget as unknown as Widget<OnThisDayAndroidProps>).updateSnapshot(
          toAndroidSnapshot(timeline),
        );
      } else {
        OnThisDayWidget.updateTimeline(rotateTimeline(timeline));
      }
    } catch (error) {
      console.warn('Failed to update the On this day widget:', error);
    }
  });
  return updating;
}
