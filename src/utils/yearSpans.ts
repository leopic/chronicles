// Years for a map pin, oldest first: a run of three or more years in a row becomes a span
// ("2018–2020"), the rest stay single ("2018–2020, 2024"). Two in a row stay two: "2024, 2025"
// is as short as a span.
const MIN_SPAN = 3;

export function formatYearSpans(years: number[]): string {
  // An empty or short date reads as 0 or NaN: not a year.
  const sorted = [...new Set(years.filter((year) => Number.isInteger(year) && year > 0))].sort(
    (a, b) => a - b,
  );
  const parts: string[] = [];
  let start = 0;
  while (start < sorted.length) {
    let end = start;
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end++;
    if (end - start + 1 >= MIN_SPAN) {
      parts.push(`${sorted[start]}–${sorted[end]}`);
    } else {
      for (let i = start; i <= end; i++) parts.push(String(sorted[i]));
    }
    start = end + 1;
  }
  return parts.join(', ');
}
