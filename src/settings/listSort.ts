import { useSyncExternalStore } from 'react';
import { dbOperations } from '@/database/operations';
import type { SortOption } from '@/utils/sort';

// The order each list was last sorted by, stored on the device (metadata table, one key per
// list), so a restart keeps it. The root layout loads them all before the tabs show, so a list
// opens in its stored order with no flash of the default one.
export type SortedList = 'artists' | 'concerts' | 'venues' | 'continents' | 'countries' | 'cities';

// The orders each list offers: a stored one it doesn't offer (an older or newer app, a hand-made
// change) would pick no menu item and leave the list unsorted.
const OPTIONS: Record<SortedList, SortOption[]> = {
  artists: ['recent', 'top', 'alphabetical'],
  concerts: ['recent', 'alphabetical'],
  venues: ['recent', 'top', 'alphabetical'],
  continents: ['recent', 'top'],
  countries: ['alphabetical', 'top'],
  cities: ['alphabetical', 'top'],
};
const LISTS = Object.keys(OPTIONS) as SortedList[];
const key = (list: SortedList) => `sort.${list}`;

const stored = new Map<SortedList, SortOption>();
// Bumped per list by every change, so a load that started before it can't undo it.
const writes = new Map<SortedList, number>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const offers = (list: SortedList, value: string | null): value is SortOption =>
  OPTIONS[list].includes(value as SortOption);

export async function loadListSorts(): Promise<void> {
  const startedAt = new Map(writes);
  try {
    const values = await Promise.all(LISTS.map((list) => dbOperations.getMetadata(key(list))));
    // A value the list doesn't offer is left out: the default wins.
    LISTS.forEach((list, i) => {
      const value = values[i];
      if (startedAt.get(list) === writes.get(list) && offers(list, value)) stored.set(list, value);
    });
    notify();
  } catch (error) {
    // The lists still work, in their default order.
    console.error('Failed to load the list sorts:', error);
  }
}

export async function setListSort(list: SortedList, next: SortOption): Promise<void> {
  writes.set(list, (writes.get(list) ?? 0) + 1);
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
  writes.clear();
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
