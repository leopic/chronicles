import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, Text, Alert, RefreshControl, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useChronicleColors } from '@/utils/colors';
import { Stack, useRouter, useIsFocused, type Href } from 'expo-router';
import { LegendList, type LegendListRef } from '@legendapp/list/react-native';
import { dbOperations } from '@/database/operations';
import ListSkeleton from '@/components/skeletons/ListSkeleton';
import type { SortOption } from '@/utils/sort';
import { scrollListToTop, useListTop } from '@/utils/scrollListToTop';
import { sortByOption } from '@/utils/sort';
import { hasLetterIndex, letterOf } from '@/utils/letterIndex';
import { useSyncContext } from '@/contexts/SyncContext';
import {
  EmptyState,
  HeaderSearchBar,
  ListLetterIndex,
  letterIndexRoom,
  tabBarRoom,
} from '@/components/ui';
import { LETTER_INDEX_WIDTH } from '@/components/ui/letterIndexRoom';
import { useTranslation } from 'react-i18next';
import ArtistDetailPane from '@/components/panes/ArtistDetailPane';
import ArtistRow from '@/components/artists/ArtistRow';
import ArtistTile from '@/components/artists/ArtistTile';
import ArtistsControls from '@/components/artists/ArtistsControls';
import ArtistsToolbar from '@/components/artists/ArtistsToolbar';
import ArtistsHeader from '@/components/artists/ArtistsHeader';
import type { ArtistWithStats } from '@/components/artists/types';
import { useArtistsStyles } from '@/components/artists/useArtistsStyles';
import { useTabletLayout } from '@/utils/tablet';
import { useLargeTitleOptions, NO_HEADER } from '@/utils/largeTitle';
import { searchInHeader } from '@/utils/searchInHeader';
import { sortMenuInHeader } from '@/utils/sortMenuInHeader';
import { useScreenReady } from '@/utils/useScreenReady';

// The A–Z strip files an artist under its name.
const artistName = (artist: ArtistWithStats) => artist.name;
// A grid item files under its header's letter, or its first artist's.
const gridItemName = (
  item: { kind: 'header'; letter: string } | { kind: 'row'; artists: ArtistWithStats[] },
) => (item.kind === 'header' ? item.letter : item.artists[0].name);

export default function ArtistsScreen() {
  const { t } = useTranslation();
  const { isTablet, sidebarWidth } = useTabletLayout();
  const styles = useArtistsStyles();
  const { width: windowWidth } = useWindowDimensions();
  const colors = useChronicleColors();
  // Phone: the native large title, which collapses as the list scrolls. The iPad keeps its own
  // header above the sidebar list.
  const largeTitle = useLargeTitleOptions(t('artists.title'));

  const { lastSyncTimestamp } = useSyncContext();
  const router = useRouter();
  const [rawArtists, setRawArtists] = useState<ArtistWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  useScreenReady(!loading);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<SortOption>('recent');
  // Search and sort sit above the list (on a phone, at its top), so new results start at the
  // top, not where the old ones were. The search in the native bar does it once, as it opens
  // (see HeaderSearchBar).
  const listRef = useRef<LegendListRef>(null);
  const listTop = useListTop(listRef);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedArtistMbid, setSelectedArtistMbid] = useState<string | null>(null);

  const artists = sortByOption(rawArtists, sortOption, undefined, (a) => a.concertCount);

  const filteredArtists = searchQuery.trim()
    ? artists.filter(
        (artist) =>
          artist.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          artist.sortName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          artist.disambiguation?.toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : artists;

  // By name, the A–Z strip on the right jumps to a letter.
  const showLetterIndex =
    sortOption === 'alphabetical' && hasLetterIndex(filteredArtists, artistName);
  // 3 tiles across: window minus the two edge gutters (16) and the two 12px gaps between tiles,
  // and the strip's room while it shows.
  const tileSize = Math.floor(
    (windowWidth - 32 - 24 - (showLetterIndex ? LETTER_INDEX_WIDTH : 0)) / 3,
  );

  // Load on focus, and again when a sync ends while the screen is open. Not
  // useFocusEffect(useCallback(…)): React Compiler keeps only the useCallback deps the
  // callback reads, so it dropped lastSyncTimestamp. It keeps an effect's deps as written.
  const isFocused = useIsFocused();
  useEffect(() => {
    if (!isFocused) return;
    let cancelled = false;
    (async () => {
      try {
        const artistsWithStats = await dbOperations.getArtistsWithStats();
        if (!cancelled) {
          setRawArtists(artistsWithStats);
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to load artists:', error);
        if (!cancelled) {
          Alert.alert(t('common.error'), t('artists.failedToLoad'));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isFocused, lastSyncTimestamp, t]);

  const handleViewConcerts = (artist: ArtistWithStats) => {
    if (isTablet) {
      setSelectedArtistMbid(artist.mbid);
    } else {
      router.push({ pathname: '/(artists)/concerts', params: { artist: artist.mbid } });
    }
  };

  const handleSortChange = (newSortOption: SortOption) => {
    setSortOption(newSortOption);
    scrollListToTop(listRef.current, listTop.top.current);
  };

  // The search field in the list (iPad, Android).
  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    scrollListToTop(listRef.current, listTop.top.current);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      const artistsWithStats = await dbOperations.getArtistsWithStats();
      setRawArtists(artistsWithStats);
    } catch (error) {
      console.error('Failed to load artists:', error);
      Alert.alert(t('common.error'), t('artists.failedToLoad'));
    }
    setRefreshing(false);
  };

  const renderArtist = ({ item: artist, index }: { item: ArtistWithStats; index: number }) => (
    <ArtistRow
      styles={styles}
      artist={artist}
      index={index}
      isSelected={isTablet && selectedArtistMbid === artist.mbid}
      onPress={handleViewConcerts}
    />
  );

  const COLS = 3;
  // `photo` tells the artist screen on its first frame that a hero is coming, so the tile's
  // photo has a place to zoom into before the large photo loads.
  const artistHref = (artist: ArtistWithStats): Href => ({
    pathname: '/(artists)/concerts',
    params: artist.imageUrl ? { artist: artist.mbid, photo: '1' } : { artist: artist.mbid },
  });

  // The phone grid as flat list items: a letter header (alphabetical sort only) then rows of up
  // to three tiles. One list, so it still recycles and the large title still collapses on scroll.
  type GridItem =
    | { kind: 'header'; letter: string; key: string }
    | { kind: 'row'; artists: ArtistWithStats[]; key: string };
  const gridItems = useMemo<GridItem[]>(() => {
    const items: GridItem[] = [];
    const pushRows = (arr: ArtistWithStats[], prefix: string) => {
      for (let i = 0; i < arr.length; i += COLS) {
        const slice = arr.slice(i, i + COLS);
        items.push({ kind: 'row', artists: slice, key: `${prefix}-${slice[0].mbid}` });
      }
    };
    if (sortOption === 'alphabetical') {
      let letter: string | null = null;
      let bucket: ArtistWithStats[] = [];
      const flush = () => {
        if (bucket.length && letter) pushRows(bucket, letter);
        bucket = [];
      };
      for (const artist of filteredArtists) {
        const l = letterOf(artist.name);
        if (l !== letter) {
          flush();
          letter = l;
          items.push({ kind: 'header', letter: l, key: `h-${l}` });
        }
        bucket.push(artist);
      }
      flush();
    } else {
      pushRows(filteredArtists, 'g');
    }
    return items;
  }, [filteredArtists, sortOption]);

  const renderGridItem = ({ item }: { item: GridItem }) => {
    if (item.kind === 'header') {
      return <Text style={styles.sectionHeader}>{item.letter}</Text>;
    }
    return (
      <View style={styles.gridRow}>
        {item.artists.map((artist) => (
          <ArtistTile
            key={artist.mbid}
            styles={styles}
            artist={artist}
            size={tileSize}
            href={artistHref(artist)}
          />
        ))}
        {Array.from({ length: COLS - item.artists.length }).map((_, i) => (
          <View key={`spacer-${i}`} style={{ flex: 1 }} />
        ))}
      </View>
    );
  };

  // On an iPhone the search field is in the native bar, from the first render on.
  const nativeSearch = searchInHeader(!isTablet);
  const searchBar = (
    <HeaderSearchBar
      placeholder={t('artists.searchPlaceholder')}
      onChangeText={setSearchQuery}
      onFocus={() => scrollListToTop(listRef.current, listTop.top.current)}
    />
  );

  const nativeSort = sortMenuInHeader(!isTablet);
  // In the loading branch too, so the button doesn't pop in when the list arrives.
  const toolbar = nativeSort && (
    <ArtistsToolbar sortOption={sortOption} onSortChange={handleSortChange} />
  );

  if (loading) {
    // A phone shows the large title while it loads, so nothing moves when the list arrives.
    if (isTablet) {
      return (
        <>
          <Stack.Screen options={NO_HEADER} />
          <ListSkeleton variant="artists" searchable />
        </>
      );
    }
    return (
      <>
        <Stack.Screen options={largeTitle} />
        {nativeSearch && searchBar}
        {toolbar}
        <ListSkeleton variant="artists" searchable underLargeTitle />
      </>
    );
  }

  // No data at all — hide all controls, show a full-page empty state
  if (artists.length === 0) {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={styles.container}
        testID="artists-screen"
      >
        <Stack.Screen options={NO_HEADER} />
        <ArtistsHeader styles={styles} />
        <EmptyState
          icon={{ sf: 'person', md: 'person-outline' }}
          title={t('artists.empty')}
          body={t('artists.emptyBody')}
        />
      </SafeAreaView>
    );
  }

  // Counts the artists the list shows, so a search counts its matches.
  const subtitle =
    sortOption === 'top'
      ? t('artists.subtitleSorted', { count: filteredArtists.length })
      : t('artists.subtitle', { count: filteredArtists.length });

  // Search + sort (on an iPhone both are in the native bar)
  const controls = (
    <ArtistsControls
      styles={styles}
      searchQuery={searchQuery}
      onSearchChange={handleSearchChange}
      sortOption={sortOption}
      onSortChange={handleSortChange}
      showSearch={!nativeSearch}
      showSort={!nativeSort}
    />
  );

  // On a phone the subtitle and controls scroll with the list, under the large title.
  const list = (largeTitleHeader?: React.ReactElement) => (
    <LegendList
      // Rows read the screen's styles, and a list redraws a row only when
      // its data or extraData changes: without this a theme switch keeps
      // the old text colors.
      extraData={colors}
      ref={listRef}
      testID="artists-list"
      style={{ flex: 1 }}
      contentInsetAdjustmentBehavior={largeTitleHeader ? 'automatic' : undefined}
      onScroll={largeTitleHeader ? listTop.onScroll : undefined}
      scrollToOverflowEnabled={!!largeTitleHeader}
      // Room on the right for the A–Z strip.
      contentContainerStyle={[tabBarRoom(!!largeTitleHeader), showLetterIndex && letterIndexRoom]}
      keyboardShouldPersistTaps="handled"
      data={filteredArtists}
      keyExtractor={(item) => item.mbid}
      renderItem={renderArtist}
      estimatedItemSize={72}
      recycleItems={false}
      ListHeaderComponent={largeTitleHeader}
      ListEmptyComponent={
        <EmptyState
          variant="inline"
          title={t('artists.noMatch')}
          body={t('common.tryDifferentSearch')}
        />
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      showsVerticalScrollIndicator={false}
    />
  );

  // The phone grid: the same list, rendering letter headers and tile rows.
  const gridList = (largeTitleHeader?: React.ReactElement) => (
    <LegendList
      extraData={colors}
      ref={listRef}
      testID="artists-list"
      style={{ flex: 1 }}
      contentInsetAdjustmentBehavior={largeTitleHeader ? 'automatic' : undefined}
      onScroll={largeTitleHeader ? listTop.onScroll : undefined}
      scrollToOverflowEnabled={!!largeTitleHeader}
      contentContainerStyle={[tabBarRoom(!!largeTitleHeader), showLetterIndex && letterIndexRoom]}
      keyboardShouldPersistTaps="handled"
      data={gridItems}
      keyExtractor={(item) => item.key}
      renderItem={renderGridItem}
      estimatedItemSize={150}
      recycleItems={false}
      ListHeaderComponent={largeTitleHeader}
      ListEmptyComponent={
        <EmptyState
          variant="inline"
          title={t('artists.noMatch')}
          body={t('common.tryDifferentSearch')}
        />
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      showsVerticalScrollIndicator={false}
    />
  );

  const letterIndex = showLetterIndex && (
    <ListLetterIndex list={listRef} items={filteredArtists} nameOf={artistName} top={listTop.top} />
  );

  if (isTablet) {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={styles.container}
        testID="artists-screen"
      >
        <Stack.Screen options={NO_HEADER} />
        <View style={styles.masterDetail}>
          <View style={[styles.sidebar, { width: sidebarWidth }]}>
            <ArtistsHeader styles={styles} subtitle={subtitle} />
            {controls}
            {list()}
            {letterIndex}
          </View>
          <View style={styles.detailPane}>
            <ArtistDetailPane artistMbid={selectedArtistMbid} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.container} testID="artists-screen">
      <Stack.Screen options={largeTitle} />
      {nativeSearch && searchBar}
      {toolbar}
      {gridList(
        <>
          <Text style={[styles.headerSubtitle, styles.largeTitleSubtitle]}>{subtitle}</Text>
          {controls}
        </>,
      )}
      {/* On the grid, a letter jumps to its header. */}
      {showLetterIndex && (
        <ListLetterIndex list={listRef} items={gridItems} nameOf={gridItemName} top={listTop.top} />
      )}
    </SafeAreaView>
  );
}
