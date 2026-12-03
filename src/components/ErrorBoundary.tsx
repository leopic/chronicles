import { Text, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ErrorBoundaryProps } from 'expo-router';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import { useTranslation } from 'react-i18next';
import { useEffect } from 'react';
import { Observe } from 'expo-observe';
import { Space } from '@/utils/spacing';
import { Corner } from '@/utils/radius';

// Layouts export this as `ErrorBoundary`: Expo Router catches the error itself and renders
// it with the error and a retry callback, so it has no children and keeps no state.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { t } = useTranslation();
  const colors = useChronicleColors();

  // Render errors never reach the global error handler EAS Observe installs, so report the
  // one Expo Router caught here. reportError never throws.
  // Observe sends non-fatal errors only when the app goes to the background, so send it now:
  // an error on screen reaches the dashboard without leaving the app. An event it misses
  // still goes out on the next background.
  useEffect(() => {
    Observe.reportError(error);
    Observe.dispatchEvents().catch((dispatchError: unknown) => {
      console.warn('Observe dispatch failed:', dispatchError);
    });
  }, [error]);
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: Space.s24,
      backgroundColor: colors.background,
    },
    title: {
      ...Type.title1,
      color: colors.textPrimary,
      textAlign: 'center',
      marginBottom: Space.s8,
    },
    message: {
      ...Type.subheadline,
      color: colors.textSecondary,
      textAlign: 'center',
      marginBottom: Space.s8,
    },
    detail: {
      ...Type.caption,
      color: colors.textSecondary,
      textAlign: 'center',
      marginBottom: Space.s24,
    },
    button: {
      backgroundColor: colors.accent,
      paddingHorizontal: Space.s24,
      paddingVertical: Space.s12,
      ...Corner.sm,
    },
    buttonText: { ...Type.headline, color: colors.textOnAccent },
  });

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>
        {t('errorBoundary.title', { defaultValue: 'Ohhhhh, someone dropped the mic…' })}
      </Text>
      <Text style={styles.message}>{t('errorBoundary.message')}</Text>
      {/* The raw error stays, small, for a screenshot sent with a bug report. */}
      <Text style={styles.detail}>{error.message}</Text>
      <Pressable
        style={({ pressed }) => [styles.button, { opacity: pressed ? 0.7 : 1 }]}
        onPress={retry}
        accessibilityRole="button"
      >
        <Text style={styles.buttonText}>
          {t('errorBoundary.retry', { defaultValue: 'Try Again' })}
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}
