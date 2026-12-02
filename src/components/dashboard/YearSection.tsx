import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import YearChapter from './YearChapter';
import {
  TimelineConcertEntry,
  TimelineMilestoneEntry,
  useTimelineStyles,
  type TimelineStyles,
} from './TimelineEntries';
import { useMonthNames } from './useMonthNames';
import { getYearEntries } from './yearData';
import type {
  DashboardStats,
  Milestone,
  MonthCounts,
  OnThisDayConcert,
  YearEnds,
  YearSummary,
} from './types';

type SectionProps = {
  yearStr: string;
  showsInYear: number;
  // Position in the newest-first list; the first year gets the active dot.
  yearIndex: number;
  isPastYear: boolean;
  onThisDay: OnThisDayConcert;
  summary: YearSummary | undefined;
  monthly: MonthCounts | undefined;
  yearMilestones: Milestone[];
  yearEnds: YearEnds | undefined;
  monthNames: string[];
  monthAbbreviations: string[];
  styles: TimelineStyles;
};

// ── Phone: shared JSX ──────────────────────────────────────────────────────

// One year on the phone timeline: chapter header, then its special concerts on the spine.
function YearSection({
  yearStr,
  showsInYear,
  yearIndex,
  isPastYear,
  onThisDay,
  summary,
  monthly,
  yearMilestones,
  yearEnds,
  monthNames,
  monthAbbreviations,
  styles,
}: SectionProps) {
  const { t } = useTranslation();
  const entries = getYearEntries(yearStr, yearEnds, onThisDay, yearMilestones);
  // The newest year's last show is the most recent one; taking it from the same query keeps
  // same-day ties consistent.
  const mostRecentId = yearIndex === 0 ? yearEnds?.last.setlistId : undefined;

  return (
    <View>
      <YearChapter
        yearStr={yearStr}
        showsInYear={showsInYear}
        summary={summary}
        isPastYear={isPastYear}
        monthly={monthly}
        monthNames={monthNames}
        monthAbbreviations={monthAbbreviations}
      />

      {entries.length > 0 && (
        <View style={styles.spineContainer}>
          {entries.map((entry) => {
            if (entry.kind === 'milestone') {
              return (
                <TimelineMilestoneEntry
                  key={entry.milestone.setlistId}
                  milestone={entry.milestone}
                  styles={styles}
                />
              );
            }
            if (entry.kind === 'onThisDay') {
              return (
                <TimelineConcertEntry
                  key={entry.concert.setlistId}
                  concert={entry.concert}
                  accessibilityPrefix={t('dashboard.yearsAgo', { count: entry.concert.yearsAgo })}
                  venueName={entry.concert.venueName}
                  styles={styles}
                />
              );
            }
            const isMostRecent = entry.concert.setlistId === mostRecentId;
            return (
              <TimelineConcertEntry
                key={entry.concert.setlistId}
                concert={entry.concert}
                accessibilityPrefix={
                  isMostRecent
                    ? t('dashboard.mostRecent')
                    : t(
                        entry.kind === 'yearLast'
                          ? 'dashboard.lastOfYear'
                          : 'dashboard.firstOfYear',
                        {
                          year: yearStr,
                        },
                      )
                }
                isActiveDot={isMostRecent && yearIndex === 0}
                styles={styles}
              />
            );
          })}
        </View>
      )}
    </View>
  );
}

type Props = {
  onThisDay: OnThisDayConcert;
  yearsSorted: DashboardStats['concertsByYear'];
  summaryByYear: Record<string, YearSummary>;
  monthlyByYear: Record<string, MonthCounts>;
  milestonesByYear: Record<string, Milestone[]>;
  yearEndsByYear: Record<string, YearEnds>;
};

// Phone layout: every year, newest first.
export function YearTimeline({
  onThisDay,
  yearsSorted,
  summaryByYear,
  monthlyByYear,
  milestonesByYear,
  yearEndsByYear,
}: Props) {
  const { names, abbreviations } = useMonthNames();
  const styles = useTimelineStyles();
  const currentYear = String(new Date().getFullYear());
  return yearsSorted.map((yearItem, yearIndex) => {
    const yearStr = String(yearItem.year);
    return (
      <YearSection
        key={yearStr}
        yearStr={yearStr}
        showsInYear={yearItem.count}
        yearIndex={yearIndex}
        isPastYear={yearStr !== currentYear}
        onThisDay={onThisDay}
        summary={summaryByYear[yearStr]}
        monthly={monthlyByYear[yearStr]}
        yearMilestones={milestonesByYear[yearStr] ?? []}
        yearEnds={yearEndsByYear[yearStr]}
        monthNames={names}
        monthAbbreviations={abbreviations}
        styles={styles}
      />
    );
  });
}
