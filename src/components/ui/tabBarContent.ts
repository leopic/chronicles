import { Platform, StyleSheet } from 'react-native';
import { Space, TAB_BAR_PADDING } from '@/utils/spacing';

const styles = StyleSheet.create({
  // A list that scrolls under the floating tab bar on its own: its end has to clear the bar.
  underTabBar: { paddingBottom: TAB_BAR_PADDING },
  // With contentInsetAdjustmentBehavior="automatic", iOS already moves the end above the tab bar,
  // so the bar's room on top of that left a gap as tall as the bar. Only a normal end margin.
  insetByIOS: { paddingBottom: Space.s16 },
});

/**
 * Content style for lists that scroll under the floating tab bar. Pass whether the list has
 * contentInsetAdjustmentBehavior="automatic".
 */
export function tabBarRoom(automaticInset: boolean) {
  return automaticInset && Platform.OS === 'ios' ? styles.insetByIOS : styles.underTabBar;
}
