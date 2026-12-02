// The header search field's fixed settings. The tab layout builds the header with them
// (SearchTabStack) and HeaderSearchBar sets them again, so both use this one copy: a field
// that changes shape after the header is laid out moves it.
export const HEADER_SEARCH_SETTINGS = {
  autoCapitalize: 'none',
  hideWhenScrolling: false,
} as const;
