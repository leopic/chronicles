import { resetListSortsForTests } from '@/settings/listSort';
import { getTestDatabase } from './expoSqliteNode';

// Every test starts like a first app start: no list order stored (src/settings/listSort.ts).
// The orders live in memory and in the metadata table, so both are cleared.
beforeEach(() => {
  resetListSortsForTests();
  try {
    getTestDatabase().exec("DELETE FROM metadata WHERE key LIKE 'sort.%'");
  } catch {
    // No database opened yet in this file: nothing stored either.
  }
});
