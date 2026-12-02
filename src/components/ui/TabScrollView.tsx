import type { Ref } from 'react';
import { ScrollView, type ScrollViewInstance, type ScrollViewProps } from 'react-native';
import { tabBarRoom } from './tabBarContent';

export default function TabScrollView({
  contentContainerStyle,
  ...props
}: ScrollViewProps & { ref?: Ref<ScrollViewInstance> }) {
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        tabBarRoom(props.contentInsetAdjustmentBehavior === 'automatic'),
        contentContainerStyle,
      ]}
      {...props}
    />
  );
}
