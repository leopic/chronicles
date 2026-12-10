import { useEffect, useState, useRef } from 'react';
import { useColorScheme } from 'react-native';
import { ThemeProvider, DarkTheme, DefaultTheme } from 'expo-router/react-navigation';
import {
  useFonts,
  SpaceGrotesk_300Light,
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { databaseManager } from '@/database/database';
import { dbOperations } from '@/database/operations';
import { getStoredUsername, setStoredUsername } from '@/services/syncService';
import { loadListSorts } from '@/settings/listSort';
import { backfillMissingArtistImages, clearArtistImageCache } from '@/services/artistImageService';
import { registerDevMenuItems } from 'expo-dev-client';
import { Alert, Platform } from 'react-native';
import { SyncProvider } from '@/contexts/SyncContext';
import OnThisDayWidgetSync from '@/widgets/OnThisDayWidgetSync';
import { OnboardingContext } from '@/contexts/OnboardingContext';
import { Stack, usePathname, useRouter, useRootNavigationState } from 'expo-router';
import { ObserveRoot } from 'expo-observe';
import { useScreenReady } from '@/utils/useScreenReady';
import '@/i18n';
import '@/services/observe';

// Cap SDWebImage's in-memory cache before any images are loaded.
// Default is 0 (unlimited) — with 200 decoded 250×250 ARGB images that's ~48 MB
// that never gets evicted. 20 MB ≈ 80 images; 50-item count covers visible rows.
// iOS only: expo-image has no configureCache on Android, and calling it there crashes the app.
// Android needs no cap: Glide sizes its memory cache from the device's RAM.
if (Platform.OS === 'ios') {
  Image.configureCache({ maxMemoryCost: 20 * 1024 * 1024, maxMemoryCount: 50 });
}

export { ErrorBoundary } from '@/components/ErrorBoundary';

function Layout() {
  const colorScheme = useColorScheme();
  const router = useRouter();
  const rootNavState = useRootNavigationState();
  // Where the app starts: "/" on a normal launch, the link's route when a link started it.
  const pathname = usePathname();
  const [dbReady, setDbReady] = useState(false);
  const [hasUsername, setHasUsername] = useState<boolean | null>(null);
  const didNavigateRef = useRef(false);
  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_300Light,
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        await databaseManager.initialize();
        if (cancelled) return;
        setDbReady(true);
        // The stored list orders load before the tabs show, so no list flashes its default order.
        const [username] = await Promise.all([getStoredUsername(), loadListSorts()]);
        if (cancelled) return;
        setHasUsername(!!username);

        if (__DEV__) {
          registerDevMenuItems([
            {
              name: 'Show DB Stats',
              shouldCollapse: true,
              callback: async () => {
                const [counts, fetchedAt, mbidsWithout] = await Promise.all([
                  dbOperations.getDatabaseCounts(),
                  dbOperations.getLastFetchedAt(),
                  dbOperations.getArtistMbidsWithoutImages(),
                ]);
                const withImages = counts.totalArtists - mbidsWithout.length;
                Alert.alert(
                  'DB Stats',
                  `Setlists: ${counts.totalSetlists}\nArtists: ${counts.totalArtists} (${withImages} with image)\nVenues: ${counts.totalVenues}\nSongs: ${counts.totalSongs}\n\nLast synced: ${fetchedAt?.toLocaleString() ?? 'never'}`,
                );
              },
            },
            {
              name: 'Clear Image Cache',
              shouldCollapse: true,
              callback: async () => {
                await clearArtistImageCache();
                Alert.alert('Done', 'Artist image cache cleared');
              },
            },
            {
              name: '⚠ Clear Database',
              shouldCollapse: true,
              callback: () => {
                Alert.alert('Clear Database', 'Delete ALL concert data?', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Clear All',
                    style: 'destructive',
                    onPress: async () => {
                      await dbOperations.clearAllData();
                      Alert.alert('Done', 'Database cleared');
                    },
                  },
                ]);
              },
            },
            {
              name: '⚠ Reset Onboarding',
              shouldCollapse: true,
              callback: () => {
                Alert.alert('Reset Onboarding', 'Clear username and restart?', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Reset',
                    style: 'destructive',
                    onPress: async () => {
                      await dbOperations.clearAllData();
                      await setStoredUsername('');
                      didNavigateRef.current = false;
                      setHasUsername(false);
                    },
                  },
                ]);
              },
            },
          ]);
        }
        if (username) {
          // Fire-and-forget: populate any missing artist images in the background.
          backfillMissingArtistImages();
        }
      } catch (error) {
        console.error('Failed to initialize:', error);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [router]);

  // Always open the dashboard on launch.
  //
  // Why the previous attempts failed:
  //  1. rootNavState.key is set synchronously at container init — before
  //     AsyncStorage restoration finishes — so gating on it was useless.
  //  2. router.replace from the root layout operates at the Stack level.
  //     (tabs) is already the active Stack screen, so replace is a no-op
  //     for the inner tab selection.
  //
  // Fix: wait for rootNavState.routes to be populated (only happens after
  // restoration), then use router.navigate which dispatches a NAVIGATE
  // action that drills into the tab navigator and switches the active tab.
  useEffect(() => {
    if (!rootNavState?.routes?.length) return;
    if (dbReady && hasUsername === true && !didNavigateRef.current) {
      didNavigateRef.current = true;
      // The home screen widget's link (chronicles:///concert/<id>) started the app: it already
      // opened the concert in the Dashboard tab, over the Dashboard (see (home)/_layout.tsx).
      if (!pathname.startsWith('/concert/')) router.navigate('/(tabs)/(home)');
    }
  }, [rootNavState?.routes?.length, dbReady, hasUsername, router, pathname]);

  const onboardingGate = {
    completeOnboarding: () => setHasUsername(true),
    restartOnboarding: () => {
      // Re-arm the dashboard-on-launch effect for when onboarding completes again.
      didNavigateRef.current = false;
      setHasUsername(false);
    },
  };

  // fontError means the font CDN was unreachable — fall back to system font gracefully.
  const isReady = dbReady && hasUsername !== null && (fontsLoaded || !!fontError);

  // Time to Interactive for EAS Observe. Both entry screens (onboarding and the tabs) render
  // from here, so one call covers every launch. Only the first call is recorded.
  useScreenReady(isReady);

  if (!isReady) {
    return null;
  }

  // Every route group has an index.tsx, so "/" would otherwise resolve to the
  // tabs even with no username. The guards make onboarding the only reachable
  // screen until a username is stored, and redirect as soon as that changes.
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      <OnboardingContext value={onboardingGate}>
        <SyncProvider>
          <OnThisDayWidgetSync signedIn={hasUsername} />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Protected guard={hasUsername}>
              <Stack.Screen name="(tabs)" />
            </Stack.Protected>
            <Stack.Protected guard={!hasUsername}>
              <Stack.Screen name="onboarding" />
            </Stack.Protected>
          </Stack>
        </SyncProvider>
      </OnboardingContext>
    </ThemeProvider>
  );
}

export default ObserveRoot.wrap(Layout);
