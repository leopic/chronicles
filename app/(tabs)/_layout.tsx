import { Platform } from 'react-native';
import { NativeTabs } from 'expo-router/native-tabs';
import { useTranslation } from 'react-i18next';
import { UpdateAccessory, UpdateBanner, useUpdatePrompt } from '@/components/UpdateBanner';

export { ErrorBoundary } from '@/components/ErrorBoundary';

export default function TabLayout() {
  const { t } = useTranslation();
  // Only the tabs offer a downloaded update: onboarding has no tab bar, and its buttons sit at
  // the bottom.
  const update = useUpdatePrompt();
  // The tab bar's bottom accessory exists from iOS 26 (react-native-screens draws it only there,
  // see its isIOS26OrHigher; where this says yes and it doesn't, no prompt shows at all). An iPad
  // has its tab bar at the top, so it keeps the floating card.
  const inAccessory =
    Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26 && !Platform.isPad;

  return (
    <>
      {/* Like the Music app: the tab bar shrinks to the open tab while a list scrolls down (iOS
          26). The top of the list, or a tap on it, brings it back. A tab you can't see is hidden
          with React Activity: it keeps its state and scroll, its effects stop, and a sync or a
          theme change renders it only after the open tab, at low priority. */}
      <NativeTabs
        disableTransparentOnScrollEdge
        minimizeBehavior="onScrollDown"
        activityEnabled
        // Android: every tab with its label, as the Material navigation bar has it.
        labelVisibilityMode="labeled"
      >
        {update.visible && inAccessory && (
          <NativeTabs.BottomAccessory>
            <UpdateAccessory prompt={update} />
          </NativeTabs.BottomAccessory>
        )}
        <NativeTabs.Trigger name="(home)">
          <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
          <NativeTabs.Trigger.Label>{t('dashboard.title')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="(concerts)">
          <NativeTabs.Trigger.Icon
            sf={{ default: 'music.note.list', selected: 'music.note.list' }}
            md="music_note"
          />
          <NativeTabs.Trigger.Label>{t('dashboard.concerts')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="(artists)">
          <NativeTabs.Trigger.Icon
            sf={{ default: 'person', selected: 'person.fill' }}
            md="person"
          />
          <NativeTabs.Trigger.Label>{t('dashboard.artists')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="(venues)">
          <NativeTabs.Trigger.Icon
            sf={{ default: 'mappin', selected: 'mappin.circle.fill' }}
            md="location_on"
          />
          <NativeTabs.Trigger.Label>{t('dashboard.venues')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="(stats)">
          <NativeTabs.Trigger.Icon
            sf={{ default: 'chart.bar', selected: 'chart.bar.fill' }}
            md="bar_chart"
          />
          <NativeTabs.Trigger.Label>{t('stats.title')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
      {update.visible && !inAccessory && <UpdateBanner prompt={update} />}
    </>
  );
}
