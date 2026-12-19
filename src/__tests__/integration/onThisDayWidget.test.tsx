import { Platform, PlatformColor } from 'react-native';
import { router } from 'expo-router';
import { act, waitFor } from 'expo-router/testing-library';
import i18n from '@/i18n';
import { artistTint } from '@/utils/artistTint';
import { chronicleDark, chronicleLight } from '@/utils/colors';
import type { WidgetEnvironment } from 'expo-widgets';
import * as SwiftUI from '@expo/ui/swift-ui';
import * as modifiers from '@expo/ui/swift-ui/modifiers';
import OnThisDayWidget, { type OnThisDayWidgetProps } from '@/widgets/OnThisDayWidget';
import {
  buildOnThisDayTimeline,
  TIMELINE_DAYS,
  updateOnThisDayWidget,
  WIDGET_MATCHES_PER_DAY,
  PHOTO_BATCH,
  ROTATE_DAYS,
  ROTATE_HOURS,
  rotateTimeline,
} from '@/widgets/onThisDayTimeline';
import { pruneWidgetPhotos, reportWidgetPhotos, widgetArtistArt } from '@/widgets/widgetArt';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';
import { findScreen, launchApp } from '../../../test/screen';

beforeAll(seedDatabase);

const t = i18n.t.bind(i18n);
const updateTimeline = OnThisDayWidget.updateTimeline as jest.Mock;

// Seed: Radiohead at Madison Square Garden on Mar 15, 2024 (set-1), Arctic Monkeys on Mar 28,
// 2025 (set-7). The Dashboard picks a concert within a week of the day, the closest first.
describe('the widget timeline', () => {
  const from = new Date(2026, 2, 1, 9, 30); // Mar 1, 2026, in the morning

  it('has one entry per day, from midnight on', async () => {
    const timeline = await buildOnThisDayTimeline(from, t);
    expect(timeline).toHaveLength(TIMELINE_DAYS);
    expect(timeline[0].date).toEqual(new Date(2026, 2, 1));
    expect(timeline[29].date).toEqual(new Date(2026, 2, 30));
  });

  it("shows the day's concert and opens it", async () => {
    const timeline = await buildOnThisDayTimeline(from, t);
    expect(timeline[7].props).toMatchObject({
      // A week before the date: around it, not on it.
      heading: '2 YEARS AGO THIS WEEK',
      headingShort: 'THIS WEEK',
      yearsAgo: '2 years ago',
      artistName: 'Radiohead',
      venue: 'Madison Square Garden',
      cityDate: expect.stringMatching(/^New York · .*2024/),
      tour: 'In Rainbows Tour',
      url: 'chronicles:///concert/set-1',
    });
    // A week on, the closer concert wins.
    expect(timeline[21].props).toMatchObject({
      artistName: 'Arctic Monkeys',
      heading: '1 YEAR AGO THIS WEEK',
      url: 'chronicles:///concert/set-7',
    });
  });

  it('says "on this day" on the date itself', async () => {
    // Mar 15 (day 14) is Radiohead's date.
    const timeline = await buildOnThisDayTimeline(from, t);
    expect(timeline[14].props).toMatchObject({
      artistName: 'Radiohead',
      heading: '2 YEARS AGO TODAY',
      headingShort: 'TODAY',
    });
  });

  it('names the next concert on a day without one', async () => {
    const timeline = await buildOnThisDayTimeline(from, t);
    expect(timeline[0].props).toMatchObject({
      heading: 'THIS WEEK',
      artistName: '',
      emptyTitle: 'No concert around this date',
      nextLine: 'Next: Mar 8 · Radiohead',
      url: 'chronicles:///',
    });
  });

  it('has no next concert after the last one in the timeline', async () => {
    const timeline = await buildOnThisDayTimeline(new Date(2026, 10, 20), t);
    expect(timeline[0].props).toMatchObject({ artistName: '', nextLine: '' });
  });

  it('takes its colors from the palette, light and dark', async () => {
    const [entry] = await buildOnThisDayTimeline(from, t);
    expect(entry.props.light).toEqual({
      background: chronicleLight.background,
      backgroundClear: `${chronicleLight.background}00`,
      accent: chronicleLight.accent,
      text: chronicleLight.textPrimary,
      muted: chronicleLight.textSecondary,
    });
    expect(entry.props.dark.background).toBe(chronicleDark.background);
  });

  describe("with the artist's photo", () => {
    const art = widgetArtistArt as jest.Mock;
    beforeEach(() => {
      art.mockImplementation(async (mbid: string) =>
        mbid === 'artist-1'
          ? { photo: 'file:///widgets/artist-radiohead.jpg', color: '#cc3300' }
          : { photo: '', color: '' },
      );
    });
    afterEach(() => art.mockReset().mockResolvedValue({ photo: '', color: '' }));

    it('shows the photo, in its color', async () => {
      const timeline = await buildOnThisDayTimeline(from, t);
      const radiohead = timeline[7].props;
      expect(radiohead.photo).toBe('file:///widgets/artist-radiohead.jpg');
      expect(radiohead.light.accent).toBe(artistTint('#cc3300', chronicleLight).accent);
      expect(radiohead.dark.accent).toBe(artistTint('#cc3300', chronicleDark).accent);
      // No photo: the theme accent.
      expect(timeline[21].props).toMatchObject({ photo: '' });
      expect(timeline[21].props.light.accent).toBe(chronicleLight.accent);
    });

    it('gets each photo once and keeps only the photos it shows', async () => {
      await buildOnThisDayTimeline(from, t);
      const asked = art.mock.calls.map(([mbid]) => mbid);
      expect(new Set(asked).size).toBe(asked.length);
      const shown = (pruneWidgetPhotos as jest.Mock).mock.lastCall?.[0] as Map<string, string>;
      expect(shown.get('artist-1')).toBe('file:///widgets/artist-radiohead.jpg');
      expect([...shown.values()].filter(Boolean)).toHaveLength(1);
    });

    it('reports the photos to Observe, after the pruning', async () => {
      (pruneWidgetPhotos as jest.Mock).mockClear();
      (reportWidgetPhotos as jest.Mock).mockClear();
      await buildOnThisDayTimeline(from, t);
      const reported = (reportWidgetPhotos as jest.Mock).mock.lastCall?.[0] as Map<
        string,
        { photo: string }
      >;
      expect(reported.get('artist-1')?.photo).toBe('file:///widgets/artist-radiohead.jpg');
      // After the pruning: a photo it deleted shows as gone.
      const [pruned] = (pruneWidgetPhotos as jest.Mock).mock.invocationCallOrder;
      const [report] = (reportWidgetPhotos as jest.Mock).mock.invocationCallOrder;
      expect(pruned).toBeLessThan(report);
    });
  });
});

describe('the app', () => {
  beforeEach(() => updateTimeline.mockClear());

  it('gives the widget its days when it starts', async () => {
    await launchApp();
    await waitFor(() => expect(updateTimeline).toHaveBeenCalled());
    expect(updateTimeline.mock.calls[0][0]).toHaveLength(TIMELINE_DAYS);
  });

  // Android widgets have no timeline (expo-widgets is iOS only here).
  // Android widgets have no timeline: the app gives every day at once, unrotated (the layout
  // steps through a day's concerts by itself), each from its midnight.
  it('gives the Android widget every day in one snapshot', async () => {
    const updateSnapshot = OnThisDayWidget.updateSnapshot as jest.Mock;
    updateSnapshot.mockClear();
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      await launchApp();
      await findScreen('dashboard-screen');
      await waitFor(() => expect(updateSnapshot).toHaveBeenCalled());
      expect(updateTimeline).not.toHaveBeenCalled();
      const snapshot = updateSnapshot.mock.lastCall?.[0];
      expect(snapshot.page).toBe(0);
      expect(snapshot.entries).toHaveLength(TIMELINE_DAYS);
      const first = new Date(snapshot.entries[0].start);
      expect([first.getHours(), first.getMinutes()]).toEqual([0, 0]);
      expect(snapshot.entries[1].start - snapshot.entries[0].start).toBeGreaterThanOrEqual(
        23 * 60 * 60 * 1000,
      );
      expect(snapshot.entries[0].props.page).toBe(0);
    } finally {
      platform.restore();
    }
  });

  // Start and a sync can ask at once: the second waits, so the two never save or delete the same
  // photos at the same time.
  it('runs one update at a time', async () => {
    const art = widgetArtistArt as jest.Mock;
    await updateOnThisDayWidget(t, new Date(2026, 2, 1));
    updateTimeline.mockClear();
    art.mockClear();
    await Promise.all([
      updateOnThisDayWidget(t, new Date(2026, 2, 1)),
      updateOnThisDayWidget(t, new Date(2026, 2, 1)),
    ]);
    const [firstDone, secondDone] = updateTimeline.mock.invocationCallOrder;
    const lookups = art.mock.invocationCallOrder;
    const secondStarted = lookups.find((order) => order > firstDone);
    expect(secondStarted).toBeDefined();
    expect(lookups.filter((order) => order < firstDone)).toHaveLength(lookups.length / 2);
    expect(secondDone).toBeGreaterThan(secondStarted as number);
  });

  // The widget's link: a concert opens in the Dashboard tab.
  it('opens the concert from the widget link', async () => {
    await launchApp();
    await act(async () => router.navigate('/concert/set-1'));
    const setlist = await findScreen('setlist-screen');
    expect(setlist.getByText('In Rainbows Tour')).toBeOnTheScreen();
  });
});

// Several concerts around one day: the widget shows the most recent and its button steps through the
// others, in the widget itself (iOS runs the press in the widget's runtime and keeps the props
// it returns).
describe('a day with several concerts', () => {
  const from = new Date(2026, 2, 1, 9, 30);
  const added: string[] = [];
  const addShow = (id: string, artistMbid: string, eventDate: string) => {
    added.push(id);
    getTestDatabase().exec(
      `INSERT INTO setlists (id, artistMbid, venueId, eventDate, url)
       VALUES ('${id}', '${artistMbid}', 'venue-3', '${eventDate}', 'https://example.com/${id}')`,
    );
  };
  afterEach(() => {
    for (const id of added.splice(0))
      getTestDatabase().exec(`DELETE FROM setlists WHERE id = '${id}'`);
  });

  // Mar 8, 2026 (day 7): Radiohead (set-1) on Mar 15, 2024, Daft Punk on Mar 8, 2020, The
  // Strokes on Mar 9, 2019: the most recent first.
  const addTwoMatches = () => {
    addShow('w-daft-punk', 'artist-3', '08-03-2020');
    addShow('w-strokes', 'artist-2', '09-03-2019');
  };

  it('shows the most recent first and keeps the others, in the Dashboard order', async () => {
    addTwoMatches();
    const { props } = (await buildOnThisDayTimeline(from, t))[7];
    expect(props).toMatchObject({
      artistName: 'Radiohead',
      position: '1 of 3',
      page: 0,
      url: 'chronicles:///concert/set-1',
      nextLabel: 'Next show around this date',
    });
    expect(props.more.map((m) => [m.artistName, m.position, m.heading, m.url])).toEqual([
      ['Daft Punk', '2 of 3', '6 YEARS AGO TODAY', 'chronicles:///concert/w-daft-punk'],
      ['The Strokes', '3 of 3', '7 YEARS AGO THIS WEEK', 'chronicles:///concert/w-strokes'],
    ]);
  });

  // The widget moves on by itself: an entry every few hours on that day, from midnight.
  it(`steps to the next concert every ${ROTATE_HOURS} hours`, async () => {
    addTwoMatches();
    const days = await buildOnThisDayTimeline(from, t);
    const rotated = rotateTimeline(days);
    // Mar 5 (day 4): Daft Punk (Mar 8, 2020) and The Strokes (Mar 9, 2019).
    expect(days[4].props.position).toBe('1 of 2');
    const day = rotated.filter(({ date }) => date.getMonth() === 2 && date.getDate() === 5);
    // Local time, as the widget's clock: on a day the clocks change, 02:00 may be 03:00.
    expect(day.map(({ date }) => date)).toEqual(
      Array.from(
        { length: 24 / ROTATE_HOURS },
        (_, step) => new Date(2026, 2, 5, step * ROTATE_HOURS),
      ),
    );
    expect(day.map(({ props }) => props.page)).toEqual([0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
    // Only the first days move on: the timeline stays small. The others keep one entry, unchanged.
    const rotating = days.slice(0, ROTATE_DAYS).filter(({ props }) => props.more.length > 0).length;
    expect(rotating).toBeGreaterThan(0);
    expect(days.slice(ROTATE_DAYS).some(({ props }) => props.more.length > 0)).toBe(true);
    for (const entry of days.slice(ROTATE_DAYS)) expect(rotated).toContainEqual(entry);
    expect(rotated).toHaveLength(days.length + rotating * (24 / ROTATE_HOURS - 1));
  });

  it('gives the widget the steps', async () => {
    addTwoMatches();
    updateTimeline.mockClear();
    await updateOnThisDayWidget(t, from);
    expect(updateTimeline.mock.lastCall?.[0]).toEqual(
      rotateTimeline(await buildOnThisDayTimeline(from, t)),
    );
  });

  it('has no position and nothing more on a day with one concert', async () => {
    const { props } = (await buildOnThisDayTimeline(from, t))[7];
    expect(props).toMatchObject({ artistName: 'Radiohead', position: '', more: [] });
  });

  it(`keeps at most ${WIDGET_MATCHES_PER_DAY} concerts a day`, async () => {
    for (let year = 2010; year < 2016; year++) addShow(`w-${year}`, 'artist-5', `08-03-${year}`);
    const { props } = (await buildOnThisDayTimeline(from, t))[7];
    expect(props.more).toHaveLength(WIDGET_MATCHES_PER_DAY - 1);
    expect(props.position).toBe(`1 of ${WIDGET_MATCHES_PER_DAY}`);
  });

  // The layout as the widget runtime runs it: its source, with @expo/ui and a JSX factory
  // that builds plain elements (expo-widgets' bundle/index.ts does the same).
  type Node = { type?: unknown; props?: Record<string, unknown> };
  const element = (type: unknown, { key, ...props }: Record<string, unknown>) => ({
    type,
    key,
    props,
  });
  const scope = Object.fromEntries(
    Object.entries({
      ...SwiftUI,
      ...modifiers,
      PlatformColor,
      _jsx: element,
      _jsxs: element,
    }).filter(([name]) => /^[A-Za-z_$][\w$]*$/.test(name)),
  );
  const source = (OnThisDayWidget as unknown as { layout: string }).layout;
  // Runs the widget's source, as its runtime does.
  const onThisDayLayout = new Function(...Object.keys(scope), `return (${source});`)(
    ...Object.values(scope),
  ) as (props: OnThisDayWidgetProps, environment: WidgetEnvironment) => unknown;
  // Every element in the layout's tree, without rendering it (as the widget runtime walks it).
  const elements = (node: unknown): Node[] => {
    if (Array.isArray(node)) return node.flatMap(elements);
    if (!node || typeof node !== 'object' || !('props' in node)) return [];
    const element = node as Node;
    return [element, ...elements(element.props?.children)];
  };
  const texts = (tree: unknown) =>
    elements(tree)
      .map((e) => e.props?.children)
      .filter((c): c is string => typeof c === 'string');
  const environment = (widgetFamily: string) =>
    ({ widgetFamily, colorScheme: 'light' }) as unknown as WidgetEnvironment;
  const press = (tree: unknown) => {
    const button = elements(tree).find((e) => e.props?.target === 'next-match');
    return (button?.props?.onPress as () => unknown)();
  };

  // Each size has a layout with the artist's photo and one without.
  const withPhoto = (props: OnThisDayWidgetProps): OnThisDayWidgetProps => ({
    ...props,
    photo: 'file:///widgets/a.jpg',
    more: props.more.map((m) => ({ ...m, photo: 'file:///widgets/b.jpg' })),
  });

  it.each([
    ['systemSmall', false],
    ['systemMedium', false],
    ['systemSmall', true],
    ['systemMedium', true],
  ])('steps to the next concert and back to the first (%s, photo: %s)', async (family, photo) => {
    addTwoMatches();
    const day = (await buildOnThisDayTimeline(from, t))[7].props;
    const props = photo ? withPhoto(day) : day;
    const first = onThisDayLayout(props, environment(family as string));
    expect(texts(first)).toEqual(expect.arrayContaining(['Radiohead', '1 of 3']));
    expect(press(first)).toEqual({ page: 1 });

    const second = onThisDayLayout({ ...props, page: 1 }, environment(family as string));
    expect(texts(second)).toEqual(expect.arrayContaining(['Daft Punk', '2 of 3']));
    expect(texts(second)).not.toContain('Radiohead');
    // A tap anywhere else opens the concert on show.
    expect(JSON.stringify(second)).toContain('chronicles:///concert/w-daft-punk');
    expect(JSON.stringify(second)).not.toContain('chronicles:///concert/set-1');
    if (photo) expect(JSON.stringify(second)).toContain('file:///widgets/b.jpg');

    const last = onThisDayLayout({ ...props, page: 2 }, environment(family as string));
    expect(press(last)).toEqual({ page: 0 });
  });

  it('takes the colors of the concert on show, light and dark', async () => {
    addTwoMatches();
    const day = (await buildOnThisDayTimeline(from, t))[7].props;
    const tinted = (background: string) => ({ ...day.light, background });
    const props = {
      ...day,
      light: tinted('#aaaaaa'),
      dark: tinted('#bbbbbb'),
      more: day.more.map((m, i) => ({
        ...m,
        light: tinted(`#11111${i}`),
        dark: tinted(`#22222${i}`),
      })),
      page: 1,
    };
    for (const [scheme, color] of [
      ['light', '#111110'],
      ['dark', '#222220'],
    ]) {
      const tree = JSON.stringify(
        onThisDayLayout(props, { widgetFamily: 'systemMedium', colorScheme: scheme } as never),
      );
      expect(tree).toContain(color);
      expect(tree).not.toContain(scheme === 'light' ? '#aaaaaa' : '#bbbbbb');
    }
  });

  // The tinted and clear home screens draw every shape in one color: a full photo, a fade or a
  // chip's background turns into a white block there.
  it.each(['systemSmall', 'systemMedium'])(
    'keeps the photo as a grey picture on the tinted home screen (%s)',
    async (family) => {
      addTwoMatches();
      const props = withPhoto((await buildOnThisDayTimeline(from, t))[7].props);
      const tintedTree = onThisDayLayout(props, {
        widgetFamily: family,
        colorScheme: 'dark',
        widgetRenderingMode: 'accented',
      } as never);
      const tinted = JSON.stringify(tintedTree);
      // The photo keeps its picture, grey and dimmed, so the text over it reads.
      const photo = elements(tintedTree).find((e) => e.props?.uiImage === props.photo);
      expect(photo?.props?.modifiers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ renderingMode: 'desaturated' }),
          expect.objectContaining({ $type: 'opacity', value: 0.5 }),
        ]),
      );
      const fullColor = JSON.stringify(
        onThisDayLayout(props, {
          widgetFamily: family,
          colorScheme: 'dark',
          widgetRenderingMode: 'fullColor',
        } as never),
      );
      // No fade and no chip backgrounds: both would cover the photo and the text.
      expect(tinted).not.toContain('linearGradient');
      expect(tinted).not.toContain('"$type":"background"');
      // The full-color home screen keeps them, and the photo at full strength.
      expect(fullColor).toContain('"$type":"background"');
      if (family === 'systemSmall') expect(fullColor).toContain('linearGradient');
      expect(fullColor).not.toContain('"$type":"opacity"');
    },
  );

  it('shows the last concert when the stored page is past the end', async () => {
    addTwoMatches();
    const { props } = (await buildOnThisDayTimeline(from, t))[7];
    const tree = onThisDayLayout({ ...props, page: 9 }, environment('systemMedium'));
    expect(texts(tree)).toEqual(expect.arrayContaining(['The Strokes', '3 of 3']));
    expect(press(tree)).toEqual({ page: 0 });
  });

  it('tells VoiceOver what the button does and where it is', async () => {
    addTwoMatches();
    const { props } = (await buildOnThisDayTimeline(from, t))[7];
    const tree = JSON.stringify(onThisDayLayout(props, environment('systemSmall')));
    expect(tree).toContain('Next show around this date, 1 of 3');
  });

  it(`looks up at most ${PHOTO_BATCH} photos at once`, async () => {
    const art = widgetArtistArt as jest.Mock;
    // Ten artists, one a day from Mar 8 to Mar 17, 2019.
    for (let i = 0; i < 10; i++) {
      getTestDatabase().exec(
        `INSERT OR REPLACE INTO artists (mbid, name, url) VALUES ('wa-${i}', 'Band ${i}', 'https://example.com/wa-${i}')`,
      );
      addShow(`wa-show-${i}`, `wa-${i}`, `${String(8 + i).padStart(2, '0')}-03-2019`);
    }
    let running = 0;
    let most = 0;
    art.mockImplementation(async () => {
      running++;
      most = Math.max(most, running);
      // One step later: a batch starts all its lookups before any ends.
      await Promise.resolve();
      running--;
      return { photo: '', color: '' };
    });
    try {
      art.mockClear();
      await buildOnThisDayTimeline(from, t);
      // Every artist still gets its photo, a batch at a time.
      const asked = art.mock.calls.map(([mbid]) => mbid);
      for (let i = 0; i < 10; i++) expect(asked).toContain(`wa-${i}`);
      expect(most).toBe(PHOTO_BATCH);
    } finally {
      art.mockReset().mockResolvedValue({ photo: '', color: '' });
      // The shows first: they point at the artists.
      getTestDatabase().exec(`DELETE FROM setlists WHERE id LIKE 'wa-show-%'`);
      getTestDatabase().exec(`DELETE FROM artists WHERE mbid LIKE 'wa-%'`);
    }
  });

  it('has no button on a day with one concert', async () => {
    const { props } = (await buildOnThisDayTimeline(from, t))[7];
    const tree = onThisDayLayout(props, environment('systemMedium'));
    expect(elements(tree).some((e) => e.props?.target === 'next-match')).toBe(false);
  });

  // The app gives the widget new days and the new layout on the same start; until then the
  // widget can hold days saved before the button existed.
  it.each([false, true])(
    'keeps the short heading on a day saved before each concert had its own (photo: %s)',
    async (photo) => {
      addTwoMatches();
      const day = (await buildOnThisDayTimeline(from, t))[7].props;
      const props = photo ? withPhoto(day) : day;
      const older = {
        ...props,
        more: props.more.map((m) => ({ ...m, headingShort: undefined as unknown as string })),
        page: 1,
      };
      const tree = onThisDayLayout(older, environment('systemSmall'));
      expect(texts(tree)).toEqual(expect.arrayContaining(['Daft Punk', props.headingShort]));
    },
  );

  it('shows a day saved before the button existed', async () => {
    const { props } = (await buildOnThisDayTimeline(from, t))[7];
    const { more, page, position, nextLabel, ...older } = props;
    void [more, page, position, nextLabel];
    const tree = onThisDayLayout(older as typeof props, environment('systemMedium'));
    expect(texts(tree)).toContain('Radiohead');
    expect(elements(tree).some((e) => e.props?.target === 'next-match')).toBe(false);
  });
});
