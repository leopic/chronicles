import React, { useState, useEffect, useRef } from 'react';
import {
  Text,
  StyleSheet,
  Alert,
  Platform,
  Pressable,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import CityList from '@/components/CityList';
import type { SortOption } from '@/utils/sort';
import { sortByOption } from '@/utils/sort';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import ListSkeleton from '@/components/skeletons/ListSkeleton';
import ListScreenHeader from '@/components/ListScreenHeader';
import { Space } from '@/utils/spacing';
import { Haptic } from '@/utils/haptics';
import PlaceSortPills from '@/components/venues/PlaceSortPills';
import { Icon, SortToolbar, type SortChoice } from '@/components/ui';
import { TOUCH_TARGET } from '@/utils/touchTarget';
import { IconSize } from '@/utils/iconSize';
import { useLargeTitleOptions } from '@/utils/largeTitle';
import { scrollViewToTop, useScrollViewTop } from '@/utils/scrollListToTop';
import { sortMenuInHeader } from '@/utils/sortMenuInHeader';
import { useTabletLayout } from '@/utils/tablet';

interface CityWithStats {
  name: string;
  countryName: string;
  venueCount: number;
  lastConcertDate?: string;
  venues: string[];
}

export default function CitiesScreen() {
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
    mapButton: {
      width: TOUCH_TARGET,
      height: TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

  const router = useRouter();
  const { isTablet } = useTabletLayout();
  // Phone: the native large title and back button, like the Venues list it opens from, with
  // the order in a Sort By menu on an iPhone. The iPad keeps its own header and the pills.
  const nativeHeader = !isTablet;
  const nativeSort = sortMenuInHeader(nativeHeader);
  const largeTitle = useLargeTitleOptions(t('geo.citiesTitle'));
  const listTop = useScrollViewTop();
  const [rawCities, setRawCities] = useState<CityWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortOption, setSortOption] = useState<SortOption>('alphabetical');
  // The order (pills, or the Sort By menu) sits above the list, so a new one starts at the top.
  const listRef = useRef<ScrollViewInstance>(null);

  const cities = sortByOption(rawCities, sortOption, undefined, (c) => c.venueCount);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const citiesWithStats = await dbOperations.getCitiesWithStats();
        if (!cancelled) {
          setRawCities(citiesWithStats);
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to load cities:', error);
        if (!cancelled) {
          Alert.alert(t('common.error'), t('geo.failedToLoadCities'));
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

  const handleCityPress = (city: CityWithStats) => {
    router.push({
      pathname: '/(venues)/city-detail',
      params: {
        city: city.name,
        country: city.countryName,
      },
    });
  };

  // Every city on one map (the pills of CitiesMapView).
  const openMap = () => router.push('/(venues)/cities-map');

  // The map button where the bar is ours: the iPad's inline header and Android's bar.
  const mapButton = (
    <Pressable
      testID="cities-map-button"
      style={({ pressed }) => [styles.mapButton, { opacity: pressed ? 0.7 : 1 }]}
      onPress={openMap}
      accessibilityRole="button"
      accessibilityLabel={t('map.openCities')}
    >
      <Icon sf="map" md="map-outline" size={IconSize.title3} color={colors.accent} />
    </Pressable>
  );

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
      <Stack.Screen
        options={
          Platform.OS === 'ios' ? largeTitle : { ...largeTitle, headerRight: () => mapButton }
        }
      />
      {nativeSort && (
        <SortToolbar choices={sortChoices} selected={sortOption} onSelect={handleSortChange}>
          <Stack.Toolbar.Button
            icon="map"
            accessibilityLabel={t('map.openCities')}
            onPress={openMap}
          />
        </SortToolbar>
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
      ? t('geo.citiesSubtitleSorted', { count: cities.length })
      : t('geo.citiesSubtitle', { count: cities.length });

  // Sort pills
  const pills = !nativeSort && (
    <PlaceSortPills options={sortOptions} selected={sortOption} onSelect={handleSortChange} />
  );

  return (
    <SafeAreaView
      edges={nativeHeader ? ['left', 'right'] : ['top', 'left', 'right']}
      style={styles.container}
      testID="cities-screen"
    >
      {bar}
      {!nativeHeader && (
        <>
          {/* Inline header */}
          <ListScreenHeader title={t('geo.citiesTitle')} subtitle={subtitle} action={mapButton} />
          {pills}
        </>
      )}

      <CityList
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
        cities={cities}
        onCityPress={handleCityPress}
        emptyMessage={t('geo.noCitiesFound')}
      />
    </SafeAreaView>
  );
}
