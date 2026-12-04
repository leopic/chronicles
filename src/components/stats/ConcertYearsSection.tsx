import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ConcertYear } from './statsData';
import type { StatsStyles } from './statsStyles';

type Props = {
  styles: StatsStyles;
  years: ConcertYear[];
};

/** Every year from the first show to this one, one cell each; a quiet year stays an empty cell. */
export default function ConcertYearsSection({ styles, years }: Props) {
  const { t } = useTranslation();
  const quiet = years.filter((y) => y.shows === 0).length;
  const summary = t('stats.concertYearsSummary', {
    span: t('stats.concertYearsSpan', { count: years.length }),
    quiet: t('stats.concertYearsQuiet', { count: quiet }),
  });

  return (
    <View style={styles.section} testID="concert-years">
      <Text style={styles.sectionLabel} accessibilityRole="header">
        {t('stats.sectionConcertYears')}
      </Text>
      <View style={styles.chartCard}>
        <Text style={styles.yearsSummary}>{summary}</Text>
        <View style={styles.yearGrid}>
          {years.map(({ year, shows }) => (
            <View
              key={year}
              style={styles.yearCell}
              testID={`concert-year-${year}`}
              accessible
              accessibilityLabel={
                shows > 0
                  ? t('stats.concertYear', { year, count: shows })
                  : t('stats.concertYearQuiet', { year })
              }
            >
              <View style={[styles.yearBox, shows === 0 && styles.yearBoxQuiet]}>
                {shows > 0 && <Text style={styles.yearCount}>{shows}</Text>}
              </View>
              <Text style={styles.yearLabel}>{`'${String(year).slice(2)}`}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}
