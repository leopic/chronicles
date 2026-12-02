import { Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { findNativeHeader } from '../../../test/screen';
// Jest resolves the iOS files, so the Android variant is imported by its full name.
import DashboardToolbar from '@/components/dashboard/DashboardToolbar.android';

// On Android Stack.Toolbar throws without '@expo/ui', so the dashboard puts the JS buttons
// in the header instead. Without it a phone on Android could not open settings. Pull to
// refresh syncs, so there is no sync button.
it('puts settings in the header on Android', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <View testID="dashboard-body">
        <Stack.Screen options={{ headerShown: true, title: 'Chronicles' }} />
        <DashboardToolbar />
      </View>
    ),
    '(home)/settings': () => <Text>settings route</Text>,
  });

  const settings = await screen.findByLabelText('Open settings');
  expect(screen.queryByLabelText('Sync concert data')).toBeNull();
  // In the header, not drawn over the content, and the title set beside it survives.
  expect(within(screen.getByTestId('dashboard-body')).queryByLabelText('Open settings')).toBeNull();
  expect(findNativeHeader('Chronicles')).toBeTruthy();

  await fireEvent.press(settings);
  expect(await screen.findByText('settings route')).toBeTruthy();
});
