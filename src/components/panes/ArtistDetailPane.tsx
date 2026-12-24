import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { LegendList } from '@legendapp/list/react-native';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import type { SetlistWithDetails } from '@/types/database';
import { parseSetlistDate, formatDate } from '@/utils/date';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import ArtistImage from '@/components/ArtistImage';
import { Space } from '@/utils/spacing';
import { RIVER_DOT_TOP } from '@/components/river';
import { Radius } from '@/utils/radius';
import { formatPlace } from '@/utils/place';
import { Chevron } from '@/components/ui';
import PaneWithSetlist from '@/components/panes/PaneWithSetlist';

interface YearGroup {
  year: string;
  concerts: SetlistWithDetails[];
}

// One list row: a year heading, or a concert under it. Flat so the list can virtualize.
type TimelineRow =
  | { kind: 'year'; key: string; year: string; count: number }
  | { kind: 'concert'; key: string; concert: SetlistWithDetails; isFirst: boolean };

interface Props {
  artistMbid: string | null;
}

export default function ArtistDetailPane({ artistMbid }: Props) {
  const colors = useChronicleColors();
  // The setlist a row opened, shown in this pane (PaneWithSetlist).
  const [openConcertId, setOpenConcertId] = useState<string | null>(null);
  const { t } = useTranslation();

  const [artistName, setArtistName] = useState('');
  const [artistImageUrl, setArtistImageUrl] = useState<string | undefined>();
  const [concerts, setConcerts] = useState<SetlistWithDetails[]>([]);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loading = !!artistMbid && loadedId !== artistMbid;

  useEffect(() => {
    if (!artistMbid) return;
    let cancelled = false;
    (async () => {
      try {
        const [artistData, rawConcerts] = await Promise.all([
          dbOperations.getArtistByMbid(artistMbid),
          dbOperations.getSetlistsByArtist(artistMbid),
        ]);
        if (!cancelled) {
          if (artistData) {
            setArtistName(artistData.name ?? '');
            setArtistImageUrl(artistData.imageUrl ?? undefined);
          }
          setConcerts(rawConcerts);
          setLoadedId(artistMbid);
        }
      } catch (error) {
        console.error('Failed to load artist detail:', error);
        if (!cancelled) setLoadedId(artistMbid);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [artistMbid]);

  const yearGroups = ((): YearGroup[] => {
    const groups: Record<string, SetlistWithDetails[]> = {};
    concerts.forEach((c) => {
      if (!c.eventDate) return;
      const year = parseSetlistDate(c.eventDate).getFullYear().toString();
      if (!groups[year]) groups[year] = [];
      groups[year].push(c);
    });
    return Object.entries(groups)
      .map(([year, cts]) => ({ year, concerts: cts }))
      .sort((a, b) => parseInt(b.year) - parseInt(a.year));
  })();

  const timelineRows: TimelineRow[] = yearGroups.flatMap((yearGroup, yearIndex) => [
    {
      kind: 'year' as const,
      key: `year-${yearGroup.year}`,
      year: yearGroup.year,
      count: yearGroup.concerts.length,
    },
    ...yearGroup.concerts.map((concert, concertIndex) => ({
      kind: 'concert' as const,
      key: `concert-${concert.id}`,
      concert,
      isFirst: yearIndex === 0 && concertIndex === 0,
    })),
  ]);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    placeholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: Space.s8,
    },
    placeholderText: { ...Type.body, color: colors.textMuted },
    header: {
      paddingHorizontal: Space.edge,
      paddingVertical: Space.s16,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.s16,
    },
    headerText: { flex: 1 },
    headerTitle: { ...Type.title1, color: colors.textPrimary },
    headerSubtitle: { ...Type.subheadline, color: colors.textSecondary },
    yearSection: { paddingHorizontal: 0, marginTop: Space.s16 },
    yearGhost: {
      ...Type.yearGhost,
      opacity: 0.18,
      color: colors.textPrimary,
      paddingHorizontal: Space.edge,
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
    // Keeps the › arrow off the pane edge; the row stays tappable up to it.
    riverEntry: { paddingVertical: Space.s12, paddingRight: Space.edge, position: 'relative' },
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
    dotActive: { backgroundColor: colors.dotActive },
    entryRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
    },
    entryContent: { flex: 1, marginRight: Space.s8 },
    entryDate: { ...Type.footnote, color: colors.accent, letterSpacing: 0.8 },
    entryPrimary: { ...Type.headline, color: colors.textPrimary },
    entrySecondary: { ...Type.subheadline, color: colors.textSecondary },
    entryTour: { ...Type.subheadline, color: colors.accent },
    entryChevron: { ...Type.body, color: colors.textDisabled, alignSelf: 'center' },
    bottomPad: { height: 48 },
  });

  if (!artistMbid) {
    return (
      <View style={styles.container}>
        <View style={styles.placeholder}>
          <Text style={styles.placeholderText}>{t('panes.selectArtist')}</Text>
        </View>
      </View>
    );
  }

  const uniqueCities = new Set(concerts.map((c) => c.city?.name)).size;
  const uniqueCountries = new Set(concerts.map((c) => c.country?.name)).size;
  const subtitle = [
    t('common.concert', { count: concerts.length }),
    t('common.city', { count: uniqueCities }),
    t('common.country', { count: uniqueCountries }),
  ].join(' · ');

  return (
    <PaneWithSetlist concertId={openConcertId} onBack={() => setOpenConcertId(null)}>
      <View style={styles.container}>
        {/* Artist header */}
        <View style={styles.header}>
          <ArtistImage
            mbid={artistMbid}
            imageUrl={artistImageUrl}
            size="header"
            name={artistName}
          />
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>{artistName}</Text>
            {!loading && <Text style={styles.headerSubtitle}>{subtitle}</Text>}
          </View>
        </View>

        {/* Timeline river */}
        <LegendList
          // Rows read the screen's styles, and a list redraws a row only when
          // its data or extraData changes: without this a theme switch keeps
          // the old text colors.
          extraData={colors}
          style={{ flex: 1 }}
          data={timelineRows}
          keyExtractor={(row) => row.key}
          renderItem={({ item: row }) => {
            if (row.kind === 'year') {
              return (
                <View style={styles.yearSection}>
                  <Text style={styles.yearGhost}>{row.year}</Text>
                  <Text style={styles.yearSubLabel}>
                    {t('common.concert', { count: row.count })}
                  </Text>
                </View>
              );
            }
            const { concert, isFirst } = row;
            const location = formatPlace(
              concert.city?.name,
              concert.city?.state,
              concert.country?.name,
            );
            return (
              <View style={styles.spineContainer}>
                <Pressable
                  style={({ pressed }) => [styles.riverEntry, { opacity: pressed ? 0.7 : 1 }]}
                  onPress={() => setOpenConcertId(concert.id)}
                  accessibilityRole="button"
                  // The label sets what VoiceOver reads; the Chevron hides itself.
                  accessibilityLabel={[
                    formatDate(concert.eventDate ?? ''),
                    concert.venue?.name ?? t('common.unknownVenue'),
                    location,
                    concert.tour?.name,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                >
                  <View style={[styles.dot, isFirst && styles.dotActive]} />
                  <View style={styles.entryRow}>
                    <View style={styles.entryContent}>
                      <Text style={styles.entryDate}>{formatDate(concert.eventDate ?? '')}</Text>
                      <Text style={styles.entryPrimary}>
                        {concert.venue?.name ?? t('common.unknownVenue')}
                      </Text>
                      {location ? <Text style={styles.entrySecondary}>{location}</Text> : null}
                      {concert.tour?.name ? (
                        <Text style={styles.entryTour}>{concert.tour.name}</Text>
                      ) : null}
                    </View>
                    <Chevron style={styles.entryChevron} />
                  </View>
                </Pressable>
              </View>
            );
          }}
          estimatedItemSize={90}
          recycleItems={false}
          ListFooterComponent={<View style={styles.bottomPad} />}
          showsVerticalScrollIndicator={false}
        />
      </View>
    </PaneWithSetlist>
  );
}
