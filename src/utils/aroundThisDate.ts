// The i18n context for a show around today's date: one on the date itself says "On this day",
// one a few days off says "Around this date" (the `_around` keys in en.ts).
export const aroundThisDate = (show: { exactDay: boolean }) =>
  show.exactDay ? undefined : 'around';
