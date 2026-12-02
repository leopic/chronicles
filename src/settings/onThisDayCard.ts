import { useSyncExternalStore } from 'react';
import { dbOperations } from '@/database/operations';

// Whether the dashboard shows the "On this day" card. Stored on the device (metadata table);
// on by default, so people without the widget still see it. Settings changes it while the
// dashboard stays mounted under it, so screens read it through useShowOnThisDayCard().
const KEY = 'showOnThisDayCard';

let show = true;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export async function loadShowOnThisDayCard(): Promise<boolean> {
  const stored = await dbOperations.getMetadata(KEY);
  const next = stored !== 'false';
  if (next !== show) {
    show = next;
    notify();
  }
  return show;
}

export async function setShowOnThisDayCard(next: boolean): Promise<void> {
  show = next;
  notify();
  await dbOperations.upsertMetadata(KEY, String(next));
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
