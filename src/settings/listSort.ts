import { useSyncExternalStore } from 'react';
import { dbOperations } from '@/database/operations';
import type { SortOption } from '@/utils/sort';

// The order each list was last sorted by, stored on the device (metadata table, one key per
// list), so a restart keeps it. The root layout loads them all before the tabs show, so a list
// opens in its stored order with no flash of the default one.
export type SortedList = 'artists' | 'concerts' | 'venues' | 'continents' | 'countries' | 'cities';

const LISTS: SortedList[] = ['artists', 'concerts', 'venues', 'continents', 'countries', 'cities'];
const OPTIONS: SortOption[] = ['alphabetical', 'recent', 'top'];
const key = (list: SortedList) => `sort.${list}`;

const stored = new Map<SortedList, SortOption>();
// Bumped by every change, so a load that started before it can't undo it.
let writes = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const isSortOption = (value: string | null): value is SortOption =>
  OPTIONS.includes(value as SortOption);

export async function loadListSorts(): Promise<void> {
  const startedAt = writes;
  try {
    const values = await Promise.all(LISTS.map((list) => dbOperations.getMetadata(key(list))));
    if (startedAt !== writes) return;
    // A value this version doesn't know (an older or newer app) is left out: the default wins.
    LISTS.forEach((list, i) => {
      const value = values[i];
      if (isSortOption(value)) stored.set(list, value);
    });
    notify();
  } catch (error) {
    // The lists still work, in their default order.
    console.error('Failed to load the list sorts:', error);
  }
}

export async function setListSort(list: SortedList, next: SortOption): Promise<void> {
  writes += 1;
  stored.set(list, next);
  notify();
  try {
    await dbOperations.upsertMetadata(key(list), next);
  } catch (error) {
    // The list keeps the new order for now; it only won't survive a restart.
    console.error('Failed to save the list sort:', error);
  }
}

// Tests only: forget the orders read so far, as a fresh app start would.
export function resetListSortsForTests() {
  stored.clear();
  writes = 0;
  notify();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

// The list's order and its setter: the stored order, or `fallback` until one is stored.
export function useListSort(
  list: SortedList,
  fallback: SortOption,
): [SortOption, (next: SortOption) => void] {
  const sort = useSyncExternalStore(subscribe, () => stored.get(list) ?? fallback);
  return [sort, (next) => void setListSort(list, next)];
}
