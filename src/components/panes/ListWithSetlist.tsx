import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import SetlistDetailPane from '@/components/panes/SetlistDetailPane';
import { useChronicleColors } from '@/utils/colors';

interface Props {
  /** Wide screen: the list on the left and the setlist next to it. Otherwise only the list. */
  split: boolean;
  /** The list's width when split (useTabletLayout's sidebarWidth, so it sits on the Duo's fold). */
  width: number;
  /** The setlist a row picked, or null for the pane's hint. */
  concertId: string | null;
  children: ReactNode;
}

/**
 * A pushed concert list (an artist's, a venue's) on a wide screen: its rows open the setlist on
 * the right, as the Concerts tab does, so the list stays in view (#406).
 */
export default function ListWithSetlist({ split, width, concertId, children }: Props) {
  const colors = useChronicleColors();
  // The same views either way, so the list keeps its scroll spot (and the photo stays) when the
  // window grows or shrinks, as when the Duo opens.
  return (
    <View style={styles.row}>
      <View
        style={split ? [styles.list, { width, borderRightColor: colors.border }] : styles.fill}
        testID={split ? 'split-list' : undefined}
      >
        {children}
      </View>
      {split && (
        <View style={styles.fill} testID="split-setlist">
          <SetlistDetailPane concertId={concertId} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  // Holds the list's photo and glow, which lie over its top.
  list: { borderRightWidth: 1, overflow: 'hidden' },
  fill: { flex: 1 },
});
