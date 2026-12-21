import { cleanup, fireEvent, render } from '@solidjs/testing-library';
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
    if (url === '/api/usage/surfaces') return Response.json({ configured: false, apps: {} });
    return new Response('{}', { status: 503 });
  });
  return { fetch, asked };
}

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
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

  it('reads Tanach charges on the Cost tab and says Health has no Tanach records', async () => {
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

    fireEvent.click(view.getByRole('button', { name: 'Health' }));
    expect(view.getByText(/tanach\.dev does not record speed/)).toBeTruthy();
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
    await view.findByText(/the server answered for the other site/);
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
