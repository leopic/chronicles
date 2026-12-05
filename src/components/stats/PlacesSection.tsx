import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ChronicleColors } from '@/utils/colors';
import StatCard from './StatCard';
import type { StatsStyles } from './statsStyles';
import { Space } from '@/utils/spacing';

type Props = {
  styles: StatsStyles;
  colors: ChronicleColors;
  topCountry: { name: string; pct: number } | null;
  topCity: string | null;
};

export default function PlacesSection({ styles, colors, topCountry, topCity }: Props) {
  const { t } = useTranslation();
  return (
    <>
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{t('stats.sectionPlaces')}</Text>
      </View>
      <View style={[styles.cardRow, { paddingHorizontal: Space.edge, marginBottom: Space.s20 }]}>
        <StatCard
          styles={styles}
          value={topCountry?.name ?? '—'}
          valueColor={colors.chartGreen}
          label={
            topCountry ? t('stats.topCountryShare', { pct: topCountry.pct }) : t('stats.topCountry')
          }
        />
        <StatCard
          styles={styles}
          value={topCity ?? '—'}
          valueColor={colors.accent}
          label={t('stats.mostVisitedCity')}
        />
      </View>
    </>
  );
}
