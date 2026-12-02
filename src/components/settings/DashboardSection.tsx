import { View, Text, Switch } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useChronicleColors } from '@/utils/colors';
import { setShowOnThisDayCard, useShowOnThisDayCard } from '@/settings/onThisDayCard';
import type { SettingsStyles } from './useSettingsStyles';

type Props = { styles: SettingsStyles };

// Settings opens over the dashboard, which has already read the stored value.
export default function DashboardSection({ styles }: Props) {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  const showOnThisDay = useShowOnThisDayCard();
  return (
    <>
      <Text style={styles.sectionLabel}>{t('settings.dashboard')}</Text>
      <View style={[styles.row, styles.rowFirst]}>
        <View style={styles.rowValueColumn}>
          <Text style={styles.rowValueText}>{t('settings.showOnThisDay')}</Text>
          <Text style={styles.rowDetail}>{t('settings.showOnThisDayDetail')}</Text>
        </View>
        <Switch
          testID="settings-on-this-day-switch"
          value={showOnThisDay}
          onValueChange={(value) => void setShowOnThisDayCard(value)}
          trackColor={{ true: colors.accent }}
          accessibilityLabel={t('settings.showOnThisDay')}
        />
      </View>
    </>
  );
}
