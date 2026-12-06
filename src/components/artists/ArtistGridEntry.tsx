import { Text, View } from 'react-native';
import ArtistTile from './ArtistTile';
import { artistScreenHref, GRID_COLUMNS, type ArtistGridItem } from './artistGridItems';
import type { ArtistsStyles } from './useArtistsStyles';

type Props = { styles: ArtistsStyles; item: ArtistGridItem; photoSize: number };

/** One item of the phone's Artists grid: a letter heading, or a row of up to three tiles. */
export default function ArtistGridEntry({ styles, item, photoSize }: Props) {
  if (item.kind === 'header') {
    return (
      <Text
        style={styles.sectionHeader}
        accessibilityRole="header"
        testID={`letter-heading-${item.letter}`}
      >
        {item.letter}
      </Text>
    );
  }
  return (
    <View style={styles.gridRow}>
      {item.artists.map((artist) => (
        <ArtistTile
          key={artist.mbid}
          styles={styles}
          artist={artist}
          photoSize={photoSize}
          href={artistScreenHref(artist)}
        />
      ))}
      {/* A short last row keeps its tiles at the size of the others. */}
      {Array.from({ length: GRID_COLUMNS - item.artists.length }).map((_, i) => (
        <View key={`spacer-${i}`} style={styles.gridSpacer} />
      ))}
    </View>
  );
}
