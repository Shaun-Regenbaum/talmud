/**
 * The browser copy of the dashboard backlog (unknown rabbis, places and
 * concepts), kept in localStorage so the Data page paints at once. Older builds
 * also saved reader bug reports in it. Those are read only through talmud.dev's
 * MCP now, so the copy keeps the three lists and nothing else, and both apps
 * clean an old copy every time they start (talmud and tanach main.tsx), not
 * only when a dashboard page opens. Kept apart from UsagePage so tanach can
 * run the cleanup without loading the dashboard.
 */

export const BACKLOG_SNAPSHOT_KEY = 'usage.snap.backlog';

interface BacklogLists {
  rabbis: unknown;
  places: unknown;
  concepts: unknown;
}

/** The three lists, and nothing else an older build may have saved. */
export function keepBacklogSnapshot<T extends BacklogLists>(data: T): T {
  if (!data || typeof data !== 'object') return data;
  const { rabbis, places, concepts } = data;
  return { rabbis, places, concepts } as T;
}

/** Rewrite the saved copy without reports, if an older build left any in it.
 *  A copy that does not parse is removed. Never throws. */
export function scrubBacklogSnapshot(): void {
  try {
    const raw = localStorage.getItem(BACKLOG_SNAPSHOT_KEY);
    if (raw === null) return;
    let saved: unknown;
    try {
      saved = JSON.parse(raw);
    } catch {
      localStorage.removeItem(BACKLOG_SNAPSHOT_KEY);
      return;
    }
    if (!saved || typeof saved !== 'object') return;
    const kept = keepBacklogSnapshot(saved as BacklogLists);
    if (Object.keys(saved).length !== Object.keys(kept).length) {
      localStorage.setItem(BACKLOG_SNAPSHOT_KEY, JSON.stringify(kept));
    }
  } catch {
    /* storage disabled */
  }
}
