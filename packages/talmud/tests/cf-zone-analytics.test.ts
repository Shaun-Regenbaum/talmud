import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchZoneActivity, publicZoneError, usageSite } from '../src/worker/cf-zone-analytics';

// Build a GraphQL httpRequests1dGroups response for one zone.
function zoneResponse(
  rows: Array<{
    date: string;
    requests: number;
    uniques: number;
    countries?: Record<string, number>;
  }>,
) {
  return {
    data: {
      viewer: {
        zones: [
          {
            httpRequests1dGroups: rows.map((r) => ({
              dimensions: { date: r.date },
              sum: {
                requests: r.requests,
                countryMap: Object.entries(r.countries ?? {}).map(
                  ([clientCountryName, requests]) => ({ clientCountryName, requests }),
                ),
              },
              uniq: { uniques: r.uniques },
            })),
          },
        ],
      },
    },
  };
}

// Mock fetch keyed by the zoneTag in the request body, so each zone gets its
// own canned response (or error).
function mockFetchByZone(
  byZone: Record<string, unknown | { httpError: number } | { gqlError: string }>,
) {
  return vi.fn(async (_url: string, init: { body: string }) => {
    const tag = JSON.parse(init.body).variables.zoneTag as string;
    const r = byZone[tag];
    if (r && typeof r === 'object' && 'httpError' in r) {
      return {
        ok: false,
        status: (r as { httpError: number }).httpError,
        json: async () => ({}),
      } as Response;
    }
    if (r && typeof r === 'object' && 'gqlError' in r) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ errors: [{ message: (r as { gqlError: string }).gqlError }] }),
      } as unknown as Response;
    }
    return { ok: true, status: 200, json: async () => r } as unknown as Response;
  });
}

afterEach(() => vi.unstubAllGlobals());

const TOK = { CF_ZONE_ANALYTICS_TOKEN: 't' };

describe('fetchZoneActivity multi-zone', () => {
  it('not configured when token or zone tags missing', async () => {
    expect((await fetchZoneActivity({ CF_ZONE_TAG: 'a,b' })).configured).toBe(false);
    expect((await fetchZoneActivity({ ...TOK, CF_ZONE_TAG: '' })).configured).toBe(false);
  });

  it('merges daily rows across two zones by date', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchByZone({
        A: zoneResponse([
          { date: '2026-06-02', requests: 100, uniques: 10, countries: { US: 80, IL: 20 } },
        ]),
        B: zoneResponse([{ date: '2026-06-02', requests: 5, uniques: 2, countries: { IL: 5 } }]),
      }),
    );
    const act = await fetchZoneActivity({ ...TOK, CF_ZONE_TAG: 'A,B' }, 30);
    expect(act.ok).toBe(true);
    expect(act.error).toBeUndefined();
    // same-date rows from both zones collapse to one merged row
    expect(act.byDay).toHaveLength(1);
    expect(act.byDay?.[0]).toMatchObject({ date: '2026-06-02', requests: 105, visits: 12 });
    // countries summed across zones
    const il = act.byCountry?.find((c) => c.country === 'IL');
    expect(il?.requests).toBe(25);
    expect(act.totals?.day.requests).toBe(105);
  });

  it('drops an unauthorized zone but still reports the authorized one', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchByZone({
        A: zoneResponse([{ date: '2026-06-02', requests: 100, uniques: 10 }]),
        B: { gqlError: 'zones [B] are not authorized' },
      }),
    );
    const act = await fetchZoneActivity({ ...TOK, CF_ZONE_TAG: 'A,B' }, 30);
    expect(act.ok).toBe(true);
    expect(act.totals?.day.requests).toBe(100);
    // partial failure is surfaced in the payload (dashboard hides it while ok)
    expect(act.error).toContain('B');
  });

  it('fails (ok:false) only when every zone fails', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchByZone({
        A: { httpError: 403 },
        B: { gqlError: 'not authorized' },
      }),
    );
    const act = await fetchZoneActivity({ ...TOK, CF_ZONE_TAG: 'A,B' }, 30);
    expect(act.configured).toBe(true);
    expect(act.ok).toBe(false);
    expect(act.error).toContain('A');
    expect(act.error).toContain('B');
  });
});

describe('fetchZoneActivity for tanach.dev', () => {
  it('reads the Tanach zone list and leaves the Talmud zones out', async () => {
    const fetch = mockFetchByZone({
      A: zoneResponse([{ date: '2026-06-02', requests: 100, uniques: 10 }]),
      T: zoneResponse([{ date: '2026-06-02', requests: 7, uniques: 3 }]),
    });
    vi.stubGlobal('fetch', fetch);
    const env = { ...TOK, CF_ZONE_TAG: 'A', CF_ZONE_TAG_TANACH: 'T' };
    const tanach = await fetchZoneActivity(env, 30, 'tanach');
    expect(tanach.totals?.day).toMatchObject({ requests: 7, visits: 3 });
    expect(fetch).toHaveBeenCalledTimes(1);
    // With no site, the answer is Talmud's, as it was before the switch.
    expect((await fetchZoneActivity(env, 30)).totals?.day.requests).toBe(100);
  });

  it('reads Tanach’s zone with Tanach’s own token, and Talmud’s zones with the main one', async () => {
    const tokens: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: { headers: Record<string, string>; body: string }) => {
        tokens.push(`${JSON.parse(init.body).variables.zoneTag}=${init.headers.authorization}`);
        return {
          ok: true,
          status: 200,
          json: async () => zoneResponse([{ date: '2026-06-02', requests: 1, uniques: 1 }]),
        } as unknown as Response;
      }),
    );
    const env = {
      CF_ZONE_ANALYTICS_TOKEN: 'main',
      CF_ZONE_ANALYTICS_TOKEN_TANACH: 'tanach-only',
      CF_ZONE_TAG: 'A',
      CF_ZONE_TAG_TANACH: 'T',
    };
    await fetchZoneActivity(env, 30, 'tanach');
    await fetchZoneActivity(env, 30, 'talmud');
    expect(tokens).toEqual(['T=Bearer tanach-only', 'A=Bearer main']);
    // Without its own token, Tanach falls back to the main one.
    tokens.length = 0;
    await fetchZoneActivity({ ...env, CF_ZONE_ANALYTICS_TOKEN_TANACH: undefined }, 30, 'tanach');
    expect(tokens).toEqual(['T=Bearer main']);
  });

  it('names the missing var when the Tanach zone is not set', async () => {
    const act = await fetchZoneActivity({ ...TOK, CF_ZONE_TAG: 'A' }, 30, 'tanach');
    expect(act.configured).toBe(false);
    expect(act.error).toContain('CF_ZONE_TAG_TANACH');
  });

  it('treats any site but tanach as talmud', () => {
    expect(usageSite('tanach')).toBe('tanach');
    expect(usageSite(undefined)).toBe('talmud');
    expect(usageSite('constructor')).toBe('talmud');
  });
});

// The error text is shown on the public Analytics page. Cloudflare's own
// message names the API token and the zone by id, so it must not be passed on.
describe('what a refused zone read says in public', () => {
  const refusal =
    "Actor 'com.cloudflare.api.token.0123456789abcdef0123456789abcdef' does not have permission 'com.cloudflare.api.account.zone.analytics.read' for zone fedcba9876543210fedcba9876543210";

  it('gives the reason in plain words and keeps Cloudflare’s message for the log', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', mockFetchByZone({ T: { gqlError: refusal } }));
    const act = await fetchZoneActivity({ ...TOK, CF_ZONE_TAG_TANACH: 'T' }, 30, 'tanach');
    expect(act.ok).toBe(false);
    expect(act.error).toBe(
      'T: the analytics token is not allowed to read this zone (it needs Zone Analytics: Read on it)',
    );
    expect(act.error).not.toMatch(/[0-9a-f]{32}/);
    expect(act.error).not.toContain('com.cloudflare');
    // The owner can still find out exactly what Cloudflare said.
    expect(warn.mock.calls.flat().join(' ')).toContain('0123456789abcdef0123456789abcdef');
    warn.mockRestore();
  });

  it('says only that the query was refused when the reason is something else', () => {
    expect(
      publicZoneError('unknown field "x" on type "Zone" 0123456789abcdef0123456789abcdef'),
    ).toBe('Cloudflare refused the query (the Worker log has the details)');
  });
});
