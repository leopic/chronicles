import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Icon } from '@/components/ui';
import { useChronicleColors } from '@/utils/colors';
import { TOUCH_TARGET } from '@/utils/touchTarget';
import { IconSize } from '@/utils/iconSize';

interface MapButtonProps {
  testID: string;
  accessibilityLabel: string;
  onPress: () => void;
  // The artist's photo color on the artist screen; the theme accent elsewhere.
  color?: string;
}

const styles = StyleSheet.create({
  target: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

// The map button where the bar is ours: the iPad's inline header and Android's bar. The iPhone
// gets a Stack.Toolbar.Button with the same icon instead.
export default function MapButton({ testID, accessibilityLabel, onPress, color }: MapButtonProps) {
  const colors = useChronicleColors();
  return (
    <Pressable
      testID={testID}
      style={({ pressed }) => [styles.target, { opacity: pressed ? 0.7 : 1 }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Icon sf="map" md="map-outline" size={IconSize.title3} color={color ?? colors.accent} />
    </Pressable>
  );
}
