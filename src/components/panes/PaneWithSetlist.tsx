import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import SetlistDetailPane from '@/components/panes/SetlistDetailPane';

interface Props {
  /** The setlist a row of the pane opened, or null to show the pane's own list. */
  concertId: string | null;
  onBack: () => void;
  children: ReactNode;
}

/**
 * A detail pane (artist, venue) that opens a setlist in place on a wide screen, so the list on the
 * left stays (#406). The setlist lies over the pane's own content, which stays mounted: back
 * returns to the same scroll spot. VoiceOver skips the covered content.
 */
export default function PaneWithSetlist({ concertId, onBack, children }: Props) {
  const covered = !!concertId;
  return (
    <View style={styles.fill}>
      <View
        style={styles.fill}
        accessibilityElementsHidden={covered}
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {concertId ? (
        <View style={StyleSheet.absoluteFill} testID="pane-setlist">
          <SetlistDetailPane concertId={concertId} onBack={onBack} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
