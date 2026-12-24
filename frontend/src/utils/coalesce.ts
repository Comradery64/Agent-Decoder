/**
 * Wrap an async refetch so bursts of calls never overlap: at most one run is
 * in flight, calls made meanwhile collapse into a single trailing run, and
 * runs are spaced by at least `gapMs`. Without this, "refresh" events arriving
 * faster than the responses pile up requests until nothing ever finishes.
 */
export function coalesce(fn: () => Promise<unknown>, gapMs: number): () => void {
  let busy = false;
  let queued = false;
  const run = () => {
    if (busy) {
      queued = true;
      return;
    }
    busy = true;
    void fn().catch(() => {}).finally(() => {
      setTimeout(() => {
        busy = false;
        if (queued) {
          queued = false;
          run();
        }
      }, gapMs);
    });
  };
  return run;
}
