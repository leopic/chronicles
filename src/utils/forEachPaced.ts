const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs `work` on each item, at most `limit` at a time, starting one at most every `gapMs`. A slot
 * takes the next item as soon as it is free, so one slow item doesn't hold the others back.
 * Once `stopped` returns true, no further item starts; the ones already running finish.
 */
export async function forEachPaced<T>(
  items: readonly T[],
  limit: number,
  gapMs: number,
  work: (item: T) => Promise<void>,
  stopped: () => boolean = () => false,
): Promise<void> {
  let next = 0;
  let lastStart = -Infinity;
  // Starts queue up here, one after another, so two slots never start in the same gap.
  let starts = Promise.resolve();
  const waitForTurn = () => {
    starts = starts.then(async () => {
      const wait = lastStart + gapMs - Date.now();
      if (wait > 0) await sleep(wait);
      lastStart = Date.now();
    });
    return starts;
  };
  const slot = async () => {
    while (next < items.length && !stopped()) {
      const item = items[next++];
      await waitForTurn();
      if (stopped()) return;
      await work(item).catch(() => {});
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, slot));
}
