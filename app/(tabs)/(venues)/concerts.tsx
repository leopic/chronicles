import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, Alert, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { dbOperations } from '@/database/operations';
import type { DBVenue, SetlistWithDetails } from '@/types/database';
import { parseSetlistDate, formatDate } from '@/utils/date';
import { openWebUrl } from '@/utils/links';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import { TOUCH_TARGET } from '@/utils/touchTarget';
import ConcertListSkeleton from '@/components/skeletons/ConcertListSkeleton';
import { BackButton, TabScrollView } from '@/components/ui';
import { Space } from '@/utils/spacing';
import { RIVER_DOT_TOP } from '@/components/river';
import { Corner, Radius } from '@/utils/radius';
import { formatPlace } from '@/utils/place';
import { useScrollTitle } from '@/utils/scrollTitle';
import { useTabletLayout } from '@/utils/tablet';

// Up to three initials for the venue tile: "Madison Square Garden" → "MSG".
// SQLite returns a missing name as null, which a destructuring default doesn't cover.
function venueInitials({ name }: DBVenue): string {
  return (name ?? '')
    .split(' ')
    .filter(Boolean)
    .map((word) => word[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
}

// The venue's setlist.fm page without the scheme, e.g. "setlist.fm/venue/astra-berlin.html".
function setlistFmPath({ url }: DBVenue): string {
  return (url ?? '').replace(/^https?:\/\/(www\.)?/, '');
}

interface ConcertWithDetails extends SetlistWithDetails {
  artistName: string;
  venueName: string;
  cityName?: string;
  stateName?: string;
  countryName?: string;
}

interface YearGroup {
  year: string;
  concerts: ConcertWithDetails[];
}

function transformConcerts(rawConcerts: SetlistWithDetails[], t: TFunction): ConcertWithDetails[] {
  return rawConcerts.map((concert) => ({
    ...concert,
    artistName: concert.artist?.name || t('common.unknownArtist'),
    venueName: concert.venue?.name || t('common.unknownVenue'),
    cityName: concert.city?.name,
    stateName: concert.city?.state,
    countryName: concert.country?.name,
  }));
}

export default function VenueConcertsListScreen() {
  const colors = useChronicleColors();
  const { t } = useTranslation();
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    // ── Inline header ──────────────────────────────────────────────────
    inlineHeader: {
      paddingHorizontal: Space.edge,
      // The back button's 44 pt target already adds space above its text.
      paddingTop: Space.s4,
      paddingBottom: Space.s12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    backRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    headerTitle: {
      ...Type.title1,
      color: colors.textPrimary,
      flexShrink: 1,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.s12,
    },
    initialsTile: {
      minWidth: 36,
      height: 36,
      paddingHorizontal: Space.s4,
      ...Corner.sm,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceRaised,
      borderWidth: 1,
      borderColor: colors.border,
    },
    initialsText: {
      ...Type.footnote,
      color: colors.accent,
    },
    linkText: {
      ...Type.footnote,
      color: colors.accent,
    },
    link: {
      minHeight: TOUCH_TARGET,
      justifyContent: 'center',
      alignSelf: 'flex-start',
      // The target reaches over the blank space around the line; it isn't layout height.
      marginVertical: -Space.s8,
    },
    headerSubtitle: {
      ...Type.subheadline,
      color: colors.textSecondary,
    },
    // The phone's header scrolls with the timeline, under the native bar and its back button.
    pageHeader: {
      paddingHorizontal: Space.edge,
      paddingBottom: Space.s12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    // ── Timeline river ──────────────────────────────────────────────────
    scrollView: {
      flex: 1,
    },
    yearSection: {
      paddingHorizontal: 0,
      marginTop: Space.s16,
    },
    yearGhost: {
      ...Type.yearGhost,
      opacity: 0.18,
      color: colors.textPrimary,
      paddingHorizontal: Space.edge,
      marginTop: 0,
    },
    yearSubLabel: {
      ...Type.footnote,
      color: colors.textMuted,
      paddingHorizontal: Space.edge,
      marginBottom: Space.s4,
    },
    spineContainer: {
      borderLeftWidth: 1.5,
      borderLeftColor: colors.spineColor,
      marginLeft: Space.s32,
      paddingLeft: Space.s20,
    },
    // ── Concert entry (river) ────────────────────────────────────────────
    riverEntry: {
      paddingVertical: Space.s12,
      // Keeps the › arrow off the screen edge; the row stays tappable up to it.
      paddingRight: Space.edge,
      position: 'relative',
    },
    dot: {
      position: 'absolute',
      left: -26,
      top: RIVER_DOT_TOP,
      width: 9,
      height: 9,
      borderRadius: Radius.full,
      backgroundColor: colors.dotInactive,
      borderWidth: 2,
      borderColor: colors.background,
    },
    dotActive: {
      backgroundColor: colors.dotActive,
    },
    entryRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
    },
    entryContent: {
      flex: 1,
      marginRight: Space.s8,
    },
    entryDate: {
      ...Type.footnote,
      color: colors.accent,
      letterSpacing: 0.8,
    },
    entryPrimary: {
      ...Type.headline,
      color: colors.textPrimary,
    },
    entrySecondary: {
      ...Type.subheadline,
      color: colors.textSecondary,
    },
    entryTour: {
      ...Type.subheadline,
      color: colors.accent,
    },
    entryChevron: {
      ...Type.body,
      color: colors.textDisabled,
      alignSelf: 'center',
      marginLeft: 'auto',
    },
    // ── Empty state ──────────────────────────────────────────────────────
    emptyState: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: Space.s64,
    },
    emptyStateText: {
      ...Type.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
  });

  const router = useRouter();
  const params = useLocalSearchParams();

  const [concerts, setConcerts] = useState<ConcertWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [venueName, setVenueName] = useState<string>('');
  const [venue, setVenue] = useState<DBVenue | null>(null);

  // Get venue parameter from navigation
  const venueId = params.venue as string;
  const { isTablet } = useTabletLayout();
  // Phone: the native bar and back button, like the list it opens from, with the name in the
  // page, where a long one can wrap. The iPad keeps its own header.
  const nativeHeader = !isTablet;
  const scrollTitle = useScrollTitle(venueName);

  useEffect(() => {
    if (!venueId) return;
    let cancelled = false;
    (async () => {
      try {
        const venueData = await dbOperations.getVenueById(venueId);
        if (cancelled) return;
        setVenue(venueData);
        if (venueData?.name) {
          setVenueName(venueData.name);
        }
        const rawConcerts = await dbOperations.getSetlistsByVenue(venueId);
        if (!cancelled) {
          setConcerts(transformConcerts(rawConcerts, t));
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to load venue concerts:', error);
        if (!cancelled) {
          Alert.alert(t('common.error'), t('venues.failedToLoadConcerts'));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [venueId, t]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      const venueData = await dbOperations.getVenueById(venueId);
      if (venueData?.name) setVenueName(venueData.name);
      const rawConcerts = await dbOperations.getSetlistsByVenue(venueId);
      setConcerts(transformConcerts(rawConcerts, t));
    } catch (error) {
      console.error('Failed to load venue concerts:', error);
      Alert.alert(t('common.error'), t('venues.failedToLoadConcerts'));
    }
    setRefreshing(false);
  };

  const handleConcertPress = (concert: ConcertWithDetails) => {
    router.push({
      pathname: '/(venues)/[id]',
      params: { id: concert.id },
    });
  };

  const yearGroups = ((): YearGroup[] => {
    const groups: { [year: string]: ConcertWithDetails[] } = {};

    concerts.forEach((concert) => {
      if (!concert.eventDate) return;
      const year = parseSetlistDate(concert.eventDate).getFullYear().toString();
      if (!groups[year]) {
        groups[year] = [];
      }
      groups[year].push(concert);
    });

    return Object.entries(groups)
      .map(([year, groupConcerts]) => ({ year, concerts: groupConcerts }))
      .sort((a, b) => parseInt(b.year) - parseInt(a.year));
  })();

  // Also while the concerts load. Header options outlive the branch that set them (an iPad
  // window can grow past the phone width), so each branch sets them.
  const bar = (
    <Stack.Screen options={nativeHeader ? scrollTitle.options : { headerShown: false }} />
  );

  if (loading) {
    return (
      <>
        {bar}
        <ConcertListSkeleton underNativeBar={nativeHeader} />
      </>
    );
  }

  const uniqueVisits = new Set(concerts.map((c) => c.eventDate)).size;
  const uniqueArtists = new Set(concerts.map((c) => c.artistName)).size;
  const subtitleParts = [t('common.visit', { count: uniqueVisits })];
  if (uniqueArtists > 1) {
    subtitleParts.push(t('common.artist', { count: uniqueArtists }));
  }

  const initials = venue && (
    <View style={styles.initialsTile}>
      <Text style={styles.initialsText}>{venueInitials(venue)}</Text>
    </View>
  );
  const subtitle = <Text style={styles.headerSubtitle}>{subtitleParts.join(' · ')}</Text>;
  // No link to show, or open, for a venue stored without its setlist.fm URL.
  const link = venue?.url ? (
    <Pressable
      style={styles.link}
      onPress={() => openWebUrl(venue.url)}
      accessibilityRole="link"
      testID="venue-setlistfm-link"
    >
      <Text style={styles.linkText}>{setlistFmPath(venue)}</Text>
    </Pressable>
  ) : null;

  // The tile and name, the visits and the setlist.fm link.
  const headerBody = (
    <>
      <View
        style={styles.titleRow}
        onLayout={nativeHeader ? scrollTitle.onTitleLayout : undefined}
        testID="venue-title"
      >
        {initials}
        <Text style={styles.headerTitle}>{venueName}</Text>
      </View>
      {subtitle}
      {link}
    </>
  );

  return (
    <SafeAreaView
      edges={nativeHeader ? ['left', 'right'] : ['top', 'left', 'right']}
      style={styles.container}
      testID="venue-concerts-screen"
    >
      {bar}
      {/* Inline header */}
      {!nativeHeader && (
        <View style={styles.inlineHeader}>
          <View style={styles.backRow}>
            <BackButton onPress={() => router.back()} />
          </View>
          {headerBody}
        </View>
      )}

      {/* Concerts list */}
      <TabScrollView
        testID="venue-concerts-scroll"
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentInsetAdjustmentBehavior={nativeHeader ? 'automatic' : undefined}
        onScroll={nativeHeader ? scrollTitle.onScroll : undefined}
        scrollEventThrottle={16}
      >
        {nativeHeader && <View style={styles.pageHeader}>{headerBody}</View>}
        {concerts.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyStateText}>{t('venues.noConcertsFound')}</Text>
          </View>
        ) : (
          yearGroups.map((yearGroup, yearIndex) => (
            <View key={yearGroup.year} style={styles.yearSection}>
              {/* Year ghost + count */}
              <Text style={styles.yearGhost}>{yearGroup.year}</Text>
              <Text style={styles.yearSubLabel}>
                {t('common.concert', { count: yearGroup.concerts.length })}
              </Text>

              {/* Spine + concert entries */}
              <View style={styles.spineContainer}>
                {yearGroup.concerts.map((concert, concertIndex) => {
                  const isFirstOfMostRecentYear = yearIndex === 0 && concertIndex === 0;
                  const location = formatPlace(
                    concert.cityName,
                    concert.stateName,
                    concert.countryName,
                  );

                  return (
                    <Pressable
                      key={concert.id}
                      style={({ pressed }) => [styles.riverEntry, { opacity: pressed ? 0.7 : 1 }]}
                      testID={`venue-concert-${concert.id}`}
                      onPress={() => handleConcertPress(concert)}
                      accessibilityRole="button"
                      accessibilityLabel={`${concert.artistName}, ${formatDate(concert.eventDate ?? '')}`}
                    >
                      {/* Timeline dot */}
                      <View style={[styles.dot, isFirstOfMostRecentYear && styles.dotActive]} />

                      <View style={styles.entryRow}>
                        <View style={styles.entryContent}>
                          <Text style={styles.entryDate}>
                            {formatDate(concert.eventDate ?? '')}
                          </Text>
                          {/* Primary: artist name */}
                          <Text style={styles.entryPrimary}>{concert.artistName}</Text>
                          {/* Secondary: location */}
                          {location ? <Text style={styles.entrySecondary}>{location}</Text> : null}
                          {concert.tour?.name && (
                            <Text style={styles.entryTour}>{concert.tour.name}</Text>
                          )}
                        </View>
                        <Text style={styles.entryChevron}>›</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))
        )}
      </TabScrollView>
    </SafeAreaView>
  );
}
