import { useMemo, type ComponentProps, type RefObject } from 'react';
import { useWindowDimensions } from 'react-native';
import { LegendList, type LegendListRef } from '@legendapp/list/react-native';
import { ListLetterIndex } from '@/components/ui';
import { LETTER_INDEX_WIDTH } from '@/components/ui/letterIndexRoom';
import { Space } from '@/utils/spacing';
import ArtistGridEntry from './ArtistGridEntry';
import {
  buildArtistGrid,
  GRID_COLUMNS,
  gridItemName,
  type ArtistGridItem,
} from './artistGridItems';
import type { ArtistWithStats } from './types';
import type { ArtistsStyles } from './useArtistsStyles';

/** The list props the phone grid shares with the iPad's rows: none depends on the items. */
export type SharedListProps = Pick<
  ComponentProps<typeof LegendList<ArtistGridItem>>,
  | 'extraData'
  | 'testID'
  | 'style'
  | 'contentInsetAdjustmentBehavior'
  | 'onScroll'
  | 'scrollToOverflowEnabled'
  | 'contentContainerStyle'
  | 'keyboardShouldPersistTaps'
  | 'recycleItems'
  | 'ListHeaderComponent'
  | 'ListEmptyComponent'
  | 'refreshControl'
  | 'showsVerticalScrollIndicator'
>;

type Props = {
  styles: ArtistsStyles;
  artists: ArtistWithStats[];
  /** Sorted by name: letter headings, and the A–Z strip when it has two letters or more. */
  byName: boolean;
  showLetterIndex: boolean;
  listProps: SharedListProps;
  listRef: RefObject<LegendListRef | null>;
  listTop: RefObject<number>;
};

// Between tiles, as in the row style (gridRow's gap).
const TILE_GAP = Space.s12;

/** The phone's Artists tab: photo tiles three across, and the A–Z strip when sorted by name. */
export default function ArtistGrid({
  styles,
  artists,
  byName,
  showLetterIndex,
  listProps,
  listRef,
  listTop,
}: Props) {
  const { width } = useWindowDimensions();
  // The window minus the two edge gutters, the gaps between tiles and, while it shows, the
  // strip's room.
  const room = width - 2 * Space.edge - (GRID_COLUMNS - 1) * TILE_GAP;
  const photoSize = Math.floor((room - (showLetterIndex ? LETTER_INDEX_WIDTH : 0)) / GRID_COLUMNS);
  const items = useMemo(() => buildArtistGrid(artists, byName), [artists, byName]);

  return (
    <>
      <LegendList
        {...listProps}
        ref={listRef}
        data={items}
        keyExtractor={(item) => item.key}
        renderItem={({ item }) => (
          <ArtistGridEntry styles={styles} item={item} photoSize={photoSize} />
        )}
        estimatedItemSize={150}
      />
      {/* A letter jumps to its heading. */}
      {showLetterIndex && (
        <ListLetterIndex list={listRef} items={items} nameOf={gridItemName} top={listTop} />
      )}
    </>
  );
}
