import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useChronicleColors } from '@/utils/colors';
import { useLargeTitleOptions, type ScreenOptions } from '@/utils/largeTitle';
import { searchInHeader } from '@/utils/searchInHeader';
import { useTabletLayout } from '@/utils/tablet';
import { HEADER_SEARCH_SETTINGS } from '@/components/ui/headerSearchSettings';

// iOS 26 draws a form sheet in glass when its content is clear; before 26 a clear sheet would
// have no background at all.
const glassSheets = Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26;

/**
 * Each tab's stack. Its screens draw their own header unless they ask for the native one, and
 * recognition/[id] opens as a native form sheet: grabber, swipe down to close, as tall as its
 * content.
 */
export default function TabStack({ index }: { index?: ScreenOptions }) {
  const colors = useChronicleColors();
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {index ? <Stack.Screen name="index" options={index} /> : null}
      <Stack.Screen
        name="recognition/[id]"
        options={{
          presentation: 'formSheet',
          sheetGrabberVisible: true,
          sheetAllowedDetents: 'fitToContents',
          contentStyle: { backgroundColor: glassSheets ? 'transparent' : colors.surface },
        }}
      />
    </Stack>
  );
}

/**
 * A tab whose root list has the search field in the native bar (iPhone): its large title and
 * search field are set here, so iOS builds the header with both. Set only by the screen, they
 * reach the header a render late; a search field added to a header iOS already laid out
 * collapses the large title, and the list jumps on the tab's first visit. The screen's own
 * Stack.SearchBar then only adds its handlers.
 */
export function SearchTabStack({
  titleKey,
  placeholderKey,
}: {
  titleKey: string;
  placeholderKey: string;
}) {
  const { t } = useTranslation();
  const { isTablet } = useTabletLayout();
  const largeTitle = useLargeTitleOptions(t(titleKey));
  const index = searchInHeader(!isTablet)
    ? {
        ...largeTitle,
        headerSearchBarOptions: { placeholder: t(placeholderKey), ...HEADER_SEARCH_SETTINGS },
      }
    : undefined;
  return <TabStack index={index} />;
}

/**
 * A tab whose root screen has a large title but no search field (the Dashboard): the title is
 * set here for the same reason as in SearchTabStack. The iPad draws its own header.
 */
export function LargeTitleTabStack({ title }: { title: string }) {
  const { isTablet } = useTabletLayout();
  const largeTitle = useLargeTitleOptions(title);
  return <TabStack index={isTablet ? undefined : largeTitle} />;
}
