import type { WidgetTimelineEntry } from 'expo-widgets';

/**
 * What an Android widget gets: Android widgets have no timeline (only one snapshot of props), so
 * the app hands over every entry at once and the layout shows the last one that has started.
 * Android redraws the widget every hour (plugins/withWidgetRefresh.js), so it moves on with the
 * app closed. `page` counts presses of the widget's button; the layout takes it modulo the day's
 * concerts.
 * Only strings, numbers and lists of them, as on iOS: `start` is the entry's time in ms.
 */
export type AndroidWidgetSnapshot<Props extends object> = {
  entries: { start: number; props: Props }[];
  page: number;
};

export function toAndroidSnapshot<Props extends object>(
  timeline: WidgetTimelineEntry<Props>[],
): AndroidWidgetSnapshot<Props> {
  return {
    entries: timeline.map(({ date, props }) => ({ start: date.getTime(), props })),
    page: 0,
  };
}
