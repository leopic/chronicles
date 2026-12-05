import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { Stack, useIsPreview, useRouter, useSegments, type Href } from 'expo-router';
import { BackButton, Icon, TabScrollView } from '@/components/ui';
import PhotoChip from '@/components/ui/PhotoChip';
import ArtistGlow from '@/components/ArtistGlow';
import ArtistHero, { useArtistHeroPhoto } from '@/components/ArtistHero';
import { useArtistTint } from '@/utils/useArtistTint';
import { useTranslation } from 'react-i18next';
import type { SetlistWithDetails, SetWithSongs } from '@/types/database';
import { getConcertRecognitionFacts, type ConcertRecognitionFacts } from '@/database/factQueries';
import { isLandmarkVisit } from '@/utils/recognition';
import { dbOperations } from '@/database/operations';
import { formatDate, formatMonthStrip } from '@/utils/date';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import { TOUCH_TARGET } from '@/utils/touchTarget';
import { Space } from '@/utils/spacing';
import { Radius } from '@/utils/radius';
import { formatPlace } from '@/utils/place';
import { openWebUrl, venuePageSlug } from '@/utils/links';
import { IconSize } from '@/utils/iconSize';
import type { ScrollTitle } from '@/utils/scrollTitle';
import {
  loadShowSongPlayCounts,
  setShowSongPlayCounts,
  useShowSongPlayCounts,
} from '@/settings/songPlayCounts';

// Intro and outro tapes, by the song's tape value.
const TAPE_BADGES: Record<
  number,
  {
    sf: React.ComponentProps<typeof Icon>['sf'];
    md: React.ComponentProps<typeof Icon>['md'];
    label: string;
  }
> = {
  1: { sf: 'recordingtape', md: 'radio-outline', label: 'setlist.tape' },
};

function TapeBadge({ tape }: { tape: number }) {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  // A tape value with no badge (the database can hold one a sync never writes) shows none.
  const badge = TAPE_BADGES[tape];
  if (!badge) return null;
  const label = t(badge.label);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.s4 }}>
      <Icon sf={badge.sf} md={badge.md} size={IconSize.footnote} color={colors.textMuted} />
      <Text style={{ ...Type.footnote, color: colors.textMuted, textTransform: 'uppercase' }}>
        {label}
      </Text>
    </View>
  );
}

interface SongPlays {
  setId: number;
  songOrder: number;
  plays: number;
}

interface SetlistProps {
  setlist: SetlistWithDetails;
  sets: SetWithSongs[];
  onBackPress?: () => void;
  /**
   * The screen's native bar (a phone), which holds the back button. The artist's name then
   * sits at the top of the page, scrolls with the venue and date, and shows in the bar once
   * it is under it; the recognition badge is a button in the bar.
   */
  scrollTitle?: ScrollTitle;
}

// The round recognition badge in the top bar.
const BADGE_SIZE = 30;

export default function Setlist({ setlist, sets, onBackPress, scrollTitle }: SetlistProps) {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  // The artist's photo color replaces the theme accent on this screen.
  const tint = useArtistTint(setlist.artist?.mbid);
  const accent = tint?.accent ?? colors.accent;
  const heroPhoto = useArtistHeroPhoto(setlist.artist?.mbid);
  // A long-press peek can't be tapped, so it shows no back link (as the iPad pane).
  const isPreview = useIsPreview();

  // Facts are stored with the setlist id they belong to, so a changed id hides them
  // during render instead of resetting state inside the effect.
  const [loadedFacts, setLoadedFacts] = useState<{
    setlistId: string;
    facts: ConcertRecognitionFacts | null;
  } | null>(null);
  const facts = loadedFacts?.setlistId === setlist.id ? loadedFacts.facts : null;
  const router = useRouter();
  // The tab the setlist sits in ('(concerts)', '(home)'...): its stack has the sheet route.
  const segments: string[] = useSegments();
  const tab = segments[1];
  const [songPlays, setSongPlays] = useState<SongPlays[]>([]);
  // "heard 3×" next to the songs heard before: hidden until the bar button turns it on.
  const showPlayCounts = useShowSongPlayCounts();

  useEffect(() => {
    void loadShowSongPlayCounts();
  }, []);

  useEffect(() => {
    if (!setlist.id) return;
    let cancelled = false;
    (async () => {
      try {
        const result = await dbOperations.getSongPlayCounts(setlist.id);
        if (!cancelled) setSongPlays(result);
      } catch (error) {
        console.error('Failed to load song play counts:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setlist.id]);

  useEffect(() => {
    if (!setlist.id) return;
    let cancelled = false;
    (async () => {
      try {
        const result = await getConcertRecognitionFacts(setlist.id);
        if (!cancelled) setLoadedFacts({ setlistId: setlist.id, facts: result });
      } catch (error) {
        console.error('Failed to load recognition facts:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setlist.id]);

  const isLandmark = facts ? isLandmarkVisit(facts) : false;

  const styles = StyleSheet.create({
    backBar: {
      paddingHorizontal: Space.edge,
      paddingVertical: Space.s8,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    backBarRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.s12,
      // As tall as the 44 pt back button and badge, also in a pane that has neither.
      minHeight: TOUCH_TARGET,
    },
    artistName: {
      ...Type.title1,
      color: colors.textPrimary,
      flex: 1,
    },
    // 44 pt target with the badge inside.
    navBadgeTarget: {
      width: TOUCH_TARGET,
      height: TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -(TOUCH_TARGET - BADGE_SIZE) / 2,
    },
    // As the badge's target, but without its pull to the edge: the badge sits right of it, and
    // their targets must not overlap.
    playCountsTarget: {
      width: TOUCH_TARGET,
      height: TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // An exact radius: the glass view takes it as is, without React Native's cap.
    navBadgeShape: {
      width: BADGE_SIZE,
      height: BADGE_SIZE,
      borderRadius: BADGE_SIZE / 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navBadge: {
      width: BADGE_SIZE,
      height: BADGE_SIZE,
      borderRadius: Radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceRaised,
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerButtons: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    navBadgeLandmark: {
      backgroundColor: colors.goldSoft,
      borderColor: colors.gold,
    },
    // The name at the top of the page, under the native bar: it can wrap there.
    pageTitle: {
      paddingHorizontal: Space.edge,
      paddingTop: Space.s8,
    },
    pageArtistName: {
      ...Type.title1,
      color: colors.textPrimary,
    },
    hero: {
      paddingHorizontal: Space.edge,
      paddingTop: Space.s12,
      paddingBottom: Space.s16,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    venueName: {
      ...Type.headline,
      color: colors.textPrimary,
    },
    locationLine: {
      ...Type.subheadline,
      color: colors.textSecondary,
    },
    venueLink: {
      minHeight: TOUCH_TARGET,
      justifyContent: 'center',
      alignSelf: 'flex-start',
      // The target reaches over the blank space around the line; it isn't layout height.
      marginVertical: -Space.s8,
    },
    venueLinkText: {
      ...Type.footnote,
      color: accent,
    },
    dateLine: {
      ...Type.subheadline,
      color: colors.textMuted,
    },
    monthStrip: {
      ...Type.footnote,
      color: colors.textDisabled,
      letterSpacing: 1,
      marginTop: Space.s4,
    },
    guestsLine: {
      ...Type.subheadline,
      color: colors.textSecondary,
      fontStyle: 'italic',
      marginTop: Space.s4,
    },
    heardText: {
      ...Type.footnote,
      color: accent,
    },
    tourName: {
      ...Type.footnote,
      color: accent,
      letterSpacing: 0.8,
      marginTop: Space.s4,
      textTransform: 'uppercase',
    },
    scrollView: {
      flex: 1,
    },
    sectionHeader: {
      paddingHorizontal: Space.edge,
      paddingTop: Space.s20,
      paddingBottom: Space.s4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.s12,
    },
    sectionLine: {
      flex: 1,
      height: 1,
      backgroundColor: colors.border,
    },
    sectionTitle: {
      ...Type.footnote,
      color: colors.textMuted,
      textTransform: 'uppercase',
    },
    songRow: {
      paddingVertical: Space.s12,
      paddingHorizontal: Space.edge,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Space.s12,
    },
    songNumber: {
      ...Type.footnote,
      color: colors.textDisabled,
      width: 24,
      // Level with the song title's first line.
      paddingTop: (Type.body.lineHeight - Type.footnote.lineHeight) / 2,
    },
    songInfo: {
      flex: 1,
    },
    songNameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.s4,
      flexWrap: 'wrap',
    },
    songName: {
      ...Type.body,
      color: colors.textPrimary,
    },
    withArtistText: {
      ...Type.subheadline,
      color: colors.textSecondary,
      fontStyle: 'italic',
    },
    coverArtistText: {
      ...Type.subheadline,
      color: colors.textSecondary,
      fontStyle: 'italic',
    },
    emptyState: {
      alignItems: 'center',
      paddingVertical: Space.s64,
    },
    emptyStateText: {
      ...Type.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
  });

  const getSetTitle = (set: SetWithSongs, index: number): string => {
    if (set.encore) {
      // Count total encore sets
      const encoreSets = sets.filter((s) => s.encore && s.songs && s.songs.length > 0);
      if (encoreSets.length === 1) {
        return t('setlist.encore');
      } else {
        return t('setlist.encoreNumber', { number: set.encore });
      }
    }
    if (set.name && set.name !== 'Set 1:' && set.name !== 'Set 1') {
      return set.name;
    }
    // If there's only one set or it's the first set, call it "Main Set"
    if (setlist?.sets && setlist.sets.filter((s) => s.songs && s.songs.length > 0).length === 1) {
      return t('setlist.mainSet');
    }
    return index === 0 ? t('setlist.mainSet') : t('setlist.setNumber', { number: index + 1 });
  };

  const activeSets = sets.filter((set) => set.songs && set.songs.length > 0);

  const location = formatPlace(setlist.city?.name, setlist.city?.state, setlist.country?.name);
  const eventDate = formatDate(setlist.eventDate ?? '', 'long');
  const venueUrl = setlist.venue?.url;
  const venueSlug = venuePageSlug(venueUrl);

  // Everyone who joined the band on stage, once each.
  const guestNames = [
    ...new Set(
      activeSets
        .flatMap((set) => set.songs ?? [])
        .flatMap((song) => (song.withArtist ? [song.withArtist] : []))
        // A guest missing from the artists table comes back from the join with a null name.
        .map(({ name }) => (name ?? '').trim())
        .filter(Boolean),
    ),
  ];

  const playsBySong = new Map(
    songPlays.map((row) => [`${row.setId}:${row.songOrder.toString()}`, row.plays]),
  );

  // Only a setlist with a song heard before has counts to show, and so the button.
  const hasPlayCounts = songPlays.some((row) => row.plays > 1);
  const togglePlayCounts = () => void setShowSongPlayCounts(!showPlayCounts);
  // The label says what a tap does, so VoiceOver tells the state too.
  const playCountsLabel = t(showPlayCounts ? 'setlist.hidePlayCounts' : 'setlist.showPlayCounts');

  const openRecognition = () =>
    // A native form sheet (see TabStack). navigate, not push: a quick second tap
    // finds the sheet already open and doesn't stack another one.
    router.navigate(`/${tab}/recognition/${setlist.id}` as Href);

  const badge = facts && (
    <Pressable
      testID="recognition-badge"
      style={({ pressed }) => [styles.navBadgeTarget, { opacity: pressed ? 0.7 : 1 }]}
      onPress={openRecognition}
      accessibilityRole="button"
      accessibilityLabel={t('recognition.badgeAccessibilityLabel')}
    >
      {heroPhoto && !isLandmark ? (
        // Over the photo, the badge matches the back link's chip.
        <PhotoChip style={styles.navBadgeShape} testID="badge-chip">
          <Icon sf="sparkles" md="sparkles-outline" size={IconSize.subheadline} color={accent} />
        </PhotoChip>
      ) : (
        <View style={[styles.navBadge, isLandmark && styles.navBadgeLandmark]}>
          <Icon
            sf={isLandmark ? 'trophy.fill' : 'sparkles'}
            md={isLandmark ? 'trophy' : 'sparkles-outline'}
            size={IconSize.subheadline}
            color={isLandmark ? colors.gold : accent}
          />
        </View>
      )}
    </Pressable>
  );

  // The play counts button where the bar is ours (the iPad pane, Android); iOS has a native one.
  const playCountsButton = hasPlayCounts && (
    <Pressable
      testID="play-counts-button"
      style={({ pressed }) => [styles.playCountsTarget, { opacity: pressed ? 0.7 : 1 }]}
      onPress={togglePlayCounts}
      accessibilityRole="button"
      accessibilityLabel={playCountsLabel}
      accessibilityState={{ selected: showPlayCounts }}
    >
      {heroPhoto ? (
        // Over the photo, the button matches the back link's chip, as the badge does.
        <PhotoChip style={styles.navBadgeShape}>
          <Icon
            sf="repeat"
            md="repeat"
            size={IconSize.subheadline}
            color={showPlayCounts ? accent : colors.textMuted}
          />
        </PhotoChip>
      ) : (
        <View style={styles.navBadge}>
          <Icon
            sf="repeat"
            md="repeat"
            size={IconSize.subheadline}
            color={showPlayCounts ? accent : colors.textMuted}
          />
        </View>
      )}
    </Pressable>
  );

  // Hero block
  const hero = (
    <View style={styles.hero}>
      <Text style={styles.venueName}>{setlist.venue?.name || t('common.unknownVenue')}</Text>
      {location !== '' && <Text style={styles.locationLine}>{location}</Text>}
      {venueSlug && (
        <Pressable
          style={styles.venueLink}
          onPress={() => openWebUrl(venueUrl)}
          accessibilityRole="link"
          accessibilityLabel={t('setlist.venuePageLabel')}
          testID="setlist-venue-link"
        >
          <Text style={styles.venueLinkText} numberOfLines={1}>
            {t('setlist.venuePage', { slug: venueSlug })}
          </Text>
        </Pressable>
      )}
      <Text style={styles.dateLine}>{eventDate}</Text>
      {setlist.eventDate && (
        // A drawing of the day in its month; the date line above already says it.
        <Text style={styles.monthStrip} accessibilityElementsHidden importantForAccessibility="no">
          {formatMonthStrip(setlist.eventDate)}
        </Text>
      )}
      {guestNames.length > 0 && (
        <Text style={styles.guestsLine}>
          {t('setlist.withGuests', { names: guestNames.join(', ') })}
        </Text>
      )}
      {setlist.tour?.name && <Text style={styles.tourName}>{setlist.tour.name}</Text>}
    </View>
  );

  return (
    <>
      {/* The color glow under the photo shows for an artist without one. */}
      {tint && <ArtistGlow tint={tint} />}
      {heroPhoto && <ArtistHero photoUrl={heroPhoto} />}
      {scrollTitle && (facts || hasPlayCounts) && Platform.OS === 'ios' && (
        // Glass buttons in the bar, like the back button.
        <Stack.Toolbar placement="right">
          {hasPlayCounts && (
            <Stack.Toolbar.Button
              icon="repeat"
              selected={showPlayCounts}
              tintColor={showPlayCounts ? accent : colors.textMuted}
              accessibilityLabel={playCountsLabel}
              onPress={togglePlayCounts}
            />
          )}
          {facts && (
            <Stack.Toolbar.Button
              icon={isLandmark ? 'trophy.fill' : 'sparkles'}
              tintColor={isLandmark ? colors.gold : accent}
              accessibilityLabel={t('recognition.badgeAccessibilityLabel')}
              onPress={openRecognition}
            />
          )}
        </Stack.Toolbar>
      )}
      {scrollTitle && Platform.OS !== 'ios' && (
        <Stack.Screen
          options={{
            headerRight:
              badge || playCountsButton
                ? () => (
                    <View style={styles.headerButtons}>
                      {playCountsButton}
                      {badge}
                    </View>
                  )
                : undefined,
          }}
        />
      )}
      {/* Back bar — hidden when used as an inline pane */}
      {!scrollTitle && (
        <>
          <View style={styles.backBar}>
            <View style={styles.backBarRow}>
              {onBackPress && !isPreview && (
                <BackButton onPress={onBackPress} color={tint?.accent} onPhoto={!!heroPhoto} />
              )}
              <Text style={styles.artistName} numberOfLines={1}>
                {setlist.artist?.name || t('common.unknownArtist')}
              </Text>
              {playCountsButton}
              {badge}
            </View>
          </View>
          {hero}
        </>
      )}

      {/* Sets */}
      <TabScrollView
        testID="setlist-scroll"
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior={scrollTitle ? 'automatic' : undefined}
        onScroll={scrollTitle?.onScroll}
        scrollEventThrottle={16}
      >
        {scrollTitle && (
          <>
            <View
              style={styles.pageTitle}
              onLayout={scrollTitle.onTitleLayout}
              testID="setlist-title"
            >
              <Text style={styles.pageArtistName}>
                {setlist.artist?.name || t('common.unknownArtist')}
              </Text>
            </View>
            {hero}
          </>
        )}
        {activeSets.map((set, index) => (
          <View key={set.id}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionLine} />
              <Text style={styles.sectionTitle}>{getSetTitle(set, index)}</Text>
              <View style={styles.sectionLine} />
            </View>
            {set.songs?.map((song, songIndex) => {
              const heard = playsBySong.get(`${song.setId}:${song.songOrder.toString()}`);
              return (
                // One element for VoiceOver, so the number is read with its song.
                <View key={songIndex} style={styles.songRow} accessible>
                  <Text style={styles.songNumber} accessibilityLabel={String(songIndex + 1)}>
                    {String(songIndex + 1).padStart(2, '0')}
                  </Text>
                  <View style={styles.songInfo}>
                    <View style={styles.songNameRow}>
                      {song.tape && <TapeBadge tape={Number(song.tape)} />}
                      <Text style={styles.songName}>
                        {song.name}
                        {song.info && ` (${song.info})`}
                      </Text>
                      {showPlayCounts && heard !== undefined && heard > 1 && (
                        <Text
                          style={styles.heardText}
                          accessibilityLabel={t('setlist.heardLabel', { count: heard })}
                        >
                          {t('setlist.heard', { count: heard })}
                        </Text>
                      )}
                    </View>
                    {song.withArtist?.name && (
                      <Text style={styles.withArtistText}>
                        {t('setlist.withArtist', { name: song.withArtist.name })}
                      </Text>
                    )}
                    {song.coverArtist?.name && (
                      <Text style={styles.coverArtistText}>
                        {t('setlist.coverOf', { name: song.coverArtist.name })}
                      </Text>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        ))}

        {/* Empty state */}
        {activeSets.length === 0 && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyStateText}>{t('setlist.noInfo')}</Text>
          </View>
        )}
      </TabScrollView>
    </>
  );
}
