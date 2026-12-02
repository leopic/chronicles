import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

// Settings as a native header button, next to the large title (phone). Pull to refresh syncs.
// The empty state and the iPad keep HeaderActions in their own top bar.
export default function DashboardToolbar() {
  const router = useRouter();
  const { t } = useTranslation();
  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button
        icon="gearshape"
        accessibilityLabel={t('dashboard.openSettings')}
        onPress={() => router.push('/(home)/settings')}
      />
    </Stack.Toolbar>
  );
}
