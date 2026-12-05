import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import CitiesMapView from '@/components/CitiesMapView';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import { BackButton } from '@/components/ui';
import { Space } from '@/utils/spacing';
import { useMapBarOptions } from '@/utils/largeTitle';
import { useTabletLayout } from '@/utils/tablet';

export default function CitiesMapScreen() {
  const colors = useChronicleColors();
  const { t } = useTranslation();
  const router = useRouter();
  // On a phone the native bar holds the back button and the title, over the map (see
  // useMapBarOptions); a swipe back then doesn't bring the Cities title in over it. The iPad
  // keeps this header.
  const { isTablet } = useTabletLayout();
  const nativeBar = !isTablet;
  const barOptions = useMapBarOptions(t('map.title'));

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      paddingHorizontal: Space.edge,
      // The back button's 44 pt target already adds space above its text.
      paddingTop: Space.s4,
      paddingBottom: Space.s12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    title: {
      ...Type.title1,
      color: colors.textPrimary,
    },
    subtitle: {
      ...Type.subheadline,
      color: colors.textSecondary,
    },
    mapWrapper: {
      flex: 1,
    },
  });

  return (
    <SafeAreaView
      edges={nativeBar ? ['left', 'right'] : ['top', 'left', 'right']}
      style={styles.container}
      testID="map-screen"
    >
      {/* Options outlive the render that set them (an iPad window can grow past the phone
          width), so both layouts set them. */}
      <Stack.Screen options={nativeBar ? barOptions : { headerShown: false }} />
      {!nativeBar && (
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} />
          <Text style={styles.title}>{t('map.title')}</Text>
          <Text style={styles.subtitle}>{t('map.subtitle')}</Text>
        </View>
      )}

      <View style={styles.mapWrapper}>
        <CitiesMapView />
      </View>
    </SafeAreaView>
  );
}
