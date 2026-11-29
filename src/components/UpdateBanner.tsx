import { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { NativeTabs } from 'expo-router/native-tabs';
import * as Updates from 'expo-updates';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import { Space } from '@/utils/spacing';
import { Corner } from '@/utils/radius';

// Height of the iOS 26 tab bar above the bottom safe area (measured on an iPhone 17 Pro).
// The floating card (UpdateBanner) sits just above it, so it never covers a screen's header or
// back button. An iPhone on iOS 26 uses the tab bar's accessory instead (UpdateAccessory).
const TAB_BAR_HEIGHT = 62;

// Builds look for an update only at a cold launch, and run it at the next one. This also
// looks when the app comes back to the foreground, and offers a restart once an update has
// downloaded, so a fix shows up without killing the app.
export function useUpdatePrompt() {
  const { t } = useTranslation();
  const { isUpdatePending, isRestarting, downloadedUpdate } = Updates.useUpdates();
  const pendingKey = downloadedUpdate?.updateId ?? 'pending';
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const visible = isUpdatePending && dismissedKey !== pendingKey;

  // A View with an alert role is not announced on iOS, so say it once when it appears.
  useEffect(() => {
    if (visible) AccessibilityInfo.announceForAccessibility(t('updates.ready'));
  }, [visible, t]);

  useEffect(() => {
    // Only builds with a channel can get updates: not a dev client, not the E2E build.
    if (!Updates.isEnabled || !Updates.channel) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void (async () => {
        try {
          const { isAvailable } = await Updates.checkForUpdateAsync();
          if (isAvailable) await Updates.fetchUpdateAsync();
        } catch (error) {
          // Offline, for example; the next launch or foreground tries again.
          console.warn('Update check failed:', error);
        }
      })();
    });
    return () => subscription.remove();
  }, []);

  return {
    visible,
    isRestarting,
    later: () => setDismissedKey(pendingKey),
    restart: () => {
      Updates.reloadAsync().catch((error: unknown) => {
        console.warn('Restart failed:', error);
      });
    },
  };
}

type Prompt = ReturnType<typeof useUpdatePrompt>;

function RestartButton({ prompt }: { prompt: Prompt }) {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  return (
    <Pressable
      style={({ pressed }) => [
        styles.restart,
        { backgroundColor: colors.accent, opacity: pressed || prompt.isRestarting ? 0.7 : 1 },
      ]}
      disabled={prompt.isRestarting}
      onPress={prompt.restart}
      accessibilityRole="button"
    >
      <Text style={[styles.restartText, { color: colors.textOnAccent }]}>
        {t('updates.restart')}
      </Text>
    </Pressable>
  );
}

function LaterButton({ prompt }: { prompt: Prompt }) {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  return (
    <Pressable
      onPress={prompt.later}
      accessibilityRole="button"
      hitSlop={{ top: 14, bottom: 14, left: 8, right: 8 }}
    >
      <Text style={[styles.later, { color: colors.textSecondary }]}>{t('updates.later')}</Text>
    </Pressable>
  );
}

// iOS 26 on a phone: the prompt is the tab bar's bottom accessory, where the Music app puts its
// mini player. iOS draws the glass around it, above the tab bar, and next to the shrunk bar
// while a list scrolls (minimizeBehavior). There it is narrow: the title and Restart only.
// iOS keeps a copy for each placement, so the state lives in useUpdatePrompt, not here.
export function UpdateAccessory({ prompt }: { prompt: Prompt }) {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  const inline = NativeTabs.BottomAccessory.usePlacement() === 'inline';
  return (
    <View style={styles.accessory} accessibilityRole="alert" testID="update-accessory">
      <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
        {t('updates.ready')}
      </Text>
      {!inline && <LaterButton prompt={prompt} />}
      <RestartButton prompt={prompt} />
    </View>
  );
}

// Elsewhere (iPad, Android, iOS before 26): a card that floats above the tab bar.
export function UpdateBanner({ prompt }: { prompt: Prompt }) {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.banner,
        {
          bottom: insets.bottom + TAB_BAR_HEIGHT + Space.s8,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          boxShadow: `0 6px 20px ${colors.shadow}`,
        },
      ]}
      accessibilityRole="alert"
      testID="update-banner"
    >
      <Text style={[styles.title, { color: colors.textPrimary }]}>{t('updates.ready')}</Text>
      <LaterButton prompt={prompt} />
      <RestartButton prompt={prompt} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: Space.edge,
    right: Space.edge,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.s12,
    paddingVertical: Space.s12,
    paddingLeft: Space.s16,
    paddingRight: Space.s12,
    ...Corner.md,
    borderWidth: 1,
  },
  accessory: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.s12,
    paddingLeft: Space.s16,
    paddingRight: Space.s8,
  },
  title: { ...Type.headline, flex: 1 },
  later: { ...Type.body, paddingHorizontal: Space.s4 },
  restart: {
    paddingHorizontal: Space.s16,
    paddingVertical: Space.s8,
    ...Corner.sm,
  },
  restartText: { ...Type.headline },
});
