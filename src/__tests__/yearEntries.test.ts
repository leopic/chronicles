import { getYearEntries } from '@/components/dashboard/yearData';
import type { Milestone, OnThisDayMatch, YearEnds } from '@/components/dashboard/types';

const show = (setlistId: string, eventDate: string) => ({
  setlistId,
  artistName: setlistId,
  eventDate,
  artistMbid: null,
  artistImageUrl: null,
  venueId: null,
});
const ends = (first: string, last: string): YearEnds => ({
  first: show(first, first === 'a' ? '10-01-2013' : '01-06-2013'),
  last: show(last, last === 'z' ? '20-12-2013' : '01-06-2013'),
});
const milestone = (setlistId: string, eventDate: string, number: number) =>
  ({ ...show(setlistId, eventDate), number, venueName: 'Hall', cityName: 'City' }) as Milestone;
const ids = (entries: ReturnType<typeof getYearEntries>) =>
  entries.map((e) => `${e.kind}:${(e.kind === 'milestone' ? e.milestone : e.concert).setlistId}`);

it('lists the last show, the landmarks, then the first show, newest first', () => {
  const entries = getYearEntries('2013', ends('a', 'z'), [], [milestone('m', '05-05-2013', 50)]);
  expect(ids(entries)).toEqual(['yearLast:z', 'milestone:m', 'yearFirst:a']);
});

it('lists a year with one show once', () => {
  expect(ids(getYearEntries('2013', ends('solo', 'solo'), [], []))).toEqual(['yearLast:solo']);
});

it('lists a year end that is a landmark once, as the landmark', () => {
  const entries = getYearEntries('2013', ends('a', 'z'), [], [milestone('a', '10-01-2013', 50)]);
  expect(ids(entries)).toEqual(['yearLast:z', 'milestone:a']);
});

const match = (setlistId: string, eventDate: string): OnThisDayMatch => ({
  ...show(setlistId, eventDate),
  yearsAgo: 13,
  exactDay: true,
  venueName: 'Hall',
});

it('lists the show on this day once, in its year only', () => {
  const onThisDay = [match('z', '20-12-2013')];
  const entries = getYearEntries('2013', ends('a', 'z'), onThisDay, []);
  expect(ids(entries)).toEqual(['onThisDay:z', 'yearFirst:a']);
  expect(ids(getYearEntries('2014', undefined, onThisDay, []))).toEqual([]);
});

it('lists every show on this day, each in its own year', () => {
  const onThisDay = [match('z', '20-12-2013'), match('y', '18-12-2013'), match('x', '19-12-2011')];
  expect(ids(getYearEntries('2013', ends('a', 'z'), onThisDay, []))).toEqual([
    'onThisDay:z',
    'onThisDay:y',
    'yearFirst:a',
  ]);
  expect(ids(getYearEntries('2011', undefined, onThisDay, []))).toEqual(['onThisDay:x']);
});

it('lists the latest show as a landmark when it is one', () => {
  const entries = getYearEntries('2013', ends('a', 'z'), [], [milestone('z', '20-12-2013', 150)]);
  expect(ids(entries)).toEqual(['milestone:z', 'yearFirst:a']);
});

it('lists a year without year ends by its landmarks alone', () => {
  const entries = getYearEntries('2013', undefined, [], [milestone('m', '05-05-2013', 100)]);
  expect(ids(entries)).toEqual(['milestone:m']);
});
