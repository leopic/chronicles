import { Platform } from 'react-native';
import { router } from 'expo-router';
import { act, waitFor } from 'expo-router/testing-library';
import i18n from '@/i18n';
import { chronicleDark, chronicleLight } from '@/utils/colors';
import OnThisDayWidget from '@/widgets/OnThisDayWidget';
import { buildOnThisDayTimeline, TIMELINE_DAYS } from '@/widgets/onThisDayTimeline';
import { seedDatabase } from '../../../test/database';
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
      heading: 'ON THIS DAY · 2 YEARS AGO',
      headingShort: 'ON THIS DAY',
      yearsAgo: '2 years ago',
      artistName: 'Radiohead',
      detail: expect.stringMatching(/^Madison Square Garden · .*2024/),
      url: 'chronicles:///concert/set-1',
    });
    // A week on, the closer concert wins.
    expect(timeline[21].props).toMatchObject({
      artistName: 'Arctic Monkeys',
      heading: 'ON THIS DAY · 1 YEAR AGO',
      url: 'chronicles:///concert/set-7',
    });
  });

  it('names the next concert on a day without one', async () => {
    const timeline = await buildOnThisDayTimeline(from, t);
    expect(timeline[0].props).toMatchObject({
      heading: 'ON THIS DAY',
      artistName: '',
      emptyTitle: 'No concert on this day',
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
      accent: chronicleLight.accent,
      text: chronicleLight.textPrimary,
      muted: chronicleLight.textSecondary,
    });
    expect(entry.props.dark.background).toBe(chronicleDark.background);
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
  it('leaves the widget alone on Android', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      await launchApp();
      await findScreen('dashboard-screen');
      expect(updateTimeline).not.toHaveBeenCalled();
    } finally {
      platform.restore();
    }
  });

  // The widget's link: a concert opens in the Dashboard tab.
  it('opens the concert from the widget link', async () => {
    await launchApp();
    await act(async () => router.navigate('/concert/set-1'));
    const setlist = await findScreen('setlist-screen');
    expect(setlist.getByText('In Rainbows Tour')).toBeOnTheScreen();
  });
});
