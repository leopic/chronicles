import {} from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import SkeletonBox from '@/components/SkeletonBox';
import { useChronicleColors } from '@/utils/colors';
import { Space } from '@/utils/spacing';
import { Radius } from '@/utils/radius';

function SetDivider({ styles }: { styles: ReturnType<typeof buildStyles> }) {
  return (
    <View style={styles.dividerRow}>
      <SkeletonBox width="100%" height={1} style={styles.dividerLine} />
      <SkeletonBox width={64} height={10} borderRadius={Radius.full} />
      <SkeletonBox width="100%" height={1} style={styles.dividerLine} />
    </View>
  );
}

function SongRow({ styles }: { styles: ReturnType<typeof buildStyles> }) {
  return (
    <View style={styles.songRow}>
      <SkeletonBox width={20} height={11} borderRadius={Radius.full} />
      <SkeletonBox width="55%" height={14} borderRadius={Radius.full} />
    </View>
  );
}

function buildStyles(colors: ReturnType<typeof useChronicleColors>) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    backBar: {
      paddingHorizontal: Space.edge,
      paddingVertical: Space.s12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    backBarRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.s12,
    },
    titleRow: {
      paddingHorizontal: Space.edge,
      paddingTop: Space.s8,
    },
    heroBlock: {
      paddingHorizontal: Space.edge,
      paddingVertical: Space.s16,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    songList: {
      flex: 1,
      paddingTop: Space.s16,
    },
    dividerRow: {
      paddingHorizontal: Space.edge,
      flexDirection: 'row',
      gap: Space.s8,
      alignItems: 'center',
      marginBottom: Space.s12,
    },
    dividerLine: {
      flex: 1,
    },
    songRow: {
      paddingVertical: Space.s12,
      paddingHorizontal: Space.edge,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      flexDirection: 'row',
      gap: Space.s12,
    },
    encoreDivider: {
      marginTop: Space.s16,
    },
  });
}

interface Props {
  /**
   * On a phone the setlist opens under the native bar, which holds the back button: the
   * artist's name sits in the page, above the venue and date, and scrolls with them.
   */
  underNativeBar?: boolean;
}

export default function SetlistSkeleton({ underNativeBar = false }: Props) {
  const colors = useChronicleColors();
  const styles = buildStyles(colors);

  const body = (
    <>
      <View style={styles.heroBlock}>
        <SkeletonBox width={200} height={18} borderRadius={Radius.full} />
        <SkeletonBox
          width={150}
          height={13}
          borderRadius={Radius.full}
          style={{ marginTop: Space.s4 }}
        />
        <SkeletonBox
          width={120}
          height={13}
          borderRadius={Radius.full}
          style={{ marginTop: Space.s4 }}
        />
        <SkeletonBox
          width={100}
          height={11}
          borderRadius={Radius.full}
          style={{ marginTop: Space.s8 }}
        />
      </View>

      <View style={styles.songList}>
        <SetDivider styles={styles} />
        {Array.from({ length: 6 }).map((_, i) => (
          <SongRow key={i} styles={styles} />
        ))}

        <View style={styles.encoreDivider}>
          <SetDivider styles={styles} />
        </View>
        {Array.from({ length: 2 }).map((_, i) => (
          <SongRow key={i} styles={styles} />
        ))}
      </View>
    </>
  );

  if (underNativeBar) {
    return (
      <SafeAreaView edges={['left', 'right']} style={styles.container} testID="loading-skeleton">
        <ScrollView testID="setlist-skeleton-scroll" contentInsetAdjustmentBehavior="automatic">
          <View style={styles.titleRow}>
            <SkeletonBox width={180} height={28} borderRadius={Radius.full} />
          </View>
          {body}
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
      <View style={styles.backBar}>
        <View style={styles.backBarRow}>
          <SkeletonBox width={48} height={14} borderRadius={Radius.sm} />
          <SkeletonBox width={160} height={20} borderRadius={Radius.full} />
        </View>
      </View>

      {body}
    </SafeAreaView>
  );
}
