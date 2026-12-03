import { useEffect, useRef, useState } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';
import { useChronicleColors } from '@/utils/colors';
import { Space } from '@/utils/spacing';
import OnThisDayCard from './OnThisDayCard';
import type { OnThisDayMatch } from './types';

const DOT = 6;
// More dots than this run past the screen edge; the timeline still lists every match.
export const MAX_PAGES = 10;

// The phone's "on this day" card. Several matches become pages to swipe through, most recent first,
// with a dot per page under them.
export default function OnThisDayPager({ concerts }: { concerts: OnThisDayMatch[] }) {
  const colors = useChronicleColors();
  // A page is as wide as the pager. The window width is right on a phone in portrait, so the
  // first frame needs no layout pass; onLayout corrects it in landscape.
  const { width: windowWidth } = useWindowDimensions();
  const [width, setWidth] = useState(windowWidth);
  const [page, setPage] = useState(0);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // A sync can shorten the list while a later page shows; iOS then rests on the last page.
  const current = Math.min(page, Math.min(concerts.length, MAX_PAGES) - 1);
  // The offset stays put when the width changes (rotation): once the pages have their new
  // width, move back to the page's start. Earlier, iOS would clamp to the old content width.
  useEffect(() => {
    scrollRef.current?.scrollTo({ x: current * width, animated: false });
  }, [current, width]);

  if (concerts.length === 1) return <OnThisDayCard onThisDay={concerts[0]} />;

  const pages = concerts.slice(0, MAX_PAGES);
  const styles = StyleSheet.create({
    // Same height for every page: a long name on one card doesn't make the others jump.
    card: { flexGrow: 1 },
    dots: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: Space.s8,
      marginTop: Space.s8,
    },
    dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  });

  return (
    <View testID="on-this-day-pager" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={scrollRef}
        testID="on-this-day-pages"
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          if (width > 0) setPage(Math.round(e.nativeEvent.contentOffset.x / width));
        }}
      >
        {/* react-doctor-disable-next-line react-doctor/rn-no-scrollview-mapped-list -- at most MAX_PAGES (10) pages, all near the screen */}
        {pages.map((concert, index) => (
          <View key={concert.setlistId} style={{ width }}>
            <OnThisDayCard
              onThisDay={concert}
              position={{ index: index + 1, total: pages.length }}
              style={styles.card}
            />
          </View>
        ))}
      </ScrollView>
      {/* VoiceOver reads the position on each card, so the dots are for the eye only. */}
      <View
        style={styles.dots}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {pages.map((concert, index) => (
          <View
            key={concert.setlistId}
            testID={`on-this-day-dot-${index + 1}`}
            accessibilityState={{ selected: index === current }}
            style={[
              styles.dot,
              { backgroundColor: index === current ? colors.textPrimary : colors.textMuted },
            ]}
          />
        ))}
      </View>
    </View>
  );
}
