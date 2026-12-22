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
};
/** The 30-day spend for one site, as GET /api/billing answers. */
const spend = (app: 'talmud' | 'tanach', usd: number, attempts: number) => ({
  app,
  from: '2026-11-21',
  through: '2026-12-21',
  totals: {
    attempts,
    unresolved: 12,
    gatewayHits: 150,
    billedNanos: Math.round(usd * 1e9),
    firstRecordedAt: '2026-11-21T03:00:00.000Z',
  },
  byProducer: [
    { producer: 'synthesis', attempts: attempts - 10, billedNanos: Math.round(usd * 0.75e9) },
    { producer: 'events', attempts: 10, billedNanos: Math.round(usd * 0.25e9) },
  ],
  byDay: [
    { day: '2026-12-19', attempts: 10, billedNanos: Math.round(usd * 0.25e9) },
    { day: '2026-12-20', attempts: attempts - 10, billedNanos: Math.round(usd * 0.75e9) },
  ],
});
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

const w3 = (month: number) => ({ day: 1, week: Math.round(month / 4), month });
/** What reached one site other than readers: API callers and MCP use. */
const surfaceFor = (site: 'talmud' | 'tanach') => ({
  ok: true,
  byDay: [
    { date: '2026-12-19', app: 5000, mcp: 3, api: 40 },
    { date: '2026-12-20', app: 7000, mcp: 9, api: 60 },
  ],
  hits: { app: w3(12000), mcp: w3(12), api: w3(site === 'tanach' ? 4321 : 8765) },
  mcp: {
    calls: w3(200),
    errors: w3(8),
    timeouts: w3(2),
    connects: w3(50),
    clients: w3(30),
    byDay: [],
    byTool: [
      { tool: 'execute', calls: 200, ok: 190, errors: 8, timeouts: 2, p50Ms: 200, p95Ms: 900 },
    ],
    topRoutes: [
      { route: '/api/daf/:tractate/:page', hits: 77, errors: 0, p95Ms: 400 },
      { route: '/api/brand-new/:id', hits: 3, errors: 1, p95Ms: 90 },
    ],
    routeRequests: 95,
    recentErrors: [],
    recentRuns: [
      {
        ts: '2026-12-22 14:02:09',
        tool: 'execute',
        outcome: 'ok',
        ms: 812,
        requests: 42,
        failed: 1,
        calls: [
          { route: '/api/daf/:tractate/:page', requests: 40, failed: 0 },
          { route: '/api/rabbi/:slug', requests: 2, failed: 1 },
        ],
      },
      {
        ts: '2026-12-22 13:40:00',
        tool: 'execute',
        outcome: 'error',
        ms: 9,
        requests: 0,
        failed: 0,
        calls: [],
      },
      {
        ts: '2026-12-22 13:38:00',
        tool: 'get_daf',
        outcome: 'error',
        ms: 2,
        requests: 0,
        failed: 0,
        calls: null,
      },
      {
        ts: '2026-12-22 13:39:00',
        tool: 'search',
        outcome: 'ok',
        ms: 30,
        requests: 0,
        failed: 0,
        calls: null,
      },
      {
        ts: '2026-12-20 08:00:00',
        tool: 'execute',
        outcome: 'timeout',
        ms: 90_000,
        requests: 0,
        failed: 0,
        calls: null,
      },
    ],
  },
  api: {
    callers: [
      {
        label: 'example.org',
        kind: 'site',
        calls: 900,
        clients: 40,
        first: '2026-12-01 00:00:00',
        last: '2026-12-20 10:00:00',
        networks: [],
      },
      {
        label: 'curl (unnamed)',
        kind: 'unlabeled',
        calls: 300,
        clients: 12,
        first: '2026-12-01 00:00:00',
        last: '2026-12-20 10:00:00',
        networks: [
          { name: 'Hetzner Online GmbH', calls: 250 },
          { name: 'Comcast Cable', calls: 50 },
        ],
      },
      {
        label: 'yisouspider',
        kind: 'named',
        calls: 20,
        clients: 9,
        first: '2026-12-01 00:00:00',
        last: '2026-12-11 10:00:00',
        // An answer kept from before networks were recorded has no list.
      },
    ],
    reported: [],
    overLimit: [],
    // Tanach's answer counts addresses once across callers; Talmud's is an
    // older kept answer without that count.
    ...(site === 'tanach' ? { addresses: 55 } : {}),
  },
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
    if (url === '/api/billing') return Response.json(spend('talmud', 771.93, 577_341));
    if (url === '/api/billing?site=tanach') return Response.json(spend('tanach', 0.64, 4_744));
    if (url === '/api/usage/telemetry') return Response.json(healthFor('talmud'));
    if (url === '/api/usage/telemetry?site=tanach') return Response.json(healthFor('tanach'));
    if (url === '/api/usage/health')
      return Response.json({ jobErrors: [], lintFailures: { counts: {}, recent: [] } });
    if (url === '/api/usage/surfaces')
      return Response.json({
        configured: true,
        ok: true,
        windowDays: 30,
        apps: { talmud: surfaceFor('talmud'), tanach: surfaceFor('tanach') },
      });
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

  it('opens the Cost tab on both sites with the same plain spend card', async () => {
    const { fetch, asked } = dashboard();
    vi.stubGlobal('fetch', fetch);
    // Without the router's address the page keeps its own tab, so the clicks
    // below move between tabs the way a reader would.
    const view = render(() => <UsagePage />);
    fireEvent.click(view.getByRole('button', { name: 'Cost' }));

    // Tanach: the same first card as Talmud, with Tanach's own number.
    fireEvent.click(view.getByRole('button', { name: 'tanach.dev' }));
    await vi.waitFor(() => {
      expect(asked).toContain('/api/usage/tanach-cost');
      expect(asked).toContain('/api/billing?site=tanach');
    });
    // The picker that used to sit inside the Cost tab is gone: one switch only.
    expect(view.getAllByRole('button', { name: 'tanach.dev' })).toHaveLength(1);
    const spent = () =>
      view.getByText('Spent on AI · last 30 days').closest('.usage-stat') as HTMLElement;
    await vi.waitFor(() => expect(within(spent()).getByText('$0.6400')).toBeTruthy());
    // One line says what the number covers and what it leaves out.
    expect(
      view.getByText(
        '4,744 calls to the AI model · 150 answered from a cache at no charge · 12 with no cost on record, so not in the total',
      ),
    ).toBeTruthy();
    // Nothing on the tab uses the words that confused people.
    expect(view.queryByText(/known charges|current key|Recorded charges|Attempts/)).toBeNull();

    // Per chapter counts the two chapters, not the weekly portion or the word
    // lookups: (0.30 + 0.05) / 2.
    expect(view.getByText('$0.1750')).toBeTruthy();
    expect(view.getByText('average over 2 chapters, all time')).toBeTruthy();
    // Cost per call is the card's own spend over the card's own calls, the
    // same record the charts beside it draw: $0.64 over 4,744 calls.
    const perCall = view.getByText('Cost per call').closest('.usage-stat') as HTMLElement;
    expect(within(perCall).getByText('$0.0001')).toBeTruthy();
    expect(within(perCall).getByText('average, last 30 days')).toBeTruthy();
    // The same charts and sections as Talmud's tab. The producer rows are the
    // 30-day spend, so they add up to the card.
    expect(view.getByText('Spend over time')).toBeTruthy();
    expect(view.getByText('Cost per call over time')).toBeTruthy();
    expect(view.getByText('Spend by producer')).toBeTruthy();
    expect(view.getByText('2 producers · last 30 days')).toBeTruthy();
    expect(view.getByText('Cost by chapter')).toBeTruthy();
  });

  it('never shows Talmud’s spend under Tanach’s name', async () => {
    // A server that ignores `site` answers with Talmud's spend.
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/billing')) return Response.json(spend('talmud', 771.93, 577_341));
      if (url === '/api/usage/tanach-cost') return Response.json(tanachCost);
      return new Response('{}', { status: 503 });
    });
    vi.stubGlobal('fetch', fetch);
    const view = render(() => <UsagePage reader="tanach" params={{ rest: 'cost' }} />);
    await view.findByText('Cost per chapter');
    await vi.waitFor(() =>
      expect(fetch).toHaveBeenCalledWith('/api/billing?site=tanach', undefined),
    );
    await new Promise((done) => setTimeout(done, 20));
    expect(view.queryByText('$771.93')).toBeNull();
    expect(localStorage.getItem('usage.snap.spend.tanach')).toBeNull();
  });

  it('says so when the spend on screen is an old copy that could not be refreshed', async () => {
    // A copy saved on an earlier visit, and a read that fails today.
    localStorage.setItem('usage.snap.spend.tanach', JSON.stringify(spend('tanach', 0.64, 4_744)));
    const { fetch } = dashboard();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input) === '/api/billing?site=tanach'
          ? new Response('{}', { status: 500 })
          : fetch(input),
      ),
    );
    const view = render(() => <UsagePage reader="tanach" params={{ rest: 'cost' }} />);
    await view.findByText('$0.6400');
    await view.findByText(/could not be refreshed/);
  });

  it('still shows the 30-day spend when Tanach’s cost read fails', async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) =>
      String(input) === '/api/billing?site=tanach'
        ? Response.json(spend('tanach', 0.64, 4_744))
        : new Response('{}', { status: 503 }),
    );
    vi.stubGlobal('fetch', fetch);
    const view = render(() => <UsagePage reader="tanach" params={{ rest: 'cost' }} />);
    await view.findByText(/Failed to load/);
    await view.findByText('$0.6400');
  });

  it('on staging, shows the live site’s study counts and keeps staging’s own a click away', async () => {
    const { fetch, asked } = dashboard();
    vi.stubGlobal('fetch', fetch);
    const view = render(() => <UsagePage staging params={{ rest: 'study' }} />);
    await view.findByText('These are the live site’s counts.');
    expect(asked).toContain('/api/usage/study');
    expect(asked).not.toContain('/api/usage/study?own=1');
    fireEvent.click(view.getByRole('button', { name: 'Show staging’s own' }));
    await view.findByText(/These are staging’s own counts\./);
    await vi.waitFor(() => expect(asked).toContain('/api/usage/study?own=1'));
    // The way back stays on the page whatever that read answers.
    expect(view.getByRole('button', { name: 'Show the live site’s' })).toBeTruthy();
  });

  it('says nothing about staging anywhere else, where there is one set of counts', async () => {
    const { fetch } = dashboard();
    vi.stubGlobal('fetch', fetch);
    // The test page runs on localhost: a local server has only its own counts.
    const view = render(() => <UsagePage params={{ rest: 'study' }} />);
    await view.findByText('Study activity');
    expect(view.queryByText('These are the live site’s counts.')).toBeNull();
    expect(view.queryByRole('button', { name: 'Show staging’s own' })).toBeNull();
  });

  it('puts the API and the MCP on one tab, with callers in plain words', async () => {
    const { fetch } = dashboard();
    vi.stubGlobal('fetch', fetch);
    const view = render(() => <UsagePage params={{ rest: 'api' }} />);
    // There is no separate MCP tab any more.
    expect(view.queryByRole('button', { name: 'MCP' })).toBeNull();

    // Headline cards: API calls, addresses, MCP calls, MCP failures.
    const card = (label: string) => view.getByText(label).closest('.usage-stat') as HTMLElement;
    await view.findByText('API calls · last 30 days');
    expect(within(card('API calls · last 30 days')).getByText('8,765')).toBeTruthy();
    expect(within(card('Addresses calling')).getByText('61')).toBeTruthy();
    expect(within(card('MCP tool calls · last 30 days')).getByText('200')).toBeTruthy();
    // 8 errors and 2 timeouts out of 200 calls.
    expect(within(card('MCP calls that failed')).getByText('5.0%')).toBeTruthy();
    expect(within(card('MCP calls that failed')).getByText('10 of 200 calls')).toBeTruthy();

    // One line a caller: a logo, a name, and its kind in two or three words.
    // The full sentence is the kind's tooltip.
    const row = (name: string) => view.getByText(name).closest('tr') as HTMLElement;
    expect(within(row('example.org')).getByText('Website')).toBeTruthy();
    expect(
      within(row('example.org')).getByTitle('A website whose pages load data from here.'),
    ).toBeTruthy();
    const logos = [...view.container.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(logos).toContain('https://icons.duckduckgo.com/ip3/example.org.ico');
    expect(logos).toContain('https://icons.duckduckgo.com/ip3/curl.se.ico');
    // A generic tool: what it is, and whose networks it called from, each
    // company by its everyday name.
    expect(within(row('curl')).getByText('Unnamed script')).toBeTruthy();
    // A crawler that names itself, in words a visitor knows.
    expect(within(row('Yisou spider (Shenma search)')).getByText('Search engine')).toBeTruthy();
    // The sentence that sat under every name is now said once, in a short
    // list of what each kind means, for a reader who cannot hover.
    const kinds = view.getByText('What the kinds mean').closest('details') as HTMLElement;
    expect(within(kinds).getAllByText(/It did not say whose/)).toHaveLength(1);
    expect(within(kinds).getByText('Search engine')).toBeTruthy();
    expect(view.getAllByText(/It did not say whose/)).toHaveLength(1);
    // A phone has no From column, so the networks are also under the name.
    expect(within(row('curl')).getAllByText('Hetzner, Comcast')).toHaveLength(2);

    // Everything about the MCP is in one box.
    const box = view
      .getByText('What assistants did through the MCP')
      .closest('.ui-detail-section') as HTMLElement;
    // The two tools, in words that say what each does. A call that timed out
    // counts as failed: 8 errors and 2 timeouts.
    const tool = within(box).getByText('Ran code that asks the API for data').closest('tr');
    expect(within(tool as HTMLElement).getByText('200')).toBeTruthy();
    expect(within(tool as HTMLElement).getByText('10')).toBeTruthy();
    // What that code asked for: a plain name and the path on one line. A
    // route with no name yet is shown by its path.
    expect(within(box).getByText('Requests in the last 30 days: 95')).toBeTruthy();
    expect(within(box).getByText('Text of a daf')).toBeTruthy();
    expect(within(box).getByText('/api/daf/:tractate/:page')).toBeTruthy();
    expect(within(box).getByText('/api/brand-new/:id')).toBeTruthy();
    // Run by run: what each one asked for.
    expect(within(box).queryByText('12-22 14:02')).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Latest runs' }));
    expect(within(box).getByText('12-22 14:02')).toBeTruthy();
    expect(within(box).queryByText('/api/brand-new/:id')).toBeNull();
    expect(within(box).getByText('×40')).toBeTruthy();
    expect(within(box).getByText('One sage’s record')).toBeTruthy();
    expect(within(box).getByText('(failed: 1)')).toBeTruthy();
    // Code that asked for nothing, and a tool that never ran.
    expect(within(box).getAllByText('nothing')).toHaveLength(2);
    expect(within(box).getByText('the list of routes only')).toBeTruthy();
    expect(within(box).getByText('not recorded for this run')).toBeTruthy();
    expect(within(box).getByText('timed out')).toBeTruthy();
    // A tool the MCP does not have is shown by the name the caller used.
    expect(within(box).getByText('get_daf')).toBeTruthy();
    // The failures are the third view of the same box.
    fireEvent.click(within(box).getByRole('button', { name: 'Latest failures' }));
    expect(within(box).queryByText('12-22 14:02')).toBeNull();
    expect(
      within(box).getByText('The last 7 days, the newest 20 at most. Times are UTC.'),
    ).toBeTruthy();

    // The switch shows the other site's numbers on the same screen.
    fireEvent.click(view.getByRole('button', { name: 'tanach.dev' }));
    await vi.waitFor(() =>
      expect(within(card('API calls · last 30 days')).getByText('4,321')).toBeTruthy(),
    );
    // An address under two callers is counted once: the server's own count.
    expect(within(card('Addresses calling')).getByText('55')).toBeTruthy();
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

  it('reloads the 30-day spend when Refresh is pressed', async () => {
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
