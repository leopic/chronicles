import { Platform, type ViewStyle } from 'react-native';
import { Radius } from './radius';
import { Space } from './spacing';

// Sort and filter chips: a pill on iOS, Material's 8 dp filter chip on Android. Apart from
// radius.ts, which loads without React Native.
export const CHIP_RADIUS = Platform.OS === 'android' ? Radius.sm : Radius.full;

// A chip's row: room for the check a selected chip shows on Android (ChipCheck).
export const CHIP_ROW: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: Space.s4 };

// Material 3 marks a selected filter chip with its fill and a check, not an outline.
export const CHIP_SELECTED: ViewStyle =
  Platform.OS === 'android' ? { borderColor: 'transparent' } : {};
