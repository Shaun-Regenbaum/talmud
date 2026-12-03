// Shared worker types, extracted from index.ts so any module (route slices,
// telemetry, crons) can reference them WITHOUT importing index.ts. index.ts is
// the entry point that wires everything together, so importing it back from a
// helper module creates a cycle — these neutral types break that.

import type { ContentLang } from '@corpus/core/cache/lang';
import type { EmailBinding } from './warm-cron';
import type { DafWarmParams } from './workflow-warm';

/** Queue message for one enrichment/mark run. `/api/run` enqueues a JobMessage;
 *  the queue consumer (bottom of index.ts) runs the LLM chain and writes the
 *  result to KV under `job:{runId}`. */
export interface JobMessage {
  runId: string;
  mark_id?: string;
  enrichment_id?: string;
  ad_hoc?: unknown;
  tractate: string;
  page: string;
  model_override?: string;
  mark_input?: unknown;
  bypass_cache?: boolean;
  /** Trusted explicit run (bypass_cache or a studio warm_experimental): exempt
   *  from the ai-down circuit breaker at the consumer, so a deliberate re-run
   *  can probe recovery while the sentinel is still up. Set server-side only —
   *  public callers can't reach the knobs that imply it. */
  explicit?: boolean;
  /** Free-text input that becomes part of the enrichment's cache key (via
   *  qualifierHash) and is exposed to its prompt as {{user_question}}. Used
   *  by argument-move.qa today. Empty/undefined means a vanilla run. */
  user_question?: string;
  /** Output language for enrichments. 'he' selects the *_he prompt variant
   *  and a `:he`-namespaced cache key; omitted/'en' is the default English
   *  path. Marks ignore this (language-neutral output). */
  lang?: ContentLang;
  /** Deep-warm job: run this daf's structural marks, then fan out a warm job
   *  for every per-instance enrichment (synthesis + suggested-questions). Used
   *  by /api/warm-daf to comprehensively pre-warm an adjacent daf so navigation
   *  lands on a fully-cached page. Mutually exclusive with mark_id/enrichment_id. */
  warm_deep?: boolean;
  /** With `warm_deep`, restrict the warm to this set of enrichment ids (the
   *  re-warm cascade) and EVICT their cache entries so they regenerate. A recipe
   *  edit leaves the key unchanged, so the cascade must be evicted to actually
   *  regenerate — but only the cascade, so unchanged dependencies still cache-hit
   *  (see deepWarmDaf `evict`). Covers the deep-warm surface (synthesis /
   *  suggested-questions / overview); cascade ids outside it regenerate on their
   *  next on-demand request. */
  rewarm_only?: string[];
  /** Rebuild the moves (argument-move) of only these sections, and merge them
   *  into the stored moves. `from` is the range the stored moves still carry;
   *  `to` is the repaired range. See rebuildSectionMoves. */
  rebuild_moves?: { changes: Array<{ from: [number, number]; to: [number, number] }> };
}

/** Worker environment bindings (declared in wrangler.toml). */
/** The slice of the Workers execution context our helpers actually use.
 *  Hono hands routes its own execution-context type, which lacks the
 *  `tracing` and `abort` members that workers-types 5 added to the runtime
 *  class, so helpers that only need `waitUntil` accept just that. */
export type WaitUntilCtx = Pick<ExecutionContext, 'waitUntil'>;

export interface Bindings {
  STUDY_LIMITER?: RateLimit;
  APP_ENV?: string;
  BUILD_SHA?: string;
  STAGING_SOURCE?: Fetcher;
  TANACH?: Fetcher;
  GENERATION_DISABLED?: string;
  /** '1' pauses typed questions on the Questions chip. */
  QUESTIONS_ASK_DISABLED?: string;
  /** Overrides for the daily limits on typed questions (see question-limits.ts). */
  QUESTIONS_SESSION_DAILY?: string;
  QUESTIONS_IP_DAILY?: string;
  BILLING_DB?: D1Database;
  SAGE_GRAPH_DB?: D1Database;
  // Source-reading stores (talmud-source-readings-bavli / -other). Each data release adds a
  // verified revision; the worker reads the newest one, so data releases need no redeploy.
  SOURCE_READINGS_BAVLI_DB?: D1Database;
  SOURCE_READINGS_OTHER_DB?: D1Database;
  BILLING_APP?: string;
  ASSETS: Fetcher;
  AI?: Ai;
  CACHE?: KVNamespace;
  EMAIL?: EmailBinding;
  // AI Gateway routing (see src/worker/ai-gateway.ts).
  AI_GATEWAY_ID?: string;
  AI_GATEWAY_DISABLE?: string;
  // OpenRouter via AI Gateway Universal Endpoint (see src/worker/llm.ts).
  OPENROUTER_API_KEY?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  // Cloudflare API token (Account Analytics: Read) for the AI Gateway cost
  // query in aigw-analytics.ts. Set via `wrangler secret put CF_ANALYTICS_TOKEN`.
  CF_ANALYTICS_TOKEN?: string;
  // OpenRouter MANAGEMENT/provisioning key (not the inference key) for the
  // authoritative billed-spend query in openrouter-cost.ts (/api/v1/activity +
  // /key). Set via `wrangler secret put OPENROUTER_PROVISIONING_KEY`.
  OPENROUTER_PROVISIONING_KEY?: string;
  OPENROUTER_GATEWAY_PROVIDER?: string;
  DEFAULT_LLM_MODEL?: string;
  // TypeSafe (Jev) typed-judgment transport (@corpus/core/llm/jev). Optional:
  // the rabbi pin, the daf bridge and the segment matcher try Jev first and
  // fall back to their DeepSeek prompts when it is unset. Set on BOTH workers
  // via `wrangler secret put TYPESAFE_API_KEY` (+ `-c wrangler.generator.toml`).
  TYPESAFE_API_KEY?: string;
  // Public origin of the reader (default https://talmud.dev). The generation
  // worker has no assets binding, so bundled static JSON (the sage index) is
  // fetched from here when a queued run needs it.
  PUBLIC_ORIGIN?: string;
  // Enrichment job queue — see wrangler.toml + queue handler at the bottom
  // of index.ts. /api/run enqueues a JobMessage; the queue consumer
  // runs the LLM chain and writes the result to KV under `job:{runId}`.
  ENRICHMENT_QUEUE?: Queue<JobMessage>;
  // Phase 3 (step 1): the warm Workflow binding — generates a daf's whole-daf
  // pieces as per-step invocations. Triggered by POST /api/admin/workflow-warm.
  DAF_WARM_WORKFLOW?: Workflow<DafWarmParams>;
  // When '1', the background Sefaria Shas walk also enqueues rabbi.observations
  // per amud (full reverse-index backfill). OFF by default — see WarmEnv.
  OBSERVATIONS_WARM_SHAS?: string;
  /** '1' enables the incremental Shas-wide voice-graph fold (warm-cron). */
  VOICE_GRAPH_WARM_SHAS?: string;
  /** '1' feeds the learned voice-graph adjacency into the rabbi resolver's
   *  relational homonym scoring (benchmark-gated; see rabbi-resolve-bench). */
  LEARNED_ADJACENCY?: string;
  // When '1', the warm-cron incrementally builds the per-tractate spine-view
  // snapshot shelf (a window of warmed dapim per tick). OFF by default.
  SPINE_VIEW_WARM_SHAS?: string;
  // Dynamic Worker Loader binding (wrangler.toml `worker_loaders`). Spins up the
  // isolated sandbox the code-mode MCP `execute` tool runs in. Optional: when
  // unset, GET/POST /mcp returns 503 and the rest of the worker is unaffected.
  LOADER?: WorkerLoader;
  // Workers Analytics Engine dataset (wrangler.toml `analytics_engine_datasets`):
  // one row per /api request that reached the Worker (surface = app|mcp|api)
  // and one per MCP request. Read back on the Usage page's MCP tab through the
  // account SQL API (surface-analytics.ts). Optional: absent = no telemetry.
  SURFACE?: AnalyticsEngineDataset;
  // Workers Rate Limiting bindings (wrangler.toml `ratelimits`): one bucket for
  // direct API reads, a tighter one for anything that can start paid generation.
  // Optional: absent = no limit. API_RATE_LIMIT_MODE is off | report | enforce
  // (default report: log who went over, refuse no one).
  API_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  API_GEN_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  API_RATE_LIMIT_MODE?: string;
  // Shared secret gating the privileged /api/run knobs (ad_hoc,
  // model_override, bypass_cache) and the admin mutation endpoints. Presented
  // by trusted tools as the `x-studio-secret` header. UNSET => every request is
  // treated as untrusted (fail-safe): the public app still works (it only uses
  // the safe subset), but no one can use the worker as a free LLM proxy.
  // Set via `wrangler secret put STUDIO_SECRET`.
  STUDIO_SECRET?: string;
  // Spend-budget overrides (USD) read by ./budget. Default 300 / 10 when unset.
  DAILY_BUDGET_USD?: string;
  HOURLY_CUSTOM_BUDGET_USD?: string;
  // 'quotes' = rishonim.synthesis returns claims whose quoted words are checked
  // against the named source (src/lib/check/attribution.ts). Unset = old behavior.
  RISHONIM_GROUNDING?: string;
  // Which deployment this is: "generator" (talmud-gen — queue consumer +
  // DafWarmWorkflow host + heavy crons) or "reader"/unset (talmud — read-only,
  // runs only the health-watch cron). Read by scheduled() in index.ts to route
  // cron work to the right isolate pool. See wrangler.generator.toml.
  WORKER_ROLE?: 'reader' | 'generator';
  /** '1' turns on the nightly translation fill (generator only): empty French
   *  and Hebrew notes are filled by translating the English one. See
   *  translate-fill.ts. */
  TRANSLATE_FILL?: string;
  /** Nightly spend cap for the translation fill, in USD. Default 10. */
  TRANSLATE_FILL_NIGHT_USD?: string;
}
