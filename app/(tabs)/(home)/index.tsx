import { useState, useEffect, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Stack } from 'expo-router';
import { dbOperations } from '@/database/operations';
import { syncConcertData, getStoredUsername, setStoredUsername } from '@/services/syncService';
import { useChronicleColors } from '@/utils/colors';
import { useSyncContext } from '@/contexts/SyncContext';
import DashboardSkeleton from '@/components/skeletons/DashboardSkeleton';
import { TabScrollView, EmptyState } from '@/components/ui';
import { useTabletLayout } from '@/utils/tablet';
import OnThisDayPager from '@/components/dashboard/OnThisDayPager';
import PhoneTopBar, { DashboardSummary } from '@/components/dashboard/PhoneTopBar';
import DashboardToolbar from '@/components/dashboard/DashboardToolbar';
import { useLargeTitleOptions } from '@/utils/largeTitle';
import { Space } from '@/utils/spacing';
import TabletDetailPanel from '@/components/dashboard/TabletDetailPanel';
import PaneWithSetlist from '@/components/panes/PaneWithSetlist';
import { OpenConcertInPanel } from '@/components/dashboard/useOpenConcert';
import TabletTopBar from '@/components/dashboard/TabletTopBar';
import TabletYearGrid from '@/components/dashboard/TabletYearGrid';
import { YearTimeline } from '@/components/dashboard/YearSection';
import {
  groupMilestonesByYear,
  groupMonthlyByYear,
  indexSummariesByYear,
} from '@/components/dashboard/yearData';
import type {
  DashboardStats,
  InsightStats,
  MonthlyRow,
  OnThisDayConcert,
  OnThisDayMatch,
  YearConcerts,
  YearEnds,
  YearSummary,
} from '@/components/dashboard/types';
import { loadShowOnThisDayCard, useShowOnThisDayCard } from '@/settings/onThisDayCard';
import { APP_NAME } from '@/utils/appName';
import { Haptic } from '@/utils/haptics';
import { useScreenReady } from '@/utils/useScreenReady';

const emptyStats: DashboardStats = {
  totalConcerts: 0,
  totalArtists: 0,
  totalVenues: 0,
  totalCountries: 0,
  topArtist: null,
  topVenue: null,
  firstConcert: null,
  lastConcert: null,
  concertsByYear: [],
};

export default function DashboardScreen() {
  const colors = useChronicleColors();
  const { t } = useTranslation();
  const { isTablet } = useTabletLayout();
  // Phone: the app's name as the native large title, which collapses as the timeline scrolls.
  // The iPad and the empty state keep their own top bar; header options outlive the branch
  // that set them, so each branch sets them.
  const largeTitle = useLargeTitleOptions(APP_NAME);
  const noLargeTitle = <Stack.Screen options={{ headerShown: false }} />;
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    emptyContent: { flexGrow: 1 },
    // Under the native large title: the title's own inset, a little air before the cards.
    summary: {
      paddingHorizontal: Space.edge,
      paddingBottom: Space.s8,
    },
    // ── Tablet body ───────────────────────────────────────────────────────
    tabletBody: {
      flex: 1,
      flexDirection: 'row',
    },
    // The detail panel takes half the row, next to the year grid, as it did on its own.
    tabletPanel: { flex: 1 },
  });

  const { lastSyncTimestamp, notifySyncComplete } = useSyncContext();
  const [stats, setStats] = useState<DashboardStats>(emptyStats);
  const [monthlyData, setMonthlyData] = useState<MonthlyRow[]>([]);
  const [yearSummaries, setYearSummaries] = useState<YearSummary[]>([]);
  const [insightStats, setInsightStats] = useState<InsightStats | null>(null);
  const [yearEndsByYear, setYearEndsByYear] = useState<Record<string, YearEnds>>({});
  const [onThisDay, setOnThisDay] = useState<OnThisDayMatch[]>([]);
  const [panelOnThisDay, setPanelOnThisDay] = useState<OnThisDayConcert>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  useScreenReady(!loading);
  const [refreshing, setRefreshing] = useState(false);
  const usernameRef = useRef('');
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  // Wide layout: the concert the detail panel shows instead of the year (#406).
  const [panelConcertId, setPanelConcertId] = useState<string | null>(null);
  const showOnThisDayCard = useShowOnThisDayCard();

  // `isCancelled` lets an effect drop a stale result once its cleanup has run.
  const loadDashboard = async (isCancelled: () => boolean = () => false) => {
    try {
      const [dashStats, fetchedAt, onThisDayResult, monthly, summaries, insights, yearEnds] =
        await Promise.all([
          dbOperations.getDashboardStats(),
          dbOperations.getLastFetchedAt(),
          dbOperations.getOnThisDayConcerts(),
          dbOperations.getConcertsByYearMonth(),
          dbOperations.getYearSummaries(),
          dbOperations.getInsightStats(),
          dbOperations.getYearEndConcerts(),
          // Read with the data, so the card doesn't flash in when it's off.
          loadShowOnThisDayCard(),
        ]);
      if (isCancelled()) return;
      setStats(dashStats);
      setMonthlyData(monthly);
      setYearSummaries(summaries);
      setOnThisDay(onThisDayResult);
      setInsightStats(insights);
      setYearEndsByYear(yearEnds);
      setLastSyncedAt(fetchedAt);
      // Default to the most recent year on first load
      const sorted = [...dashStats.concertsByYear].sort((a, b) => Number(b.year) - Number(a.year));
      setSelectedYear((prev) => prev ?? sorted[0]?.year ?? null);
      setLoading(false);
    } catch (error) {
      console.error('Failed to load dashboard:', error);
      if (!isCancelled()) setLoading(false);
    }
  };

  // react-doctor-disable-next-line react-doctor/no-set-state-after-await-in-effect -- loadDashboard checks isCancelled() before every state update
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const stored = await getStoredUsername();
      if (cancelled) return;
      if (stored) usernameRef.current = stored;
      await loadDashboard(() => cancelled);
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [lastSyncTimestamp]);

  const [yearConcerts, setYearConcerts] = useState<YearConcerts>([]);

  // Load panel OTD and year concerts whenever selected year changes (tablet only)
  useEffect(() => {
    if (!isTablet || !selectedYear) return;
    let cancelled = false;
    void dbOperations.getOnThisDayConcertForYear(selectedYear).then((concert) => {
      if (!cancelled) setPanelOnThisDay(concert);
    });
    void dbOperations.getSetlistsByYear(selectedYear).then((concerts) => {
      if (!cancelled) setYearConcerts(concerts);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedYear, isTablet]);

  const handleSync = async () => {
    const trimmed = usernameRef.current.trim();
    if (!trimmed) {
      Alert.alert(t('dashboard.usernameRequired'), t('dashboard.usernameRequiredMessage'));
      return;
    }
    await setStoredUsername(trimmed);
    const result = await syncConcertData(trimmed);
    if (result.success) {
      Haptic.success();
      notifySyncComplete();
      await loadDashboard();
      if (result.newConcerts > 0) {
        Alert.alert(
          t('dashboard.syncComplete'),
          t('dashboard.syncCompleteMessage', { count: result.newConcerts }),
        );
      } else if (result.pagesProcessed > 0) {
        Alert.alert(t('dashboard.upToDate'), t('dashboard.upToDateMessage'));
      }
    } else {
      Haptic.failure();
      Alert.alert(t('dashboard.syncFailed'), result.error ?? t('common.unknownError'));
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    // No try/finally: the React Compiler cannot compile it, so reset on both paths.
    try {
      await handleSync();
    } catch (error) {
      setRefreshing(false);
      throw error;
    }
    setRefreshing(false);
  };

  const selectYear = (year: string) => {
    setSelectedYear(year);
    setPanelConcertId(null);
  };

  if (loading) {
    if (isTablet) {
      return (
        <>
          {noLargeTitle}
          <DashboardSkeleton />
        </>
      );
    }
    return (
      <>
        <Stack.Screen options={largeTitle} />
        <DashboardSkeleton underLargeTitle />
      </>
    );
  }

  // No concerts synced yet
  if (stats.totalConcerts === 0) {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={styles.container}
        testID="dashboard-screen"
      >
        {noLargeTitle}
        <PhoneTopBar />
        {/* Pull to refresh syncs here too: the top bar has no sync button. */}
        <ScrollView
          testID="dashboard-empty-scroll"
          contentContainerStyle={styles.emptyContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <EmptyState
            icon={{ sf: 'music.note', md: 'musical-note-outline' }}
            title={t('dashboard.emptyTitle')}
            body={t('dashboard.emptyBody')}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Build lookups
  const monthlyByYear = groupMonthlyByYear(monthlyData);
  const summaryByYear = indexSummariesByYear(yearSummaries);
  const milestonesByYear = groupMilestonesByYear(insightStats?.milestones ?? []);
  const yearsSorted = [...stats.concertsByYear].sort((a, b) => Number(b.year) - Number(a.year));
  const totals = {
    concerts: stats.totalConcerts,
    artists: stats.totalArtists,
    countries: stats.totalCountries,
  };
  // ── Tablet: derived data for selected year ─────────────────────────────────

  const selectedYearStr = selectedYear ?? yearsSorted[0]?.year?.toString() ?? '';

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView
      edges={isTablet ? ['top', 'left', 'right'] : ['left', 'right']}
      style={styles.container}
      testID="dashboard-screen"
    >
      {isTablet ? (
        /* ── Tablet layout ──────────────────────────────────────────────────── */
        <OpenConcertInPanel.Provider value={setPanelConcertId}>
          {noLargeTitle}
          {/* Two-section top bar */}
          {/* The iPad's top bar has room for one card: the most recent match. */}
          <TabletTopBar
            totals={totals}
            onThisDay={showOnThisDayCard ? (onThisDay[0] ?? null) : null}
          />
          {/* Two-column body */}
          <View style={styles.tabletBody}>
            {/* Left: year grid */}
            <TabletYearGrid
              years={yearsSorted}
              selectedYear={selectedYearStr}
              onSelectYear={selectYear}
              refreshing={refreshing}
              onRefresh={onRefresh}
            />
            {/* Right: year detail panel, or the concert opened from it */}
            <View style={styles.tabletPanel}>
              <PaneWithSetlist concertId={panelConcertId} onBack={() => setPanelConcertId(null)}>
                <TabletDetailPanel
                  yearStr={selectedYearStr}
                  stats={stats}
                  onThisDay={onThisDay}
                  panelOnThisDay={panelOnThisDay}
                  yearConcerts={yearConcerts}
                  summary={summaryByYear[selectedYearStr]}
                  monthly={monthlyByYear[selectedYearStr]}
                  yearMilestones={milestonesByYear[selectedYearStr] ?? []}
                />
              </PaneWithSetlist>
            </View>
          </View>
        </OpenConcertInPanel.Provider>
      ) : (
        /* ── Phone layout ────────────────────────────────────────────────────── */
        <>
          <Stack.Screen options={largeTitle} />
          <DashboardToolbar />
          <TabScrollView
            testID="dashboard-scroll"
            contentInsetAdjustmentBehavior="automatic"
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          >
            <DashboardSummary totals={totals} lastSyncedAt={lastSyncedAt} style={styles.summary} />
            {onThisDay.length > 0 && showOnThisDayCard && <OnThisDayPager concerts={onThisDay} />}
            <YearTimeline
              onThisDay={onThisDay}
              yearsSorted={yearsSorted}
              summaryByYear={summaryByYear}
              monthlyByYear={monthlyByYear}
              milestonesByYear={milestonesByYear}
              yearEndsByYear={yearEndsByYear}
            />
          </TabScrollView>
        </>
      )}
    </SafeAreaView>
  );
}
