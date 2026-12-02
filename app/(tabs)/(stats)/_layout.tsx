import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useLargeTitleOptions } from '@/utils/largeTitle';
import { useTabletLayout } from '@/utils/tablet';

export default function StatsLayout() {
  const { t } = useTranslation();
  const { isTablet } = useTabletLayout();
  const largeTitle = useLargeTitleOptions(t('stats.title'));
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* The phone's large title, set here so iOS builds the header with it: set only by the
          screen, it arrived a render late and the content jumped on the tab's first visit.
          The iPad draws its own header. */}
      {isTablet ? null : <Stack.Screen name="index" options={largeTitle} />}
    </Stack>
  );
}
