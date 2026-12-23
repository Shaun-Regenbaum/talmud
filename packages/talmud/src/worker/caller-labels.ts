/**
 * Who is calling the API, as best we can tell, for the Analytics "API" tab.
 *
 * Old rows hold only a hash of (IP address, User-Agent), a coarse client family,
 * and now an optional declared app name. Nothing is edited: this runs when the
 * numbers are read, so a rule added today relabels old rows too.
 *
 * Labels, strongest first:
 *   confirmed  someone said who it is (the private list, see KV below)
 *   declared   the caller sent an X-App header
 *   named      its User-Agent names the app (argument-map-candidates, havruta, ...)
 *   assistant  the call came from an AI company's own network, or the hash
 *              matches an address in a published AI-assistant range
 *   site       a browser on someone else's site, and the site is on record
 *   browser    a browser on someone else's site, from before sites were kept
 *   silent     no User-Agent at all
 *   unlabeled  a generic tool (curl, node, python) we cannot place
 */

import { clientHash } from '@corpus/core/telemetry/surface';

export type CallerKind =
  | 'declared'
  | 'named'
  | 'assistant'
  | 'internal'
  | 'site'
  | 'browser'
  | 'silent'
  | 'unlabeled';

const KINDS: readonly CallerKind[] = [
  'declared',
  'named',
  'assistant',
  'internal',
  'site',
  'browser',
  'silent',
  'unlabeled',
];

export interface CallerRow {
  /** X-App header; '' when none (always '' on rows written before it existed). */
  app: string;
  /** uaFamily() of the User-Agent: 'curl', 'node', 'browser', 'none', or a product name. */
  ua: string;
  /** clientHash(ip, user-agent). */
  client: string;
  /** The other website a browser call came from; '' or absent when not kept. */
  site?: string;
  /** The owner of the caller's network; '' or absent when not kept. */
  network?: string;
}

export interface CallerLabel {
  label: string;
  kind: CallerKind;
}

/** Client families that say what tool made the call, not which app. */
export const GENERIC_UA = new Set([
  'curl',
  'node',
  'undici',
  'bun',
  'deno',
  'python-requests',
  'python-httpx',
  'aiohttp',
  'go-http-client',
  'okhttp',
  'dalvik',
  'axios',
  'wget',
  'java',
  'httpie',
  'other',
]);

/**
 * Address ranges that belong to an AI assistant's hosted tools, with the exact
 * User-Agent each is seen sending. The hash only matches when both the address
 * and the User-Agent string are exactly right, so this finds a known pattern and
 * will miss variants. Checked against RDAP: 160.79.104.0/21 is Anthropic's.
 */
export const ASSISTANT_RANGES: Array<{
  label: string;
  /** First three octets of each /24 in the range. */
  prefixes: string[];
  userAgents: string[];
}> = [
  {
    label: 'AI assistant (Anthropic network)',
    prefixes: [104, 105, 106, 107, 108, 109, 110, 111].map((n) => `160.79.${n}`),
    userAgents: ['curl/8.5.0'],
  },
];

/** Networks that belong to a company whose AI assistants fetch pages for the
 *  people using them. A call from one of these networks is that company's
 *  machine, whatever tool it names. Matched on the owner's name as Cloudflare
 *  reports it, so it needs no list of addresses. */
export const ASSISTANT_NETWORKS: Array<{ label: string; owner: RegExp }> = [
  { label: 'AI assistant (Anthropic network)', owner: /\banthropic\b/i },
  { label: 'AI assistant (OpenAI network)', owner: /\bopenai\b/i },
  { label: 'AI assistant (Perplexity network)', owner: /\bperplexity\b/i },
];

/** KV key (in the CACHE namespace) holding callers confirmed one by one. */
export const KNOWN_CALLERS_KEY = 'usage-known-callers:v1';

/**
 * Callers confirmed one by one, keyed by clientHash, read from KV so the list
 * is not in this public repository: a hash of an address can be turned back into
 * the address by brute force, so it should not sit in the source. Shape:
 *   { "<hash>": { "label": "Internal job (owner)", "kind": "internal" } }
 * A caller goes here only when someone confirms who it is. Nothing is guessed.
 * Bad entries are dropped, never thrown on: this feeds a read-only page.
 */
export function parseKnownCallers(raw: unknown): Record<string, CallerLabel> {
  const out: Record<string, CallerLabel> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [hash, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[0-9a-f]{12}$/.test(hash) || !v || typeof v !== 'object') continue;
    const { label, kind } = v as { label?: unknown; kind?: unknown };
    if (typeof label !== 'string' || label.length === 0 || label.length > 60) continue;
    if (typeof kind !== 'string' || !KINDS.includes(kind as CallerKind)) continue;
    out[hash] = { label, kind: kind as CallerKind };
  }
  return out;
}

let assistantHashes: Promise<Map<string, string>> | undefined;

/** hash -> label for every address in the assistant ranges. Built once per isolate. */
export function assistantHashMap(): Promise<Map<string, string>> {
  assistantHashes ??= (async () => {
    const m = new Map<string, string>();
    for (const r of ASSISTANT_RANGES) {
      for (const prefix of r.prefixes) {
        for (let d = 0; d < 256; d++) {
          for (const ua of r.userAgents) m.set(await clientHash(`${prefix}.${d}`, ua), r.label);
        }
      }
    }
    return m;
  })();
  return assistantHashes;
}

export function classifyCaller(
  row: CallerRow,
  assistants: Map<string, string>,
  known: Record<string, CallerLabel> = {},
): CallerLabel {
  const confirmed = known[row.client];
  if (confirmed) return confirmed;
  if (row.app) return { label: row.app, kind: 'declared' };
  const assistant =
    assistants.get(row.client) ??
    ASSISTANT_NETWORKS.find((n) => row.network && n.owner.test(row.network))?.label;
  if (assistant) return { label: assistant, kind: 'assistant' };
  if (row.ua === 'none' || row.ua === '') return { label: 'No User-Agent', kind: 'silent' };
  if (row.ua === 'browser') {
    // One row per website once the site is on record. Pages on private
    // networks share one row: 'private' is all that was kept of them.
    if (row.site) return { label: row.site, kind: 'site' };
    return { label: 'Browser on another site', kind: 'browser' };
  }
  if (GENERIC_UA.has(row.ua)) return { label: `${row.ua} (unnamed)`, kind: 'unlabeled' };
  return { label: row.ua, kind: 'named' };
}

export interface CallerSqlRow extends CallerRow {
  hits: number;
  first: string;
  last: string;
}

export interface CallerGroup {
  label: string;
  kind: CallerKind;
  calls: number;
  /** Distinct client hashes: addresses seen, not people. */
  clients: number;
  first: string;
  last: string;
  /** The networks most of its calls came from, busiest first, at most three.
   *  Empty for calls made before networks were kept. */
  networks: Array<{ name: string; calls: number }>;
}

/** How many different addresses called, counting one that appears under two
 *  labels (a browser on two websites, say) once. */
export function distinctAddresses(rows: Array<{ client: string }>): number {
  return new Set(rows.map((r) => r.client)).size;
}

/** Group per-client rows into one line per label. Pure. */
export function groupCallers(
  rows: CallerSqlRow[],
  assistants: Map<string, string>,
  known: Record<string, CallerLabel> = {},
): CallerGroup[] {
  const groups = new Map<
    string,
    CallerGroup & { seen: Set<string>; byNetwork: Map<string, number> }
  >();
  for (const r of rows) {
    const { label, kind } = classifyCaller(r, assistants, known);
    const key = `${kind}|${label}`;
    const g = groups.get(key) ?? {
      label,
      kind,
      calls: 0,
      clients: 0,
      first: r.first,
      last: r.last,
      networks: [],
      seen: new Set<string>(),
      byNetwork: new Map<string, number>(),
    };
    g.calls += r.hits;
    g.seen.add(r.client);
    if (r.network) g.byNetwork.set(r.network, (g.byNetwork.get(r.network) ?? 0) + r.hits);
    if (r.first && (!g.first || r.first < g.first)) g.first = r.first;
    if (r.last > g.last) g.last = r.last;
    groups.set(key, g);
  }
  return [...groups.values()]
    .map(({ seen, byNetwork, ...g }) => ({
      ...g,
      clients: seen.size,
      networks: [...byNetwork]
        .map(([name, calls]) => ({ name, calls }))
        .sort((a, b) => b.calls - a.calls)
        .slice(0, 3),
    }))
    .sort((a, b) => b.calls - a.calls);
}
