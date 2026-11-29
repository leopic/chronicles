import React, { useState, useEffect, useRef } from 'react';
import { Text, StyleSheet, Alert, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import CountryList from '@/components/CountryList';
import type { SortOption } from '@/utils/sort';
import { sortByOption } from '@/utils/sort';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import ListSkeleton from '@/components/skeletons/ListSkeleton';
import ListScreenHeader from '@/components/ListScreenHeader';
import { Space } from '@/utils/spacing';
import { Haptic } from '@/utils/haptics';
import PlaceSortPills from '@/components/venues/PlaceSortPills';
import { SortToolbar, type SortChoice } from '@/components/ui';
import { useLargeTitleOptions } from '@/utils/largeTitle';
import { scrollViewToTop, useScrollViewTop } from '@/utils/scrollListToTop';
import { sortMenuInHeader } from '@/utils/sortMenuInHeader';
import { useTabletLayout } from '@/utils/tablet';

interface CountryWithStats {
  name: string;
  cityCount: number;
  venueCount: number;
  lastConcertDate?: string;
  cities: string[];
}

export default function CountriesScreen() {
  const colors = useChronicleColors();
  const { t } = useTranslation();
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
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
  const largeTitle = useLargeTitleOptions(t('geo.countriesTitle'));
  const listTop = useScrollViewTop();
  const [rawCountries, setRawCountries] = useState<CountryWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortOption, setSortOption] = useState<SortOption>('alphabetical');
  // The order (pills, or the Sort By menu) sits above the list, so a new one starts at the top.
  const listRef = useRef<ScrollViewInstance>(null);

  const countries = sortByOption(rawCountries, sortOption, undefined, (c) => c.venueCount);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const countriesWithStats = await dbOperations.getCountriesWithStats();
        if (!cancelled) {
          setRawCountries(countriesWithStats);
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to load countries:', error);
        if (!cancelled) {
          Alert.alert(t('common.error'), t('geo.failedToLoadCountries'));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  const handleSortChange = (newSortOption: SortOption) => {
    // The pills tick here; iOS ticks on a pick from the Sort By menu by itself.
    if (!nativeSort && newSortOption !== sortOption) Haptic.selection();
    setSortOption(newSortOption);
    scrollViewToTop(listRef.current, listTop.top.current);
  };

  const sortOptions: { value: SortOption; label: string }[] = [
    { value: 'alphabetical', label: t('sort.byName') },
    { value: 'top', label: t('sort.top') },
  ];

  const sortChoices: SortChoice[] = [
    { option: 'alphabetical', label: t('sort.name') },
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
      ? t('geo.countriesSubtitleSorted', { count: countries.length })
      : t('geo.countriesSubtitle', { count: countries.length });

  // Sort pills
  const pills = !nativeSort && (
    <PlaceSortPills options={sortOptions} selected={sortOption} onSelect={handleSortChange} />
  );

  return (
    <SafeAreaView
      edges={nativeHeader ? ['left', 'right'] : ['top', 'left', 'right']}
      style={styles.container}
      testID="countries-screen"
    >
      {bar}
      {!nativeHeader && (
        <>
          {/* Inline header */}
          <ListScreenHeader title={t('geo.countriesTitle')} subtitle={subtitle} />
          {pills}
        </>
      )}

      <CountryList
        ref={listRef}
        underLargeTitle={nativeHeader}
        onScroll={nativeHeader ? listTop.onScroll : undefined}
        // Android's pills scroll with the list, as in the tabs' lists.
        header={
          nativeHeader && (
            <>
              <Text style={styles.largeTitleSubtitle}>{subtitle}</Text>
              {pills}
            </>
          )
        }
        countries={countries}
        onCountryPress={(country) => {
          router.push({
            pathname: '/(venues)/country-detail',
            params: { country: country.name },
          });
        }}
        emptyMessage={t('geo.noCountriesFound')}
      />
    </SafeAreaView>
  );
}
