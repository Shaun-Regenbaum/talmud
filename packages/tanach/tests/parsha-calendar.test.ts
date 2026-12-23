import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentParsha } from '../src/worker/parsha-calendar';
import captured from './fixtures/sefaria-week-change.json';

// Sefaria's real answers for Saturday 26 and Sunday 27 December 2026.
const responses: Record<string, unknown> = captured.responses;

let saved: Map<string, string>;
let cache: KVNamespace;

beforeEach(() => {
  saved = new Map();
  cache = {
    get: async (key: string) => saved.get(key) ?? null,
    put: async (key: string, value: string) => void saved.set(key, value),
  } as unknown as KVNamespace;
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input) => {
      const answer = responses[String(input)];
      return answer ? Response.json(answer) : new Response(null, { status: 404 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const portionAt = async (time: string, timeZone: string | undefined) =>
  (await currentParsha(cache, { israel: false, timeZone, now: new Date(time) }))?.name;

describe('currentParsha', () => {
  it("changes at the visitor's own midnight, though last week's answer is saved", async () => {
    // One minute either side of midnight in London.
    expect(await portionAt('2026-12-26T23:59:00Z', 'Europe/London')).toBe('Vayechi');
    expect(await portionAt('2026-12-27T00:01:00Z', 'Europe/London')).toBe('Shemot');
  });

  it('gives each visitor the portion for their own day at the same moment', async () => {
    const moment = '2026-12-26T23:00:00Z';
    expect(await portionAt(moment, 'Asia/Tokyo')).toBe('Shemot');
    expect(await portionAt(moment, 'America/New_York')).toBe('Vayechi');
    expect(await portionAt(moment, undefined)).toBe('Vayechi');
  });

  it('asks Sefaria once for a day', async () => {
    await portionAt('2026-12-27T08:00:00Z', 'UTC');
    await portionAt('2026-12-27T20:00:00Z', 'UTC');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
