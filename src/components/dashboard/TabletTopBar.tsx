import { View, Text, StyleSheet } from 'react-native';
import { useChronicleColors } from '@/utils/colors';
import { Type } from '@/utils/typography';
import HeaderActions from './HeaderActions';
import CompactOnThisDayCard from './CompactOnThisDayCard';
import StatsLine, { type StatsTotals } from './StatsLine';
import type { OnThisDayConcert } from './types';
import { Space } from '@/utils/spacing';
import { useTabletLayout } from '@/utils/tablet';

type Props = { totals: StatsTotals; onThisDay: OnThisDayConcert };

export default function TabletTopBar({ totals, onThisDay }: Props) {
  const colors = useChronicleColors();
  // On the open Duo its divider sits on the fold, over the year grid's (#407).
  const { sidebarWidth, splitAtFold } = useTabletLayout();
  const styles = StyleSheet.create({
    // ── Tablet top bar ────────────────────────────────────────────────────
    tabletTopBar: {
      flexDirection: 'row',
      alignItems: 'stretch',
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    tabletTopBarLeft: {
      ...(splitAtFold ? { width: sidebarWidth } : { flex: 1 }),
      paddingHorizontal: Space.edge,
      paddingVertical: Space.s12,
      justifyContent: 'center',
    },
    tabletTopBarRight: {
      flex: 2,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: Space.edge,
      paddingVertical: Space.s8,
      gap: Space.s12,
      borderLeftWidth: 1,
      borderLeftColor: colors.border,
    },
    appTitle: {
      ...Type.largeTitle,
      color: colors.textPrimary,
    },
  });
  return (
    <View style={styles.tabletTopBar}>
      <View style={styles.tabletTopBarLeft} testID="dashboard-top-bar-title">
        {/* eslint-disable-next-line i18next/no-literal-string -- app name, not copy */}
        <Text style={styles.appTitle}>Chronicles</Text>
        <StatsLine totals={totals} />
      </View>
      <View style={styles.tabletTopBarRight}>
        {onThisDay && <CompactOnThisDayCard concert={onThisDay} variant="header" />}
        <HeaderActions style={{ marginLeft: 'auto' }} />
      </View>
    </View>
  );
}
