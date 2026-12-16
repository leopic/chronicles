import { View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useChronicleColors } from '@/utils/colors';
import { Icon } from '@/components/ui';
import type { SettingsStyles } from './useSettingsStyles';
import { IconSize } from '@/utils/iconSize';

// The iPad's own header for Settings and the screens it opens; phones use the native bar.
export default function SettingsHeader({
  styles,
  title,
}: {
  styles: SettingsStyles;
  title: string;
}) {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  const router = useRouter();
  return (
    <View style={styles.header}>
      <Pressable
        style={({ pressed }) => [styles.backButton, { opacity: pressed ? 0.7 : 1 }]}
        onPress={() => router.back()}
        testID="back-button"
        accessibilityRole="button"
        accessibilityLabel={t('common.goBack')}
      >
        <Icon
          sf="chevron.left"
          md="chevron-back-outline"
          size={IconSize.title3}
          color={colors.accent}
        />
      </Pressable>
      <Text style={styles.headerTitle}>{title}</Text>
    </View>
  );
}
