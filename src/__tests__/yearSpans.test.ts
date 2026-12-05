import { formatYearSpans } from '@/utils/yearSpans';

it('lists the years oldest first, once each', () => {
  expect(formatYearSpans([2026, 2024, 2026])).toBe('2024, 2026');
});

it('joins three or more years in a row into a span', () => {
  expect(formatYearSpans([2020, 2018, 2019, 2024])).toBe('2018–2020, 2024');
});

it('keeps two years in a row as two', () => {
  expect(formatYearSpans([2024, 2025])).toBe('2024, 2025');
});

it('drops what is not a year', () => {
  expect(formatYearSpans([Number.NaN, 0, 2023])).toBe('2023');
  expect(formatYearSpans([])).toBe('');
});
