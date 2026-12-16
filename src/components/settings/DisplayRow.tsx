import { View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Chevron } from '@/components/ui';
import type { SettingsStyles } from './useSettingsStyles';

// One row that opens Settings → Display, where the choices about how things look live.
export default function DisplayRow({ styles }: { styles: SettingsStyles }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <>
      <View style={styles.sectionSpacer} />
      <Pressable
        testID="settings-display-row"
        style={({ pressed }) => [styles.row, styles.rowFirst, { opacity: pressed ? 0.7 : 1 }]}
        onPress={() => router.push('/(home)/display')}
        accessibilityRole="button"
        accessibilityLabel={t('settings.display')}
        accessibilityHint={t('settings.displayDetail')}
      >
        <View style={styles.rowValueColumn}>
          <Text style={styles.rowValueText}>{t('settings.display')}</Text>
          <Text style={styles.rowDetail}>{t('settings.displayDetail')}</Text>
        </View>
        <Chevron style={styles.rowChevron} />
      </Pressable>
    </>
  );
}
