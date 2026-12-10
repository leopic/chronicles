import {} from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import SkeletonBox from '@/components/SkeletonBox';
import { useChronicleColors } from '@/utils/colors';
import { Space } from '@/utils/spacing';
import { Radius } from '@/utils/radius';
import { PhotoSize } from '@/utils/photoSize';
import { Type } from '@/utils/typography';

interface Props {
  showHeader?: boolean;
  /**
   * Phone: the screen's native bar holds the back button, and the header (without one) scrolls
   * with the chapters under it, like the timeline that follows.
   */
  underNativeBar?: boolean;
  /** Under the native bar: room for the Android bar, which lies over the page (the screen's
   * scrollTitle.contentTop, 0 on iOS). */
  contentTop?: number;
  /** Under the native bar: the artist's header, a row set a little down (the venue's is the name
   * and visits only). */
  artist?: boolean;
  /** With `artist`: the round photo next to the name (an artist with no photo behind the
   * header), so the header doesn't grow when the page loads. */
  photo?: boolean;
}

function buildStyles(colors: ReturnType<typeof useChronicleColors>) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      paddingHorizontal: Space.edge,
      paddingVertical: Space.s12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    // Like the loaded page's header: no top padding (the bar is above it), the row a little down.
    pageHeader: {
      paddingHorizontal: Space.edge,
      paddingBottom: Space.s12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    textLine: {
      justifyContent: 'center',
    },
    // Like the artist's artistRow.
    artistRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.s12,
      marginTop: Space.s4,
    },
    photo: {
      width: PhotoSize.header,
      height: PhotoSize.header,
    },
    yearChapter: {
      marginTop: Space.s20,
      marginHorizontal: Space.edge,
    },
    spine: {
      marginLeft: Space.s32,
      paddingLeft: Space.s20,
      borderLeftWidth: 1.5,
      borderLeftColor: colors.border,
    },
    spineEntry: {
      paddingVertical: Space.s12,
      flexDirection: 'row',
      gap: Space.s8,
    },
    spineEntryColumn: {
      flex: 1,
    },
  });
}

function SpineEntry({ styles }: { styles: ReturnType<typeof buildStyles> }) {
  return (
    <View style={styles.spineEntry}>
      <View style={styles.spineEntryColumn}>
        <SkeletonBox width={52} height={10} borderRadius={Radius.full} />
        <SkeletonBox
          width={130}
          height={15}
          borderRadius={Radius.full}
          style={{ marginTop: Space.s4 }}
        />
        <SkeletonBox
          width={100}
          height={12}
          borderRadius={Radius.full}
          style={{ marginTop: Space.s4 }}
        />
      </View>
    </View>
  );
}

function YearChapter({
  styles,
  entryCount,
  dim,
}: {
  styles: ReturnType<typeof buildStyles>;
  entryCount: number;
  dim: boolean;
}) {
  return (
    <>
      <View style={styles.yearChapter}>
        <SkeletonBox
          width={90}
          height={40}
          borderRadius={Radius.full}
          style={{ opacity: dim ? 0.25 : 0.4 }}
        />
        <SkeletonBox
          width={70}
          height={11}
          borderRadius={Radius.full}
          style={{ marginTop: Space.s4 }}
        />
      </View>
      <View style={styles.spine}>
        {Array.from({ length: entryCount }).map((_, i) => (
          <SpineEntry key={i} styles={styles} />
        ))}
      </View>
    </>
  );
}

export default function ConcertListSkeleton({
  showHeader = true,
  underNativeBar = false,
  contentTop = 0,
  artist = false,
  photo = false,
}: Props) {
  const colors = useChronicleColors();
  const styles = buildStyles(colors);

  if (underNativeBar) {
    return (
      <SafeAreaView edges={['left', 'right']} style={styles.container} testID="loading-skeleton">
        <ScrollView testID="loading-skeleton-scroll" contentInsetAdjustmentBehavior="automatic">
          <View style={{ height: contentTop }} testID="loading-skeleton-content-top" />
          <View style={styles.pageHeader}>
            <View style={artist ? styles.artistRow : undefined} testID="loading-skeleton-header">
              {artist && photo && (
                <View style={styles.photo} testID="loading-skeleton-photo">
                  <SkeletonBox
                    width={PhotoSize.header}
                    height={PhotoSize.header}
                    borderRadius={Radius.full}
                  />
                </View>
              )}
              {/* One text line each, as tall as the name and the counts under it. */}
              <View>
                <View
                  style={[styles.textLine, { height: Type.title1.lineHeight }]}
                  testID="loading-skeleton-name"
                >
                  <SkeletonBox width={180} height={22} borderRadius={Radius.full} />
                </View>
                <View
                  style={[styles.textLine, { height: Type.subheadline.lineHeight }]}
                  testID="loading-skeleton-counts"
                >
                  <SkeletonBox width={140} height={13} borderRadius={Radius.full} />
                </View>
              </View>
            </View>
          </View>
          <YearChapter styles={styles} entryCount={3} dim={false} />
          <YearChapter styles={styles} entryCount={2} dim={true} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={styles.container}
      testID="loading-skeleton"
    >
      {showHeader && (
        <View style={styles.header}>
          <SkeletonBox
            width={48}
            height={13}
            borderRadius={Radius.sm}
            style={{ marginBottom: Space.s4 }}
          />
          <SkeletonBox width={180} height={22} borderRadius={Radius.full} />
          <SkeletonBox
            width={140}
            height={13}
            borderRadius={Radius.full}
            style={{ marginTop: Space.s4 }}
          />
        </View>
      )}

      <YearChapter styles={styles} entryCount={3} dim={false} />
      <YearChapter styles={styles} entryCount={2} dim={true} />
    </SafeAreaView>
  );
}
