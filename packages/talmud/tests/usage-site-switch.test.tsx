import { cleanup, fireEvent, render, within } from '@solidjs/testing-library';
import { createRoot, createSignal, flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sectionResource, UsagePage } from '../src/client/UsagePage';

// One switch in the header picks the site, and every tab follows it. These pin
// the two ways that could go wrong: a tab that keeps asking about the other
// site, and one site's numbers left on screen under the other site's name.

const day = { requests: 0, visits: 0 };
const traffic = (visits: number, site?: 'talmud' | 'tanach') => ({
  configured: true,
  ok: true,
  ...(site ? { site } : {}),
  byDay: [],
  byCountry: [],
  totals: { day: { requests: visits * 2, visits }, week: day, month: day },
});

const bucket = (calls: number, costUsd: number) => ({
  calls,
  tokensIn: calls * 100,
  tokensOut: calls * 10,
  costUsd,
  costInUsd: costUsd / 2,
  costOutUsd: costUsd / 2,
});
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
/** tanach.dev's cost read: two chapters, a weekly portion and word lookups. */
const tanachCost = {
  summary: {
    totals: bucket(40, 0.4),
    byProducer: { synthesis: bucket(30, 0.3), events: bucket(10, 0.1) },
    byModel: { 'openrouter/deepseek/flash': bucket(40, 0.4) },
    byRef: {
      'Genesis 1': bucket(20, 0.3),
      'Genesis 2': bucket(10, 0.05),
      'Genesis 1:1-6:8': bucket(8, 0.04),
      'Word lookups': bucket(2, 0.01),
    },
  },
  recent: [],
  byDay: [
    // Two months back and five times dearer per call: outside the 30 days the
    // cost-per-call card covers.
    { day: daysAgo(60), charges: 100, billedNanos: 5_000_000_000 },
    { day: daysAgo(2), charges: 10, billedNanos: 100_000_000 },
    { day: daysAgo(1), charges: 30, billedNanos: 300_000_000 },
  ],
};
const rollup = (count: number) => ({
  count,
  cacheHits: 0,
  cacheHitRate: 0,
  p50Ms: 900,
  p95Ms: 4200,
  errorCount: 1,
  errorsByKind: {},
});
/** Health numbers for one site. Tanach's are its calls to the model. */
const healthFor = (site: 'talmud' | 'tanach') => ({
  site,
  perEndpoint: { 'studio-enrichment': rollup(7) },
  perMark: {},
  perEnrichment: { synthesis: rollup(7) },
  recentErrors: [
    {
      ts: 1,
      endpoint: 'studio-enrichment',
      tractate: site === 'tanach' ? 'Genesis 1:1' : 'Berakhot',
      page: site === 'tanach' ? undefined : '2a',
      error_kind: `${site}-failure`,
      enrichment_id: 'synthesis',
    },
  ],
  totalCount: 7,
});

/** Answers every dashboard read. Traffic differs by site so a test can tell
 *  whose numbers are showing. */
function dashboard() {
  const asked: string[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    asked.push(url);
    if (url === '/api/usage/activity') return Response.json(traffic(1111, 'talmud'));
    if (url === '/api/usage/activity?site=tanach') return Response.json(traffic(2222, 'tanach'));
    if (url === '/api/usage/study') return Response.json([]);
    if (url === '/api/usage/tanach-cost') return Response.json(tanachCost);
    if (url === '/api/usage/telemetry') return Response.json(healthFor('talmud'));
    if (url === '/api/usage/telemetry?site=tanach') return Response.json(healthFor('tanach'));
    if (url === '/api/usage/health')
      return Response.json({ jobErrors: [], lintFailures: { counts: {}, recent: [] } });
    if (url === '/api/usage/surfaces') return Response.json({ configured: false, apps: {} });
    return new Response('{}', { status: 503 });
  });
  return { fetch, asked };
}

/** The charts watch their own width, which jsdom cannot do. */
class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
  vi.stubGlobal('ResizeObserver', NoopObserver);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('the site switch on the analytics page', () => {
  it('starts on the site the page is on and reloads traffic for the other', async () => {
    const { fetch, asked } = dashboard();
    vi.stubGlobal('fetch', fetch);
    const view = render(() => <UsagePage />);
    expect(view.getByRole('button', { name: 'talmud.dev' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await view.findByText('1,111');
    expect(asked).not.toContain('/api/usage/activity?site=tanach');

    fireEvent.click(view.getByRole('button', { name: 'tanach.dev' }));
    // Talmud's count leaves the screen at once, before Tanach's has arrived.
    expect(view.queryByText('1,111')).toBeNull();
    await view.findByText('2,222');
    expect(asked).toContain('/api/usage/activity?site=tanach');
  });

  it('opens on Tanach when the page is tanach.dev', async () => {
    const { fetch, asked } = dashboard();
    vi.stubGlobal('fetch', fetch);
    const view = render(() => <UsagePage reader="tanach" />);
    expect(view.getByRole('button', { name: 'tanach.dev' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await view.findByText('2,222');
    expect(asked).not.toContain('/api/usage/activity');
  });

  it('builds Tanach’s Cost tab from the cards and tables Talmud’s uses', async () => {
    const { fetch, asked } = dashboard();
    vi.stubGlobal('fetch', fetch);
    // Without the router's address the page keeps its own tab, so the clicks
    // below move between tabs the way a reader would.
    const view = render(() => <UsagePage />);
    fireEvent.click(view.getByRole('button', { name: 'Cost' }));
    fireEvent.click(view.getByRole('button', { name: 'tanach.dev' }));
    await vi.waitFor(() => {
      expect(asked).toContain('/api/usage/tanach-cost');
      expect(asked).toContain('/api/billing?site=tanach');
    });
    // The picker that used to sit inside the Cost tab is gone: one switch only.
    expect(view.getAllByRole('button', { name: 'tanach.dev' })).toHaveLength(1);

    // Headline cards. Per chapter counts the two chapters, not the weekly
    // portion or the word lookups: (0.30 + 0.05) / 2.
    expect(await view.findByText('Tanach · recorded cost')).toBeTruthy();
    expect(view.getByText('$0.4000')).toBeTruthy();
    expect(view.getByText('$0.1750')).toBeTruthy();
    expect(view.getByText('average over 2 chapters')).toBeTruthy();
    // Cost per call covers the last 30 days of known charges, the same days
    // the chart beside it draws: $0.40 over 40 charged calls.
    const perCall = view.getByText('Cost per call').closest('.usage-stat') as HTMLElement;
    expect(within(perCall).getByText('$0.0100')).toBeTruthy();
    expect(within(perCall).getByText('known charges, last 30 days')).toBeTruthy();
    // The same charts and sections as Talmud's tab.
    expect(view.getByText('Spend over time')).toBeTruthy();
    expect(view.getByText('Cost per call over time')).toBeTruthy();
    expect(view.getByText('Spend by producer')).toBeTruthy();
    expect(view.getByText('2 producers')).toBeTruthy();
    expect(view.getByText('Cost by chapter')).toBeTruthy();
  });

  it('still shows the recorded charges when Tanach’s cost read fails', async () => {
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        asked.push(String(input));
        return new Response('{}', { status: 503 });
      }),
    );
    const view = render(() => <UsagePage reader="tanach" params={{ rest: 'cost' }} />);
    await view.findByText(/Failed to load/);
    await vi.waitFor(() => expect(asked).toContain('/api/billing?site=tanach'));
  });

  it('shows Tanach’s Health with Talmud’s Speed and Errors sections', async () => {
    const { fetch, asked } = dashboard();
    vi.stubGlobal('fetch', fetch);
    const view = render(() => <UsagePage params={{ rest: 'health' }} />);
    // Talmud: every request is logged, so the cache-hit column is there.
    await view.findByText('talmud-failure');
    expect(view.getAllByText('Cache hit%').length).toBeGreaterThan(0);

    fireEvent.click(view.getByRole('button', { name: 'tanach.dev' }));
    await view.findByText('tanach-failure');
    expect(asked).toContain('/api/usage/telemetry?site=tanach');
    expect(view.queryByText('talmud-failure')).toBeNull();
    // It says what is being counted, and drops what model calls cannot show.
    expect(view.getByText(/500 most recent calls to the AI model/)).toBeTruthy();
    expect(view.queryByText('Cache hit%')).toBeNull();
    expect(view.queryByText('Cache efficiency')).toBeNull();
    expect(view.getByText('Passage')).toBeTruthy();
    expect(view.getByText('Genesis 1:1')).toBeTruthy();
  });

  it('reloads the recorded charges when Refresh is pressed', async () => {
    const { fetch, asked } = dashboard();
    vi.stubGlobal('fetch', fetch);
    const view = render(() => <UsagePage reader="tanach" params={{ rest: 'cost' }} />);
    const charges = () => asked.filter((url) => url === '/api/billing?site=tanach').length;
    await vi.waitFor(() => expect(charges()).toBe(1));
    const refresh = view.getByRole('button', { name: /Refresh/ }) as HTMLButtonElement;
    await vi.waitFor(() => expect(refresh.disabled).toBe(false));
    fireEvent.click(refresh);
    await vi.waitFor(() => expect(charges()).toBe(2));
  });

  it('will not show an older server’s Talmud traffic as Tanach’s', async () => {
    // Production one release behind: it ignores `site` and names no site.
    const fetch = vi.fn(async (input: RequestInfo | URL) =>
      String(input).startsWith('/api/usage/activity')
        ? Response.json(traffic(1111))
        : new Response('{}', { status: 503 }),
    );
    vi.stubGlobal('fetch', fetch);
    const view = render(() => <UsagePage reader="tanach" />);
    // A plain note, not a "failed to load" error.
    await view.findByText(/Not available for tanach\.dev yet/);
    expect(view.queryByText(/Failed to load/)).toBeNull();
    expect(view.queryByText('1,111')).toBeNull();
    expect(localStorage.getItem('usage.snap.activity.tanach')).toBeNull();
    // The same answer is still good for Talmud, whose servers never named a site.
    fireEvent.click(view.getByRole('button', { name: 'talmud.dev' }));
    await view.findByText('1,111');
  });
});

describe('a section that follows the site switch', () => {
  it('keeps each site in its own saved copy and never shows one as the other', async () => {
    const { fetch } = dashboard();
    vi.stubGlobal('fetch', fetch);
    await createRoot(async (dispose) => {
      const [site, setSite] = createSignal<'talmud' | 'tanach'>('talmud');
      const section = sectionResource<ReturnType<typeof traffic>>(
        () => (site() === 'tanach' ? '/api/usage/activity?site=tanach' : '/api/usage/activity'),
        () => (site() === 'tanach' ? 'snap.tanach' : 'snap.talmud'),
      );
      await vi.waitFor(() => expect(section.value()?.totals.day.visits).toBe(1111));

      setSite('tanach');
      flush();
      expect(section.value()).toBeUndefined();
      await vi.waitFor(() => expect(section.value()?.totals.day.visits).toBe(2222));
      expect(JSON.parse(localStorage.getItem('snap.talmud') ?? '{}').totals.day.visits).toBe(1111);
      expect(JSON.parse(localStorage.getItem('snap.tanach') ?? '{}').totals.day.visits).toBe(2222);

      // Back on Talmud: its saved copy shows while the fresh answer loads.
      setSite('talmud');
      flush();
      expect(section.value()?.totals.day.visits).toBe(1111);
      dispose();
    });
  });

  it('does not let a slow first answer replace a newer saved copy', async () => {
    const waiting: Array<(visits: number) => void> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            waiting.push((visits) => resolve(Response.json(traffic(visits))));
          }),
      ),
    );
    await createRoot(async (dispose) => {
      const [turn, setTurn] = createSignal(0);
      // Same saved copy each time; the address changes so each turn asks again.
      const section = sectionResource<ReturnType<typeof traffic>>(
        () => `/api/usage/activity?turn=${turn()}`,
        'snap.talmud',
      );
      await vi.waitFor(() => expect(waiting).toHaveLength(1));
      setTurn(1);
      await vi.waitFor(() => expect(waiting).toHaveLength(2));
      waiting[1](2222);
      await vi.waitFor(() => expect(section.value()?.totals.day.visits).toBe(2222));
      waiting[0](1111);
      await new Promise((done) => setTimeout(done, 20));
      expect(JSON.parse(localStorage.getItem('snap.talmud') ?? '{}').totals.day.visits).toBe(2222);
      dispose();
    });
  });
});
