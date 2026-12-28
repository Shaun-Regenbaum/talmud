import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import { slugTractate } from '@corpus/core/cache/keys';
import {
  CONTENT_LANGS,
  type ContentLang,
  isContentLang,
  langDirective,
  parseLang,
} from '@corpus/core/cache/lang';
import { releaseResponse, stagingGalleryRequest, withStaging } from '@corpus/core/cache/staging';
import { continuationLink, type FlowEdge } from '@corpus/core/context/link';
import { coordLabel } from '@corpus/core/context/types';
import { securityHeaders } from '@corpus/core/http/security-headers';
import { wrapEnv } from '@corpus/core/llm/ai-gateway';
import { aiUnavailableMessage, classifyAiUnavailable } from '@corpus/core/llm/ai-status';
import { type BudgetScope, checkBudget, isBudgetPaused } from '@corpus/core/llm/budget';
import { runJev } from '@corpus/core/llm/jev';
import {
  type CostAttribution,
  type LLMModelId,
  type LLMResult,
  type LLMUsage,
  runLLM,
} from '@corpus/core/llm/llm';
import { costSplitUsd, normalizeUsage, costUsd as priceCostUsd } from '@corpus/core/llm/pricing';
import { isLLMModelId } from '@corpus/core/llm/settings';
import {
  apiRequestBridge,
  type McpEvent,
  mcpCallLog,
  serveCodeModeMcp,
} from '@corpus/core/mcp/code-mode';
import { rawDependenciesOf } from '@corpus/core/model/compat';
import type { Authority } from '@corpus/core/model/provenance';
import {
  dependencyId,
  forwardSubgraph,
  producerNodesFrom,
  reverseDependencyIndex,
  transitiveDependents,
} from '@corpus/core/registry/depGraph';
import {
  buildDafPreamble,
  pointerizeDafVars,
  prependPreamble,
} from '@corpus/core/run/daf-preamble';
import { outputMatchesShallow } from '@corpus/core/run/output-validation';
import { parseModelJson } from '@corpus/core/run/parse-model-json';
import {
  type ResolvedInputs,
  type ResolveInputsPorts,
  resolveInputs,
} from '@corpus/core/run/producer-run';
import {
  provenanceInputRefs,
  type RunProducerPorts,
  runProducer,
} from '@corpus/core/run/run-producer';
import { ArtifactStore, type KVStore, type Staleness } from '@corpus/core/store/artifact-store';
import { authorityOf, type StoredArtifact } from '@corpus/core/store/envelope';
import { producerKeyInfo, talmudLegacyKeyScheme } from '@corpus/core/store/key-schemes';
import { reconcileBilling } from '@corpus/core/telemetry/billing';
import { rateLimitMiddleware } from '@corpus/core/telemetry/rate-limit';
import {
  recordStudyRequest,
  recordStudyTool,
  studyLangReportResponse,
  studyReportResponse,
} from '@corpus/core/telemetry/study-store';
import { recordMcpEvent, surfaceMiddleware } from '@corpus/core/telemetry/surface';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { GENERATION_ID_SET, type GenerationId } from '../client/generations';
import type { ParallelCandidate } from '../lib/aggadata/parallels';
import { dedupeBy, dedupeByRange, type MoveLike, selectSectionMoves } from '../lib/argumentMoves';
import { runPasses } from '../lib/check/passes';
import { dafLinks } from '../lib/context/dafLinks';
import { talmudParallelsToLinks, yerushalmiToLinks } from '../lib/context/parallels';
import { type SectionExit, sectionExits } from '../lib/context/sectionExits';
import { dafSpine } from '../lib/context/spine';
import heAliasData from '../lib/data/rabbi-he-aliases.json';
import { buildGeoModel, type GeoEnrichment, type RabbiGeoSource } from '../lib/geographyModel';
import type { TopicCodifier } from '../lib/halacha/codifiers';
import { localizeGeography } from '../lib/localizedGeography';
import {
  formatSectionContextForSegment,
  formatSegmentStudyAids,
  formatStorySages,
} from '../lib/note-context';
import {
  mergeRebuiltMoves,
  pickFanOutInstances,
  type RangeChange,
  remapMoveSections,
  repairArgumentSections,
} from '../lib/place/repair';
import type { PoolEntry } from '../lib/questions/pool';
import { filterRabbiBoundaries, nameCrossesBoundary } from '../lib/rabbi/nameBoundaries';
import type { EntityPiece } from '../lib/registry/entity';
import { legacyPath } from '../lib/routes';
import type { ReviewedEra } from '../lib/sage-graph/types';
import {
  adjacentAmud,
  type PasukCommentaryBundle,
  sefariaAPI,
  TRACTATE_OPTIONS,
} from '../lib/sefref';
import { isValidAmud, iterAmudim, TRACTATE_END_AMUD } from '../lib/sefref/amudim';
import { TRACTATE_IDS } from '../lib/sefref/hebrewbooks/client';
import {
  isYerushalmiTractate,
  looksLikeYerushalmi,
  YERUSHALMI_TRACTATE_OPTIONS,
} from '../lib/sefref/tractates';
import {
  type BridgeSection,
  buildBridgeJevRequest,
  buildBridgePrompt,
  type DafBridge,
  edgeOfTractateBridge,
  hadranBridge,
  jevBridge,
  llmBridge,
} from '../lib/typing/bridge';
import {
  buildCrossFlowPrompt,
  type CrossFlow,
  type CrossFlowEdge,
  type CrossFlowSection,
  parseCrossFlowEdges,
} from '../lib/typing/crossFlow';
import { findHadranSegments, findMarkers } from '../lib/typing/markers';
import {
  composeTypeProfile,
  type LayerId,
  type LayerInstance,
  sectionHasNamedSpeaker,
  type TypeProfile,
  type UnitRange,
} from '../lib/typing/profile';
import { buildStatementSpine, crossSectionStatementFlow } from '../lib/typing/statementSpine';
import { deriveVoiceEdges } from '../lib/typing/voices';
import { notesRefusal } from '../lib/yerushalmi-trial';
import {
  alignOutlineToSegments,
  flattenYerushalmiOutline,
  type YerushalmiFloorGroup,
} from '../lib/yerushalmiAlign';
import { type CuratedYerushalmiParallel, curatedParallelsForDaf } from '../lib/yerushalmiParallels';
import { resolveAiDown } from './ai-credits';
import { clearAiDown, isHardAiPause, noteAiDown, readAiDown, transportProvesAiUp } from './ai-down';
import { runBacklogBackfill } from './backfill-backlog';
import { keptSpendSummary, spendSummary } from './billing-read';
import {
  instanceIdOf,
  keyForBridge,
  keyForCommentaries,
  keyForCrossFlow,
  keyForDafIndexDone,
  keyForEnrichment,
  keyForGemara,
  keyForMark,
  keyForRabbiObs,
  keyForRabbiObsDirty,
  keyForRabbiVoiceGraph,
  keyForSefariaSegments,
  keyForSpineView,
  keyForSpineViewAcc,
  prefixForDafIndex,
  qualifierHash,
  recipeHash,
  slugDaf,
} from './cache-keys';
import { coalesce } from './coalesce';
import {
  CODE_ENRICHMENTS,
  CODE_MARKS,
  FLASH_LATEST_MODEL,
  findCodeEnrichment,
  findCodeMark,
  RABBI_PIN_OUTPUT_SCHEMA,
  RABBI_PIN_SYSTEM_PROMPT,
} from './code-marks';
import { fetchCommentaryWorks, registerCommentaryRoutes } from './commentary';
import { collectContext } from './context-providers';
import { cronHeavyPhase } from './cron-schedule';
import { recordEnrichmentDafIndex, recordMarkDafIndex } from './daf-index';
import {
  allowServerDafScripts,
  savedShapeFor,
  serverDafScriptHashes,
  withDafPreload,
  withServerDaf,
} from './daf-shell';
import {
  type DafViewPiece,
  dafViewCacheControl,
  dafViewCompleteness,
  dafViewResultFields,
  type EnumeratedPiece,
  pieceKey,
} from './daf-view';
import {
  dafViewProgress,
  PUBLIC_ORIGIN,
  pendingRunFollowUp,
  pesukimViewUrl,
  RUN_RETRY_AFTER_S,
} from './follow-up';
import { aliasRedirect } from './host-redirect';
import { stripHtmlServer } from './html-text';
import { readJsonBody } from './http-helpers';
import {
  aggregateProbes,
  type DafIndexEntryMeta,
  type DafRunRow,
  dafRunsFromIndex,
  type InspectEntry,
  inspectorCostOf,
  type ProbeAggregate,
  type ProducerSpec,
  probeInstances,
  tokensOfEntry,
} from './inspect';
import {
  type AnchorGroup,
  type AnchorPiece,
  type AnchorRef,
  anchorRefOf,
  groupByAnchor,
  WHOLE_DAF_ANCHOR,
} from './inspect-anchors';
import { kvGetJSONAs, parseJSONAs } from './kv-json';
import {
  crossFlowShape,
  dafBridgeShape,
  sefariaSegmentsShape,
  voiceGraphBlobShape,
} from './kv-shapes';
import { noteLintAttempt } from './lint-failures';
import { ALIGN_MARKS } from './mark-categories';
import { MCP_EXECUTE_TIMEOUT_MS } from './mcp-limits';
import { TALMUD_OPENAPI } from './mcp-openapi';
import { ARGUMENT_BRIDGE_OUTPUT_SCHEMA, ARGUMENT_CROSS_FLOW_OUTPUT_SCHEMA } from './output-schemas';
import { fetchPasuk, fetchPasukPromptContext } from './pasuk';
import {
  assemblePesukimVerse,
  instanceVerseRef,
  PESUKIM_VIEW_ENRICHMENTS,
  type PesukimEnrichmentId,
  pesukimColdProducers,
  pesukimMalformedProducers,
} from './pesukim-view';
import {
  adaptCodeEnrichment,
  listProducers,
  loadEnrichmentDef,
  loadMarkDef,
} from './producer-registry';
import {
  ASK_ENRICHMENT,
  ASK_MAX_CHARS,
  ASK_MIN_CHARS,
  askDisabled,
  gateAsk,
  isCustomQuestionEnrichment,
  newSessionCookie,
  type Quota,
  readSessionId,
} from './question-limits';
import {
  canonicalSlug,
  generationOf,
  groundRabbiInstances,
  groundRabbiNames,
  lookupRelationships,
  lookupRelationshipsBySlug,
  RABBI_HE_STANDALONE,
  type RabbiCandidateSummary,
  type RelationshipsData,
  rabbiCandidateSummaries,
  setLearnedAdjacency,
  slugToName,
} from './rabbi-graph';
import {
  buildObservationSlices,
  normalizeForMatch,
  type RangeItem,
  type ResolvedPlace,
  type ResolvedRabbi,
  resolveSegIdxs,
} from './rabbi-observations';
import { buildRabbiPinJevRequest, decideRabbiPin } from './rabbi-pin-jev';
import { type Movement, RABBI_PLACES, type RabbiPlacesEntry, resolveRabbi } from './rabbi-places';
import { classificationFromProfile } from './rabbi-profile';
import { recordRecentJobError } from './recent-errors';
import {
  isGenerationRequest,
  isTrustedRequest,
  mcpBridgeEnv,
  pausedAiFields,
  pauseErrorMessage,
  pauseRetryAfterSec,
} from './request-guards';
import { placeRevachWithAi } from './revach-ai-place';
import { loadRabbiEntry, loadReviewedRabbiEntry } from './reviewed-rabbi';
import { registerAdminCostRoutes } from './routes/admin-cost';
import { registerAdminLlmRoutes } from './routes/admin-llm';
import { registerAdminOpsRoutes } from './routes/admin-ops';
import { registerAdminTranslateBioRoutes } from './routes/admin-translate-bio';
import { registerDafGenerateRoutes, startDafGeneration } from './routes/daf-generate';
import { registerDafSourcesRoutes } from './routes/daf-sources';
import { registerEnrichmentDefRoutes, registerMarkDefRoutes } from './routes/definitions';
import { registerHalachaRoutes } from './routes/halacha';
import { registerObservationRoutes } from './routes/observations';
import { registerQaRoutes } from './routes/qa';
import { clientIp as questionsClientIp, registerQuestionsRoutes } from './routes/questions';
import { readEnrichedForPerson, registerRabbiAdminRoutes } from './routes/rabbi-admin';
import { registerRegionMesorahRoutes } from './routes/region-mesorah';
import { registerTranslateRoutes } from './routes/translate';
import { registerUsageRoutes } from './routes/usage';
import { registerUsageReportRoutes } from './routes/usage-report';
import { registerWordInfoRoutes } from './routes/word-info';
import { enqueueTsFromRunId, makeRunId } from './run-id';
import { buildSourceResolvers, type CommentariesSlice, type GemaraSlice } from './run-sources';
import { sageGraph } from './sage-graph';
import { indexVerdict, sageIndexForPage } from './sage-index';
import { loadConnections } from './sage-interactions';
import {
  getDafyomiContentCached,
  getHalachaRefsCached,
  getHebrewBooksDafCached,
  getMishnaBundleCached,
  getPasukCommentaryCached,
  getRishonimCached,
  getSefariaPageCached,
  getSefariaSegmentsCached,
  getTalmudParallelsCached,
  getYerushalmiCached,
  readCachedTalmudParallels,
  readCachedYerushalmi,
} from './source-cache';
import { correctServedResult } from './source-corrections';
import { computeCoverage, isKnownTractate } from './spine-coverage';
import {
  isStagingOnlyId,
  StagingOnlyProducerError,
  stagingOnlyBlockedInRun,
  stagingOnlyHidden,
} from './staging-only';
import {
  type EnrichmentDefinition,
  listEnrichments,
  listMarks,
  validateEnrichment,
} from './studio-registry';
import type {
  EnrichmentDependency,
  EnrichmentScope,
  LLMExtractor,
  MarkDependency,
  EnrichmentDefinition as SchemaEnrichmentDefinition,
  MarkDefinition as SchemaMarkDefinition,
} from './studio-schema';
import { recordTelemetry, runTelemetryRec } from './telemetry';
import {
  FILL_CURSOR_KEY,
  type FillLang,
  type NoteRef as FillNoteRef,
  type FillPorts,
  type StoredNote as FillStoredNote,
  fillDaf,
  fillSpendKey,
  isStandIn,
  matchFillInstances,
  translateFillTick,
  translatePrompt,
} from './translate-fill';
import type { Bindings, JobMessage, WaitUntilCtx } from './types';
import { recordObservedConcept, recordObservedPlace, recordUnknownRabbi } from './unknown-registry';
import { recordUsage } from './usage-rollup';
import { buildLearnedAdjacency, type VoiceGraphBlob } from './voice-graph';
import { runWarmCron } from './warm-cron';
import { checkWholeDafLeakAndAlert } from './whole-daf-leak-watch';
import { withHebrewFirst } from './word-order';
import { checkWorkerHealthAndAlert } from './worker-health';
import {
  createDagPool,
  type DafWarmParams,
  dafGenSentinelKey,
  dedupeInstancesByIid,
  expandInlineDeps,
  perInstanceEnrichments,
  topoTiers,
  wholeDafEnrichmentIds,
} from './workflow-warm';
import { yerushalmiRoutes } from './yerushalmi';
import { yerushalmiDafRoutes } from './yerushalmi-daf';
import { readSavedYerushalmiPage, yerushalmiSegments } from './yerushalmi-source';
import { runYomiWarmCron } from './yomi-cron';
import { yomiRedirectUrl } from './yomi-redirect';

// `Bindings` and `JobMessage` now live in ./types (a neutral module so route
// slices / telemetry / crons can import them without cycling through this entry
// file). Both are imported at the top of this file.

/**
 * Fetch the Hebrew verbatim text of a single pasuk for prompt injection.
 * Shares the `pasuk:v4:` KV cache with the /api/pasuk endpoint so warm-cache
 * fetches are free. Returns '' on any failure — callers treat that as "no
 * Hebrew text available" rather than failing the whole enrichment run.
 *
 * Used by pesukim.* enrichments to inject `{{pasuk_he}}` into the prompt so
 * the LLM has a verbatim source to quote from instead of reconstructing
 * (which it has been doing wrong: English translation in quotes, no Hebrew).
 */
async function fetchPasukHebrewForPrompt(env: Bindings, ref: string): Promise<string> {
  if (!ref) return '';
  try {
    return (await fetchPasuk(env, ref)).detail.he;
  } catch {
    return '';
  }
}

// Exported so tests can walk `app.routes` and pin the registered route list
// (method + path, in registration order). Hono matches in registration order,
// so that list is part of the worker's behaviour.
export const app = new Hono<{ Bindings: Bindings }>();

// First, so it wraps every route below: the browser-hardening response headers.
// Files the asset pipeline serves on its own get theirs from static/_headers.
app.use('*', securityHeaders());

/** Send an Analytics read on staging to the live site. Staging's own numbers
 *  are thin and would make the page look empty or wrong. */
async function readFromProduction(url: string): Promise<Response> {
  const { pathname, search } = new URL(url);
  const prod = await fetch(`https://talmud.dev${pathname}${search}`, {
    headers: { accept: 'application/json' },
  });
  return new Response(prod.body, {
    status: prod.status,
    headers: { 'content-type': prod.headers.get('content-type') ?? 'application/json' },
  });
}

app.get('/api/billing', async (c) => {
  // The Analytics page's spend comes from here. On staging it shows the live
  // site's, like every other number on that page. Staging still keeps its own
  // billing database; `?own=1` reads it.
  if (c.env.APP_ENV === 'staging' && c.req.query('own') !== '1')
    return readFromProduction(c.req.url);
  if (!c.env.BILLING_DB || !c.env.BILLING_APP)
    return c.json({ error: 'Billing ledger unavailable' }, 503);
  const today = new Date().toISOString().slice(0, 10);
  const asked = c.req.query('from') !== undefined || c.req.query('through') !== undefined;
  // Thirty days with today as the last: today and the 29 before it.
  const from =
    c.req.query('from') ?? new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
  const through = c.req.query('through') ?? today;
  if (
    ![from, through].every(
      (d) =>
        /^\d{4}-\d{2}-\d{2}$/.test(d) &&
        Number.isFinite(Date.parse(d)) &&
        new Date(d).toISOString().slice(0, 10) === d,
    ) ||
    from > through ||
    Date.parse(through) - Date.parse(from) > 366 * 86_400_000
  ) {
    return c.json({ error: 'Use valid dates spanning at most 366 days' }, 400);
  }
  // Both readers record into this one database. `?site=tanach` reads Tanach's
  // rows for the analytics page's site switch, the same rows tanach.dev's own
  // /api/billing returns.
  const app = c.req.query('site') === 'tanach' ? 'tanach' : c.env.BILLING_APP;
  // Counted one day at a time and kept: a whole month in one query stops
  // every other use of the billing database while it runs (billing-read.ts).
  // Staging's storage answers a key it lacks with the live site's value, so
  // its own records are counted fresh, with nothing kept or read from KV.
  const kv = c.env.APP_ENV === 'staging' ? undefined : c.env.CACHE;
  if (asked || !kv) return c.json(await spendSummary(c.env.BILLING_DB, kv, app, from, through));
  // The MCP bridge calls this app with no execution context. Then the
  // refresh simply runs on while the bridge's own request is still open.
  const later = (work: Promise<unknown>) => {
    try {
      c.executionCtx.waitUntil(work);
    } catch {
      void work;
    }
  };
  return c.json(await keptSpendSummary(c.env.BILLING_DB, kv, app, from, through, later));
});

/** The public name. Every other hostname on this worker is an alias for it. */
const CANONICAL_HOST = new URL(PUBLIC_ORIGIN).hostname;

/**
 * Send browsers on an alias hostname to the canonical one, path and query
 * intact, so the app has a single public name. francais.talmud.dev arrives with
 * French turned on. See host-redirect.ts for what is exempt and why.
 */
app.use('*', async (c, next) => {
  const to = aliasRedirect(c.req.url, c.req.method, CANONICAL_HOST);
  if (!to) return next();
  return c.redirect(to, 301);
});

// Handle counts before general request logging so this route never creates a caller hash.
app.use('/api/study-event', bodyLimit({ maxSize: 512 }));
app.post('/api/study-event', async (c) => {
  const limit = c.env.STUDY_LIMITER;
  if (limit && !(await limit.limit({ key: c.req.header('cf-connecting-ip') ?? 'unknown' })).success)
    return c.body(null, 429);
  return recordStudyRequest(c.req.raw, c.env.BILLING_DB, 'talmud');
});
// On staging the report shows the live site's counts, like every other number
// on the Analytics page. Staging's own are mostly automated test visits and
// read as wrong. `?own=1` reads them, to check a new counter before release.
app.get('/api/usage/study', (c) =>
  c.env.APP_ENV === 'staging' && c.req.query('own') !== '1'
    ? readFromProduction(c.req.url)
    : studyReportResponse(c.env.BILLING_DB),
);
app.get('/api/usage/study-langs', (c) =>
  c.env.APP_ENV === 'staging' && c.req.query('own') !== '1'
    ? readFromProduction(c.req.url)
    : studyLangReportResponse(c.env.BILLING_DB),
);

// Surface telemetry: which way each /api request came in (a browser on the
// site, the MCP bridge, or a direct API client), written to Analytics Engine
// after the handler runs. No-op without the SURFACE binding.
app.use(
  '/api/*',
  surfaceMiddleware<Bindings>((env) => env.SURFACE),
);

// A per-caller speed limit for direct API clients (not the browser app, not the
// MCP bridge). Starts in `report` mode: it logs who went over and refuses no
// one. API_RATE_LIMIT_MODE=enforce turns on the 429s. A trusted operator is
// never limited.
app.use(
  '/api/*',
  rateLimitMiddleware<Bindings>({
    getLimiter: (env) => env.API_LIMITER,
    getGenerationLimiter: (env) => env.API_GEN_LIMITER,
    getMode: (env) => env.API_RATE_LIMIT_MODE,
    getSink: (env) => env.SURFACE,
    isGeneration: (c) => isGenerationRequest(c.req.method, c.req.url),
    isExempt: (c) => isTrustedRequest(c),
  }),
);

// Read the chapter ledger from the Tanach reader in this environment.
app.get('/api/usage/tanach-cost', (c) => {
  if (!c.env.TANACH) return c.json({ error: 'Tanach costs unavailable' }, 503);
  const target = new URL('/api/usage', c.req.url);
  const site = c.req.header('sec-fetch-site');
  return c.env.TANACH.fetch(target.toString(), { headers: site ? { 'sec-fetch-site': site } : {} });
});

// Staging shows production's numbers. Analytics pages read prod, so staging
// forwards those reads to talmud.dev. Staging's own usage is thin and would
// make every chart look empty.
const PROD_USAGE_READS = /^\/api\/(usage(\/|$)|admin\/(cache-stats|llm-cost)$)/;
app.use('/api/*', async (c, next) => {
  if (c.env.APP_ENV !== 'staging' || c.req.method !== 'GET') return next();
  const { pathname } = new URL(c.req.url);
  if (!PROD_USAGE_READS.test(pathname)) return next();
  return readFromProduction(c.req.url);
});

app.get('/api/health', (c) => c.json({ ok: true }));
registerUsageReportRoutes(app);

// Serve the SPA shell for the bare domain. wrangler's run_worker_first = ["/"]
// routes "/" through the Worker (so the redirect middleware above can see it on
// the legacy host); on the canonical host the middleware falls through to here,
// and we hand "/" back to the asset pipeline. Only "/" is affected — every
// other path keeps its existing behaviour (assets from the CDN, unknown paths
// still 404 through the router, not an SPA catch-all).
app.get('/', async (c) => {
  // An old daf link (/?tractate=Berakhot&page=2a) moves for good to its
  // current address (/daf/Berakhot/2a). Old # links never reach the server;
  // the app moves those itself.
  const moved = legacyPath(new URL(c.req.url));
  if (moved) return c.redirect(moved, 301);
  // A bare visit opens today's Daf Yomi. The redirect is per visitor (their
  // timezone), so it must never be cached.
  const to = await yomiRedirectUrl(c.req.raw);
  if (to)
    return new Response(null, {
      status: 302,
      headers: { location: to, 'cache-control': 'private, no-store' },
    });
  return c.env.ASSETS.fetch(c.req.raw);
});

// A daf page is the same app shell, plus a hint to start fetching that daf's
// text right away (daf-shell.ts). wrangler's run_worker_first lists /daf/* so
// these requests reach the Worker; everything else about the shell is the
// asset pipeline's.
app.get('/daf/*', async (c) => {
  const pathname = new URL(c.req.url).pathname;
  const [shell, saved] = await Promise.all([
    c.env.ASSETS.fetch(new Request(new URL('/', c.req.url))),
    savedShapeFor(c.env, pathname),
  ]);
  if (!shell.ok || !shell.headers.get('content-type')?.includes('text/html')) return shell;
  const headers = new Headers(shell.headers);
  headers.delete('content-length');
  headers.delete('etag');
  let html = withDafPreload(await shell.text(), pathname);
  if (saved) {
    // With SERVER_DAF on and a saved shape, the daf arrives already drawn.
    html = withServerDaf(html, saved, new URL(c.req.url).searchParams.get('lang') ?? 'en');
    allowServerDafScripts(headers, await serverDafScriptHashes());
  }
  return new Response(html, { status: 200, headers });
});

/**
 * Code-mode MCP server (Streamable HTTP) at /mcp. Exposes two tools — `search`
 * and `execute` — built from the curated OpenAPI spec (mcp-openapi.ts). The
 * server itself is the shared `@corpus/core/mcp/code-mode` (tanach mounts the
 * same one): the `execute` tool runs LLM-written code in an isolated sandbox
 * (env.LOADER) whose only outside access is the request bridge, which re-enters
 * this Hono app in-process for any /api/* path. The endpoint is public and gets
 * the untrusted safe subset; a trusted operator can forward an `x-studio-secret`
 * header on their MCP client to unlock the privileged /api/run knobs. The
 * owner reads reader bug reports this way and no other (GET /api/admin/reports,
 * which checks isOwnerViaMcp).
 */
/**
 * The MCP event as the public MCP statistics record it. A connection holding
 * the studio secret can read reader bug reports, and an error its script
 * throws may quote one, so a tool call's error text is replaced. The call
 * still counts as failed, or timed out. Protocol-level errors (version
 * negotiation and the like) never carry script output and are kept as they
 * are, since the statistics classify them by their text.
 */
export function publicMcpEvent(ev: McpEvent, ownerConnection: boolean): McpEvent {
  if (!ownerConnection || !ev.error || ev.method !== 'tools/call') return ev;
  return { ...ev, error: 'error in an owner session (text not recorded)' };
}

app.all('/mcp', async (c) => {
  if (!c.env.LOADER) {
    return c.json({ error: 'MCP unavailable: worker_loaders LOADER binding not configured' }, 503);
  }
  const studioSecret = c.req.header('x-studio-secret');
  const ownerConnection = isTrustedRequest(c);
  const calls = mcpCallLog(TALMUD_OPENAPI);
  return serveCodeModeMcp(c, {
    loader: c.env.LOADER,
    spec: TALMUD_OPENAPI,
    name: 'talmud',
    timeoutMs: MCP_EXECUTE_TIMEOUT_MS,
    calls,
    onEvent: (ev) => {
      c.executionCtx.waitUntil(
        recordMcpEvent(c.env.SURFACE, c.req.raw, publicMcpEvent(ev, ownerConnection)),
      );
      c.executionCtx.waitUntil(recordStudyTool(c.env.BILLING_DB, 'talmud', ev));
    },
    request: apiRequestBridge({
      app,
      // Marks these requests as coming through the MCP (see isOwnerViaMcp).
      env: mcpBridgeEnv(c.env),
      calls,
      waitUntil: (p) => c.executionCtx.waitUntil(p),
      ...(studioSecret ? { headers: { 'x-studio-secret': studioSecret } } : {}),
    }),
  });
});

// --- Admin: LLM diagnostics ----------------------------------------------
// The AI Gateway smoke test and the read-only model config now live in
// ./routes/admin-llm.
registerAdminLlmRoutes(app);

// --- Studio: mark definitions ---------------------------------------------
// The KV-backed mark and enrichment registries are served from
// ./routes/definitions; the mark half registers here.
registerMarkDefRoutes(app);

// Read-only "marks anchored on this daf" for the alignment workbench. For each
// gutter mark kind it returns the ALREADY-CACHED instances (segment anchors) +
// the run metadata (cache_hit / elapsed_ms / cost / recipe_hash) straight off
// the cached RunResult. NO generation, NO cache write, NO LLM spend — an
// uncached mark just reports `cached:false`. Two path params, so it never
// collides with the single-param `/api/marks/:id` definition route above.
// Segment-anchored gutter marks (instances carry startSegIdx/endSegIdx).
function instanceLabel(fields: Record<string, unknown> | undefined): string {
  const f = fields ?? {};
  for (const k of ['title', 'topic', 'theme', 'caption', 'verseRef', 'summary']) {
    const v = f[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
app.get('/api/marks/:tractate/:page', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const lang: ContentLang = parseLang(c.req.query('lang'));
  const marks = [] as unknown[];
  const metaOf = (hit: RunResult | null) =>
    hit
      ? {
          cache_hit: hit.cache_hit,
          elapsed_ms: hit.elapsed_ms,
          model: hit.model,
          recipe_hash: hit.recipe_hash ?? null,
          cost: hit.cost ?? null,
        }
      : null;
  // One loop over the DERIVED alignment-mark list (ALIGN_MARKS, from CODE_MARKS
  // by anchor) — segment, name, AND whole-daf computed marks. Deriving it means
  // a newly added mark can't be silently dropped from the workbench/MCP
  // (geography once was); the coverage test pins it.
  for (const am of ALIGN_MARKS) {
    const def = findCodeMark(am.id);
    if (!def) continue;
    const hit = await readCachedResult(
      c.env,
      keyForMark(def, tractate, page, markKeyLang(def, lang)),
    );
    const parsed = hit?.parsed as { instances?: unknown } | null;
    const base = {
      id: am.id,
      kind: am.kind,
      label: def.label ?? am.id,
      cached: !!hit,
      meta: metaOf(hit),
    };
    if (am.anchorBy === 'segment') {
      const raw = Array.isArray(parsed?.instances) ? (parsed!.instances as RawInstance[]) : [];
      const instances = raw
        .filter((i) => typeof i.startSegIdx === 'number' && typeof i.endSegIdx === 'number')
        .map((i) => ({
          startSegIdx: i.startSegIdx as number,
          endSegIdx: i.endSegIdx as number,
          label: instanceLabel(i.fields),
        }));
      marks.push({ ...base, anchorBy: 'segment', instances });
    } else if (am.anchorBy === 'name') {
      const raw = Array.isArray(parsed?.instances)
        ? (parsed!.instances as { excerpt?: unknown; fields?: Record<string, unknown> }[])
        : [];
      const instances = raw
        .map((i) => ({
          name: str(i.fields?.name),
          nameHe: str(i.fields?.nameHe),
          generation: str(i.fields?.generation),
          excerpt: str(i.excerpt),
        }))
        .filter((x) => x.nameHe || x.name);
      marks.push({ ...base, anchorBy: 'name', instances });
    } else {
      // whole-daf: a computed daf-level mark (geography, daf-background, tidbit,
      // biyun, argument-overview). No span/name instances — the workbench
      // anchors it to the whole spine.
      marks.push({ ...base, anchorBy: 'whole-daf', instances: [] });
    }
  }
  return c.json({ tractate, page, lang, marks });
});

// Observation surface for the post-LLM check layer. Re-runs each daf-level
// mark's declared checks against its ALREADY-CACHED (anchored) output — no LLM
// call, no cache write — so the dev panel can show which soft/observe-only
// checks (anchor-verbatim, partition-clean, …) are firing on real content
// before any of them is promoted to a hard, cache-gating check. Marks only:
// they have one cache entry per daf; instance-scoped enrichment checks
// (edge-integrity, rabbi-evidence) aren't enumerable without their instances.
app.get('/api/checks/:tractate/:page', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const lang: ContentLang = parseLang(c.req.query('lang'));
  const marks = CODE_MARKS.filter((m) => (m.passes?.length ?? 0) > 0);
  if (marks.length === 0) return c.json({ tractate, page, results: [], total_issues: 0 });

  const slice = await getGemaraSlice(c.env, tractate, page, false);
  const results: { mark_id: string; cached: boolean; issues: unknown[] }[] = [];
  let total = 0;
  for (const def of marks) {
    const hit = await readCachedResult(
      c.env,
      keyForMark(def, tractate, page, markKeyLang(def, lang)),
    );
    if (!hit || hit.parsed == null) {
      results.push({ mark_id: def.id, cached: false, issues: [] });
      continue;
    }
    // Clone so the idempotent transform re-runs don't mutate the cached object.
    const { issues } = await runPasses(def.passes ?? [], structuredClone(hit.parsed), {
      tractate,
      page,
      segmentsHe: slice.segments_he,
      defId: def.id,
      lang,
    });
    total += issues.length;
    results.push({ mark_id: def.id, cached: true, issues });
  }
  return c.json({ tractate, page, total_issues: total, results });
});

// --- Section typing (P1/P2): deterministic TypeProfile composition ----------
// Read-only over CACHED marks (no LLM, no cache write). For each argument
// section on the daf, intersect the content overlays (halacha/aggadata/pesukim)
// + the dialectical base (argument-move) and emit a TypeProfile: which layers
// claim the section, the dominant `primary` content dimension (pure-dialectic
// when no overlay materially covers it), `register` (mishnah/gemara — the
// textual axis orthogonal to primary, from the cached mishnah-in-talmud ranges),
// and `isDispute` (the section's cached argument.voices graph has an `opposes`
// edge AND the section has a named move-speaker — see `hasNamedSpeaker`, the
// anti-hallucination guard). This is the
// observation/validation surface for
// section typing — it shows, on real content, that e.g. the Ashmedai story is
// narrative-primary (not a voice dispute). Gating + new enrichments build on it.
type RawInstance = { startSegIdx?: unknown; endSegIdx?: unknown; fields?: Record<string, unknown> };
/** The JSON output schema a mark's LLM extractor declares (computed extractors have none). */
const markOutputSchema = (def: { extractor: unknown }): unknown =>
  (def.extractor as { output_schema?: unknown } | null)?.output_schema;
/** The JSON output schema an enrichment declares. Code-defined enrichments
 *  (makeEnrichment) keep it under `extractor.output_schema`; the registry's
 *  projected copies (loadEnrichmentDef) lift it to the top level. Read both,
 *  or validation silently skips half the producers. */
const enrichOutputSchema = (def: unknown): unknown => {
  const d = def as { output_schema?: unknown; extractor?: { output_schema?: unknown } } | null;
  return d?.output_schema ?? d?.extractor?.output_schema;
};
async function readMarkInstances(
  env: Bindings,
  markId: string,
  tractate: string,
  page: string,
  lang: ContentLang = 'en',
): Promise<RawInstance[]> {
  const def = findCodeMark(markId);
  if (!def) return [];
  const hit = await readCachedResult(env, keyForMark(def, tractate, page, markKeyLang(def, lang)));
  // A mark whose cached output lost its shape reads as empty here (and as
  // cold in daf-view), so nothing builds on junk instances.
  if (hit && !outputMatchesShallow(markOutputSchema(def), hit.parsed)) return [];
  const parsed = hit?.parsed as { instances?: unknown } | null;
  return Array.isArray(parsed?.instances) ? (parsed!.instances as RawInstance[]) : [];
}
function toLayerInstances(layer: LayerId, insts: RawInstance[]): LayerInstance[] {
  const out: LayerInstance[] = [];
  insts.forEach((i, idx) => {
    if (typeof i.startSegIdx !== 'number' || typeof i.endSegIdx !== 'number') return;
    const f = i.fields ?? {};
    const id =
      (typeof f.title === 'string' && f.title) ||
      (typeof f.topic === 'string' && f.topic) ||
      (typeof f.theme === 'string' && f.theme) ||
      (typeof f.excerpt === 'string' && f.excerpt) ||
      String(idx);
    out.push({ layer, instanceId: id, startSegIdx: i.startSegIdx, endSegIdx: i.endSegIdx });
  });
  return out;
}
async function buildDafTypeProfiles(
  env: Bindings,
  tractate: string,
  page: string,
): Promise<(TypeProfile & { title?: string })[]> {
  const sections = await readMarkInstances(env, 'argument', tractate, page);
  const moves = await readMarkInstances(env, 'argument-move', tractate, page);
  const overlays: LayerInstance[] = [
    ...toLayerInstances('aggadata', await readMarkInstances(env, 'aggadata', tractate, page)),
    ...toLayerInstances('halacha', await readMarkInstances(env, 'halacha', tractate, page)),
    ...toLayerInstances('pesukim', await readMarkInstances(env, 'pesukim', tractate, page)),
    ...toLayerInstances('argument-move', moves),
  ];
  // Deterministic register axis: which segments are mishnah-in-talmud (cached
  // Sefaria /api/related anchors). A section whose majority falls here is
  // `register: mishnah`, else `gemara`.
  const mishnaBundle = await getMishnaBundleCached(env.CACHE, tractate, page);
  const mishnaSegs = new Set<number>();
  for (const m of mishnaBundle)
    for (let s = m.anchorStartSeg; s <= m.anchorEndSeg; s++) mishnaSegs.add(s);
  const voicesDef = findCodeEnrichment('argument.voices');
  const profiles: (TypeProfile & { title?: string })[] = [];
  for (const sec of sections) {
    if (typeof sec.startSegIdx !== 'number' || typeof sec.endSegIdx !== 'number') continue;
    const unit: UnitRange = {
      tractate,
      page,
      startSegIdx: sec.startSegIdx,
      endSegIdx: sec.endSegIdx,
    };
    let voices: { edges?: { kind?: string }[] } | null = null;
    if (voicesDef) {
      const iid = await instanceIdOf(sec);
      const vhit = await readCachedResult(
        env,
        keyForEnrichment(voicesDef, iid, { tractate, page }),
      );
      voices = (vhit?.parsed as { edges?: { kind?: string }[] }) ?? null;
    }
    // When the move mark isn't cached yet (`moves` empty), we can't tell named
    // from anonymous — pass `undefined` so composeTypeProfile stays permissive
    // (unknown → not suppressed) rather than mislabel a cold daf's real dispute
    // as anonymous. Only with moves actually loaded does an empty section mean
    // "no named speaker".
    const hasNamedSpeaker =
      moves.length > 0 ? sectionHasNamedSpeaker(moves, sec.startSegIdx, sec.endSegIdx) : undefined;
    profiles.push({
      ...composeTypeProfile(unit, overlays, { voices, mishnaSegs, hasNamedSpeaker }),
      title: typeof sec.fields?.title === 'string' ? sec.fields.title : undefined,
    });
  }
  return profiles;
}
app.get('/api/type-profiles/:tractate/:page', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const profiles = await buildDafTypeProfiles(c.env, tractate, page);
  // Structural markers (Hadran / perek boundaries) — deterministic from the
  // gemara text, so a daf straddling two perakim renders a divider + downstream
  // summaries can split rather than conflate.
  const slice = await getGemaraSlice(c.env, tractate, page, false);
  const markers = findMarkers(slice.segments_he);
  return c.json({ tractate, page, count: profiles.length, profiles, markers });
});

// Cross-daf bridge (sugya map): does this daf's closing discussion continue into
// the next amud? Deterministic Hadran short-circuit (perek boundary → no), else
// a cheap Flash judgement over the two boundary sections. Cached by daf.
async function computeDafBridge(env: Bindings, tractate: string, page: string): Promise<DafBridge> {
  const from = { tractate, page };
  const nextPage = adjacentAmud(tractate, page, 1);
  if (!nextPage) return edgeOfTractateBridge(from);
  const to = { tractate, page: nextPage };
  const cache = env.CACHE;
  const key = keyForBridge(tractate, page);
  if (cache) {
    const hit = await kvGetJSONAs<DafBridge>(cache, key, dafBridgeShape);
    if (hit) return hit;
  }

  // Deterministic: a Hadran in the daf's final segment(s) closes the perek.
  const slice = await getGemaraSlice(env, tractate, page, false);
  const hadran = findHadranSegments(slice.segments_he);
  const endsWithHadran =
    hadran.length > 0 && hadran[hadran.length - 1] >= slice.segments_he.length - 2;
  let bridge = hadranBridge(from, to, endsWithHadran);

  if (!bridge) {
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    const numSeg = (i: RawInstance) => (typeof i.startSegIdx === 'number' ? i.startSegIdx : -1);
    const prev = (await readMarkInstances(env, 'argument', tractate, page)).filter(
      (i) => numSeg(i) >= 0,
    );
    const next = (await readMarkInstances(env, 'argument', tractate, nextPage)).filter(
      (i) => numSeg(i) >= 0,
    );
    const prevLast = prev.length ? prev.reduce((a, b) => (numSeg(b) > numSeg(a) ? b : a)) : null;
    const nextFirst = next.length ? next.reduce((a, b) => (numSeg(b) < numSeg(a) ? b : a)) : null;
    if (!prevLast || !nextFirst) {
      bridge = {
        from,
        to,
        continues: false,
        kind: 'new-topic',
        via: 'no-data',
        note: 'argument sections not warmed for both dapim',
      };
    } else {
      const prevSec: BridgeSection = {
        title: str(prevLast.fields?.title),
        summary: str(prevLast.fields?.summary),
        excerpt: str(prevLast.fields?.endExcerpt) || str(prevLast.fields?.excerpt),
      };
      const nextSec: BridgeSection = {
        title: str(nextFirst.fields?.title),
        summary: str(nextFirst.fields?.summary),
        excerpt: str(nextFirst.fields?.excerpt),
      };
      const attribution: CostAttribution = {
        kind: 'bridge',
        producerId: 'argument-overview.bridge',
        tractate,
        page,
      };
      // Jev first: the bridge is one yes/no, so it is a single Noul (bridge.ts).
      // Falls through to the DeepSeek prompt when the key is unset or the call
      // fails; a budget pause skips straight to the no-data verdict.
      let judged: DafBridge | null = null;
      let paused = false;
      if (env.TYPESAFE_API_KEY) {
        try {
          const req = buildBridgeJevRequest(prevSec, nextSec);
          const res = await runJev(env, { ...req, tag: 'argument-overview.bridge', attribution });
          judged = jevBridge(from, to, res.answers.continues.noul);
        } catch (err) {
          paused = isBudgetPaused(err);
          if (!paused)
            console.warn(
              `[argument-overview.bridge] jev failed, falling back to LLM: ${String((err as Error)?.message ?? err).slice(0, 200)}`,
            );
        }
      }
      if (!judged && !paused) {
        try {
          const res = await runLLM(env, {
            model: 'openrouter/deepseek/deepseek-v4.1-flash-1214' as LLMModelId,
            messages: [
              {
                role: 'system',
                content:
                  'You are a Talmud scholar judging whether a sugya continues across a daf boundary.',
              },
              { role: 'user', content: buildBridgePrompt(prevSec, nextSec) },
            ],
            max_tokens: 1500,
            temperature: 0.2,
            response_format: { type: 'json_schema', json_schema: ARGUMENT_BRIDGE_OUTPUT_SCHEMA },
            thinking: false,
            tag: 'argument-overview.bridge',
            attribution,
          });
          let verdict: { continues?: unknown; note?: unknown } = {};
          try {
            verdict = parseModelJson(res.content) as typeof verdict;
          } catch {
            /* fall through */
          }
          judged = llmBridge(from, to, verdict);
        } catch {
          /* no-data below */
        }
      }
      bridge = judged ?? {
        from,
        to,
        continues: false,
        kind: 'new-topic',
        via: 'no-data',
        note: 'bridge LLM unavailable',
      };
    }
  }
  // Don't pin a no-data verdict — it should retry once the dafim are warmed / budget frees.
  if (cache && bridge.via !== 'no-data') await cache.put(key, JSON.stringify(bridge));
  return bridge;
}
// The Shas-wide sage identity index for one page (sage-index.ts): every
// indexed mention with the person it resolved to and the probability, at
// statement grain. Read-only, from the bundled static file; an empty list
// means the tractate has no index or the page has no indexed mention.
app.route('/api/sage-graph', sageGraph);
app.route('/api/yerushalmi', yerushalmiRoutes);
app.route('/api/yerushalmi-daf', yerushalmiDafRoutes);

app.get('/api/sage-index/:tractate/:page', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const rows = await sageIndexForPage(
    c.env.ASSETS,
    tractate,
    page,
    c.env.PUBLIC_ORIGIN ?? new URL(c.req.url).origin,
  );
  return c.json({
    tractate,
    page,
    mentions: rows.map((r) => ({ ...r, canonical: slugToName(r.slug) })),
  });
});

app.get('/api/bridge/:tractate/:page', async (c) => {
  const bridge = await computeDafBridge(c.env, c.req.param('tractate'), c.req.param('page'));
  // Surface the continuity as a first-class Link (relation 'continues') when the
  // sugya carries into the next daf — additive, so existing readers of the
  // boolean `continues` are unaffected, and a continuous-spine view can stitch
  // dapim from `link.targets` instead of re-deriving the next daf itself.
  // Computed (not stored on the cached DafBridge), so it needs no cache bump.
  const link = bridge.continues ? continuationLink(bridge.to) : null;
  return c.json({ ...bridge, link });
});

// The tractate-spine neighborhood of a daf (framework step 6): the adjacent
// windows + whether the sugya flows across each boundary, assembled from the
// two cached cross-daf bridges (this→next and prev→this). One read replaces the
// client overview's bespoke pair of /api/bridge fetches; `dafSpine` keeps the
// forward continuity in the shared Link vocabulary. Best-effort per bridge: a
// cold/failed compute reads as "no continuation" rather than failing.
app.get('/api/spine/:tractate/:page', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const prev = adjacentAmud(tractate, page, -1);
  const next = adjacentAmud(tractate, page, 1);
  // Both bridges in parallel (this→next and prev→this), each best-effort.
  const [thisBridge, prevBridge] = await Promise.all([
    computeDafBridge(c.env, tractate, page).catch(() => null),
    prev ? computeDafBridge(c.env, tractate, prev).catch(() => null) : Promise.resolve(null),
  ]);
  return c.json(
    dafSpine(
      { tractate, page },
      { prev, next, fromPrev: !!prevBridge?.continues, toNext: !!thisBridge?.continues },
    ),
  );
});

// Read the cached argument-overview.flow connections (section-index edges).
// Empty when the daf hasn't been warmed — best-effort, never throws.
async function readFlowConnections(
  env: Bindings,
  tractate: string,
  page: string,
): Promise<FlowEdge[]> {
  try {
    const def = await loadEnrichmentDef(env, 'argument-overview.flow');
    if (!def) return [];
    const iid = await instanceIdOf({ fields: {} });
    const hit = await readCachedResult(env, keyForEnrichment(def, iid, { tractate, page }));
    const conns = (hit?.parsed as { connections?: unknown } | null)?.connections;
    if (!Array.isArray(conns)) return [];
    return (conns as Array<Record<string, unknown>>)
      .filter(
        (c) => typeof c.from === 'number' && typeof c.to === 'number' && typeof c.kind === 'string',
      )
      .map((c) => ({ from: c.from as number, to: c.to as number, kind: c.kind as string }));
  } catch {
    return [];
  }
}

// --- Halacha: derivation + source texts -----------------------------------
// Both now live in ./routes/halacha.
registerHalachaRoutes(app);

// The unified link layer for a daf: tractate-continuity (bridge), citations
// (context refs), and the argument flow graph, all in one Link vocabulary. The
// first real CONSUMER of src/lib/context/link.ts — assembled by the pure
// `dafLinks`. Best-effort per source: a cold/failed source contributes nothing
// rather than failing the whole response.
async function readDafLinksData(
  env: Bindings,
  tractate: string,
  page: string,
  cachedBridge = false,
) {
  const daf = { tractate, page };

  // Argument sections, read once: their ranges place Revach refs (so 'cites'
  // links get a real segment source, not whole-daf), and their startSegIdx (in
  // reading order) resolves a flow edge's section index to a coordinate.
  const sectionInstances = await readMarkInstances(env, 'argument', tractate, page).catch(() => []);
  const sections = sectionInstances
    .filter((i) => typeof i.startSegIdx === 'number' && typeof i.endSegIdx === 'number')
    .map((i) => ({
      startSegIdx: i.startSegIdx as number,
      endSegIdx: i.endSegIdx as number,
      title: typeof i.fields?.title === 'string' ? i.fields.title : undefined,
      summary: typeof i.fields?.summary === 'string' ? i.fields.summary : undefined,
    }));
  const sectionStartSegs = sections.map((s) => s.startSegIdx).sort((a, b) => a - b);

  const bridge = cachedBridge
    ? await readCachedBridge(env, tractate, page).catch(() => null)
    : await computeDafBridge(env, tractate, page).catch(() => null);
  const items = await collectContext(env, tractate, page, { sections }).catch(() => []);
  const flowEdges = await readFlowConnections(env, tractate, page);
  // Commentary spines: best-effort (cached 30d). A cold/failed fetch contributes
  // nothing rather than failing the response — same contract as the others.
  const commentary = await fetchCommentaryWorks(env, tractate, page).catch(() => null);
  const commentaryWorks = commentary && !('error' in commentary) ? commentary.works : [];
  // Talmud↔Talmud parallels (Mesorat HaShas): deterministic, from Sefaria's
  // apparatus. Fetch-on-miss + cache, like the other source bundles above.
  const talmudParallels = await getTalmudParallelsCached(env.CACHE, tractate, page).catch(() => []);
  // Jerusalem Talmud parallels (cross-corpus): the `yerushalmi` mark's
  // shared-mishnah bundle, projected into 'parallels' links. Fetch-on-miss.
  const yerushalmi = await getYerushalmiCached(env.CACHE, tractate, page).catch(() => []);
  // Pesukim: scriptural citations on the daf (the `pesukim` mark) → 'cites'
  // links INTO the Tanach spine, sourced at the segment that cites each verse.
  const pesukimInstances = await readMarkInstances(env, 'pesukim', tractate, page).catch(() => []);
  const pesukim = pesukimInstances
    .filter((i) => typeof i.fields?.verseRef === 'string')
    .map((i) => ({
      verseRef: i.fields?.verseRef as string,
      startSegIdx: typeof i.startSegIdx === 'number' ? i.startSegIdx : undefined,
    }));
  // Halacha codifiers: the grounded Sefaria bundle (canonical), flattened to
  // 'codifies' links INTO the code spines. Fetch-on-miss + cache.
  const halachaBundle = await getHalachaRefsCached(env.CACHE, tractate, page).catch(() => null);
  const halacha = halachaBundle
    ? Object.values(halachaBundle)
        .flat()
        .map((s) => ({ ref: s.ref, segStart: s.segStart }))
    : [];

  const links = dafLinks(daf, {
    continuesTo: bridge?.continues ? bridge.to : null,
    items,
    flowEdges,
    sectionStartSegs,
    commentaryWorks,
    talmudParallels,
    yerushalmi,
    pesukim,
    halacha,
  });
  // Per-section exit marks: the section-grained projection the reader places as
  // markers on each argument-map node. Keyed by section start seg so the client
  // joins regardless of node order. Additive — `links` is unchanged.
  const exits = sectionExits(sectionStartSegs, links);
  const sectionExitsByStart: Record<number, SectionExit[]> = {};
  sectionStartSegs.forEach((start, i) => {
    if (exits[i].length) sectionExitsByStart[start] = exits[i];
  });
  return { tractate, page, count: links.length, links, sectionExits: sectionExitsByStart };
}

app.get('/api/links/:tractate/:page', async (c) =>
  c.json(
    await readDafLinksData(
      c.env,
      c.req.param('tractate'),
      c.req.param('page'),
      c.req.query('cached') === '1',
    ),
  ),
);

/** Producer nodes over the LIVE registry (KV-over-code via listProducers), so
 *  cascades and dependents reflect Studio-defined or KV-overridden producers,
 *  not just the code defs. Falls back to the code registry on a KV failure. */
async function liveProducerNodes(env: Bindings) {
  try {
    const producers = await listProducers(env);
    return producerNodesFrom(
      producers.map((p) => ({ id: p.id, dependencies: rawDependenciesOf(p) })),
    );
  } catch (err) {
    console.error('[dep-graph] live registry read failed; using code defs:', err);
    return producerNodesFrom([...CODE_MARKS, ...CODE_ENRICHMENTS]);
  }
}

// Reverse-dependency index over the producer graph: "if `id` (a producer or a
// source input like 'gemara') changes, what must re-warm?" Computes the cascade
// that is otherwise reasoned about by hand when bumping a cache_version — e.g.
// bumping argument.background returns argument.synthesis (which depends on it)
// and everything downstream. Read-only over the LIVE registry (KV wins).
app.get('/api/dependents/:id', async (c) => {
  const id = c.req.param('id');
  const nodes = await liveProducerNodes(c.env);
  const rev = reverseDependencyIndex(nodes);
  const direct = [...(rev.get(id) ?? [])].sort();
  const transitive = [...transitiveDependents(rev, id)].sort();
  return c.json({ id, direct, transitive, count: transitive.length });
});

// Spine coverage — "which pieces of a whole tractate have been computed yet?"
// A read-only exploration map over the global spine: enumerates every daf of the
// tractate and, by listing KV keys, reports which producers already have a cached
// piece for each. Computes nothing, mutates nothing. Powers the #spine page.
app.get('/api/spine-coverage/:tractate', async (c) => {
  const tractate = c.req.param('tractate');
  if (!isKnownTractate(tractate)) {
    return c.json({ error: `unknown tractate: ${tractate}` }, 404);
  }
  if (!c.env.CACHE) {
    return c.json({ error: 'no CACHE binding in this environment' }, 503);
  }
  const report = await computeCoverage(c.env.CACHE, tractate);
  return c.json(report);
});

// Read-only continuity verdict for a daf, or null if not yet computed. Unlike
// computeDafBridge (which falls through to an LLM call on a cold cache), this
// NEVER triggers compute — the spine aggregator reads across a whole tractate
// and must not fan out 100+ LLM calls / spend. A cold bridge just leaves a gap
// in the backbone, which fills in as bridges get warmed.
async function readCachedBridge(
  env: Bindings,
  tractate: string,
  page: string,
): Promise<DafBridge | null> {
  const key = keyForBridge(tractate, page);
  return (await kvGetJSONAs<DafBridge>(env.CACHE, key, dafBridgeShape)) ?? null;
}

// Read-only cross-daf flow for a daf (the section-level edges into the next
// daf), or null if not yet computed. Like readCachedBridge: never triggers the
// LLM — the tractate sweep only reads what has already been computed.
async function readCachedCrossFlow(
  env: Bindings,
  tractate: string,
  page: string,
): Promise<CrossFlow | null> {
  const key = keyForCrossFlow(tractate, page);
  return (await kvGetJSONAs<CrossFlow>(env.CACHE, key, crossFlowShape)) ?? null;
}

// Argument sections of a daf in reading order, with the parallel startSegIdx
// list (so a section index resolves to a coordinate). Read-only.
async function readSortedSections(
  env: Bindings,
  tractate: string,
  page: string,
): Promise<{ startSegs: number[]; sections: CrossFlowSection[] }> {
  const insts = await readMarkInstances(env, 'argument', tractate, page).catch(() => []);
  const rows = insts
    .filter((i) => typeof i.startSegIdx === 'number')
    .map((i) => ({
      start: i.startSegIdx as number,
      title: typeof i.fields?.title === 'string' ? i.fields.title : undefined,
      summary: typeof i.fields?.summary === 'string' ? i.fields.summary : undefined,
    }))
    .sort((a, b) => a.start - b.start);
  return {
    startSegs: rows.map((r) => r.start),
    sections: rows.map((r) => ({ title: r.title, summary: r.summary })),
  };
}

// Each argument section's rabbis, in reading order — sourced from the per-section
// argument.voices enrichment (the only piece that ties a rabbi to a SECTION),
// then RESOLVED registry-first with relational homonym disambiguation
// (resolveRabbiSlug). A voice is kept ONLY if it resolves to a real rabbi: this
// drops anonymous/collective labels ("Stam", "Western sages", "First answer")
// AND ambiguous homonyms we can't pin from the daf's cast (e.g. which Rav
// Kahana), and unifies spelling variants onto one canonical slug so tracing is
// exact. The chip shows the registry's canonical name. Read-only; cold → [].
interface SectionRabbi {
  slug: string;
  name: string;
}
// ---------------------------------------------------------------------------
// Learned adjacency for the rabbi resolver. Gated by LEARNED_ADJACENCY='1';
// loads rabbi-voice-graph:v1 at most once per TTL per isolate (negative
// results cached too — a missing blob costs one KV read per TTL, not per
// grounding). The resolver falls back to curated-only behaviour whenever the
// adjacency isn't loaded.
let learnedAdjacencyCheckedAt = 0;
let learnedAdjacencyLoad: Promise<void> | null = null;
const LEARNED_ADJACENCY_TTL_MS = 10 * 60 * 1000;

async function ensureLearnedAdjacency(env: Bindings): Promise<void> {
  if (env.LEARNED_ADJACENCY !== '1' || !env.CACHE) {
    // Gate off (or no KV): resolution must be curated-only, even in a reused
    // isolate that loaded an adjacency before a rollback.
    setLearnedAdjacency(null);
    return;
  }
  const now = Date.now();
  if (now - learnedAdjacencyCheckedAt < LEARNED_ADJACENCY_TTL_MS) return;
  // Single-flight: concurrent cold requests await the SAME load instead of
  // racing past a pre-stamped timestamp with no adjacency installed.
  if (!learnedAdjacencyLoad) {
    const cache = env.CACHE;
    learnedAdjacencyLoad = (async () => {
      try {
        const graphKey = keyForRabbiVoiceGraph();
        const raw = await cache.get(graphKey);
        if (!raw) {
          setLearnedAdjacency(null); // blob deleted => back to curated-only
          return;
        }
        // A blob we cannot read is NOT treated as an absent one: keeping the
        // last-good adjacency is better than dropping every learned edge until
        // the next rebuild.
        const blob = parseJSONAs<VoiceGraphBlob>(raw, voiceGraphBlobShape, graphKey);
        if (!blob) {
          console.warn('[learned-adjacency] malformed rabbi-voice-graph blob; keeping last-good');
          return;
        }
        const adj = buildLearnedAdjacency(blob.edges);
        setLearnedAdjacency(adj);
        console.log(`[learned-adjacency] loaded: ${adj.size} rabbis (builtAt=${blob.builtAt})`);
      } catch (e) {
        console.warn('[learned-adjacency] load failed; keeping last-good:', e);
      } finally {
        learnedAdjacencyCheckedAt = Date.now();
        learnedAdjacencyLoad = null;
      }
    })();
  }
  await learnedAdjacencyLoad;
}

async function readSectionRabbis(
  env: Bindings,
  tractate: string,
  page: string,
): Promise<{ start: number; title: string; rabbis: SectionRabbi[] }[]> {
  await ensureLearnedAdjacency(env);
  const insts = await readMarkInstances(env, 'argument', tractate, page).catch(() => []);
  const voicesDef = findCodeEnrichment('argument.voices');
  // The daf's full rabbi cast (from the rabbi mark): names supply the relational
  // CONTEXT for homonym disambiguation (the Rav Kahana next to Rav resolves to
  // the Kahana whose registry edges include Rav), and each carries a generation
  // hint used only as a last-resort tiebreaker.
  const coRabbis: string[] = [];
  const genHint = new Map<string, { nameHe?: string; generation?: string }>();
  for (const ri of await readMarkInstances(env, 'rabbi', tractate, page).catch(() => [])) {
    const f = ri.fields ?? {};
    const nm = typeof f.name === 'string' ? f.name.trim() : '';
    if (!nm) continue;
    if (!coRabbis.includes(nm)) coRabbis.push(nm);
    const key = nm.toLowerCase();
    if (!genHint.has(key))
      genHint.set(key, {
        nameHe: typeof f.nameHe === 'string' ? f.nameHe : undefined,
        generation: typeof f.generation === 'string' ? f.generation : undefined,
      });
  }
  const rows: { start: number; title: string; rabbis: SectionRabbi[] }[] = [];
  for (const inst of insts) {
    if (typeof inst.startSegIdx !== 'number') continue;
    const rabbis: SectionRabbi[] = [];
    if (voicesDef) {
      const iid = await instanceIdOf(inst);
      const vhit = await readCachedResult(
        env,
        keyForEnrichment(voicesDef, iid, { tractate, page }),
      );
      const voices = (vhit?.parsed as { voices?: { name?: unknown; nameHe?: unknown }[] } | null)
        ?.voices;
      if (Array.isArray(voices)) {
        // Same registry-first + relational resolver as the direct rabbi mark,
        // with the daf's cast as relational context (groundRabbiNames). A voice
        // is kept only if it resolves; the chip shows the canonical name.
        const items = voices
          .map((v) => ({
            name: typeof v.name === 'string' ? v.name.trim() : '',
            he: typeof v.nameHe === 'string' ? v.nameHe : undefined,
          }))
          .filter((v) => v.name)
          .map((v) => ({
            name: v.name,
            nameHe: v.he ?? genHint.get(v.name.toLowerCase())?.nameHe,
            generation: genHint.get(v.name.toLowerCase())?.generation,
          }));
        const seen = new Set<string>();
        for (const g of groundRabbiNames(items, coRabbis)) {
          if (!g.slug || seen.has(g.slug)) continue; // drop unresolved/ambiguous + dupes
          seen.add(g.slug);
          rabbis.push({ slug: g.slug, name: g.canonical ?? g.name });
        }
      }
    }
    rows.push({
      start: inst.startSegIdx as number,
      title: typeof inst.fields?.title === 'string' ? inst.fields.title : '',
      rabbis,
    });
  }
  return rows.sort((a, b) => a.start - b.start);
}

// Cross-daf argument flow producer: the section-level, relation-typed successor
// to the boolean bridge (Stage 1 of the global spine). Bespoke (two-daf input
// doesn't fit the single-daf dependency model — same reason computeDafBridge is
// bespoke); should converge with the bridge into a cross-daf-aware registry
// producer later. Budget-gated at the runLLM chokepoint; precision over recall.
async function computeCrossFlow(env: Bindings, tractate: string, page: string): Promise<CrossFlow> {
  const from = { tractate, page };
  const nextPage = adjacentAmud(tractate, page, 1);
  if (!nextPage) return { from, to: null, edges: [], via: 'edge-of-tractate' };
  const to = { tractate, page: nextPage };
  const key = keyForCrossFlow(tractate, page);
  const hit = await kvGetJSONAs<CrossFlow>(env.CACHE, key, crossFlowShape);
  if (hit) return hit;

  const a = await readSortedSections(env, tractate, page);
  const b = await readSortedSections(env, tractate, nextPage);
  if (a.sections.length === 0 || b.sections.length === 0) {
    return { from, to, edges: [], via: 'no-data' }; // don't pin — retry once both dapim are warmed
  }

  let via: CrossFlow['via'] = 'llm';
  let edges: CrossFlowEdge[] = [];
  try {
    const res = await runLLM(env, {
      model: 'openrouter/deepseek/deepseek-v4.1-flash-1214' as LLMModelId,
      messages: [
        {
          role: 'system',
          content:
            'You are a Talmud scholar mapping how the argument of one daf connects to the next. Precision over recall: most section pairs have no edge.',
        },
        { role: 'user', content: buildCrossFlowPrompt(from, to, a.sections, b.sections) },
      ],
      max_tokens: 1500,
      temperature: 0.2,
      response_format: { type: 'json_schema', json_schema: ARGUMENT_CROSS_FLOW_OUTPUT_SCHEMA },
      thinking: false,
      tag: 'argument-overview.cross-flow',
      attribution: {
        kind: 'cross-flow',
        producerId: 'argument-overview.cross-flow',
        tractate,
        page,
      },
    });
    let parsed: unknown = {};
    try {
      parsed = parseModelJson(res.content);
    } catch {
      /* leave empty */
    }
    edges = parseCrossFlowEdges(parsed, a.sections.length, b.sections.length);
  } catch {
    via = 'no-data';
  }
  const result: CrossFlow = { from, to, edges, via };
  if (env.CACHE && via !== 'no-data') await env.CACHE.put(key, JSON.stringify(result));
  return result;
}

// Connect ONE daf boundary (page -> next daf): compute + pin BOTH the
// daf-continuity bridge and the section-level cross-flow. Both compute fns are
// cache-respecting and never pin a no-data verdict, so this is idempotent and
// self-healing — a boundary whose two dapim aren't both warm yet stays unpinned
// and retries on a later call. The single shared step behind the read-triggered
// deep warm (deepWarmDaf) and the cron connect sweep (runConnectSweep), so the
// cross-daf layer fills in the same way the within-daf flow already does.
// Budget-gated at the runLLM chokepoint; best-effort (a failure connects
// nothing rather than throwing).
async function connectBoundary(
  env: Bindings,
  tractate: string,
  page: string,
): Promise<{ bridge: boolean; cross: boolean }> {
  let bridge = false;
  let cross = false;
  try {
    const b = await computeDafBridge(env, tractate, page);
    bridge = b.via !== 'no-data';
  } catch {
    /* best-effort */
  }
  try {
    const cf = await computeCrossFlow(env, tractate, page);
    cross = cf.via === 'llm'; // 'llm' = computed/cached; 'no-data'/'edge-of-tractate' = not linked
  } catch {
    /* best-effort */
  }
  return { bridge, cross };
}

// Completeness backstop for the cross-daf layer: walk every daf boundary across
// Shas and CONNECT (bridge + cross-flow) any where both dapim are already warm
// but the link is still cold. Connect-ONLY — it never warms the underlying
// argument marks (that happens on read / deep-warm); it just links what is
// already linkable, so a tick is mostly cheap KV existence checks plus a couple
// of flash LLM calls per genuinely-new boundary. Cursor-driven and PERPETUAL: a
// full pass wraps back to the start rather than latching done, so boundaries
// whose dapim warm up *after* a pass (or that failed on a budget cap / transient
// error) are picked up on the next lap. Once everything is connected, each tick
// is pure cheap skips. Best-effort per boundary.
const CONNECT_CURSOR_KEY = 'connect-cursor:v1';
const CONNECT_BATCH = 16; // boundaries examined per tick (most are cheap skips)
interface ConnectCursor {
  tractateIdx: number;
  amudIdx: number;
  connected: number;
}

/**
 * The two Shas-wide sweeps in this file checkpoint the same pair of indices
 * (the running totals beside them are re-defaulted by the caller, so they are
 * not required). A cursor that fails restarts the sweep from the beginning,
 * which is what a missing cursor already does.
 */
const sweepCursorShape = z.looseObject({ tractateIdx: z.number(), amudIdx: z.number() });

/** A value this file stores and later hands straight back to a caller: nothing
 *  reads into it, so all the gate can usefully say is "an object". */
const storedObjectShape = z.looseObject({});

async function runConnectSweep(env: Bindings): Promise<void> {
  const cache = env.CACHE;
  if (!cache) return;
  const tractates = Object.keys(TRACTATE_END_AMUD);
  if (tractates.length === 0) return;
  const cur: ConnectCursor = parseJSONAs<ConnectCursor>(
    await cache.get(CONNECT_CURSOR_KEY),
    sweepCursorShape,
    CONNECT_CURSOR_KEY,
  ) ?? { tractateIdx: 0, amudIdx: 0, connected: 0 };
  let { tractateIdx, amudIdx, connected } = cur;
  if (tractateIdx >= tractates.length) tractateIdx = 0; // tractate list shrank
  let examined = 0;
  while (examined < CONNECT_BATCH) {
    if (tractateIdx >= tractates.length) {
      // End of Shas — wrap to the start so newly-connectable boundaries get
      // picked up on the next lap (skips are cheap once already connected).
      tractateIdx = 0;
      amudIdx = 0;
    }
    const tractate = tractates[tractateIdx];
    const pages = [...iterAmudim(tractate)];
    if (amudIdx >= pages.length) {
      tractateIdx++;
      amudIdx = 0;
      continue;
    }
    const page = pages[amudIdx];
    amudIdx++;
    examined++;
    const next = adjacentAmud(tractate, page, 1);
    if (!next) continue; // last daf of the tractate — no boundary
    // Fully connected? Skip only when BOTH the cross-flow AND the bridge are
    // cached — connectBoundary computes the two independently, so the cross key
    // can already be pinned while the continuity verdict is still cold.
    const [haveCross, haveBridge] = await Promise.all([
      cache.get(keyForCrossFlow(tractate, page)),
      cache.get(keyForBridge(tractate, page)),
    ]);
    if (haveCross && haveBridge) continue;
    // Only connect when BOTH sides already have argument sections cached; else
    // the compute would no-data (not pin) — skip rather than waste the call.
    const a = await readSortedSections(env, tractate, page);
    if (a.sections.length === 0) continue;
    const b = await readSortedSections(env, tractate, next);
    if (b.sections.length === 0) continue;
    // connectBoundary computes both; the already-cached side is a cheap hit.
    const r = await connectBoundary(env, tractate, page).catch(() => ({
      bridge: false,
      cross: false,
    }));
    if (r.cross) connected++;
  }
  await cache.put(CONNECT_CURSOR_KEY, JSON.stringify({ tractateIdx, amudIdx, connected }));
  console.log(
    `[connect-sweep] examined=${examined} connected=${connected} cursor=${tractateIdx}:${amudIdx}`,
  );
}

// The STITCHED flow view: per-daf argument flow graphs (the same nodes +
// connections the daf reader's ArgumentFlowGraph renders) plus each daf's
// cross-daf edges into the next, for the whole tractate. Read-only over cached
// pieces — nothing is computed. The client stacks these into one continuous
// argument map down the tractate. (Hidden #spine page only.)
/** A cross-text "exit" on a section: a parallel link whose target is off the
 *  visible tractate (another tractate, or the Yerushalmi) and so can't be drawn
 *  as an in-graph arrow — the spine flow graph renders these as click-to-expand
 *  markers beside the section box. `corpus` distinguishes the badge. */
interface SpineExit {
  ref: string;
  relation: string;
  corpus: 'yeru' | 'bavli' | 'here';
  tractate: string;
  page: string;
}
/** Group a daf's cached parallels (Mesorat HaShas + Yerushalmi) into per-section
 *  exit marks, keyed to the argument section their source segment sits in. Pure
 *  over already-read bundles — no network. */
function sectionExitMarks(
  tractate: string,
  page: string,
  sectionStarts: readonly number[],
  tp: Awaited<ReturnType<typeof readCachedTalmudParallels>>,
  yeru: Awaited<ReturnType<typeof readCachedYerushalmi>>,
): SpineExit[][] {
  const daf = { tractate, page };
  const links = [...talmudParallelsToLinks(daf, tp ?? []), ...yerushalmiToLinks(daf, yeru)];
  const out: SpineExit[][] = sectionStarts.map(() => []);
  if (out.length === 0) return out;
  for (const l of links) {
    const t = l.targets[0];
    if (!t) continue;
    // the section whose start is the greatest not exceeding the source segment
    // (robust to section array order).
    let idx = 0;
    let best = -1;
    for (let i = 0; i < sectionStarts.length; i++) {
      if (sectionStarts[i] <= l.source.seg && sectionStarts[i] >= best) {
        best = sectionStarts[i];
        idx = i;
      }
    }
    out[idx].push({
      ref: coordLabel(t),
      relation: l.relation,
      corpus: l.via === 'yerushalmi' ? 'yeru' : t.tractate === tractate ? 'here' : 'bavli',
      tractate: t.tractate,
      page: t.page,
    });
  }
  return out;
}

/** Resolve a tractate slug ('berakhot', 'bava_kamma') to its Sefaria-canonical
 *  name ('Berakhot', 'Bava Kamma') — the case the parallel/yerushalmi bundles are
 *  keyed under. Falls back to the input when unknown. */
function canonicalTractateName(slug: string): string {
  const s = slugTractate(slug);
  return (
    [...TRACTATE_OPTIONS, ...YERUSHALMI_TRACTATE_OPTIONS].find((o) => slugTractate(o.value) === s)
      ?.value ?? slug
  );
}

// Hard cap on dapim swept per LIVE /api/spine-view build: each warmed daf costs
// ~a dozen KV reads (sections + per-section voices + flow + cross + bridge +
// parallels), and Cloudflare caps a request at 1000 subrequests. The fan-out is
// already gated onto warmed dapim; this bounds the worst case. The cron snapshot
// shelf (below) removes the bound entirely for tractates it has warmed.
const SPINE_VIEW_MAX_DAPIM = 60;

// One daf's whole-tractate-flow node: its sections (+ rabbis + cross-text exit
// markers), within-daf flow, cross-daf edges, and the cold/computed flags. Field
// names are load-bearing for SpineFlowGraph / SpineCoveragePage — preserve them.
// `canonical` is the Sefaria raw-case name, passed ONLY to the parallels/yerushalmi
// reads (their bundle keys are raw, unlike the slug-folded mark/flow/bridge keys).
async function buildSpineViewDaf(
  env: Bindings,
  tractate: string,
  page: string,
  canonical: string,
  nextPage: string | null,
) {
  const cache = env.CACHE;
  if (!cache) throw new Error('buildSpineViewDaf: no CACHE');
  const secs = await readSectionRabbis(env, tractate, page);
  const flow = await readFlowConnections(env, tractate, page);
  const cross = await readCachedCrossFlow(env, tractate, page);
  const bridge = await readCachedBridge(env, tractate, page);
  const tp = await readCachedTalmudParallels(cache, canonical, page);
  const yeru = await readCachedYerushalmi(cache, canonical, page);
  const exits = sectionExitMarks(
    canonical,
    page,
    secs.map((s) => s.start),
    tp,
    yeru,
  );
  return {
    page,
    nextPage,
    sections: secs.map((s, i) => ({
      index: i,
      title: s.title || `Section ${i + 1}`,
      rabbis: s.rabbis,
      exits: exits[i] ?? [],
    })),
    flow,
    cross: cross?.edges ?? [],
    // A cached cross-flow (even zero edges = genuinely no link) means computed;
    // null = still cold. Lets the client show "not connected yet" vs "no link".
    crossComputed: cross != null,
    parallelsComputed: tp != null,
    continues: bridge?.continues === true,
  };
}
type SpineViewDaf = Awaited<ReturnType<typeof buildSpineViewDaf>>;

// The LIVE (un-shelved) whole-tractate spine view: gate the per-daf fan-out onto
// dapim that have an argument mark (cheap computeCoverage key-presence sweep),
// bound at SPINE_VIEW_MAX_DAPIM so a fully-warmed tractate can't blow the
// subrequest limit, and assemble. The fallback path when the cron shelf isn't
// warmed yet; the cron's incremental builder shares buildSpineViewDaf.
async function buildSpineView(
  env: Bindings,
  tractate: string,
): Promise<{ tractate: string; dapim: SpineViewDaf[]; truncated: boolean }> {
  const cache = env.CACHE;
  if (!cache) return { tractate, dapim: [], truncated: false };
  const canonical = canonicalTractateName(tractate);
  const pages = [...iterAmudim(tractate)];
  const nextOf = new Map(pages.map((p, i) => [p, pages[i + 1] ?? null] as const));
  const cov = await computeCoverage(cache, tractate).catch(() => null);
  const warmed = cov ? new Set(cov.rows.filter((r) => r.cells.argument).map((r) => r.page)) : null;
  const withSections = warmed ? pages.filter((p) => warmed.has(p)) : pages;
  const truncated = withSections.length > SPINE_VIEW_MAX_DAPIM;
  const sweep = truncated ? withSections.slice(0, SPINE_VIEW_MAX_DAPIM) : withSections;
  const dapim = await mapPool(sweep, 24, (page) =>
    buildSpineViewDaf(env, tractate, page, canonical, nextOf.get(page) ?? null),
  );
  return { tractate, dapim: dapim.filter((d) => d.sections.length > 0), truncated };
}

app.get('/api/spine-view/:tractate', async (c) => {
  const tractate = c.req.param('tractate');
  if (!isKnownTractate(tractate)) return c.json({ error: `unknown tractate: ${tractate}` }, 404);
  if (!c.env.CACHE) return c.json({ error: 'no CACHE binding in this environment' }, 503);
  // The cron materializes a per-tractate snapshot shelf (O(1), un-bounded). The
  // client requests ?cached=1; serve the shelf on a hit, else fall back to the
  // bounded live build (correct before the shelf is first warmed).
  if (c.req.query('cached') === '1') {
    const shelfKey = keyForSpineView(tractate);
    const snap = await kvGetJSONAs<object>(c.env.CACHE, shelfKey, storedObjectShape);
    if (snap) return c.json({ ...snap, fromShelf: true });
  }
  return c.json(await buildSpineView(c.env, tractate));
});

// One daf's STATEMENT spines — the source of truth the #spine drill-down pulls.
// For each argument section (same order + index as /api/spine-view's nodes, so a
// clicked node maps to the right section), fold its moves + voices into ONE graph
// via buildStatementSpine: nodes = statements, links = role-derived + voices-
// mapped relations, `dispute` = is it a real מחלוקת. Read-only (cached reads
// only; never triggers compute) — mirrors /api/spine-view.
async function readStatementSpineData(
  env: Bindings,
  tractate: string,
  page: string,
  lang: ContentLang = 'en',
) {
  // Hebrew reads the Hebrew sections, moves and voices so the map's labels match
  // the language of the rest of the card. Section indices come from the same
  // language's section list, which is also what the reader shows. When the
  // Hebrew moves are not warmed yet the whole read falls back to English
  // (a map in English beats no map).
  if (lang !== 'en') {
    const heMoves = await readMarkInstances(env, 'argument-move', tractate, page, lang);
    if (heMoves.length === 0) return readStatementSpineData(env, tractate, page, 'en');
  }
  const sections = (await readMarkInstances(env, 'argument', tractate, page, lang))
    .filter((s) => typeof s.startSegIdx === 'number' && typeof s.endSegIdx === 'number')
    .sort((a, b) => (a.startSegIdx as number) - (b.startSegIdx as number));
  // All the daf's moves once; selectSectionMoves slices each section's set (and
  // cleans a doubled/overlapping argument-move cache — the Shabbat 126a class).
  const allMoves: MoveLike[] = (await readMarkInstances(env, 'argument-move', tractate, page, lang))
    .filter((m) => typeof m.startSegIdx === 'number' && typeof m.endSegIdx === 'number')
    .map((m) => ({
      startSegIdx: m.startSegIdx as number,
      endSegIdx: m.endSegIdx as number,
      fields: m.fields ?? {},
    }));
  const voicesDef = findCodeEnrichment('argument.voices');

  const out = await Promise.all(
    sections.map(async (sec, index) => {
      const startSegIdx = sec.startSegIdx as number;
      const endSegIdx = sec.endSegIdx as number;
      const moves = selectSectionMoves(allMoves, { startSegIdx, endSegIdx });
      // Per-section voices graph, keyed by the section instance's identity (the
      // same key readSectionRabbis reads); repair edge directions before folding.
      let voices: ReturnType<typeof deriveVoiceEdges> | null = null;
      if (voicesDef) {
        const vhit = await readCachedResult(
          env,
          keyForEnrichment(voicesDef, await instanceIdOf(sec), { tractate, page }, undefined, lang),
        );
        if (vhit?.parsed) voices = deriveVoiceEdges(vhit.parsed);
      }
      const spine = buildStatementSpine({
        moves,
        voices: voices as Parameters<typeof buildStatementSpine>[0]['voices'],
      });
      return {
        index,
        title: typeof sec.fields?.title === 'string' ? sec.fields.title : `Section ${index + 1}`,
        startSegIdx,
        endSegIdx,
        spine,
        // The section's move instances (the same mark_input the spine was built
        // from) so the client can render a statement's per-move synthesis + Q&A —
        // keyed by move id, this cache-hits the warmed argument-move.synthesis.
        moves,
      };
    }),
  );
  // movesComputed lets the client tell COLD (argument-move marks not warmed yet —
  // every section's spine is empty, show "not computed yet") from a section that
  // legitimately has no sub-statements. Without it an empty band reads as broken.
  // `flow` is the cached AI section→section flow (readFlowConnections — read-only,
  // empty when cold): the #argument page draws its cross-section connections from
  // it without POSTing /api/run, keeping this endpoint's never-generates contract.
  const flow = await readFlowConnections(env, tractate, page);
  return { tractate, page, sections: out, movesComputed: allMoves.length > 0, flow };
}

app.get('/api/statement-spine/:tractate/:page', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  if (!isKnownTractate(tractate)) return c.json({ error: `unknown tractate: ${tractate}` }, 404);
  if (!c.env.CACHE) return c.json({ error: 'no CACHE binding in this environment' }, 503);
  return c.json(
    await readStatementSpineData(c.env, tractate, page, parseLang(c.req.query('lang'))),
  );
});

// Deterministic section→section connections derived from the STATEMENT dialectic
// (read-only, no compute). The `argument-overview.flow` AI producer frequently
// returns NO edges on a long technical sugya even when its sections plainly answer
// / object to one another (e.g. Pesachim 2a: 0 AI edges, yet a 6-link kushya-terutz
// chain). `crossSectionStatementFlow` lifts the daf-global statement walk's typed
// cross-section links to the section grain, so the Overview map can connect the
// boxes the AI flow left disconnected. The client merges these UNDER the AI flow
// (AI keeps final say on any pair it already covers). Cheap: reads cached
// argument-move + argument.voices, builds the spine in-process, no LLM, no write.
async function readDerivedFlowData(env: Bindings, tractate: string, page: string) {
  const sections = (await readMarkInstances(env, 'argument', tractate, page))
    .filter((s) => typeof s.startSegIdx === 'number' && typeof s.endSegIdx === 'number')
    .sort((a, b) => (a.startSegIdx as number) - (b.startSegIdx as number));
  const allMoves: MoveLike[] = (await readMarkInstances(env, 'argument-move', tractate, page))
    .filter((m) => typeof m.startSegIdx === 'number' && typeof m.endSegIdx === 'number')
    .map((m) => ({
      startSegIdx: m.startSegIdx as number,
      endSegIdx: m.endSegIdx as number,
      fields: m.fields ?? {},
    }));
  const voicesDef = findCodeEnrichment('argument.voices');

  // Per-section {index, range, moves, voices} — moves sliced to the section, the
  // section's voices graph read from cache (same key readSectionRabbis uses).
  const secData = await Promise.all(
    sections.map(async (sec, index) => {
      const startSegIdx = sec.startSegIdx as number;
      const endSegIdx = sec.endSegIdx as number;
      const moves = selectSectionMoves(allMoves, { startSegIdx, endSegIdx });
      let voices: ReturnType<typeof deriveVoiceEdges> | null = null;
      if (voicesDef) {
        const vhit = await readCachedResult(
          env,
          keyForEnrichment(voicesDef, await instanceIdOf(sec), { tractate, page }),
        );
        if (vhit?.parsed) voices = deriveVoiceEdges(vhit.parsed);
      }
      return {
        index,
        startSegIdx,
        endSegIdx,
        moves,
        voices: voices as Parameters<typeof crossSectionStatementFlow>[0][number]['voices'],
      };
    }),
  );

  const derived = crossSectionStatementFlow(secData);
  // movesComputed false → argument-move marks not warmed yet; the client shouldn't
  // treat an empty `derived` as "no connections" (it just isn't computed).
  return { tractate, page, derived, movesComputed: allMoves.length > 0 };
}

app.get('/api/derived-flow/:tractate/:page', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  if (!isKnownTractate(tractate)) return c.json({ error: `unknown tractate: ${tractate}` }, 404);
  if (!c.env.CACHE) return c.json({ error: 'no CACHE binding in this environment' }, 503);
  return c.json(await readDerivedFlowData(c.env, tractate, page));
});

// A single export for the daily daf map used in articles. The reader endpoints
// and this export share the same assembly functions. Cross-amud flow and link
// continuity are read from cache, without starting a new model run.
app.get('/api/post-map/:tractate/:daf', async (c) => {
  const tractate = c.req.param('tractate');
  const daf = c.req.param('daf');
  if (!isKnownTractate(tractate)) return c.json({ error: `unknown tractate: ${tractate}` }, 404);
  if (!/^[1-9]\d*$/.test(daf) || !isValidAmud(tractate, `${daf}a`)) {
    return c.json({ error: `invalid daf: ${daf}` }, 400);
  }
  if (!c.env.CACHE) return c.json({ error: 'CACHE unavailable' }, 503);

  try {
    const pages = isValidAmud(tractate, `${daf}b`) ? [`${daf}a`, `${daf}b`] : [`${daf}a`];
    const amudim = await Promise.all(
      pages.map(async (page) => {
        const [spine, derived, links] = await Promise.all([
          readStatementSpineData(c.env, tractate, page),
          readDerivedFlowData(c.env, tractate, page),
          readDafLinksData(c.env, tractate, page, true),
        ]);
        return { page, spine, derived, links };
      }),
    );
    const cross = await readCachedCrossFlow(c.env, tractate, pages[0]);
    const missing = amudim
      .filter(
        (amud) =>
          amud.spine.sections.length === 0 ||
          !amud.spine.movesComputed ||
          !amud.derived.movesComputed,
      )
      .map((amud) => amud.page);
    const ready = missing.length === 0;
    c.header('Cache-Control', ready ? 'public, max-age=60' : 'no-store');
    return c.json(
      {
        version: 1,
        tractate,
        daf: Number(daf),
        ready,
        missing,
        amudim,
        cross: { computed: cross !== null, edges: cross?.edges ?? [], to: cross?.to ?? null },
      },
      ready ? 200 : 202,
    );
  } catch (error) {
    console.error('[post-map] Could not assemble map', { tractate, daf, error });
    return c.json({ error: 'Could not assemble the daf map' }, 502);
  }
});

// Incremental per-tractate spine-view snapshot builder — the cron payoff. A full
// warm of a large tractate (~170 amudim × ~12 KV reads) exceeds the 1000-subrequest
// cap, so each tick builds a WINDOW of warmed dapim, RMW-merges it into a
// per-tractate accumulator (overwrite-by-page → idempotent; cron ticks are serial,
// so the RMW is safe), and PUBLISHES the sorted snapshot to the shelf at
// end-of-tractate-pass. A perpetual wrapping cursor re-derives every tractate each
// pass, so newly-warmed dapim + human edits flow in on the next lap. Gated by
// SPINE_VIEW_WARM_SHAS.
const SPINE_VIEW_CURSOR_KEY = 'spine-view-cursor:v1';
// Dapim built per tick. Each build loads a daf's pieces, and they run
// concurrently, so this is the spine-snapshot's peak-memory knob. 10 (was 20)
// keeps the build spike well within the isolate even though the phase now also
// runs alone on its own rotated tick (see cron-schedule.ts).
const SPINE_VIEW_WINDOW = 10;
/** The per-tractate spine-view accumulator: page -> that daf's built view. The
 *  page bodies are handed to the client as-is, so only the map is checked. */
const spineViewAccShape = z.record(z.string(), z.looseObject({}));

interface SpineViewCursor {
  tractateIdx: number;
  amudIdx: number; // index into the WARMED-pages list of the current tractate
  wraps: number;
}
async function runSpineViewSnapshot(env: Bindings): Promise<void> {
  const cache = env.CACHE;
  if (!cache || env.SPINE_VIEW_WARM_SHAS !== '1') return;
  const tractates = Object.keys(TRACTATE_END_AMUD);
  if (tractates.length === 0) return;
  try {
    const cur: SpineViewCursor = parseJSONAs<SpineViewCursor>(
      await cache.get(SPINE_VIEW_CURSOR_KEY),
      sweepCursorShape,
      SPINE_VIEW_CURSOR_KEY,
    ) ?? { tractateIdx: 0, amudIdx: 0, wraps: 0 };
    let { tractateIdx, amudIdx, wraps } = cur;
    if (tractateIdx >= tractates.length) {
      tractateIdx = 0;
      amudIdx = 0;
    }
    const tractate = tractates[tractateIdx];
    const pages = [...iterAmudim(tractate)];
    const order = new Map(pages.map((p, i) => [p, i] as const));
    const nextOf = new Map(pages.map((p, i) => [p, pages[i + 1] ?? null] as const));
    const canonical = canonicalTractateName(tractate);
    const cov = await computeCoverage(cache, tractate).catch(() => null);
    const warmed = cov
      ? new Set(cov.rows.filter((r) => r.cells.argument).map((r) => r.page))
      : null;
    const warmedPages = warmed ? pages.filter((p) => warmed.has(p)) : [];

    const accKey = keyForSpineViewAcc(tractate);
    const acc: Record<string, SpineViewDaf> =
      parseJSONAs<Record<string, SpineViewDaf>>(
        await cache.get(accKey),
        spineViewAccShape,
        accKey,
      ) ?? {};

    const window = warmedPages.slice(amudIdx, amudIdx + SPINE_VIEW_WINDOW);
    if (window.length > 0) {
      const built = await mapPool(window, 24, (page) =>
        buildSpineViewDaf(env, tractate, page, canonical, nextOf.get(page) ?? null),
      );
      for (const d of built) if (d.sections.length > 0) acc[d.page] = d;
      await cache.put(accKey, JSON.stringify(acc));
      amudIdx += window.length;
    }

    if (amudIdx >= warmedPages.length) {
      // Tractate pass complete → publish the shelf (only when there is content),
      // clear the accumulator, advance to the next tractate (wrap at end-of-Shas).
      const dapim = Object.values(acc).sort(
        (a, b) => (order.get(a.page) ?? 0) - (order.get(b.page) ?? 0),
      );
      if (dapim.length > 0) {
        const shelf = {
          tractate,
          dapim,
          truncated: false,
          builtAt: Date.now(),
          coverage: { dapimWithSections: dapim.length, dapimTotal: pages.length },
        };
        await cache.put(keyForSpineView(tractate), JSON.stringify(shelf));
      }
      await cache.delete(accKey).catch(() => {});
      tractateIdx++;
      amudIdx = 0;
      if (tractateIdx >= tractates.length) {
        tractateIdx = 0;
        wraps++;
      }
    }
    await cache.put(SPINE_VIEW_CURSOR_KEY, JSON.stringify({ tractateIdx, amudIdx, wraps }));
  } catch (err) {
    console.error('[spine-view-snapshot] tick failed:', err);
  }
}

// Bounded-concurrency map: run `fn` over `items` with at most `limit` in flight.
async function mapPool<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// Source-input dependency keys (resolved in resolveDep, not producers) — used to
// classify a dependency id as a SOURCE leaf (fetched/assembled, no LLM) vs a
// producer (mark/enrichment). Mirrors validateEnrichmentDependencies' allowlist.
const SOURCE_DEP_KEYS = new Set([
  'gemara',
  'commentaries',
  'mishna',
  'context',
  'context-light',
  'halacha-refs',
  'parallel-sources',
  'question-sources',
  'yerushalmi-text',
  'incoming',
]);

// GET /api/run-tree/:tractate/:page/:id — the build PROVENANCE of one piece on
// one daf, read-only. Walks the producer's forward dependency DAG (the same
// `dependencies` the resolver follows) and, for each node, reads its ALREADY
// CACHED RunResult to report how it was made: source vs LLM, model, cold
// generation time, cost, tokens, and whether it's cached now. Shared nodes (e.g.
// `gemara`, depended on across the chain) appear once with fan-in edges, and
// their cost counts a single time in the totals. NO LLM, NO writes — a node with
// nothing cached reports cached:false and null telemetry. The reader-facing
// prompt + full generation per node stay lazy (the dev inspector fetches them
// per-node via /api/run + /api/run-sources on expand), so this response is small.
// Scope: whole-daf instances ({fields:{}}); section/global-instance trees are a
// later extension. Public + read-only, like /api/dependents and /api/stale.
app.get('/api/run-tree/:tractate/:page/:id', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const id = c.req.param('id');
  const lang: ContentLang = parseLang(c.req.query('lang'));
  // Optional instance (mark_input JSON) for a per-instance ROOT — e.g. one
  // section's synthesis. Applied to the root only; whole-daf deps keep {fields:{}}.
  let rootInstance: unknown = { fields: {} };
  const instanceRaw = c.req.query('instance');
  if (instanceRaw) {
    try {
      rootInstance = JSON.parse(instanceRaw);
    } catch {
      /* keep default */
    }
  }

  const defs = [...CODE_MARKS, ...CODE_ENRICHMENTS];
  const byId = new Map(defs.map((d) => [d.id, d]));
  if (!byId.has(id)) return c.json({ error: 'unknown producer (mark/enrichment id)' }, 404);
  const markIds = new Set(CODE_MARKS.map((m) => m.id));

  const { nodes: nodeIds, edges } = forwardSubgraph(producerNodesFrom(defs), id);

  // Per-input freshness verdict for the inspector: 'same' (recomputed content
  // hash matches the one stamped at generation), 'changed', or 'unknown' (the
  // dep isn't cached / has no stamped hash / can't be recomputed cheaply).
  interface TreeNodeInput {
    sourceKey: string;
    status: 'same' | 'changed' | 'unknown';
  }
  interface TreeNode {
    id: string;
    label: string;
    kind: 'source' | 'llm' | 'computed';
    producer?: 'mark' | 'enrichment';
    model?: string;
    cached: boolean;
    cold_ms: number | null;
    cost: number | null;
    tokens: number | null;
    // Per-instance producers (one cached entry per pasuk / halacha / rabbi /
    // move) report the fraction warmed; absent on whole-daf / single-entry nodes.
    instances?: { total: number; cached: number };
    // --- additive provenance/staleness fields (absent on source leaves; null
    // when nothing is cached). Older clients ignore them. ---
    authority?: Authority | null;
    staleness?: Staleness | null;
    createdAt?: string | null;
    recipeHash?: string | null;
    inputs?: TreeNodeInput[];
    inputsChanged?: string[];
  }
  const out: Record<string, TreeNode> = {};
  let totalColdMs = 0,
    totalCost = 0,
    llmCount = 0,
    sourceCount = 0,
    cachedCount = 0;

  // The cached entries + per-producer current recipe hashes collected during
  // the walk, so the second (inputs) pass below recomputes dependency content
  // hashes from entries ALREADY read — zero extra KV reads, no generation.
  const store = artifactStore(c.env);
  const entryOf = new Map<string, RunResult>();
  const currentRecipeOf = new Map<string, string>();
  const depsOf = new Map<string, ReadonlyArray<unknown>>();
  const rootCustomInstance = JSON.stringify(rootInstance) !== JSON.stringify({ fields: {} });
  // Whole-daf marks key their enrichments under the single {fields:{}} instance;
  // every other mark is per-instance, so its enrichments live under one key per
  // instance. Read each target mark's instance list at most once per request.
  const markAnchorById = new Map(CODE_MARKS.map((m) => [m.id, (m as { anchor?: string }).anchor]));
  const instCache = new Map<string, Promise<RawInstance[]>>();
  const instancesForMark = (mid: string): Promise<RawInstance[]> => {
    let p = instCache.get(mid);
    if (!p) {
      p = readMarkInstances(c.env, mid, tractate, page, lang);
      instCache.set(mid, p);
    }
    return p;
  };

  for (const nid of nodeIds) {
    const def = byId.get(nid);
    if (!def) {
      // a dependency id with no producer def: a source-input leaf (gemara /
      // context / …). SOURCE_DEP_KEYS confirms it's a known input vs a dangling
      // ref (validateProducerGraph guards against the latter in CI).
      out[nid] = {
        id: nid,
        label: nid,
        kind: 'source',
        cached: SOURCE_DEP_KEYS.has(nid),
        cold_ms: null,
        cost: null,
        tokens: null,
      };
      sourceCount++;
      continue;
    }
    const isMark = markIds.has(nid);
    const ext = (def as { extractor?: { kind?: string; model?: string } }).extractor;
    const isLLM = ext?.kind === 'llm';
    // Same key derivation (and the same KV def reads) cacheKeyForRunBody
    // performs — inlined so the loaded def also yields the CURRENT recipe hash
    // (enrichments stamp recipe_hash at generation; marks never have).
    let res: RunResult | null = null;
    // Per-instance enrichments (target mark is NOT whole-daf) cache one entry per
    // instance, keyed by the mark_input's identity via instanceIdOf — NOT under
    // {fields:{}}. Probing {fields:{}} (the old code) always missed them; enumerate
    // the target mark's real instances and aggregate. The exception is THIS node
    // being the root with a caller-pinned instance — then it's the one we want.
    let aggregate: ProbeAggregate | null = null;
    if (isMark) {
      const ldef = await loadMarkDef(c.env, nid);
      if (ldef) {
        const key = store.keyFor(markKeyInfo(ldef), { unit: { work: tractate, unit: page }, lang });
        res = await readCachedResult(c.env, key);
        depsOf.set(nid, ldef.dependencies ?? []);
      }
    } else {
      const ldef = await loadEnrichmentDef(c.env, nid);
      if (ldef) {
        currentRecipeOf.set(nid, await recipeHash(enrichmentRecipe(ldef)));
        depsOf.set(nid, ldef.dependencies ?? []);
        const targetMark = (def as { target_mark?: string }).target_mark;
        const perInstance = !!targetMark && markAnchorById.get(targetMark) !== 'whole-daf';
        const pinnedRoot = nid === id && rootCustomInstance;
        const keyForIid = (iid: string): string =>
          store.keyFor(enrichKeyInfo(ldef), {
            instanceId: iid,
            unit: { work: tractate, unit: page },
            lang,
          });
        if (perInstance && !pinnedRoot && targetMark) {
          const insts = await instancesForMark(targetMark);
          const probed = await Promise.all(
            insts.map(async (inst) => readCachedResult(c.env, keyForIid(await instanceIdOf(inst)))),
          );
          aggregate = aggregateProbes(
            probed.map((r) => ({
              cached: !!r,
              cost: inspectorCostOf(r as InspectEntry | null),
              cold_ms: typeof r?.elapsed_ms === 'number' ? r.elapsed_ms : null,
              tokens: tokensOfEntry(r),
            })),
          );
          // A real instance entry stands in for the provenance/staleness pass.
          res = probed.find((r) => r) ?? null;
        } else {
          const iid = await instanceIdOf(pinnedRoot ? rootInstance : { fields: {} });
          res = await readCachedResult(c.env, keyForIid(iid));
        }
      }
    }
    if (res) entryOf.set(nid, res);
    const coldMs = aggregate
      ? aggregate.cold_ms
      : typeof res?.elapsed_ms === 'number'
        ? res.elapsed_ms
        : null;
    const cost = aggregate ? aggregate.cost : inspectorCostOf(res as InspectEntry | null);
    const tokens = aggregate ? aggregate.tokens : tokensOfEntry(res);
    const cached = aggregate ? aggregate.cached : !!res;
    const anyCached = aggregate ? aggregate.instances.cached > 0 : !!res;
    if (cached) cachedCount++;
    if (isLLM && anyCached) {
      totalColdMs += coldMs ?? 0;
      totalCost += cost ?? 0;
      llmCount++;
    } else if (!isLLM) sourceCount++;
    out[nid] = {
      id: nid,
      label: (def as { label?: string }).label ?? nid,
      kind: isLLM ? 'llm' : 'computed',
      producer: isMark ? 'mark' : 'enrichment',
      model: isLLM ? ext?.model : undefined,
      cached,
      cold_ms: coldMs,
      cost,
      tokens,
      ...(aggregate ? { instances: aggregate.instances } : {}),
    };
  }

  // Second pass: provenance + staleness per producer node, computed ONLY from
  // the entries read above (cache reads only; no LLM, no extra KV).
  for (const nid of nodeIds) {
    const node = out[nid];
    if (!node || node.kind === 'source') continue;
    const res = entryOf.get(nid);
    if (!res) {
      node.authority = null;
      node.staleness = null;
      node.createdAt = null;
      node.recipeHash = null;
      continue;
    }
    const stored = res as unknown as StoredArtifact;
    node.authority = authorityOf(stored);
    node.createdAt = stored.provenance?.createdAt || null;
    const storedHash = res.recipe_hash ?? stored.provenance?.recipeHash ?? null;
    node.recipeHash = storedHash;
    // Recompute each stamped input's CURRENT content hash from the dep's
    // already-read cached entry, the same way provenanceInputRefs hashed the
    // resolved value at generation (enrichment dep → parsed ?? content; mark
    // dep → parsed.instances ?? content). 'unknown' when the dep isn't cached,
    // is a fanOut aggregate (its generation value spanned per-instance runs we
    // didn't read), or — for a custom-instance root — an enrichment dep that
    // inherited that instance (whose whole-daf entry isn't what fed the run).
    const stampedInputs = stored.provenance?.inputs;
    if (stampedInputs?.length) {
      const fanOutIds = new Set(
        (depsOf.get(nid) ?? [])
          .map((d) =>
            d && typeof d === 'object' && (d as { fanOut?: boolean }).fanOut
              ? (d as { enrichment?: string }).enrichment
              : undefined,
          )
          .filter((x): x is string => typeof x === 'string'),
      );
      const inputs: TreeNodeInput[] = [];
      for (const ref of stampedInputs) {
        const k = ref.sourceKey;
        if (!k) continue;
        let status: TreeNodeInput['status'] = 'unknown';
        const depRes = entryOf.get(k);
        const depIsMark = markIds.has(k);
        const comparable =
          !!ref.contentHash &&
          !!depRes &&
          !fanOutIds.has(k) &&
          (depIsMark || nid !== id || !rootCustomInstance);
        if (comparable && depRes) {
          const value = depIsMark
            ? ((depRes.parsed as { instances?: unknown } | null)?.instances ?? depRes.content)
            : (depRes.parsed ?? depRes.content);
          const [cur] = await provenanceInputRefs({ depends: { [k]: value }, anchors: {} });
          status = cur?.contentHash === ref.contentHash ? 'same' : 'changed';
        }
        inputs.push({ sourceKey: k, status });
      }
      node.inputs = inputs;
      node.inputsChanged = inputs.filter((i) => i.status === 'changed').map((i) => i.sourceKey);
    }
    // Verdict mirrors ArtifactStore.staleness: the recipe leg first (no stamp
    // → 'unknown'; marks never stamp one), then the input-hash leg.
    const current = currentRecipeOf.get(nid) ?? null;
    node.staleness = !storedHash
      ? 'unknown'
      : current && storedHash !== current
        ? 'stale-recipe'
        : node.inputsChanged?.length
          ? 'stale-inputs'
          : current
            ? 'fresh'
            : 'unknown';
  }

  // A per-instance root opened WITHOUT a pinned instance shows an aggregate; hand
  // back the instance list so the dock can offer a picker (each chip re-opens the
  // piece with ?instance= to inspect that one's content/provenance). Empty for
  // whole-daf roots and when an instance was already pinned.
  const rootTarget = (byId.get(id) as { target_mark?: string } | undefined)?.target_mark;
  const rootInstances =
    !markIds.has(id) &&
    rootTarget &&
    markAnchorById.get(rootTarget) !== 'whole-daf' &&
    !rootCustomInstance
      ? (await instancesForMark(rootTarget)).map((inst) => ({
          label: instanceLabel(inst.fields),
          instance: inst,
        }))
      : [];

  return c.json({
    root: id,
    tractate,
    page,
    lang,
    nodes: out,
    edges,
    rootInstances,
    totals: {
      count: nodeIds.length,
      llm: llmCount,
      source: sourceCount,
      cached: cachedCount,
      cold_ms: totalColdMs,
      cost: Number(totalCost.toFixed(6)),
    },
  });
});

/** Backfill the daf-index for pieces warmed BEFORE the index existed (PR1 only
 *  indexes fresh writes; the warm cron doesn't re-write already-cached content).
 *  Mirrors /api/daf-runs' enumeration exactly — marks + local enrichments
 *  (per-instance via the target mark's instances), skipping per-section
 *  `argument` — and writes one index entry per CACHED piece, byte-identical to
 *  the key a fresh write would. Best-effort, off the request path; returns the
 *  count written. Idempotent (a re-run just rewrites the same keys), but callers
 *  guard on "already indexed" so it runs at most once per daf. */
async function backfillDafIndex(
  env: Bindings,
  tractate: string,
  page: string,
  lang: ContentLang,
): Promise<number> {
  if (!env.CACHE) return 0;
  const cache = env.CACHE;
  let n = 0;
  const bump = () => {
    n++;
  };
  // Marks — one cached entry per daf (he-collapse: a mark with no `_he` prompt
  // shares the 'en' key, so probe the lang the run would actually have written).
  await Promise.all(
    CODE_MARKS.map(async (def) => {
      const markLang = markKeyLang(def, lang);
      const res = await readCachedResult(env, keyForMark(def, tractate, page, markLang));
      if (res) {
        await recordMarkDafIndex(cache, def.id, tractate, page, markLang, res);
        bump();
      }
    }),
  );
  const markAnchorById = new Map(CODE_MARKS.map((m) => [m.id, (m as { anchor?: string }).anchor]));
  // Index ALL local enrichments — including the per-section `argument` facets,
  // which were held out of the flat `runs`/load-bar path but are a first-class
  // anchor in the by-anchor view. Their leaves key by slug(title), which matches
  // the argument mark instance (pinned by tests/inspect-anchors).
  const localEnrichments = CODE_ENRICHMENTS.filter((e) => e.scope === 'local');
  const wholeDafIid = await instanceIdOf({ fields: {} });
  await Promise.all(
    localEnrichments.map(async (def) => {
      const targetMark = (def as { target_mark?: string }).target_mark;
      if (targetMark && markAnchorById.get(targetMark) !== 'whole-daf') {
        const insts = await readMarkInstances(env, targetMark, tractate, page, lang);
        await Promise.all(
          insts.map(async (inst) => {
            const res = await readCachedResult(
              env,
              keyForEnrichment(def, await instanceIdOf(inst), { tractate, page }, undefined, lang),
            );
            if (res) {
              await recordEnrichmentDafIndex(cache, def.id, tractate, page, inst, lang, res);
              bump();
            }
          }),
        );
      } else {
        const res = await readCachedResult(
          env,
          keyForEnrichment(def, wholeDafIid, { tractate, page }, undefined, lang),
        );
        if (res) {
          await recordEnrichmentDafIndex(cache, def.id, tractate, page, { fields: {} }, lang, res);
          bump();
        }
      }
    }),
  );
  // Written LAST: the completion sentinel marks this (daf, lang) fully indexed, so
  // /api/daf-runs may now trust the index (serve from one list() instead of
  // probing). Until it exists, daf-runs stays on the probe path.
  await cache.put(keyForDafIndexDone(tractate, page, lang), '1');
  return n;
}

/** List the raw daf-index entries (every lang) for a daf — paginated. Backs both
 *  index-backed readers: the daf-runs fast path and the by-anchor groups. */
async function listDafIndexRaw(
  env: Bindings,
  tractate: string,
  page: string,
): Promise<Array<{ key: string; meta: unknown }>> {
  if (!env.CACHE) return [];
  const prefix = prefixForDafIndex(tractate, page);
  const out: Array<{ key: string; meta: unknown }> = [];
  let cursor: string | undefined;
  do {
    const res = await env.CACHE.list({ prefix, cursor, limit: 1000 });
    for (const k of res.keys) out.push({ key: k.name, meta: k.metadata ?? null });
    cursor = res.list_complete ? undefined : res.cursor;
  } while (cursor);
  return out;
}

/** The registry producer specs the index-backed daf-runs needs but the index
 *  doesn't carry: static registry info + per-instance totals (from the target
 *  mark) + the CURRENT recipe hash (whole-daf enrichments, for the staleness
 *  verdict). Mirrors /api/daf-runs' producer enumeration exactly. */
async function buildProducerSpecs(
  env: Bindings,
  tractate: string,
  page: string,
  lang: ContentLang,
): Promise<ProducerSpec[]> {
  const markAnchorById = new Map(CODE_MARKS.map((m) => [m.id, (m as { anchor?: string }).anchor]));
  const localEnrichments = CODE_ENRICHMENTS.filter(
    (e) => e.scope === 'local' && e.target_mark !== 'argument',
  );
  const perInstanceTargets = new Set(
    localEnrichments
      .map((e) => e.target_mark)
      .filter((m): m is string => !!m && markAnchorById.get(m) !== 'whole-daf'),
  );
  const totalByMark = new Map<string, number>();
  await Promise.all(
    [...perInstanceTargets].map(async (mid) => {
      totalByMark.set(mid, (await readMarkInstances(env, mid, tractate, page, lang)).length);
    }),
  );
  const specOf = (
    def: { id: string; label: string; extractor?: unknown; experimental?: boolean },
    producer: 'mark' | 'enrichment',
    perInstance: boolean,
    extra: Partial<ProducerSpec>,
  ): ProducerSpec => {
    const ext = def.extractor as { kind?: string; model?: string } | undefined;
    const isLLM = ext?.kind === 'llm';
    return {
      id: def.id,
      label: def.label,
      kind: isLLM ? 'llm' : 'computed',
      producer,
      model: isLLM ? ext?.model : undefined,
      experimental: !!def.experimental,
      perInstance,
      ...extra,
    };
  };
  const specs: ProducerSpec[] = CODE_MARKS.map((def) => specOf(def, 'mark', false, {}));
  for (const def of localEnrichments) {
    const targetMark = (def as { target_mark?: string }).target_mark;
    const perInstance = !!targetMark && markAnchorById.get(targetMark) !== 'whole-daf';
    const flat = perInstance ? null : adaptCodeEnrichment(def as SchemaEnrichmentDefinition);
    const currentRecipe = flat ? await recipeHash(enrichmentRecipe(flat)) : undefined;
    specs.push(
      specOf(def, 'enrichment', perInstance, {
        instancesTotal: perInstance && targetMark ? totalByMark.get(targetMark) : undefined,
        currentRecipe,
      }),
    );
  }
  return specs;
}

/** Build the daf-runs rows from the daf-index (the fast path): one `list()` +
 *  the per-instance mark reads, NO per-instance probes. */
async function dafRunsFromIndexRows(
  env: Bindings,
  tractate: string,
  page: string,
  lang: ContentLang,
): Promise<DafRunRow[]> {
  const [raw, specs] = await Promise.all([
    listDafIndexRaw(env, tractate, page),
    buildProducerSpecs(env, tractate, page, lang),
  ]);
  const metas = raw
    .map((e) => e.meta as DafIndexEntryMeta & { l?: string })
    .filter((m): m is DafIndexEntryMeta & { l?: string } => !!m && m.l === lang);
  return dafRunsFromIndex(metas, specs);
}

/** Build the BY-ANCHOR groups for the fast (index) path: join the per-instance
 *  index entries to the mark instances (the anchors), enumerating EVERY expected
 *  piece per anchor (cached from the index, else a miss) so a group shows the
 *  full set. Whole-daf marks + whole-daf enrichments lead in a `__whole_daf__`
 *  group. Includes the per-section `argument` facets (a first-class anchor here,
 *  even though they stay out of the flat `runs`/load-bar path). */
async function dafGroupsFromIndex(
  env: Bindings,
  tractate: string,
  page: string,
  lang: ContentLang,
): Promise<{ groups: AnchorGroup[]; marks: Record<string, AnchorPiece> }> {
  const raw = await listDafIndexRaw(env, tractate, page);
  const metas = raw
    .map((e) => e.meta as DafIndexEntryMeta & { l?: string })
    .filter((m): m is DafIndexEntryMeta & { l?: string } => !!m && m.l === lang);

  const markAnchorById = new Map(CODE_MARKS.map((m) => [m.id, (m as { anchor?: string }).anchor]));
  interface Desc {
    id: string;
    label: string;
    kind: 'llm' | 'computed';
    model?: string;
    producer: 'mark' | 'enrichment';
  }
  const descOf = (
    def: { id: string; label: string; extractor?: unknown },
    producer: 'mark' | 'enrichment',
  ): Desc => {
    const ext = def.extractor as { kind?: string; model?: string } | undefined;
    const isLLM = ext?.kind === 'llm';
    return {
      id: def.id,
      label: def.label,
      kind: isLLM ? 'llm' : 'computed',
      model: isLLM ? ext?.model : undefined,
      producer,
    };
  };
  // Per-instance enrichments grouped by target mark; everything else is whole-daf.
  // Only WHOLE-DAF marks (Overview/Background/Tidbit/Bi'yun) are daf-level notes;
  // per-instance marks (pesukim/argument/rabbi/…) are EXTRACTORS — not daf-level
  // pieces — so they go in `marks` (the per-type header), NOT this group.
  const byTarget = new Map<string, Desc[]>();
  const wholeDafProducers: Desc[] = CODE_MARKS.filter(
    (m) => (m as { anchor?: string }).anchor === 'whole-daf',
  ).map((d) => descOf(d, 'mark'));
  for (const def of CODE_ENRICHMENTS.filter((e) => e.scope === 'local')) {
    const targetMark = (def as { target_mark?: string }).target_mark;
    if (targetMark && markAnchorById.get(targetMark) !== 'whole-daf') {
      const arr = byTarget.get(targetMark) ?? [];
      arr.push(descOf(def, 'enrichment'));
      byTarget.set(targetMark, arr);
    } else {
      wholeDafProducers.push(descOf(def, 'enrichment'));
    }
  }
  // Anchors for each per-instance target mark (instanceIdOf = the join key).
  const anchorsByMark = new Map<string, AnchorRef[]>();
  await Promise.all(
    [...byTarget.keys()].map(async (mid) => {
      const insts = await readMarkInstances(env, mid, tractate, page, lang);
      anchorsByMark.set(mid, await Promise.all(insts.map((inst) => anchorRefOf(mid, inst))));
    }),
  );
  // Index lookups: per-instance entries by (producer:instance); mark entries (no
  // instance id) by producer; whole-daf enrichment entries by the {fields:{}} id.
  const metaByPK = new Map<string, DafIndexEntryMeta>();
  const markMetaByP = new Map<string, DafIndexEntryMeta>();
  for (const m of metas) {
    if (m.i) metaByPK.set(`${m.p}:${m.i}`, m);
    else markMetaByP.set(m.p, m);
  }
  const wholeIid = await instanceIdOf({ fields: {} });
  const pieceOf = (d: Desc, meta: DafIndexEntryMeta | undefined): AnchorPiece => ({
    producerId: d.id,
    label: d.label,
    kind: d.kind,
    model: d.model,
    cached: !!meta,
    cost: meta?.c ?? null,
    cold_ms: meta?.ms ?? null,
    tokens: meta?.t ?? null,
  });

  // The per-instance marks themselves (the extractors) — one row each, keyed by
  // mark id (= the anchor type), for the place-type cluster header's telemetry.
  const marks: Record<string, AnchorPiece> = {};
  for (const m of CODE_MARKS) {
    if ((m as { anchor?: string }).anchor === 'whole-daf') continue;
    marks[m.id] = pieceOf(descOf(m, 'mark'), markMetaByP.get(m.id));
  }

  const placed: Array<{ piece: AnchorPiece; anchor: AnchorRef | null }> = [];
  for (const [mid, anchors] of anchorsByMark) {
    const producers = byTarget.get(mid) ?? [];
    for (const anchor of anchors) {
      for (const d of producers) {
        placed.push({ piece: pieceOf(d, metaByPK.get(`${d.id}:${anchor.instanceId}`)), anchor });
      }
    }
  }
  for (const d of wholeDafProducers) {
    const meta =
      d.producer === 'mark' ? markMetaByP.get(d.id) : metaByPK.get(`${d.id}:${wholeIid}`);
    placed.push({ piece: pieceOf(d, meta), anchor: null });
  }

  const { groups, wholeDaf } = groupByAnchor(placed);
  return {
    groups: [
      {
        anchor: {
          markId: WHOLE_DAF_ANCHOR,
          instanceId: '',
          label: 'Whole daf',
          segRange: null,
          instanceJson: { fields: {} },
        },
        pieces: wholeDaf,
      },
      ...groups,
    ],
    marks,
  };
}

// GET /api/daf-view/:tractate/:page — the warm read path (Phase 1). Returns ALL
// currently-cached pieces' CONTENT for the daf in ONE response (read-only; never
// generates), with completeness-aware Cache-Control so a fully-warm daf is
// served from the edge. The client renders warm pieces from this single fetch
// instead of firing ~16 /api/run calls; `cold` lists what still needs
// generation (the cold path keeps the existing per-piece machinery). See
// daf-view.ts. Enumeration mirrors the /api/daf-runs probe path (marks +
// whole-daf + per-instance local enrichments; the `argument` per-section facets
// are deferred for the same dual-instance reason).
app.get('/api/daf-view/:tractate/:page', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const lang: ContentLang = parseLang(c.req.query('lang'));

  // Sections whose range was repaired get their stale notes dropped once, so the
  // cold path below regenerates them from the corrected text.
  await settleRepairedSections(c.env, tractate, page, lang).catch(() => 0);

  const iid = await instanceIdOf({ fields: {} });
  const markAnchorById = new Map(CODE_MARKS.map((m) => [m.id, (m as { anchor?: string }).anchor]));
  // Argument SECTION enrichments are excluded EXCEPT argument.synthesis. It's the
  // only one warmed at load (the prefetch + DEEP_WARM_PLAN) and keyed by
  // slug(fields.title) — the same key the client computes from
  // argumentSynthInstance(section) (title is preserved through the section
  // adapter), the slug(title) join already proven by /api/daf-runs. Including it
  // lets a warm daf's argument cards render from the view instead of fanning out.
  // The others (argument.voices / argument.narrative / argument.background) are
  // demand-driven / dev-only — not fired at load and not in any warm surface — so
  // counting them would wrongly mark a daf incomplete (e.g. argument.narrative is
  // dev-only on-demand) and deny it the hard edge cache.
  const localEnrichments = CODE_ENRICHMENTS.filter(
    (e) =>
      e.scope === 'local' &&
      (e.target_mark !== 'argument' || e.id === 'argument.synthesis') &&
      producerRunsOn(e.id, tractate),
  );
  const perInstanceTargets = new Set(
    localEnrichments
      .map((e) => e.target_mark)
      .filter((m): m is string => !!m && markAnchorById.get(m) !== 'whole-daf'),
  );
  const instancesByMark = new Map<string, RawInstance[]>();
  await Promise.all(
    [...perInstanceTargets].map(async (mid) => {
      instancesByMark.set(mid, await readMarkInstances(c.env, mid, tractate, page, lang));
    }),
  );

  const pieces: Record<string, DafViewPiece> = {};
  const enumerated: EnumeratedPiece[] = [];
  // Translated stand-ins shown in `pieces` but not yet done; kept out of the
  // `cached` count so the reader's stall check sees progress when the real
  // notes replace them.
  let standIns = 0;
  const markCached = new Map<string, boolean>();
  // How many instances each mark had in THIS read. The per-instance lists
  // above were read a moment earlier; if a mark finished in between, the
  // earlier list is empty while this read has instances, and the enrichments
  // must count as missing, not as "nothing on this daf".
  const markInstanceCount = new Map<string, number>();

  // Marks — one cache entry each. (Awaited before the enrichments pass below, so
  // markCached is populated when the per-instance cold check reads it.)
  await Promise.all(
    CODE_MARKS.filter((def) => producerRunsOn(def.id, tractate)).map(async (def) => {
      const raw = await readCachedResult(
        c.env,
        keyForMark(def, tractate, page, markKeyLang(def, lang)),
      );
      // An entry whose parsed output lost the producer's top-level shape (model
      // drift stored before write-time validation existed) counts as COLD: the
      // reader re-runs it and the fresh write overwrites the junk.
      const res = raw && outputMatchesShallow(markOutputSchema(def), raw.parsed) ? raw : null;
      markCached.set(def.id, !!res);
      const parsedInstances = (res?.parsed as { instances?: unknown } | null)?.instances;
      markInstanceCount.set(def.id, Array.isArray(parsedInstances) ? parsedInstances.length : 0);
      // A translated stand-in is shown, but the daf still counts as missing it,
      // so opening the page writes the real note over it.
      if (res && isStandIn(res)) standIns += 1;
      // An experimental (dev-only) mark is never warmed, so an uncached one is
      // expected and must not hold the daf out of "complete".
      enumerated.push({
        producerId: def.id,
        cold: !res || isStandIn(res),
        demandDriven: notWarmedHere(def.id, c.env),
      });
      if (res) {
        pieces[pieceKey(def.id)] = {
          producerId: def.id,
          kind: 'mark',
          label: def.label ?? def.id,
          // Correct parsed output and its JSON content together, without
          // rewriting the cache or dropping rendering metadata.
          ...dafViewResultFields(await correctServedResult(res)),
        };
      }
    }),
  );

  // Enrichments — whole-daf (single entry) + per-instance (one per target instance).
  await Promise.all(
    localEnrichments.map(async (def) => {
      const targetMark = def.target_mark;
      const perInstance = !!targetMark && markAnchorById.get(targetMark) !== 'whole-daf';
      // Demand-driven (lazy) enrichments are fetched only when a reader opens the
      // card — an uncached one is expected, so it must not count against the daf's
      // view completeness (which gates the hard edge cache).
      // Experimental (dev-only) enrichments are treated the same way: never warmed.
      const demandDriven =
        (def as { demand_driven?: boolean }).demand_driven === true || notWarmedHere(def.id, c.env);
      if (perInstance) {
        const insts = instancesByMark.get(targetMark as string) ?? [];
        // Zero instances is "cold" ONLY if the parent mark itself isn't cached
        // yet (still warming). A cached-but-empty mark (this daf genuinely has no
        // pesukim/aggadata/…) is COMPLETE — nothing to render — so it must not
        // hold the whole view in the soft-cache tier forever.
        let anyCold =
          insts.length === 0
            ? !markCached.get(targetMark as string) ||
              (markInstanceCount.get(targetMark as string) ?? 0) > 0
            : false;
        await Promise.all(
          insts.map(async (inst) => {
            const instanceId = await instanceIdOf(inst);
            const raw = await readCachedResult(
              c.env,
              keyForEnrichment(def, instanceId, { tractate, page }, undefined, lang),
            );
            const res =
              raw && outputMatchesShallow(enrichOutputSchema(def), raw.parsed) ? raw : null;
            if (res && isStandIn(res)) {
              standIns += 1;
              anyCold = true;
            }
            if (res) {
              pieces[pieceKey(def.id, instanceId)] = {
                producerId: def.id,
                kind: 'enrichment',
                label: def.label,
                instanceId,
                instanceLabel: instanceLabel((inst as { fields?: Record<string, unknown> }).fields),
                ...dafViewResultFields(await correctServedResult(res)),
              };
            } else {
              anyCold = true;
            }
          }),
        );
        enumerated.push({ producerId: def.id, cold: anyCold, demandDriven });
      } else {
        const raw = await readCachedResult(
          c.env,
          keyForEnrichment(def, iid, { tractate, page }, undefined, lang),
        );
        const res = raw && outputMatchesShallow(enrichOutputSchema(def), raw.parsed) ? raw : null;
        if (res && isStandIn(res)) standIns += 1;
        enumerated.push({ producerId: def.id, cold: !res || isStandIn(res), demandDriven });
        if (res) {
          pieces[pieceKey(def.id)] = {
            producerId: def.id,
            kind: 'enrichment',
            label: def.label,
            ...dafViewResultFields(await correctServedResult(res)),
          };
        }
      }
    }),
  );

  const { complete, cold } = dafViewCompleteness(enumerated);
  // On an INCOMPLETE view the client polls, waiting on cold pieces to generate.
  // If AI spending is unavailable (out of credits / key cap / provider outage)
  // those pieces will never fill, so carry the sentinel into the payload: the
  // client's poll loop raises the shared "AI paused" banner and stops spinning
  // instead of waiting out its 12-minute cap. Only read it when it matters (a
  // complete, warm daf skips the KV read).
  const viewDown = complete ? null : await readAiDown(c.env.CACHE);
  // Honest progress for machine callers (the MCP bridge, direct API users): say
  // whether generation is running, where to re-read, and how long it takes,
  // instead of a bare `complete: false` that reads like a broken page.
  // `?generate=1` also STARTS generation when pieces are missing (the same
  // single-flighted envelope as POST /api/daf-generate), so one call does the
  // whole "read what's there, kick off the rest" dance. All additive; the
  // reader ignores these fields.
  const wantGenerate = c.req.query('generate') === '1';
  let generation: Record<string, unknown> = {};
  let generating = false;
  if (!complete) {
    if (wantGenerate) {
      const out = await startDafGeneration(c, tractate, page, lang);
      if (out.status === 404) return c.json(out.body, 404);
      generation = out.body;
      generating = generation.generating === true;
    } else if (c.env.CACHE) {
      generating = !!(await c.env.CACHE.get(dafGenSentinelKey(tractate, page, lang)));
    }
  }
  const progress = dafViewProgress({
    complete,
    generating,
    aiDown: !!viewDown,
    tractate,
    page,
    lang,
  });
  // A generate=1 read has a side effect; never let the edge replay it.
  c.header('Cache-Control', wantGenerate ? 'no-store' : dafViewCacheControl(complete));
  c.header('x-daf-view', complete ? 'complete' : 'partial');
  // [mem] instrumentation — daf-view is the prime OOM suspect: it materializes
  // every cached piece (incl. each per-instance enrichment's `deps_resolved`) for
  // one daf in memory, and a reader repolls it every ~8s through the cold-gen
  // window, so dense dapim can co-tenant several MB-scale materializations on one
  // 128 MB isolate. Serialize once (same cost as c.json), expose the size on
  // headers (so any daf is measurable on demand), and emit a breadcrumb —
  // Workers Observability (head_sampling_rate=1) captures it, so after an
  // exceededMemory alert the largest payloads in the window are queryable, and a
  // suspiciously large one is logged at WARN (`[mem] daf-view-large`) for a
  // trivial filter. Pure observability — no behaviour change.
  const pieceCount = Object.keys(pieces).length;
  const outPieces = lang !== 'en' && lang !== 'he' ? localizeGeography(pieces, lang) : pieces;
  const payload = JSON.stringify({
    tractate,
    page,
    lang,
    complete,
    total: enumerated.length,
    cached: pieceCount - standIns,
    cold,
    ...progress,
    ...generation,
    pieces: outPieces,
    ...(viewDown ? { aiUnavailable: true as const, reason: viewDown.reason } : {}),
  });
  const bytes = payload.length;
  const DAF_VIEW_LARGE_BYTES = 1_500_000;
  const large = bytes >= DAF_VIEW_LARGE_BYTES;
  c.header('x-daf-view-pieces', String(pieceCount));
  c.header('x-daf-view-bytes', String(bytes));
  c.header('content-type', 'application/json; charset=UTF-8');
  console[large ? 'warn' : 'log'](
    `[mem] daf-view${large ? '-large' : ''}`,
    JSON.stringify({ t: tractate, p: page, lang, pieces: pieceCount, bytes, complete }),
  );
  return c.body(payload);
});

// GET /api/daf-runs/:tractate/:page — the WATERFALL feed: every top-level piece
// run on this daf (all marks + the whole-daf enrichments) with its cached
// telemetry, read-only. The dev pipeline dock shows these as a network-style
// waterfall; clicking one drills into its dependency DAG via /api/run-tree.
// Whole-daf enrichments only (scope=local, not the per-section `argument`
// enrichments and not the global rabbi/place facets) so each row is one run.
app.get('/api/daf-runs/:tractate/:page', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const lang: ContentLang = parseLang(c.req.query('lang'));

  // FAST PATH: when a full backfill has marked this (daf, lang) complete (the
  // sentinel), serve from the daf-index — ONE list() + the per-instance mark
  // reads, skipping the ~200 per-instance KV probes the slow path does. The rows
  // are byte-identical to the probe path (pinned by tests/inspect-from-index).
  // No sentinel → fall through to the enumerate-and-probe path below (which
  // backfills + writes the sentinel, so the next view takes this branch).
  if (c.env.CACHE && (await c.env.CACHE.get(keyForDafIndexDone(tractate, page, lang)))) {
    try {
      const [runs, grouped] = await Promise.all([
        dafRunsFromIndexRows(c.env, tractate, page, lang),
        dafGroupsFromIndex(c.env, tractate, page, lang),
      ]);
      runs.sort((a, b) => (b.cold_ms ?? -1) - (a.cold_ms ?? -1));
      // `groups` (additive) is the by-anchor view, `marks` the per-type extractor
      // rows (for the place-type cluster headers); `runs` stays flat for the load
      // bar + old clients. The slow path below emits no groups → client falls
      // back to grouping `runs` flatly until the daf backfills.
      return c.json({
        tractate,
        page,
        lang,
        runs,
        groups: grouped.groups,
        marks: grouped.marks,
        source: 'index',
      });
    } catch {
      /* fall through to the probe path on any index-read error */
    }
  }

  // Every LOCAL enrichment (the global rabbi/place facets are entity pieces shown
  // elsewhere) EXCEPT the per-section `argument` facets. Those carry a dual
  // display/synth mark_input (argumentDisplayInstance drops the seg indices
  // argumentSynthInstance keys on), so their instance id needs separate
  // verification before we enumerate them here — every other per-instance mark
  // (pesukim, aggadata, halacha, argument-move, rabbi, places) round-trips
  // cleanly (the reader reshape preserves the fields instanceIdOf hashes).
  const localEnrichments = CODE_ENRICHMENTS.filter(
    (e) => e.scope === 'local' && e.target_mark !== 'argument' && producerRunsOn(e.id, tractate),
  );
  // The whole-daf instance id is the same for every whole-daf enrichment
  // ({fields:{}}), so hash it ONCE rather than per producer.
  const iid = await instanceIdOf({ fields: {} });
  // Per-instance enrichments (target mark is NOT whole-daf) are keyed one entry
  // per instance — enumerate the target mark's instances and aggregate, instead
  // of probing {fields:{}} (which never matched and reported a false miss). Read
  // each target mark's instance list once.
  const markAnchorById = new Map(CODE_MARKS.map((m) => [m.id, (m as { anchor?: string }).anchor]));
  const perInstanceTargets = new Set(
    localEnrichments
      .map((e) => e.target_mark)
      .filter((m): m is string => !!m && markAnchorById.get(m) !== 'whole-daf'),
  );
  const instancesByMark = new Map<string, RawInstance[]>();
  await Promise.all(
    [...perInstanceTargets].map(async (mid) => {
      instancesByMark.set(mid, await readMarkInstances(c.env, mid, tractate, page, lang));
    }),
  );
  const producers = [
    ...CODE_MARKS.filter((def) => producerRunsOn(def.id, tractate)).map((def) => ({
      def,
      isMark: true as const,
    })),
    ...localEnrichments.map((def) => ({ def, isMark: false as const })),
  ];
  // KV-overridden defs (Studio-authored, KV wins over code) change BOTH the
  // cache key (cache_version) and the current recipe — read the indexes once
  // and prefer the KV def per id, so the row reads the LIVE key and the
  // staleness verdict compares against the LIVE recipe. (KV-ONLY producers
  // still don't appear in this waterfall — it enumerates the code registry;
  // acceptable known limit, the prod KV registry is empty today.)
  const [kvEnrichList, kvMarkList] = await Promise.all([
    listEnrichments(c.env).catch(() => []),
    listMarks(c.env).catch(() => []),
  ]);
  const kvEnrichById = new Map(kvEnrichList.map((e) => [e.id, e]));
  const kvMarkById = new Map(kvMarkList.map((m) => [m.id, m]));

  // Read all producers' cached results in PARALLEL — ~46 KV gets at once instead
  // of serially (the serial loop made the waterfall take seconds on first open).
  const runs = await Promise.all(
    producers.map(async ({ def, isMark }) => {
      const kvEnrich = isMark ? undefined : kvEnrichById.get(def.id);
      const kvMark = isMark ? kvMarkById.get(def.id) : undefined;
      const ext = (kvEnrich ??
        kvMark ??
        (def.extractor as
          | { kind?: string; model?: string; system_prompt_he?: string }
          | undefined)) as { kind?: string; model?: string; system_prompt_he?: string } | undefined;
      const isLLM = kvEnrich || kvMark ? true : ext?.kind === 'llm';
      // Per-instance enrichment: aggregate across the target mark's instances
      // (each its own cached entry). One row that reads "3/3 cached · $0.004"
      // instead of a single {fields:{}} probe that always missed. Provenance dots
      // (authority/staleness) are per-entry and so left null on the aggregate.
      const targetMark = isMark ? undefined : (def as { target_mark?: string }).target_mark;
      if (!isMark && targetMark && markAnchorById.get(targetMark) !== 'whole-daf') {
        const edef = kvEnrich ?? def;
        const agg = await probeInstances(
          async (k) => (await readCachedResult(c.env, k)) as InspectEntry | null,
          (iidLocal) => keyForEnrichment(edef, iidLocal, { tractate, page }, undefined, lang),
          instancesByMark.get(targetMark) ?? [],
        );
        return {
          id: def.id,
          label: def.label,
          kind: isLLM ? 'llm' : 'computed',
          producer: 'enrichment' as const,
          model: isLLM ? ext?.model : undefined,
          cached: agg.cached,
          cold_ms: agg.cold_ms,
          cost: agg.cost,
          tokens: agg.tokens,
          instances: agg.instances,
          experimental: !!(def as { experimental?: boolean }).experimental,
          authority: null,
          staleness: null,
        };
      }
      const key = isMark
        ? keyForMark(kvMark ?? def, tractate, page, markKeyLang(kvMark ?? def, lang))
        : keyForEnrichment(kvEnrich ?? def, iid, { tractate, page }, undefined, lang);
      const res = await readCachedResult(c.env, key);
      // Additive provenance fields for the waterfall dots — cheap (no extra KV
      // reads; recipe-leg verdict only, the inputs leg needs the DAG's dep
      // reads and stays on /api/run-tree). Marks never stamp a recipe_hash, so
      // a cached mark is 'unknown'; an uncached row is null.
      const stored = res as StoredArtifact | null;
      const storedHash = res?.recipe_hash ?? stored?.provenance?.recipeHash ?? null;
      let staleness: Staleness | null = null;
      if (res) {
        if (!storedHash) staleness = 'unknown';
        else {
          // Current recipe from the LIVE def: the KV override when one exists
          // (already flat — same shape /api/stale hashes), else the code def
          // flattened. Hashing the code recipe for a KV-overridden producer
          // would report a false 'stale-recipe' against the wrong recipe.
          const flat = isMark
            ? null
            : (kvEnrich ?? adaptCodeEnrichment(def as SchemaEnrichmentDefinition));
          const current = flat ? await recipeHash(enrichmentRecipe(flat)) : null;
          staleness = !current ? 'unknown' : storedHash === current ? 'fresh' : 'stale-recipe';
        }
      }
      return {
        id: def.id,
        label: def.label,
        kind: isLLM ? 'llm' : 'computed',
        producer: isMark ? 'mark' : 'enrichment',
        model: isLLM ? ext?.model : undefined,
        cached: !!res,
        cold_ms: typeof res?.elapsed_ms === 'number' ? res.elapsed_ms : null,
        cost: inspectorCostOf(res as InspectEntry | null),
        tokens: tokensOfEntry(res),
        instances: undefined as { total: number; cached: number } | undefined,
        experimental: !!(def as { experimental?: boolean }).experimental,
        authority: stored ? authorityOf(stored) : null,
        staleness,
      };
    }),
  );
  // We only reach this (probe) path when the daf has NO completion sentinel, so
  // (re)backfill it off the request path (waitUntil — the response never waits):
  // this writes any missing index entries + the sentinel, flipping the NEXT view
  // to the fast index path. Covers both never-indexed dapim AND ones PR2
  // backfilled before sentinels existed (entries but no sentinel). Idempotent; a
  // concurrent second view may double-run it harmlessly.
  if (c.env.CACHE) {
    c.executionCtx.waitUntil(backfillDafIndex(c.env, tractate, page, lang).catch(() => {}));
  }
  runs.sort((a, b) => (b.cold_ms ?? -1) - (a.cold_ms ?? -1));
  return c.json({ tractate, page, lang, runs, source: 'probe' });
});

// Entity pieces (step 5): a first-class, addressable view of a "global" entity
// (rabbi / place), assembled READ-ONLY from its already-cached global
// enrichments. The pieces are keyed per-entity (daf-agnostic), so they're
// reachable here without a daf. Never triggers an LLM run — a piece is null
// until something warmed it. See src/lib/registry/entity.ts.
// Reads a cached GLOBAL enrichment by the SAME key the warm path writes:
// loadEnrichmentDef (code-fallback, not KV-only) + instanceIdOf(markInput)
// (which slug-ifies the name, e.g. 'Abaye' → 'abaye') + the daf-less global key.
// Pass the same markInput shape the card/warmer uses so the instance_id matches.
async function readGlobalPiece(
  env: Bindings,
  enrichmentId: string,
  markInput: unknown,
): Promise<unknown> {
  const def = await loadEnrichmentDef(env, enrichmentId);
  if (!def) return null;
  const instanceId = await instanceIdOf(markInput);
  const hit = await readCachedResult(env, keyForEnrichment(def, instanceId));
  return hit?.parsed ?? null;
}

// Like readGlobalPiece, but probes several candidate markInputs (one def
// load, parallel key reads) and returns the FIRST hit in candidate order.
// Needed because global rabbi pieces are keyed by whatever display name the
// warming surface used (instanceIdOf slug-ifies the name) — usually the
// canonical, but a daf's mark can carry a registry alias, and an entry
// warmed under "Rebbi Meir" must still be found when asked for via the slug.
async function readGlobalPieceFirst(
  env: Bindings,
  enrichmentId: string,
  markInputs: unknown[],
): Promise<unknown> {
  const def = await loadEnrichmentDef(env, enrichmentId);
  if (!def) return null;
  const hits = await Promise.all(
    markInputs.map(async (markInput) => {
      const instanceId = await instanceIdOf(markInput);
      const hit = await readCachedResult(env, keyForEnrichment(def, instanceId));
      return hit?.parsed ?? null;
    }),
  );
  return hits.find((h) => h != null) ?? null;
}

// 'relationships' is kept as a request name for existing callers; it now returns `connections` (the guessed tree is withdrawn).
const RABBI_ENTITY_FACETS = ['identity', 'connections', 'relationships', 'geography'] as const;
type RabbiEntityFacet = (typeof RABBI_ENTITY_FACETS)[number];

app.get('/api/entity/rabbi/:slug', async (c) => {
  const slug = canonicalSlug(c.req.param('slug'));
  const entry = await loadRabbiEntry(c.env.SAGE_GRAPH_DB, slug);
  if (!entry) return c.json({ error: 'not found' }, 404);
  // Facet selection (additive): ?facets=identity,geography limits which
  // pieces are assembled — the daf map only consumes identity+geography, and
  // probing relationships costs up to 8 extra KV reads (alias candidates)
  // per request for data the caller throws away. Unknown facet names are
  // ignored; no param (or nothing valid left) keeps the full default, so
  // existing consumers are unchanged.
  const requested = new Set(
    (c.req.query('facets') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((f): f is RabbiEntityFacet => (RABBI_ENTITY_FACETS as readonly string[]).includes(f)),
  );
  const want = (f: RabbiEntityFacet) => requested.size === 0 || requested.has(f);
  const name = entry.canonical;
  const nameHe = entry.canonicalHe ?? '';
  // Probe canonical first, then registry aliases (bounded — a handful of KV
  // reads per enrichment), so entries warmed under a daf's alias spelling
  // still surface here.
  const candidates = [name, ...(entry.aliases ?? []).filter((a) => a !== name)]
    .slice(0, 8)
    .map((n) => ({ name: n, nameHe }));
  const pieces: Record<string, unknown> = {};
  // Preserve the requested identity. Resolving the canonical name again can
  // select a different person when namesakes share a short name.
  if (want('identity')) pieces.identity = identifyRabbiEntry(slug, entry);
  const wantConnections = want('connections') || want('relationships');
  const [connections, geography] = await Promise.all([
    wantConnections
      ? loadConnections(c.env.ASSETS, slug, c.env.PUBLIC_ORIGIN ?? new URL(c.req.url).origin)
      : Promise.resolve(undefined),
    want('geography') && !('identityStatus' in entry)
      ? readGlobalPieceFirst(c.env, 'rabbi.geography', candidates)
      : Promise.resolve(null),
  ]);
  if (wantConnections) pieces.connections = connections;
  if (want('geography')) pieces.geography = geography;
  const piece: EntityPiece = {
    type: 'rabbi',
    id: slug,
    name,
    nameHe: nameHe || undefined,
    pieces,
  };
  return c.json(piece);
});

app.get('/api/entity/place/:name', async (c) => {
  const name = c.req.param('name');
  // The place mark instance is {fields:{name,...}} → instanceIdOf slug-ifies it.
  const markInput = { fields: { name } };
  const [profile, significance, figures] = await Promise.all([
    readGlobalPiece(c.env, 'places.profile', markInput),
    readGlobalPiece(c.env, 'places.significance', markInput),
    readGlobalPiece(c.env, 'places.figures', markInput),
  ]);
  if (!profile && !significance && !figures)
    return c.json({ error: 'not found (no cached pieces)' }, 404);
  const piece: EntityPiece = {
    type: 'place',
    id: name,
    name,
    pieces: { profile, significance, figures },
  };
  return c.json(piece);
});

// Content-hash staleness probe: does the cached output of a WHOLE-DAF enrichment
// still match its producer's current recipe? Compares the stored `recipe_hash`
// (stamped at generation) against recipeHash(currentDef). status:
//   fresh   — recipe unchanged since this was generated
//   stale   — the prompt/schema/model changed but cache_version wasn't bumped
//   unknown — cached before recipe_hash existed (re-warm to resolve)
//   miss    — nothing cached for this daf yet
// Read-only; the per-section enrichments need their instance, so this covers the
// whole-daf instance ({fields:{}}) — the overview/synthesis/background-pill cases.
app.get('/api/stale/:id/:tractate/:page', async (c) => {
  const id = c.req.param('id');
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const lang = parseLang(c.req.query('lang'));
  const def = await loadEnrichmentDef(c.env, id);
  if (!def) return c.json({ error: 'unknown enrichment' }, 404);
  // recipeHash is lang-agnostic (it spans both prompt sets), so comparing an EN
  // and a HE entry against the same current hash is valid; we just need the
  // right per-lang KEY to read the entry.
  const current = await recipeHash(enrichmentRecipe(def));
  const iid = await instanceIdOf({ fields: {} });
  const store = artifactStore(c.env);
  const key = store.keyFor(enrichKeyInfo(def), {
    instanceId: iid,
    unit: { work: tractate, unit: page },
    lang,
  });
  const hit = (await store.get(key)) as RunResultEnrichment | null;
  const cached = hit?.recipe_hash ?? null;
  // The recipe compare goes through store.staleness ('stale-recipe' → this
  // endpoint's 'stale'); 'miss' (nothing cached) and 'unknown' (pre-stamp
  // entry — keyed off the TOP-LEVEL recipe_hash, exactly as before) stay
  // handler-side so the JSON shape and tri-state are byte-identical.
  const status = !hit
    ? 'miss'
    : !cached
      ? 'unknown'
      : (await store.staleness(hit as StoredArtifact, { recipeHash: current })) === 'fresh'
        ? 'fresh'
        : 'stale';
  return c.json({
    id,
    tractate,
    page,
    lang,
    status,
    cached_recipe: cached,
    current_recipe: current,
  });
});

// --- Starting a generation ------------------------------------------------
// The Workflow trigger and POST /api/daf-generate now live in
// ./routes/daf-generate.
registerDafGenerateRoutes(app);

// Close the freshness loop: re-warm a changed producer + its full transitive
// dependents (the reverse-dependency cascade) on one daf. Enqueues a single
// warm-deep job restricted to the cascade; the consumer EVICTS the whole
// cascade's entries (evictCascadeEntries — not bypass_cache, so unchanged
// dependencies still cache-hit instead of re-paying) then regenerates the
// deep-warm surface (synthesis / suggested-questions / overview / narrative) via
// deepWarmDaf. Non-surface cascade members are evicted too, so nothing stale is
// served — they regenerate via a surface member's dependency resolution or on
// their next read. Trusted + budget-gated. Intended flow: edit a prompt →
// `/api/stale` shows `stale` → call this → the cascade regenerates.
app.post('/api/admin/rewarm/:id/:tractate/:page', async (c) => {
  if (!isTrustedRequest(c)) return c.json({ error: 'studio auth required' }, 403);
  if (!c.env.ENRICHMENT_QUEUE)
    return c.json({ error: 'ENRICHMENT_QUEUE binding not available' }, 503);
  const gate = await checkBudget(c.env, { custom: false });
  if (!gate.ok) {
    return c.json(
      {
        status: 'error',
        error: pauseErrorMessage(gate.scope),
        paused: true,
        scope: gate.scope,
        retryAfter: pauseRetryAfterSec(gate.until),
      },
      429,
    );
  }
  const id = c.req.param('id');
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const lang: ContentLang = parseLang(c.req.query('lang'));
  const rev = reverseDependencyIndex(await liveProducerNodes(c.env));
  const cascade = [id, ...transitiveDependents(rev, id)];
  const runId = `rewarm:${id}:${tractate}:${page}:${lang}:${Math.floor(Date.now() / 1000)}`
    .replace(/[^a-zA-Z0-9._:-]+/g, '_')
    .slice(0, 200);
  await c.env.ENRICHMENT_QUEUE.send({
    runId,
    warm_deep: true,
    rewarm_only: cascade,
    tractate,
    page,
    ...(lang !== 'en' ? { lang } : {}),
  });
  return c.json({ status: 'pending', runId, id, tractate, page, lang, cascade });
});

// --- Studio: enrichment definitions ---------------------------------------
// The enrichment CRUD now lives in ./routes/definitions.
registerEnrichmentDefRoutes(app);

// ===========================================================================
// Source slices — each is a small, independently cached view of the daf.
// Marks/enrichments declare which slices they need via `dependencies`; the
// runner only fetches what's actually referenced. Slice cache keys live in
// cache-keys.ts (no hand-built keys here).
// ===========================================================================

// GemaraSlice / CommentariesSlice shapes live in run-sources.ts (the source
// resolvers consume them); the cached fetchers stay here (they serve routes +
// other run paths too).
const SLICE_TTL_S = 30 * 24 * 3600;

// The two per-daf source slices, and the Sefaria segment pair behind them. Each
// reader indexes straight into these arrays, so a slice missing one is unusable
// and is better rebuilt; the prose fields are read with a default and stay
// optional. Rebuilding is cheap - these are assembled from other caches, with no
// model call.
const gemaraSliceShape = z.looseObject({
  segments_he: z.array(z.string()),
  // English is optional: the readers all guard it (daf-preamble checks it is an
  // array before using it) and tests/fixtures carry slices without it.
  segments_en: z.array(z.string()).optional(),
});

const commentariesSliceShape = z.looseObject({
  by_commentator: z.record(z.string(), z.looseObject({})),
});

// Coalesced across concurrent same-daf callers: a cold daf-open fires many
// runs at once and each would otherwise parse its own copy of the daf text
// into the shared isolate. The result is read-only to all callers.
function getGemaraSlice(
  env: Bindings,
  tractate: string,
  page: string,
  bypass: boolean,
): Promise<GemaraSlice> {
  return coalesce(`slice:gemara:${tractate}:${page}:${bypass}`, async () => {
    // The key lowercases the tractate, so a lookalike of a Yerushalmi name
    // would read and write the real Yerushalmi page's slice.
    if (looksLikeYerushalmi(tractate) && !isYerushalmiTractate(tractate)) {
      throw new Error(`unknown tractate: ${tractate}`);
    }
    const cache = env.CACHE;
    // A Yerushalmi slice is built from the saved page each time (a cheap read),
    // never saved itself: a saved slice would keep stale text for 30 days.
    const sliceCache = isYerushalmiTractate(tractate) ? undefined : cache;
    const key = keyForGemara(tractate, page);
    if (sliceCache && !bypass) {
      const cached = await kvGetJSONAs<GemaraSlice>(sliceCache, key, gemaraSliceShape);
      if (cached) return cached;
    }
    const [hb, sef, segs] = await Promise.all([
      getHebrewBooksDafCached(cache, tractate, page),
      getSefariaPageCached(cache, tractate, page),
      getSefariaSegmentsCached(cache, tractate, page),
    ]);
    // A Yerushalmi page has one source. If it could not be read, fail the run
    // (it retries) rather than write notes about empty text.
    if (isYerushalmiTractate(tractate) && !sef?.mainText.hebrew) {
      throw new Error(`${tractate} ${page}: the page text could not be read`);
    }
    const slice: GemaraSlice = {
      tractate,
      page,
      hebrew: hb?.main ?? sef?.mainText.hebrew ?? '',
      english: sef?.mainText.english ?? '',
      segments_he: (segs?.he ?? []).map(stripHtmlServer),
      segments_en: (segs?.en ?? []).map(stripHtmlServer),
    };
    if (sliceCache) {
      await sliceCache.put(key, JSON.stringify(slice), { expirationTtl: SLICE_TTL_S });
    }
    return slice;
  });
}

// The single biggest per-run source object: the full rishonim commentary
// bundle runs to several MB on a dense daf. Coalesced so concurrent same-daf
// runs share ONE parsed copy in the isolate instead of each materializing its
// own (the root of the 128 MB OOM on cold dapim). Read-only to all callers.
function getCommentariesSlice(
  env: Bindings,
  tractate: string,
  page: string,
  bypass: boolean,
): Promise<CommentariesSlice> {
  return coalesce(`slice:commentaries:${tractate}:${page}:${bypass}`, async () => {
    const cache = env.CACHE;
    const isYerushalmi = isYerushalmiTractate(tractate);
    // As in getGemaraSlice: a Yerushalmi slice is rebuilt from the saved page.
    const sliceCache = isYerushalmi ? undefined : cache;
    const key = keyForCommentaries(tractate, page);

    const attachSideColumns = async (
      by: Record<string, { hebrew: string; english: string; ref: string }>,
    ): Promise<boolean> => {
      if (isYerushalmi) return false;
      const sefariaPage = await getSefariaPageCached(cache, tractate, page);
      let added = false;
      if (
        !by.Rashi &&
        sefariaPage?.rashi &&
        (sefariaPage.rashi.hebrew || sefariaPage.rashi.english)
      ) {
        by.Rashi = {
          hebrew: sefariaPage.rashi.hebrew ?? '',
          english: sefariaPage.rashi.english ?? '',
          ref: `Rashi on ${tractate} ${page}`,
        };
        added = true;
      }
      if (
        !by.Tosafot &&
        sefariaPage?.tosafot &&
        (sefariaPage.tosafot.hebrew || sefariaPage.tosafot.english)
      ) {
        by.Tosafot = {
          hebrew: sefariaPage.tosafot.hebrew ?? '',
          english: sefariaPage.tosafot.english ?? '',
          ref: `Tosafot on ${tractate} ${page}`,
        };
        added = true;
      }
      return added;
    };

    if (sliceCache && !bypass) {
      const cached = await kvGetJSONAs<CommentariesSlice>(sliceCache, key, commentariesSliceShape);
      if (cached) {
        // Older cached Bavli slices predated Rashi/Tosafot inclusion; backfill
        // them from the already-cached Sefaria page bundle without changing the
        // slice key.
        if (!('Rashi' in cached.by_commentator) && !('Tosafot' in cached.by_commentator)) {
          const merged: CommentariesSlice = {
            ...cached,
            by_commentator: { ...cached.by_commentator },
          };
          if (await attachSideColumns(merged.by_commentator)) {
            await sliceCache.put(key, JSON.stringify(merged), { expirationTtl: SLICE_TTL_S });
            return merged;
          }
        }
        return cached;
      }
    }
    // Rishonim arrive as per-comment, segment-anchored entries; collapse them
    // into the per-commentator { hebrew, english, ref } map this slice exposes
    // to enrichment prompts, alongside Rashi and Tosafot from the daf bundle.
    const [bundle] = await Promise.all([getRishonimCached(cache, tractate, page)]);
    const by_commentator: Record<string, { hebrew: string; english: string; ref: string }> = {};
    await attachSideColumns(by_commentator);
    for (const c of bundle ?? []) {
      const ex = by_commentator[c.label];
      if (ex) {
        ex.hebrew = `${ex.hebrew} ${c.hebrew}`.trim();
        ex.english = `${ex.english} ${c.english}`.trim();
      } else {
        by_commentator[c.label] = { hebrew: c.hebrew, english: c.english, ref: c.ref };
      }
    }
    const slice: CommentariesSlice = { tractate, page, by_commentator };
    if (sliceCache) {
      await sliceCache.put(key, JSON.stringify(slice), { expirationTtl: SLICE_TTL_S });
    }
    return slice;
  });
}

/** Cap a long passage so the prompt stays bounded — a whole Yerushalmi halacha
 *  can run thousands of words; we only need enough to compare against the daf. */
function truncateForPrompt(s: string, max: number): string {
  const clean = s.trim();
  return clean.length > max ? `${clean.slice(0, max).trimEnd()} …` : clean;
}

/**
 * Format the grounded Yerushalmi context for the {{yerushalmi}} placeholder:
 * the parallel Jerusalem Talmud passage(s) located via the shared mishnah (real
 * Hebrew + English, HTML stripped, length-capped), then the dafyomi.co.il
 * Yerushalmi study notes for the daf when present. Returns a clear "none"
 * sentinel when the daf has no Yerushalmi parallel (most of Kodashim/Taharot),
 * so the producer knows the absence is real rather than a fetch gap.
 */
/** Strip Sefaria footnote markup + tags so a Yerushalmi passage reads clean. */
function cleanYerushalmiText(s: string): string {
  return stripHtmlServer(
    s.replace(/<sup[^>]*>[\s\S]*?<\/sup>/g, '').replace(/<i class="footnote">[\s\S]*?<\/i>/g, ''),
  ).trim();
}

/** A curated Bavli<->Yerushalmi parallel for a daf, with the Yerushalmi text
 *  fetched + its editorial title/summary. The grounding-confidence tier above
 *  the mishnah-mapping (a human curated this exact cross-reference). */
interface CuratedYerushalmiPassage {
  ref: string;
  title: string;
  summary: string;
  url: string;
  bavliAnchor: string;
  hebrew: string;
  english: string;
}

/** Fetch the Yerushalmi text for curated parallels on a daf (few per daf, often
 *  0-1). Each failure contributes nothing. */
async function fetchCuratedYerushalmi(
  parallels: CuratedYerushalmiParallel[],
): Promise<CuratedYerushalmiPassage[]> {
  const flat = (x: unknown): string =>
    Array.isArray(x) ? x.map(flat).join(' ') : typeof x === 'string' ? x : '';
  const out: CuratedYerushalmiPassage[] = [];
  await Promise.all(
    parallels.map(async (p) => {
      try {
        const res = await sefariaAPI.getText(p.yerushalmi, { context: 0 });
        out.push({
          ref: p.yerushalmi,
          title: p.title,
          summary: p.summary,
          url: p.url,
          bavliAnchor: p.bavli,
          hebrew: cleanYerushalmiText(flat(res.he)),
          english: cleanYerushalmiText(flat(res.text)),
        });
      } catch {
        /* skip on fetch failure */
      }
    }),
  );
  return out;
}

function formatYerushalmiForPrompt(
  bundle: Awaited<ReturnType<typeof getYerushalmiCached>>,
  curated: CuratedYerushalmiPassage[],
  outline: Awaited<ReturnType<typeof buildYerushalmiOutline>>,
  floor: YerushalmiFloorGroup[],
): string {
  // Curated parallels first — a human confirmed this exact cross-reference, so
  // it's the highest-confidence grounding (and often cross-tractate, which the
  // mishnah-mapping can't find).
  const curatedBlocks = curated.map((c) => {
    const he = truncateForPrompt(c.hebrew, 1600);
    const en = truncateForPrompt(c.english, 2000);
    return `[${c.ref}] CONFIRMED curated parallel — "${c.title}" (anchors Bavli ${c.bavliAnchor}). Editorial note: ${c.summary}\nHE: ${he}\nEN: ${en}`.trim();
  });
  const mishnahBlocks = bundle.map((y) => {
    const he = truncateForPrompt(stripHtmlServer(y.hebrew), 1400);
    const en = truncateForPrompt(stripHtmlServer(y.english), 1800);
    const range =
      y.anchorStartSeg === y.anchorEndSeg
        ? `Bavli segment ${y.anchorStartSeg}`
        : `Bavli segments ${y.anchorStartSeg}-${y.anchorEndSeg}`;
    return `[${y.ref}] (parallels ${range}, via ${y.mishnahRef})\nHE: ${he}\nEN: ${en}`.trim();
  });
  // The ALIGNED dafyomi outline — the richest grounding for stating DIFFERENCES:
  // a clean English point-by-point summary of exactly what the Yerushalmi says,
  // EACH POINT TAGGED with the Bavli segment [N] it parallels (or [diverges] when
  // the Yerushalmi goes its own way). This lets the producer contrast the two
  // part-by-part instead of in the aggregate.
  const outlineLines: string[] = [];
  let lastTopic: string | null = null;
  for (const p of outline) {
    if (!p.en) continue;
    if (p.topic && p.topic !== lastTopic) {
      lastTopic = p.topic;
      outlineLines.push(`• ${p.topic}${p.yerushalmiRef ? ` (${p.yerushalmiRef})` : ''}`);
    }
    const where = p.segIdx != null ? `[Bavli seg ${p.segIdx}]` : `[diverges]`;
    const he = truncateForPrompt(p.he, 240);
    outlineLines.push(
      `    ${where} ${p.label ?? ''} ${truncateForPrompt(p.en, 320)}${he ? `  | HE: ${he}` : ''}`
        .replace(/\s+/g, ' ')
        .trim(),
    );
  }

  if (curatedBlocks.length === 0 && mishnahBlocks.length === 0 && outlineLines.length === 0) {
    return '(no Yerushalmi parallel found for this daf)';
  }
  const out: string[] = [];
  // REQUIRED ANCHORS first — the spans where a long phrase is PROVABLY shared
  // between the two Talmuds (a shared mishnah/baraita). The model must emit one
  // instance per anchor; the prompt rules below make this mandatory. This is what
  // fixes the under-firing: WHERE is decided deterministically, the model only
  // writes the differences.
  if (floor.length) {
    const reqLines = floor.map((g) => {
      const span =
        g.startSegIdx === g.endSegIdx
          ? `Bavli segment ${g.startSegIdx}`
          : `Bavli segments ${g.startSegIdx}-${g.endSegIdx}`;
      const ref = g.yerushalmiRef ? ` parallels ${g.yerushalmiRef}` : '';
      const phrase = g.excerpt ? ` — shared verbatim phrase: "${g.excerpt}"` : '';
      return `- ${span}${ref}${phrase}`;
    });
    out.push(
      'REQUIRED ANCHORS (each is a Bavli span that shares a long verbatim phrase with the Yerushalmi — a shared mishnah/baraita, proven by alignment). You MUST return one instance for EACH, using its segment range, and write its `differences` (if the two are essentially identical there, say so plainly):\n' +
        reqLines.join('\n'),
    );
  }
  if (outlineLines.length) {
    out.push(
      'ALIGNED YERUSHALMI OUTLINE (dafyomi.co.il "Yerushalmi to Match"; each point is tagged with the Bavli segment [N] it parallels verbatim, or [diverges] where the Yerushalmi differs — USE THIS to state specific, part-by-part differences):\n' +
        outlineLines.join('\n'),
    );
  }
  const blocks = [...curatedBlocks, ...mishnahBlocks];
  if (blocks.length)
    out.push(`Full parallel Yerushalmi passage(s):\n${blocks.join('\n\n---\n\n')}`);
  return out.join('\n\n===\n\n');
}

/**
 * Substitute {{placeholders}} in a prompt template with values from `vars`.
 * Missing placeholders render as empty strings (per shared template
 * convention; loud failure is annoying when iterating). Supported:
 *   {{tractate}} {{page}} {{hebrew}} {{english}} {{gemara}} {{commentaries}}
 *   {{segments_he}}    — segments numbered [0], [1], ...
 *   {{segments_en}}    — same shape
 *   {{mark_input}}     — JSON-stringified mark input (for enrichments)
 *   {{depends.<id>}}   — JSON-stringified output of a dependency enrichment
 *   {{anchors.<id>}}   — JSON-stringified instance list of a dependency mark
 */
function renderTemplate(tpl: string, vars: Record<string, unknown>): string {
  return tpl.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, key: string) => {
    if (key === 'segments_he' && Array.isArray(vars.segments_he)) {
      return (vars.segments_he as string[]).map((s, i) => `[${i}] ${s}`).join('\n');
    }
    if (key === 'segments_en' && Array.isArray(vars.segments_en)) {
      return (vars.segments_en as string[]).map((s, i) => `[${i}] ${s}`).join('\n');
    }
    if (key.startsWith('depends.')) {
      const id = key.slice('depends.'.length);
      const deps = (vars.depends ?? {}) as Record<string, unknown>;
      const v = deps[id];
      return v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v, null, 2);
    }
    if (key.startsWith('anchors.')) {
      const id = key.slice('anchors.'.length);
      const a = (vars.anchors ?? {}) as Record<string, unknown>;
      const v = a[id];
      return v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v, null, 2);
    }
    const v = vars[key];
    if (v === undefined || v === null) return '';
    return typeof v === 'string' ? v : JSON.stringify(v);
  });
}

// ===========================================================================
// Definition lookup — KV first, then code-defined fallback; both shapes
// adapted to what the runner expects. The single resolution implementation
// lives in producer-registry.ts (resolve → Producer → project back); the
// `loadMarkDef` / `loadEnrichmentDef` imported at the top of this file are
// thin, behavior-identical projections over it.
// ===========================================================================

// ===========================================================================
// Dependency resolution — walks `dependencies` and feeds the prompt template.
// Mark deps are run via runMarkOnce (cached by daf); enrichment deps via
// runEnrichmentOnce (cached by instance + scope). Source slices come from the
// helpers above.
// ===========================================================================

interface RunCtx {
  env: Bindings;
  url: string;
  ctx: WaitUntilCtx;
  /** Output language for enrichment prompts + cache keys. Flows from the
   *  JobMessage through the whole dependency tree so a Hebrew bio's upstream
   *  (relationships, geography, …) are generated in Hebrew too. Marks ignore
   *  it. Defaults to 'en' at every construction site. */
  lang: ContentLang;
  /** Partial rebuild of `markId`: fan its parent mark out over ONLY these
   *  sections (`start-end`), skip reading `markId`'s own stored entry, and do not
   *  persist the result (it is a fragment; the caller merges it). Every OTHER
   *  entry, including the parent mark, is read from the cache as usual. */
  fanOutOnly?: { markId: string; ranges: ReadonlySet<string> };
}

// The walk itself (ResolvedInputs assembly, cycle detection, fanOut, the
// sourcesOnly transitive closure) is corpus-agnostic and lives in
// @corpus/core/run/producer-run; the source-text resolvers ('gemara',
// 'commentaries', 'context', …) live in ./run-sources. This file wires the
// two together: the resolvers wrap helpers that stay index-private (they also
// serve routes / other run paths), and the recursion ports point back at
// runEnrichmentOnce / runMarkOnce below.
const RUN_SOURCE_RESOLVERS = buildSourceResolvers({
  getGemaraSlice,
  getCommentariesSlice,
  readMarkInstances,
  computeDafBridge,
  fetchCuratedYerushalmi,
  buildYerushalmiOutline,
  formatYerushalmiForPrompt,
});

const RESOLVE_PORTS: ResolveInputsPorts<RunCtx, EnrichmentDefinition, SchemaMarkDefinition> = {
  sources: RUN_SOURCE_RESOLVERS,
  defaultSource: 'gemara',
  loadEnrichmentDef: (rc, id) => loadEnrichmentDef(rc.env, id),
  loadMarkDef: (rc, id) => loadMarkDef(rc.env, id),
  runEnrichment: (rc, def, tractate, page, markInput, bypassCache, parentChain) =>
    runEnrichmentOnce(rc, def, tractate, page, markInput, bypassCache, undefined, parentChain),
  runMark: (rc, def, tractate, page, bypassCache) =>
    runMarkOnce(rc, def, tractate, page, bypassCache),
};

export async function resolveDependencies(
  rc: RunCtx,
  dependencies: ReadonlyArray<EnrichmentDependency> | ReadonlyArray<MarkDependency> | undefined,
  tractate: string,
  page: string,
  markInput: unknown,
  bypassCache: boolean,
  parentChain: ReadonlySet<string>,
  /** When true, resolve ONLY the deterministic source TEXTS (gemara /
   *  commentaries / mishna / halacha-refs / yerushalmi-text / context — all
   *  cached KV reads, no LLM). Instead of RUNNING the `{enrichment}` / `{mark}`
   *  deps (which would generate), it recurses into them to gather their
   *  transitive source closure — so an aggregate surfaces every text feeding its
   *  whole tree. Used by the read-only /api/run-sources inspector endpoint, so
   *  opening the dev inspector never re-runs a model. */
  sourcesOnly = false,
): Promise<ResolvedInputs> {
  return resolveInputs(
    RESOLVE_PORTS,
    rc,
    dependencies,
    tractate,
    page,
    markInput,
    bypassCache,
    parentChain,
    sourcesOnly,
  );
}

// ===========================================================================
// Run helpers — one per kind, both KV-cached via cache-keys.ts.
// ===========================================================================

interface RunResult {
  content: string;
  reasoning?: string;
  parsed: unknown;
  parse_error: string | null;
  model: string;
  transport: string;
  attempts: number;
  usage: unknown;
  elapsed_ms: number;
  prompt_chars: number;
  resolved: { system_prompt: string; user_prompt: string };
  cache_hit: boolean;
  // Deterministic post-generation lint issues. Currently populated for
  // pesukim.synthesis (missing-Hebrew-excerpt). Empty array means clean.
  // Holds only the `hard` issues that gate the cache write.
  lint_issues?: unknown[];
  // Full standardized check-layer output (all severities, including `soft`
  // observe-only checks like anchor-verbatim / partition-clean / edge-integrity).
  // Never gates; surfaced for quality observation before a check is promoted.
  check_issues?: unknown[];
  // Content hash of the producer's recipe (extractor [+ render]) at the moment
  // this was generated — see recipeHash() in cache-keys.ts. Lets a reader detect
  // that the cached value predates a prompt/schema edit even when cache_version
  // wasn't bumped (GET /api/stale/...). Absent on entries written before this.
  recipe_hash?: string;
  // What this entry cost to GENERATE, stamped at write time. The cache is
  // permanent, so this makes it the durable per-daf / per-version cost record:
  // "what did the current version of daf X cost" = sum over its entries' cost;
  // "earlier versions" = sum over the superseded-version keys. Absent on
  // computed (no-LLM) marks and on entries written before this field existed.
  cost?: CostStamp;
}

/** Generation cost stamped onto a cache entry — the permanent per-entry ledger. */
interface CostStamp {
  /** OpenRouter billed USD (net of prompt-cache); null on Workers AI / unpriced. */
  billedUsd: number | null;
  /** List-price estimate total; null when the model has no known rate. */
  estimatedUsd: number | null;
  /** Estimate split so input-vs-output dollars are answerable per entry. */
  costInUsd: number | null;
  costOutUsd: number | null;
  tokensIn: number;
  tokensOut: number;
  lang: ContentLang;
  cacheVersion: string;
  computedAt: number;
}

/** Build the per-entry cost stamp from a completed LLM result. Reuses the same
 *  pricing helpers as the budget guard and daily rollup so every cost figure in
 *  the system is computed one way. */
function costStampOf(
  model: string | undefined,
  usage: LLMUsage | null | undefined,
  lang: ContentLang,
  cacheVersion: string,
): CostStamp {
  const { input, output } = normalizeUsage(usage as Parameters<typeof normalizeUsage>[0]);
  const { costInUsd, costOutUsd } = costSplitUsd(
    model,
    usage as Parameters<typeof costSplitUsd>[1],
  );
  const billed = usage && typeof usage.cost === 'number' ? usage.cost : null;
  return {
    billedUsd: billed,
    estimatedUsd: priceCostUsd(model, usage as Parameters<typeof priceCostUsd>[1]),
    costInUsd,
    costOutUsd,
    tokensIn: input,
    tokensOut: output,
    lang,
    cacheVersion,
    computedAt: Date.now(),
  };
}

interface RunResultEnrichment extends RunResult {
  deps_resolved?: Record<string, unknown>;
  anchors_resolved?: Record<string, unknown>;
  /** Segment range (`${startSegIdx}-${endSegIdx}`) this section enrichment was
   *  computed for. Section enrichments (def.mark==='argument') are cache-keyed
   *  by the section TITLE — a volatile LLM label that can reattach to a
   *  different range on re-extraction — so we stamp the range and refuse a
   *  cache hit whose stamp doesn't match the section being requested. Absent on
   *  non-section enrichments and on entries predating the stamp. */
  section_range?: string;
}

// ===========================================================================
// ArtifactStore — the ONE storage chokepoint for producer outputs (the
// `mark:` / `enrich:` keys). Key derivation delegates to the frozen
// cache-keys contract via talmudLegacyKeyScheme (byte parity locked by
// store-key-parity.test.ts); reads keep readCachedResult's exact semantics
// (null on miss, null on corrupt JSON); writes enforce the HUMAN-EDIT GUARD
// (ArtifactStore.put — a human-authored entry is never overwritten by
// rule/AI output). Source-cache keys (ctx:*, sefaria-bundle:*, …) and the
// `job:{runId}` polling records are NOT artifacts and stay on direct KV.
// ===========================================================================

const ARTIFACT_SCHEME = talmudLegacyKeyScheme();
/** Key-derivation-only backing when CACHE is absent: every read misses and
 *  writes/evictions are no-ops — the same observable behavior the direct-KV
 *  sites had behind their `if (!env.CACHE)` guards. */
const NOOP_KV: KVStore = {
  get: async () => null,
  put: async () => {},
  delete: async () => {},
};
function artifactStore(env: Bindings): ArtifactStore {
  return new ArtifactStore(env.CACHE ?? NOOP_KV, ARTIFACT_SCHEME);
}

/** ProducerKeyInfo for a loaded mark def. The store derives hasHePrompt from
 *  the extractor's system_prompt_he, which is what applies the production
 *  he-collapse rule (a lang='he' request keys onto ':he' only when the mark
 *  has a Hebrew prompt; otherwise it collapses to the English key). */
/** The language a mark's cache entry is keyed under. An LLM mark keys by the
 *  requested language; a computed mark has no language and stays on 'en'. */
export function markKeyLang(def: { extractor?: unknown }, lang: ContentLang): ContentLang {
  return (def.extractor as { kind?: string } | undefined)?.kind === 'computed' ? 'en' : lang;
}

function markKeyInfo(def: SchemaMarkDefinition) {
  return {
    id: def.id,
    cacheVersion: def.cache_version,
    scope: 'local' as const,
    key_shape: 'mark' as const,
    recipe: { extractor: def.extractor },
  };
}

/** ProducerKeyInfo for a loaded enrichment def. The scheme applies the daf to
 *  the key per def.scope (local uses tractate+page, global omits it) exactly
 *  as the legacy keyForEnrichment call sites did. */
function enrichKeyInfo(def: EnrichmentDefinition) {
  return {
    id: def.id,
    cacheVersion: def.cache_version,
    scope: def.scope,
    key_shape: 'enrich' as const,
  };
}

/** The daf's Hebrew segments from CACHE ONLY. A miss returns null rather than
 *  fetching: a warm read must never add a remote call. */
async function cachedSegmentsHe(
  env: Bindings,
  tractate: string,
  page: string,
): Promise<string[] | null> {
  // A Yerushalmi slice is not saved (see getGemaraSlice); read the saved page.
  if (isYerushalmiTractate(tractate)) {
    const saved = await readSavedYerushalmiPage(env.CACHE, tractate, page);
    return saved ? yerushalmiSegments(saved).he.map(stripHtmlServer) : null;
  }
  const source = await kvGetJSONAs<GemaraSlice>(
    env.CACHE,
    keyForGemara(tractate, page),
    gemaraSliceShape,
  );
  if (source) return source.segments_he;
  // Opening a daf refreshes this source even after the generation slice expires.
  const segs = await kvGetJSONAs<{ he: string[] }>(
    env.CACHE,
    keyForSefariaSegments(tractate, page),
    sefariaSegmentsShape,
  );
  return segs ? segs.he.map(stripHtmlServer) : null;
}

/** Stored argument sections whose range was fixed after the daf was generated
 *  (#714), healed on read: the deterministic re-anchorer re-runs over the stored
 *  output. No model call, no cache write, no change to any cache key — see
 *  lib/place/repair.ts for why that holds. The moves ride along: they point at
 *  their section by range, so they are remapped from the same stored sections. */
async function repairSectionRangesOnRead(
  env: Bindings,
  stored: RunResult,
  m: RegExpExecArray,
): Promise<RunResult> {
  const [, markId, tractateSlug, page] = m;
  const tractate = canonicalTractateName(tractateSlug);
  const segments = await cachedSegmentsHe(env, tractate, page);
  if (!segments) return stored;
  let parsed: unknown = stored.parsed;
  let changes: RangeChange[];
  if (markId === 'argument') {
    ({ parsed, changes } = repairArgumentSections(stored.parsed, segments));
  } else {
    // argument-move: derive the range changes from the stored argument sections.
    const argDef = CODE_MARKS.find((d) => d.id === 'argument');
    if (!argDef) return stored;
    const lang = parseLang(m[0].split(':')[3]);
    const arg = await artifactStore(env).get(
      keyForMark(argDef, tractate, page, markKeyLang(argDef, lang)),
    );
    if (!arg || authorityOf(arg) === 'human') return stored;
    ({ changes } = repairArgumentSections((arg as RunResult).parsed, segments));
    parsed = remapMoveSections(stored.parsed, changes);
  }
  if (changes.length === 0 || parsed === stored.parsed) return stored;
  return { ...stored, parsed, content: JSON.stringify(parsed) } as RunResult;
}

/** Regenerate the moves of only the sections whose range was repaired, and splice
 *  them into the stored moves. Runs in the queue consumer (the reader never
 *  generates). One cheap model call per changed section, with the same
 *  section-at-a-time generator a full run uses; nothing else is regenerated and
 *  the fragment itself is never saved. A human-edited entry is left alone. */
async function rebuildSectionMoves(
  rc: RunCtx,
  tractate: string,
  page: string,
  changes: RangeChange[],
): Promise<{ rebuilt: number; skipped?: string }> {
  const def = await loadMarkDef(rc.env, 'argument-move');
  if (!def) return { rebuilt: 0, skipped: 'no argument-move definition' };
  if (changes.length === 0) return { rebuilt: 0, skipped: 'no changes' };
  const key = keyForMark(def, tractate, page, markKeyLang(def, rc.lang));
  const stored = await artifactStore(rc.env).get(key);
  if (!stored) return { rebuilt: 0, skipped: `no stored moves at ${key}` };
  if (authorityOf(stored) === 'human')
    return { rebuilt: 0, skipped: 'moves were edited by a person' };
  const only = new Set(changes.map((c) => `${c.to[0]}-${c.to[1]}`));
  const partial = await runMarkOnce(
    { ...rc, fanOutOnly: { markId: def.id, ranges: only } },
    def,
    tractate,
    page,
    false,
  );
  const fresh = partial.parsed as { instances?: unknown[] } | null;
  if (!fresh || !Array.isArray(fresh.instances) || fresh.instances.length === 0) {
    return {
      rebuilt: 0,
      skipped: `generation returned no moves (cache_hit=${String(partial.cache_hit)}, content=${String(partial.content).slice(0, 120)})`,
    };
  }
  const merged = mergeRebuiltMoves((stored as RunResult).parsed, fresh, changes);
  await writeCachedResult(rc.env, key, {
    ...(stored as RunResult),
    parsed: merged,
    content: JSON.stringify(merged),
  } as RunResult);
  return { rebuilt: fresh.instances.length };
}

/** Rebuild-on-open for sections the range repair moved. The notes built on a
 *  section (synthesis, voices, narrative) were made from the OLD range's text.
 *  The first time a daf is read after its ranges were repaired, drop the stored
 *  notes for just the sections whose range changed. The page's normal cold path
 *  then regenerates them when someone opens the daf (synthesis) or the card
 *  (voices, narrative), from the corrected text. Nothing is regenerated here.
 *
 *  Guards: only when AI spending is available (never delete notes that cannot be
 *  rebuilt), a per-daf marker is written BEFORE anything is deleted (so a
 *  regenerated note is never deleted again), and a human edit is never evicted.
 *  Returns how many entries were dropped. */
export async function settleRepairedSections(
  env: Bindings,
  tractate: string,
  page: string,
  lang: ContentLang,
): Promise<number> {
  if (!env.CACHE) return 0;
  const argDef = CODE_MARKS.find((d) => d.id === 'argument');
  if (!argDef) return 0;
  const store = artifactStore(env);
  const stored = await store.get(keyForMark(argDef, tractate, page, markKeyLang(argDef, lang)));
  if (!stored || authorityOf(stored) === 'human') return 0;
  const segments = await cachedSegmentsHe(env, tractate, page);
  if (!segments) return 0;
  const { changes, changedIndexes } = repairArgumentSections(
    (stored as RunResult).parsed,
    segments,
  );
  if (changes.length === 0) return 0;

  const markerKey = `section-settle:v1:${slugDaf(tractate, page)}:${lang}`;
  if (await env.CACHE.get(markerKey)) return 0;
  // Never delete notes we cannot regenerate: wait until spending is available.
  if ((await resolveAiDown(env)) || !(await checkBudget(env, { custom: false })).ok) return 0;
  await env.CACHE.put(markerKey, JSON.stringify({ at: Date.now(), changes }));

  const insts = (stored as RunResult).parsed as { instances: RawInstance[] };
  const defs = CODE_ENRICHMENTS.filter(
    (e) => e.scope === 'local' && e.target_mark === 'argument' && !e.id.includes('.qa'),
  );
  let evicted = 0;
  for (const i of changedIndexes) {
    const instanceId = await instanceIdOf(insts.instances[i]);
    for (const def of defs) {
      const key = keyForEnrichment(def, instanceId, { tractate, page }, undefined, lang);
      const entry = await store.get(key);
      if (!entry || authorityOf(entry) === 'human') continue;
      await store.evict(key);
      evicted++;
    }
  }
  // The moves were written from the old range's text too. Rebuild just those
  // sections' moves in the background worker (the reader never generates).
  if (env.ENRICHMENT_QUEUE) {
    await env.ENRICHMENT_QUEUE.send({
      runId: `rebuild-moves:${tractate}:${page}:${lang}:${Math.floor(Date.now() / 1000)}`,
      rebuild_moves: { changes },
      tractate,
      page,
      ...(lang !== 'en' ? { lang } : {}),
    }).catch(() => undefined);
  }
  return evicted;
}

export async function readCachedResult(env: Bindings, key: string): Promise<RunResult | null> {
  if (!env.CACHE) return null;
  const stored = await artifactStore(env).get(key);
  // Repair old stored output on read without rewriting the cache or its recipe.
  // Human corrections remain authoritative, including on this read path.
  if (!stored || authorityOf(stored) === 'human') return stored as RunResult | null;
  const sectionKey =
    /^mark:(argument|argument-move):[^:]+:(?:(?:he|fr|es):)?([^:]+):(\d+[ab])$/.exec(key);
  if (sectionKey) {
    try {
      return await repairSectionRangesOnRead(env, stored as RunResult, sectionKey);
    } catch {
      return stored as RunResult; // a repair failure must not make a warm mark unreadable
    }
  }
  const rabbiKey = /^mark:rabbi:[^:]+:(?:(?:he|fr|es):)?([^:]+):(\d+[ab])$/.exec(key);
  if (!rabbiKey) return stored as RunResult | null;
  try {
    // Stay cache-only: a source miss must not add remote fetches to a warm read.
    const tractate = canonicalTractateName(rabbiKey[1]);
    const segments = await cachedSegmentsHe(env, tractate, rabbiKey[2]);
    if (!segments) return stored as RunResult;
    let parsed = filterRabbiBoundaries(stored.parsed, segments.join('\n'));
    if (isYerushalmiTractate(tractate)) parsed = repairYerushalmiRabbis(parsed, segments);
    if (parsed !== stored.parsed) {
      return { ...stored, parsed, content: JSON.stringify(parsed) } as RunResult;
    }
  } catch {
    // An unavailable source must not make an already-warm mark unreadable.
  }
  return stored as RunResult;
}

async function writeCachedResult(env: Bindings, key: string, result: RunResult): Promise<void> {
  if (!env.CACHE) return;
  // No TTL — outputs are deterministic per (def_hash, cache_version, daf
  // or instance). The canonical way to force a recache is to bump
  // cache_version on the definition (old key becomes unreachable) or
  // call /api/run with bypass_cache=true. A TTL on top of that
  // just makes warmed pages silently rot — measured pain: full-shas
  // warming costs ~$1000 and ~17 days; we don't want it expiring on us.
  //
  // HUMAN-EDIT GUARD (live at this chokepoint): store.put refuses to
  // overwrite a human-authored entry (provenance.authority === 'human') with
  // rule/AI output. The refusal is deliberately SILENT — the fresh result is
  // still returned/served to the caller, it just isn't persisted over the
  // human edit (the never-clobber rule applied at write time).
  await artifactStore(env).put(key, result as unknown as StoredArtifact);
}

/** Computed-mark function signature. Receives env + (tractate, page) and
 *  returns the parsed mark output. Used for marks whose data comes from a
 *  deterministic source (e.g. Sefaria) rather than an LLM. */
type ComputedMarkFn = (
  env: Bindings,
  tractate: string,
  page: string,
  // `transient: true` means "serve-but-don't-write": the result was assembled
  // from whatever upstream is cached, but a declared dependency mark's cache
  // entry was ABSENT (not yet computed), so this result is not-ready and must
  // not be pinned to the EN key. The computedMark hook propagates it onto the
  // envelope so run-producer skips the write. (Mirrors enrichmentPreResolve's
  // transient contract.)
) => Promise<{ instances: unknown[]; transient?: boolean }>;

/** Rishonim allowlist for the `rishonim` mark. Sefaria's
 *  `category: 'Commentary'` sweeps in acharonim + modern works too — we
 *  filter down to the established rishonim, kept in step with the
 *  alignment-pool list in sefaria/client.ts.
 *
 *  Match is on Sefaria's `collectiveTitle.en`, and these are the RAW Sefaria
 *  forms — which are NOT always the bare name:
 *    - Ramban is "Chiddushei Ramban" (never bare "Ramban").
 *    - Baal HaMaor is "HaMaor" (HaMaor HaGadol/HaKatan both collapse here).
 *    - Maharsha is "Chidushei Halachot" / "Chidushei Agadot".
 *    - The Rosh on Nedarim/Nazir is "Commentary of the Rosh".
 *    - Ra'ah appears as both "Ra'ah" and "Chiddushei HaRa'ah".
 *    - Mordechai is tractate-suffixed ("Mordechai on Bava Batra") so it's
 *      matched by prefix (see RISHONIM_TITLE_PREFIXES), not exact title.
 *  Add titles here as gaps surface. */
const RISHONIM_TITLES = new Set<string>([
  // Rashi + the Tosafot family
  'Rashi',
  'Tosafot',
  'Tosafot Yeshanim',
  'Tosafot Rid',
  'Tosafot HaRosh',
  'Tosafot Ri HaZaken',
  'Tosafot Shantz',
  'Tosafot Chachmei Angliyah',
  'Piskei Tosafot', // Tosafot's halachic-ruling digest
  'Sefer HaYashar',
  // Geonim / early rishonim
  'Rav Nissim Gaon',
  'Rabbeinu Chananel',
  'Rabbeinu Gershom',
  'Rabbeinu Yonah',
  'Ri Migash',
  // Core rishonim
  'Ramban',
  'Chiddushei Ramban', // Ramban — Sefaria usually keys this as Chiddushei Ramban
  'Milchemet Hashem', // Ramban's defense of the Rif
  'Rashba',
  'Ritva',
  'Ran',
  'Chiddushei HaRan',
  'Rosh',
  'Commentary of the Rosh', // the Rosh on Nedarim/Nazir
  'Meiri',
  'Beit HaBechira',
  'Rif',
  'Nimukei Yosef',
  'Yad Ramah',
  'Ohr Zarua', // Sefaria spells it with an h (and files under Halakhah)
  'Or Zarua',
  'Shita Mekubetzet',
  'Shita Mekubbetzet', // Sefaria double-b spelling on some tractates
  'HaMaor', // Baal HaMaor
  'HaMaor HaKatan',
  'HaMaor HaGadol',
  "Ra'ah",
  "Chiddushei HaRa'ah",
  'Maharam', // Maharam of Rothenburg
  // Maharsha is an acharon, surfaced here by the same deliberate choice that
  // keeps it in the alignment-pool rishonim tier (sefaria/client.ts).
  'Chidushei Halachot', // Maharsha (al ha-Shas)
  'Chidushei Agadot', // Maharsha (al ha-Aggados)
]);

/** Titles Sefaria stores tractate-suffixed (e.g. "Mordechai on Bava Batra"),
 *  matched by prefix rather than exact `collectiveTitle.en`. */
const RISHONIM_TITLE_PREFIXES = ['Mordechai'] as const;

/** Maximum segment span for spreading a range-anchored Rishon comment across
 *  segments. Covers multi-line Mishnah/sugya links (e.g. 2a:1-5) without
 *  duplicating whole-daf introductory notes onto every line of the page. */
const MAX_RISHON_RANGE_SPREAD = 6;

const isRishonTitle = (title: string): boolean =>
  RISHONIM_TITLES.has(title) || RISHONIM_TITLE_PREFIXES.some((p) => title.startsWith(p));

const COMPUTED_FNS: Record<string, ComputedMarkFn> = {
  'rishonim-from-sefaria': async (env, tractate, page) => {
    const result = await fetchCommentaryWorks(env, tractate, page);
    // A permanent ref error (Sefaria has no such ref — e.g. Shekalim, which
    // has no Bavli text under that title on Sefaria) can never succeed on
    // retry: complete with an empty mark (cached; the chip just doesn't
    // render) instead of hard-failing the queue job forever. Transient
    // errors still throw so the queue retries.
    if ('error' in result) {
      if (result.permanent) return { instances: [] };
      throw new Error(result.error);
    }
    // Regroup by segment, filtering to the rishonim allowlist. Each instance
    // = one commented segment with the per-rishon comment payloads attached
    // for downstream synthesis.
    const bySeg = new Map<
      number,
      Array<{ work: string; workHe: string; textHe: string; textEn: string; sourceRef: string }>
    >();
    for (const work of result.works) {
      if (!isRishonTitle(work.title)) continue;
      for (const c of work.comments) {
        const end =
          typeof c.anchorEndSegIdx === 'number' &&
          c.anchorEndSegIdx > c.anchorSegIdx &&
          c.anchorEndSegIdx - c.anchorSegIdx < MAX_RISHON_RANGE_SPREAD
            ? c.anchorEndSegIdx
            : c.anchorSegIdx;
        for (let seg = c.anchorSegIdx; seg <= end; seg++) {
          const list = bySeg.get(seg) ?? [];
          if (!c.sourceRef || !list.some((x) => x.sourceRef === c.sourceRef)) {
            list.push({
              work: work.title,
              workHe: work.titleHe,
              textHe: c.textHe,
              textEn: c.textEn,
              sourceRef: c.sourceRef,
            });
          }
          bySeg.set(seg, list);
        }
      }
    }
    const instances = [...bySeg.entries()]
      .sort(([a], [b]) => a - b)
      .map(([segIdx, comments]) => ({
        segIdx,
        fields: {
          works: [...new Set(comments.map((c) => c.work))],
          commentCount: comments.length,
          comments,
        },
      }));
    return { instances };
  },
  // Whole-daf marks (anchor: 'whole-daf') carry no per-segment anchor — they
  // represent one daf-level concept. Emit a single anchorless instance so the
  // chip renders and daf-level enrichments have something to attach to.
  'whole-daf-instance': async () => ({ instances: [{ fields: {} }] }),
  // Whole-daf geography map — assembles the DafGeoModel SERVER-SIDE from cached
  // inputs only (NO LLM, NO generation; only KV reads), so it can never spin.
  // The single anchorless instance's `fields.model` is the DafGeoModel the
  // sidebar's geography-map block renders.
  'geography-model': (env, tractate, page) => computeGeographyModel(env, tractate, page),
};

/**
 * The `geography` computed mark's body — exported for direct unit testing
 * (seed KV with the rabbi + places marks + rabbi.geography → assert the model).
 * Reads ONLY cached inputs; never an LLM run, so it can't spin.
 */
export async function computeGeographyModel(
  env: Bindings,
  tractate: string,
  page: string,
): Promise<{ instances: Array<{ fields: { model: unknown } }>; transient?: boolean }> {
  // NOT-READY GUARD (cold daf, mark race). The geography mark DECLARES
  // dependencies on the `rabbi` + `places` marks, but the client enables all
  // marks concurrently on a cold daf — if geography wins the race, those marks
  // haven't been computed yet and readMarkInstances returns [] for the same
  // reason a genuinely rabbi-less daf returns []. Telling those apart needs the
  // raw cache ENTRY: present (even with empty instances) = computed = genuine;
  // ABSENT = not computed yet = not-ready. A not-ready model must NOT be cached
  // (this is a no-LLM computed mark — once an empty model is pinned to the EN
  // key it never recomputes until a cache_version bump). We mark the result
  // `transient` so it renders this view but isn't pinned; the next request
  // recomputes until rabbi+places are warm, then it caches normally.
  // Readiness gates on the RABBI mark ONLY — it is the load-bearing input
  // (rabbis place the dots). The `places` mark is OPTIONAL (it only adds
  // city-mention dots); gating on it too meant a daf where `places` is
  // disabled/never-enqueued stayed transient forever, re-firing on every open
  // and never settling (the places cache is permanently absent). So: rabbi
  // absent = not-ready (transient, recompute next request); places absent =
  // just no mentions, settle on the rabbi data.
  const rabbiDef = findCodeMark('rabbi');
  const rabbiEntry = rabbiDef
    ? await readCachedResult(env, keyForMark(rabbiDef, tractate, page, 'en'))
    : null;
  const notReady = rabbiEntry === null;

  // 1. The daf's rabbis (the `rabbi` mark) — name / nameHe / slug / generation.
  const rabbiInsts = await readMarkInstances(env, 'rabbi', tractate, page);
  // 2. On-daf place mentions (the `places` mark).
  const placeInsts = await readMarkInstances(env, 'places', tractate, page);
  const placeMentions = placeInsts.map((i) => ({
    name: typeof i.fields?.name === 'string' ? i.fields.name : undefined,
    nameHe: typeof i.fields?.nameHe === 'string' ? i.fields.nameHe : undefined,
  }));

  // 3. Per slugged rabbi: read the CACHED rabbi.geography GLOBAL enrichment
  //    (alias-probed, never an LLM run). Registry identity (places / region /
  //    moved) comes from enrichRabbi — the same deterministic rabbi-places
  //    join the entity endpoint and the per-rabbi card use.
  const sources: RabbiGeoSource[] = await Promise.all(
    rabbiInsts.map(async (i): Promise<RabbiGeoSource> => {
      const name = typeof i.fields?.name === 'string' ? i.fields.name : '';
      const nameHe = typeof i.fields?.nameHe === 'string' ? i.fields.nameHe : '';
      const slug = typeof i.fields?.slug === 'string' ? i.fields.slug : null;
      const generation =
        typeof i.fields?.generation === 'string'
          ? (i.fields.generation as GenerationId)
          : 'unknown';
      // Derive registry identity the SAME way the rabbi.identity short-circuit
      // does: a grounded slug → direct dataset join (enrichRabbiBySlug, NO name
      // re-resolution — re-resolving a grounded "Rav Kahana" by name is
      // first-wins and homonym-blind, landing on the wrong same-name bearer).
      // Only fall back to the name-keyed enrichRabbi for ungrounded instances
      // (older cached mark runs with no slug stamp).
      const ident =
        (slug ? enrichRabbiBySlug(slug, name, nameHe, generation) : null) ??
        enrichRabbi(name, nameHe, generation);
      // Alias-probe the global rabbi.geography by the display name(s) the
      // warming surface may have used (same approach as the entity endpoint's
      // readGlobalPieceFirst — an entry warmed under a registry alias still
      // surfaces). nameHe rides along so a he-keyed entry matches too.
      //
      // KNOWN FRESHNESS GAP (deferred — see the geography mark def in
      // code-marks.ts): this rabbi.geography GLOBAL enrichment is a real input
      // but CANNOT be declared as a mark dependency (MarkDependency forbids
      // mark→enrichment deps). So if a rabbi's rabbi.geography warms/changes
      // after this model is cached, the staleness cascade won't notice — the
      // recompute trigger is a cache_version bump or a rabbi/places dep change.
      const candidates = [{ name, nameHe }];
      if (ident.name && ident.name !== name) candidates.push({ name: ident.name, nameHe });
      const geo = (await readGlobalPieceFirst(
        env,
        'rabbi.geography',
        candidates,
      )) as GeoEnrichment | null;
      return {
        name: name || ident.name,
        slug,
        identity: { places: ident.places, region: ident.region ?? null, moved: ident.moved },
        geography: geo,
        // The resolved generation (ident.generation fills an 'unknown' instance
        // generation from the registry when it can) — the region fallback of
        // last resort, so an ungrounded amora/tanna still buckets into a region.
        generation: ident.generation,
      };
    }),
  );

  const model = buildGeoModel(sources, placeMentions);
  return { instances: [{ fields: { model } }], ...(notReady ? { transient: true } : {}) };
}

// Per-section fan-out concurrency. Each section call is small (~3-6 moves);
// 5 in flight balances throughput against producer pressure / provider rate.
// Exported so tests/memory-budget-guard.test.ts can ratchet it — this is one of
// the in-isolate fan-out widths that, if it crept up, would re-grow peak memory.
export const FAN_OUT_CONCURRENCY = 5;

// DafWarmWorkflow cold-gen tier width. A tier's step.do() callbacks run
// concurrently in ONE isolate (the per-step 128 MB budget only holds across
// suspension points), so this is the peak concurrent in-isolate generation on
// talmud-gen — the source-heavy steps (rishonim/commentary) are what trip the
// 128 MB cap. Module-scoped + exported so the memory-budget guard ratchets it.
export const STEP_CONCURRENCY = 6;

/**
 * Fan an LLM extractor out over the instances of a parent mark: one call per
 * instance (with `anchors.<fanOutMarkId>` narrowed to that single instance),
 * concatenating the per-call `instances` arrays into one merged result. This
 * bounds per-call output so the heaviest dapim don't exceed the provider's
 * streaming window (the failure mode that killed argument-move on 40+-move
 * dapim). Calls run in waves of FAN_OUT_CONCURRENCY.
 *
 * Completeness over partials: if ANY section call fails (after runLLM's own
 * retry + fallback chain), the whole thing throws so runMarkOnce does NOT
 * cache a partial move list — the queue retries the daf instead. Falls back to
 * a single whole-daf call when the parent has 0 or 1 instances.
 */
async function runExtractorFannedOut(
  rc: RunCtx,
  ext: LLMExtractor,
  baseVars: Record<string, unknown>,
  fanOutMarkId: string,
  llmOptsBase: Record<string, unknown>,
): Promise<{ result: LLMResult; systemPromptSample: string; userPromptSample: string }> {
  const anchors = (baseVars.anchors ?? {}) as Record<string, unknown>;
  // Dedupe the parent instances by segment range before fanning: if the parent
  // mark emitted the same section twice (a doubled `argument` partition), we'd
  // otherwise call the LLM for that section twice and concatenate the moves.
  const rawInstances = anchors[fanOutMarkId];
  const deduped = Array.isArray(rawInstances)
    ? dedupeByRange(rawInstances as Array<Partial<{ startSegIdx: number; endSegIdx: number }>>)
    : rawInstances;
  const instances = Array.isArray(deduped)
    ? pickFanOutInstances(deduped, rc.fanOutOnly?.ranges)
    : deduped;
  if (rc.fanOutOnly) {
    const have = Array.isArray(deduped)
      ? deduped.map((i) => `${i.startSegIdx}-${i.endSegIdx}`).join(',')
      : 'not-an-array';
    console.log(
      `[fan-out] ${fanOutMarkId} only=[${[...rc.fanOutOnly.ranges].join(',')}] parent=[${have}] picked=${Array.isArray(instances) ? instances.length : 'n/a'}`,
    );
  }

  // Shared-prefix restructure: the whole-daf context becomes the byte-stable
  // leading block of EVERY fan-out call (same preamble the single-call and
  // enrichment paths send), so per-section calls share the cache prefix with
  // each other and with every other producer on this daf. Daf-text vars are
  // pointerized; the narrowed per-section slice below then overwrites
  // segments_he — the section text is instance-specific and stays inline.
  const contextPreamble = buildDafPreamble(baseVars);
  const pointeredBase = contextPreamble ? pointerizeDafVars(baseVars) : baseVars;

  const renderAndCall = async (
    anchorsOverride: Record<string, unknown>,
    maxTokens: number,
    segRange?: { start: number; end: number },
    skipGatewayCache = false,
  ) => {
    const callVars: Record<string, unknown> = { ...pointeredBase, anchors: anchorsOverride };
    // Fan-out scoping: when this call covers a single section, send that
    // section's Hebrew segments inline. Pre-number the lines with their GLOBAL
    // segment index (the exact [N] labels renderTemplate emits for the full
    // array — and that the preamble uses) so excerpt anchoring and the
    // section-range move ids stay valid; passing a string makes renderTemplate
    // skip its array path and emit it verbatim. An out-of-range section (data
    // drift between the parent mark and the slice) keeps the pointer — the
    // full text is in the preamble.
    if (segRange && Array.isArray(baseVars.segments_he)) {
      const full = baseVars.segments_he as string[];
      const sliced = full.map((s, i) => `[${i}] ${s}`).slice(segRange.start, segRange.end + 1);
      if (sliced.length > 0) callVars.segments_he = sliced.join('\n');
    }
    const systemPrompt = renderTemplate(ext.system_prompt, callVars);
    const userPrompt = renderTemplate(ext.user_prompt_template, callVars);
    const r = await runLLM(rc.env, {
      ...llmOptsBase,
      messages: prependPreamble(contextPreamble, [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ]),
      max_tokens: maxTokens,
      ...(skipGatewayCache ? { bypass_cache: true } : {}),
    } as Parameters<typeof runLLM>[1]);
    return { r, systemPrompt, userPrompt };
  };

  // Nothing to split — one call over the whole daf (preserves prior behavior).
  if (!Array.isArray(instances) || (!rc.fanOutOnly && instances.length <= 1)) {
    const { r, systemPrompt, userPrompt } = await renderAndCall(anchors, 16000);
    return { result: r, systemPromptSample: systemPrompt, userPromptSample: userPrompt };
  }

  const t0 = Date.now();
  const mergedInstances: unknown[] = [];
  const usage: LLMUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  let promptChars = 0;
  let attempts = 1;
  let model = '';
  let transport = '';
  let reasoning = '';
  let sysSample = '';
  let userSample = '';
  const addUsage = (u: LLMResult['usage']) => {
    if (!u) return;
    usage.prompt_tokens = (usage.prompt_tokens ?? 0) + (u.prompt_tokens ?? 0);
    usage.completion_tokens = (usage.completion_tokens ?? 0) + (u.completion_tokens ?? 0);
    usage.total_tokens = (usage.total_tokens ?? 0) + (u.total_tokens ?? 0);
    // Sum the billed cost too, so the synthesized result (and the cache
    // entry's cost stamp built from it) reflects what the fanned-out
    // subcalls actually cost — not null, which would force a list-price
    // fallback and drop the prompt-cache discount. (Budget + per-call ledger
    // already saw each subcall's cost inside runLLM; this is for the stamp.)
    // NOTE: the synthesized `model` is the LAST subcall's, so the stamp's
    // list-price *estimate* assumes one model. That estimate is only a
    // fallback used when billed cost is absent — and the only fanned-out
    // models (OpenRouter deepseek) DO report billed cost (summed here, and
    // preferred over the estimate), while Workers AI models have no list
    // price at all. So a mixed-model fan-out never produces a wrong dollar
    // figure in practice; billed wins.
    if (typeof u.cost === 'number') usage.cost = (usage.cost ?? 0) + u.cost;
  };

  for (let i = 0; i < instances.length; i += FAN_OUT_CONCURRENCY) {
    const wave = instances.slice(i, i + FAN_OUT_CONCURRENCY);
    const settled = await Promise.all(
      wave.map(async (inst) => {
        // Type-check BEFORE any coercion: Number(null) / Number('') === 0, which
        // would turn a malformed section into a bogus 0-0 range and silently
        // send only segment 0. A non-number index falls back to full-daf text.
        const rawStart = (inst as { startSegIdx?: unknown }).startSegIdx;
        const rawEnd = (inst as { endSegIdx?: unknown }).endSegIdx;
        const segRange =
          typeof rawStart === 'number' &&
          Number.isInteger(rawStart) &&
          typeof rawEnd === 'number' &&
          Number.isInteger(rawEnd) &&
          rawStart >= 0 &&
          rawEnd >= rawStart
            ? { start: rawStart, end: rawEnd }
            : undefined;
        const ask = (skipGatewayCache: boolean) =>
          renderAndCall({ ...anchors, [fanOutMarkId]: [inst] }, 8000, segRange, skipGatewayCache);
        const first = await ask(false);
        try {
          parseModelJson(first.r.content);
          return first;
        } catch {
          // One fresh try, past the gateway's cache: it keeps a broken answer
          // for seven days and would hand it back on every later attempt.
          addUsage(first.r.usage);
          return ask(true);
        }
      }),
    );
    for (const { r, systemPrompt, userPrompt } of settled) {
      if (!sysSample) {
        sysSample = systemPrompt;
        userSample = userPrompt;
      }
      // A section whose JSON won't parse is a hard failure — throw so the daf
      // isn't cached with a section's moves silently missing.
      let p: { instances?: unknown[] };
      try {
        p = parseModelJson(r.content) as { instances?: unknown[] };
      } catch (err) {
        // finish_reason distinguishes a max_tokens truncation ('length' — the
        // section's moves outgrew the per-section cap) from model garbage.
        throw new Error(
          `fan-out ${fanOutMarkId}: section JSON parse failed (finish=${r.finish_reason}): ${String(err).slice(0, 120)}`,
        );
      }
      if (Array.isArray(p.instances)) mergedInstances.push(...p.instances);
      promptChars += r.prompt_chars;
      attempts = Math.max(attempts, r.attempts);
      model = r.model;
      transport = r.transport;
      if (r.reasoning_content) reasoning = r.reasoning_content;
      addUsage(r.usage);
    }
  }

  const result: LLMResult = {
    content: JSON.stringify({ instances: mergedInstances }),
    reasoning_content: reasoning,
    finish_reason: 'stop',
    usage,
    prompt_chars: promptChars,
    elapsed_ms: Date.now() - t0,
    model: (model || ext.model || '') as LLMResult['model'],
    transport: (transport || 'openrouter-gateway') as LLMResult['transport'],
    attempts,
  };
  return { result, systemPromptSample: sysSample, userPromptSample: userSample };
}

// Rabbi-mark post-processing: run the deterministic known-rabbi string-match
// safety net (the same augmentWithKnownRabbis the legacy /api/daf-context used)
// so rabbis the LLM missed but that appear verbatim in the daf still get an
// underline + timeline entry. Rebuilds the instance list from the augmented
// rabbis — `excerpt` is non-load-bearing for the rabbi mark (the renderer and
// sidebar key off fields.nameHe), so mirroring it from nameHe is safe.
export function postProcessRabbi(
  parsed: unknown,
  hebrewText: string,
  punctuatedText = hebrewText,
): unknown {
  const p = parsed as {
    instances?: Array<{ fields?: { name?: string; nameHe?: string; generation?: string } }>;
  } | null;
  if (!p || !Array.isArray(p.instances)) return parsed;
  const modelRabbis = p.instances.map((i) => ({
    name: String(i.fields?.name ?? ''),
    nameHe: String(i.fields?.nameHe ?? ''),
    generation: (i.fields?.generation ?? 'unknown') as GenerationId,
  }));
  const augmented = augmentWithKnownRabbis(modelRabbis, hebrewText, punctuatedText);
  return {
    ...p,
    instances: augmented.map((r) => ({
      excerpt: r.nameHe,
      // Keep the model's (or the augment's 'unknown') generation here. The
      // registry fill for still-unknown generations happens AFTER grounding
      // (fillUngroundedGenerations) — a name-keyed first-wins registry guess
      // must not masquerade as the LLM's local generation read inside the
      // homonym era-consistency veto.
      fields: {
        name: r.name,
        nameHe: r.nameHe,
        generation: r.generation,
      },
    })),
  };
}

/**
 * Plain names the Yerushalmi's own discussion uses for a different sage than
 * the Bavli does. Each entry names its source. Used only on Yerushalmi pages.
 */
const YERUSHALMI_USAGE: ReadonlyArray<{ he: string; slug: string }> = [
  // Sefaria, topic "rabbi-yose-b-zevida" (read 2026-12-20): "It has been
  // suggested that when the Talmud Yerushalmi says R. Yose, it is referring to
  // him." Sefaria also lists "Rabbi Yose" / "רבי יוסי" among his names. The
  // Bavli's plain "Rabbi Yose" is Rabbi Yose b. Chalafta, the tanna.
  { he: 'רבי יוסי', slug: 'rabbi-yosei-bar-zevida' },
];
// Words that mark a mention as quoted tannaitic material (a Mishnah or a
// baraita) rather than the Yerushalmi's own discussion.
const TANNAITIC_BEFORE: ReadonlySet<string> = new Set([
  'תני',
  'ותני',
  'דתני',
  'תנא',
  'תניא',
  'דברי',
  'כדברי',
  'מתניתא',
]);
const TANNAITIC_AFTER: ReadonlySet<string> = new Set(['אומר', 'אומרים']);

/**
 * Count the standalone mentions of `name` on a Yerushalmi page by layer: in the
 * discussion, or in tannaitic material (a passage that opens "משנה", a mention
 * shortly after "תני" / "דברי" and the like, or "X אומר"). Mentions inside a
 * longer name, or followed by a patronymic, are not counted. Names are
 * normalized Hebrew.
 */
function yerushalmiMentionLayers(
  segmentsHe: readonly string[],
  name: string,
  longer: readonly string[],
): { discussion: number; tannaitic: number } {
  const out = { discussion: 0, tannaitic: 0 };
  for (const segment of segmentsHe) {
    const text = normalizeHe(expandAbbreviations(segment));
    const mishnah = /^משנה(\s|$)/.test(text);
    for (const at of standaloneMentions(text, name, longer, { patronymic: true })) {
      // A few words back, so "תני אמר רבי יוסי" still reads as a baraita.
      const before = text.slice(0, at).trim().split(/\s+/).slice(-3);
      const after =
        text
          .slice(at + name.length)
          .trim()
          .split(/\s+/, 1)[0] ?? '';
      const quoted = before.some((w) => TANNAITIC_BEFORE.has(w)) || TANNAITIC_AFTER.has(after);
      if (mishnah || quoted) out.tannaitic++;
      else out.discussion++;
    }
  }
  return out;
}

/**
 * Yerushalmi corrections to a rabbi mark, after grounding and on every read of
 * a saved one (so pages already written are corrected without rewriting them):
 * - drop a sage whose name appears on the page only inside a longer name of
 *   another sage here ("רבי יוסי" only inside "רבי יוסי בר בון");
 * - a plain name the Yerushalmi uses for another sage (YERUSHALMI_USAGE), seen
 *   only in the page's own discussion, becomes that sage: name, slug, canonical
 *   and generation follow him, so his card and notes are his. The printed
 *   Hebrew (nameHe) stays, so the underline still finds it.
 * Returns the same object when nothing changes.
 */
export function repairYerushalmiRabbis(parsed: unknown, segmentsHe: readonly string[]): unknown {
  const p = parsed as { instances?: Array<{ fields?: Record<string, unknown> }> } | null;
  if (!p || !Array.isArray(p.instances)) return parsed;
  const names = p.instances.map((i) =>
    normalizeHe(expandAbbreviations(String(i.fields?.nameHe ?? ''))),
  );
  const page = segmentsHe.map((seg) => normalizeHe(expandAbbreviations(seg))).join(' ');
  let changed = false;
  const instances: typeof p.instances = [];
  p.instances.forEach((inst, i) => {
    const name = names[i];
    const others = name ? names.filter((other) => other && other !== name) : [];
    // Named on the page, but never on his own: only inside another sage's name.
    const mentioned = name ? standaloneMentions(page, name, []).length > 0 : false;
    if (mentioned && standaloneMentions(page, name, others, { patronymic: true }).length === 0) {
      changed = true;
      return;
    }
    const usage = name ? YERUSHALMI_USAGE.find((u) => normalizeHe(u.he) === name) : undefined;
    if (usage && inst.fields?.slug !== usage.slug) {
      const layers = yerushalmiMentionLayers(segmentsHe, name, others);
      if (layers.discussion > 0 && layers.tannaitic === 0) {
        const canonical = slugToName(usage.slug);
        instances.push({
          ...inst,
          fields: {
            ...inst.fields,
            name: canonical,
            slug: usage.slug,
            canonical,
            generation: generationOf(usage.slug) ?? inst.fields?.generation,
            genSource: 'yerushalmi-usage',
          },
        });
        changed = true;
        return;
      }
    }
    instances.push(inst);
  });
  return changed ? { ...p, instances } : parsed;
}

// After grounding: fill an 'unknown' generation from the rabbi-places registry
// ONLY for instances the hierarchy registry has no opinion on (genSource
// 'none') — so a model-missed later authority (Rashi, a named Gaon, …) still
// lands on the right tier instead of neutral gray. Grounded instances already
// carry the authoritative registry era, and 'ambiguous' homonyms stay honestly
// 'unknown' (a name-keyed first-wins fill is precisely the homonym guess
// grounding just refused to make).
export function fillUngroundedGenerations(parsed: unknown): unknown {
  const p = parsed as {
    instances?: Array<{
      fields?: { name?: string; nameHe?: string; generation?: string; genSource?: string };
    }>;
  } | null;
  if (!p || !Array.isArray(p.instances)) return parsed;
  for (const inst of p.instances) {
    const f = inst.fields;
    if (f?.genSource !== 'none' || f.generation !== 'unknown') continue;
    f.generation = resolveGeneration(String(f.name ?? ''), String(f.nameHe ?? ''), 'unknown');
  }
  return parsed;
}

// ===========================================================================
// runMarkOnce / runEnrichmentOnce — thin shims over the ONE corpus-agnostic
// runProducer orchestration (@corpus/core/run/run-producer). Everything
// app-specific enters through RUN_PORTS: key derivation (the same
// keyForMark / keyForEnrichment as always), cache I/O (readCachedResult /
// writeCachedResult, which route through the ArtifactStore — so every
// run-path write passes the human-edit guard), the LLM call + option
// construction (incl. the argument-move fan-out), the check layer, and the
// id-keyed short-circuits (rabbi graph/identity/observations, the pesukim
// Hebrew prefetch, argument move-scoping, rabbi/places mark post-processing)
// — all CUT from the two legacy bodies, not copied. Core owns the
// orchestration (cache read/hit, dependency walk, he-prompt fallback, parse,
// hard-issue gating with bounded lint retries, the per-kind envelope shape)
// and ADDITIVELY stamps the `provenance` build manifest on every fresh write.
// ===========================================================================

const RUN_PORTS: RunProducerPorts<RunCtx, EnrichmentDefinition, SchemaMarkDefinition> = {
  // A partial rebuild must not read the entry it is rebuilding (that would just
  // serve it), but every dependency still reads the cache.
  cacheRead: (rc, key) =>
    rc.fanOutOnly && key.startsWith(`mark:${rc.fanOutOnly.markId}:`)
      ? Promise.resolve(null)
      : readCachedResult(rc.env, key),
  // A partial (fanOutOnly) rebuild is a fragment: never persist it as the entry.
  cacheWrite: (rc, key, value) =>
    rc.fanOutOnly ? Promise.resolve() : writeCachedResult(rc.env, key, value as RunResult),
  // Both key ports derive through the SAME scheme as cacheKeyForRunBody, so
  // the 202 cacheKey, the queued job, and the write-through can never disagree
  // (a spine-scoped def would otherwise throw here while deriving a valid
  // tractate-only key there). runProducer passes the RESOLVED mark lang, so
  // the scheme's he-collapse is idempotent on this path.
  markKey: (def, tractate, page, lang) =>
    ARTIFACT_SCHEME.key(producerKeyInfo(markKeyInfo(def)), {
      unit: { work: tractate, unit: page },
      lang,
    }),
  enrichmentKey: (def, instanceId, tractate, page, qualifier, lang) =>
    ARTIFACT_SCHEME.key(producerKeyInfo(enrichKeyInfo(def)), {
      instanceId,
      unit: { work: tractate, unit: page },
      qualifier,
      lang,
    }),
  enrichmentRecipeHash: (def) => recipeHash(enrichmentRecipe(def)),
  sectionRange: (def, markInput) => sectionRangeOf(def, markInput),
  resolveInputs: (rc, dependencies, tractate, page, markInput, bypassCache, parentChain) =>
    resolveInputs(
      RESOLVE_PORTS,
      rc,
      dependencies,
      tractate,
      page,
      markInput,
      bypassCache,
      parentChain,
    ),
  renderTemplate: (tpl, vars) => renderTemplate(tpl, vars),
  markLLM: async (rc, a) => {
    const ext = a.def.extractor as LLMExtractor;
    // Shared runLLM options (everything except messages + max_tokens, which the
    // single-call and per-section-call paths set themselves).
    const llmOptsBase = {
      ...(ext.model ? { model: ext.model } : {}),
      ...(ext.fallback && ext.fallback.length > 0 ? { fallback: ext.fallback } : {}),
      temperature: 0.2,
      response_format: ext.output_schema
        ? { type: 'json_schema' as const, json_schema: ext.output_schema }
        : undefined,
      thinking: ext.thinking_off ? false : undefined,
      bypass_cache: a.bypassCache,
      // Cost-ledger attribution; the fan-out path spreads llmOptsBase, so this
      // tags every argument-move sub-call too.
      tag: `mark:${a.def.id}`,
      attribution: {
        kind: 'mark' as const,
        producerId: a.def.id,
        tractate: a.tractate,
        page: a.page,
        lang: a.lang,
        cache_version: a.def.cache_version,
      },
    };
    if (ext.fan_out_over) {
      const fanned = await runExtractorFannedOut(
        rc,
        { ...ext, system_prompt: a.sysTpl, user_prompt_template: a.usrTpl },
        a.vars,
        ext.fan_out_over,
        llmOptsBase,
      );
      return {
        result: fanned.result,
        systemPrompt: fanned.systemPromptSample,
        userPrompt: fanned.userPromptSample,
      };
    }
    // Shared-prefix restructure (see daf-preamble.ts): canonical daf block
    // first, pointerized daf vars in the producer template.
    const contextPreamble = buildDafPreamble(a.vars);
    const promptVars = contextPreamble ? pointerizeDafVars(a.vars) : a.vars;
    const systemPrompt = renderTemplate(a.sysTpl, promptVars);
    const userPrompt = renderTemplate(a.usrTpl, promptVars);
    const result = await runLLM(rc.env, {
      ...llmOptsBase,
      messages: prependPreamble(contextPreamble, [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ]),
      max_tokens: 16000,
    });
    return { result, systemPrompt, userPrompt };
  },
  enrichmentLLM: async (rc, a) => {
    const def = a.def;
    const model = (a.modelOverride as LLMModelId | undefined) ?? def.model;
    return runLLM(rc.env, {
      ...(model ? { model } : {}),
      // Preamble-first as its OWN system message: a byte-identical complete
      // leading message is what reliably prefix-caches across producers.
      messages: prependPreamble(a.contextPreamble, [
        { role: 'system', content: a.systemPrompt },
        { role: 'user', content: a.userPrompt },
      ]),
      max_tokens: 16000,
      temperature: 0.2,
      response_format: def.output_schema
        ? { type: 'json_schema', json_schema: def.output_schema }
        : undefined,
      thinking: def.thinking_off ? false : undefined,
      reasoning_effort: def.reasoning_effort,
      bypass_cache: a.bypassCache,
      tag: `enrich:${def.id}`,
      attribution: {
        kind: isCustomQuestionEnrichment(def.id) ? ('qa' as const) : ('enrichment' as const),
        producerId: def.id,
        tractate: a.tractate,
        page: a.page,
        lang: a.lang,
        cache_version: def.cache_version,
      },
      // Custom Q&A enrichments (<mark>.qa) count against the hourly custom-question
      // budget; everything else only against the daily total. See ./budget.
      cost_class: isCustomQuestionEnrichment(def.id) ? 'custom-question' : undefined,
      // .qa prompts carry the reader's typed question — the one producer path
      // with user content. Keep those requests off providers that may retain
      // or train on inputs (the account-level OpenRouter privacy setting
      // allows training providers for the public-domain enrichment traffic).
      data_collection: isCustomQuestionEnrichment(def.id) ? ('deny' as const) : undefined,
    });
  },
  // Post-generation processing via the standardized check layer
  // (src/lib/check/passes.ts). A definition opts in via `passes: []` in
  // code-marks.ts. The transforms need the segment grid, so fetch the gemara
  // slice once when any check runs. Marks additionally hand through the
  // deterministic yerushalmi floor anchors the resolver stashed; enrichments
  // fetch the daf's real Rashi/Tosafot text when a check wants to verify
  // cited quotes against it.
  runChecks: async (rc, a) => {
    const slice = await getGemaraSlice(rc.env, a.tractate, a.page, false);
    if (a.kind === 'mark') {
      return runPasses(a.def.passes ?? [], a.parsed, {
        tractate: a.tractate,
        page: a.page,
        segmentsHe: slice.segments_he,
        defId: a.def.id,
        lang: rc.lang,
        // The yerushalmi-floor transform needs the deterministic floor anchors the
        // resolver stashed; harmless (and absent) for every other mark.
        yerushalmiFloor: a.inputs.vars.__yerushalmiFloor as YerushalmiFloorGroup[] | undefined,
      });
    }
    // commentary-verbatim needs the daf's real Rashi/Tosafot text to verify
    // cited quotes against — fetch it only when a check actually wants it.
    let commentaryHe: string[] | undefined;
    if (a.def.passes?.includes('commentary-verbatim')) {
      const com = await getCommentariesSlice(rc.env, a.tractate, a.page, false);
      commentaryHe = Object.values(com.by_commentator)
        .map((c) => stripHtmlServer(c.hebrew))
        .filter(Boolean);
    }
    return runPasses(a.def.passes ?? [], a.parsed, {
      tractate: a.tractate,
      page: a.page,
      segmentsHe: slice.segments_he,
      commentaryHe,
      // halacha-ground drops cited code refs Sefaria does not link to the topic.
      halachaCodes: a.inputs.vars.__halachaCodes as TopicCodifier[] | undefined,
      // questions-ground checks every citation against the numbered passages.
      questionPool: a.inputs.vars.__questionPool as PoolEntry[] | undefined,
      // aggadata-ground drops parallels Sefaria does not link to the story.
      parallelCandidates: a.inputs.vars.__parallelCandidates as ParallelCandidate[] | undefined,
      defId: a.def.id,
      lang: rc.lang,
    });
  },
  finishText: (rc, a) => withHebrewFirst(rc.env, a.parsed, a.lang),
  lintGate: (rc, cacheKey, info) =>
    noteLintAttempt(rc.env, rc.ctx, cacheKey, {
      enrichmentId: info.producerId,
      tractate: info.tractate,
      page: info.page,
      lang: info.lang,
      issues: info.issues,
    }),
  costStamp: (model, usage, lang, cacheVersion) =>
    costStampOf(model, usage as LLMUsage | null | undefined, lang, cacheVersion),
  recordUsage: (rc, args) =>
    captureLlmUsage(rc, {
      kind: args.kind,
      id: args.id,
      tractate: args.tractate,
      page: args.page,
      result: args.result as {
        model?: string;
        usage?: LLMUsage | null;
        parse_error?: string | null;
      },
    }),
  hooks: {
    // Computed extractors — deterministic, no LLM. Same cache shape as LLM
    // results so the rest of the pipeline (caching, dependency resolution,
    // dev panel run-state) is uniform.
    computedMark: async (rc, def, tractate, page) => {
      const extractor = def.extractor;
      if (extractor.kind !== 'computed') {
        throw new Error(
          `mark ${def.id}: computedMark hook called for extractor.kind=${extractor.kind}`,
        );
      }
      const fn = COMPUTED_FNS[extractor.fn];
      if (!fn) throw new Error(`mark ${def.id}: no computed fn '${extractor.fn}' registered`);
      const t0 = Date.now();
      const raw = await fn(rc.env, tractate, page);
      // Split the serve-but-don't-write flag off the parsed body — it rides the
      // envelope (so run-producer skips the cache write), not the stored value.
      const { transient, ...parsed } = raw;
      const elapsed_ms = Date.now() - t0;
      const content = JSON.stringify(parsed);
      return {
        content,
        parsed,
        parse_error: null,
        model: `computed:${extractor.fn}`,
        transport: 'computed',
        attempts: 1,
        usage: null,
        elapsed_ms,
        prompt_chars: 0,
        resolved: {
          system_prompt: `(computed fn: ${extractor.fn})`,
          user_prompt: `(no LLM call — deterministic extraction from upstream data source)`,
        },
        cache_hit: false,
        ...(transient ? { transient: true } : {}),
      };
    },
    // Special cases that don't fit the segments-only transform signature yet:
    //   - rabbi:  needs the daf Hebrew text, not the segment grid (A1b will port it).
    //   - places: a side effect (backlog logging), not a parsed-output transform.
    markPostParse: async (rc, a) => {
      let parsed = a.parsed;
      if (parsed && a.def.id === 'rabbi') {
        await ensureLearnedAdjacency(rc.env);
        const slice = await getGemaraSlice(rc.env, a.tractate, a.page, false);
        parsed = postProcessRabbi(
          parsed,
          stripHtmlServer(String(a.vars.hebrew ?? '')),
          slice.segments_he.join('\n'),
        );
        // Ground each rabbi's generation through the registry (relational homonym
        // disambiguation off the daf's cast): authoritative era when identified,
        // neutral 'unknown' for a homonym we can't pin — so the reader's era color
        // is grounded, not a freeform per-daf guess. Then fill the generations
        // grounding had no opinion on (genSource 'none') from rabbi-places.
        parsed = groundRabbiInstances(parsed);
        parsed = fillUngroundedGenerations(parsed);
        if (isYerushalmiTractate(a.tractate)) {
          parsed = repairYerushalmiRabbis(parsed, slice.segments_he);
        }
      } else if (parsed && a.def.id === 'places') {
        // Places have no global gazetteer — log every observed location to the
        // "needs global enrichment" backlog so we can see what to add over time.
        recordObservedPlacesFromMark(rc, parsed, a.tractate, a.page);
      }
      return parsed;
    },
    enrichmentPreResolve: async (rc, a) => {
      const { def, markInput, tractate, page } = a;
      // Graph short-circuit for rabbi.relationships. Sefaria's rabbi graph
      // (src/lib/data/rabbi-hierarchy.json) is the source of truth for who
      // a rabbi's teachers/students/colleagues were — much more reliable than
      // an LLM call, deterministic, free, and instant. We only fall through to
      // the LLM when the graph misses (rabbi not found OR node has no edges).
      if (def.id === 'rabbi.relationships') {
        const inst = rabbiMarkInputFields(markInput);
        const envelope = (data: unknown, slug: string, transient?: boolean) => ({
          content: JSON.stringify(data),
          parsed: data,
          parse_error: null,
          model: `graph:${slug}`,
          transport: 'graph',
          attempts: 0,
          usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
          elapsed_ms: 0,
          prompt_chars: 0,
          resolved: {
            system_prompt: `(graph lookup: ${slug})`,
            user_prompt: `(graph lookup for rabbi: ${inst.name || inst.nameHe})`,
          },
          cache_hit: false,
          recipe_hash: a.recipeHash,
          ...(transient ? { transient: true } : {}),
        });
        // Grounded instance → resolve the graph node by SLUG directly. A name
        // re-resolution here is first-wins and homonym-blind — it re-pinned
        // grounded "Rav Kahana" mentions to whatever bearer the index lists
        // first, contradicting the mark's own verdict.
        if (inst.slug) {
          const hit = lookupRelationshipsBySlug(inst.slug, inst.name || undefined);
          if (hit) return envelope(hit.data, hit.slug);
          // Pinned but edge-less node — fall through to the LLM path (the
          // prompt's mark_input now carries the slug as a disambiguator).
          return null;
        }
        // Grounding says AMBIGUOUS homonym: several registry rabbis share the
        // name and the daf evidence can't pin one. Do NOT first-win a graph
        // node and do NOT let the LLM guess — serve an honest empty payload.
        // `transient`: rabbi.relationships is scope-global keyed by the NAME
        // slug, which a later-resolved same-name instance shares; the degraded
        // payload must not occupy that key.
        if (inst.genSource === 'ambiguous') {
          const data: RelationshipsData = {
            teachers: [],
            students: [],
            debatePartners: [],
            family: [],
            prose:
              'Several rabbis in the sources share this name, and this mention ' +
              'could not be pinned to one of them — so no relationship map is shown.',
          };
          return envelope(data, 'ambiguous', true);
        }
        if (inst.name) {
          const hit = lookupRelationships(
            inst.name,
            inst.nameHe || undefined,
            // 'unknown' must not scope findSlug's generation-prefix step.
            inst.generation !== 'unknown' ? inst.generation : undefined,
          );
          if (hit) return envelope(hit.data, hit.slug);
          // Miss — fall through to the LLM path with the disambiguation prompt.
        }
        return null;
      }
      // Deterministic short-circuit for rabbi.identity. The slug / region / places
      // / moved fields come from the precomputed rabbi-places.json join (the same
      // enrichRabbi the legacy /api/daf-context used) — an LLM can't produce a
      // Sefaria slug, so there's no fallback path: enrichRabbi always returns an
      // IdentifiedRabbi (nulled fields for rabbis not in the dataset). This is the
      // single source of canonical identity data the timeline + bio sidebar read.
      // rabbi.classification — counted from the Shas-wide pass (rabbi-profile.ts)
      // when the sage is grounded and has enough scored mentions; the prompt
      // stays as the fallback for thin or unknown sages. The pre-resolve hook
      // has no reader language, so the justification is the English text; the
      // Hebrew card reads the category token and the numbers either way.
      if (def.id === 'rabbi.classification') {
        const inst = rabbiMarkInputFields(markInput);
        const counted = inst.slug ? classificationFromProfile(inst.slug, 'en') : null;
        if (counted) {
          return {
            content: JSON.stringify(counted),
            parsed: counted,
            parse_error: null,
            model: `profile:${canonicalSlug(inst.slug as string)}`,
            transport: 'lookup',
            attempts: 0,
            usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
            elapsed_ms: 0,
            prompt_chars: 0,
            resolved: {
              system_prompt: '(deterministic: rabbi-profile.json, counted over the Bavli)',
              user_prompt: `(classification profile for rabbi: ${inst.name || inst.nameHe || '(unnamed)'})`,
            },
            cache_hit: false,
            recipe_hash: a.recipeHash,
          };
        }
      }
      if (def.id === 'rabbi.identity') {
        // Always short-circuit — there is no useful LLM fallback (a model can't
        // know a Sefaria slug), and the placeholder prompt must never run.
        //
        // KNOWN DEFERRED ISSUE (homonym cache collision): rabbi.identity is
        // scope-global keyed by instance id = the NAME slug, so every
        // same-name instance — ambiguous or resolved, and two DIFFERENTLY
        // resolved homonyms — shares one cache key. We don't change keys
        // (a key change cold-misses all of Shas). Mitigations here: (1) the
        // ambiguous path serves a degraded payload marked `transient`, which
        // runProducer serves WITHOUT writing, so it can't poison the shared
        // key; (2) the slug path joins the dataset directly (no name
        // first-wins). Residual: resolved homonyms sharing one name share one
        // cached identity entry (first writer wins on later cache hits), and
        // an ambiguous instance whose name already has a cached resolved
        // entry is served that entry by the cache-hit path upstream of this
        // hook. A real fix needs the slug in the cache key — deferred.
        const inst = rabbiMarkInputFields(markInput);
        // Grounded slug → direct dataset join, never a name re-resolution.
        let ident = inst.slug
          ? enrichRabbiBySlug(inst.slug, inst.name, inst.nameHe, inst.generation)
          : null;
        let transient = false;
        if (!ident && !inst.slug && inst.genSource === 'ambiguous') {
          // Grounding says: several registry rabbis share this name and the
          // daf evidence can't pin one. Serve an honest name-only identity —
          // a name join here would re-pin the first-listed bearer (the
          // "Rav Kahana → rav-kahana-(ii), amora-ey-1" defect).
          ident = {
            slug: null,
            name: inst.name || inst.nameHe,
            nameHe: inst.nameHe,
            generation: inst.generation,
            region: null,
            places: [],
            moved: null,
            bio: null,
            image: null,
            wiki: null,
            genSource: 'ambiguous',
            ...(inst.homonyms && inst.homonyms > 1 ? { homonyms: inst.homonyms } : {}),
          };
          transient = true;
        }
        if (!ident) {
          // Ungrounded instance (older cached mark runs) — the legacy
          // name-keyed join.
          ident = enrichRabbi(inst.name, inst.nameHe, inst.generation);
          // Rabbi not in the bundled dataset → add to the "needs global
          // enrichment" backlog so we can track who to add a base bio for as
          // usage grows. (Ambiguous homonyms are NOT recorded — they're in
          // the registry several times over, not missing from it.)
          if (!ident.slug && (inst.name || inst.nameHe)) {
            recordUnknownRabbi(rc.env, rc.ctx, {
              name: inst.name || undefined,
              nameHe: inst.nameHe || undefined,
              generation: inst.generation,
              tractate,
              page,
            });
          }
        }
        return {
          content: JSON.stringify(ident),
          parsed: ident,
          parse_error: null,
          model: ident.slug
            ? `lookup:${ident.slug}`
            : transient
              ? 'lookup:ambiguous'
              : 'lookup:miss',
          transport: 'lookup',
          attempts: 0,
          usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
          elapsed_ms: 0,
          prompt_chars: 0,
          resolved: {
            system_prompt: '(deterministic lookup: rabbi-places.json)',
            user_prompt: `(identity lookup for rabbi: ${inst.name || inst.nameHe || '(unnamed)'})`,
          },
          cache_hit: false,
          recipe_hash: a.recipeHash,
          ...(transient ? { transient: true } : {}),
        };
      }
      // rabbi.identity.pin — EXPERIMENTAL AI homonym disambiguation. Only the
      // 'ambiguous' instances pay an LLM call; every other instance returns a
      // transient no-op (no spend, not cached). Scope is LOCAL, so a confident
      // pin caches per daf+name — it never touches the global rabbi.identity
      // key (the documented homonym-collision hazard above).
      if (def.id === 'rabbi.identity.pin') {
        const inst = rabbiMarkInputFields(markInput);
        const ambiguous = inst.genSource === 'ambiguous';
        const pin = ambiguous
          ? await computeRabbiPin(rc.env, tractate, page, inst)
          : ({
              slug: null,
              name: inst.name || inst.nameHe,
              nameHe: inst.nameHe,
              generation: inst.generation,
              region: null,
              places: [],
              moved: null,
              bio: null,
              image: null,
              wiki: null,
              genSource: inst.genSource ?? 'none',
              confidence: 'none',
              reason: '',
              homonyms: inst.homonyms ?? 0,
            } satisfies RabbiPin);
        const pinned = pin.genSource === 'ai-pin' && !!pin.slug;
        return {
          content: JSON.stringify(pin),
          parsed: pin,
          parse_error: null,
          model: pinned ? `pin:${pin.slug}` : 'pin:declined',
          transport: 'lookup',
          attempts: 0,
          usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
          elapsed_ms: 0,
          prompt_chars: 0,
          resolved: {
            system_prompt: '(rabbi.identity.pin: AI homonym disambiguation)',
            user_prompt: `(homonym pin for rabbi: ${inst.name || inst.nameHe || '(unnamed)'})`,
          },
          cache_hit: false,
          recipe_hash: a.recipeHash,
          // A confident pin caches (local scope, per daf+name); a no-op /
          // decline is transient so it never occupies the key.
          ...(pinned ? {} : { transient: true }),
        };
      }
      return null;
    },
    enrichmentPostResolve: async (rc, a) => {
      const { def, inputs, markInput, tractate, page } = a;
      // Deterministic accumulation step — runs LAST (its mark deps are resolved
      // above) and writes per-rabbi observation slices to KV as a side effect.
      // No LLM. See runRabbiObservations + src/worker/rabbi-observations.ts.
      if (def.id === 'rabbi.observations') {
        return { shortCircuit: await runRabbiObservations(rc, def, tractate, page, inputs) };
      }
      // Pre-fetch the focal pasuk's Hebrew verbatim, plain English translation,
      // surrounding verses (prev/next), classical Tanach commentaries, and Torah
      // Temimah for pesukim.* enrichments so the model reads real peshat +
      // commentary context instead of reconstructing from memory.
      let pasukHe = '';
      let pasukEn = '';
      let pasukNeighbors = '';
      let pasukCommentaries = '';
      let torahTemimah = '';
      let crossRefsHe = '';
      if (def.id.startsWith('pesukim.')) {
        const mi = markInput as { verseRef?: string; fields?: { verseRef?: string } } | null;
        const focalRef = mi?.verseRef ?? mi?.fields?.verseRef ?? '';
        if (focalRef) {
          const needRich =
            def.id === 'pesukim.tanach-context' ||
            def.id === 'pesukim.why-here' ||
            def.id === 'pesukim.mechanism' ||
            def.id === 'pesukim.qa';
          const ctx = await fetchPasukPromptContext(rc.env, focalRef, {
            includeNeighbors: needRich,
            includeCommentaries: needRich,
          });
          pasukHe = ctx.he;
          pasukEn = ctx.en;
          pasukNeighbors = ctx.neighbors;
          pasukCommentaries = ctx.commentaries;
          torahTemimah = ctx.torahTemimah;
        }
        // For synthesis only: also fetch Hebrew for every OTHER pasuk cited on
        // the daf, so the LLM can quote cross-references (e.g. Tehillim 119:148
        // when the focal is 119:62) without reconstructing from training memory.
        if (def.id === 'pesukim.synthesis') {
          const pesukimAnchors = inputs.anchors.pesukim as
            | { fields?: { verseRef?: string } }[]
            | undefined;
          if (Array.isArray(pesukimAnchors) && pesukimAnchors.length > 0) {
            const seen = new Set<string>([focalRef]);
            const lines: string[] = [];
            for (const inst of pesukimAnchors) {
              const ref = inst?.fields?.verseRef;
              if (!ref || seen.has(ref)) continue;
              seen.add(ref);
              const he = await fetchPasukHebrewForPrompt(rc.env, ref);
              if (he) lines.push(`- ${ref}: "${he}"`);
            }
            crossRefsHe = lines.join('\n');
          }
        }
      }
      // Scope the moves injected into the section-level argument enrichments
      // (argument.synthesis, argument.voices) to THIS section. The argument-move
      // mark emits every move on the daf; handing the LLM the whole list with only
      // a soft "filter to this section" instruction makes synthesis summarize the
      // entire sugya (worst for a 1-segment opening excerpt) and lets voices pull
      // in rabbis from other sections. selectSectionMoves narrows to the section's
      // moves and dedupes them. Move-level (argument-move.*) enrichments are NOT
      // scoped — they deliberately get the full list to cross-reference other moves.
      if (def.mark === 'argument') {
        const mi = markInput as { startSegIdx?: number; endSegIdx?: number } | null;
        const all = inputs.anchors['argument-move'];
        if (
          mi &&
          typeof mi.startSegIdx === 'number' &&
          typeof mi.endSegIdx === 'number' &&
          Array.isArray(all)
        ) {
          inputs.anchors['argument-move'] = selectSectionMoves(all as MoveLike[], {
            startSegIdx: mi.startSegIdx,
            endSegIdx: mi.endSegIdx,
          });
        }
      }
      // Ground aggadata.background on our static sage registry (rabbi-places +
      // rabbi-hierarchy) and segment-anchored dafyomi background/insights.
      let storySages = '';
      let storyContext = '';
      if (def.id === 'aggadata.background') {
        const mi = markInput as { startSegIdx?: unknown; endSegIdx?: unknown } | null;
        const start = typeof mi?.startSegIdx === 'number' ? mi.startSegIdx : null;
        const end = typeof mi?.endSegIdx === 'number' ? mi.endSegIdx : start;
        const range = start !== null && end !== null ? { start, end } : null;
        const [rabbiInsts, ctxItems] = await Promise.all([
          readMarkInstances(rc.env, 'rabbi', tractate, page).catch(() => []),
          range ? collectContext(rc.env, tractate, page).catch(() => []) : Promise.resolve([]),
        ]);
        storySages = formatStorySages(rabbiInsts, range, resolveRabbi, lookupRelationshipsBySlug);
        if (range) {
          const segs: number[] = [];
          for (let s = range.start; s <= range.end; s++) segs.push(s);
          storyContext = formatSegmentStudyAids(
            ctxItems,
            segs,
            new Set(['dafyomi:background', 'dafyomi:insights']),
          );
        }
      }

      // Give rishonim.synthesis the enclosing argument section summary plus any
      // segment-anchored dafyomi Tosfos/Insights notes already in the context pool.
      let sectionContext = '';
      let segmentStudyAids = '';
      if (def.id === 'rishonim.synthesis') {
        const mi = markInput as { segIdx?: unknown } | null;
        const segIdx = typeof mi?.segIdx === 'number' ? mi.segIdx : null;
        if (segIdx !== null) {
          const [sections, ctxItems] = await Promise.all([
            readMarkInstances(rc.env, 'argument', tractate, page).catch(() => []),
            collectContext(rc.env, tractate, page).catch(() => []),
          ]);
          sectionContext = formatSectionContextForSegment(sections, segIdx);
          segmentStudyAids = formatSegmentStudyAids(
            ctxItems,
            [segIdx],
            new Set(['dafyomi:tosfos', 'dafyomi:insights']),
          );
        }
      }

      return {
        vars: {
          pasuk_he: pasukHe,
          pasuk_en: pasukEn,
          pasuk_neighbors: pasukNeighbors,
          pasuk_commentaries: pasukCommentaries,
          torah_temimah: torahTemimah,
          cross_refs_he: crossRefsHe,
          story_sages: storySages,
          story_context: storyContext,
          section_context: sectionContext,
          segment_study_aids: segmentStudyAids,
        },
      };
    },
    // daf-background.concepts has no global glossary — log every term it emits to
    // the observed-concept backlog so the canonical glossary can be grown from
    // real usage later (same collect-now pattern as observed-place).
    enrichmentPostParse: (rc, a) => {
      if (a.parsed && !a.parse_error && a.def.id === 'daf-background.concepts') {
        recordObservedConceptsFromEnrichment(rc, a.parsed, a.tractate, a.page);
      }
    },
  },
};

/** Fire a best-effort daf-index write off the request critical path. Errors are
 *  swallowed (the index is additive — a miss just falls back to enumerate-probe);
 *  `waitUntil` lets it finish after the response without adding run latency. */
function fireDafIndex(rc: RunCtx, p: Promise<void>): void {
  const done = p.catch(() => {});
  if (rc.ctx?.waitUntil) rc.ctx.waitUntil(done);
  else void done;
}

async function runMarkOnce(
  rc: RunCtx,
  def: SchemaMarkDefinition,
  tractate: string,
  page: string,
  bypassCache: boolean,
): Promise<RunResult> {
  // Staging-only marks never spend on production, whatever path asked for them
  // (reader run, queue, workflow, neighbour warm).
  if (isStagingOnlyId(def.id) && stagingOnlyBlockedInRun(rc.env)) {
    throw new StagingOnlyProducerError(def.id);
  }
  if (!producerRunsOn(def.id, tractate)) {
    throw new Error(`mark ${def.id} does not apply to ${tractate}`);
  }
  assertNotesAllowed(def.id, tractate, page);
  const res = (await runProducer(RUN_PORTS, rc, 'mark', def, tractate, page, undefined, {
    bypassCache,
    lang: rc.lang,
  })) as RunResult;
  // Stamp the daf-index on a FRESH write only (a cache hit is already indexed).
  if (!res.cache_hit && rc.env.CACHE && !rc.fanOutOnly) {
    fireDafIndex(rc, recordMarkDafIndex(rc.env.CACHE, def.id, tractate, page, rc.lang, res));
  }
  return res;
}

/** The segment range a section-level argument enrichment is being computed for,
 *  as a `${startSegIdx}-${endSegIdx}` stamp — or null when the enrichment isn't
 *  section-anchored (so no range guard applies). Used to reject a cache hit
 *  whose title-derived key resolved to a stale, differently-ranged entry. */
function sectionRangeOf(def: EnrichmentDefinition | null, markInput: unknown): string | null {
  if (def?.mark !== 'argument') return null;
  const mi = markInput as { startSegIdx?: number; endSegIdx?: number } | null;
  if (mi && typeof mi.startSegIdx === 'number' && typeof mi.endSegIdx === 'number') {
    return `${mi.startSegIdx}-${mi.endSegIdx}`;
  }
  return null;
}

/** Project a (flattened) enrichment definition into the recipe shape recipeHash
 *  expects — the generation inputs that determine output. The runtime def is the
 *  studio-registry shape (no nested `extractor`), so we build it explicitly
 *  rather than hashing a lossy projection. Lang-agnostic: any prompt / schema /
 *  model edit (en OR he) moves the hash, so the same value is computed at the
 *  write site and the /api/stale check site regardless of run language. */
function enrichmentRecipe(def: EnrichmentDefinition): { extractor: unknown } {
  return {
    extractor: {
      system_prompt: def.system_prompt,
      user_prompt_template: def.user_prompt_template,
      system_prompt_he: def.system_prompt_he,
      user_prompt_template_he: def.user_prompt_template_he,
      model: def.model,
      output_schema: def.output_schema,
      // Also output-determining (passed to runLLM): a change to either changes
      // generation even with identical prompts. (`model` unset = the user's
      // default model — a runtime resolution outside the definition, so a change
      // there is not a recipe change and is intentionally out of scope.)
      thinking_off: def.thinking_off,
      reasoning_effort: def.reasoning_effort,
    },
  };
}

// Marks whose anchor is the whole daf (one daf-level note, not a per-instance
// extractor). Their enrichments analyse the whole daf, so they must always run
// and cache at the single canonical {fields:{}} instance.
const WHOLE_DAF_MARK_IDS: ReadonlySet<string> = new Set(
  CODE_MARKS.filter((m) => (m as { anchor?: string }).anchor === 'whole-daf').map((m) => m.id),
);

/** The two def shapes isWholeDafEnrichment has to classify identically: the rich
 *  code/KV-authored shape, which names its mark `target_mark`, and the KV-flat
 *  shape loadEnrichmentDef returns, which names it `mark`. Requiring one or the
 *  other means a def shape that drops both cannot quietly compile into "not a
 *  whole-daf enrichment" — which is the leak described below. */
type WholeDafCandidate = { scope: EnrichmentScope } & (
  | { target_mark: string; mark?: string }
  | { target_mark?: string; mark: string }
);

/** True for a whole-daf enrichment: a local enrichment whose target mark is a
 *  whole-daf note (daf-background.concepts, argument-overview.flow, tidbit.essay,
 *  biyun.essay). Such an enrichment has exactly one instance per daf, so
 *  runEnrichmentOnce keys it to the canonical {fields:{}} instance for every
 *  caller. MUST read BOTH def shapes: rich code defs carry `target_mark`, but
 *  the KV-flat shape loadEnrichmentDef returns renames it to `mark`
 *  (adaptCodeEnrichment) — and the DEPENDENCY walk loads defs through exactly
 *  that loader, so reading only `target_mark` silently disabled the collapse
 *  for every dep run: each per-section/per-rabbi parent re-ran and re-cached
 *  daf-background.concepts under its own instance key (~20 paid runs per daf
 *  of one identical whole-daf piece — the #426 leak, resurfaced through the
 *  flat shape). Exported for the regression test that pins this set. */
export function isWholeDafEnrichment(def: WholeDafCandidate): boolean {
  const targetMark = def.target_mark ?? def.mark;
  return def.scope === 'local' && !!targetMark && WHOLE_DAF_MARK_IDS.has(targetMark);
}

async function runEnrichmentOnce(
  rc: RunCtx,
  def: EnrichmentDefinition,
  tractate: string,
  page: string,
  markInput: unknown,
  bypassCache: boolean,
  modelOverride?: LLMModelId,
  parentChain: ReadonlySet<string> = new Set(),
  /** Free-text qualifier (e.g. the user's question for argument-move.qa).
   *  Hashed into the cache key when present, and exposed to the prompt
   *  template as {{user_question}}. */
  userQuestion?: string,
): Promise<RunResultEnrichment> {
  // Collapse whole-daf enrichments to the canonical {fields:{}} instance no
  // matter who calls them. The dependency walk runs an enrichment dep with the
  // PARENT's markInput (producer-run.ts), so a whole-daf enrichment pulled in by
  // a per-section (argument.synthesis) or per-rabbi (rabbi.synthesis) producer
  // would otherwise re-run and re-cache under a fresh key per section/rabbi —
  // dozens of redundant runs/daf of the identical whole-daf result (e.g.
  // daf-background.concepts fired ~22x/daf). Keying every caller to one instance
  // makes them share one cache entry; idempotent for callers already passing it.
  // Staging-only producers (Questions, every *.qa answer, archived marks) never
  // spend on production, whatever path asked for them.
  if (isStagingOnlyId(def.id) && stagingOnlyBlockedInRun(rc.env)) {
    throw new StagingOnlyProducerError(def.id);
  }
  assertNotesAllowed(def.id, tractate, page);
  const effInput = isWholeDafEnrichment(def) ? { fields: {} } : markInput;
  const res = (await runProducer(RUN_PORTS, rc, 'enrich', def, tractate, page, effInput, {
    bypassCache,
    lang: rc.lang,
    modelOverride,
    parentChain,
    userQuestion,
  })) as RunResultEnrichment;
  // Daf-index on a fresh write of a daf-scoped (local) enrichment. Skip global/
  // spine (daf-agnostic) and qualified .qa runs (lazy, not in the eager set).
  if (!res.cache_hit && rc.env.CACHE && def.scope === 'local' && !userQuestion) {
    fireDafIndex(
      rc,
      recordEnrichmentDafIndex(rc.env.CACHE, def.id, tractate, page, effInput, rc.lang, res),
    );
  }
  return res;
}

// ===========================================================================
// rabbi.observations — deterministic reverse-index capture.
//
// Joins the daf's already-extracted entity marks (rabbi / places / aggadata /
// argument-move / pesukim) into per-rabbi observation slices and writes one KV
// slice per rabbi+daf. The pure join logic lives in rabbi-observations.ts;
// this wrapper does the I/O: resolve each rabbi/place's segment positions by
// matching their Hebrew against the daf segments, resolve canonical slugs via
// enrichRabbi, opportunistically read cached rabbi.location for the high-
// confidence place tier, then persist. Never calls an LLM, never amplifies
// LLM cost (location is read-from-cache only). This is the COLLECT half.
// ===========================================================================

/** Daf component of a rabbi-obs key — mirrors cache-keys.ts slugDaf so the
 *  inspect endpoint's prefix list is stable. */
export function obsDafSlug(tractate: string, page: string): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9.-]+/g, '_');
  return `${clean(tractate)}:${clean(page)}`;
}
function obsSlugId(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .slice(0, 80);
}

function asInstances(v: unknown): Array<Record<string, unknown>> {
  return Array.isArray(v) ? (v as Array<Record<string, unknown>>) : [];
}
function rangeItemsOf(v: unknown): RangeItem[] {
  return asInstances(v)
    .filter((i) => typeof i.startSegIdx === 'number' && typeof i.endSegIdx === 'number')
    .map((i) => ({
      startSegIdx: i.startSegIdx as number,
      endSegIdx: i.endSegIdx as number,
      fields: (i.fields as Record<string, unknown>) ?? {},
    }));
}

async function runRabbiObservations(
  rc: RunCtx,
  def: EnrichmentDefinition,
  tractate: string,
  page: string,
  inputs: ResolvedInputs,
): Promise<RunResultEnrichment> {
  const t0 = Date.now();
  const computedAt = new Date().toISOString();
  const segmentsHe = (inputs.vars.segments_he as string[] | undefined) ?? [];
  const normSegs = segmentsHe.map(normalizeForMatch);

  const rabbiInsts = asInstances(inputs.anchors.rabbi);
  const placeInsts = asInstances(inputs.anchors.places);
  // Dedupe by move id: a doubled argument-move cache would otherwise
  // double-count every per-move observation in the reverse index.
  const moves = dedupeBy(rangeItemsOf(inputs.anchors['argument-move']), (m) =>
    String((m.fields as { id?: unknown })?.id ?? `${m.startSegIdx}-${m.endSegIdx}`),
  );
  const aggadata = rangeItemsOf(inputs.anchors.aggadata);
  const pesukim = rangeItemsOf(inputs.anchors.pesukim);

  // rabbi.location is per-rabbi; read it from cache (no LLM trigger) so the
  // high-confidence place tier lights up for browsed dafs (synthesis prefetch
  // already computed it). Absent on a cold warm walk — we just skip the tier.
  const locDef = await loadEnrichmentDef(rc.env, 'rabbi.location');

  const resolvedRabbis: ResolvedRabbi[] = [];
  for (const inst of rabbiInsts) {
    const fields = (inst.fields as Record<string, unknown>) ?? {};
    const name = String(fields.name ?? '');
    const nameHe = String(fields.nameHe ?? inst.excerpt ?? '');
    if (!name && !nameHe) continue;
    const generation = (fields.generation ?? 'unknown') as GenerationId;
    // Slug precedence: (1) the grounding stamp on the mark instance (the
    // mark's own homonym verdict — never re-resolve a pinned instance by
    // name); (2) SKIP an instance grounding marked AMBIGUOUS — accumulating
    // its observations would require exactly the name-keyed first-wins pin
    // grounding refused to make, attributing this daf's material to the
    // wrong same-name rabbi in the reverse index; (3) the legacy name join
    // for ungrounded (older-cache) instances.
    const stampedSlug = typeof fields.slug === 'string' && fields.slug ? fields.slug : null;
    let slug: string;
    if (stampedSlug) {
      slug = stampedSlug;
    } else if (fields.genSource === 'ambiguous') {
      continue;
    } else {
      const ident = enrichRabbi(name, nameHe, generation);
      slug = ident.slug ?? obsSlugId(name || nameHe);
    }
    if (!slug) continue;
    const segIdxs = resolveSegIdxs(String(inst.excerpt ?? nameHe), normSegs);

    let location: { place: string } | null = null;
    if (locDef) {
      try {
        const iid = await instanceIdOf(inst);
        const hit = await readCachedResult(
          rc.env,
          keyForEnrichment(locDef, iid, { tractate, page }),
        );
        const place = (hit?.parsed as { place?: string } | null)?.place;
        if (typeof place === 'string' && place.trim()) location = { place: place.trim() };
      } catch {
        /* best-effort; high tier is optional */
      }
    }

    resolvedRabbis.push({ slug, name: name || nameHe, nameHe, generation, segIdxs, location });
  }

  const resolvedPlaces: ResolvedPlace[] = placeInsts
    .map((inst) => {
      const fields = (inst.fields as Record<string, unknown>) ?? {};
      return {
        name: String(fields.name ?? ''),
        nameHe: String(fields.nameHe ?? ''),
        kind: typeof fields.kind === 'string' ? fields.kind : undefined,
        region: typeof fields.region === 'string' ? fields.region : undefined,
        segIdxs: resolveSegIdxs(String(inst.excerpt ?? fields.nameHe ?? ''), normSegs),
      };
    })
    .filter((p) => p.name || p.nameHe);

  const slices = buildObservationSlices({
    tractate,
    page,
    defHash: def.cache_version,
    computedAt,
    rabbis: resolvedRabbis,
    places: resolvedPlaces,
    moves,
    aggadata,
    pesukim,
  });

  // Persist: one idempotent slice per (rabbi, daf), keyed by canonical slug.
  // Concurrent daf runs never clobber each other (distinct keys); re-running a
  // daf overwrites only its own slices. A per-slug dirty marker is a cheap
  // breadcrumb for a future synthesis pass (no atomic-append needed).
  const dafSlug = obsDafSlug(tractate, page);
  const byType: Record<string, number> = {};
  let totalObs = 0;
  if (rc.env.CACHE) {
    for (const slice of slices) {
      await rc.env.CACHE.put(keyForRabbiObs(slice.slug, dafSlug), JSON.stringify(slice));
      await rc.env.CACHE.put(keyForRabbiObsDirty(slice.slug), computedAt);
      totalObs += slice.observations.length;
      for (const o of slice.observations) byType[o.type] = (byType[o.type] ?? 0) + 1;
    }
  }

  const summary = {
    tractate,
    page,
    rabbis: slices.length,
    observations: totalObs,
    byType,
    computedAt,
  };
  return {
    content: JSON.stringify(summary),
    parsed: summary,
    parse_error: null,
    model: 'computed:rabbi.observations',
    transport: 'computed',
    attempts: 0,
    usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
    elapsed_ms: Date.now() - t0,
    prompt_chars: 0,
    resolved: {
      system_prompt: '(deterministic: rabbi-observations join over daf marks)',
      user_prompt: `(rabbi.observations ${tractate} ${page}: ${slices.length} rabbis, ${totalObs} observations)`,
    },
    cache_hit: false,
  };
}

/**
 * POST /api/run — execute a mark or enrichment, return its raw output
 * + telemetry. Cache-aware: results are read/written via cache-keys.ts.
 *
 * Body:
 *   { mark_id?, enrichment_id?, ad_hoc?,
 *     tractate, page,
 *     model_override?, mark_input?, bypass_cache? }
 *
 * Exactly one of mark_id / enrichment_id / ad_hoc is required.
 */
/**
 * Compute the canonical KV cache key for a run-handler body. Returns null
 * when the body doesn't have enough info to compute one (e.g. ad-hoc with
 * no id). Used both in the producer (cache check before enqueuing) and the
 * consumer (write-through after running).
 */
export async function cacheKeyForRunBody(
  env: Bindings,
  body: JobMessage,
): Promise<{
  key: string | null;
  defKind: 'mark' | 'enrichment' | null;
}> {
  if (body.mark_id) {
    const def = await loadMarkDef(env, body.mark_id);
    if (!def) return { key: null, defKind: null };
    // The store mirrors runMarkOnce: it only namespaces :he when the mark has
    // a Hebrew prompt (hasHePrompt derived from the def's extractor), so the
    // producer's cache-check and the consumer's write-through agree on the
    // key (otherwise a HE request would hit the EN-cached mark).
    return {
      key: artifactStore(env).keyFor(markKeyInfo(def), {
        unit: { work: body.tractate, unit: body.page },
        lang: parseLang(body.lang),
      }),
      defKind: 'mark',
    };
  }
  if (body.enrichment_id) {
    const def = await loadEnrichmentDef(env, body.enrichment_id);
    if (!def) return { key: null, defKind: null };
    const instance_id = await instanceIdOf(body.mark_input);
    const qHash = body.user_question ? await qualifierHash(body.user_question) : undefined;
    return {
      key: artifactStore(env).keyFor(enrichKeyInfo(def), {
        instanceId: instance_id,
        unit: { work: body.tractate, unit: body.page },
        qualifier: qHash,
        lang: body.lang ?? 'en',
      }),
      defKind: 'enrichment',
    };
  }
  // ad_hoc has no canonical key
  return { key: null, defKind: null };
}

/**
 * Experimental cards (biyun, chart) must never lazy-warm. A cold-miss /api/run
 * for an experimental, LLM-backed producer is skipped unless the caller
 * explicitly opts in to a warm — so a reader, or a dev merely viewing the card,
 * never triggers its paid Pro-tier generation. Free (computed) producers — the
 * biyun whole-daf chip instance, deterministic enrichments — are never gated;
 * only paid LLM warms are. The experimental cards are code-defined, so the code
 * registry is the source of truth for the flag.
 */
/**
 * A producer that belongs to an experimental (dev-only) mark: the mark itself
 * (biyun, chart, yerushalmi) or an enrichment on it (biyun.essay, …). Readers
 * never see these, so nothing generates them in the background: the daf warm
 * workflow skips them and the daf-view does not count them as missing. They run
 * only from an explicit, trusted warm (the studio, a dev with the secret).
 */
/**
 * Producers that only make sense on a Bavli page. `yerushalmi` compares a Bavli
 * page with its Yerushalmi parallel. A Yerushalmi page never lists, warms or
 * runs these (nor anything built on them); every other producer runs on it.
 */
const BAVLI_ONLY_PRODUCERS = new Set(['yerushalmi']);

/** The generation chokepoint for the Yerushalmi trial: only the trial pages,
 *  and never a lookalike name (see yerushalmi-trial.ts). Bavli pages always
 *  pass. Who may start notes is decided at the door, not here. */
function assertNotesAllowed(id: string, tractate: string, page: string): void {
  const refusal = notesRefusal(tractate, page);
  if (refusal) throw new Error(`${id}: ${refusal}`);
}
export function producerRunsOn(id: string, tractate: string): boolean {
  if (!isYerushalmiTractate(tractate)) return true;
  const target = findCodeEnrichment(id)?.target_mark ?? id;
  return !BAVLI_ONLY_PRODUCERS.has(id) && !BAVLI_ONLY_PRODUCERS.has(target);
}

/**
 * Producers this environment never generates in the background: experimental
 * (dev-only) ones everywhere, and staging-only ones (Questions, every
 * suggested-questions and Q&A producer, archived marks) wherever they are
 * blocked, which is production. The warm workflow skips them, and the daf view
 * does not count them as missing. Without this, production scheduled the
 * staging-only `questions` mark, which refuses to run there, so the workflow
 * stopped partway, and every new daf stayed "partial" waiting for notes that
 * can never be written.
 */
export function notWarmedHere(id: string, env: { APP_ENV?: string }): boolean {
  return isExperimentalProducer(id) || (isStagingOnlyId(id) && stagingOnlyBlockedInRun(env));
}

export function isExperimentalProducer(id: string): boolean {
  const m = findCodeMark(id);
  if (m) return m.experimental === true;
  const e = findCodeEnrichment(id);
  const target = e?.target_mark ? findCodeMark(e.target_mark) : undefined;
  return target?.experimental === true;
}

export function isExperimentalLlmWarm(job: { mark_id?: string; enrichment_id?: string }): boolean {
  if (job.mark_id) {
    const m = findCodeMark(job.mark_id);
    return !!m && m.experimental === true && m.extractor.kind === 'llm';
  }
  if (job.enrichment_id) {
    const e = findCodeEnrichment(job.enrichment_id);
    if (e?.extractor.kind !== 'llm' || !e.target_mark) return false;
    const m = findCodeMark(e.target_mark);
    return !!m && m.experimental === true;
  }
  return false;
}

/**
 * HTTP status for a deliberate "AI is paused" refusal on /api/run. It is 429,
 * not 503, to match the budget pause: Cloudflare counts every 503 as a server
 * failure, so a credits pause (a chosen state, not an outage)
 * made the edge 5xx alert fire when a cold page fanned out many runs. The
 * client reads `paused` / `aiUnavailable` from the body, never this status.
 */
const AI_PAUSED_STATUS = 429;

/**
 * POST /api/run — async producer.
 *
 * 1. Validate body.
 * 2. Compute the canonical cache key. If KV has a fresh result and the
 *    request didn't ask for bypass_cache, return 200 with the cached result
 *    immediately (this is the hot path).
 * 3. Otherwise enqueue a JobMessage and return 202 with `{ status: 'pending',
 *    runId, cacheKey }`. The client polls /api/run-status/:runId.
 *
 * The producer invocation is short-lived: it never holds the request open
 * while an LLM call runs. The queue consumer (queue() handler at the bottom
 * of this file) does the heavy work in its own invocation and writes the
 * result to KV under `job:{runId}` AND the canonical cache key.
 */
app.post('/api/run', async (c) => {
  const parsed = await readJsonBody(c);
  if (!parsed.ok) return parsed.response;
  const raw = parsed.value;
  const body = raw as Partial<JobMessage>;
  if (!body.tractate || !body.page) return c.json({ error: 'tractate and page required' }, 400);
  // Kept off production on purpose (see staging-only.ts): never start paid work for it.
  if (
    (isStagingOnlyId(body.mark_id) || isStagingOnlyId(body.enrichment_id)) &&
    stagingOnlyHidden(c.env, c.req.url)
  ) {
    return c.json({ error: 'not available here' }, 404);
  }
  // Same daf-extent gate as /api/daf-generate: a producer run on a page that
  // doesn't exist is a doomed queue job (permanent Sefaria ref error on every
  // retry) — refuse it at the entrance instead.
  if (!isValidAmud(body.tractate, body.page)) {
    return c.json({ error: `unknown daf: ${body.tractate} ${body.page}` }, 404);
  }
  const refusal = notesRefusal(body.tractate, body.page);
  if (refusal) return c.json({ error: refusal }, 404);
  const askedFor = body.mark_id ?? body.enrichment_id;
  if (askedFor && !producerRunsOn(askedFor, body.tractate)) {
    return c.json({ error: `${askedFor} does not apply to ${body.tractate}` }, 404);
  }

  // Hijack lockdown: the privileged knobs let a caller run arbitrary prompts
  // (ad_hoc), pick an expensive model (model_override), or force fresh paid runs
  // (bypass_cache) — i.e. use the worker as a free LLM proxy. Gate them behind
  // STUDIO_SECRET. Public callers get the safe subset only: a registered
  // mark/enrichment on real daf content, cached, default model.
  const trusted = isTrustedRequest(c);
  if (!trusted) {
    if (body.ad_hoc !== undefined) return c.json({ error: 'ad_hoc runs require studio auth' }, 403);
    if (body.model_override !== undefined)
      return c.json({ error: 'model_override requires studio auth' }, 403);
  }

  if (body.model_override && !isLLMModelId(body.model_override)) {
    return c.json({ error: 'model_override must start with @cf/ or openrouter/' }, 400);
  }
  if (!body.mark_id && !body.enrichment_id && !body.ad_hoc) {
    return c.json({ error: 'mark_id, enrichment_id, or ad_hoc required' }, 400);
  }
  const job: JobMessage = {
    runId: '', // assigned below
    mark_id: body.mark_id,
    enrichment_id: body.enrichment_id,
    ad_hoc: trusted ? body.ad_hoc : undefined,
    tractate: body.tractate,
    page: body.page,
    model_override: trusted ? body.model_override : undefined,
    mark_input: body.mark_input,
    // Public callers can't force a fresh paid run; downgrade to cache-respecting.
    bypass_cache: trusted ? body.bypass_cache === true : false,
    user_question:
      typeof body.user_question === 'string' && body.user_question.trim().length > 0
        ? body.user_question
        : undefined,
    lang: isContentLang(body.lang) && body.lang !== 'en' ? body.lang : undefined,
  };

  // A typed question: tidy it, and refuse one that is empty or too long before
  // anything is looked up or charged. Studio callers are exempt from the limits
  // below, not from this.
  if (job.enrichment_id === ASK_ENRICHMENT) {
    const clean = [...(job.user_question ?? '').replace(/\s+/g, ' ')]
      .filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127)
      .join('')
      .trim();
    if (clean.length < ASK_MIN_CHARS) {
      return c.json({ status: 'error', error: 'Type a question first.', refused: 'empty' }, 400);
    }
    if (clean.length > ASK_MAX_CHARS) {
      return c.json(
        {
          status: 'error',
          error: `Keep the question under ${ASK_MAX_CHARS} characters.`,
          refused: 'too-long',
        },
        400,
      );
    }
    job.user_question = clean;
  }

  // Whole-daf enrichments have exactly ONE instance per daf: collapse whatever
  // mark_input the caller sent (usually none) to the canonical {fields:{}}
  // BEFORE any key/id derivation, so the hot-path cache check, the SWR read,
  // the runId, and the returned polling cacheKey all target the entry the
  // consumer actually writes (runEnrichmentOnce applies the same collapse).
  // Without this a bare POST /api/run on an already-cached whole-daf enrichment
  // missed the hot path (instanceIdOf(undefined) is a different hash) and took
  // a pointless queue round-trip, and its ?k= fallback named a key that is
  // never written.
  if (job.enrichment_id) {
    const wdDef = await loadEnrichmentDef(c.env, job.enrichment_id);
    if (wdDef && isWholeDafEnrichment(wdDef)) job.mark_input = { fields: {} };
  }

  // Hot path: canonical cache hit short-circuits the queue entirely. The
  // store read maps a corrupt entry to a miss (same as the old inline parse),
  // so a corrupt cache falls through to enqueue exactly as before.
  if (!job.bypass_cache) {
    const { key } = await cacheKeyForRunBody(c.env, job);
    if (key && c.env.CACHE) {
      const result = (await readCachedResult(c.env, key)) as RunResultEnrichment | null;
      if (result) {
        try {
          // Section-enrichment range guard (mirrors runEnrichmentOnce): the
          // title-keyed section cache can hold another section's result after a
          // re-extraction shifts the title's range. Only serve the hot-path hit
          // when the stamped range matches the requested section; otherwise
          // fall through to enqueue so it recomputes for the correct range.
          const def = job.enrichment_id ? await loadEnrichmentDef(c.env, job.enrichment_id) : null;
          const mdef = job.mark_id ? await loadMarkDef(c.env, job.mark_id) : null;
          const schema = def ? enrichOutputSchema(def) : mdef ? markOutputSchema(mdef) : undefined;
          const sectionRange = sectionRangeOf(def, job.mark_input);
          // A junk-shaped entry is a miss: fall through to enqueue, and the
          // consumer's runProducer regenerates + overwrites it.
          // A translated stand-in is not served as final here: fall through
          // so a note written from the source is generated to replace it.
          if (
            !isStandIn(result) &&
            (!sectionRange || result.section_range === sectionRange) &&
            outputMatchesShallow(schema, result.parsed)
          ) {
            // Record the cache-hit so per-mark / per-enrichment hit-rate is real.
            recordTelemetry(c, runTelemetryRec(job, { ...result, cache_hit: true }, 0));
            // total_ms isn't stored in the cached payload (only added at run
            // exit), so inject it on cache-hits — the panel renders it as the
            // run badge and shows "undefinedms" otherwise.
            // Source typo fixes apply to what is sent, never to what is cached.
            const served = await correctServedResult(result);
            return c.json({ status: 'ok', result: { ...served, cache_hit: true, total_ms: 0 } });
          }
        } catch {
          /* def load failed; fall through to enqueue */
        }
      }
    }
  }

  // Experimental cards (biyun, chart) never lazy-warm: only an explicit, trusted
  // warm enqueues their paid Pro-tier LLM job. A reader — or a dev merely
  // viewing the card — gets cache-only. Cache hits above still serve, so already-
  // warmed experimental content keeps rendering; this gates only the WARM.
  // Explicit warm = a trusted bypass_cache (e.g. the studio re-run) or a trusted
  // warm_experimental flag.
  const rawWarmExperimental = (raw as { warm_experimental?: unknown }).warm_experimental === true;
  const explicitWarm = job.bypass_cache || (trusted && rawWarmExperimental);
  // Carry the exemption to the consumer: a trusted explicit run must survive
  // the ai-down circuit breaker end-to-end (route gate AND consumer gate).
  if (explicitWarm) job.explicit = true;
  const skipExperimentalWarm = !explicitWarm && isExperimentalLlmWarm(job);

  // Stale-while-revalidate: on a version-bump miss, serve the PREVIOUS version's
  // cached value (tagged refreshing) while the new one recomputes in the
  // background — so bumping a cache_version never makes readers wait. (No
  // human-edit path writes the enrichment cache today; when one exists it must
  // be CAS-guarded so this never overwrites an edit.)
  if (!job.bypass_cache && job.enrichment_id && c.env.CACHE) {
    const def = await loadEnrichmentDef(c.env, job.enrichment_id);
    if (def) {
      // Mirror the hot path's section-range guard via the store's accept
      // predicate: don't serve a stale result stamped for a different section
      // than the one requested (and a corrupt prev value reads as a miss, so
      // it falls through to a normal enqueue exactly as before).
      const sectionRange = sectionRangeOf(def, job.mark_input);
      const swr = await artifactStore(c.env).getSWR(
        enrichKeyInfo(def),
        {
          instanceId: await instanceIdOf(job.mark_input),
          unit: { work: job.tractate, unit: job.page },
          qualifier: job.user_question ? await qualifierHash(job.user_question) : undefined,
          lang: job.lang ?? 'en',
        },
        {
          accept: (v) =>
            (!sectionRange || (v as RunResultEnrichment).section_range === sectionRange) &&
            outputMatchesShallow(enrichOutputSchema(def), (v as RunResultEnrichment).parsed),
        },
      );
      // Serve only a PREVIOUS-version hit here (the canonical key was already
      // checked — and missed or range-failed — on the hot path above). The
      // recompute job + the 202 fallthrough keep targeting the CANONICAL key.
      if (swr.stale && swr.value) {
        const result = swr.value as RunResultEnrichment;
        // Enqueue the recompute only when budget allows (else just serve
        // stale; the warm path will fill the new version when budget frees)
        // and only when not gated as an experimental warm. `refreshing`
        // reflects whether a recompute was ACTUALLY queued — otherwise the
        // client polls a run that will never start and keeps the updating
        // marker up (experimental cards stay stale until explicitly warmed;
        // budget-paused stays stale until budget frees).
        const customRun = isCustomQuestionEnrichment(job.enrichment_id) && !!job.user_question;
        let refreshing = false;
        if (
          c.env.ENRICHMENT_QUEUE &&
          !skipExperimentalWarm &&
          (explicitWarm || !(await readAiDown(c.env.CACHE))) &&
          (await checkBudget(c.env, { custom: customRun })).ok
        ) {
          job.runId = await makeRunId(job);
          await c.env.ENRICHMENT_QUEUE.send(job);
          refreshing = true;
        }
        recordTelemetry(c, runTelemetryRec(job, { ...result, cache_hit: true }, 0));
        // Source typo fixes apply to what is sent, never to what is cached.
        const served = await correctServedResult(result);
        return c.json({
          status: 'ok',
          result: { ...served, cache_hit: true, total_ms: 0, stale: true, refreshing },
        });
      }
    }
  }

  // Cold miss on an experimental card without an explicit warm: do NOT enqueue
  // the paid job. Return a clear, non-pending signal so the client shows
  // "not generated" rather than polling a run that will never start.
  if (skipExperimentalWarm) {
    return c.json({ status: 'skipped', reason: 'experimental', experimental: true, warmed: false });
  }

  // Provider-down circuit breaker: while AI spending is unavailable (out of
  // credits, key spending cap, provider outage) a cold run cannot succeed, so
  // answer with the explained paused envelope NOW instead of enqueueing a
  // doomed job the client would poll for minutes. `resolveAiDown` is
  // authoritative on the out-of-credits case (it checks the actual balance, not
  // just the reactive sentinel). Cached/SWR content already served above; a
  // trusted explicit warm still goes through (it is the recovery probe).
  if (!explicitWarm) {
    const down = await resolveAiDown(c.env);
    if (down) {
      return c.json(
        {
          status: 'error',
          error: aiUnavailableMessage(down.reason),
          paused: true,
          aiUnavailable: true as const,
          reason: down.reason,
        },
        AI_PAUSED_STATUS,
      );
    }
  }

  // Typed questions: the cache hit above was free. A NEW question is limited per
  // session, per IP and per minute, and can be switched off with one env var.
  // Runs after the paused checks so a paused request does not use up a question.
  let askQuota: Quota | undefined;
  if (job.enrichment_id === ASK_ENRICHMENT && !trusted) {
    if (askDisabled(c.env)) {
      return c.json(
        {
          status: 'error',
          error: 'Questions are paused for now. Please try again later.',
          disabled: true,
        },
        503,
      );
    }
    let sid = readSessionId(c.req.header('cookie'));
    if (!sid) {
      const fresh = newSessionCookie();
      sid = fresh.id;
      c.header('Set-Cookie', fresh.header);
    }
    const gate = await gateAsk(
      c.env,
      sid,
      questionsClientIp(c),
      await qualifierHash(job.user_question ?? ''),
    );
    askQuota = gate.quota;
    if (!gate.ok) {
      const why =
        gate.scope === 'burst'
          ? 'You are asking quickly. Wait a minute and try again.'
          : gate.scope === 'session'
            ? "You've used today's questions. They reset at midnight UTC. Questions others have already asked still open instantly."
            : 'Too many questions came from this network today. Please try again tomorrow.';
      return c.json(
        {
          status: 'error',
          error: why,
          rateLimited: true,
          scope: gate.scope,
          retryAfter: gate.retryAfter,
          quota: gate.quota,
        },
        429,
      );
    }
  }

  // Budget gate before enqueueing real LLM work. Cache hits already returned
  // above (free, ungated). The queue consumer re-checks at the runLLM
  // chokepoint, but failing here gives the client an immediate paused signal.
  const customRun = isCustomQuestionEnrichment(job.enrichment_id) && !!job.user_question;
  const gate = await checkBudget(c.env, { custom: customRun });
  if (!gate.ok) {
    return c.json(
      {
        status: 'error',
        error: pauseErrorMessage(gate.scope),
        paused: true,
        scope: gate.scope,
        retryAfter: pauseRetryAfterSec(gate.until),
        ...pausedAiFields(gate.scope),
      },
      429,
    );
  }
  // After the budget gate so staging (no queue, GENERATION_DISABLED=1) answers
  // with the paused envelope rather than a 503.
  if (!c.env.ENRICHMENT_QUEUE) {
    return c.json({ error: 'ENRICHMENT_QUEUE binding not available' }, 503);
  }
  job.runId = await makeRunId(job);
  // Compute the canonical cache key up-front so the client can use it as a
  // polling fallback. runEnrichmentOnce writes to this key right before the
  // queue handler writes `job:{runId}`; if the consumer is terminated in
  // that gap (CPU limit, restart) the canonical key may have the result
  // while the job key never lands. Returning the cacheKey lets the client
  // recover by checking it directly via run-status.
  const { key: cacheKey } = job.bypass_cache
    ? { key: null as string | null }
    : await cacheKeyForRunBody(c.env, job);
  await c.env.ENRICHMENT_QUEUE.send(job);
  return c.json(
    {
      status: 'pending',
      runId: job.runId,
      cacheKey: cacheKey ?? undefined,
      ...(askQuota ? { quota: askQuota } : {}),
      ...pendingRunFollowUp(job.runId, cacheKey),
    },
    202,
  );
});

/**
 * POST /api/run-sources — read-only companion to /api/run for the dev inspector.
 * Given a mark/enrichment + daf (+ optional mark_input), resolves ONLY the
 * source TEXTS that producer feeds into its prompt (gemara / commentaries /
 * mishna / halacha-refs / yerushalmi-text / aggregated context) and returns them
 * as `{ sources: { <name>: { chars, content } } }`.
 *
 * Deliberately a separate endpoint, NOT a field on the cached RunResult: the
 * source texts are large (KB-scale each) and would bloat every reader's card
 * fetch + KV entry for a dev-only view. Here they're computed on demand from the
 * source slices: NO LLM (the `{enrichment}`/`{mark}` deps are skipped and the
 * Revach AI matcher runs cache-only) and NO enrichment-result is written. It
 * does the same deterministic source reads a normal page read does — so a cold
 * daf populates the shared source-slice cache (gemara/commentary/etc.) on a
 * miss, exactly as the already-public /api/run would; this is a strict subset of
 * that endpoint's surface (no model, no studio knobs), so it needs no extra auth.
 */
app.post('/api/run-sources', async (c) => {
  const parsed = await readJsonBody(c);
  if (!parsed.ok) return parsed.response;
  const raw = parsed.value;
  const body = raw as {
    mark_id?: string;
    enrichment_id?: string;
    tractate?: string;
    page?: string;
    mark_input?: unknown;
    lang?: string;
  };
  if (!body.tractate || !body.page) return c.json({ error: 'tractate and page required' }, 400);
  if (!body.mark_id && !body.enrichment_id)
    return c.json({ error: 'mark_id or enrichment_id required' }, 400);

  const def = body.enrichment_id
    ? await loadEnrichmentDef(c.env, body.enrichment_id)
    : await loadMarkDef(c.env, body.mark_id!);
  if (!def) {
    const what = body.enrichment_id ? `enrichment ${body.enrichment_id}` : `mark ${body.mark_id}`;
    return c.json({ error: `${what} not found` }, 404);
  }

  const rc: RunCtx = {
    env: c.env,
    url: c.req.url,
    ctx: c.executionCtx,
    lang: parseLang(body.lang),
  };
  const inputs = await resolveDependencies(
    rc,
    def.dependencies,
    body.tractate,
    body.page,
    body.mark_input,
    false,
    new Set(),
    true,
  );
  return c.json({ sources: inputs.sources });
});

/**
 * POST /api/warm-daf — comprehensively pre-warm one daf (marks + every
 * per-instance enrichment up to suggested-questions). Enqueues a single
 * `warm_deep` job; the consumer runs the marks and fans out the enrichment
 * warm jobs (cache-respecting). The client fires this for the adjacent dapim
 * on idle so forward/back navigation lands on a fully-cached page.
 */
app.post('/api/warm-daf', async (c) => {
  const parsed = await readJsonBody(c);
  if (!parsed.ok) return parsed.response;
  const raw = parsed.value;
  const body = raw as { tractate?: string; page?: string; lang?: string };
  if (!body.tractate || !body.page) return c.json({ error: 'tractate and page required' }, 400);
  const refusal = notesRefusal(body.tractate, body.page);
  if (refusal) return c.json({ error: refusal }, 404);
  if (!c.env.ENRICHMENT_QUEUE)
    return c.json({ error: 'ENRICHMENT_QUEUE binding not available' }, 503);
  // Don't fan out a deep-warm storm once the daily budget is paused.
  const gate = await checkBudget(c.env, { custom: false });
  if (!gate.ok) {
    return c.json(
      {
        status: 'error',
        error: pauseErrorMessage(gate.scope),
        paused: true,
        scope: gate.scope,
        retryAfter: pauseRetryAfterSec(gate.until),
      },
      429,
    );
  }
  const lang: ContentLang = parseLang(body.lang);
  const runId = `warm-deep:${body.tractate}:${body.page}:${lang}:${Math.floor(Date.now() / 1000)}`
    .replace(/[^a-zA-Z0-9._:-]+/g, '_')
    .slice(0, 200);
  await c.env.ENRICHMENT_QUEUE.send({
    runId,
    warm_deep: true,
    tractate: body.tractate,
    page: body.page,
    ...(lang !== 'en' ? { lang } : {}),
  });
  return c.json({ status: 'pending', runId }, 202);
});

/**
 * GET /api/run-status/:runId — polling endpoint for queued jobs.
 * Reads `job:{runId}` from KV. While the job is still running, returns 202
 * with `{ status: 'pending' }`. When done, returns 200 with the result.
 *
 * Optional `?k=<cacheKey>` query: if `job:{runId}` is missing, falls back
 * to the canonical cache key. Covers the gap where the queue consumer
 * wrote canonical cache but was terminated before writing the job key.
 * Only a producer result key (`mark:` / `enrich:`, the only keys /api/run
 * hands out) is read. Any other key is treated as a miss: the fallback once
 * read whatever key it was given, including the private reader bug reports.
 */
const RUN_RESULT_KEY = /^(mark|enrich):/;
app.get('/api/run-status/:runId', async (c) => {
  const runId = c.req.param('runId');
  const cache = c.env.CACHE;
  if (!cache) return c.json({ error: 'CACHE binding not available' }, 503);
  const jobKey = `job:${runId}`;
  const raw = await cache.get(jobKey);
  if (raw !== null) {
    // A job record that cannot be read still answers 'corrupt job record': the
    // caller is polling for a specific run, and telling it the run has not
    // started yet would leave it polling forever.
    const job = parseJSONAs<object>(raw, storedObjectShape, jobKey);
    if (!job) return c.json({ status: 'error', error: 'corrupt job record' }, 500);
    const jobResult = (job as { result?: unknown }).result;
    if (!jobResult) return c.json(job);
    return c.json({ ...job, result: await correctServedResult(jobResult) });
  }
  const cacheKey = c.req.query('k');
  if (cacheKey && RUN_RESULT_KEY.test(cacheKey)) {
    // store.get maps a corrupt canonical entry to a miss — same fall-through
    // to pending the old inline parse had.
    const result = await readCachedResult(c.env, cacheKey);
    if (result) {
      const served = await correctServedResult(result);
      return c.json({ status: 'ok', result: { ...served, cache_hit: true, total_ms: 0 } });
    }
  }
  return c.json({ status: 'pending', retryAfterSeconds: RUN_RETRY_AFTER_S }, 202);
});

// --- Recorded observations -----------------------------------------------
// The queue-failure ring buffer read and the per-rabbi observation index now
// live in ./routes/observations.
registerObservationRoutes(app);

// --- Admin: spend + reachability ------------------------------------------
// The LLM cost ledger, the budget read/reset and the HebrewBooks probe now
// live in ./routes/admin-cost.
registerAdminCostRoutes(app);

// Spot-check the Revach placer for one daf: how each whole-daf Revach entry got
// placed (or left whole-daf) against this amud's argument sections, with `via`
// (revach-section = deterministic, ai = fallback). Read-only by default
// (LLM-free); pass ?ai=1 to also run the cached AI fallback (one LLM call + KV
// write on a cold daf). Needs the daf's `argument` mark + dafyomi warm.
app.get('/api/admin/revach-check/:tractate/:page', async (c) => {
  // ?ai=1 is a paid model call started by the caller, so it needs the studio
  // secret. The plain read below stays open.
  const withAi = c.req.query('ai') === '1';
  if (withAi && !isTrustedRequest(c)) {
    return c.json({ error: 'studio auth required (?ai=1)' }, 403);
  }
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const sections = (await readMarkInstances(c.env, 'argument', tractate, page))
    .filter((i) => typeof i.startSegIdx === 'number' && typeof i.endSegIdx === 'number')
    .map((i) => ({
      startSegIdx: i.startSegIdx as number,
      endSegIdx: i.endSegIdx as number,
      title: typeof i.fields?.title === 'string' ? i.fields.title : undefined,
      summary: typeof i.fields?.summary === 'string' ? i.fields.summary : undefined,
    }));
  const items = await collectContext(c.env, tractate, page, { sections });
  // Deterministic by default (LLM-free); pass ?ai=1 to also run the cached AI
  // fallback (may make one LLM call + write KV on a cold daf).
  if (withAi) await placeRevachWithAi(c.env, tractate, page, items);
  const sectionTitleForSeg = (seg: number) =>
    sections.find((s) => seg >= s.startSegIdx && seg <= s.endSegIdx)?.title ?? null;
  const revach = items
    .filter((it) => it.source === 'dafyomi:revach')
    .map((it) => ({
      entry: (it.title?.en ?? it.body?.en ?? '').slice(0, 80),
      placed: it.segs.length ? `${it.segs[0]}-${it.segs[it.segs.length - 1]}` : null,
      section: it.segs.length ? sectionTitleForSeg(it.segs[0]) : null,
      via: it.via ?? null,
      confidence: it.confidence ?? null,
      refs: (it.refs ?? []).map((r) => `${r.tractate} ${r.page}`),
    }));
  return c.json({
    tractate,
    page,
    sections: sections.length,
    revachEntries: revach.length,
    placed: revach.filter((r) => r.placed).length,
    items: revach,
  });
});

// --- Admin: cache + warm ops, and the client log sink ---------------------
// Warm status, strip-ttl, cache stats, cache GC and the /api/log pair now
// live in ./routes/admin-ops.
registerAdminOpsRoutes(app);

// --- Q&A on a move ------------------------------------------------------
// The /api/qa/* endpoints and their KV registry now live in ./routes/qa.
registerQaRoutes(app);
registerQuestionsRoutes(app);

// --- Telemetry + /usage dashboard ---------------------------------------
//
// Endpoint vocabulary (open enum — string-typed):
//   'translate'           legacy /api/translate
//   'daf-context'         legacy /api/daf-context skeleton stage
//   'daf-context-stage2'  legacy /api/daf-context bio-enrichment stage
//   'studio-mark'         /api/run for a mark (see mark_id field)
//   'studio-enrichment'   /api/run for an enrichment (see enrichment_id)
//
// New entries don't need a code change — /api/usage rolls up dynamically over
// whatever endpoint values it sees in the ring buffer.
// Telemetry types + recorders (TelemetryRecord, classifyError, recordTelemetry,
// runTelemetryRec) now live in ./telemetry; imported at the top of this file.

/**
 * Cost attribution for one freshly-computed LLM result. Increments the
 * persistent daily rollup (usage-rollup.ts) so total/per-mark/per-enrichment
 * spend stays lifetime-accurate beyond the 500-entry telemetry window. Called
 * from the two LLM compute paths (runMarkOnce / runEnrichmentOnce); cache hits
 * and deterministic short-circuits don't reach here, so the rollup counts real
 * LLM calls only. Fire-and-forget via rc.ctx.
 */
function captureLlmUsage(
  rc: RunCtx,
  args: {
    kind: 'mark' | 'enrichment';
    id: string;
    tractate?: string;
    page?: string;
    result: { model?: string; usage?: LLMUsage | null; parse_error?: string | null };
  },
): void {
  const usage = args.result.usage;
  const { input, output } = normalizeUsage(usage as Parameters<typeof normalizeUsage>[0]);
  // The REAL billed amount OpenRouter returns (we send `usage:{include:true}`),
  // net of prompt-cache and at the actual routed-provider price. This is the
  // truth — the list-price estimate below under-counts price-routed DeepSeek by
  // multiples (V4 Pro routes to a third party well above its listed rate). Only
  // fall back to the list-price estimate when no billed figure came back (e.g.
  // Workers AI, or a response that dropped usage accounting).
  const billed = typeof usage?.cost === 'number' ? usage.cost : null;
  const estimate = priceCostUsd(args.result.model, usage as Parameters<typeof priceCostUsd>[1]);
  const cost = billed ?? estimate;
  // The in/out split is a list-price ESTIMATE (OpenRouter bills one number, no
  // per-side breakdown). Scale it to the billed total so the two sides sum to
  // the real cost while preserving the input-vs-output ratio from list prices.
  const split = costSplitUsd(args.result.model, usage as Parameters<typeof costSplitUsd>[1]);
  let { costInUsd, costOutUsd } = split;
  if (billed != null && costInUsd != null && costOutUsd != null) {
    const estSum = costInUsd + costOutUsd;
    const scale = estSum > 0 ? billed / estSum : 0;
    costInUsd *= scale;
    costOutUsd *= scale;
  }
  recordUsage(rc.env, rc.ctx, {
    ok: !args.result.parse_error,
    cacheHit: false,
    model: args.result.model ?? null,
    tokensIn: input,
    tokensOut: output,
    tokensCached: usage?.prompt_tokens_details?.cached_tokens ?? 0,
    costUsd: cost,
    costInUsd,
    costOutUsd,
    markId: args.kind === 'mark' ? args.id : undefined,
    enrichmentId: args.kind === 'enrichment' ? args.id : undefined,
    tractate: args.tractate,
    page: args.page,
  });
}

/** Record every place instance the `places` mark emitted into the observed-place
 *  backlog (there is no global places gazetteer, so all of them are candidates
 *  for global enrichment). */
function recordObservedPlacesFromMark(
  rc: RunCtx,
  parsed: unknown,
  tractate: string,
  page: string,
): void {
  const p = parsed as {
    instances?: Array<{
      fields?: { name?: string; nameHe?: string; kind?: string; region?: string };
    }>;
  } | null;
  if (!p || !Array.isArray(p.instances)) return;
  for (const inst of p.instances) {
    const f = inst?.fields;
    if (!f || (!f.name && !f.nameHe)) continue;
    recordObservedPlace(rc.env, rc.ctx, {
      name: f.name,
      nameHe: f.nameHe,
      kind: f.kind,
      region: f.region,
      tractate,
      page,
    });
  }
}

/** Record every term the `daf-background.concepts` enrichment emitted into the
 *  observed-concept backlog. There is no global glossary yet, so all of them are
 *  candidates for a future canonical concept registry. */
function recordObservedConceptsFromEnrichment(
  rc: RunCtx,
  parsed: unknown,
  tractate: string,
  page: string,
): void {
  const p = parsed as {
    groups?: Array<{
      category?: string;
      terms?: Array<{ term?: string; termHe?: string; gloss?: string }>;
    }>;
  } | null;
  if (!p || !Array.isArray(p.groups)) return;
  for (const g of p.groups) {
    if (!Array.isArray(g?.terms)) continue;
    for (const t of g.terms) {
      if (!t || (!t.term && !t.termHe)) continue;
      recordObservedConcept(rc.env, rc.ctx, {
        term: t.term,
        termHe: t.termHe,
        gloss: t.gloss,
        category: g.category,
        tractate,
        page,
      });
    }
  }
}

// --- Usage dashboard + bug reports --------------------------------------
// POST /api/report, the dashboard section builders and every /api/usage*
// endpoint (plus /api/shas-cost, /api/worker-health and
// /api/admin/report-dismiss) now live in ./routes/usage.
registerUsageRoutes(app);

// --- Commentaries -------------------------------------------------------
// The commentary list + on-demand translation routes (and fetchCommentaryWorks,
// re-exported above for the other in-file callers) now live in ./commentary.
registerCommentaryRoutes(app);

/**
 * Given a comma-separated list of rabbi names (or a POST body array),
 * look each up in the precomputed Sefaria-derived rabbi-places dataset
 * and return the places + region + bio snippet for each matched rabbi.
 *
 * Accepts either:
 *   GET  /api/rabbi-places?names=Rabbi%20Akiva,Rav%20Huna
 *   POST /api/rabbi-places   { "names": ["Rabbi Akiva", "Rav Huna"] }
 */

// Bio-sidebar nav: given a stable person slug (as linked from the bio text),
// return the same IdentifiedRabbi shape the dafContext uses, so the sidebar
// can swap to the target rabbi's bio without a second enrichment hop. 404 if
// the slug isn't in the registry or its reviewed additions.
app.get('/api/rabbi/:slug', async (c) => {
  const slug = canonicalSlug(c.req.param('slug'));
  const entry = await loadRabbiEntry(c.env.SAGE_GRAPH_DB, slug);
  if (!entry) return c.json({ error: `unknown slug: ${slug}` }, 404);
  const rabbi = identifyRabbiEntry(slug, entry);
  const conn = await loadConnections(
    c.env.ASSETS,
    slug,
    c.env.PUBLIC_ORIGIN ?? new URL(c.req.url).origin,
  );
  return c.json({
    rabbi,
    connections: { status: conn.status, url: `/api/rabbi-interactions/${slug}` },
  });
});

// A sage's connections as the text records them (the rabbi card's Interactions list), or an honest
// "in-progress" for sages the study has not finished. See sage-interactions.ts.
app.get('/api/rabbi-interactions/:slug', async (c) => {
  const slug = c.req.param('slug');
  return c.json(
    await loadConnections(c.env.ASSETS, slug, c.env.PUBLIC_ORIGIN ?? new URL(c.req.url).origin),
  );
});

// --- The daf's sources ---------------------------------------------------
// Reverse references, dafyomi content, citation context and the Sefaria page
// itself now live in ./routes/daf-sources.
registerDafSourcesRoutes(app);

// --- Word-level translation ---------------------------------------------
// POST /api/translate and its Sefaria context helpers now live in
// ./routes/translate.
registerTranslateRoutes(app);
// POST /api/word-info: the language and shoresh line under a one-word
// translation. See ./routes/word-info.
registerWordInfoRoutes(app);

interface GenerationsResult {
  rabbis: Array<{
    name: string;
    nameHe: string;
    generation: GenerationId;
  }>;
}

// Strip Hebrew nikkud + cantillation + common punctuation for fuzzy matching.
function normalizeHe(s: string): string {
  return s
    .replace(/[֑-ׇ]/g, '')
    .replace(/[.,:;?!"'״׳()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Expand common rabbinic abbreviations so substring scans match the canonical
// form. Run BEFORE normalizeHe. Two categories:
//
// Unambiguous (any position):
//   א"ר / א״ר   → רבי           (title part of "Rabbi X said")
//   ר'  / ר׳    → רבי           (geresh shorthand for "Rabbi")
//   אר"י        → אמר רבי יוחנן
//   אר"ל        → אמר ריש לקיש
//   אר"ז        → אמר רבי זירא
//   ריב"ל       → רבי יהושע בן לוי
//   רשב"י       → רבי שמעון בר יוחאי
//
// Context-dependent (expand only in Rabbi-Meir-dominant phrases):
//   ר"מ         → רבי מאיר   only when preceded by דברי/לדברי/כדברי/אמר/ואמר
//                            or followed by וחכמים/אומר
//
// Ambiguous forms (ר"י / ר"א / ר"ש) are NOT expanded anywhere — too many
// rabbis map to them.
export function expandAbbreviations(s: string): string {
  // Use explicit whitespace/edge lookarounds — JS `\b` does not treat Hebrew
  // letters as word characters, so it misbehaves around Hebrew text.
  const edge = (lhs: RegExp) => new RegExp(`(^|\\s)${lhs.source}(?=\\s|$)`, 'g');
  return (
    s
      // Contextual Rabbi Meir first — must run before the generic ר' rewrite so
      // that phrases like "דברי ר' מ" stay untouched if they somehow appear.
      .replace(/(^|\s)(דברי|לדברי|כדברי|אמר|ואמר)\s+ר["״]מ(?=\s|$)/g, '$1$2 רבי מאיר')
      .replace(/(^|\s)ר["״]מ\s+(וחכמים|אומר)(?=\s|$)/g, '$1רבי מאיר $2')
      // Unambiguous collapsed-abbreviation forms.
      .replace(edge(/אר["״]י/), (_m, p) => `${p}אמר רבי יוחנן`)
      .replace(edge(/אר["״]ל/), (_m, p) => `${p}אמר ריש לקיש`)
      .replace(edge(/אר["״]ז/), (_m, p) => `${p}אמר רבי זירא`)
      .replace(edge(/ריב["״]ל/), (_m, p) => `${p}רבי יהושע בן לוי`)
      .replace(edge(/רשב["״]י/), (_m, p) => `${p}רבי שמעון בר יוחאי`)
      // Generic title expansions.
      .replace(/א["״]ר(?=\s)/g, 'רבי')
      .replace(/(^|\s)ר['׳](?=\s)/g, '$1רבי')
  );
}

// Precompute: canonicalHe → { name, slug } for every rabbi in the Sefaria-
// derived dataset. Used to catch rabbis the model missed via substring match.
// The dataset leaks biblical figures and concept nouns (משה, רות, אור, תורה...),
// so filter to names that either start with a rabbinic title or are explicit
// standalone Amoraic names. Anything else risks false-positive underlines.
// Title regex for the NORMALIZED Hebrew forms below (normalizeHe expands ר' to
// רבי, so the geresh form needs no alternative). The sage-ness test for a
// registry entry itself is isRabbinicHebrewName (rabbi-graph.ts).
const RABBI_HE_TITLE_RE = /^(רבי|רב|מר|רבן|רבה|רבא|רבינא)\s/;

interface KnownRabbi {
  slug: string;
  name: string;
  nameHe: string;
  nameHeNorm: string;
  /** Set on an ALIAS whose form is a prefix of a longer name belonging to
   *  someone else ("רב אמי" inside "רב אמי בר שמואל", or the father named by
   *  "רב יצחק בריה דרב אמי"). Occurrences that fail the guard do not count. */
  guard?: HeAliasGuard;
}

interface HeAliasGuard {
  /** Reject when the word right after the match is one of these. */
  notFollowedBy?: readonly string[];
  /** Reject when the match is preceded by a patronymic connector, so the name
   *  belongs to somebody's father rather than to a speaker. */
  notAfterPatronymic?: boolean;
}

interface HeAliasEntry {
  he: string;
  slug: string;
  notFollowedBy?: string[];
  notAfterPatronymic?: boolean;
}

const HE_PATRONYMIC_PREFIX_RE = /(?:^|\s)(?:בריה\s+ד|בר|בן|ברבי)\s*$/;

/** Count word-boundary occurrences of `needle` that satisfy `guard`. Mirrors
 *  countHebrewWordBoundaryMatches' boundary rule so guarded and unguarded
 *  entries agree about what an occurrence is. */
function countGuardedMatches(haystack: string, needle: string, guard?: HeAliasGuard): number {
  if (!needle) return 0;
  if (!guard) return countHebrewWordBoundaryMatches(haystack, needle, 1);
  let count = 0;
  let from = 0;
  for (;;) {
    const idx = haystack.indexOf(needle, from);
    if (idx < 0) break;
    from = idx + needle.length;
    const beforeOk = idx === 0 || /\s/.test(haystack[idx - 1]);
    const afterOk = from === haystack.length || /\s/.test(haystack[from]);
    if (!beforeOk || !afterOk) continue;
    if (guard.notAfterPatronymic && HE_PATRONYMIC_PREFIX_RE.test(haystack.slice(0, idx))) continue;
    if (guard.notFollowedBy?.length) {
      const next = haystack.slice(from).trim().split(/\s+/, 1)[0] ?? '';
      if (guard.notFollowedBy.includes(next)) continue;
    }
    count++;
    break;
  }
  return count;
}
const KNOWN_RABBIS_HE: KnownRabbi[] = (() => {
  const out: KnownRabbi[] = [];
  for (const [slug, r] of Object.entries(RABBI_PLACES.rabbis)) {
    const he = r.canonicalHe;
    if (!he) continue;
    // Expand the geresh title first ("ר' אבהו" → "רבי אבהו"); normalizeHe alone
    // strips the apostrophe and leaves a bare "ר" the title test rejects.
    const norm = normalizeHe(expandAbbreviations(he));
    if (!norm || norm.length < 2 || norm.includes('(')) continue;
    if (!RABBI_HE_TITLE_RE.test(norm) && !RABBI_HE_STANDALONE.has(norm)) continue;
    out.push({ slug, name: r.canonical, nameHe: he, nameHeNorm: norm });
  }
  // Hebrew spellings that name an entry ALREADY above but never match it,
  // because this index carries only each entry's canonicalHe (rav-matenah is
  // stored "רב מתנה" while the Bavli writes "רב מתנא"). Evidence per alias
  // lives in rabbi-he-aliases.json.
  const bySlug = new Map(out.map((k) => [k.slug, k]));
  for (const a of (heAliasData as { aliases: HeAliasEntry[] }).aliases) {
    const target = bySlug.get(a.slug);
    if (!target) continue;
    const norm = normalizeHe(expandAbbreviations(a.he));
    if (!norm || norm === target.nameHeNorm) continue;
    const guard: HeAliasGuard | undefined =
      a.notFollowedBy?.length || a.notAfterPatronymic
        ? { notFollowedBy: a.notFollowedBy, notAfterPatronymic: a.notAfterPatronymic }
        : undefined;
    out.push({ slug: a.slug, name: target.name, nameHe: a.he, nameHeNorm: norm, guard });
  }
  // Longer names first so "רבי יוחנן בן זכאי" matches before "רבי יוחנן" claims it.
  out.sort((a, b) => b.nameHeNorm.length - a.nameHeNorm.length);
  return out;
})();

// Short-form index: TITLE + FIRST GIVEN NAME of multi-part canonical names
// ("רבי תנחום" from "רבי תנחום בר חנילאי"), built ONCE. The full-form-only scan
// missed every daf that cites a rabbi by his everyday short name. Guards:
//   - skip entries whose raw canonicalHe carries a parenthetical disambiguator
//     ("רב (שם אמורא)", "רבי מנא (1)") — their stripped token soup yields junk
//     shorts that falsely claim uniqueness;
//   - skip when the would-be short form IS some rabbi's full canonical form
//     ("רבי תנחום" is also Rabbi Tanhum's complete name) — the full-form scan
//     above already owns that string;
//   - skip patronymic second tokens (a "רבי בר..." shape has no given name).
// A short form mapping to ONE entry identifies that rabbi; mapping to several
// is still a real mention (the name IS in the text) that grounding gets to
// disambiguate from candidates.
const HE_PATRONYMIC_TOKENS: ReadonlySet<string> = new Set(['בר', 'בן', 'בריה', 'ברבי']);
const KNOWN_RABBIS_HE_SHORT: Map<string, KnownRabbi[]> = (() => {
  const fullForms = new Set(KNOWN_RABBIS_HE.map((k) => k.nameHeNorm));
  const m = new Map<string, KnownRabbi[]>();
  for (const k of KNOWN_RABBIS_HE) {
    if (k.nameHe.includes('(')) continue;
    const tokens = k.nameHeNorm.split(' ');
    if (tokens.length < 3) continue;
    if (!RABBI_HE_TITLE_RE.test(k.nameHeNorm)) continue;
    if (HE_PATRONYMIC_TOKENS.has(tokens[1])) continue;
    const short = `${tokens[0]} ${tokens[1]}`;
    if (fullForms.has(short)) continue;
    const list = m.get(short);
    if (list) list.push(k);
    else m.set(short, [k]);
  }
  return m;
})();

/** English TITLE + FIRST GIVEN NAME ("Rabbi Tanchum" from "Rabbi Tanchum bar
 *  Chanilai") — the honest display name for a short-form mention that maps to
 *  several registry entries. */
function shortEnglishName(name: string): string {
  const tokens = name.trim().split(/\s+/);
  return tokens.length >= 2 ? `${tokens[0]} ${tokens[1]}` : name;
}

// Count word-boundary occurrences (same boundary rule as above). `cap` bounds
// the scan for callers that only need existence or a small comparison —
// counting stops once the cap is reached.
function countHebrewWordBoundaryMatches(
  haystack: string,
  needle: string,
  cap = Number.POSITIVE_INFINITY,
): number {
  if (!needle) return 0;
  let count = 0;
  let from = 0;
  while (count < cap) {
    const idx = haystack.indexOf(needle, from);
    if (idx < 0) break;
    const beforeOk = idx === 0 || /\s/.test(haystack[idx - 1]);
    const afterIdx = idx + needle.length;
    const afterOk = afterIdx === haystack.length || /\s/.test(haystack[afterIdx]);
    if (beforeOk && afterOk) count++;
    from = idx + 1;
  }
  return count;
}

// Aramaic/Hebrew tokens that sometimes trail a rabbi's name when the model
// over-copies context (e.g. "ר' אלכסנדרי בתר צלותיה" = "Rabbi Alexandri
// AFTER HIS PRAYER"). None of these words are ever part of a rabbi name, so
// truncating at the first occurrence leaves only the name itself.
const NAMEHE_STOP_TOKENS: ReadonlySet<string> = new Set([
  // Attribution verbs
  'אמר',
  'אמרה',
  'אמרו',
  'אומר',
  'אומרת',
  'אומרים',
  'מתני',
  'דרש',
  'דריש',
  // Stative / motion / perception
  'קאי',
  'קם',
  'יתיב',
  'הוה',
  'הווה',
  'פתח',
  'חזא',
  'אזל',
  'אתא',
  'שמע',
  'אשכח',
  'אקלע',
  'מטא',
  'בעי',
  'בעא',
  'סבר',
  // Pronouns / prepositions that never belong in a name
  'בתר',
  'קמיה',
  'עליה',
  'עלה',
  'להו',
]);

// Truncate nameHe at the first clear stop-token so downstream matching (and
// the client's per-word underline) doesn't paint extra trailing words.
export function sanitizeNameHe(nameHe: string): string {
  if (!nameHe) return nameHe;
  const tokens = nameHe.split(/\s+/).filter(Boolean);
  const keep: string[] = [];
  for (const tok of tokens) {
    const norm = tok.replace(/[֑-ׇ]/g, '').replace(/[.,:;?!"'״׳()[\]{}]/g, '');
    if (NAMEHE_STOP_TOKENS.has(norm)) break;
    keep.push(tok);
  }
  return keep.join(' ').trim();
}

/** Words after a name that make it someone else's: a patronymic ("רבי יוסי בר בון"). */
const NAME_PATRONYMIC: ReadonlySet<string> = new Set(['בר', 'בן', 'ברבי', 'בריה', 'בי']);
/** One or two letters fused to the front of a name ("ורבי", "דרבי"). */
const NAME_PREFIX = /^[ודלכשבמה]{1,2}$/;

/**
 * Start positions of the mentions of `name` on its own in normalized Hebrew
 * `text`, one per occurrence, so overlapping longer names never double-count.
 * A mention may carry a fused prefix ("ורבי יוסי"). It is not on its own when
 * it begins a longer name in `longer` that continues the same person's name
 * ("רבי יוסי בר בון"; a pair like "רבי אמי ורבי אסי" names two people and does
 * not count), or is itself a son's patronymic ("ברבי יוסי", "בר רבי יוסי").
 * With `patronymic`, a mention followed by a patronymic word ("רבי יוסי בר ...")
 * is also not on its own, even when that longer name is not in `longer`.
 */
export function standaloneMentions(
  text: string,
  name: string,
  longer: Iterable<string>,
  opts: { patronymic?: boolean } = {},
): number[] {
  if (!name) return [];
  const covering = [...longer].filter(
    (l) => l.startsWith(`${name} `) && !/^ו(רבי|רב|רבן|רבנן)(\s|$)/.test(l.slice(name.length + 1)),
  );
  const out: number[] = [];
  for (let from = 0; ; ) {
    const at = text.indexOf(name, from);
    if (at < 0) break;
    from = at + 1;
    const end = at + name.length;
    if (end < text.length && !/\s/.test(text[end])) continue;
    let wordStart = at;
    while (wordStart > 0 && !/\s/.test(text[wordStart - 1])) wordStart--;
    const prefix = text.slice(wordStart, at);
    if (prefix && !NAME_PREFIX.test(prefix)) continue;
    if (prefix.endsWith('ב') && name.startsWith('רבי')) continue; // "ברבי X": son of X
    const before = text.slice(0, wordStart).trim().split(/\s+/).pop() ?? '';
    if (before === 'בר' || before === 'בן' || before === 'בריה') continue;
    if (covering.some((l) => text.startsWith(l, at))) continue;
    const next = text.slice(end).trim().split(/\s+/, 1)[0] ?? '';
    if (opts.patronymic && NAME_PATRONYMIC.has(next)) continue;
    out.push(at);
  }
  return out;
}

// Scan the daf's Hebrew text for canonical rabbi forms and return any that
// don't already appear in the model's output. Generation is left 'unknown'
// for now — they still get a grey underline and show up in the timeline.
export function augmentWithKnownRabbis(
  modelRabbis: GenerationsResult['rabbis'],
  hebrewText: string,
  punctuatedText = hebrewText,
): GenerationsResult['rabbis'] {
  const crossesBoundary = nameCrossesBoundary(punctuatedText);
  const sanitized = dedupeBy(
    modelRabbis
      .map((r) => ({ ...r, nameHe: sanitizeNameHe(r.nameHe) }))
      .filter((r) => r.nameHe.length > 0 && !crossesBoundary(r.nameHe)),
    // Drop a rabbi the model named twice (same person, identical Hebrew name)
    // so the rabbi anchors fed to downstream enrichments aren't doubled.
    (r) => normalizeHe(r.nameHe),
  );
  const textNorm = normalizeHe(expandAbbreviations(hebrewText));
  const seenHe = new Set(sanitized.map((r) => normalizeHe(r.nameHe)));
  const added: GenerationsResult['rabbis'] = [];
  for (const k of KNOWN_RABBIS_HE) {
    if (seenHe.has(k.nameHeNorm)) continue;
    if (crossesBoundary(k.nameHe)) continue;
    if (countGuardedMatches(textNorm, k.nameHeNorm, k.guard) === 0) continue;
    // Some full names are short ("רבי יוסי" is Rabbi Yose b. Chalafta's whole
    // name). When every occurrence sits inside a longer name already found
    // ("רבי יוסי בר בון"), that sage is not on the daf.
    if (standaloneMentions(textNorm, k.nameHeNorm, seenHe, { patronymic: true }).length === 0)
      continue;
    added.push({ name: k.name, nameHe: k.nameHe, generation: 'unknown' });
    seenHe.add(k.nameHeNorm);
  }
  // Second pass: SHORT forms (title + first given name). Runs after the
  // full-form pass so a daf that carries the full name never double-adds.
  // The nameHe we stamp is the matched short span exactly as it appears in
  // the (normalized) daf text — the client's verbatim matcher anchors it, so
  // the mention gets an underline/gutter presence instead of being invisible.
  for (const [short, entries] of KNOWN_RABBIS_HE_SHORT) {
    if (seenHe.has(short)) continue;
    if (crossesBoundary(short)) continue;
    if (countHebrewWordBoundaryMatches(textNorm, short, 1) === 0) continue;
    // Skip the occurrences that are just the inside of a longer already-seen
    // name (the daf says "רבי תנחום בר חנילאי", which the full pass already
    // added). A daf that carries "רבן יוחנן בן זכאי" AND a later standalone
    // "רבן יוחנן" still gets the standalone mention.
    if (standaloneMentions(textNorm, short, seenHe).length === 0) continue;
    const unique = entries.length === 1 ? entries[0] : null;
    added.push({
      // Unique mapping → the registry entry's canonical name (this IS that
      // rabbi); several bearers → the honest short English name, generation
      // 'unknown', and grounding disambiguates from the candidate set.
      name: unique ? unique.name : shortEnglishName(entries[0].name),
      nameHe: short,
      generation: 'unknown',
    });
    seenHe.add(short);
  }
  return [...sanitized, ...added];
}

// --- Shared enrichment --------------------------------------------------
// An IdentifiedRabbi is the unit of state shared across the three features
// that care about rabbis in a daf: underlines, timeline, geography map, and
// the bio sidebar. Produced by joining the AI model's output with the
// precomputed Sefaria-derived rabbi-places dataset.
interface IdentifiedRabbi {
  slug: string | null;
  name: string;
  nameHe: string;
  generation: GenerationId;
  era?: ReviewedEra;
  identityStatus?: 'reviewed_person';
  region: 'israel' | 'bavel' | null;
  places: string[];
  moved: Movement;
  bio: string | null;
  image: string | null;
  wiki: string | null;
  /** Grounding provenance (mirrors the client type): stamped on the degraded
   *  identity payload served for an unpinnable homonym so the reader can say
   *  WHY there is no registry join. Absent on legacy/slug-resolved payloads. */
  genSource?: string;
  /** Registry candidate count for the name when >1 (homonym). */
  homonyms?: number;
}

function identifyRabbiEntry(slug: string, entry: RabbiPlacesEntry): IdentifiedRabbi {
  const rawGen = entry.generation ?? 'unknown';
  const generation = GENERATION_ID_SET.has(rawGen) ? (rawGen as GenerationId) : 'unknown';
  return {
    slug,
    name: entry.canonical,
    nameHe: entry.canonicalHe ?? '',
    generation,
    ...(entry.era ? { era: entry.era } : {}),
    ...(entry.identityStatus ? { identityStatus: entry.identityStatus } : {}),
    region: entry.region ?? deriveRegionFromGeneration(generation),
    places: entry.places ?? [],
    moved: entry.moved ?? null,
    bio: entry.bio ?? null,
    image: entry.image ?? null,
    wiki: entry.wiki ?? null,
  };
}

/**
 * enrichRabbi for an instance grounding ALREADY pinned to a registry slug —
 * a direct dataset join, no name re-resolution (the name path is first-wins
 * and homonym-blind, so re-resolving a grounded "Rav Kahana" by name can land
 * on a different same-name bearer). Null when the slug isn't in the dataset
 * (shouldn't happen — grounding slugs come from the same Sefaria slug space).
 */
function enrichRabbiBySlug(
  slug: string,
  name: string,
  nameHe: string,
  generation: GenerationId,
): IdentifiedRabbi | null {
  slug = canonicalSlug(slug);
  const entry = RABBI_PLACES.rabbis[slug];
  if (!entry) return null;
  const finalGen: GenerationId =
    generation !== 'unknown'
      ? generation
      : typeof entry.generation === 'string' && GENERATION_ID_SET.has(entry.generation)
        ? (entry.generation as GenerationId)
        : 'unknown';
  return {
    slug,
    name: entry.canonical || name,
    nameHe,
    generation: finalGen,
    region: entry.region ?? deriveRegionFromGeneration(finalGen),
    places: entry.places ?? [],
    moved: entry.moved ?? null,
    bio: entry.bio ?? null,
    image: entry.image ?? null,
    wiki: entry.wiki ?? null,
  };
}

/**
 * Read a rabbi enrichment's mark_input in BOTH shapes it arrives in — the
 * sidebar's flat `{name, nameHe, generation, ...}` and the warm queue's
 * mark-instance `{excerpt, fields: {name, ...}}` — including the grounding
 * stamps (slug / genSource / homonyms) groundRabbiInstances wrote onto the
 * rabbi mark. The stamps are how the deterministic short-circuits below honor
 * the mark's homonym verdict instead of re-resolving by name (first-wins).
 */
export function rabbiMarkInputFields(markInput: unknown): {
  name: string;
  nameHe: string;
  generation: GenerationId;
  slug: string | null;
  genSource: string | null;
  homonyms: number | null;
} {
  const o = (markInput && typeof markInput === 'object' ? markInput : {}) as Record<
    string,
    unknown
  >;
  const f = (o.fields && typeof o.fields === 'object' ? o.fields : o) as Record<string, unknown>;
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  const gen = str(f.generation);
  return {
    name: str(f.name),
    nameHe: str(f.nameHe) || str(o.excerpt),
    generation: GENERATION_ID_SET.has(gen) ? (gen as GenerationId) : 'unknown',
    slug: str(f.slug) || null,
    genSource: str(f.genSource) || null,
    homonyms: typeof f.homonyms === 'number' ? f.homonyms : null,
  };
}

export function deriveRegionFromGeneration(g: GenerationId): 'israel' | 'bavel' | null {
  if (g.startsWith('amora-ey') || g.startsWith('tanna') || g === 'zugim') return 'israel';
  if (g.startsWith('amora-bavel') || g === 'savora') return 'bavel';
  return null;
}

/**
 * Fill an 'unknown' generation from the resolved registry entry (when it's a
 * valid id). The model's / explicit generation always wins when it's known —
 * it disambiguates homonyms (e.g. "Rabbi Elazar", "Rav Huna") by context, which
 * the name-keyed registry can't. We only reach for the registry when the model
 * abstained, so a recognised later authority (Rashi, a named Gaon, …) lands on
 * the right tier + color instead of rendering as neutral 'unknown'.
 */
export function resolveGeneration(
  name: string,
  nameHe: string,
  generation: GenerationId,
): GenerationId {
  if (generation !== 'unknown') return generation;
  const entry = resolveRabbi(name, nameHe)?.entry ?? null;
  if (entry && typeof entry.generation === 'string' && GENERATION_ID_SET.has(entry.generation)) {
    return entry.generation as GenerationId;
  }
  return 'unknown';
}

export function enrichRabbi(
  name: string,
  nameHe: string,
  generation: GenerationId,
): IdentifiedRabbi {
  const hit = resolveRabbi(name, nameHe);
  const entry = hit?.entry ?? null;
  const finalGen = resolveGeneration(name, nameHe, generation);
  return {
    slug: hit?.slug ?? null,
    name: entry?.canonical ?? name,
    nameHe,
    generation: finalGen,
    region: entry?.region ?? deriveRegionFromGeneration(finalGen),
    places: entry?.places ?? [],
    moved: entry?.moved ?? null,
    bio: entry?.bio ?? null,
    image: entry?.image ?? null,
    wiki: entry?.wiki ?? null,
  };
}

// --- rabbi.identity.pin: AI homonym disambiguation (EXPERIMENTAL) -----------
// When the deterministic grounder gave up ('ambiguous' — several registry
// rabbis share the bare name and the daf's cast didn't single one out), this
// asks the model to pick the most-likely bearer + a confidence. It's the
// recall-first counterpart to the precision-first honest grounding: it lets the
// card pin a specific sage (and so AGREE with the bio prose, which already
// names the famous bearer) instead of showing "generation uncertain". A null
// slug or a low-confidence lean keeps the honest verdict — a wrong confident
// pin is worse than "uncertain".
export interface RabbiPin extends IdentifiedRabbi {
  /** 'ai-pin' when the model confidently chose a bearer; 'ambiguous' otherwise. */
  genSource: string;
  confidence: 'high' | 'medium' | 'low' | 'none';
  reason: string;
  homonyms: number;
}

// The OTHER rabbis named on this daf — read best-effort from the cached rabbi
// mark (the sidebar that triggers the pin has already warmed it). The cast is
// the strongest co-occurrence signal for the model.
async function readDafRabbiCast(
  env: Bindings,
  tractate: string,
  page: string,
  excludeName: string,
): Promise<string[]> {
  const def = findCodeMark('rabbi');
  if (!def) return [];
  const hit = await readCachedResult(env, keyForMark(def, tractate, page, 'en'));
  const parsed = hit?.parsed as { instances?: Array<{ fields?: { name?: string } }> } | undefined;
  if (!parsed?.instances) return [];
  const lc = excludeName.toLowerCase();
  const out = new Set<string>();
  for (const i of parsed.instances) {
    const n = i.fields?.name;
    if (typeof n === 'string' && n && n.toLowerCase() !== lc) out.add(n);
  }
  return [...out];
}

function buildRabbiPinPrompt(
  inst: { name: string; nameHe: string },
  cands: RabbiCandidateSummary[],
  cast: string[],
  tractate: string,
  page: string,
): string {
  const lines: string[] = [];
  lines.push(`Bare name to disambiguate: ${inst.name}${inst.nameHe ? ` (${inst.nameHe})` : ''}`);
  lines.push(`Daf: ${tractate} ${page}.`);
  lines.push('');
  lines.push(`Candidate figures (${cands.length}) — pick exactly one slug, or null:`);
  for (const c of cands) {
    const edges: string[] = [];
    if (c.teachers.length) edges.push(`teachers: ${c.teachers.slice(0, 6).join(', ')}`);
    if (c.students.length) edges.push(`students: ${c.students.slice(0, 6).join(', ')}`);
    if (c.colleagues.length) edges.push(`colleagues: ${c.colleagues.slice(0, 6).join(', ')}`);
    lines.push(
      `- slug="${c.slug}" | ${c.canonical} | generation: ${c.generation ?? 'unknown'}` +
        `${c.region ? ` | region: ${c.region}` : ''}` +
        `${edges.length ? ` | ${edges.join('; ')}` : ' | (no curated edges)'}`,
    );
  }
  lines.push('');
  lines.push(
    cast.length
      ? `Other rabbis named on this daf: ${cast.join(', ')}.`
      : 'No other rabbis are named on this daf.',
  );
  lines.push('');
  lines.push('Return JSON per the schema.');
  return lines.join('\n');
}

export async function computeRabbiPin(
  env: Bindings,
  tractate: string,
  page: string,
  inst: { name: string; nameHe: string; generation: GenerationId; homonyms: number | null },
): Promise<RabbiPin> {
  const homonyms = inst.homonyms ?? 0;
  const declined: RabbiPin = {
    slug: null,
    name: inst.name || inst.nameHe,
    nameHe: inst.nameHe,
    generation: inst.generation,
    region: null,
    places: [],
    moved: null,
    bio: null,
    image: null,
    wiki: null,
    genSource: 'ambiguous',
    confidence: 'none',
    reason: '',
    homonyms,
  };
  const cands = rabbiCandidateSummaries(inst.name, inst.nameHe);
  if (cands.length < 2) return declined; // nothing to disambiguate

  let cast: string[] = [];
  try {
    cast = await readDafRabbiCast(env, tractate, page, inst.name);
  } catch {
    /* best-effort: pin without the cast */
  }

  const attribution: CostAttribution = {
    kind: 'rabbi',
    producerId: 'rabbi.identity.pin',
    tractate,
    page,
  };
  let verdict: {
    slug: string | null;
    confidence: 'high' | 'medium' | 'low';
    reason: string;
  } | null = null;

  // The Shas-wide index first (sage-index.ts): when every mention of this name
  // on the page already resolved to one person at p >= 0.9, that is the pin,
  // with no model call. A split page or an absent index falls through.
  try {
    const rows = await sageIndexForPage(env.ASSETS, tractate, page, env.PUBLIC_ORIGIN);
    const iv = indexVerdict(
      rows,
      cands.map((c) => c.slug),
    );
    if (iv.slug)
      verdict = { slug: iv.slug, confidence: 'high', reason: `Shas index: ${iv.reason}` };
  } catch {
    /* the index is optional */
  }

  // Jev next: a typed Choice over the candidate slugs with a probability per
  // option (rabbi-pin-jev.ts), registry duplicates merged before the threshold.
  // Any failure falls through to the DeepSeek prompt below, so a deploy
  // without TYPESAFE_API_KEY (or a TypeSafe outage) behaves exactly as before.
  if (!verdict && env.TYPESAFE_API_KEY) {
    try {
      const req = buildRabbiPinJevRequest(inst, cands, cast, tractate, page);
      const res = await runJev(env, { ...req, tag: 'rabbi.identity.pin', attribution });
      const d = decideRabbiPin(res.answers, cands);
      verdict = { slug: d.slug, confidence: d.confidence, reason: d.reason };
    } catch (err) {
      if (isBudgetPaused(err)) return declined; // the LLM path is paused too
      console.warn(
        `[rabbi.identity.pin] jev failed, falling back to LLM: ${String((err as Error)?.message ?? err).slice(0, 200)}`,
      );
    }
  }

  if (!verdict) {
    let pick: { slug?: unknown; confidence?: unknown; reason?: unknown } | null = null;
    try {
      const res = await runLLM(env, {
        model: 'openrouter/deepseek/deepseek-v4.1-flash-1214' as LLMModelId,
        messages: [
          { role: 'system', content: RABBI_PIN_SYSTEM_PROMPT },
          { role: 'user', content: buildRabbiPinPrompt(inst, cands, cast, tractate, page) },
        ],
        max_tokens: 400,
        temperature: 0.1,
        response_format: { type: 'json_schema', json_schema: RABBI_PIN_OUTPUT_SCHEMA },
        thinking: false,
        tag: 'rabbi.identity.pin',
        attribution,
      });
      pick = parseModelJson(res.content) as {
        slug?: unknown;
        confidence?: unknown;
        reason?: unknown;
      } | null;
    } catch {
      return declined; // budget-gated / parse failure → stay honest
    }
    const rawSlug = typeof pick?.slug === 'string' ? pick.slug : null;
    verdict = {
      // slug MUST be one of the candidates (never an invented one).
      slug: rawSlug && cands.some((c) => c.slug === rawSlug) ? rawSlug : null,
      confidence:
        pick?.confidence === 'high' || pick?.confidence === 'medium' ? pick.confidence : 'low',
      reason: typeof pick?.reason === 'string' ? pick.reason : '',
    };
  }

  const { slug, confidence, reason } = verdict;
  // Precision gate: only OVERRIDE the honest "uncertain" verdict on a confident
  // pin to a real candidate. A null slug or a low-confidence lean stays honest.
  if (!slug || confidence === 'low') {
    return { ...declined, confidence: slug ? 'low' : 'none', reason };
  }
  const cand = cands.find((c) => c.slug === slug);
  const joined = enrichRabbiBySlug(slug, inst.name, inst.nameHe, inst.generation);
  const base: IdentifiedRabbi =
    joined ??
    (() => {
      const gen: GenerationId =
        cand && GENERATION_ID_SET.has(cand.generation ?? '')
          ? (cand.generation as GenerationId)
          : inst.generation;
      const region: 'israel' | 'bavel' | null =
        cand?.region === 'israel' || cand?.region === 'bavel'
          ? cand.region
          : deriveRegionFromGeneration(gen);
      return {
        slug,
        name: cand?.canonical ?? inst.name,
        nameHe: inst.nameHe,
        generation: gen,
        region,
        places: [],
        moved: null,
        bio: null,
        image: null,
        wiki: null,
      };
    })();
  return { ...base, genSource: 'ai-pin', confidence, reason, homonyms };
}

// Prefer non-'unknown' generations, and the LONGEST nameHe (so `רבי אליעזר`
// wins over `ר' אליעזר` when both resolve to the same slug). Entries that
// don't resolve to a slug are kept as-is (no cross-collapse risk).
function mergeDuplicate(a: IdentifiedRabbi, b: IdentifiedRabbi): IdentifiedRabbi {
  const knownGen = (g: GenerationId) => g !== 'unknown';
  const pickGen = knownGen(a.generation)
    ? a.generation
    : knownGen(b.generation)
      ? b.generation
      : a.generation;
  const pickNameHe = a.nameHe.length >= b.nameHe.length ? a.nameHe : b.nameHe;
  return { ...a, generation: pickGen, nameHe: pickNameHe };
}

export function enrichAll(rabbis: GenerationsResult['rabbis']): IdentifiedRabbi[] {
  const enriched = rabbis.map((r) => enrichRabbi(r.name, r.nameHe, r.generation));
  const bySlug = new Map<string, IdentifiedRabbi>();
  const unslugged: IdentifiedRabbi[] = [];
  for (const r of enriched) {
    if (!r.slug) {
      unslugged.push(r);
      continue;
    }
    const prior = bySlug.get(r.slug);
    bySlug.set(r.slug, prior ? mergeDuplicate(prior, r) : r);
  }
  return [...bySlug.values(), ...unslugged];
}

// --- Rabbi/sage admin -----------------------------------------------------
// The per-sage enrichment endpoints, the global compile endpoints and the
// reads over their blobs now live in ./routes/rabbi-admin. The shared
// rabbi-identification helpers above stay here.
registerRabbiAdminRoutes(app);

// --- Daf-scoped: Region + Mesorah ---------------------------------------
// Both first-pass reads over the cached skeleton now live in
// ./routes/region-mesorah.
registerRegionMesorahRoutes(app);

// --- Admin: Hebrew-Wikipedia bio → English summary ----------------------
// POST /api/admin/translate-bio now lives in ./routes/admin-translate-bio.
registerAdminTranslateBioRoutes(app);

// Fetch a single Tanakh pasuk's full Hebrew + English text plus refs to
// the immediately surrounding verses. Used by the sidebar Pasuk panel to
// show the full quoted verse and let the reader step ± through Tanakh.
// Sefaria's /api/texts response carries `next` / `prev` strings — we trust
// those over manually parsing chapter:verse so book boundaries stay correct.
// Read-only view of the Jerusalem Talmud passages parallel to this daf — the
// same cached bundle the `yerushalmi` mark was grounded on (mishnah-mapped, see
// getYerushalmiCached). The reader's Yerushalmi card uses it to show the actual
// parallel text under the differences. He/En are stripped of Sefaria's footnote
// markup so the prose reads clean.
/** The dafyomi "Yerushalmi to Match" outline for a daf, aligned to the Bavli
 *  segments: each point tagged with the Bavli `segIdx` it parallels (the shared
 *  Mishnah / baraita layer; divergent gemara points stay unanchored). Empty
 *  until the daf's dafyomi content has been (re)warmed with the yerushalmi
 *  parser (GET /api/dafyomi/:t/:p?refresh=1). */
async function buildYerushalmiOutline(env: Bindings, tractate: string, page: string) {
  const [daf, slice] = await Promise.all([
    getDafyomiContentCached(env.CACHE, env.ASSETS, tractate, page, {}).catch(() => null),
    getGemaraSlice(env, tractate, page, false),
  ]);
  const block = daf?.amudim?.a?.yerushalmi?.body ?? daf?.amudim?.b?.yerushalmi?.body;
  if (block?.type !== 'yerushalmi') return [];
  const points = flattenYerushalmiOutline(block.entries, tractate);
  return alignOutlineToSegments(points, slice.segments_he);
}

app.get('/api/yerushalmi/:tractate/:page', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  const [bundle, curated, outline] = await Promise.all([
    getYerushalmiCached(c.env.CACHE, tractate, page),
    fetchCuratedYerushalmi(curatedParallelsForDaf(tractate, page)),
    buildYerushalmiOutline(c.env, tractate, page),
  ]);
  return c.json({
    parallels: bundle.map((y) => ({
      ref: y.ref,
      heRef: y.heRef,
      hebrew: cleanYerushalmiText(y.hebrew),
      english: cleanYerushalmiText(y.english),
    })),
    // Curated Bavli<->Yerushalmi parallels whose Bavli ref covers this daf —
    // hand-made cross-references (Sefaria "Shared Stories"), with the real
    // Yerushalmi text + an editorial summary. Often cross-tractate.
    curated,
    // dafyomi.co.il "Yerushalmi to Match" outline — the digestible parallel,
    // each point aligned to the Bavli segment it parallels.
    outline,
  });
});

app.get('/api/pasuk', async (c) => {
  const ref = c.req.query('ref') ?? '';
  if (!ref || ref.length > 100) return c.json({ error: 'missing or invalid ref' }, 400);
  const wantCommentaries = c.req.query('commentaries') === '1';
  try {
    const { detail, cached } = await fetchPasuk(c.env, ref);
    if (!wantCommentaries) {
      return c.json(cached ? { ...detail, _cached: true } : detail);
    }
    const com = await getPasukCommentaryCached(c.env.CACHE, detail.ref).catch(
      (): PasukCommentaryBundle => ({ commentaries: {} }),
    );
    return c.json({
      ...detail,
      ...(cached ? { _cached: true } : {}),
      commentaries: com.commentaries,
      ...(com.torahTemimah ? { torahTemimah: com.torahTemimah } : {}),
    });
  } catch (err) {
    return c.json({ error: String(err).slice(0, 200), ref }, 502);
  }
});

// GET /api/pesukim/:tractate/:page — the pesukim STUDY VIEW: every verse the
// daf quotes, with Hebrew + English, how the gemara cites it, and the pasuk
// card's explanations (why it is brought here, its Tanach context, the
// exegetical move, where it lands, the synthesis) in one plain response.
// Same honesty envelope as /api/daf-view (complete / generating / checkUrl /
// hint) and the same ?generate=1 to start generating a cold daf. Built for the
// MCP and direct API callers, who otherwise had to know the mark + five
// enrichments and how to join them; the reader keeps its own card path.
app.get('/api/pesukim/:tractate/:page', async (c) => {
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  if (!isValidAmud(tractate, page)) {
    return c.json({ error: `unknown daf: ${tractate} ${page}` }, 404);
  }
  const lang: ContentLang = parseLang(c.req.query('lang'));
  const wantGenerate = c.req.query('generate') === '1';
  const wantCommentaries = c.req.query('commentaries') === '1';

  // Instances come from the EN mark and enrichments are keyed by lang — the
  // same join /api/daf-view (and the reader) uses, so cache keys line up.
  const markDef = findCodeMark('pesukim');
  const markRaw = markDef
    ? await readCachedResult(c.env, keyForMark(markDef, tractate, page, 'en'))
    : null;
  const markRes =
    markRaw && markDef && outputMatchesShallow(markOutputSchema(markDef), markRaw.parsed)
      ? markRaw
      : null;
  const parsedMark = markRes?.parsed as { instances?: unknown } | null | undefined;
  const instances = (
    Array.isArray(parsedMark?.instances)
      ? (parsedMark as { instances: RawInstance[] }).instances
      : []
  ).filter((inst) => !!instanceVerseRef(inst));
  const enrichDefs = PESUKIM_VIEW_ENRICHMENTS.map((e) => ({
    id: e.id,
    def: CODE_ENRICHMENTS.find((d) => d.id === e.id),
  }));

  const verses = await Promise.all(
    instances.map(async (inst, idx) => {
      const iid = await instanceIdOf(inst);
      const enrichments: Partial<Record<PesukimEnrichmentId, Record<string, unknown> | null>> = {};
      await Promise.all(
        enrichDefs.map(async ({ id, def }) => {
          if (!def) {
            enrichments[id] = null;
            return;
          }
          const res = await readCachedResult(
            c.env,
            keyForEnrichment(def, iid, { tractate, page }, undefined, lang),
          );
          // A junk-shaped entry (the model echoed its input) is NOT generated:
          // it lands in missing/cold so generate=1 regenerates it.
          enrichments[id] =
            res && outputMatchesShallow(enrichOutputSchema(def), res.parsed)
              ? ((res.parsed as Record<string, unknown> | null) ?? null)
              : null;
        }),
      );
      // Verse text: KV-cached for a year; a live Sefaria miss is tolerated
      // (the card still says what the gemara does with the verse).
      const ref = instanceVerseRef(inst) ?? '';
      const verse = await fetchPasuk(c.env, ref)
        .then((r) => r.detail)
        .catch(() => null);
      // Optional classical Tanach commentaries + Torah Temimah (capped at 15
      // verses so a verse-heavy daf stays within the Worker subrequest budget).
      const commentaryBundle =
        wantCommentaries && idx < 15 && (verse?.ref || ref)
          ? await getPasukCommentaryCached(c.env.CACHE, verse?.ref || ref).catch(
              (): PasukCommentaryBundle => ({ commentaries: {} }),
            )
          : null;
      return assemblePesukimVerse(inst, enrichments, verse, commentaryBundle);
    }),
  );

  const cold = pesukimColdProducers(!!markRes, verses);
  const malformed = pesukimMalformedProducers(verses);
  const complete = cold.length === 0;
  const viewDown = complete ? null : await readAiDown(c.env.CACHE);
  let generation: Record<string, unknown> = {};
  let generating = false;
  if (!complete) {
    if (wantGenerate) {
      const out = await startDafGeneration(c, tractate, page, lang);
      generation = out.body;
      generating = generation.generating === true;
    } else if (c.env.CACHE) {
      generating = !!(await c.env.CACHE.get(dafGenSentinelKey(tractate, page, lang)));
    }
  }
  const progress = dafViewProgress({
    complete,
    generating,
    aiDown: !!viewDown,
    tractate,
    page,
    lang,
    checkUrl: pesukimViewUrl(tractate, page, lang),
  });
  c.header('Cache-Control', wantGenerate ? 'no-store' : dafViewCacheControl(complete));
  // A cached-but-unusable section is not cold (generation will not touch it),
  // so say so in the hint instead of letting a null read as "still coming".
  const malformedHint =
    malformed.length > 0
      ? `${malformed.join(', ')} ${malformed.length === 1 ? 'is' : 'are'} cached but unusable on some verses (see each verse's malformed[]); they need a re-warm, not a wait. Answer from the sections that are present.`
      : undefined;
  return c.json({
    tractate,
    page,
    lang,
    complete,
    cold,
    malformed,
    ...progress,
    ...(malformedHint
      ? { hint: progress.hint ? `${progress.hint} ${malformedHint}` : malformedHint }
      : {}),
    ...generation,
    count: verses.length,
    verses,
    ...(viewDown ? { aiUnavailable: true as const, reason: viewDown.reason } : {}),
  });
});

app.get('/api/admin/rabbi-enriched/:slug', async (c) => {
  const slug = canonicalSlug(c.req.param('slug'));
  // The card falls back to /api/rabbi when record is null. Do not let an older
  // cached biography or generation conceal a reviewed registry correction.
  if (await loadReviewedRabbiEntry(c.env.SAGE_GRAPH_DB, slug))
    return c.json({ slug, record: null, profileSource: 'reviewed_registry' });
  if (!c.env.CACHE) return c.json({ error: 'CACHE unavailable' }, 503);
  const saved = await readEnrichedForPerson(c.env.CACHE, slug);
  if (!saved) return c.json({ error: 'not enriched', slug }, 404);
  return c.json({
    slug,
    record: saved.record,
    ...(saved.sourceSlug === slug ? {} : { sourceSlug: saved.sourceSlug }),
  });
});

// ============================================================================
// Admin endpoints for the per-entity-type enrichment Workflows.
// One create + one status endpoint per workflow. Identical shape; the only
// thing that varies is which binding gets invoked.
// ============================================================================

const YOMI_WARM_CRON = '0 3 * * *';
// Translation fill runs every 2 minutes from 04:00 to 10:58 UTC: the quietest
// stretch of reader traffic (US night), clear of the 03:00 Daf Yomi warm.
const TRANSLATE_FILL_CRON = '*/2 4-10 * * *';
const FILL_LAST_RUN_KEY = 'translate-fill:v1:last-run';
const FILL_TOTALS_KEY = 'translate-fill:v1:totals';

/** Every amud of Shas, in tractate order: the translation fill's walk. */
const SHAS_AMUDIM: ReadonlyArray<readonly [string, string]> = Object.keys(TRACTATE_IDS).flatMap(
  (t) => [...iterAmudim(t)].map((p) => [t, p] as const),
);

/** The English notes a reader page shows for this daf — the same enumeration
 *  as /api/daf-view (marks + whole-daf + per-instance local enrichments),
 *  minus what never reaches a production reader (staging-only, experimental,
 *  demand-driven) and computed marks (they have one key for every language). */
async function listFillNotes(
  env: Bindings,
  tractate: string,
  page: string,
  lang: FillLang,
): Promise<FillNoteRef[]> {
  const out: FillNoteRef[] = [];
  const skip = (id: string) => isStagingOnlyId(id) || isExperimentalProducer(id);
  for (const def of CODE_MARKS) {
    if (skip(def.id) || markKeyLang(def, lang) === 'en') continue;
    out.push({ key: keyForMark(def, tractate, page, 'en'), producerId: def.id, kind: 'mark' });
  }
  const markAnchorById = new Map(CODE_MARKS.map((m) => [m.id, (m as { anchor?: string }).anchor]));
  const iid = await instanceIdOf({ fields: {} });
  const instCache = new Map<string, RawInstance[]>();
  const targetIds = new Map<string, Promise<Map<string, string>>>();
  for (const def of CODE_ENRICHMENTS) {
    if (def.scope !== 'local') continue;
    if (def.target_mark === 'argument' && def.id !== 'argument.synthesis') continue;
    if (skip(def.id) || (def as { demand_driven?: boolean }).demand_driven === true) continue;
    const target = def.target_mark;
    if (!target || markAnchorById.get(target) === 'whole-daf') {
      out.push({
        key: keyForEnrichment(def, iid, { tractate, page }, undefined, 'en'),
        producerId: def.id,
        kind: 'enrichment',
      });
      continue;
    }
    let insts = instCache.get(target);
    if (!insts) {
      insts = await readMarkInstances(env, target, tractate, page);
      instCache.set(target, insts);
    }
    const sourceInstances = insts;
    for (const inst of insts) {
      const sourceId = await instanceIdOf(inst);
      out.push({
        key: keyForEnrichment(def, sourceId, { tractate, page }, undefined, 'en'),
        targetKey: async () => {
          let ids = targetIds.get(target);
          if (!ids) {
            ids = readMarkInstances(env, target, tractate, page, lang).then((localized) =>
              matchFillInstances(sourceInstances, localized),
            );
            targetIds.set(target, ids);
          }
          const localId = (await ids).get(sourceId);
          return localId
            ? keyForEnrichment(def, localId, { tractate, page }, undefined, lang)
            : null;
        },
        producerId: def.id,
        kind: 'enrichment',
      });
    }
  }
  return out;
}

function translateFillPorts(env: Bindings): FillPorts {
  return {
    listNotes: (tractate, page, lang) => listFillNotes(env, tractate, page, lang),
    readSource: async (ref) => {
      const raw = await readCachedResult(env, ref.key);
      if (!raw || authorityOf(raw) === 'human') return null;
      const mdef = ref.kind === 'mark' ? findCodeMark(ref.producerId) : undefined;
      const edef = ref.kind === 'enrichment' ? findCodeEnrichment(ref.producerId) : undefined;
      const schema = mdef ? markOutputSchema(mdef) : edef ? enrichOutputSchema(edef) : undefined;
      if (!outputMatchesShallow(schema, raw.parsed)) return null;
      return raw as unknown as FillStoredNote;
    },
    exists: async (key) => !!(await env.CACHE?.get(key)),
    write: (key, value) => writeCachedResult(env, key, value as unknown as RunResult),
    finishText: (value, lang) => withHebrewFirst(env, value, lang),
    translate: async (lang, items, ctx) => {
      const res = await runLLM(env, {
        model: FLASH_LATEST_MODEL,
        messages: [
          {
            role: 'system',
            content: translatePrompt(lang, langDirective(lang, false)),
          },
          { role: 'user', content: JSON.stringify({ items }) },
        ],
        max_tokens: 8000,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        thinking: false,
        tag: 'translate-fill',
        attribution: {
          kind: 'translate',
          producerId: ctx.producerId,
          tractate: ctx.tractate,
          page: ctx.page,
          lang,
        },
      });
      const usd = Number((res.usage as { cost?: unknown } | null)?.cost ?? 0) || 0;
      try {
        const parsed = parseModelJson(res.content) as { items?: unknown };
        const got = parsed.items;
        if (
          Array.isArray(got) &&
          got.length === items.length &&
          got.every((s) => typeof s === 'string' && s.trim().length > 0)
        ) {
          return { items: got as string[], usd, model: res.model };
        }
      } catch {
        /* fall through: not a usable list */
      }
      return { items: null, usd, model: res.model };
    },
  };
}

async function runTranslateFillTick(env: Bindings): Promise<void> {
  if (env.TRANSLATE_FILL !== '1' || !env.CACHE) return;
  const cap = Number(env.TRANSLATE_FILL_NIGHT_USD ?? '10') || 10;
  const s = await translateFillTick(translateFillPorts(env), env.CACHE, SHAS_AMUDIM, {
    nightCapUsd: cap,
    now: new Date(),
  });
  console.log('[translate-fill]', JSON.stringify(s));
  // Leave a note for GET /api/admin/translate-fill. That route runs on the
  // reader, which cannot see this worker's settings, so it reports what the
  // generator actually did instead of guessing from its own env.
  await env.CACHE.put(
    FILL_LAST_RUN_KEY,
    JSON.stringify({ at: new Date().toISOString(), nightCapUsd: cap, ...s }),
    { expirationTtl: 30 * 86400 },
  );
  if (s.ran && (s.written || s.failed || s.usd)) {
    const prev = JSON.parse((await env.CACHE.get(FILL_TOTALS_KEY)) ?? '{}') as {
      written?: number;
      failed?: number;
      usd?: number;
    };
    await env.CACHE.put(
      FILL_TOTALS_KEY,
      JSON.stringify({
        written: (prev.written ?? 0) + s.written,
        failed: (prev.failed ?? 0) + s.failed,
        usd: (prev.usd ?? 0) + s.usd,
      }),
    );
  }
}

// POST /api/admin/translate-fill/:tractate/:page?lang=fr|he|es — fill one daf now
// (studio auth). For checking the fill on staging before the cron runs it.
app.post('/api/admin/translate-fill/:tractate/:page', async (c) => {
  if (!isTrustedRequest(c)) return c.json({ error: 'studio auth required' }, 403);
  const tractate = c.req.param('tractate');
  const page = c.req.param('page');
  if (!isValidAmud(tractate, page))
    return c.json({ error: `unknown daf: ${tractate} ${page}` }, 404);
  const refusal = notesRefusal(tractate, page);
  if (refusal) return c.json({ error: refusal }, 404);
  const requested = parseLang(c.req.query('lang'));
  const lang = requested === 'en' ? 'fr' : requested;
  const r = await fillDaf(translateFillPorts(c.env), tractate, page, lang, {
    opBudget: 900,
    spendLeftUsd: 1,
  });
  return c.json({ tractate, page, lang, ...r });
});

// GET /api/admin/translate-fill — where the night walk is and what it spent today.
app.get('/api/admin/translate-fill', async (c) => {
  const kv = c.env.CACHE;
  if (!kv) return c.json({ error: 'no cache' }, 503);
  const day = new Date().toISOString().slice(0, 10);
  const cursor = JSON.parse((await kv.get(FILL_CURSOR_KEY)) ?? 'null') as {
    idx?: number;
  } | null;
  const at = cursor?.idx != null ? SHAS_AMUDIM[cursor.idx] : undefined;
  // `lastRun` is written by the generator after every tick (it runs every 2
  // minutes, 04:00-10:58 UTC). Null means it has not run yet.
  const lastRun = JSON.parse((await kv.get(FILL_LAST_RUN_KEY)) ?? 'null');
  const totals = JSON.parse((await kv.get(FILL_TOTALS_KEY)) ?? 'null');
  return c.json({
    schedule: 'every 2 minutes, 04:00-10:58 UTC, on the generator',
    lastRun,
    totals,
    cursor,
    at: at ? `${at[0]} ${at[1]}` : null,
    totalAmudim: SHAS_AMUDIM.length,
    spentTodayUsd: Number((await kv.get(fillSpendKey(day))) ?? '0') || 0,
  });
});

// Mark → per-instance enrichments to warm. Mirrors the client's SECTION_PREFETCH
// (src/client/dafPrefetch.ts) so an adjacent-daf deep-warm lands the exact cache
// keys a reader's cards will later hit. Keep the two in sync.
export const DEEP_WARM_PLAN: Record<string, string[]> = {
  argument: ['argument.synthesis'],
  'argument-move': ['argument-move.synthesis', 'argument-move.suggested-questions'],
  pesukim: ['pesukim.synthesis', 'pesukim.suggested-questions'],
  aggadata: ['aggadata.synthesis', 'aggadata.suggested-questions'],
  places: ['places.synthesis'],
  halacha: ['halacha.synthesis'],
  rabbi: ['rabbi.synthesis'],
  rishonim: ['rishonim.synthesis'],
};

// Whole-daf enrichments warmed by deepWarmDaf, in dependency-friendly order
// (deps listed before the chips that consume them). Experimental, LLM-backed
// members (e.g. biyun.essay) are kept in this list so an EXPLICIT re-warm
// cascade can still target them, but the default neighbour deep-warm skips them
// via isExperimentalLlmWarm — only visible (non-experimental) producers are
// generated by default, the same gate /api/run enforces for the lazy path.
export const WHOLE_DAF_WARM_ENRICHMENTS = [
  'argument-overview.flow',
  'argument-overview.synthesis',
  'tidbit.essay',
  'biyun.essay',
] as const;

/**
 * Evict cached outputs of these enrichments on one daf so the next warm/read
 * regenerates them — the staleness-driven re-warm step. For each enrichment it
 * deletes the whole-daf-instance key (lang-safe — `{fields:{}}` has no
 * lang-varying id) for BOTH languages, plus every per-instance key derived from
 * `def.mark`'s instances. A delete of a non-existent key is a harmless no-op.
 *
 * SCOPE (deliberate, documented): per-instance keys are evicted for EN only,
 * because a section's instance id derives from its `fields.title` and the HE
 * prompt produces a Hebrew title — so the HE per-section key has a different id
 * we can't enumerate from the (EN) `readMarkInstances`. HE per-section entries
 * therefore regenerate on their next read rather than eagerly. Also NOT covered:
 * qualified `.qa` answers (keyed by the user's question — on-demand, not
 * pre-warmed) and KV-defined producers (the cascade is over the code registry).
 * The reader-facing EN cascade — the common edit-a-prompt case — is exact.
 *
 * Run from the queue consumer (not a request); even so, keep cascades bounded —
 * a queue handler is still a Worker invocation with operation limits.
 */
async function evictCascadeEntries(
  env: Bindings,
  ids: readonly string[],
  tractate: string,
  page: string,
): Promise<number> {
  if (!env.CACHE) return 0;
  const store = artifactStore(env);
  const unit = { work: tractate, unit: page };
  let evicted = 0;
  const wholeIid = await instanceIdOf({ fields: {} });
  for (const id of ids) {
    const def = await loadEnrichmentDef(env, id);
    if (!def) continue;
    // Whole-daf instance ({fields:{}}) — id is lang-safe, so evict every lang.
    for (const lang of CONTENT_LANGS) {
      const key = store.keyFor(enrichKeyInfo(def), { instanceId: wholeIid, unit, lang });
      if (key) {
        await store.evict(key);
        evicted++;
      }
    }
    // Per-section/entity instances — EN only (the HE id derives from the Hebrew
    // title we can't enumerate here; see the doc above).
    for (const inst of await readMarkInstances(env, def.mark, tractate, page).catch(() => [])) {
      const key = store.keyFor(enrichKeyInfo(def), {
        instanceId: await instanceIdOf(inst),
        unit,
        lang: 'en',
      });
      if (key) {
        await store.evict(key);
        evicted++;
      }
    }
  }
  return evicted;
}

/**
 * Comprehensively warm one daf: run its structural marks (cache-respecting,
 * sequentially so we don't spike OpenRouter concurrency from a single job),
 * then fan out a warm job per (instance, enrichment) — skipping any already
 * cached so re-warming a settled daf is just KV reads, not queue churn. Powers
 * /api/warm-daf, which the client fires for the adjacent dapim so navigation
 * lands on a fully-cached page.
 */
async function deepWarmDaf(
  rc: RunCtx,
  tractate: string,
  page: string,
  lang: ContentLang,
  /** When set, only warm enrichments in this set (the re-warm cascade from the
   *  reverse-dependency index). Marks are still run cache-respecting to get
   *  instances, but only when one of their enrichments is wanted. The caller
   *  (`/api/admin/rewarm`) evicts the cascade's entries FIRST, so the normal
   *  cache-skip below finds them missing and regenerates them; unchanged
   *  (non-cascade) dependencies are not evicted and cache-hit. */
  only?: ReadonlySet<string>,
): Promise<{ marks: number; enqueued: number; skipped: number; bridges: number; cross: number }> {
  const queue = rc.env.ENRICHMENT_QUEUE;
  const cache = rc.env.CACHE;
  if (!queue) return { marks: 0, enqueued: 0, skipped: 0, bridges: 0, cross: 0 };
  // Keys derive through the store (one derivation chokepoint); the probes
  // below stay raw `cache.get` EXISTENCE checks on purpose — store.get would
  // treat a corrupt entry as a miss and re-enqueue it, where today's probe
  // counts it as cached. Skip-if-cached semantics are unchanged.
  const store = artifactStore(rc.env);
  const unit = { work: tractate, unit: page };
  let marks = 0,
    enqueued = 0,
    skipped = 0;
  // A note kept off this environment (see staging-only.ts) would only be queued
  // to be refused: that was nine in ten of production's recorded job failures.
  const wanted = (eid: string): boolean =>
    (!only || only.has(eid)) && !(isStagingOnlyId(eid) && stagingOnlyBlockedInRun(rc.env));

  // Warm shared whole-daf `daf-background.concepts` ONCE before fanning out
  // per-instance jobs onto ENRICHMENT_QUEUE. Every synthesis enrichment
  // (argument, halacha, aggadata, rabbi, tidbit) declares it as a dependency:
  // without this barrier, 10-13 parallel queue consumers on a cold daf all miss
  // KV at once and pay deepseek-v4-pro 10-13 times for the same whole-daf note.
  const needsConcepts =
    wanted('daf-background.concepts') ||
    CODE_ENRICHMENTS.some(
      (e) =>
        wanted(e.id) &&
        (e.dependencies ?? []).some((d) => dependencyId(d) === 'daf-background.concepts'),
    );
  let conceptsWarmed = false;
  const warmSharedConcepts = async (): Promise<void> => {
    if (!needsConcepts || conceptsWarmed) return;
    conceptsWarmed = true;
    try {
      const conceptsDef = await loadEnrichmentDef(rc.env, 'daf-background.concepts');
      if (!conceptsDef) return;
      const iid = await instanceIdOf({ fields: {} });
      const key = store.keyFor(enrichKeyInfo(conceptsDef), { instanceId: iid, unit, lang });
      if (key && cache && (await cache.get(key))) return;
      await runEnrichmentOnce({ ...rc, lang }, conceptsDef, tractate, page, { fields: {} }, false);
    } catch {
      /* best-effort warm — downstream jobs still resolve inline if this failed */
    }
  };

  for (const [markId, enrichmentIds] of Object.entries(DEEP_WARM_PLAN)) {
    if (!enrichmentIds.some(wanted)) continue; // no cascade enrichment uses this mark
    const markDef = await loadMarkDef(rc.env, markId);
    if (!markDef) continue;
    let instances: unknown[] = [];
    try {
      const res = await runMarkOnce(rc, markDef, tractate, page, false);
      marks++;
      const parsed = res.parsed as { instances?: unknown[] } | null;
      instances = Array.isArray(parsed?.instances) ? parsed.instances : [];
    } catch {
      continue;
    }

    // `daf-background.concepts` depends on the `argument` mark (first in
    // DEEP_WARM_PLAN). Run it synchronously once that mark is cached, before
    // any dependent per-instance jobs enter the concurrent queue.
    await warmSharedConcepts();

    for (const inst of instances) {
      for (const enrichmentId of enrichmentIds) {
        if (!wanted(enrichmentId)) continue;
        const def = await loadEnrichmentDef(rc.env, enrichmentId);
        if (!def) continue;
        const iid = await instanceIdOf(inst);
        const key = store.keyFor(enrichKeyInfo(def), { instanceId: iid, unit, lang });
        if (key && cache && (await cache.get(key))) {
          skipped++;
          continue;
        }
        const runId =
          `warm:${enrichmentId}:${tractate}:${page}:${iid}:${lang}:${Math.floor(Date.now() / 1000)}`
            .replace(/[^a-zA-Z0-9._:-]+/g, '_')
            .slice(0, 200);
        try {
          await queue.send({
            runId,
            enrichment_id: enrichmentId,
            tractate,
            page,
            mark_input: inst,
            ...(lang !== 'en' ? { lang } : {}),
          });
          enqueued++;
        } catch {
          /* best-effort warm */
        }
      }
    }
  }

  // Section typing: pre-warm the narrative story view, but ONLY for sections
  // that actually type as narrative (aggadata-primary). The marks are now run +
  // cached above, so the profile composition is a cache-only read. Without this,
  // a reader is the first to trigger argument.narrative on a story section (cold
  // generation); with it, the story view is usually a cache hit.
  try {
    const narrativeDef = wanted('argument.narrative')
      ? await loadEnrichmentDef(rc.env, 'argument.narrative')
      : null;
    if (narrativeDef) {
      const profiles = await buildDafTypeProfiles(rc.env, tractate, page);
      const sections = await readMarkInstances(rc.env, 'argument', tractate, page, lang);
      for (const prof of profiles) {
        if (prof.primary !== 'aggadata') continue;
        const sec = sections.find(
          (s) => s.startSegIdx === prof.unit.startSegIdx && s.endSegIdx === prof.unit.endSegIdx,
        );
        if (!sec) continue;
        const iid = await instanceIdOf(sec);
        const key = store.keyFor(enrichKeyInfo(narrativeDef), { instanceId: iid, unit, lang });
        if (key && cache && (await cache.get(key))) {
          skipped++;
          continue;
        }
        const runId =
          `warm:argument.narrative:${tractate}:${page}:${iid}:${lang}:${Math.floor(Date.now() / 1000)}`
            .replace(/[^a-zA-Z0-9._:-]+/g, '_')
            .slice(0, 200);
        try {
          await queue.send({
            runId,
            enrichment_id: 'argument.narrative',
            tractate,
            page,
            mark_input: sec,
            ...(lang !== 'en' ? { lang } : {}),
          });
          enqueued++;
        } catch {
          /* best-effort warm */
        }
      }
    }
  } catch {
    /* profile composition is best-effort; never block the deep-warm */
  }

  // Ensure shared `daf-background.concepts` ran even when `only` skipped
  // DEEP_WARM_PLAN (e.g. a cascade targeting only tidbit.essay or concepts).
  await warmSharedConcepts();

  // Whole-daf Overview: warm argument-overview.flow (the section-to-section
  // connections) and .synthesis (the daf summary). The flow is what the reader
  // Overview's sugya map stitches into discussions — without it every section
  // shows as its own singleton sugya. The one-time global sweep left gaps and
  // never ran for new daf-yomi dapim, so warm it here. Keyed on the canonical
  // whole-daf instance { fields: {} } to match the client.
  //
  // tidbit.essay is the curated whole-daf "did you notice…" chip. It depends on
  // argument-overview.synthesis (warmed just above) + daf-background.concepts +
  // the source bundle; listed last so its deps are warm/in-flight first (its own
  // dependency resolution still fills any gap and caches it).
  for (const eid of WHOLE_DAF_WARM_ENRICHMENTS) {
    if (!wanted(eid)) continue;
    // Experimental, LLM-backed enrichments (biyun.essay) are dev-only and must
    // never be generated by a default neighbour deep-warm — same gate /api/run
    // enforces for the lazy path. An explicit re-warm cascade (`only` set, e.g.
    // POST /api/admin/rewarm) is a deliberate trusted action and still warms it.
    if (!only && isExperimentalLlmWarm({ enrichment_id: eid })) continue;
    try {
      const def = await loadEnrichmentDef(rc.env, eid);
      if (!def) continue;
      const iid = await instanceIdOf({ fields: {} });
      const key = store.keyFor(enrichKeyInfo(def), { instanceId: iid, unit, lang });
      if (key && cache && (await cache.get(key))) {
        skipped++;
        continue;
      }
      const runId = `warm:${eid}:${tractate}:${page}:${lang}:${Math.floor(Date.now() / 1000)}`
        .replace(/[^a-zA-Z0-9._:-]+/g, '_')
        .slice(0, 200);
      await queue.send({
        runId,
        enrichment_id: eid,
        tractate,
        page,
        mark_input: { fields: {} },
        ...(lang !== 'en' ? { lang } : {}),
      });
      enqueued++;
    } catch {
      /* best-effort warm */
    }
  }

  // Cross-daf links (the reader Overview's sugya map + the spine stitched view):
  // connect this daf's forward boundary and the previous daf's boundary into
  // this one — computing + pinning BOTH the continuity bridge and the
  // section-level cross-flow. Both dapim's argument sections are warm (run above
  // / globally), so the verdicts resolve and cache instead of leaving the first
  // reader to pay the cold LLM calls. Best-effort — a failure never fails the
  // warm.
  let bridges = 0;
  let cross = 0;
  try {
    const fwd = await connectBoundary(rc.env, tractate, page);
    if (fwd.bridge) bridges++;
    if (fwd.cross) cross++;
    const prev = adjacentAmud(tractate, page, -1);
    if (prev) {
      const back = await connectBoundary(rc.env, tractate, prev);
      if (back.bridge) bridges++;
      if (back.cross) cross++;
    }
  } catch {
    /* cross-daf links are best-effort */
  }

  return { marks, enqueued, skipped, bridges, cross };
}

/**
 * Run one queued enrichment job: replay the same logic the synchronous
 * /api/run handler used to do, but write the outcome under
 * `job:{runId}` (for client polling) AND the canonical cache key (so a
 * future direct request hits the cached result without round-tripping the
 * queue).
 *
 * Errors are caught and recorded as `{ status: 'error', error }` rather
 * than rethrown — we don't want the queue to retry indefinitely on a real
 * failure (max_retries=1 in wrangler.toml is the safety net).
 */
async function processEnrichmentJob(
  env: Bindings,
  job: JobMessage,
  ctx: ExecutionContext,
): Promise<void> {
  console.log(
    '[queue] picked up job',
    job.runId,
    '·',
    job.mark_id ?? job.enrichment_id ?? 'adhoc',
    job.tractate,
    job.page,
  );
  const wrapped = wrapEnv(env);
  const cache = wrapped.CACHE;
  if (!cache) {
    console.error('[queue] CACHE binding missing — cannot write job result');
    return;
  }
  const jobKey = `job:${job.runId}`;
  // Synthesize a RunCtx; the queue consumer doesn't have a real Request, so
  // we use the worker's own origin for any internal self-fetches.
  const rc: RunCtx = {
    env: wrapped,
    url: 'https://localhost/internal',
    ctx,
    lang: parseLang(job.lang),
  };
  const t0 = Date.now();

  const writeResult = (payload: unknown) =>
    cache.put(jobKey, JSON.stringify(payload), { expirationTtl: 3600 });

  // A queued job for a Yerushalmi page outside the trial (or on production),
  // or for a lookalike name, does no work at all, not even the deep warm's
  // links and bridges.
  const refusal = notesRefusal(job.tractate, job.page);
  if (refusal) {
    await writeResult({ status: 'error', error: refusal });
    return;
  }

  try {
    // Circuit breaker: under a HARD spend pause (credits / key limit) the LLM
    // call cannot succeed until a human acts, so fail the job immediately with
    // the explained envelope — pollers resolve in one tick instead of watching
    // the queue churn. A deep-warm skips on ANY pause: it is a pure LLM fan-out
    // of dozens of children, so even a 60s blip would flood the queue with
    // failures. Ordinary jobs still try under a soft pause (they may land after
    // the blip), and trusted explicit re-runs always try — they probe recovery.
    if (!job.bypass_cache && !job.explicit) {
      const down = await readAiDown(cache);
      if (down && (isHardAiPause(down.reason) || job.warm_deep || job.rebuild_moves)) {
        console.log(`[queue] skip (ai-down: ${down.reason})`, job.runId);
        await writeResult({
          status: 'error',
          error: aiUnavailableMessage(down.reason),
          paused: true,
          aiUnavailable: true as const,
          reason: down.reason,
        });
        return;
      }
    }
    if (job.rebuild_moves) {
      const out = await rebuildSectionMoves(rc, job.tractate, job.page, job.rebuild_moves.changes);
      await writeResult({
        status: 'ok',
        result: { kind: 'rebuild-moves', ...out, total_ms: Date.now() - t0 },
      });
      console.log(
        `[queue] rebuild-moves ${job.tractate}/${job.page} lang=${rc.lang} rebuilt=${out.rebuilt}${out.skipped ? ` skipped: ${out.skipped}` : ''}`,
      );
      return;
    }
    if (job.warm_deep) {
      const only = job.rewarm_only?.length ? new Set(job.rewarm_only) : undefined;
      // Staleness-driven re-warm: evict the FULL cascade's entries (incl.
      // non-surface members like argument.background) so nothing stale is served,
      // then warm — deepWarmDaf regenerates the deep-warm surface, whose
      // dependency resolution pulls the evicted lower members fresh; the rest
      // regenerate on their next read. Unchanged (non-cascade) deps cache-hit.
      if (only && job.rewarm_only)
        await evictCascadeEntries(rc.env, job.rewarm_only, job.tractate, job.page);
      const stats = await deepWarmDaf(rc, job.tractate, job.page, rc.lang, only);
      await writeResult({
        status: 'ok',
        result: { kind: 'warm', ...stats, total_ms: Date.now() - t0 },
      });
      console.log(
        `[queue] deep-warm ${job.tractate}/${job.page} lang=${rc.lang} marks=${stats.marks} enqueued=${stats.enqueued} skipped=${stats.skipped} bridges=${stats.bridges} cross=${stats.cross}`,
      );
      return;
    }
    if (job.mark_id) {
      const def = await loadMarkDef(wrapped, job.mark_id);
      if (!def) {
        await writeResult({ status: 'error', error: `mark ${job.mark_id} not found` });
        return;
      }
      const result = await runMarkOnce(rc, def, job.tractate, job.page, job.bypass_cache === true);
      // A fresh LLM generation (not a cache hit, not a deterministic/computed
      // producer) proves the provider recovered — lower the circuit breaker
      // instead of waiting out its TTL.
      if (!result.cache_hit && transportProvesAiUp(result.transport)) await clearAiDown(cache, t0);
      await writeResult({
        status: 'ok',
        result: { kind: 'mark', ...result, definition: def, total_ms: Date.now() - t0 },
      });
      recordTelemetry(
        { env: wrapped, executionCtx: ctx },
        runTelemetryRec(job, result, Date.now() - t0),
      );
      return;
    }
    let def: EnrichmentDefinition | null = null;
    if (job.enrichment_id) {
      def = await loadEnrichmentDef(wrapped, job.enrichment_id);
      if (!def) {
        await writeResult({ status: 'error', error: `enrichment ${job.enrichment_id} not found` });
        return;
      }
    } else if (job.ad_hoc) {
      const v = validateEnrichment({ ...(job.ad_hoc as object), id: 'ad-hoc' });
      if (!v.ok) {
        await writeResult({ status: 'error', error: `ad_hoc invalid: ${v.error}` });
        return;
      }
      def = { ...v.spec, source: 'kv', updated_at: new Date().toISOString() };
    } else {
      await writeResult({ status: 'error', error: 'mark_id, enrichment_id, or ad_hoc required' });
      return;
    }
    const result = await runEnrichmentOnce(
      rc,
      def,
      job.tractate,
      job.page,
      job.mark_input,
      job.bypass_cache === true,
      job.model_override as LLMModelId | undefined,
      undefined,
      job.user_question,
    );
    // Same recovery signal as the mark branch: a fresh LLM generation lowers
    // the circuit breaker.
    if (!result.cache_hit && transportProvesAiUp(result.transport)) await clearAiDown(cache, t0);
    await writeResult({
      status: 'ok',
      result: { kind: 'enrichment', ...result, definition: def, total_ms: Date.now() - t0 },
    });
    recordTelemetry(
      { env: wrapped, executionCtx: ctx },
      runTelemetryRec(job, result, Date.now() - t0),
    );
  } catch (err) {
    const totalMs = Date.now() - t0;
    // A budget pause is an expected back-pressure outcome, not a failure: write
    // it as a paused result the client poller can surface, and DON'T record it
    // in the recent-errors buffer (it would drown out real failures).
    const paused = isBudgetPaused(err);
    if (paused) {
      const scope = (err as { scope?: BudgetScope }).scope;
      await writeResult({
        status: 'error',
        error: pauseErrorMessage(scope),
        paused: true,
        scope,
        total_ms: totalMs,
        ...pausedAiFields(scope),
      });
      return;
    }
    const errorMsg = String((err as Error)?.message ?? err);
    // Out-of-credits / provider outage surfaces here (it throws past the budget
    // gate). Tag the polled job record so the client's shared banner can explain
    // it instead of showing a bare failure — and raise the ai-down sentinel so
    // the enqueue paths fail fast instead of feeding the queue more doomed work.
    const unavailable = classifyAiUnavailable(err);
    if (unavailable) await noteAiDown(cache, unavailable.reason);
    console.error(
      '[queue] job failed',
      job.runId,
      '·',
      job.mark_id ?? job.enrichment_id ?? 'adhoc',
      job.tractate,
      job.page,
      '·',
      errorMsg.slice(0, 500),
    );
    await writeResult({
      status: 'error',
      error: errorMsg,
      total_ms: totalMs,
      ...(unavailable ? { aiUnavailable: true as const, reason: unavailable.reason } : {}),
    });
    const enqueueTs = enqueueTsFromRunId(job.runId);
    await recordRecentJobError(env, {
      runId: job.runId,
      kind: job.mark_id ? 'mark' : job.enrichment_id ? 'enrichment' : 'ad_hoc',
      id: job.mark_id ?? job.enrichment_id,
      tractate: job.tractate,
      page: job.page,
      error: errorMsg.slice(0, 1000),
      totalMs,
      ...(enqueueTs ? { queueWaitMs: t0 - enqueueTs } : {}),
    });
  }
}

// Phase 3 (step 1): the warm Workflow. Generates a daf's whole-daf pieces as
// SEPARATE checkpointed steps — each step.do() is its own invocation with its own
// 128 MB budget, so per-step memory can't pile up the way one monolithic
// generation job does. Reuses runEnrichmentOnce (the exact fn the queue uses) so
// it writes byte-identical cache keys — it cannot force a re-warm, and an
// already-cached piece is a no-op (runEnrichmentOnce returns the cached value).
// Additive: only POST /api/admin/workflow-warm reaches it; the live queue / run /
// reader paths are untouched. Step 1 = whole-daf surface; per-instance is later.
export class DafWarmWorkflow extends WorkflowEntrypoint<Bindings, DafWarmParams> {
  override async run(event: WorkflowEvent<DafWarmParams>, step: WorkflowStep): Promise<void> {
    const { tractate, page } = event.payload;
    const lang: ContentLang = parseLang(event.payload.lang);
    // Whoever started it, a Yerushalmi page outside the trial (or a lookalike
    // name) generates nothing.
    if (notesRefusal(tractate, page)) return;
    const wrapped = wrapEnv(withStaging(this.env));
    // Experimental (dev-only) producers, and staging-only ones where they are
    // blocked, are never generated in the background (see notWarmedHere).
    const marksLite = CODE_MARKS.filter(
      (m) => !notWarmedHere(m.id, this.env) && producerRunsOn(m.id, tractate),
    ).map((m) => ({
      id: m.id,
      anchor: (m as { anchor?: string }).anchor,
    }));
    const enrichLite = CODE_ENRICHMENTS.filter(
      (e) => !notWarmedHere(e.id, this.env) && producerRunsOn(e.id, tractate),
    ).map((e) => ({
      id: e.id,
      scope: e.scope,
      target_mark: e.target_mark,
      demand_driven: (e as { demand_driven?: boolean }).demand_driven,
    }));

    // Each producer runs in its OWN step.do() — its own invocation, its own
    // 128 MB budget — so the daf's full dependency tree generates with bounded
    // per-step memory instead of one monolithic job. No ExecutionContext exists
    // in a Workflow step, so collect the generation's fire-and-forget telemetry
    // (waitUntil) and await it within the step rather than dropping it.
    type StepResult = { id: string; cached?: boolean; skipped?: string; iid?: string };
    const runStep = (name: string, fn: (rc: RunCtx) => Promise<StepResult>): Promise<StepResult> =>
      step.do(name, async () => {
        // Provider-down circuit breaker, workflow leg. While the sentinel is up
        // every LLM call here is doomed (out of credits / key cap / outage), so
        // skip the step instead of letting the Workflow engine churn retries —
        // and when a failure CLASSIFIES as AI-unavailable, raise the sentinel so
        // the enqueue gates (/api/run, /api/daf-generate) fail fast for the next
        // reader. Without this leg the sentinel only rises from queue traffic,
        // which the view-driven reader path no longer produces. Cached steps are
        // no-ops anyway, so skipping them while down loses nothing.
        const down = await readAiDown(this.env.CACHE);
        if (down) return { id: name, skipped: `ai-down:${down.reason}` };
        const pending: Promise<unknown>[] = [];
        const ctx = {
          waitUntil: (p: Promise<unknown>) => {
            pending.push(Promise.resolve(p));
          },
          passThroughOnException: () => {},
        } as unknown as ExecutionContext;
        const rc: RunCtx = { env: wrapped, url: 'https://localhost/internal', ctx, lang };
        try {
          const out = await fn(rc);
          await Promise.allSettled(pending);
          return out;
        } catch (err) {
          const unavailable = classifyAiUnavailable(err);
          if (!unavailable) throw err;
          await noteAiDown(this.env.CACHE, unavailable.reason);
          await Promise.allSettled(pending);
          return { id: name, skipped: `ai-unavailable:${unavailable.reason}` };
        }
      });

    // ONE dependency-DAG pool for the whole daf (replaces the marks → whole-daf
    // → per-instance phase barriers and the per-tier chunk barriers): every
    // producer starts the moment its OWN declared deps are done and a slot is
    // free, so a slot never idles at an artificial boundary. Strictly ordered
    // where a dependency actually exists — a node is released only when every
    // declared dep has completed, so concurrent steps still never regenerate a
    // shared uncached dep.
    //
    // STEP_CONCURRENCY (module-scoped, ratcheted by the memory-budget guard) is
    // the pool width — the peak concurrent in-isolate generation. Concurrent
    // steps share THIS isolate's 128 MB (the per-step "own budget" only holds
    // across suspension points), so the cap is a memory ceiling; coalesce.ts
    // dedupes same-daf source slices across the concurrent steps. 6 is the
    // conservative "safe concurrency" the reader /api/run gate also landed on
    // (#439, 16->6). The `[mem] warm-dag` breadcrumb attributes a future OOM to
    // (daf, node count, width).
    const markDepsOf = (id: string): string[] => {
      const def = CODE_MARKS.find((m) => m.id === id);
      return (def?.dependencies ?? []).map((d) => dependencyId(d)).filter((x): x is string => !!x);
    };
    const enrichDepsOf = (id: string): string[] => {
      const def = CODE_ENRICHMENTS.find((e) => e.id === id);
      return (def?.dependencies ?? []).map((d) => dependencyId(d)).filter((x): x is string => !!x);
    };

    // Node ids are BARE producer ids (so dependency declarations map directly);
    // per-instance units are `${enrichmentId}::${iid}`. Step names are unchanged
    // from the tiered scheduler (`mark:x`, `enrich:x`, `enrich:x:iid`) — replay
    // caches by name, and names never depend on completion timing.
    const pool = createDagPool(STEP_CONCURRENCY);
    const perInst = perInstanceEnrichments(marksLite, enrichLite);
    const wholeDaf = wholeDafEnrichmentIds(marksLite, enrichLite);
    const perInstByMark = new Map<string, string[]>();
    for (const p of perInst) {
      perInstByMark.set(p.targetMark, [...(perInstByMark.get(p.targetMark) ?? []), p.id]);
    }
    const perInstIds = new Set(perInst.map((p) => p.id));

    // Declare EVERY node id before adding any: the pool gates a dep only if the
    // id is already known at add() time, so without this a dep on a node
    // registered later in this same batch would be dropped (geography is added
    // before its `places` dep in CODE_MARKS order). Per-instance enrichments are
    // declared as FUTURE group nodes: their units exist only after their target
    // mark runs, but static nodes that depend on one (biyun.essay ←
    // pesukim.synthesis/halacha.synthesis/…) must WAIT for all units instead of
    // regenerating them inline inside one heavy step.
    for (const m of marksLite) pool.declare(m.id);
    for (const id of wholeDaf) pool.declare(id);
    for (const p of perInst) pool.declare(p.id);

    // A dep on a producer the warm never generates (the excluded `argument`
    // per-instance family, e.g. biyun.essay ← argument.synthesis) is resolved
    // INLINE by the dependent's run — which may regenerate it and, transitively,
    // ITS inputs (argument.synthesis reads the argument-move mark). Gate the
    // dependent on those in-graph transitive inputs instead, so inline
    // regeneration only ever reads already-cached pieces — the guarantee the
    // marks-before-enrichments phase barrier used to provide.
    const graphIds = new Set<string>([
      ...marksLite.map((m) => m.id),
      ...wholeDaf,
      ...perInst.map((p) => p.id),
    ]);
    const enrichMeta = (id: string): { targetMark?: string; deps: string[] } | undefined => {
      const e = CODE_ENRICHMENTS.find((x) => x.id === id);
      return e ? { targetMark: e.target_mark, deps: enrichDepsOf(id) } : undefined;
    };
    const gateDeps = (deps: string[]): string[] =>
      expandInlineDeps(deps, (id) => graphIds.has(id), enrichMeta);

    // Fan a completed mark out into its per-instance units. Runs in the
    // orchestrator (not inside a step): instance reads + the instanceId hash are
    // deterministic, so unit step NAMES replay identically across restarts.
    // Enrichments are added in dependency order (topoTiers) so a same-mark dep
    // (aggadata.synthesis ← aggadata.background) can reference its sibling
    // unit ids; each enrichment then gets a no-slot "group" node that completes
    // when all its units have, fulfilling the declare() above.
    const addUnitsForMark = async (mid: string): Promise<void> => {
      const eids = perInstByMark.get(mid);
      if (!eids || eids.length === 0) return;
      const insts = await readMarkInstances(wrapped, mid, tractate, page, lang);
      // Dedupe by instance id: the same iid can surface from two sections (a
      // pasuk cited twice), and fanning out a second `<eid>::<iid>` node would
      // throw `dag: duplicate node` and abort the whole daf's warm.
      const withIds = await dedupeInstancesByIid(insts, (inst) => instanceIdOf(inst));
      for (const tier of topoTiers(eids, enrichDepsOf)) {
        for (const eid of tier) {
          const def = await loadEnrichmentDef(wrapped, eid);
          const unitIds: string[] = [];
          if (def) {
            // A dep on a SAME-mark per-instance enrichment binds per instance
            // (the run resolves it with this unit's own mark_input); everything
            // else (marks, whole-daf enrichments, other groups) binds by bare id.
            const sameMark = new Set(eids);
            const unitDeps = (iid: string): string[] =>
              enrichDepsOf(eid).flatMap((d) =>
                sameMark.has(d) ? [`${d}::${iid}`] : gateDeps([d]),
              );
            for (const { inst, iid } of withIds) {
              const uid = `${eid}::${iid}`;
              pool.add(uid, unitDeps(iid), () =>
                runStep(`enrich:${eid}:${iid}`, async (rc) => {
                  const res = await runEnrichmentOnce(rc, def, tractate, page, inst, false);
                  return { id: eid, iid, cached: res.cache_hit ?? false };
                }),
              );
              unitIds.push(uid);
            }
          }
          pool.add(eid, unitIds); // the group marker (also fulfills a no-def/no-instance declare)
        }
      }
    };

    // Marks: the step, then the per-instance fan-out for that mark — inside the
    // node's run, so units register before the mark counts as complete.
    for (const m of marksLite) {
      const mid = m.id;
      pool.add(mid, markDepsOf(mid), async () => {
        await runStep(`mark:${mid}`, async (rc) => {
          const def = await loadMarkDef(wrapped, mid);
          if (!def) return { id: mid, skipped: 'no-def' };
          const res = await runMarkOnce(rc, def, tractate, page, false);
          return { id: mid, cached: res.cache_hit ?? false };
        });
        await addUnitsForMark(mid);
      });
    }

    // Whole-daf enrichments ({fields:{}}). Deps on marks/whole-daf nodes gate
    // directly; deps on a per-instance enrichment gate on its declared group. A
    // dep the pool doesn't know (source ids, never-warmed producers like the
    // excluded `argument` family) is dropped and resolves inline at run time,
    // exactly as before.
    for (const id of wholeDaf) {
      if (perInstIds.has(id)) continue; // defensive: ids are disjoint by construction
      pool.add(id, gateDeps(enrichDepsOf(id)), () =>
        runStep(`enrich:${id}`, async (rc) => {
          const def = await loadEnrichmentDef(wrapped, id);
          if (!def) return { id, skipped: 'no-def' };
          const res = await runEnrichmentOnce(rc, def, tractate, page, { fields: {} }, false);
          return { id, cached: res.cache_hit ?? false };
        }),
      );
    }

    console.log(
      '[mem] warm-dag',
      JSON.stringify({
        t: tractate,
        p: page,
        lang,
        marks: marksLite.length,
        conc: STEP_CONCURRENCY,
      }),
    );
    await pool.drain();
  }
}

export default {
  fetch: (req: Request, env: Bindings, ctx: ExecutionContext) =>
    releaseResponse(req, env) ??
    app.fetch(stagingGalleryRequest(req, env), wrapEnv(withStaging(env)), ctx),
  scheduled: (controller: ScheduledController, env: Bindings, ctx: ExecutionContext) => {
    const wrapped = wrapEnv(env);
    // The reader (talmud) and the generator (talmud-gen) deploy the SAME entry
    // file; WORKER_ROLE tells this handler which side it's running on so heavy
    // warming stays OFF the reader's isolate pool. Reader (or unset) = run ONLY
    // the lightweight health watch (it has CF_ANALYTICS_TOKEN; the generator
    // does not). The health watch now covers BOTH scripts, so a generation OOM
    // on talmud-gen is still alerted from here. See wrangler.generator.toml.
    if (env.WORKER_ROLE !== 'generator') {
      ctx.waitUntil(
        reconcileBilling(wrapped).catch(() => console.warn('[billing] reconciliation unavailable')),
      );
      // Independent health watch: alert if an isolate-fatal outcome
      // (exceededMemory — the cold-daf OOM) appeared in the last window.
      // Self-contained + best-effort; never throws into the cron.
      ctx.waitUntil(checkWorkerHealthAndAlert(wrapped, Date.now()));
      // Whole-daf cache-key leak sentinel: alert if any whole-daf enrichment
      // key exists under a non-canonical instance id (the #426/#534 silent
      // ~20x-per-daf spend class). Same best-effort contract.
      ctx.waitUntil(checkWholeDafLeakAndAlert(wrapped, Date.now()));
      return;
    }

    // Generator role: all the heavy warming, on talmud-gen's own isolates.
    if (controller.cron === YOMI_WARM_CRON) {
      ctx.waitUntil(runYomiWarmCron(wrapped));
    } else if (controller.cron === TRANSLATE_FILL_CRON) {
      ctx.waitUntil(
        runTranslateFillTick(wrapped).catch((e) => console.warn('[translate-fill] tick failed', e)),
      );
    } else {
      // When a backlog backfill is enabled (KV flag `backfill-backlog:state`),
      // run it INSTEAD of the warm cron this tick so it gets the full
      // per-invocation subrequest budget; warm resumes once the backfill
      // deletes its state key. The check is a single cache.get, so it adds
      // ~nothing when disabled (the common case).
      ctx.waitUntil(
        runBacklogBackfill(wrapped, (n, nHe, g) => enrichRabbi(n, nHe, g as GenerationId)).then(
          async (r) => {
            if (r) return; // backfill ran this tick — give it the full budget
            // Run ONE heavy phase per tick, rotating, so a single 5-min
            // invocation never holds connect-sweep + warm-cron + spine-snapshot
            // memory at once (their stacked footprint was the suspected source of
            // the sporadic exceededMemory cron OOMs). Each phase is
            // cursor-resumable, so every-3rd-tick just paces the background
            // warming — nothing is skipped. See cron-schedule.ts.
            const phase = cronHeavyPhase(controller.scheduledTime || Date.now());
            if (phase === 'connect') await runConnectSweep(wrapped).catch(() => {});
            else if (phase === 'warm') await runWarmCron(wrapped);
            else await runSpineViewSnapshot(wrapped);
          },
        ),
      );
    }
  },
  // Queue consumer — wrangler.toml binds queue=enrichment-jobs to this
  // export. Each message is one /api/run job. max_concurrency (wrangler.toml,
  // currently 16) caps simultaneous LLM workloads AND simultaneous memory on a
  // shared isolate; max_batch_size=1 means one job per invocation (no batching),
  // which keeps memory bounded per worker.
  queue: async (
    batch: MessageBatch<JobMessage>,
    env: Bindings,
    ctx: ExecutionContext,
  ): Promise<void> => {
    console.log('[queue] batch arrived:', batch.messages.length, 'message(s)');
    // Staging's generator reads through to production's saved values and
    // writes short-lived staging copies, like the staging reader.
    env = withStaging(env);
    for (const msg of batch.messages) {
      try {
        await processEnrichmentJob(env, msg.body, ctx);
        msg.ack();
      } catch (err) {
        // Network / KV blip — let the runtime retry once (max_retries=1).
        console.error('[queue] processEnrichmentJob threw:', err);
        const body = msg.body;
        const errorMsg = String((err as Error)?.message ?? err);
        const enqueueTs = enqueueTsFromRunId(body.runId);
        await recordRecentJobError(env, {
          runId: body.runId,
          kind: body.mark_id ? 'mark' : body.enrichment_id ? 'enrichment' : 'ad_hoc',
          id: body.mark_id ?? body.enrichment_id,
          tractate: body.tractate,
          page: body.page,
          error: `[outer] ${errorMsg}`.slice(0, 1000),
          totalMs: 0,
          ...(enqueueTs ? { queueWaitMs: Date.now() - enqueueTs } : {}),
        });
        msg.retry();
      }
    }
  },
} satisfies ExportedHandler<Bindings, JobMessage>;
