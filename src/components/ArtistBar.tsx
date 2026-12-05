import React, { type ReactNode } from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import type { ScreenOptions } from '@/utils/largeTitle';

interface ArtistBarProps {
  // Phone: the native bar with the scrolling title. The iPad keeps its own header.
  nativeHeader: boolean;
  options: ScreenOptions;
  // The map button, from the second concert on (MapButton for Android's bar).
  mapButton: ReactNode;
  mapLabel: string;
  tintColor?: string;
  onOpenMap: () => void;
}

// The artist screen's native bar, with its map button where the bar is the system's.
export default function ArtistBar({
  nativeHeader,
  options,
  mapButton,
  mapLabel,
  tintColor,
  onOpenMap,
}: ArtistBarProps) {
  if (!nativeHeader) return <Stack.Screen options={{ headerShown: false }} />;
  if (Platform.OS !== 'ios') {
    return (
      <Stack.Screen options={mapButton ? { ...options, headerRight: () => mapButton } : options} />
    );
  }
  return (
    <>
      <Stack.Screen options={options} />
      {mapButton && (
        // A glass button in the bar, like the back button.
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="map"
            tintColor={tintColor}
            accessibilityLabel={mapLabel}
            onPress={onOpenMap}
          />
        </Stack.Toolbar>
      )}
    </>
  );
}
