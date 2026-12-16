import { useEffect } from 'react';
import { View, Text, Pressable, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Icon, TabScrollView } from '@/components/ui';
import { useSettingsStyles } from '@/components/settings/useSettingsStyles';
import SettingsHeader from '@/components/settings/SettingsHeader';
import { useChronicleColors } from '@/utils/colors';
import { IconSize } from '@/utils/iconSize';
import { useLargeTitleOptions } from '@/utils/largeTitle';
import { useTabletLayout } from '@/utils/tablet';
import {
  loadSongNumbering,
  setSongNumbering,
  useSongNumbering,
  type SongNumbering,
} from '@/settings/songNumbering';
import {
  loadShowSongPlayCounts,
  setShowSongPlayCounts,
  useShowSongPlayCounts,
} from '@/settings/songPlayCounts';
import {
  loadShowOnThisDayCard,
  setShowOnThisDayCard,
  useShowOnThisDayCard,
} from '@/settings/onThisDayCard';

// The two ways to number songs, whole show first: it is the default.
const NUMBERINGS: { value: SongNumbering; label: string; detail: string }[] = [
  { value: 'show', label: 'display.numberShow', detail: 'display.numberShowDetail' },
  { value: 'set', label: 'display.numberSet', detail: 'display.numberSetDetail' },
];

// Settings → Display: how setlists and the dashboard look. Each choice is a device setting
// that open screens read as it changes.
export default function DisplayScreen() {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  const styles = useSettingsStyles();
  const { isTablet } = useTabletLayout();
  // As in Settings: the native large title on a phone, our own header on the iPad.
  const nativeHeader = !isTablet;
  const largeTitle = useLargeTitleOptions(t('display.title'));

  const numbering = useSongNumbering();
  const showPlayCounts = useShowSongPlayCounts();
  const showOnThisDay = useShowOnThisDayCard();

  useEffect(() => {
    void loadSongNumbering();
    void loadShowSongPlayCounts();
    void loadShowOnThisDayCard();
  }, []);

  return (
    <SafeAreaView
      edges={nativeHeader ? ['left', 'right'] : ['top', 'left', 'right']}
      style={styles.container}
    >
      <Stack.Screen options={nativeHeader ? largeTitle : { headerShown: false }} />
      {!nativeHeader && <SettingsHeader styles={styles} title={t('display.title')} />}
      <TabScrollView
        testID="display-scroll"
        showsVerticalScrollIndicator={false}
        // Under the native large title: see useLargeTitleOptions.
        contentInsetAdjustmentBehavior={nativeHeader ? 'automatic' : undefined}
      >
        {/* ── Setlists: how songs are numbered, then the play counts ───── */}
        <Text style={styles.sectionLabel} accessibilityRole="header">
          {t('display.setlists')}
        </Text>
        <View accessibilityRole="radiogroup">
          {NUMBERINGS.map(({ value, label, detail }, index) => {
            const selected = numbering === value;
            return (
              <Pressable
                key={value}
                testID={`display-numbering-${value}`}
                style={({ pressed }) => [
                  styles.row,
                  index === 0 && styles.rowFirst,
                  { opacity: pressed ? 0.7 : 1 },
                ]}
                onPress={() => void setSongNumbering(value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                // A label replaces the row's text, so the hint reads the detail line.
                accessibilityLabel={t(label)}
                accessibilityHint={t(detail)}
              >
                <View style={styles.rowValueColumn}>
                  <Text style={styles.rowValueText}>{t(label)}</Text>
                  <Text style={styles.rowDetail}>{t(detail)}</Text>
                </View>
                {selected && (
                  <Icon sf="checkmark" md="checkmark" size={IconSize.body} color={colors.accent} />
                )}
              </Pressable>
            );
          })}
        </View>

        <View style={styles.row}>
          <View style={styles.rowValueColumn}>
            <Text style={styles.rowValueText}>{t('display.showPlayCounts')}</Text>
            <Text style={styles.rowDetail}>{t('display.showPlayCountsDetail')}</Text>
          </View>
          <Switch
            testID="display-play-counts-switch"
            value={showPlayCounts}
            onValueChange={(value) => void setShowSongPlayCounts(value)}
            trackColor={{ true: colors.accent }}
            accessibilityLabel={t('display.showPlayCounts')}
          />
        </View>

        {/* ── Dashboard ────────────────────────────────────────────────── */}
        <Text style={styles.sectionLabel} accessibilityRole="header">
          {t('display.dashboard')}
        </Text>
        <View style={[styles.row, styles.rowFirst]}>
          <View style={styles.rowValueColumn}>
            <Text style={styles.rowValueText}>{t('display.showOnThisDay')}</Text>
            <Text style={styles.rowDetail}>{t('display.showOnThisDayDetail')}</Text>
          </View>
          <Switch
            testID="display-on-this-day-switch"
            value={showOnThisDay}
            onValueChange={(value) => void setShowOnThisDayCard(value)}
            trackColor={{ true: colors.accent }}
            accessibilityLabel={t('display.showOnThisDay')}
          />
        </View>
      </TabScrollView>
    </SafeAreaView>
  );
}
