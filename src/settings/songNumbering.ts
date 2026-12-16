import { useSyncExternalStore } from 'react';
import { dbOperations } from '@/database/operations';

// How a setlist numbers its songs: through the whole show (the encore goes on 19, 20, 21), or
// from 01 in every set, as setlist.fm draws its sets. Stored on the device (metadata table);
// the whole show by default, as most people count. Settings → Display changes it, and every
// open setlist reads it through useSongNumbering().
const KEY = 'songNumbering';

export type SongNumbering = 'show' | 'set';

let numbering: SongNumbering = 'show';
// Bumped by every change, so a read that started before it can't undo it.
let writes = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export async function loadSongNumbering(): Promise<SongNumbering> {
  const startedAt = writes;
  const stored = await dbOperations.getMetadata(KEY);
  const next: SongNumbering = stored === 'set' ? 'set' : 'show';
  if (startedAt === writes && next !== numbering) {
    numbering = next;
    notify();
  }
  return numbering;
}

export async function setSongNumbering(next: SongNumbering): Promise<void> {
  const previous = numbering;
  writes += 1;
  numbering = next;
  notify();
  try {
    await dbOperations.upsertMetadata(KEY, next);
  } catch (error) {
    // Show what is stored, not what failed to save.
    console.error('Failed to save the song numbering setting:', error);
    numbering = previous;
    notify();
  }
}

// Tests only: forget the value read so far, as a fresh app start would.
export function resetSongNumberingForTests() {
  numbering = 'show';
  writes = 0;
  notify();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useSongNumbering(): SongNumbering {
  return useSyncExternalStore(subscribe, () => numbering);
}
