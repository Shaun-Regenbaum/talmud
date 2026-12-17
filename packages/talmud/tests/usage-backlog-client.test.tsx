import { createRoot } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { studioHeaders } from '../src/client/studioSecret';
import {
  type BacklogSectionData,
  keepBacklogSnapshot,
  sectionResource,
  undoTick,
} from '../src/client/UsagePage';

// The usage page's backlog holds reader bug reports, which only the owner gets.
// These pin the browser side: reports never sit in the localStorage snapshot,
// the owner's secret rides along on the request, and a failed check-off is
// taken back without undoing a later click.

const SNAP = 'usage.snap.backlog';
const empty = { total: 0, sightings: 0, sample: [] };
const report = {
  ts: 1,
  tractate: 'Berakhot',
  page: '2a',
  description: 'PRIVATE-REPORT-TEXT',
  ua: 'x',
  country: 'ZZ',
};
const withReports = {
  rabbis: empty,
  places: empty,
  concepts: empty,
  reports: { active: [report], done: [] },
} as unknown as BacklogSectionData;

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('the backlog snapshot', () => {
  it('keeps the unknown names and drops the reports and the locked flag', () => {
    const kept = keepBacklogSnapshot({ ...withReports, reportsLocked: true });
    expect(kept).toEqual({ rabbis: empty, places: empty, concepts: empty });
  });

  it('strips reports from an old snapshot, sends the secret, and stores no reports', async () => {
    localStorage.setItem(SNAP, JSON.stringify(withReports));
    localStorage.setItem('talmud_studio_secret', 'owner-secret');
    let sent: Headers | undefined;
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        sent = new Headers(init?.headers);
        return new Promise<Response>((resolve) => {
          answer = resolve;
        });
      }),
    );

    await createRoot(async (dispose) => {
      const section = sectionResource<BacklogSectionData>('/api/usage/backlog', SNAP, {
        headers: studioHeaders,
        keep: keepBacklogSnapshot,
      });
      // Before the fetch answers, the page paints from the snapshot.
      expect(section.value()).toBeDefined();
      expect(section.value()?.reports).toBeUndefined();
      expect(sent?.get('x-studio-secret')).toBe('owner-secret');

      answer(Response.json(withReports));
      await vi.waitFor(() => expect(section.value()?.reports).toBeDefined());
      expect(localStorage.getItem(SNAP)).not.toContain('PRIVATE-REPORT-TEXT');
      dispose();
    });
  });

  it('sends no secret header when the browser has none', () => {
    expect(studioHeaders()).toEqual({});
  });
});

describe('taking back a refused check-off', () => {
  it('removes the tick the failed click made', () => {
    expect(undoTick({ 1: true, 2: false }, 1, true)).toEqual({ 2: false });
  });

  it('leaves a later click on the same report alone', () => {
    // Done, then Restore; the Done request fails after Restore was clicked.
    expect(undoTick({ 1: false }, 1, true)).toEqual({ 1: false });
  });

  it('ends on the server state when both clicks fail, in either order', () => {
    // Done (true) then Restore (false): the overrides hold the last click.
    const after = { 1: false };
    const doneFirst = undoTick(undoTick(after, 1, true), 1, false);
    const restoreFirst = undoTick(undoTick(after, 1, false), 1, true);
    expect(doneFirst).toEqual({});
    expect(restoreFirst).toEqual({});
  });
});
