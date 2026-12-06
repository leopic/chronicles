import { useRef } from 'react';
import { View, Text, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';
import MapView, { Marker } from 'react-native-maps';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import { Space } from '@/utils/spacing';
import { Radius } from '@/utils/radius';
import { buildPlacesMapHtml } from './placesMapHtml';
import type { Region } from 'react-native-maps';
import { FIT_EDGE_PADDING, fitRegion, pinsToFit, startRegion, type MapPin } from './mapPins';

interface Props {
  // The busiest place first: the map starts there.
  pins: MapPin[];
  // Start with every pin in view instead (the artist map: a few places, all of them matter),
  // or on iOS the busiest stretch of them when they don't fit (pinsToFit).
  fitAll?: boolean;
  // Start here instead (a city's map card, or the cities map opened from it).
  region?: Region;
  // A picture of the map: no panning, zooming or map controls (the city's map card).
  still?: boolean;
}

export default function PlacesMap({ pins, fitAll = false, region, still = false }: Props) {
  const colors = useChronicleColors();
  // Too far apart to fit, the iOS map starts on the busiest stretch of them (pinsToFit). Leaflet
  // on Android has no such limit, so it shows them all (see the WebView below).
  const fitted = fitAll ? pinsToFit(pins) : pins;
  const start = region ?? (fitAll ? fitRegion(fitted) : startRegion(pins));
  const mapRef = useRef<MapView>(null);
  // A region alone fits badly on a tall phone: MapKit keeps the latitude span and cuts the
  // sides, so the outer pills fall off. Once the map has its size, fit the pins themselves.
  const fitPins = () => {
    // One pin would zoom to its street: the start region already shows its city.
    if (region || !fitAll || fitted.length < 2) return;
    mapRef.current?.fitToCoordinates(
      fitted.map((pin) => ({ latitude: pin.latitude, longitude: pin.longitude })),
      { edgePadding: FIT_EDGE_PADDING, animated: false },
    );
  };
  const styles = StyleSheet.create({
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.s4,
      height: 28,
      paddingLeft: Space.s12,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    pillLabel: { ...Type.captionStrong, color: colors.textPrimary },
    badge: {
      minWidth: 20,
      height: 20,
      paddingHorizontal: Space.s4,
      borderRadius: Radius.full,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeText: { ...Type.captionStrong, color: colors.textOnAccent },
    loading: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.background,
    },
  });

  if (Platform.OS !== 'ios') {
    return (
      <WebView
        style={{ flex: 1 }}
        source={{
          html: buildPlacesMapHtml(
            pins,
            region ?? (fitAll ? fitRegion(pins) : start),
            colors,
            // A given region is the view to show, so fit it like the artist map's.
            fitAll || !!region,
            still,
          ),
        }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        startInLoadingState
        renderLoading={() => (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        )}
      />
    );
  }

  return (
    <MapView
      ref={mapRef}
      style={{ flex: 1 }}
      initialRegion={start}
      onMapReady={fitPins}
      showsUserLocation={false}
      showsCompass={!still}
      showsScale={!still}
      scrollEnabled={!still}
      zoomEnabled={!still}
      rotateEnabled={!still}
      pitchEnabled={!still}
    >
      {pins.map((pin) => (
        <Marker
          key={pin.key}
          coordinate={{ latitude: pin.latitude, longitude: pin.longitude }}
          accessibilityLabel={pin.accessibilityLabel}
          // Busier places on top: Berlin's pill must not hide under Neukölln's.
          zIndex={pin.count ?? 0}
          onPress={pin.onPress}
        >
          <View
            testID={`map-pin-${pin.key}`}
            style={[styles.pill, { paddingRight: pin.count === undefined ? Space.s12 : Space.s4 }]}
          >
            <Text style={styles.pillLabel}>{pin.label}</Text>
            {pin.count !== undefined && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{pin.count}</Text>
              </View>
            )}
          </View>
        </Marker>
      ))}
    </MapView>
  );
}
