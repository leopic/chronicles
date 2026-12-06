import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Link } from 'expo-router';
import { Space } from '@/utils/spacing';
import { MAP_CARD_HEIGHT } from './cityMapCardSize';

/**
 * Where a city's map card lands in the cities map (iOS zoom): a see-through band across the
 * middle, in the card's shape. The map starts centred on the city, as the card does, so the card
 * grows into the same picture and the rest of the map fades in around it. Without it the tall map
 * shrank back into the wide card and hung over the venues below for a moment.
 */
export default function CityMapZoomTarget() {
  const { width } = useWindowDimensions();
  const cardWidth = width - 2 * Space.edge;
  const height = (width * MAP_CARD_HEIGHT) / cardWidth;
  return (
    <View style={styles.centre} pointerEvents="none">
      <Link.AppleZoomTarget>
        <View
          testID="city-map-zoom-target"
          style={{ width, height }}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      </Link.AppleZoomTarget>
    </View>
  );
}

const styles = StyleSheet.create({
  centre: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
});
