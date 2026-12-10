import { useEffect, useState } from 'react';
import { Platform, type ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/**
 * An Ionicons glyph as an image, for Android's native bar buttons (Stack.Toolbar): they draw
 * only image icons there, not SF Symbols. Undefined until the image is ready, and on iOS.
 */
export function useIconImage(name: keyof typeof Ionicons.glyphMap, size = 24) {
  const [image, setImage] = useState<ImageSourcePropType>();
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let live = true;
    // White: the toolbar tints a template image with its own color.
    Ionicons.getImageSource(name, size, 'white')
      .then((source) => {
        if (live && source) setImage(source);
      })
      // No image: the button stays without an icon, but its menu still opens.
      .catch((error) => console.error(`Failed to draw the ${name} icon:`, error));
    return () => {
      live = false;
    };
  }, [name, size]);
  return image;
}
