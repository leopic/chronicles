import { Stack } from 'expo-router';

type Props = {
  placeholder: string;
  onChangeText: (text: string) => void;
  // Scroll the list to its top here, once, not on each change: iOS then moves the list up
  // under the search field as the field takes over the bar. A scroll on each letter pins the
  // list under the large title the search hid, which left a gap above the results.
  // (None while the screen loads: there is no list yet.)
  onFocus?: () => void;
};

/**
 * The search field in the native bar under a large title (see searchInHeader). Render it in the
 * loading branch too: a bar added to a header iOS already laid out starts the list with the
 * large title collapsed. hideWhenScrolling: with the default, iOS starts the bar hidden until
 * the list is pulled down. Stack.SearchBar also sets headerShown, so keep it out of branches
 * that hide the header.
 */
// The field's fixed settings. The tab layout builds the header with them (SearchTabStack), so
// they must match here: a field that changes shape after the header is laid out moves it.
export const HEADER_SEARCH_SETTINGS = {
  autoCapitalize: 'none',
  hideWhenScrolling: false,
} as const;

export default function HeaderSearchBar({ placeholder, onChangeText, onFocus }: Props) {
  return (
    <Stack.SearchBar
      placeholder={placeholder}
      {...HEADER_SEARCH_SETTINGS}
      onChangeText={(event) => onChangeText(event.nativeEvent.text)}
      onCancelButtonPress={() => onChangeText('')}
      onFocus={onFocus}
    />
  );
}
