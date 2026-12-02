import type {
  DashboardStats,
  Milestone,
  MonthCounts,
  MonthlyRow,
  OnThisDayConcert,
  YearEnds,
  YearSummary,
} from './types';

// Dates are DD-MM-YYYY.
export const yearOf = (eventDate: string) => eventDate.split('-')[2];

export const groupMonthlyByYear = (rows: MonthlyRow[]) =>
  rows.reduce<Record<string, MonthCounts>>((acc, row) => {
    if (!acc[row.year]) acc[row.year] = {};
    acc[row.year][row.month] = row.count;
    return acc;
  }, {});

export const indexSummariesByYear = (summaries: YearSummary[]) =>
  summaries.reduce<Record<string, YearSummary>>((acc, s) => {
    acc[s.year] = s;
    return acc;
  }, {});

export const groupMilestonesByYear = (milestones: Milestone[]) =>
  milestones.reduce<Record<string, Milestone[]>>((acc, m) => {
    const yr = yearOf(m.eventDate);
    if (yr) {
      if (!acc[yr]) acc[yr] = [];
      acc[yr].push(m);
    }
    return acc;
  }, {});

// Which special concerts fall in a year, and the milestones that no special entry already shows.
export function getYearHighlights(
  yearStr: string,
  stats: DashboardStats,
  onThisDay: OnThisDayConcert,
  yearMilestones: Milestone[],
) {
  const isLast = stats.lastConcert ? yearOf(stats.lastConcert.eventDate) === yearStr : false;
  const isFirst = stats.firstConcert ? yearOf(stats.firstConcert.eventDate) === yearStr : false;
  const isOnThisDay = onThisDay ? yearOf(onThisDay.eventDate) === yearStr : false;
  const alreadyShownIds = new Set([
    isLast ? stats.lastConcert?.setlistId : undefined,
    isFirst ? stats.firstConcert?.setlistId : undefined,
    isOnThisDay ? onThisDay?.setlistId : undefined,
  ]);
  const milestones = yearMilestones.filter((m) => !alreadyShownIds.has(m.setlistId));
  return { isLast, isFirst, isOnThisDay, milestones };
}

export type YearEntry =
  | { kind: 'milestone'; milestone: Milestone }
  | { kind: 'onThisDay'; concert: NonNullable<OnThisDayConcert> }
  | { kind: 'yearLast' | 'yearFirst'; concert: YearEnds['first'] };

// Dates are DD-MM-YYYY; YYYYMMDD sorts.
const sortKey = (eventDate: string) => eventDate.split('-').reverse().join('');

// The phone timeline's entries for a year, newest first: its last and first show, every
// all-time landmark (1st, 50th, 100th… show) and the "on this day" show in it. A show is
// listed once: "on this day" beats a landmark, and a landmark beats a year end.
export function getYearEntries(
  yearStr: string,
  ends: YearEnds | undefined,
  onThisDay: OnThisDayConcert,
  yearMilestones: Milestone[],
): YearEntry[] {
  const entries: YearEntry[] = [];
  const shown = new Set<string>();
  const add = (setlistId: string, entry: YearEntry) => {
    if (shown.has(setlistId)) return;
    shown.add(setlistId);
    entries.push(entry);
  };
  if (onThisDay && yearOf(onThisDay.eventDate) === yearStr) {
    add(onThisDay.setlistId, { kind: 'onThisDay', concert: onThisDay });
  }
  for (const milestone of yearMilestones)
    add(milestone.setlistId, { kind: 'milestone', milestone });
  if (ends) {
    add(ends.last.setlistId, { kind: 'yearLast', concert: ends.last });
    add(ends.first.setlistId, { kind: 'yearFirst', concert: ends.first });
  }
  const dateOf = (e: YearEntry) => (e.kind === 'milestone' ? e.milestone : e.concert).eventDate;
  // Stable sort: on one day, the order above holds.
  return entries.sort((a, b) => sortKey(dateOf(b)).localeCompare(sortKey(dateOf(a))));
}
