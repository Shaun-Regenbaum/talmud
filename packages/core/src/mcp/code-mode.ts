/**
 * Code-mode MCP server, shared by the talmud and tanach workers.
 *
 * Instead of exposing N endpoints as N MCP tools, each app exposes Cloudflare's
 * "code mode" surface — two tools, `search` and `execute`:
 *   - `search`  lets the model query the app's OpenAPI spec to discover routes.
 *   - `execute` runs model-written TypeScript in an isolated Worker (spun up via
 *               the app's `worker_loaders` binding) that can call those routes
 *               and chain/poll in one round trip, returning only the result.
 *
 * The sandbox has no env/secrets and no outbound network: its only way out is
 * the host-side `request` bridge (`apiRequestBridge`), which re-enters the
 * app's own Hono router in-process for `/api/*` paths. Auth headers never
 * enter the sandbox.
 *
 * Everything runtime-heavy (`@cloudflare/codemode` imports `cloudflare:workers`,
 * which only resolves inside workerd) is imported LAZILY inside
 * `serveCodeModeMcp`, so this module is safe to import from code that node
 * unit tests load.
 */

import type { RequestOptions } from '@cloudflare/codemode/mcp';
import type { Context, Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';

export type { RequestOptions };

/**
 * Wall-clock budget for one `execute` (or `search`) call. The codemode default
 * is 30 s, which is shorter than a single cold enrichment (talmud p95 ~2 min),
 * so a model polling one piece hit "Execution timed out" instead of an answer.
 * 90 s lets one cold piece finish; a whole cold daf (~8 min) is deliberately
 * NOT covered — each app's spec tells the model to return early and be honest.
 */
export const DEFAULT_EXECUTE_TIMEOUT_MS = 90_000;

/** Header the bridge stamps on every proxied API call, so the app can tell an
 *  MCP-originated request from the browser or a direct API client. */
export const VIA_HEADER = 'x-corpus-via';
export const VIA_MCP = 'mcp';

/** One MCP HTTP request, for the app's observability hook. */
export interface McpEvent {
  /** JSON-RPC method ('initialize', 'tools/list', 'tools/call', 'notifications/…')
   *  or 'unknown' when the body was not a JSON-RPC message (e.g. a GET stream). */
  method: string;
  /** For tools/call: the tool name ('search' | 'execute'). */
  tool?: string;
  /** For tools/call: how long the sandbox ran the code. Otherwise: the whole
   *  HTTP request. */
  ms: number;
  /** HTTP status of the response. */
  status: number;
  /** The tool ran code and it failed (sandbox error, thrown error, or timeout). */
  error?: string;
  timedOut: boolean;
  /** For an `execute` call: the API routes its code asked for. Absent when the
   *  app keeps no call log. */
  calls?: McpCall[];
}

/** One API route a run of model-written code asked for, and how often. */
export interface McpCall {
  /** The route as the spec names it, with `:name` for each variable part, or
   *  `OTHER_ROUTE`. Never the address that was asked for. */
  route: string;
  requests: number;
  /** Requests that got an error status (400 and up), or no answer at all. A
   *  request still running when the run ended counts as neither. */
  failed: number;
}

/** Stands in for any path the spec does not list, so no asked-for address is kept. */
export const OTHER_ROUTE = 'other';

export interface McpCallLog {
  /** A request has been sent. Returns what to call with its status when it ends. */
  start(path: string): (status: number) => void;
  /** Busiest route first. */
  calls(): McpCall[];
}

function escapeForRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const routeMatchers = new WeakMap<object, { route: string; test: RegExp; vars: number }[]>();

/** The spec's name for a path (`/api/daf/Berakhot/2a` -> `/api/daf/:tractate/:page`).
 *  A path the spec does not list becomes OTHER_ROUTE. */
export function specRoute(spec: Record<string, unknown>, path: string): string {
  let matchers = routeMatchers.get(spec);
  if (!matchers) {
    const paths = spec.paths && typeof spec.paths === 'object' ? Object.keys(spec.paths) : [];
    matchers = paths
      .map((template) => {
        const fixed = template.split(/\{[^}]+\}/).map(escapeForRegExp);
        return {
          route: template.replace(/\{([^}]+)\}/g, ':$1'),
          test: new RegExp(`^${fixed.join('[^/]+')}/?$`),
          vars: fixed.length - 1,
        };
      })
      // A fixed path wins over one with a variable in the same place.
      .sort((a, b) => a.vars - b.vars);
    routeMatchers.set(spec, matchers);
  }
  return matchers.find((m) => m.test.test(path))?.route ?? OTHER_ROUTE;
}

/** Counts what one MCP request's code asks the API for. Make one per request and
 *  give it to both `apiRequestBridge` and `serveCodeModeMcp`. */
export function mcpCallLog(spec: Record<string, unknown>): McpCallLog {
  const byRoute = new Map<string, McpCall>();
  return {
    start(path) {
      const route = specRoute(spec, path);
      let call = byRoute.get(route);
      if (!call) {
        call = { route, requests: 0, failed: 0 };
        byRoute.set(route, call);
      }
      call.requests++;
      const counted = call;
      let ended = false;
      return (status) => {
        if (ended) return;
        ended = true;
        if (status === 0 || status >= 400) counted.failed++;
      };
    },
    calls: () =>
      [...byRoute.values()]
        .map((call) => ({ ...call }))
        .sort((a, b) => b.requests - a.requests || a.route.localeCompare(b.route)),
  };
}

export interface CodeModeMcpOptions {
  /** wrangler `worker_loaders` binding — the sandbox runtime. */
  loader: WorkerLoader;
  /** The curated OpenAPI 3.1 document the `search` tool queries. */
  spec: Record<string, unknown>;
  /** MCP server name (e.g. 'talmud', 'tanach'). */
  name: string;
  version?: string;
  /** Host-side bridge the sandbox calls; see `apiRequestBridge`. */
  request: (options: RequestOptions) => Promise<unknown>;
  timeoutMs?: number;
  /** Fired once per MCP HTTP request, after the response is built. */
  onEvent?: (ev: McpEvent) => void;
  /** The log this request's bridge writes to. An `execute` event then says
   *  which routes its code asked for. */
  calls?: McpCallLog;
}

interface JsonRpcPeek {
  method: string;
  tool?: string;
  /** The request carries more than one message. Only the first is described
   *  here, and they all share one call log. */
  batch?: boolean;
}

/** Read the JSON-RPC envelope without consuming the body: Hono caches
 *  `c.req.json()`, so the transport's own read gets the same parsed value. */
async function peekJsonRpc(c: Context): Promise<JsonRpcPeek> {
  if (c.req.method !== 'POST') return { method: c.req.method === 'GET' ? 'stream' : 'unknown' };
  try {
    const body = (await c.req.json()) as unknown;
    const msg = Array.isArray(body) ? body[0] : body;
    if (
      msg &&
      typeof msg === 'object' &&
      typeof (msg as { method?: unknown }).method === 'string'
    ) {
      const m = msg as { method: string; params?: { name?: unknown } };
      const tool = typeof m.params?.name === 'string' ? m.params.name : undefined;
      return {
        method: m.method,
        ...(tool ? { tool } : {}),
        ...(Array.isArray(body) && body.length > 1 ? { batch: true } : {}),
      };
    }
  } catch {
    /* not JSON: fall through */
  }
  return { method: 'unknown' };
}

/** Handle one Streamable-HTTP MCP request. Stateless: a fresh server per call. */
export async function serveCodeModeMcp(c: Context, opts: CodeModeMcpOptions): Promise<Response> {
  const t0 = Date.now();
  const peek = await peekJsonRpc(c);
  const [{ StreamableHTTPTransport }, { DynamicWorkerExecutor }, { openApiMcpServer }] =
    await Promise.all([
      import('@hono/mcp'),
      import('@cloudflare/codemode'),
      import('@cloudflare/codemode/mcp'),
    ]);
  const inner = new DynamicWorkerExecutor({
    loader: opts.loader,
    timeout: opts.timeoutMs ?? DEFAULT_EXECUTE_TIMEOUT_MS,
  });
  let reported = false;
  const fire = (rest: Omit<McpEvent, 'method' | 'tool'>) => {
    if (reported) return;
    reported = true;
    try {
      opts.onEvent?.({
        method: peek.method,
        ...(peek.tool ? { tool: peek.tool } : {}),
        ...rest,
        // Only `execute` can reach the API. `search` reads the route list.
        // Several messages in one request share the log, so nobody can say
        // which of them asked for what: that request is left unrecorded.
        ...(opts.calls && peek.method === 'tools/call' && peek.tool === 'execute' && !peek.batch
          ? { calls: opts.calls.calls() }
          : {}),
      });
    } catch {
      // Recording a request must never change its response.
    }
  };
  // A tools/call is reported from HERE, around the sandbox run: the transport
  // streams the HTTP response before the tool executes (the JSON-RPC result is
  // written into the SSE stream later), so the request-level timing below would
  // see a few ms and never a sandbox failure. This is where "Execution timed
  // out" and thrown errors are visible; the MCP response is still HTTP 200.
  const executor: typeof inner = Object.assign(Object.create(inner), {
    execute: async (...args: Parameters<typeof inner.execute>) => {
      const t = Date.now();
      let r: Awaited<ReturnType<typeof inner.execute>>;
      try {
        r = await inner.execute(...args);
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        fire({ ms: Date.now() - t, status: 200, error, timedOut: /timed out/i.test(error) });
        throw err;
      }
      fire({
        ms: Date.now() - t,
        status: 200,
        ...(r.error ? { error: r.error } : {}),
        timedOut: /timed out/i.test(r.error ?? ''),
      });
      return r;
    },
  });
  const server = openApiMcpServer({
    spec: opts.spec,
    executor,
    request: opts.request,
    name: opts.name,
    version: opts.version ?? '1.0.0',
  });
  const transport = new StreamableHTTPTransport();
  await server.connect(transport);
  // Validation can reject a tool call before the executor runs. Observe those
  // JSON-RPC replies too; the executor already reported calls that reached it.
  const send = transport.send.bind(transport);
  transport.send = async (message, options) => {
    if (peek.method === 'tools/call' && 'id' in message) {
      let error = 'error' in message ? message.error.message : undefined;
      if ('result' in message && message.result.isError === true) {
        const content = message.result.content;
        error = Array.isArray(content)
          ? content
              .filter((item) => item?.type === 'text' && typeof item.text === 'string')
              .map((item) => item.text)
              .join(' ')
              .slice(0, 500)
          : 'Tool request failed';
        error ||= 'Tool request failed';
      }
      fire({ ms: Date.now() - t0, status: 200, error, timedOut: false });
    }
    return send(message, options);
  };
  return handleMcpRequest(
    c,
    () => transport.handleRequest(c),
    (status, error) => {
      if (peek.method !== 'tools/call' || status >= 400) {
        fire({ ms: Date.now() - t0, status, error, timedOut: false });
      }
    },
  );
}

/** Preserve transport rejections instead of recording every thrown 4xx as 500. */
export async function handleMcpRequest(
  c: Context,
  handle: () => Promise<Response | undefined>,
  record: (status: number, error?: string) => void,
): Promise<Response> {
  let response: Response;
  try {
    response = (await handle()) ?? c.body(null, 204);
  } catch (err) {
    if (!(err instanceof HTTPException)) {
      record(500, err instanceof Error ? err.message : String(err));
      throw err;
    }
    response = err.getResponse();
  }
  let error: string | undefined;
  if (response.status >= 400) {
    try {
      const body = (await response.clone().json()) as { error?: { message?: string } };
      error = typeof body.error?.message === 'string' ? body.error.message : undefined;
    } catch {
      // Non-JSON transport errors still retain their HTTP status.
    }
    // The transport returns 404 for an unsupported protocol. Version rejection
    // is a bad request, not a missing endpoint; clients use 400 to fall back to
    // the initialize handshake. Keep the legacy error body and supported list.
    if (response.status === 404 && error?.startsWith('Bad Request: Unsupported protocol version')) {
      response = new Response(response.body, { status: 400, headers: response.headers });
      // The full message is cut off at 120 characters in the stored row, before
      // the part that matters. Record a short one that names the version sent.
      error = `Bad Request: Unsupported protocol version (client sent ${c.req.header('mcp-protocol-version') ?? 'none'})`;
    }
  }
  record(response.status, error);
  return response;
}

export interface ApiBridgeOptions<E extends object> {
  /** The app's own Hono router (re-entered in-process; no network hop). */
  app: Hono<{ Bindings: E }>;
  env: E;
  /** Keeps the underlying API call running after the sandbox gives up on it
   *  (e.g. a tanach route that generates inline and outlives the 90 s budget),
   *  so the work still lands in cache and the model's retry is instant. */
  waitUntil?: (p: Promise<unknown>) => void;
  /** Extra headers forwarded to every proxied call (e.g. a trusted operator's
   *  studio secret). Never visible inside the sandbox. */
  headers?: Record<string, string>;
  /** Fired per proxied call. */
  onRequest?: (ev: { method: string; path: string; ms: number; status: number }) => void;
  /** Counts each proxied call by route, for the MCP request it belongs to. */
  calls?: McpCallLog;
}

/** The host-side `request` bridge: proxies `/api/*` (only) back into the app. */
export function apiRequestBridge<E extends object>(
  o: ApiBridgeOptions<E>,
): (options: RequestOptions) => Promise<unknown> {
  return async ({ method, path, query, body }) => {
    if (typeof path !== 'string' || !path.startsWith('/api/')) {
      return { error: 'request bridge only proxies /api/* paths' };
    }
    const u = new URL(path, 'http://internal');
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined) u.searchParams.set(k, String(v));
      }
    }
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      [VIA_HEADER]: VIA_MCP,
      ...(o.headers ?? {}),
    };
    const t0 = Date.now();
    const ended = o.calls?.start(u.pathname);
    try {
      const pending: Promise<Response> = Promise.resolve(
        o.app.request(
          u.pathname + u.search,
          {
            method,
            headers,
            body: body == null || method === 'GET' ? undefined : JSON.stringify(body),
          },
          o.env,
        ),
      );
      o.waitUntil?.(
        pending.then(
          () => undefined,
          () => undefined,
        ),
      );
      const res = await pending;
      o.onRequest?.({ method, path: u.pathname, ms: Date.now() - t0, status: res.status });
      const text = await res.text();
      // Counted once the answer has been read in full: one that breaks off
      // part-way is a failure, and lands in the catch below.
      ended?.(res.status);
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    } catch (err) {
      ended?.(0);
      o.onRequest?.({ method, path: u.pathname, ms: Date.now() - t0, status: 0 });
      return { error: err instanceof Error ? err.message : String(err) };
    }
  };
}
