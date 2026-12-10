import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, Alert, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import { formatDate } from '@/utils/date';
import type { SortOption } from '@/utils/sort';
import { useListSort } from '@/settings/listSort';
import { sortByOption } from '@/utils/sort';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import ListSkeleton from '@/components/skeletons/ListSkeleton';
import ListScreenHeader from '@/components/ListScreenHeader';
import { SortToolbar, TabScrollView, type SortChoice } from '@/components/ui';
import { Space } from '@/utils/spacing';
import { Radius } from '@/utils/radius';
import { Haptic } from '@/utils/haptics';
import PlaceSortPills from '@/components/venues/PlaceSortPills';
import { useLargeTitleOptions } from '@/utils/largeTitle';
import { scrollViewToTop, useScrollViewTop } from '@/utils/scrollListToTop';
import { sortMenuInHeader } from '@/utils/sortMenuInHeader';
import { useTabletLayout } from '@/utils/tablet';
import { useSyncContext } from '@/contexts/SyncContext';

interface ContinentWithStats {
  name: string;
  countryCount: number;
  cityCount: number;
  venueCount: number;
  lastConcertDate?: string;
  countries: string[];
}

export default function ContinentsScreen() {
  const colors = useChronicleColors();
  const { t } = useTranslation();
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: Space.s12,
      paddingHorizontal: Space.edge,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    leftContent: {
      flex: 1,
      marginRight: Space.s12,
    },
    name: {
      ...Type.headline,
      color: colors.textPrimary,
    },
    subtitle: {
      ...Type.subheadline,
      color: colors.textSecondary,
    },
    meta: {
      ...Type.subheadline,
      color: colors.textMuted,
    },
    rightContent: {
      alignItems: 'center',
      minWidth: 44,
    },
    countNumber: {
      ...Type.title3,
      color: colors.accent,
    },
    countLabel: {
      ...Type.footnote,
      color: colors.textMuted,
    },
    emptyState: {
      alignItems: 'center',
      paddingVertical: Space.s64,
      paddingHorizontal: Space.edge,
    },
    emptyStateText: {
      ...Type.body,
      color: colors.textSecondary,
      textAlign: 'center',
      marginBottom: Space.s20,
    },
    refreshButton: {
      borderRadius: Radius.full,
      paddingHorizontal: Space.s20,
      paddingVertical: Space.s12,
      backgroundColor: colors.accentSoft,
      borderWidth: 1,
      borderColor: colors.accent,
    },
    refreshButtonText: {
      ...Type.footnote,
      color: colors.accent,
    },
    // Under the native large title: the title's own inset, as in the tabs' lists.
    largeTitleSubtitle: {
      ...Type.subheadline,
      color: colors.textSecondary,
      paddingHorizontal: Space.edge,
      paddingBottom: Space.s4,
    },
  });

  const router = useRouter();
  const { isTablet } = useTabletLayout();
  // Phone: the native large title and back button, like the Venues list it opens from, with
  // the order in a Sort By menu on an iPhone. The iPad keeps its own header and the pills.
  const nativeHeader = !isTablet;
  const nativeSort = sortMenuInHeader(nativeHeader);
  const largeTitle = useLargeTitleOptions(t('geo.continentsTitle'));
  const listTop = useScrollViewTop();
  const [rawContinents, setRawContinents] = useState<ContinentWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortOption, setSortOption] = useListSort('continents', 'recent');
  // The order (pills, or the Sort By menu) sits above the list, so a new one starts at the top.
  const listRef = useRef<ScrollViewInstance>(null);

  const continents = sortByOption(rawContinents, sortOption, undefined, (c) => c.venueCount);

  // Load again when a sync ends, also when the sync ran from another tab.
  const { lastSyncTimestamp } = useSyncContext();
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const continentsWithStats = await dbOperations.getContinentsWithStats();
        if (!cancelled) {
          setRawContinents(continentsWithStats);
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to load continents:', error);
        if (!cancelled) {
          Alert.alert(t('common.error'), t('geo.failedToLoadContinents'));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lastSyncTimestamp, t]);

  const handleSortChange = (newSortOption: SortOption) => {
    // The pills tick here; iOS ticks on a pick from the Sort By menu by itself.
    if (!nativeSort && newSortOption !== sortOption) Haptic.selection();
    setSortOption(newSortOption);
    scrollViewToTop(listRef.current, listTop.top.current);
  };

  const handleContinentPress = (continent: ContinentWithStats) => {
    router.push({
      pathname: '/(venues)/continent-detail',
      params: {
        continentName: continent.name,
      },
    });
  };

  // The empty state's Refresh button.
  const reloadContinents = async () => {
    try {
      const continentsWithStats = await dbOperations.getContinentsWithStats();
      setRawContinents(continentsWithStats);
    } catch (error) {
      console.error('Failed to load continents:', error);
      Alert.alert(t('common.error'), t('geo.failedToLoadContinents'));
    }
  };

  const sortOptions: { value: SortOption; label: string }[] = [
    { value: 'recent', label: t('sort.mostRecent') },
    { value: 'top', label: t('sort.top') },
  ];

  const getContinentRow = (continent: ContinentWithStats) => (
    <Pressable
      key={continent.name}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
      testID={`continent-${continent.name}`}
      onPress={() => handleContinentPress(continent)}
      accessibilityRole="button"
      accessibilityLabel={`${continent.name}, ${t('common.country', { count: continent.countryCount })}, ${t('common.city', { count: continent.cityCount })}, ${t('common.venue', { count: continent.venueCount })}`}
    >
      <View style={styles.leftContent}>
        <Text style={styles.name}>{continent.name}</Text>
        <Text style={styles.subtitle}>
          {t('common.country', { count: continent.countryCount })}
          {' · '}
          {t('common.city', { count: continent.cityCount })}
        </Text>
        {continent.lastConcertDate && (
          <Text style={styles.meta}>
            {t('common.lastShow', { date: formatDate(continent.lastConcertDate) })}
          </Text>
        )}
        {continent.countries.length > 0 && (
          <Text style={styles.meta}>
            {continent.countries.slice(0, 3).join(', ')}
            {continent.countries.length > 3 &&
              ` ${t('common.moreCount', { count: continent.countries.length - 3 })}`}
          </Text>
        )}
      </View>
      <View style={styles.rightContent}>
        <Text style={styles.countNumber}>{continent.venueCount}</Text>
        <Text style={styles.countLabel}>
          {t('geo.venuesLabel', { count: continent.venueCount })}
        </Text>
      </View>
    </Pressable>
  );

  const sortChoices: SortChoice[] = [
    { option: 'recent', label: t('sort.mostRecent') },
    { option: 'top', label: t('sort.mostVenues') },
  ];

  // Also while the list loads, so the title and buttons don't pop in when it arrives. Header
  // options outlive the branch that set them (an iPad window can grow past the phone width), so
  // each branch sets them.
  const bar = nativeHeader ? (
    <>
      <Stack.Screen options={largeTitle} />
      {nativeSort && (
        <SortToolbar choices={sortChoices} selected={sortOption} onSelect={handleSortChange} />
      )}
    </>
  ) : (
    <Stack.Screen options={{ headerShown: false }} />
  );

  if (loading) {
    return (
      <>
        {bar}
        <ListSkeleton variant="sort" underLargeTitle={nativeHeader} />
      </>
    );
  }

  const subtitle =
    sortOption === 'top'
      ? t('geo.continentsSubtitleSorted', { count: continents.length })
      : t('geo.continentsSubtitle', { count: continents.length });

  // Sort pills
  const pills = !nativeSort && (
    <PlaceSortPills options={sortOptions} selected={sortOption} onSelect={handleSortChange} />
  );

  return (
    <SafeAreaView
      edges={nativeHeader ? ['left', 'right'] : ['top', 'left', 'right']}
      style={styles.container}
      testID="continents-screen"
    >
      {bar}
      {!nativeHeader && (
        <>
          {/* Inline header */}
          <ListScreenHeader title={t('geo.continentsTitle')} subtitle={subtitle} />
          {pills}
        </>
      )}

      <TabScrollView
        ref={listRef}
        showsVerticalScrollIndicator={false}
        // Under the native large title: see useLargeTitleOptions and useScrollViewTop.
        contentInsetAdjustmentBehavior={nativeHeader ? 'automatic' : undefined}
        scrollToOverflowEnabled={nativeHeader}
        onScroll={nativeHeader ? listTop.onScroll : undefined}
      >
        {/* Android's pills scroll with the list, as in the tabs' lists. */}
        {nativeHeader && (
          <>
            <Text style={styles.largeTitleSubtitle}>{subtitle}</Text>
            {pills}
          </>
        )}
        {continents.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyStateText}>{t('geo.noContinentsFound')}</Text>
            <Pressable
              style={({ pressed }) => [styles.refreshButton, { opacity: pressed ? 0.7 : 1 }]}
              onPress={reloadContinents}
              accessibilityRole="button"
            >
              <Text style={styles.refreshButtonText}>{t('common.refresh')}</Text>
            </Pressable>
          </View>
        ) : (
          continents.map(getContinentRow)
        )}
      </TabScrollView>
    </SafeAreaView>
  );
}
