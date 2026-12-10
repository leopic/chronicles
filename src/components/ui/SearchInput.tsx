import { useRef } from 'react';
import {
  View,
  TextInput,
  Pressable,
  Platform,
  StyleSheet,
  type TextInputInstance,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import { TOUCH_TARGET } from '@/utils/touchTarget';
import Icon from './Icon';
import { useTranslation } from 'react-i18next';
import { Space } from '@/utils/spacing';
import { Corner, Radius } from '@/utils/radius';
import { IconSize } from '@/utils/iconSize';

const PADDING = Space.s16;

interface SearchInputProps extends Omit<TextInputProps, 'style'> {
  value: string;
  onChangeText: (text: string) => void;
  style?: ViewStyle;
}

export default function SearchInput({ value, onChangeText, style, ...rest }: SearchInputProps) {
  const { t } = useTranslation();
  const colors = useChronicleColors();
  const inputRef = useRef<TextInputInstance>(null);

  const styles = StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      ...Corner.md,
      paddingHorizontal: PADDING,
    },
    // Material 3 search bar: a filled, fully round field with no outline. It goes after the
    // screen's style, which sets the iOS field's border and corners again.
    material: {
      backgroundColor: colors.surfaceRaised,
      borderWidth: 0,
      borderRadius: Radius.full,
    },
    input: {
      flex: 1,
      ...Type.body,
      color: colors.textPrimary,
      padding: 0,
      minHeight: TOUCH_TARGET,
    },
    clearButton: {
      width: TOUCH_TARGET,
      height: TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
      // The icon stays where the padding put it; the target reaches into the padding.
      marginRight: -PADDING,
    },
  });

  return (
    <View style={[styles.container, style, Platform.OS === 'android' && styles.material]}>
      <Icon
        sf="magnifyingglass"
        md="search-outline"
        size={IconSize.body}
        color={colors.textMuted}
        style={{ marginRight: Space.s4 }}
      />
      <TextInput
        ref={inputRef}
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={colors.textMuted}
        {...rest}
      />
      {value.length > 0 && (
        <Pressable
          style={({ pressed }) => [styles.clearButton, { opacity: pressed ? 0.7 : 1 }]}
          onPress={() => {
            onChangeText('');
            inputRef.current?.focus();
          }}
          accessibilityLabel={t('common.clearSearch')}
          accessibilityRole="button"
        >
          <Ionicons name="close-circle" size={IconSize.body} color={colors.textMuted} />
        </Pressable>
      )}
    </View>
  );
}
