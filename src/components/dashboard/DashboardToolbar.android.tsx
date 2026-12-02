import { Stack } from 'expo-router';
import HeaderActions from './HeaderActions';

// Android: Stack.Toolbar needs '@expo/ui' there, which the app does not ship, and it throws
// while rendering. So the bar holds the JS HeaderActions instead.
export default function DashboardToolbar() {
  return <Stack.Screen options={{ headerRight: () => <HeaderActions /> }} />;
}
