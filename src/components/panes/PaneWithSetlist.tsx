import { useEffect, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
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
  // Android's Back closes the setlist first, as it did when the setlist was its own screen. Only
  // while this tab shows: the other tabs stay mounted.
  const isFocused = useIsFocused();
  useEffect(() => {
    if (!covered || !isFocused) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [covered, isFocused, onBack]);
  return (
    <View style={styles.fill}>
      <View
        style={styles.fill}
        testID="pane-content"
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
