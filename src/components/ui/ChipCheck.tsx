import { Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { IconSize } from '@/utils/iconSize';
import { useChronicleColors } from '@/utils/colors';

/**
 * The check in front of a selected sort chip's label, as on a Material 3 filter chip. Android
 * only: iOS marks the chip with its fill. It takes the accent, as the selected label does. TalkBack skips it; the chip's selected state says it.
 */
export default function ChipCheck({ selected }: { selected: boolean }) {
  const colors = useChronicleColors();
  if (Platform.OS !== 'android' || !selected) return null;
  return (
    <Ionicons
      name="checkmark"
      size={IconSize.subheadline}
      color={colors.accent}
      testID="chip-check"
      importantForAccessibility="no"
      accessibilityElementsHidden
    />
  );
}
