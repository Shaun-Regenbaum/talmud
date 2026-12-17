import { cleanup, fireEvent, render, waitFor } from '@solidjs/testing-library';
import { createRoot } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardRequest } from '../src/client/dashboardRequest';
import { setLang } from '../src/client/i18n';
import { studioHeaders } from '../src/client/studioSecret';
import {
  BacklogReports,
  type BacklogSectionData,
  keepBacklogSnapshot,
  sectionResource,
} from '../src/client/UsagePage';

// The usage page's backlog holds reader bug reports, which only the owner gets.
// These pin the browser side: reports never sit in the localStorage snapshot,
// the owner's secret rides along on the request, and a refused check-off goes
// back to what the worker last accepted.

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

beforeEach(() => {
  localStorage.clear();
  setLang('en');
});
afterEach(() => {
  cleanup();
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

  it('does not let a saved "locked" stand in for a failed fetch', async () => {
    // The Data page fetches without the secret, so an older snapshot may say
    // locked. If the owner's own fetch then fails, the tab must show the
    // error, not "your secret was refused".
    localStorage.setItem(SNAP, JSON.stringify({ ...withReports, reportsLocked: true }));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('down', { status: 500 })),
    );
    await createRoot(async (dispose) => {
      const section = sectionResource<BacklogSectionData>('/api/usage/backlog', SNAP, {
        keep: keepBacklogSnapshot,
      });
      await vi.waitFor(() => expect(section.error()).toBeDefined());
      expect(section.value()?.reportsLocked).toBeUndefined();
      dispose();
    });
  });

  it('cleans an old snapshot on disk even when the fetch fails', async () => {
    localStorage.setItem(SNAP, JSON.stringify(withReports));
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
      await vi.waitFor(() => expect(section.error()).toBeDefined());
      const saved = localStorage.getItem(SNAP) ?? '';
      expect(saved).not.toContain('PRIVATE-REPORT-TEXT');
      expect(JSON.parse(saved)).toHaveProperty('rabbis');
      dispose();
    });
  });

  it('sends no secret header when the browser has none', () => {
    expect(studioHeaders()).toEqual({});
  });
});

describe('checking a report off', () => {
  /** Each POST waits until the test answers it with a status. */
  function renderReports() {
    const answers: ((status: number) => void)[] = [];
    const bodies: { ts: number; done: boolean }[] = [];
    const request = vi.fn((_path: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Promise<Response>((resolve) => {
        answers.push((status) => resolve(new Response('{}', { status })));
      });
    });
    // Open the "Done" list so its Restore buttons render.
    localStorage.setItem('usage.collapse.backlog.reportsDone', '1');
    const view = render(() => (
      <DashboardRequest.Provider value={request}>
        <BacklogReports reports={{ active: [report], done: [] }} />
      </DashboardRequest.Provider>
    ));
    const openCount = () => view.getByRole('heading', { level: 3 }).textContent;
    return { view, answers, bodies, openCount };
  }

  it('keeps an accepted Done when a later Restore is refused', async () => {
    const { view, answers, openCount } = renderReports();
    fireEvent.click(view.getByRole('button', { name: 'Mark done' }));
    answers[0](200);
    await waitFor(() =>
      expect((view.getByRole('button', { name: 'Restore' }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );

    fireEvent.click(view.getByRole('button', { name: 'Restore' }));
    expect(openCount()).toBe('User reports (1)');
    answers[1](403);
    await waitFor(() => expect(openCount()).toBe('User reports (0)'));
  });

  it('allows one request per report at a time', async () => {
    const { view, answers, bodies } = renderReports();
    fireEvent.click(view.getByRole('button', { name: 'Mark done' }));
    const restore = view.getByRole('button', { name: 'Restore' }) as HTMLButtonElement;
    expect(restore.disabled).toBe(true);
    fireEvent.click(restore);
    expect(bodies).toEqual([{ ts: 1, done: true }]);
    answers[0](200);
    await waitFor(() =>
      expect((view.getByRole('button', { name: 'Restore' }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
  });

  it('has no check-off buttons when read-only (staging)', () => {
    const request = vi.fn();
    localStorage.setItem('usage.collapse.backlog.reportsDone', '1');
    const view = render(() => (
      <DashboardRequest.Provider value={request}>
        <BacklogReports reports={{ active: [report], done: [{ ...report, ts: 2 }] }} readOnly />
      </DashboardRequest.Provider>
    ));
    expect(view.queryAllByRole('button', { name: /Mark done|Restore/ })).toHaveLength(0);
    expect(view.getByText(/read-only/)).toBeTruthy();
    expect(view.getAllByText('PRIVATE-REPORT-TEXT')).toHaveLength(2);
    expect(request).not.toHaveBeenCalled();
  });

  it('goes back to active when Done is refused', async () => {
    const { view, answers, openCount } = renderReports();
    fireEvent.click(view.getByRole('button', { name: 'Mark done' }));
    expect(openCount()).toBe('User reports (0)');
    answers[0](403);
    await waitFor(() => expect(openCount()).toBe('User reports (1)'));
  });
});
