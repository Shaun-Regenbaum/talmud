import { readFileSync } from 'node:fs';
import { createRoot } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepBacklogSnapshot, scrubBacklogSnapshot } from '../src/client/backlogSnapshot';
import { type BacklogSectionData, sectionResource } from '../src/client/UsagePage';
import { TABS, tabFromRest } from '../src/client/usageTabs';
import { legacyPath } from '../src/lib/routes';

// Reader bug reports are read only through talmud.dev's MCP, so the dashboard
// has no Reports tab. Older builds saved the reports in the browser's backlog
// snapshot; these pin that they are wiped from it.

const SNAP = 'usage.snap.backlog';
const empty = { total: 0, sightings: 0, sample: [] };
const lists = { rabbis: empty, places: empty, concepts: empty };
const report = {
  ts: 1,
  tractate: 'Berakhot',
  page: '2a',
  description: 'PRIVATE-REPORT-TEXT',
  ua: 'x',
  country: 'ZZ',
};
/** What an older build saved: the lists plus the reports and a locked flag. */
const oldSnapshot = { ...lists, reports: { active: [report], done: [] }, reportsLocked: false };

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('the dashboard', () => {
  it('has no Reports tab', () => {
    expect(TABS.map((tab) => tab.id)).not.toContain('reports');
  });

  it('sends an old Reports link to the first tab, not to "page not found"', () => {
    expect(legacyPath(new URL('https://talmud.dev/#usage/reports'))).toBe('/usage/reports');
    expect(tabFromRest('reports')).toBe('traffic');
    expect(tabFromRest('cost')).toBe('cost');
    expect(tabFromRest('constructor')).toBeUndefined();
    expect(tabFromRest(undefined)).toBeUndefined();
  });

  it('has no MCP tab, and sends an old MCP link to the API tab', () => {
    expect(TABS.map((tab) => tab.id)).not.toContain('mcp');
    expect(tabFromRest('mcp')).toBe('api');
  });
});

describe('the backlog snapshot', () => {
  it('keeps the three lists and nothing else', () => {
    expect(keepBacklogSnapshot(oldSnapshot as unknown as BacklogSectionData)).toEqual(lists);
  });

  it('wipes reports an older build saved, as soon as the page opens, even offline', async () => {
    localStorage.setItem(SNAP, JSON.stringify(oldSnapshot));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    await createRoot(async (dispose) => {
      const section = sectionResource<BacklogSectionData>('/api/usage/backlog', SNAP, {
        keep: keepBacklogSnapshot,
      });
      // Painted from the snapshot, without the reports.
      expect(section.value()).toEqual(lists);
      await vi.waitFor(() => expect(section.error()).toBeDefined());
      expect(localStorage.getItem(SNAP)).not.toContain('PRIVATE-REPORT-TEXT');
      expect(JSON.parse(localStorage.getItem(SNAP) ?? '{}')).toEqual(lists);
      dispose();
    });
  });

  it('is cleaned at app start (talmud and tanach main.tsx), not only on a dashboard page', () => {
    localStorage.setItem(SNAP, JSON.stringify(oldSnapshot));
    scrubBacklogSnapshot();
    expect(JSON.parse(localStorage.getItem(SNAP) ?? '{}')).toEqual(lists);
  });

  it('leaves a clean copy alone and removes one that does not parse', () => {
    const clean = JSON.stringify(lists);
    localStorage.setItem(SNAP, clean);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    scrubBacklogSnapshot();
    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.getItem(SNAP)).toBe(clean);
    setItem.mockRestore();

    localStorage.setItem(SNAP, '{"reports":');
    scrubBacklogSnapshot();
    expect(localStorage.getItem(SNAP)).toBeNull();
  });

  it('runs at startup in both apps', () => {
    for (const f of ['../src/client/main.tsx', '../../tanach/src/client/main.tsx']) {
      const src = readFileSync(new URL(f, import.meta.url), 'utf8');
      expect(src).toMatch(/^scrubBacklogSnapshot\(\);$/m);
    }
  });

  it('stores only the lists from a fresh answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ ...oldSnapshot, generatedAt: 'x' })),
    );
    await createRoot(async (dispose) => {
      const section = sectionResource<BacklogSectionData>('/api/usage/backlog', SNAP, {
        keep: keepBacklogSnapshot,
      });
      await vi.waitFor(() => expect(localStorage.getItem(SNAP)).not.toBeNull());
      expect(JSON.parse(localStorage.getItem(SNAP) ?? '{}')).toEqual(lists);
      expect(section.error()).toBeUndefined();
      dispose();
    });
  });
});
