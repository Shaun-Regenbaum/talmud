/**
 * Surface telemetry: which SURFACE a request came through — the app (browser),
 * the MCP bridge, or a direct API client — plus one record per MCP request
 * (method, tool, outcome, latency). Written to a Workers Analytics Engine
 * dataset (one per worker) so the Usage page can answer "how many people use
 * the MCP, what do they call, how often does it time out" without the app
 * keeping counters in KV. Read back through the account-level SQL API.
 *
 * Row layout (one dataset, `index1` = record kind):
 *   hit: blobs [kind='hit', surface, route, method, statusClass, uaFamily, client, app,
 *               site, network]
 *        doubles [ms, 1]
 *        `app` is the name the caller declared in the X-App header ('' if none;
 *        rows written before it existed have no blob8 at all).
 *        `site` and `network` say where a direct API call came from, and
 *        never where a reader is. `site` is the public name of another
 *        website whose page made the call (browsers only). `network` is the
 *        owner of the network a script or server called from (never kept for
 *        a browser, which is a person). Both are '' for a reader on our own
 *        site and for the MCP bridge, and absent on older rows.
 *   reported: blobs [kind='reported', app, route, period, client]  doubles [count]
 *        usage an app counted itself (it keeps its own copy and tells us), kept
 *        apart from `hit` rows so reported and measured are never mixed up.
 *   limit: blobs [kind='limit', route, client, app, mode, bucket]  doubles [1]
 *        a request that went over the rate limit (see ./rate-limit).
 *   mcp: blobs [kind='mcp', jsonrpcMethod, tool, outcome, statusClass, uaFamily,
 *               client, errorSnippet, calls]
 *        doubles [ms, 1, httpStatus, apiRequests, apiRequestsFailed]
 *        `calls` says which API routes an `execute` call's code asked for and
 *        how often (see packMcpCalls). It names routes only: never the code,
 *        nor the daf, verse or sage that was asked about. '' on every other
 *        row and on rows written before it existed.
 * `client` is a truncated hash of (ip, user-agent): enough to count distinct
 * callers per day, not enough to identify anyone.
 */

import type { Context, MiddlewareHandler } from 'hono';
import { matchedRoutes } from 'hono/route';
import { isContentLang } from '../cache/lang';
import { type McpCall, type McpEvent, OTHER_ROUTE, VIA_HEADER, VIA_MCP } from '../mcp/code-mode';

export type Surface = 'app' | 'mcp' | 'api';
export const SURFACES: readonly Surface[] = ['app', 'mcp', 'api'];

/** The minimal Analytics Engine surface (the binding satisfies this). */
export interface SurfaceSink {
  writeDataPoint(event?: AnalyticsEngineDataPoint): void;
}

interface HeaderReader {
  get(name: string): string | null | undefined;
}

/**
 * mcp = came through the MCP bridge (it stamps x-corpus-via). app = a browser
 * on our own site (Sec-Fetch-Site same-origin/same-site, or a typed URL).
 * api = everything else: curl, a server backend, another site's browser code.
 */
export function classifySurface(h: HeaderReader): Surface {
  if ((h.get(VIA_HEADER) ?? '').toLowerCase() === VIA_MCP) return 'mcp';
  const site = (h.get('sec-fetch-site') ?? '').toLowerCase();
  if (site === 'same-origin' || site === 'same-site' || site === 'none') return 'app';
  return 'api';
}

/** Coarse client family from a User-Agent: 'browser', 'claude-code', 'node',
 *  'python-requests', … — the product token before the version. */
export function uaFamily(ua: string | null | undefined): string {
  if (!ua) return 'none';
  if (/mozilla\//i.test(ua)) return 'browser';
  const m = ua.match(/^([A-Za-z][A-Za-z0-9._-]{0,30})/);
  return (m?.[1] ?? 'other').toLowerCase();
}

/** 12 hex chars of SHA-256(ip|ua): a per-caller key for distinct counts. */
export async function clientHash(
  ip: string | null | undefined,
  ua: string | null | undefined,
): Promise<string> {
  const data = new TextEncoder().encode(`${ip ?? ''}|${ua ?? ''}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)]
    .slice(0, 6)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** The app name a caller declared in the `X-App` header: letters, digits, dot,
 *  dash, underscore and space, up to 40 characters. Anything else is ignored, so
 *  the dataset never stores arbitrary text. '' when absent or unusable. */
export function declaredApp(h: HeaderReader): string {
  const v = (h.get('x-app') ?? '').trim();
  return /^[A-Za-z0-9._ -]{1,40}$/.test(v) ? v : '';
}

/** Endings that are never a public website: private networks, test names. */
const PRIVATE_ENDINGS = new Set([
  'internal',
  'local',
  'localhost',
  'localdomain',
  'lan',
  'corp',
  'home',
  'intranet',
  'private',
  'test',
  'invalid',
  'example',
]);
/** Two-letter country domains sell names one level down: bbc.co.uk, x.org.il. */
const COUNTRY_SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'edu', 'muni']);
/** Hosts where each customer's site is one level down: someone.github.io. */
const SHARED_HOSTS = new Set([
  'github.io',
  'gitlab.io',
  'vercel.app',
  'netlify.app',
  'pages.dev',
  'workers.dev',
  'web.app',
  'firebaseapp.com',
  'herokuapp.com',
  'fly.dev',
  'onrender.com',
  'replit.app',
  'glitch.me',
  'surge.sh',
]);

/** What callingSite returns for a page on a private network, on someone's own
 *  machine, or opened from a bare address: that there was one, never its name. */
export const PRIVATE_SITE = 'private';

/** The public name of a website from one of its hostnames: example.org for
 *  study.example.org, someone.github.io for someone.github.io. PRIVATE_SITE
 *  for a host that is not a public website. This is a short stand-in for the
 *  public suffix list: it only has to keep a private subdomain off a public
 *  page, and an unusual suffix just shows one label more or less. */
export function publicSiteName(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!/^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/.test(host)) return PRIVATE_SITE;
  const labels = host.split('.');
  const ending = labels[labels.length - 1];
  // No dot (localhost, intranet), a bare address, or a private ending.
  if (labels.length < 2 || /^\d+$/.test(ending) || PRIVATE_ENDINGS.has(ending)) return PRIVATE_SITE;
  const two = labels.slice(-2).join('.');
  const oneMore =
    labels.length > 2 &&
    (SHARED_HOSTS.has(two) ||
      (ending.length === 2 && COUNTRY_SECOND_LEVEL.has(labels[labels.length - 2])));
  return oneMore ? labels.slice(-3).join('.') : two;
}

/**
 * The other website a browser call came from: the public name of the host in
 * its Origin header, or in its Referer when there is no Origin. Never a path,
 * never an address, never a private hostname (see publicSiteName). '' when
 * the request names no site, or names ours: some phone in-app browsers do not
 * send the header that marks our own site, and they are readers.
 */
export function callingSite(h: HeaderReader, ownHost = ''): string {
  const from = h.get('origin') || h.get('referer') || '';
  if (!from || from === 'null') return '';
  let host: string;
  try {
    host = new URL(from).hostname;
  } catch {
    return '';
  }
  if (!host) return '';
  const site = publicSiteName(host.replace(/^\[|\]$/g, ''));
  if (site !== PRIVATE_SITE && ownHost && site === publicSiteName(ownHost)) return '';
  return site;
}

/** Crawlers and fetchers that name themselves inside a browser-style
 *  User-Agent ("Mozilla/5.0 (compatible; Googlebot/2.1; ...)"). */
const KNOWN_BOTS =
  /\b(googlebot|bingbot|duckduckbot|applebot|baiduspider|yandexbot|yisouspider|petalbot|ahrefsbot|semrushbot|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-user|anthropic-ai|perplexitybot|perplexity-user|bytespider|ccbot|amazonbot|meta-externalagent|facebookexternalhit|twitterbot|slackbot|discordbot|telegrambot|whatsapp|linkedinbot)\b/i;

/** The client family to record: a well-known crawler by its own name even
 *  when its User-Agent starts like a browser's, otherwise uaFamily. Only the
 *  record uses this. The speed limit keeps using uaFamily, so nothing about
 *  who is limited changes. */
export function recordedFamily(ua: string | null | undefined): string {
  const bot = ua ? KNOWN_BOTS.exec(ua)?.[1] : undefined;
  return bot ? bot.toLowerCase() : uaFamily(ua);
}

/** The owner of the caller's network as Cloudflare names it ("Hetzner Online
 *  GmbH", "Amazon.com"). It is a company, not an address. Kept for scripts
 *  and servers only: for a person's browser it would be their internet
 *  provider. Printable ASCII only, at most 60 characters; '' when unknown. */
export function networkOwner(cf: unknown): string {
  const org = (cf as { asOrganization?: unknown } | undefined)?.asOrganization;
  if (typeof org !== 'string') return '';
  return org
    .replace(/[^\x20-\x7e]/g, '')
    .trim()
    .slice(0, 60);
}

export function statusClass(status: number): string {
  return `${Math.floor(status / 100)}xx`;
}

/** The registered route pattern that handled the request, e.g.
 *  '/api/daf-view/:tractate/:page' — bounded cardinality, unlike the raw path. */
export function routeLabel(c: Context): string {
  try {
    const routes = matchedRoutes(c);
    for (let i = routes.length - 1; i >= 0; i--) {
      const p = routes[i]?.path;
      if (p && !p.endsWith('*')) return p;
    }
  } catch {
    /* no match result (e.g. synthetic request): fall through */
  }
  // No route matched. The first part of the path says which route the caller
  // was guessing at, and is kept only when it looks like a route name: anything
  // longer or stranger could be a caller's own words.
  const [, api, first] = c.req.path.split('/');
  return api === 'api' && first && ROUTE_NAME.test(first) ? `/api/${first}/*` : '/api/*';
}

/** What a route name or a tool name looks like. A sentence does not fit it. */
const ROUTE_NAME = /^[A-Za-z0-9_.-]{1,40}$/;

/** Stands in for a tool name that does not look like one. */
export const OTHER_TOOL = 'other';
/** Stands in for the error of a call whose tool name was not kept: the MCP
 *  library quotes the name it was given in that error. */
export const OTHER_TOOL_ERROR = 'no such tool (name not kept)';

/** A tool name as it may be stored and shown. The name comes from the caller
 *  before anything has checked it, so one that is not shaped like a name is
 *  replaced. Used when a row is written and again when it is read, because
 *  rows written before this rule are still there. */
export function shownToolName(name: string | undefined): string {
  return !name || ROUTE_NAME.test(name) ? (name ?? '') : OTHER_TOOL;
}

/** The error text that goes with a tool name: replaced when the name was. */
export function shownToolError(name: string | undefined, error: string | undefined): string {
  return shownToolName(name) === (name ?? '') ? (error ?? '') : error ? OTHER_TOOL_ERROR : '';
}

export interface HitRecord {
  surface: Surface;
  route: string;
  method: string;
  status: number;
  ms: number;
  ua: string;
  client: string;
  /** Declared in the X-App header; '' when the caller did not say. */
  app?: string;
  /** The other website a browser call came from; '' when none or not kept. */
  site?: string;
  /** The owner of the caller's network; '' when unknown or not kept. */
  network?: string;
  /** Requested language when carried in `?lang=` or `x-lang`; '' otherwise. */
  lang?: string;
}

export function hitDataPoint(r: HitRecord): AnalyticsEngineDataPoint {
  return {
    indexes: ['hit'],
    blobs: [
      'hit',
      r.surface,
      r.route,
      r.method,
      statusClass(r.status),
      r.ua,
      r.client,
      r.app ?? '',
      r.site ?? '',
      r.network ?? '',
      r.lang ?? '',
    ],
    doubles: [r.ms, 1],
  };
}

/** 'version-probe' is a client trying a newer MCP version than we speak. The 400
 *  is the answer it expects before it falls back to initialize, so it is not a failure. */
export type McpOutcome = 'ok' | 'error' | 'timeout' | 'http-error' | 'version-probe';

export function mcpOutcome(ev: Pick<McpEvent, 'timedOut' | 'error' | 'status'>): McpOutcome {
  if (ev.timedOut) return 'timeout';
  if (ev.status === 400 && ev.error?.startsWith('Bad Request: Unsupported protocol version')) {
    return 'version-probe';
  }
  if (ev.status >= 400) return 'http-error';
  if (ev.error) return 'error';
  return 'ok';
}

/** How many routes one run's stored list names. The rest are added together
 *  under OTHER_ROUTE, so the totals still match. */
export const MCP_ROUTES_KEPT = 12;
/** Stored for a run that asked the API for nothing. An empty value means the
 *  run is from before runs were recorded. */
export const NO_CALLS = '-';

/** A run's calls as one stored text: `route~requests~failed`, joined by `|`. */
export function packMcpCalls(calls: McpCall[]): string {
  if (!calls.length) return NO_CALLS;
  const sorted = calls.map((c) => ({ ...c })).sort((a, b) => b.requests - a.requests);
  const kept = sorted.slice(0, MCP_ROUTES_KEPT);
  const rest = sorted.slice(MCP_ROUTES_KEPT);
  if (rest.length) {
    const other = kept.find((c) => c.route === OTHER_ROUTE) ?? {
      route: OTHER_ROUTE,
      requests: 0,
      failed: 0,
    };
    if (!kept.includes(other)) kept.push(other);
    for (const c of rest) {
      other.requests += c.requests;
      other.failed += c.failed;
    }
  }
  return kept.map((c) => `${c.route}~${c.requests}~${c.failed}`).join('|');
}

/** Reads a stored list back. `null` means the run was not recorded. */
export function unpackMcpCalls(packed: string): McpCall[] | null {
  if (!packed) return null;
  if (packed === NO_CALLS) return [];
  const calls: McpCall[] = [];
  for (const part of packed.split('|')) {
    const [route, requests, failed] = part.split('~');
    const n = Number(requests);
    if (!route || !Number.isFinite(n) || n <= 0) continue;
    calls.push({ route, requests: n, failed: Math.max(0, Number(failed) || 0) });
  }
  return calls;
}

export function mcpDataPoint(ev: McpEvent, ua: string, client: string): AnalyticsEngineDataPoint {
  const calls = ev.calls;
  return {
    indexes: ['mcp'],
    blobs: [
      'mcp',
      ev.method,
      shownToolName(ev.tool),
      mcpOutcome(ev),
      statusClass(ev.status),
      ua,
      client,
      shownToolError(ev.tool, ev.error).slice(0, 120),
      calls ? packMcpCalls(calls) : '',
    ],
    doubles: [
      ev.ms,
      1,
      ev.status,
      calls?.reduce((sum, c) => sum + c.requests, 0) ?? 0,
      calls?.reduce((sum, c) => sum + c.failed, 0) ?? 0,
    ],
  };
}

/**
 * Hono middleware for `/api/*`: after the handler runs, write one `hit` row.
 * Telemetry never affects the response (errors are swallowed) and is a no-op
 * when the worker has no dataset binding (local dev, the generator script).
 */
export function surfaceMiddleware<B extends object>(
  getSink: (env: B) => SurfaceSink | undefined,
): MiddlewareHandler<{ Bindings: B }> {
  return async (c, next) => {
    const t0 = Date.now();
    await next();
    const sink = getSink(c.env);
    if (!sink) return;
    try {
      const h = c.req.raw.headers;
      const ua = h.get('user-agent');
      const surface = classifySurface(h);
      // Where a call came from is kept for direct API calls only, and never
      // for a reader. A browser is a person: it records the other website it
      // was on and nothing about its network. A script or server records the
      // owner of its network. Our own site and the MCP bridge record neither.
      const outside = surface === 'api';
      const browser = uaFamily(ua) === 'browser';
      const ownHost = new URL(c.req.url).hostname;
      const queryLang = c.req.query('lang');
      const headerLang = h.get('x-lang');
      const lang = isContentLang(queryLang)
        ? queryLang
        : isContentLang(headerLang)
          ? headerLang
          : '';
      sink.writeDataPoint(
        hitDataPoint({
          surface,
          route: routeLabel(c),
          method: c.req.method,
          status: c.res.status,
          ms: Date.now() - t0,
          ua: recordedFamily(ua),
          client: await clientHash(h.get('cf-connecting-ip'), ua),
          app: declaredApp(h),
          site: outside && browser ? callingSite(h, ownHost) : '',
          network: outside && !browser ? networkOwner((c.req.raw as { cf?: unknown }).cf) : '',
          lang,
        }),
      );
    } catch {
      /* never let telemetry break a response */
    }
  };
}

/** Write one `mcp` row for an MCP HTTP request (wire to `serveCodeModeMcp`'s
 *  onEvent, inside waitUntil). */
export async function recordMcpEvent(
  sink: SurfaceSink | undefined,
  req: Request,
  ev: McpEvent,
): Promise<void> {
  if (!sink) return;
  try {
    const ua = req.headers.get('user-agent');
    sink.writeDataPoint(
      mcpDataPoint(
        ev,
        recordedFamily(ua),
        await clientHash(req.headers.get('cf-connecting-ip'), ua),
      ),
    );
  } catch {
    /* swallow */
  }
}
