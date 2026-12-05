import { useSyncExternalStore } from 'react';
import { dbOperations } from '@/database/operations';

// Whether a setlist shows "heard 3×" next to the songs heard before. Stored on the device
// (metadata table); off by default, so a long setlist stays calm. The button in the setlist's
// bar changes it, and every open setlist reads it through useShowSongPlayCounts().
const KEY = 'showSongPlayCounts';

let show = false;
// Bumped by every change, so a read that started before it can't undo it.
let writes = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export async function loadShowSongPlayCounts(): Promise<boolean> {
  const startedAt = writes;
  const stored = await dbOperations.getMetadata(KEY);
  const next = stored === 'true';
  if (startedAt === writes && next !== show) {
    show = next;
    notify();
  }
  return show;
}

export async function setShowSongPlayCounts(next: boolean): Promise<void> {
  const previous = show;
  writes += 1;
  show = next;
  notify();
  try {
    await dbOperations.upsertMetadata(KEY, String(next));
  } catch (error) {
    // Show what is stored, not what failed to save.
    console.error('Failed to save the play counts setting:', error);
    show = previous;
    notify();
  }
}

// Tests only: forget the value read so far, as a fresh app start would.
export function resetShowSongPlayCountsForTests() {
  show = false;
  writes = 0;
  notify();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useShowSongPlayCounts(): boolean {
  return useSyncExternalStore(subscribe, () => show);
}
