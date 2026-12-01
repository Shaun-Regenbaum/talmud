/**
 * What a daf cost to build, per language and per card, read from the per-daf
 * cost keys that every model call writes (see recordCostLedgerEntry). The cost
 * rides in each key's metadata, so one prefix listing is the whole report: no
 * value reads, no 800-record cap, and it covers every language.
 */

import { DAF_COST_PREFIX, type DafCostMeta } from '@corpus/core/llm/llm';

export interface DafSpendRow {
  calls: number;
  usd: number;
}

export interface DafSpend {
  tractate: string;
  /** One entry per page seen; each splits its spend by language and by card. */
  pages: Record<
    string,
    {
      total: DafSpendRow;
      byLang: Record<string, DafSpendRow>;
      byProducer: Record<string, DafSpendRow>;
    }
  >;
  /** Whole-listing totals per language. */
  byLang: Record<string, DafSpendRow>;
  total: DafSpendRow;
  /** True when the listing was cut off before the end. */
  truncated: boolean;
}

function bump(row: DafSpendRow | undefined, usd: number): DafSpendRow {
  const r = row ?? { calls: 0, usd: 0 };
  r.calls += 1;
  r.usd += usd;
  return r;
}

/** Parse `llmcost-daf:v1:<tractate>:<page>:<lang>:<id>` into its parts. */
export function parseDafCostKey(name: string): { page: string; lang: string } | null {
  if (!name.startsWith(DAF_COST_PREFIX)) return null;
  const parts = name.slice(DAF_COST_PREFIX.length).split(':');
  if (parts.length < 4) return null;
  return { page: parts[parts.length - 3] as string, lang: parts[parts.length - 2] as string };
}

/** Add up listed keys. `since` (unix ms) drops older calls. Pure. */
export function summarizeDafSpend(
  tractate: string,
  keys: Array<{ name: string; metadata?: unknown }>,
  opts: { since?: number; truncated?: boolean } = {},
): DafSpend {
  const out: DafSpend = {
    tractate,
    pages: {},
    byLang: {},
    total: { calls: 0, usd: 0 },
    truncated: !!opts.truncated,
  };
  for (const k of keys) {
    const id = parseDafCostKey(k.name);
    const m = k.metadata as Partial<DafCostMeta> | undefined;
    if (!id || !m || typeof m.c !== 'number') continue;
    if (opts.since && typeof m.t === 'number' && m.t < opts.since) continue;
    let page = out.pages[id.page];
    if (!page) {
      page = { total: { calls: 0, usd: 0 }, byLang: {}, byProducer: {} };
      out.pages[id.page] = page;
    }
    const producer = `${m.p ?? 'unknown'}${id.lang === 'en' ? '' : `:${id.lang}`}`;
    bump(page.total, m.c);
    page.byLang[id.lang] = bump(page.byLang[id.lang], m.c);
    page.byProducer[producer] = bump(page.byProducer[producer], m.c);
    out.byLang[id.lang] = bump(out.byLang[id.lang], m.c);
    bump(out.total, m.c);
  }
  return out;
}

/** List the per-daf cost keys for a tractate (or one page) and summarize them. */
export async function readDafSpend(
  cache: KVNamespace,
  tractate: string,
  page: string | undefined,
  since: number,
): Promise<DafSpend> {
  const prefix = `${DAF_COST_PREFIX}${tractate}:${page ? `${page}:` : ''}`;
  const keys: Array<{ name: string; metadata?: unknown }> = [];
  let cursor: string | undefined;
  let rounds = 0;
  let truncated = false;
  do {
    const res = await cache.list({ prefix, cursor, limit: 1000 });
    keys.push(...res.keys);
    cursor = res.list_complete ? undefined : res.cursor;
    if (cursor && ++rounds >= 40) {
      truncated = true;
      break;
    }
  } while (cursor);
  return summarizeDafSpend(tractate, keys, { since, truncated });
}
