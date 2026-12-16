import { useSyncExternalStore } from 'react';
import { dbOperations } from '@/database/operations';

// Whether the dashboard shows the "On this day" card. Stored on the device (metadata table);
// on by default, so people without the widget still see it. Settings → Display changes it
// while the dashboard stays mounted under it, so screens read it through useShowOnThisDayCard().
const KEY = 'showOnThisDayCard';

let show = true;
// Bumped by every change, so a read that started before it can't undo it.
let writes = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export async function loadShowOnThisDayCard(): Promise<boolean> {
  const startedAt = writes;
  const stored = await dbOperations.getMetadata(KEY);
  const next = stored !== 'false';
  if (startedAt === writes && next !== show) {
    show = next;
    notify();
  }
  return show;
}

export async function setShowOnThisDayCard(next: boolean): Promise<void> {
  const previous = show;
  writes += 1;
  show = next;
  notify();
  try {
    await dbOperations.upsertMetadata(KEY, String(next));
  } catch (error) {
    // Show what is stored, not what failed to save.
    console.error('Failed to save the on this day setting:', error);
    show = previous;
    notify();
  }
}

// Tests only: forget the value read so far, as a fresh app start would.
export function resetShowOnThisDayCardForTests() {
  show = true;
  writes = 0;
  notify();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useShowOnThisDayCard(): boolean {
  return useSyncExternalStore(subscribe, () => show);
}
