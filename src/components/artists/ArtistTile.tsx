import { Text, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Link, type Href } from 'expo-router';
import ArtistImage from '@/components/ArtistImage';
import { ZoomSource, ZoomLinkContext } from '@/components/ui';
import type { ArtistWithStats } from './types';
import type { ArtistsStyles } from './useArtistsStyles';

type Props = {
  styles: ArtistsStyles;
  artist: ArtistWithStats;
  /** Square photo size in pixels. */
  photoSize: number;
  /** The artist screen this tile opens; its photo zooms into that screen's hero (iOS). */
  href: Href;
};

/** One square photo in the Artists grid. Tapping it zooms the photo into the artist screen. */
export default function ArtistTile({ styles, artist, photoSize, href }: Props) {
  const { t } = useTranslation();
  return (
    <ZoomLinkContext value>
      <Link href={href} asChild>
        <Pressable
          style={({ pressed }) => [
            styles.tile,
            { width: photoSize },
            pressed && styles.tilePressed,
          ]}
          testID={`artist-${artist.mbid}`}
          accessibilityRole="button"
          // Link sets role="link", which wins over accessibilityRole; tiles that open a screen
          // are buttons, like the rows.
          role="button"
          accessibilityLabel={`${artist.name}, ${t('common.show', { count: artist.concertCount })}`}
          accessibilityHint={t('artists.viewConcertsHint')}
        >
          <View>
            {/* The photo grows into the artist screen's hero. */}
            <ZoomSource>
              <ArtistImage
                mbid={artist.mbid}
                imageUrl={artist.imageUrl}
                name={artist.name}
                tileSize={photoSize}
              />
            </ZoomSource>
            {/* Shows seen, on the photo's corner; outside the zoom, so it stays behind. One show
                is the usual case, so only a repeat gets a badge. */}
            {artist.concertCount > 1 && (
              <View style={styles.tileBadge} testID="artist-tile-count">
                <Text style={styles.tileBadgeText}>{artist.concertCount}</Text>
              </View>
            )}
          </View>
          {/* Sized like the photo: the link's child can drop the Pressable's width. */}
          <Text style={[styles.tileName, { width: photoSize }]} numberOfLines={2}>
            {artist.name}
          </Text>
        </Pressable>
      </Link>
    </ZoomLinkContext>
  );
}
