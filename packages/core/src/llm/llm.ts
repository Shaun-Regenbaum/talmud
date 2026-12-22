import type { ContentLang } from '../cache/lang.ts';
/**
 * Unified LLM transport. One entry point, two transports:
 *
 *   - `@cf/*`         → env.AI.run(...)         (Workers AI binding;
 *                                                wrapEnv() Proxy injects the
 *                                                AI Gateway hint and retries)
 *   - `openrouter/*`  → fetch via Cloudflare    (AI Gateway "Universal
 *                       AI Gateway Universal     Endpoint" so prompt cache,
 *                       Endpoint                 observability, and rate-limit
 *                                                telemetry stay unified with
 *                                                the Workers-AI traffic)
 *
 * Both transports return OpenAI-compatible shapes; one shared SSE parser
 * handles streaming for either.
 *
 * Fallback chain: on retryable failures (1031 / 3046 / 5xx / 429 / network),
 * runLLM walks `opts.fallback` in order. The returned `model` field reports
 * which model actually produced the result, so callers see what fallback (if
 * any) kicked in.
 *
 * Settings (Phase 1) layer over this: defaultModel + fallbackChain are
 * resolved from KV before runLLM is called; runLLM itself only reads opts.
 */

import { type BillingAttempt, type BillingEnv, beginBillingAttempt } from '../telemetry/billing';
import { gatewayActive, rawAiBinding, runWithRetry } from './ai-gateway';
import { BudgetPausedError, checkBudget, type EmailBinding, recordSpend } from './budget';
import {
  LLMError,
  NEITHER,
  nextFallbackIndex,
  openRouterFailureClass,
  refusingHost,
  TIMEOUT,
  TRANSIENT,
} from './llm-error';
import { costSplitUsd, normalizeUsage } from './pricing';
import { readProviderJson } from './provider-json';
import { DEFAULT_FALLBACK_CHAIN, DEFAULT_MODEL } from './settings';
import { reservationPrices } from './spend-reservations';

export type LLMModelId = `@cf/${string}` | `openrouter/${string}`;

export interface LLMEnv extends BillingEnv {
  GENERATION_DISABLED?: string;
  CACHE?: KVNamespace;
  AI?: Ai;
  AI_GATEWAY_ID?: string;
  AI_GATEWAY_DISABLE?: string;
  OPENROUTER_API_KEY?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  OPENROUTER_GATEWAY_PROVIDER?: string;
  DEFAULT_LLM_MODEL?: string;
  // TypeSafe (Jev) typed-judgment transport — see ./jev.ts. Optional: callers
  // fall back to their runLLM path when it is unset.
  TYPESAFE_API_KEY?: string;
  // Spend-budget overrides read by ./budget (checkBudget / recordSpend).
  DAILY_BUDGET_USD?: string;
  HOURLY_CUSTOM_BUDGET_USD?: string;
  // send_email binding — recordSpend uses it to email a spend alert on cap trips.
  EMAIL?: EmailBinding;
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LLMUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  /** Billed cost in USD, returned by OpenRouter when the request sets
   *  `usage: { include: true }`. Accounts for prompt-cache discounts. Absent
   *  on Workers AI (`@cf/*`) calls, which aren't billed per-token here. */
  cost?: number;
  /** Prompt-cache accounting, passed through by OpenRouter and OpenAI-compat
   *  providers. `cached_tokens` is the portion of `prompt_tokens` (a subset,
   *  not additional tokens) billed at the provider's cache-read rate instead
   *  of the full input price. Absent when the routed endpoint doesn't support
   *  prompt caching. */
  prompt_tokens_details?: { cached_tokens?: number } | null;
}

export interface LLMCallOptions {
  model?: LLMModelId;
  fallback?: LLMModelId[];
  messages: LLMMessage[];
  max_tokens: number;
  temperature?: number;
  response_format?: { type: 'json_object' } | { type: 'json_schema'; json_schema: unknown };
  reasoning_effort?: 'low' | 'medium' | 'high';
  /**
   * Maps to chat_template_kwargs.enable_thinking on Workers AI Kimi-style
   * models. Ignored on OpenRouter (use reasoning_effort there).
   */
  thinking?: boolean;
  stream?: boolean;
  /**
   * OpenRouter provider routing. When unset, `openrouter/deepseek/*` models
   * default to defaultDeepseekProviderPrefs (first-party-preferred for
   * every DeepSeek slug). Pass an explicit object to
   * override, or `null` to opt out and take OpenRouter's default
   * load-balancer. Ignored for `@cf/*`.
   */
  provider?: {
    order?: string[];
    allow_fallbacks?: boolean;
    sort?: 'price' | 'throughput' | 'latency';
    require_parameters?: boolean;
    data_collection?: 'deny' | 'allow';
    /** Only hosts that run the model at these precisions (for example 'fp8'). */
    quantizations?: Array<'int4' | 'int8' | 'fp4' | 'fp6' | 'fp8' | 'fp16' | 'bf16' | 'fp32'>;
  } | null;
  /**
   * Per-request data-policy restriction, merged into the provider routing
   * block (explicit or default). 'deny' keeps the request off providers that
   * may retain or train on inputs — REQUIRED on any call whose prompt carries
   * user-typed content (custom Q&A), since the account-level OpenRouter
   * privacy setting allows training providers for the public-domain
   * enrichment traffic. Ignored for `@cf/*`.
   */
  data_collection?: 'deny' | 'allow';
  /**
   * Skip the Cloudflare AI Gateway's prompt cache for this request. Sends
   * `cf-aig-skip-cache: true` on the OpenRouter Universal Endpoint call. Use
   * for "re-run with current prompt" affordances; never set for warming
   * crons where cache hits are desirable.
   */
  bypass_cache?: boolean;
  /** Optional attribution label written to the cost ledger (e.g.
   *  'mark:rabbi', 'enrich:rabbi.synthesis'). Lets /api/admin/llm-cost break
   *  spend down by mark/enrichment. Untagged calls still count toward totals. */
  tag?: string;
  /** Structured cost-ledger provenance: which daf / language / producer / kind
   *  of paid work this call was. Lets spend be traced to a daf and a producer,
   *  not just a free-text tag. See CostAttribution. */
  attribution?: CostAttribution;
  /** Spend classification for the budget guard (./budget). 'custom-question'
   *  counts against the hourly custom-Q&A cap AND the daily total; everything
   *  else counts only against the daily total. */
  cost_class?: 'custom-question';
}

/** Coarse category of paid work, so spend can be grouped by what it was for
 *  even when there's no producer id (translate, hebraize, diagnostics, …). */
export type CostKind =
  | 'mark'
  | 'enrichment'
  | 'translate'
  | 'hebraize'
  | 'match'
  | 'bridge'
  | 'cross-flow'
  | 'analyze'
  | 'rabbi'
  | 'adhoc'
  | 'qa'
  | 'other';

/** Structured provenance attached to a paid LLM call. Every field is optional —
 *  daf-bound work fills tractate/page/lang/cache_version; global work (rabbi
 *  enrichment, diagnostics) just sets `kind`. Written verbatim into the cost
 *  ledger so a dollar can be traced to a daf, a language, a producer version. */
export interface CostAttribution {
  tractate?: string;
  page?: string;
  lang?: ContentLang;
  /** The producer's cache_version at generation time — lets spend on a
   *  superseded version be told apart from spend on the current one. */
  cache_version?: string;
  kind?: CostKind;
  /** Mark or enrichment id (e.g. 'rabbi', 'argument.synthesis'). */
  producerId?: string;
}

export type LLMTransport = 'workers-ai' | 'openrouter-gateway';

export interface LLMResult {
  content: string;
  reasoning_content: string;
  finish_reason: string | null;
  usage: LLMUsage | null;
  prompt_chars: number;
  elapsed_ms: number;
  model: LLMModelId;
  transport: LLMTransport;
  /**
   * Number of attempts including the final successful one. >1 means a
   * fallback was used; the `model` field reports which one succeeded.
   */
  attempts: number;
  provider_id?: string;
  gateway_hit?: boolean;
}

// LLMError moved to ./llm-error (where it carries typed retryable /
// fallbackWorthy classification). Re-exported so existing
// `import { LLMError } from './llm'` call sites keep working.
export { LLMError };

const DEFAULT_TEMPERATURE = 0.2;

// Hard cap on a single OpenRouter call (fetch + stream drain combined). Without
// this, a stalled connection or a streaming response that goes quiet
// mid-message wedges the consumer until Cloudflare kills the invocation, the
// job retries once, then drops. Symptom in the wild was a queue backlog that
// drained at ~0.6/s instead of the configured ~10/s.
//
// 240s ceiling. The heaviest mark (argument-move on a long daf) emits a large
// structured JSON and legitimately runs 90-180s on DeepSeek V4 Pro, so 90s was
// cutting off correct-but-slow work. Queue consumers get a 15-min wall budget,
// so even three chained models at 240s each (12 min) fits.
//
// NOTE: AbortController.signal is wired to fetch as best-effort cancellation,
// but it is NOT the primary timeout mechanism — workerd's fetch does not
// reliably interrupt an in-flight *streaming* response when the signal aborts
// mid-stream, so the abort frequently never propagated. The authoritative
// timeout is withHardTimeout() in runLLM (a Promise.race), which fires
// regardless of transport behavior. This AbortController just tries to free
// the underlying connection when we give up.
const OPENROUTER_CALL_TIMEOUT_MS = 240_000;

// Hard ceiling per model attempt, enforced by Promise.race in runLLM so it
// fires no matter what the transport does (see note above). On expiry it
// rejects with a fallback-worthy (TIMEOUT) error so runLLM walks to the next model in the
// fallback chain. The abandoned call keeps running in the background until the
// isolate ends; that's acceptable — correctness over a leaked socket.
const MODEL_CALL_HARD_TIMEOUT_MS = 240_000;

function withHardTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new LLMError(408, `${label} hard-timed-out after ${ms}ms`, { cls: TIMEOUT })),
      ms,
    );
  });
  return Promise.race([p, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Resolve the model + fallback chain to call. Code-driven (no KV layer):
 *   1. explicit opts.model wins (per-call override — this is what marks /
 *      enrichments use; they pin DeepSeek Flash/Pro per task). No default
 *      fallback is appended to a pinned model unless the caller passes one.
 *   2. else env.DEFAULT_LLM_MODEL (wrangler.toml [vars]) if set + valid
 *   3. else DEFAULT_MODEL (settings.ts) — the explicit code floor.
 * The default fallback chain (DEFAULT_FALLBACK_CHAIN) is appended in cases 2/3
 * unless the caller overrides it. NOT Kimi anywhere — it was dropped over
 * Workers AI concurrency limits.
 */
export function resolveChain(env: LLMEnv, opts: LLMCallOptions): LLMModelId[] {
  if (opts.model) return [opts.model, ...(opts.fallback ?? [])];
  const fromEnv = env.DEFAULT_LLM_MODEL;
  const base: LLMModelId =
    typeof fromEnv === 'string' && (fromEnv.startsWith('@cf/') || fromEnv.startsWith('openrouter/'))
      ? (fromEnv as LLMModelId)
      : DEFAULT_MODEL;
  return [base, ...(opts.fallback ?? DEFAULT_FALLBACK_CHAIN)];
}

/**
 * runLLM: try the resolved primary model first, then walk the fallback chain.
 * The first model that doesn't throw a fallback-worthy error wins. Errors that
 * are neither retryable nor fallback-worthy (a 4xx that isn't a quota refusal,
 * schema validation, our own budget pause) bubble up immediately.
 *
 * A shared-credential refusal — the OpenRouter key's spend cap, or an empty
 * prepaid balance — does not walk the rest of that key. Later models on a
 * different provider (Workers AI) are still tried. See nextFallbackIndex.
 */
export async function runLLM(env: LLMEnv, opts: LLMCallOptions): Promise<LLMResult> {
  // Budget gate (./budget): refuse before spending when a pause is latched. The
  // thrown BudgetPausedError is classified NEITHER, so runLLM does NOT walk the
  // fallback chain on it — it surfaces immediately to the caller. This is the
  // single authoritative chokepoint: every paid path (marks, enrichments, QA,
  // warm/yomi crons) funnels through here.
  const custom = opts.cost_class === 'custom-question';
  const gate = await checkBudget(env, { custom });
  if (!gate.ok) throw new BudgetPausedError(gate.scope ?? 'all', gate.until, gate.reason);

  const chain = resolveChain(env, opts);

  let lastErr: unknown = null;
  let tried = 0;
  let i = 0;
  while (i < chain.length) {
    const model = chain[i];
    try {
      tried++;
      const result = await withHardTimeout(
        callOnce(env, model, opts),
        MODEL_CALL_HARD_TIMEOUT_MS,
        model,
      );
      await recordLLMCost(env, model, tried, result, opts);
      // Feed the spend budget (./budget) so the next checkBudget sees this call.
      await recordSpend(env, { model: result.model, usage: result.usage, custom });
      return { ...result, attempts: tried };
    } catch (err) {
      lastErr = err;
      const detail = String((err as Error)?.message ?? err);
      // Surface every failed attempt so the inspect drawer / Workers
      // observability can see the cascade. Without this, a successful
      // fallback hides upstream errors and a final fallback failure
      // reports only the LAST model's error, not what actually started
      // the cascade. The raw provider body stays in this log; callers must
      // not copy it into a client response.
      console.warn(
        `[runLLM] ${model} attempt ${i + 1}/${chain.length} failed: ${detail.slice(0, 300)}`,
      );
      const next = nextFallbackIndex(chain, i, err);
      if (next === -1) throw err;
      if (next > i + 1) {
        console.warn(
          `[runLLM] skipping ${chain.slice(i + 1, next).join(', ')} after a shared-credential failure on ${model}`,
        );
      }
      i = next;
    }
  }
  throw lastErr ?? new LLMError(500, 'runLLM: no models in chain', { cls: NEITHER });
}

// Per-call cost ledger. One unique KV key per billable LLM call so 50-way
// concurrent queue workers never clobber each other (a single ring buffer's
// read-modify-write would lose entries and undercount). /api/admin/llm-cost
// sums the prefix. Best-effort + short TTL; failures never block the call.
// Schema is additive over the original (model/tag/cost/tokens stay put), so the
// 7-day window of pre-attribution entries still aggregates — new fields just
// read as null on them.
const LLM_COST_PREFIX = 'llmcost:v1:';
const LLM_COST_TTL_S = 7 * 24 * 3600;
/** Per-daf copy of each call's cost, keyed by tractate, page and language so one
 *  prefix listing answers "what did this daf cost, per language". The cost sits in
 *  the key's metadata, so a report reads the listing alone, not one KV get per
 *  call. Kept far longer than the 7-day ledger. */
export const DAF_COST_PREFIX = 'llmcost-daf:v1:';
const DAF_COST_TTL_S = 180 * 24 * 3600;

/** Metadata stored on each per-daf cost key. Short names: KV metadata is capped
 *  at 1 KB. c = billed-or-estimated USD, p = producer id, k = kind, m = model,
 *  t = timestamp (ms), pt/ct = prompt/completion tokens. */
export interface DafCostMeta {
  c: number;
  p: string | null;
  k: string | null;
  m: string;
  t: number;
  pt: number | null;
  ct: number | null;
}

/** Billed cost when known, else the list-price estimate, else 0. */
export function ledgerUsd(
  e: Pick<CostLedgerEntry, 'cost' | 'cost_in_est' | 'cost_out_est'>,
): number {
  if (typeof e.cost === 'number') return e.cost;
  return (e.cost_in_est ?? 0) + (e.cost_out_est ?? 0);
}

/** One ledger row, transport-neutral. runLLM fills it from an OpenAI-shaped
 *  result; the Jev transport (./jev.ts) fills it from its own usage shape. */
export interface CostLedgerEntry {
  model: string;
  transport: string;
  tag: string;
  attempts: number;
  ms: number;
  /** Provider-billed USD when known (OpenRouter), else null. */
  cost: number | null;
  cost_in_est: number | null;
  cost_out_est: number | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  total_tokens: number | null;
  cached_tokens: number | null;
  attribution?: CostAttribution;
  cost_class: 'custom-question' | null;
}

/** Write one row to the per-call cost ledger. Best-effort: never throws. */
export async function recordCostLedgerEntry(env: LLMEnv, e: CostLedgerEntry): Promise<void> {
  const cache = env.CACHE;
  if (!cache) return;
  try {
    const a = e.attribution;
    const now = Date.now();
    const key = `${LLM_COST_PREFIX}${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const rec = {
      ts: now,
      model: e.model,
      transport: e.transport,
      tag: e.tag,
      attempts: e.attempts,
      ms: e.ms,
      cost: e.cost,
      cost_in_est: e.cost_in_est,
      cost_out_est: e.cost_out_est,
      prompt_tokens: e.prompt_tokens,
      completion_tokens: e.completion_tokens,
      total_tokens: e.total_tokens,
      // Prompt-cache hits (subset of prompt_tokens billed at the cache-read
      // rate). Null on endpoints without caching — distinguishes "no caching
      // available" from a genuine zero-hit call.
      cached_tokens: e.cached_tokens,
      // Structured attribution — null when the caller didn't supply it.
      kind: a?.kind ?? null,
      producer_id: a?.producerId ?? null,
      tractate: a?.tractate ?? null,
      page: a?.page ?? null,
      lang: a?.lang ?? null,
      cache_version: a?.cache_version ?? null,
      cost_class: e.cost_class,
    };
    await cache.put(key, JSON.stringify(rec), { expirationTtl: LLM_COST_TTL_S });
    if (a?.tractate && a?.page) {
      const meta: DafCostMeta = {
        c: ledgerUsd(e),
        p: a.producerId ?? null,
        k: a.kind ?? null,
        m: e.model,
        t: now,
        pt: e.prompt_tokens,
        ct: e.completion_tokens,
      };
      const dafKey = `${DAF_COST_PREFIX}${a.tractate}:${a.page}:${a.lang ?? 'en'}:${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      await cache.put(dafKey, '1', { expirationTtl: DAF_COST_TTL_S, metadata: meta });
    }
  } catch {
    // best-effort telemetry; never fail the LLM call over a ledger write
  }
}

async function recordLLMCost(
  env: LLMEnv,
  model: LLMModelId,
  attempts: number,
  result: Omit<LLMResult, 'attempts'>,
  opts: LLMCallOptions,
): Promise<void> {
  const u = result.usage;
  const { input, output } = normalizeUsage(u);
  // OpenRouter returns one billed `cost`; the in/out split is a list-price
  // estimate so the dashboard can show where tokens (and dollars) went.
  const { costInUsd, costOutUsd } = costSplitUsd(model, u);
  await recordCostLedgerEntry(env, {
    model,
    transport: result.transport,
    tag: opts.tag ?? 'untagged',
    attempts,
    ms: result.elapsed_ms,
    cost: typeof u?.cost === 'number' ? u.cost : null,
    cost_in_est: costInUsd,
    cost_out_est: costOutUsd,
    prompt_tokens: u?.prompt_tokens ?? input ?? null,
    completion_tokens: u?.completion_tokens ?? output ?? null,
    total_tokens: u?.total_tokens ?? null,
    cached_tokens: u?.prompt_tokens_details?.cached_tokens ?? null,
    attribution: opts.attribution,
    cost_class: opts.cost_class ?? null,
  });
}

async function callOnce(
  env: LLMEnv,
  model: LLMModelId,
  opts: LLMCallOptions,
): Promise<Omit<LLMResult, 'attempts'>> {
  if (model.startsWith('@cf/')) return callWorkersAI(env, model, opts);
  if (model.startsWith('openrouter/')) return callOpenRouterGateway(env, model, opts);
  throw new LLMError(400, `Unknown model prefix: ${model}`);
}

// ---------------------------------------------------------------------------
// Transport: Workers AI (env.AI.run)
// ---------------------------------------------------------------------------

async function callWorkersAI(
  env: LLMEnv,
  model: LLMModelId,
  opts: LLMCallOptions,
): Promise<Omit<LLMResult, 'attempts'>> {
  if (!env.AI) throw new LLMError(503, 'AI binding not available', { cls: NEITHER });
  const promptChars = opts.messages.reduce((s, m) => s + m.content.length, 0);
  const t0 = Date.now();

  const body: Record<string, unknown> = {
    messages: opts.messages,
    max_tokens: opts.max_tokens,
    temperature: opts.temperature ?? DEFAULT_TEMPERATURE,
  };
  if (opts.response_format) body.response_format = opts.response_format;
  if (opts.reasoning_effort) body.reasoning_effort = opts.reasoning_effort;
  if (opts.thinking !== undefined) body.chat_template_kwargs = { enable_thinking: opts.thinking };
  if (opts.stream) {
    body.stream = true;
    body.stream_options = { include_usage: true };
  }

  let billing: BillingAttempt | null = null;
  const raw = await runWithRetry(async () => {
    billing = await beginBillingAttempt(env, model, opts);
    try {
      return (await rawAiBinding(env.AI!).run(
        model as never,
        body as never,
        (gatewayActive(env) ? { gateway: { id: env.AI_GATEWAY_ID } } : {}) as never,
      )) as unknown;
    } catch (err) {
      await billing?.finish('failed', 'provider-error');
      throw err;
    }
  });
  // The callback assigns before returning. Keep a typed reference across the
  // asynchronous retry boundary.
  const attempt = billing as BillingAttempt | null;
  try {
    if (opts.stream) {
      const parsed = await parseOpenAIStream(raw as ReadableStream<Uint8Array>, (id, usage) =>
        attempt?.observe(id, usage),
      );
      await attempt?.finish('succeeded');
      return {
        ...parsed,
        prompt_chars: promptChars,
        elapsed_ms: Date.now() - t0,
        model,
        transport: 'workers-ai',
      };
    }

    // Non-streaming Workers AI: shapes vary. Some models return { response: "..." },
    // others return OpenAI-style { choices: [{ message: { content: ... } }], usage }.
    const r = raw as {
      response?: string;
      choices?: Array<{
        message?: { content?: string; reasoning_content?: string };
        finish_reason?: string | null;
      }>;
      usage?: LLMUsage;
    };
    await attempt?.observe(null, r.usage);
    await attempt?.finish('succeeded');
    const content = r.choices?.[0]?.message?.content ?? r.response ?? '';
    const reasoning = r.choices?.[0]?.message?.reasoning_content ?? '';
    const finish = r.choices?.[0]?.finish_reason ?? null;
    return {
      content,
      reasoning_content: reasoning,
      finish_reason: finish,
      usage: r.usage ?? null,
      prompt_chars: promptChars,
      elapsed_ms: Date.now() - t0,
      model,
      transport: 'workers-ai',
    };
  } catch (err) {
    await attempt?.finish('failed', 'response-error');
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Transport: OpenRouter via CF AI Gateway Universal Endpoint
// ---------------------------------------------------------------------------

/**
 * Default OpenRouter routing for DeepSeek slugs (undefined for everything
 * else — non-DeepSeek models take OpenRouter's load-balancer).
 *
 * First-party DeepSeek is the ONLY host with working prompt caching
 * (`supports_implicit_caching` is false on all 16 third-party endpoints;
 * first-party cache reads are $0.0036/M pro / $0.0028/M flash — ~99% off).
 *
 * Every DeepSeek slug gets `order: ['deepseek']` — first-party first,
 * DETERMINISTICALLY. Price-sort alone flaps between hosts as quotes move,
 * and every flap fragments the prefix cache. For pro, first-party is also
 * the list-cheapest host outright. For flash, third parties undercut the
 * $0.14/M list by ~35% ($0.09 DeepInfra) — but with shared-prefix prompts
 * landing, first-party's $0.0028/M cache reads beat any uncached third-party
 * rate the moment a meaningful fraction of input hits the cache (breakeven
 * ~36% at DeepInfra's price; warm bursts sit far above that).
 *
 * `require_parameters` keeps structured-output calls on endpoints that honor
 * response_format/json_schema (first-party lacks `structured_outputs`, so
 * json_schema calls fall past it to the cheapest qualifying host — the
 * json_object migration that moves them onto first-party ships separately,
 * eval-gated). `allow_fallbacks` preserves availability when first-party is
 * congested or filtered.
 */
export function defaultDeepseekProviderPrefs(orSlug: string):
  | {
      order?: string[];
      allow_fallbacks: boolean;
      sort: 'price';
      require_parameters: boolean;
      quantizations?: Array<'fp8' | 'fp16' | 'bf16'>;
    }
  | undefined {
  if (!orSlug.startsWith('deepseek/')) return undefined;
  // V4.1 Flash: first-party lists $0.15/M input, cache $0.003/M; the cheapest
  // OpenRouter hosts list $0.02/M input, cache $0.001/M (Dec 2026). First-party
  // never wins at any cache-hit rate, so send these to the cheapest host.
  // (First-party is also blocked by the current workspace's privacy setting.)
  // The cheapest host runs the model at 4 bit. A blind test in Dec 2026 (two
  // judges, 60 segments, cut short by a key limit) found no sign it writes worse
  // than the 8-bit hosts, and it costs 2 to 3 times less (about $0.0001 a
  // summary against $0.0005). `quantizations` can restrict the hosts if that
  // ever changes.
  if (orSlug.startsWith('deepseek/deepseek-v4.1-flash')) {
    return { sort: 'price' as const, allow_fallbacks: true, require_parameters: true };
  }
  return {
    order: ['deepseek'],
    sort: 'price' as const,
    allow_fallbacks: true,
    require_parameters: true,
  };
}

/**
 * First-party DeepSeek — the only host with working prompt caching, and the
 * list-cheapest pro endpoint ($0.435/M vs $0.71-1.74 on third parties)
 * — does not support `structured_outputs`. A `json_schema` response_format +
 * `require_parameters` therefore routes every schema-shaped call past it,
 * which in practice was most of the v4-pro traffic (effective rate ~$1.20/M).
 *
 * For slugs whose default routing prefers first-party (every DeepSeek slug),
 * convert the request into what first-party CAN honor:
 *   - `json_object` mode — syntactically valid JSON guaranteed, supported by
 *     first-party and by every fallback host. (DeepSeek's json_object also
 *     requires the prompt to mention JSON — the injected text satisfies it.)
 *   - the schema inlined at the END of the system message, so the model
 *     still sees the exact expected shape. The injected block is byte-stable
 *     per producer (schema JSON is deterministic), which keeps the system
 *     message a stable prefix for provider-side prompt caching.
 *
 * Structural conformance shifts from provider-side grammar to the model plus
 * the existing parse/checks gate — a parse failure blocks the cache write and
 * is counted/observable, so a regression here is visible, not silent.
 * Flash and non-DeepSeek slugs are untouched (their hosts support
 * json_schema and are already cheap).
 */
export function inlineSchemaForFirstParty(
  orSlug: string,
  messages: LLMMessage[],
  response_format: LLMCallOptions['response_format'],
): { messages: LLMMessage[]; response_format: LLMCallOptions['response_format'] } {
  const prefersFirstParty = orSlug.startsWith('deepseek/');
  if (!prefersFirstParty || response_format?.type !== 'json_schema') {
    return { messages, response_format };
  }
  // output_schema values are OpenAI-style wrappers ({ name, strict, schema });
  // inline the inner JSON Schema. Tolerate a raw schema passed directly.
  const wrapper = response_format.json_schema as { schema?: unknown } | null | undefined;
  const schema =
    wrapper && typeof wrapper === 'object' && wrapper.schema !== undefined
      ? wrapper.schema
      : wrapper;
  const guidance = `\n\nReturn ONLY a single JSON object — no markdown fences, no commentary. It must conform to this JSON Schema:\n${JSON.stringify(schema)}`;
  // Append to the LAST system message: message 0 may be the shared daf-context
  // preamble (see run/daf-preamble.ts), which must stay byte-identical across
  // producers or the provider prefix cache splits. The producer-instruction
  // system message is the right home — schema text is producer-constant.
  let idx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'system') {
      idx = i;
      break;
    }
  }
  const out = messages.slice();
  if (idx >= 0) {
    out[idx] = { ...out[idx], content: out[idx].content + guidance };
  } else {
    out.unshift({ role: 'system', content: guidance.trimStart() });
  }
  return { messages: out, response_format: { type: 'json_object' } };
}

function openRouterGatewayUrl(env: LLMEnv): string {
  const account = env.CLOUDFLARE_ACCOUNT_ID;
  const gateway = env.AI_GATEWAY_ID;
  const provider = env.OPENROUTER_GATEWAY_PROVIDER ?? 'openrouter';
  if (!account)
    throw new LLMError(
      500,
      'CLOUDFLARE_ACCOUNT_ID not set; required for OpenRouter routing via AI Gateway',
      { cls: NEITHER },
    );
  if (!gateway)
    throw new LLMError(
      500,
      'AI_GATEWAY_ID not set; required for OpenRouter routing via AI Gateway',
      { cls: NEITHER },
    );
  return `https://gateway.ai.cloudflare.com/v1/${account}/${gateway}/${provider}/v1/chat/completions`;
}

async function callOpenRouterGateway(
  env: LLMEnv,
  model: LLMModelId,
  opts: LLMCallOptions,
): Promise<Omit<LLMResult, 'attempts'>> {
  if (!env.OPENROUTER_API_KEY)
    throw new LLMError(503, 'OPENROUTER_API_KEY not set', { cls: NEITHER });
  const t0 = Date.now();
  const orSlug = model.replace(/^openrouter\//, '');
  // json_schema -> json_object + inlined schema for DeepSeek slugs (no-op
  // for everything else). Must run before the body is
  // assembled so promptChars and the sent messages agree.
  const { messages, response_format } = inlineSchemaForFirstParty(
    orSlug,
    opts.messages,
    opts.response_format,
  );
  const promptChars = messages.reduce((s, m) => s + m.content.length, 0);

  const body: Record<string, unknown> = {
    model: orSlug,
    messages,
    max_tokens: opts.max_tokens,
    temperature: opts.temperature ?? DEFAULT_TEMPERATURE,
  };
  if (response_format) body.response_format = response_format;
  // Ask OpenRouter to return billed cost (USD, net of prompt-cache discounts)
  // in the response `usage` object. Drives the cost ledger / /api/admin/llm-cost.
  body.usage = { include: true };
  if (opts.reasoning_effort) body.reasoning_effort = opts.reasoning_effort;
  // DeepSeek V4 Pro reasons by default and burns ~30-90s on full-daf prompts.
  // OpenRouter accepts `reasoning: { enabled: false }` to disable. We turn it
  // off for any deepseek/* slug when the caller hasn't explicitly opted into
  // reasoning_effort. Saves a huge amount of latency for structured-output
  // extraction tasks (rabbi/argument/etc) where chain-of-thought adds noise,
  // not value.
  if (orSlug.startsWith('deepseek/') && !opts.reasoning_effort) {
    body.reasoning = { enabled: false };
  }
  if (opts.stream) {
    body.stream = true;
    body.stream_options = { include_usage: true };
  }
  // Provider routing. An explicit opts.provider always wins; pass `null` to
  // opt out and take OpenRouter's default load-balancer. Otherwise DeepSeek
  // slugs take defaultDeepseekProviderPrefs (first-party-preferred —
  // rationale on the helper).
  const explicitProvider = (opts as { provider?: unknown }).provider;
  if (explicitProvider !== undefined) {
    if (explicitProvider !== null) body.provider = explicitProvider;
  } else {
    const prefs = defaultDeepseekProviderPrefs(orSlug);
    if (prefs) body.provider = prefs;
  }
  // Per-request data-policy restriction composes with whatever routing block
  // resulted above (including none), so a QA call keeps its protection even
  // when a caller passed explicit routing prefs.
  if (opts.data_collection) {
    body.provider = {
      ...((body.provider as Record<string, unknown> | undefined) ?? {}),
      data_collection: opts.data_collection,
    };
  }

  if (env.BILLING_DB) {
    body.provider = {
      ...((body.provider as Record<string, unknown>) ?? {}),
      max_price: reservationPrices(model),
    };
  }
  const url = openRouterGatewayUrl(env);
  // Hosts whose content filter refused this request; the retry skips them.
  const ignore: string[] = [
    ...((body.provider as { ignore?: string[] } | undefined)?.ignore ?? []),
  ];
  // One AbortController for the whole call (fetch + stream drain). On timeout
  // the controller aborts: any in-flight backoff sleep is interrupted (runWithRetry
  // takes the signal), and the abort surfaces as a TIMEOUT-classed 408 which is
  // NOT retryable — so runWithRetry stops at once and runLLM fails over to the
  // next model instead of looping on a wedged endpoint.
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), OPENROUTER_CALL_TIMEOUT_MS);
  let billing: BillingAttempt | null = null;
  let providerJson: unknown;
  try {
    // Retry on transient transport errors (5xx, 429). Non-retryable (4xx other
    // than 429) throws on the first attempt.
    const resp = await runWithRetry(async () => {
      billing = null;
      billing = await beginBillingAttempt(env, model, { ...opts, messages, response_format });
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        'HTTP-Referer': 'https://talmud.shaunregenbaum.com',
        'X-Title': 'talmud',
      };
      if (opts.bypass_cache) headers['cf-aig-skip-cache'] = 'true';
      let r: Response;
      try {
        r = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } catch (err) {
        await billing?.finish('failed', controller.signal.aborted ? 'timeout' : 'network-error');
        // Our hard-timeout aborted the call: re-throw as a typed 408 (TIMEOUT →
        // fallbackWorthy, NOT retryable) so runLLM fails over to the next model
        // instead of runWithRetry hammering the same stalled endpoint.
        // workerd's fetch doesn't reliably set err.name = 'AbortError' the
        // way Node/undici does — check the controller's own state as the
        // authoritative signal that WE aborted (not some other transport
        // failure that happens to share an error class).
        if (controller.signal.aborted || (err as Error)?.name === 'AbortError') {
          throw new LLMError(
            408,
            `OpenRouter call aborted after ${OPENROUTER_CALL_TIMEOUT_MS}ms (hard timeout)`,
            { cls: TIMEOUT },
          );
        }
        throw err;
      }
      await billing?.received(r);
      if (!r.ok) {
        await billing?.finish('failed', `http-${r.status}`);
        const text = await r.text().catch(() => '');
        const refused = refusingHost(r.status, text);
        const tryAnotherHost = refused !== null && !ignore.includes(refused);
        if (tryAnotherHost) {
          ignore.push(refused);
          body.provider = { ...((body.provider as Record<string, unknown>) ?? {}), ignore };
        }
        // Quota / key-cap bodies are SWITCH_PROVIDER: not retried on this key
        // (runWithRetry), and nextFallbackIndex will not walk another
        // openrouter/* model. The body is kept on the error for the server
        // log only.
        throw new LLMError(r.status, `OpenRouter HTTP ${r.status}: ${text.slice(0, 500)}`, {
          cls: tryAnotherHost ? TRANSIENT : openRouterFailureClass(r.status, text),
        });
      }
      if (!opts.stream) {
        try {
          // Read inside the retry boundary: a 200 with a cut-off body is still
          // a failed attempt, including when the producer pins one model.
          providerJson = await readProviderJson(r);
        } catch (err) {
          await billing?.finish('failed', controller.signal.aborted ? 'timeout' : 'response-error');
          if (controller.signal.aborted || (err as Error)?.name === 'AbortError') {
            throw new LLMError(
              408,
              `Provider body read aborted after ${OPENROUTER_CALL_TIMEOUT_MS}ms (hard timeout)`,
              { cls: TIMEOUT },
            );
          }
          throw err;
        }
      }
      return r;
    }, controller.signal);

    const attempt = billing as BillingAttempt | null;
    const gatewayHit = resp.headers.get('cf-aig-cache-status')?.toUpperCase() === 'HIT';
    if (opts.stream) {
      if (!resp.body)
        throw new LLMError(500, 'OpenRouter stream returned empty body', { cls: NEITHER });
      try {
        const parsed = await parseOpenAIStream(resp.body, (id, usage) =>
          attempt?.observe(id, usage),
        );
        await attempt?.finish('succeeded');
        return {
          ...parsed,
          usage: gatewayHit ? { ...parsed.usage, cost: 0 } : parsed.usage,
          gateway_hit: gatewayHit,
          prompt_chars: promptChars,
          elapsed_ms: Date.now() - t0,
          model,
          transport: 'openrouter-gateway',
        };
      } catch (err) {
        // The body stream errors when the controller fires mid-stream — surface
        // it as a typed 408 (TIMEOUT → fail over to the next model).
        // workerd's fetch doesn't reliably set err.name = 'AbortError' the
        // way Node/undici does — check the controller's own state as the
        // authoritative signal that WE aborted (not some other transport
        // failure that happens to share an error class).
        if (controller.signal.aborted || (err as Error)?.name === 'AbortError') {
          throw new LLMError(
            408,
            `OpenRouter stream aborted after ${OPENROUTER_CALL_TIMEOUT_MS}ms (hard timeout)`,
            { cls: TIMEOUT },
          );
        }
        throw err;
      }
    }

    const json = providerJson as {
      id?: string;
      choices?: Array<{
        message?: { content?: string; reasoning?: string; reasoning_content?: string };
        finish_reason?: string | null;
      }>;
      usage?: LLMUsage;
    };
    await attempt?.observe(json.id, json.usage);
    await attempt?.finish('succeeded');
    const content = json.choices?.[0]?.message?.content ?? '';
    const reasoning =
      json.choices?.[0]?.message?.reasoning_content ?? json.choices?.[0]?.message?.reasoning ?? '';
    const finish = json.choices?.[0]?.finish_reason ?? null;
    return {
      content,
      reasoning_content: reasoning,
      finish_reason: finish,
      usage: gatewayHit ? { ...json.usage, cost: 0 } : (json.usage ?? null),
      provider_id: json.id,
      gateway_hit: gatewayHit,
      prompt_chars: promptChars,
      elapsed_ms: Date.now() - t0,
      model,
      transport: 'openrouter-gateway',
    };
  } catch (err) {
    await (billing as BillingAttempt | null)?.finish(
      'failed',
      controller.signal.aborted ? 'timeout' : 'response-error',
    );
    throw err;
  } finally {
    clearTimeout(timeoutHandle);
  }
}

// ---------------------------------------------------------------------------
// Shared OpenAI-compat SSE parser
// ---------------------------------------------------------------------------

/**
 * Drain an OpenAI-compatible SSE stream into one buffered result. Handles:
 *   - `choices[].delta.content` and `choices[].delta.reasoning_content`
 *   - top-level `response` (some Workers AI models)
 *   - `usage` and `finish_reason` as they arrive
 *   - `[DONE]` terminator and keepalive comments
 *
 * Lifted verbatim from the original runKimiStreaming in index.ts. Both the
 * Workers AI Kimi stream and OpenRouter return the same OpenAI shape, so one
 * parser handles both.
 */
export async function parseOpenAIStream(
  stream: ReadableStream<Uint8Array>,
  observe?: (id?: string, usage?: LLMUsage) => Promise<void> | undefined,
): Promise<{
  content: string;
  reasoning_content: string;
  finish_reason: string | null;
  usage: LLMUsage | null;
}> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let reasoning = '';
  let finish: string | null = null;
  let usage: LLMUsage | null = null;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      for (;;) {
        const sep = buffer.indexOf('\n\n');
        if (sep === -1) break;
        const event = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        for (const line of event.split('\n')) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (!data || data === '[DONE]') continue;
          try {
            const parsed = JSON.parse(data) as {
              id?: string;
              choices?: Array<{
                delta?: { content?: string; reasoning_content?: string; reasoning?: string };
                finish_reason?: string | null;
              }>;
              response?: string;
              usage?: LLMUsage;
            };
            await observe?.(parsed.id, parsed.usage);
            const delta = parsed.choices?.[0]?.delta;
            if (delta?.content) content += delta.content;
            if (delta?.reasoning_content) reasoning += delta.reasoning_content;
            if (delta?.reasoning) reasoning += delta.reasoning;
            const f = parsed.choices?.[0]?.finish_reason;
            if (f) finish = f;
            if (parsed.usage) usage = parsed.usage;
            if (typeof parsed.response === 'string') content += parsed.response;
          } catch {
            // Not valid JSON — skip (keepalive / comments)
          }
        }
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      /* already closed */
    }
  }

  return { content, reasoning_content: reasoning, finish_reason: finish, usage };
}
