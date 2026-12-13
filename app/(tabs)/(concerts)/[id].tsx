import { useState, useEffect } from 'react';
import { Text, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useIsPreview, useRouter, useLocalSearchParams } from 'expo-router';
import { dbOperations } from '@/database/operations';
import type { SetlistWithDetails, SetWithSongs } from '@/types/database';
import Setlist from '@/components/Setlist';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import SetlistSkeleton from '@/components/skeletons/SetlistSkeleton';
import { useTranslation } from 'react-i18next';
import { Space } from '@/utils/spacing';
import { useTabletLayout } from '@/utils/tablet';
import { READING_WIDTH } from '@/utils/readingWidth';
import { useScrollTitle } from '@/utils/scrollTitle';
import { useArtistTint } from '@/utils/useArtistTint';
import { useScreenReady } from '@/utils/useScreenReady';

export default function SetlistDetailScreen() {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    errorText: {
      ...Type.body,
      color: colors.accent,
      textAlign: 'center',
      paddingHorizontal: Space.edge,
    },
    // "Not found" sits in the middle of the screen, like an empty state.
    notFound: { justifyContent: 'center' },
    // On a wide screen the setlist reads in a centered column (photo included).
    readingColumn: { flex: 1, width: '100%', maxWidth: READING_WIDTH, alignSelf: 'center' },
  });

  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [setlist, setSetlist] = useState<SetlistWithDetails | null>(null);
  const [sets, setSets] = useState<SetWithSongs[]>([]);
  const [loading, setLoading] = useState(true);
  useScreenReady(!loading);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await dbOperations.getSetlistById(id);
        if (!cancelled) {
          if (data) {
            setSetlist(data);
            setSets(data.sets || []);
          }
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to load setlist:', error);
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // On a phone the native bar holds the back button (in the artist's tint), as on the screens
  // the setlist opens from; the artist's name is in the page and shows in the bar once it has
  // scrolled under it. The iPad and a long-press peek keep the setlist's own top bar.
  const { isTablet } = useTabletLayout();
  const isPreview = useIsPreview();
  const nativeBar = !isTablet && !isPreview;
  const tint = useArtistTint(setlist?.artist?.mbid);
  const scrollTitle = useScrollTitle(
    setlist ? setlist.artist?.name || t('common.unknownArtist') : '',
    tint?.accent,
  );
  const edges = nativeBar ? (['left', 'right'] as const) : (['top', 'left', 'right'] as const);

  // Also while it loads and when it isn't found. Header options outlive the branch that set
  // them (an iPad window can grow past the phone width), so each branch sets them. A peek
  // can't set any.
  const bar = isPreview ? null : (
    <Stack.Screen options={nativeBar ? scrollTitle.options : { headerShown: false }} />
  );

  if (loading) {
    return (
      <>
        {bar}
        <SetlistSkeleton underNativeBar={nativeBar} />
      </>
    );
  }

  if (!setlist) {
    return (
      <SafeAreaView edges={edges} style={[styles.container, styles.notFound]}>
        {bar}
        <Text style={styles.errorText}>{t('setlist.notFound')}</Text>
      </SafeAreaView>
    );
  }

  const content = (
    <Setlist
      setlist={setlist}
      sets={sets}
      onBackPress={nativeBar ? undefined : () => router.back()}
      scrollTitle={nativeBar ? scrollTitle : undefined}
    />
  );

  return (
    <SafeAreaView edges={edges} style={styles.container} testID="setlist-screen">
      {bar}
      {/* Phone: no wrapper, so the native bar still finds the scroll view under it. */}
      {isTablet ? (
        <View style={styles.readingColumn} testID="setlist-reading-column">
          {content}
        </View>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}
