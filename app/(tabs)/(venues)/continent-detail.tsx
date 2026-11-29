import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dbOperations } from '@/database/operations';
import CountryList from '@/components/CountryList';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import DetailSkeleton from '@/components/skeletons/DetailSkeleton';
import ListSkeleton from '@/components/skeletons/ListSkeleton';
import { BackButton } from '@/components/ui';
import { Space } from '@/utils/spacing';
import { useLargeTitleOptions } from '@/utils/largeTitle';
import { useTabletLayout } from '@/utils/tablet';

interface CountryWithStats {
  name: string;
  cityCount: number;
  venueCount: number;
  lastConcertDate?: string;
  cities: string[];
}

export default function ContinentDetailScreen() {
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
  const { continentName } = params;
  const { isTablet } = useTabletLayout();
  // Phone: the native large title and back button, like the Continents list it opens from. The
  // iPad keeps its own header.
  const nativeHeader = !isTablet;
  const largeTitle = useLargeTitleOptions(continentName as string);

  const [countries, setCountries] = useState<CountryWithStats[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!continentName) return;
    let cancelled = false;
    (async () => {
      try {
        const allCountries = await dbOperations.getCountriesWithStats();
        const continentCountries = allCountries.filter((country) => {
          const countryContinent = dbOperations.getContinent(country.name);
          return countryContinent === continentName;
        });
        if (!cancelled) {
          setCountries(continentCountries);
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to load countries for continent:', error);
        if (!cancelled) {
          Alert.alert(t('common.error'), t('geo.failedToLoadCountries'));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [continentName, t]);

  const handleCountryPress = (country: CountryWithStats) => {
    router.push({
      pathname: '/(venues)/country-detail',
      params: { country: country.name },
    });
  };

  // Also while the list loads, so the title doesn't pop in when it arrives. Header options
  // outlive the branch that set them (an iPad window can grow past the phone width), so each
  // branch sets them.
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

  const subtitle = t('common.country', { count: countries.length });

  return (
    <SafeAreaView
      edges={nativeHeader ? ['left', 'right'] : ['top', 'left', 'right']}
      style={styles.container}
      testID="continent-detail-screen"
    >
      {bar}
      {!nativeHeader && (
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} />
          <Text style={styles.title}>{continentName as string}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>
      )}

      <CountryList
        underLargeTitle={nativeHeader}
        header={nativeHeader && <Text style={styles.largeTitleSubtitle}>{subtitle}</Text>}
        countries={countries}
        onCountryPress={handleCountryPress}
        emptyMessage={t('geo.noCountriesInContinent')}
      />
    </SafeAreaView>
  );
}
