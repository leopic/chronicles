import { View, Text, StyleSheet, Pressable } from 'react-native';
import type { SortOption } from '@/utils/sort';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import { TOUCH_TARGET } from '@/utils/touchTarget';
import { Space } from '@/utils/spacing';
import { Radius } from '@/utils/radius';

type Props = {
  options: { value: SortOption; label: string }[];
  selected: SortOption;
  onSelect: (option: SortOption) => void;
};

// The sort pills of the place lists (Continents, Countries, Cities) on iPad and Android; an
// iPhone picks the order from the Sort By menu in the bar (see sortMenuInHeader).
export default function PlaceSortPills({ options, selected, onSelect }: Props) {
  const colors = useChronicleColors();
  const styles = StyleSheet.create({
    sortPills: {
      flexDirection: 'row',
      gap: Space.s8,
      paddingHorizontal: Space.edge,
      paddingBottom: Space.s12,
      paddingTop: Space.s12,
    },
    pill: {
      minHeight: TOUCH_TARGET,
      justifyContent: 'center',
      borderRadius: Radius.full,
      paddingHorizontal: Space.s12,
      borderWidth: 1,
    },
    pillActive: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.accent,
    },
    pillInactive: {
      backgroundColor: 'transparent',
      borderColor: colors.border,
    },
    pillTextActive: {
      ...Type.footnote,
      color: colors.accent,
    },
    pillTextInactive: {
      ...Type.footnote,
      color: colors.textMuted,
    },
  });

  return (
    <View style={styles.sortPills}>
      {options.map((option) => (
        <Pressable
          key={option.value}
          style={({ pressed }) => [
            styles.pill,
            selected === option.value ? styles.pillActive : styles.pillInactive,
            { opacity: pressed ? 0.7 : 1 },
          ]}
          onPress={() => onSelect(option.value)}
          accessibilityRole="button"
          accessibilityState={{ selected: selected === option.value }}
          accessibilityLabel={option.label}
        >
          <Text style={selected === option.value ? styles.pillTextActive : styles.pillTextInactive}>
            {option.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
