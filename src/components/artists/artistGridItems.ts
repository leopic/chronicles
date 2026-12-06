import type { Href } from 'expo-router';
import { letterOf } from '@/utils/letterIndex';
import type { ArtistWithStats } from './types';

/** Tiles in one row of the phone's Artists grid. */
export const GRID_COLUMNS = 3;

/** One item of the phone grid's list: a letter heading, or a row of up to three tiles. */
export type ArtistGridItem =
  | { kind: 'header'; letter: string; key: string }
  | { kind: 'row'; artists: ArtistWithStats[]; key: string };

/**
 * The phone grid as flat list items, so it stays one list that recycles and lets the large title
 * collapse. Sorted by name, a letter heading starts each letter and its rows; otherwise rows only.
 */
export function buildArtistGrid(artists: ArtistWithStats[], byName: boolean): ArtistGridItem[] {
  const items: ArtistGridItem[] = [];
  const pushRows = (group: ArtistWithStats[]) => {
    for (let i = 0; i < group.length; i += GRID_COLUMNS) {
      const row = group.slice(i, i + GRID_COLUMNS);
      items.push({ kind: 'row', artists: row, key: `row-${row[0].mbid}` });
    }
  };
  if (!byName) {
    pushRows(artists);
    return items;
  }
  let group: ArtistWithStats[] = [];
  let letter: string | null = null;
  for (const artist of artists) {
    const next = letterOf(artist.name);
    if (next !== letter) {
      pushRows(group);
      group = [];
      letter = next;
      // The index keeps the key unique should a letter come back later in the order.
      items.push({ kind: 'header', letter: next, key: `letter-${next}-${items.length}` });
    }
    group.push(artist);
  }
  pushRows(group);
  return items;
}

/** What the A–Z strip files a grid item under: a heading its letter, a row its first artist. */
export const gridItemName = (item: ArtistGridItem) =>
  item.kind === 'header' ? item.letter : item.artists[0].name;

/**
 * The artist screen a tile opens. `photo` tells that screen on its first frame that a hero is
 * coming, so the tile's photo has a place to zoom into before the large photo loads.
 */
export const artistScreenHref = (artist: ArtistWithStats): Href => ({
  pathname: '/(artists)/concerts',
  params: artist.imageUrl ? { artist: artist.mbid, photo: '1' } : { artist: artist.mbid },
});
