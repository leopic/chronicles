import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { useChronicleColors } from '@/utils/colors';

// iOS 26 draws a form sheet in glass when its content is clear; before 26 a clear sheet would
// have no background at all.
const glassSheets = Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26;

/**
 * Each tab's stack. Its screens draw their own header unless they ask for the native one, and
 * recognition/[id] opens as a native form sheet: grabber, swipe down to close, as tall as its
 * content.
 */
export default function TabStack() {
  const colors = useChronicleColors();
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen
        name="recognition/[id]"
        options={{
          presentation: 'formSheet',
          sheetGrabberVisible: true,
          sheetAllowedDetents: 'fitToContents',
          contentStyle: { backgroundColor: glassSheets ? 'transparent' : colors.surface },
        }}
      />
    </Stack>
  );
}
