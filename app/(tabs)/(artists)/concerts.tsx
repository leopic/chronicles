import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, Alert, RefreshControl } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter, useLocalSearchParams, type Href } from 'expo-router';
import { dbOperations } from '@/database/operations';
import type { DBArtist, SetlistWithDetails } from '@/types/database';
import { parseSetlistDate, formatDate } from '@/utils/date';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import ConcertListSkeleton from '@/components/skeletons/ConcertListSkeleton';
import ArtistImage from '@/components/ArtistImage';
import ArtistGlow from '@/components/ArtistGlow';
import ArtistHero, { useArtistHeroPhoto } from '@/components/ArtistHero';
import { useArtistTint } from '@/utils/useArtistTint';
import { BackButton, TabScrollView, Chevron, RowLink } from '@/components/ui';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Space } from '@/utils/spacing';
import { RIVER_DOT_TOP } from '@/components/river';
import { Radius } from '@/utils/radius';
import { formatPlace } from '@/utils/place';
import { useScrollTitle } from '@/utils/scrollTitle';
import { useTabletLayout } from '@/utils/tablet';
import { playedWithCircle, type GuestLink } from '@/utils/playedWith';

interface ConcertWithDetails extends SetlistWithDetails {
  artistName: string;
  venueName: string;
  cityName?: string;
  stateName?: string;
  countryName?: string;
}

// The letter the artist is filed under, from setlist.fm's sort name ("Strokes, The" → S).
// The column is nullable, so a missing sort name files under no letter.
function indexLetter({ sortName }: DBArtist): string {
  return (sortName ?? '').charAt(0).toUpperCase();
}

const EDITED_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });

// When the setlist was last edited on setlist.fm, e.g. "Jan 2024".
function formatEdited(lastUpdated: string): string | null {
  // setlist.fm stamps look like 2024-01-15T10:00:00.000+0000.
  const [year, month] = lastUpdated.split('-').map(Number);
  const date = new Date(year, month - 1);
  // An unreadable stamp has no date to show; formatting it would throw.
  return Number.isNaN(date.getTime()) ? null : EDITED_FORMAT.format(date);
}

// The first names in full, the rest as a count: "Played with Thom Yorke, Jonny Greenwood and
// 3 more". Nobody to name, no line.
const PLAYED_WITH_NAMED = 2;

function describePlayedWith(names: string[], t: TFunction): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return t('artists.playedWithOne', { name: names[0] });
  const [first, second] = names;
  if (names.length === PLAYED_WITH_NAMED) return t('artists.playedWithTwo', { first, second });
  return t('artists.playedWithMore', {
    first,
    second,
    count: names.length - PLAYED_WITH_NAMED,
  });
}

// The artists this one shared a stage with through guest spots, and theirs in turn.
function PlayedWith({
  artistMbid,
  links,
  style,
}: {
  artistMbid: string;
  links: GuestLink[];
  style: StyleProp<TextStyle>;
}) {
  const { t } = useTranslation();
  const names = playedWithCircle(artistMbid, links).map((partner) => partner.name);
  const text = describePlayedWith(names, t);
  if (!text) return null;
  return (
    <Text style={style} testID="artist-played-with">
      {text}
    </Text>
  );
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

export default function ArtistConcertsListScreen() {
  const { t } = useTranslation();
  const colors = useChronicleColors();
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
    artistRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.s12,
      marginTop: Space.s4,
    },
    artistTextBlock: {
      flex: 1,
    },
    headerTitle: {
      ...Type.title1,
      color: colors.textPrimary,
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
  const [artistName, setArtistName] = useState<string>('');
  const [artist, setArtist] = useState<DBArtist | null>(null);
  const [artistImageUrl, setArtistImageUrl] = useState<string | undefined>(undefined);
  const [guestLinks, setGuestLinks] = useState<GuestLink[]>([]);

  // Get artist parameter from navigation
  const artistMbid = params.artist as string;
  // The artist's photo color replaces the theme accent on this screen.
  const tint = useArtistTint(artistMbid);
  const heroPhoto = useArtistHeroPhoto(artistMbid);
  const tinted = tint ? { color: tint.accent } : null;
  const { isTablet } = useTabletLayout();
  // Phone: the native bar and back button, like the list it opens from, with the name in the
  // page, where a long one can wrap. The iPad keeps its own header.
  const nativeHeader = !isTablet;
  const scrollTitle = useScrollTitle(artistName, tint?.accent);

  useEffect(() => {
    if (!artistMbid) return;
    let cancelled = false;
    (async () => {
      try {
        const artistData = await dbOperations.getArtistByMbid(artistMbid);
        if (cancelled) return;
        setArtist(artistData);
        if (artistData?.name) {
          setArtistName(artistData.name);
          setArtistImageUrl(artistData.imageUrl ?? undefined);
        }
        const rawConcerts = await dbOperations.getSetlistsByArtist(artistMbid);
        const links = await dbOperations.getGuestLinks();
        if (!cancelled) {
          setConcerts(transformConcerts(rawConcerts, t));
          setGuestLinks(links);
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to load artist concerts:', error);
        if (!cancelled) {
          Alert.alert(t('common.error'), t('artists.failedToLoadConcerts'));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [artistMbid, t]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      const artistData = await dbOperations.getArtistByMbid(artistMbid);
      if (artistData?.name) {
        setArtistName(artistData.name);
        setArtistImageUrl(artistData.imageUrl ?? undefined);
      }
      const rawConcerts = await dbOperations.getSetlistsByArtist(artistMbid);
      setConcerts(transformConcerts(rawConcerts, t));
      setGuestLinks(await dbOperations.getGuestLinks());
    } catch (error) {
      console.error('Failed to load artist concerts:', error);
      Alert.alert(t('common.error'), t('artists.failedToLoadConcerts'));
    }
    setRefreshing(false);
  };

  // A row opens the setlist through a Link (RowLink), which gives the long-press preview.
  const concertHref = (concert: ConcertWithDetails): Href => ({
    pathname: '/(artists)/[id]',
    params: { id: concert.id },
  });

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

  const uniqueCities = new Set(concerts.map((c) => c.cityName)).size;
  const uniqueCountries = new Set(concerts.map((c) => c.countryName)).size;
  const subtitleParts = [
    t('common.concert', { count: concerts.length }),
    t('common.city', { count: uniqueCities }),
    t('common.country', { count: uniqueCountries }),
  ];

  // The photo or avatar, the name, the counts and the letter it's filed under.
  const headerBody = (
    <View
      style={styles.artistRow}
      onLayout={(event) => nativeHeader && scrollTitle.onTitlePartLayout(0, 3, event)}
      testID="artist-title"
    >
      {/* The photo behind the header already shows who it is, as on the setlist. */}
      {!heroPhoto && (
        <ArtistImage mbid={artistMbid} imageUrl={artistImageUrl} size="header" name={artistName} />
      )}
      <View
        style={styles.artistTextBlock}
        onLayout={(event) => nativeHeader && scrollTitle.onTitlePartLayout(1, 3, event)}
        testID="artist-text"
      >
        {/* The bar's title shows once this name, not the whole row, is under the bar. */}
        <Text
          style={styles.headerTitle}
          onLayout={(event) => nativeHeader && scrollTitle.onTitlePartLayout(2, 3, event)}
          testID="artist-name"
        >
          {artistName}
        </Text>
        <Text style={styles.headerSubtitle}>{subtitleParts.join(' · ')}</Text>
        {artist && indexLetter(artist) !== '' && (
          <Text style={styles.headerSubtitle}>
            {t('artists.filedUnder', { letter: indexLetter(artist) })}
          </Text>
        )}
        <PlayedWith artistMbid={artistMbid} links={guestLinks} style={styles.headerSubtitle} />
      </View>
    </View>
  );

  return (
    <SafeAreaView
      edges={nativeHeader ? ['left', 'right'] : ['top', 'left', 'right']}
      style={styles.container}
      testID="artist-concerts-screen"
    >
      {bar}
      {tint && <ArtistGlow tint={tint} />}
      {heroPhoto && <ArtistHero photoUrl={heroPhoto} />}
      {/* Inline header */}
      {!nativeHeader && (
        <View style={styles.inlineHeader}>
          <View style={styles.backRow}>
            <BackButton onPress={() => router.back()} color={tint?.accent} onPhoto={!!heroPhoto} />
          </View>
          {headerBody}
        </View>
      )}

      {/* Concerts list */}
      <TabScrollView
        testID="artist-concerts-scroll"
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
            <Text style={styles.emptyStateText}>{t('artists.noConcertsFound')}</Text>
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
                  const edited = concert.lastUpdated ? formatEdited(concert.lastUpdated) : null;

                  return (
                    <RowLink key={concert.id} href={concertHref(concert)}>
                      <Pressable
                        style={({ pressed }) => [styles.riverEntry, { opacity: pressed ? 0.7 : 1 }]}
                        testID={`artist-concert-${concert.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${concert.artistName}, ${concert.venueName}, ${formatDate(concert.eventDate ?? '')}`}
                      >
                        {/* Timeline dot */}
                        <View
                          style={[
                            styles.dot,
                            isFirstOfMostRecentYear && styles.dotActive,
                            isFirstOfMostRecentYear && tint && { backgroundColor: tint.accent },
                          ]}
                        />

                        <View style={styles.entryRow}>
                          <View style={styles.entryContent}>
                            <Text style={[styles.entryDate, tinted]}>
                              {formatDate(concert.eventDate ?? '')}
                            </Text>
                            {/* Primary: venue name */}
                            <Text style={styles.entryPrimary}>{concert.venueName}</Text>
                            {/* Secondary: location */}
                            {location ? (
                              <Text style={styles.entrySecondary}>{location}</Text>
                            ) : null}
                            {concert.tour?.name && (
                              <Text style={[styles.entryTour, tinted]}>{concert.tour.name}</Text>
                            )}
                            {edited && (
                              <Text style={styles.entrySecondary}>
                                {t('artists.setlistEdited', { date: edited })}
                              </Text>
                            )}
                          </View>
                          <Chevron style={styles.entryChevron} />
                        </View>
                      </Pressable>
                    </RowLink>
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
