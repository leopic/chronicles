import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import CityList from '@/components/CityList';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import DetailSkeleton from '@/components/skeletons/DetailSkeleton';
import ListSkeleton from '@/components/skeletons/ListSkeleton';
import { BackButton } from '@/components/ui';
import { Space } from '@/utils/spacing';
import { useLargeTitleOptions } from '@/utils/largeTitle';
import { useTabletLayout } from '@/utils/tablet';

// The country's flag from its two-letter code: two regional indicator symbols. None for a code
// that isn't two capital letters.
function flagEmoji(countryCode: string): string | undefined {
  const match = countryCode.match(/^([A-Z])([A-Z])$/);
  if (!match) return undefined;
  const [, first, second] = match;
  return String.fromCodePoint(
    0x1f1e6 + first.charCodeAt(0) - 65,
    0x1f1e6 + second.charCodeAt(0) - 65,
  );
}

interface CityWithStats {
  name: string;
  countryCode?: string;
  countryName: string;
  venueCount: number;
  lastConcertDate?: string;
  venues: string[];
}

export default function CountryDetailScreen() {
  const colors = useChronicleColors();
  const { t } = useTranslation();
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
    // Under the native large title: the title's own inset, as in the tabs' lists.
    largeTitleSubtitle: {
      ...Type.subheadline,
      color: colors.textSecondary,
      paddingHorizontal: Space.edge,
      paddingBottom: Space.s4,
    },
  });

  const router = useRouter();
  const params = useLocalSearchParams();
  const { country } = params;
  const { isTablet } = useTabletLayout();
  // Phone: the native large title and back button, like the Countries list it opens from. The
  // iPad keeps its own header.
  const nativeHeader = !isTablet;

  const [cities, setCities] = useState<CityWithStats[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!country) return;
    let cancelled = false;
    (async () => {
      try {
        const allCities = await dbOperations.getCitiesWithStats();
        const countryCities = allCities.filter((city) => city.countryName === country);
        if (!cancelled) {
          setCities(countryCities);
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to load cities for country:', error);
        if (!cancelled) {
          Alert.alert(t('common.error'), t('geo.failedToLoadCities'));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [country, t]);

  const handleCityPress = (city: CityWithStats) => {
    router.push({
      pathname: '/(venues)/city-detail',
      params: { city: city.name, country: city.countryName },
    });
  };

  const flag = cities[0]?.countryCode ? flagEmoji(cities[0].countryCode) : undefined;
  const title = flag ? `${flag} ${country as string}` : (country as string);
  const largeTitle = useLargeTitleOptions(title);
  // Also while the list loads, so the title doesn't pop in when it arrives (the flag joins it
  // then). Header options outlive the branch that set them (an iPad window can grow past the
  // phone width), so each branch sets them.
  const bar = <Stack.Screen options={nativeHeader ? largeTitle : { headerShown: false }} />;

  if (loading) {
    return (
      <>
        {bar}
        {nativeHeader ? (
          <ListSkeleton cardCount={3} underLargeTitle />
        ) : (
          <DetailSkeleton cardCount={3} />
        )}
      </>
    );
  }

  const subtitle = t('common.city', { count: cities.length });

  return (
    <SafeAreaView
      edges={nativeHeader ? ['left', 'right'] : ['top', 'left', 'right']}
      style={styles.container}
      testID="country-detail-screen"
    >
      {bar}
      {!nativeHeader && (
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} />
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>
      )}

      <CityList
        underLargeTitle={nativeHeader}
        header={nativeHeader && <Text style={styles.largeTitleSubtitle}>{subtitle}</Text>}
        cities={cities}
        onCityPress={handleCityPress}
        emptyMessage={t('geo.noCitiesInCountry')}
      />
    </SafeAreaView>
  );
}
