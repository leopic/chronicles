import React, { type ReactNode } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import { BackButton } from '@/components/ui';
import { Space } from '@/utils/spacing';

interface ListScreenHeaderProps {
  title: string;
  subtitle: string;
  // A button at the right of the back row (the Cities map).
  action?: ReactNode;
}

export default function ListScreenHeader({ title, subtitle, action }: ListScreenHeaderProps) {
  const colors = useChronicleColors();
  const router = useRouter();
  const styles = StyleSheet.create({
    inlineHeader: {
      paddingHorizontal: Space.edge,
      // The back button's 44 pt target already adds space above its text.
      paddingTop: Space.s4,
      paddingBottom: Space.s12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    backRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    headerTitle: {
      ...Type.title1,
      color: colors.textPrimary,
    },
    headerSubtitle: {
      ...Type.subheadline,
      color: colors.textSecondary,
    },
  });

  return (
    <View style={styles.inlineHeader}>
      <View style={styles.backRow}>
        <BackButton onPress={() => router.back()} />
        {action}
      </View>
      <Text style={styles.headerTitle}>{title}</Text>
      <Text style={styles.headerSubtitle}>{subtitle}</Text>
    </View>
  );
}
