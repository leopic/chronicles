import { useState, type ReactNode } from 'react';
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

/**
 * The concert a row picked for the pane, and whose list it is. Only a concert of this list shows,
 * and only next to it: the screen can take another artist or venue (its old concerts stay until
 * the new ones load), a sync can drop the concert, and a phone has no pane.
 */
export function usePickedConcert(owner: string, concerts: { id: string }[], split: boolean) {
  const [picked, setPicked] = useState<{ owner: string; concertId: string } | null>(null);
  const isShown =
    split && picked?.owner === owner && concerts.some((c) => c.id === picked.concertId);
  return {
    shownConcertId: isShown ? picked.concertId : null,
    pick: (concertId: string) => setPicked({ owner, concertId }),
  };
}
