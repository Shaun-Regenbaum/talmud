import { type ContentLang, parseLang } from '@corpus/core/cache/lang';
import { releaseResponse, type StagingEnv, withStaging } from '@corpus/core/cache/staging';
import { securityHeaders } from '@corpus/core/http/security-headers';
import { apiRequestBridge, mcpCallLog, serveCodeModeMcp } from '@corpus/core/mcp/code-mode';
import { billingSummary, reconcileBilling } from '@corpus/core/telemetry/billing';
import {
  recordStudyRequest,
  recordStudyTool,
  studyLangReportResponse,
  studyReportResponse,
} from '@corpus/core/telemetry/study-store';
import { recordMcpEvent, surfaceMiddleware } from '@corpus/core/telemetry/surface';
import { bodyLimit } from 'hono/body-limit';
/**
 * Tanach worker — Hono on Cloudflare Workers.
 *
 * GET /api/chapter/:book/:chapter returns a chapter's verses (Hebrew +
 * English) plus next/prev chapter refs, fetched live from Sefaria via the
 * shared @corpus/core SefariaClient. The producer routes (events / note /
 * synthesis / midrash-synthesis) run through the SAME corpus-agnostic
 * runProducer the talmud worker runs — synchronously, no queue — with their
 * app-specific wiring (key templates, source resolvers, LLM knobs, usage
 * ledger) in run-ports.ts. translate stays on bespoke plumbing (raw-string +
 * TTL cache; see producers/translate.ts). Everything else falls through to
 * the built Solid client (the ASSETS binding, SPA fallback).
 */

import { aiUnavailableMessage, classifyAiUnavailable } from '@corpus/core/llm/ai-status';
import { costSplitUsd } from '@corpus/core/llm/pricing';
import { flattenPieces } from '@corpus/core/sefaria/client';
import { visitorTimeZone } from '@corpus/core/sefaria/local-day';
import type { StoredArtifact } from '@corpus/core/store/envelope';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { archaeologyForChapter } from '../lib/archaeology.ts';
import { isBook } from '../lib/books.ts';
import { LINE_MAX } from '../lib/chapterLine.ts';
import { type Dvar, type DvarResponse, isDvarKind, teacherOf } from '../lib/dvar.ts';
import { locatePlaces, type NamedPlace } from '../lib/geography.ts';
import {
  buildParshaMap,
  formatParshaRange,
  measureComposition,
  type ParshaFlowSection,
  type ParshaLandmark,
  type ParshaSectionKind,
  type ParshaSectionStudy,
  type ParshaThread,
  sanitizeParshaTerms,
  type WeeklyParsha,
} from '../lib/parsha.ts';
import { parshaBySection } from '../lib/parshiyot.ts';
import { chapterHref, legacyPath } from '../lib/routes.ts';
import { parshaEssay } from './essay.ts';
import { lookupPlace } from './gazetteer.ts';
import { aliasRedirect } from './host-redirect.ts';
import { chapterRuns, chapterRunTree } from './inspect.ts';
import { TANACH_OPENAPI } from './mcp-openapi.ts';
import { currentParsha } from './parsha-calendar.ts';
import type { EventSection } from './producers/events.ts';
import { translateHebrew } from './producers/translate.ts';
import type { TanachEnv, TanachRunCtx } from './run-ports.ts';
import {
  groundArchaeologyNote,
  haftarahInput,
  readerFacingExplanation,
  runCheckedEnrichment,
  runDvar,
  runTanachEnrichment,
  runTanachEvents,
  savedChapterTitle,
  TanachSourceError,
  wholeExplanation,
} from './run-ports.ts';
import {
  asVerses,
  bookChapterLengths,
  fetchChapterTranslation,
  fetchPassages,
  fetchVerseCommentaries,
  primaryPassages,
  sefaria,
} from './sefaria-sources.ts';
import { computeSourcesIndex } from './sources-index.ts';
import {
  type DetailRequest,
  type DetailResult,
  translateDetail,
  warmTappedVerse,
} from './translate-detail.ts';
import { foldByChapter, readUsage, recordUsage } from './usage.ts';
import { runTanachWarm, warmStatus } from './warm-cron.ts';

interface Env extends TanachEnv, Omit<StagingEnv, 'CACHE'> {
  STUDY_LIMITER?: RateLimit;
  ASSETS: Fetcher;
  // Dynamic Worker Loader binding (wrangler.toml `worker_loaders`). Spins up the
  // isolated sandbox the code-mode MCP `execute` tool runs in. Optional: when
  // unset, /mcp returns 503 and the rest of the worker is unaffected.
  LOADER?: WorkerLoader;
  // Workers Analytics Engine dataset (`analytics_engine_datasets`): one row per
  // /api request by surface (app | mcp | api) and one per MCP request. Read on
  // talmud.dev's Usage -> MCP tab (account-level SQL). Optional.
  SURFACE?: AnalyticsEngineDataset;
}

const app = new Hono<{ Bindings: Env }>();

// First, so it wraps every route below: the browser-hardening response headers.
// Files the asset pipeline serves on its own get theirs from static/_headers.
app.use('*', securityHeaders());

app.get('/api/billing', async (c) => {
  if (!c.env.BILLING_DB || !c.env.BILLING_APP)
    return c.json({ error: 'Billing ledger unavailable' }, 503);
  const today = new Date().toISOString().slice(0, 10);
  const from =
    // Thirty days with today as the last, the same span talmud.dev answers with.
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
  return c.json(await billingSummary(c.env.BILLING_DB, c.env.BILLING_APP, from, through));
});

/** The public name. Every other hostname on this worker is an alias for it. */
const CANONICAL_HOST = 'tanach.dev';

/**
 * Send browsers on a legacy or language alias hostname to the canonical one,
 * path and query intact. Machine surfaces (/api/*, /mcp) are exempt.
 */
app.use('*', async (c, next) => {
  const target = aliasRedirect(c.req.url, c.req.method, CANONICAL_HOST);
  if (target) return c.redirect(target, 301);
  return next();
});

// Handle counts before general request logging so this route never creates a caller hash.
app.use('/api/study-event', bodyLimit({ maxSize: 512 }));
app.post('/api/study-event', async (c) => {
  const limit = c.env.STUDY_LIMITER;
  if (limit && !(await limit.limit({ key: c.req.header('cf-connecting-ip') ?? 'unknown' })).success)
    return c.body(null, 429);
  return recordStudyRequest(c.req.raw, c.env.BILLING_DB, 'tanach');
});

// On staging the report shows the live site's counts, like the rest of the
// Analytics page. Staging's own are mostly automated test visits and read as
// wrong. `?own=1` reads them, to check a new counter before release.
app.get('/api/usage/study', async (c) => {
  if (c.env.APP_ENV !== 'staging' || c.req.query('own') === '1')
    return studyReportResponse(c.env.BILLING_DB);
  const live = await fetch('https://tanach.dev/api/usage/study', {
    headers: { accept: 'application/json' },
  });
  return new Response(live.body, {
    status: live.status,
    headers: { 'content-type': live.headers.get('content-type') ?? 'application/json' },
  });
});

app.get('/api/usage/study-langs', async (c) => {
  if (c.env.APP_ENV !== 'staging' || c.req.query('own') === '1')
    return studyLangReportResponse(c.env.BILLING_DB);
  const live = await fetch('https://tanach.dev/api/usage/study-langs', {
    headers: { accept: 'application/json' },
  });
  return new Response(live.body, {
    status: live.status,
    headers: { 'content-type': live.headers.get('content-type') ?? 'application/json' },
  });
});

// Use the Talmud Worker bound to this environment for the shared dashboard.
const dashboardReads = [
  '/api/usage/activity',
  '/api/usage/surfaces',
  '/api/usage/cost',
  '/api/usage/health',
  '/api/usage/backlog',
  '/api/usage/telemetry',
  '/api/admin/llm-cost',
  '/api/admin/cache-stats',
  '/api/billing',
  '/api/usage/daf/:tractate/:page',
];
const dashboardPrefix = '/usage/data';
/** Read-only: the dashboard sends nothing but these GETs. Reader bug reports
 *  are not among them; the owner reads those through talmud.dev's MCP. */
function dashboardResponse(c: Context<{ Bindings: Env }>) {
  if (!c.env.TALMUD) return c.json({ error: 'Analytics unavailable' }, 503);
  const url = new URL(c.req.url);
  const target = new URL(url.origin);
  target.pathname = url.pathname.slice(dashboardPrefix.length);
  // The page's site switch. Nothing else in the query is passed on.
  if (url.searchParams.get('site') === 'tanach') target.searchParams.set('site', 'tanach');
  const headers = new Headers();
  const site = c.req.header('sec-fetch-site');
  if (site) headers.set('sec-fetch-site', site);
  return c.env.TALMUD.fetch(target.toString(), { headers });
}
app.on(
  'GET',
  dashboardReads.map((path) => dashboardPrefix + path),
  dashboardResponse,
);

// Surface telemetry: which way each /api request came in (a browser on the
// site, the MCP bridge, or a direct API client). No-op without SURFACE.
app.use(
  '/api/*',
  surfaceMiddleware<Env>((env) => env.SURFACE),
);

/** Map a producer-run failure to the legacy route responses: a source error
 *  keeps its specific status + body (404 ref-not-found / not-enough-material,
 *  502 upstream fetch failures with their original messages); anything else is
 *  the legacy `Producer failed: …` 502. */
function runErrorResponse(c: Context<{ Bindings: Env }>, e: unknown) {
  if (e instanceof TanachSourceError) return c.json({ error: e.message }, e.status);
  const ai = aiUnavailableResponse(c, e);
  if (ai) return ai;
  return c.json({ error: `Producer failed: ${(e as Error).message}` }, 502);
}

/** When a failure is an "AI features paused" state (out of credits, daily/hourly
 *  cost cap, provider blip), respond with a stable envelope the client banner
 *  recognises (`aiUnavailable` + `reason`), at 503. Returns null for ordinary
 *  failures so the caller falls back to its usual error response. */
function aiUnavailableResponse(c: Context<{ Bindings: Env }>, e: unknown) {
  const u = classifyAiUnavailable(e);
  if (!u) return null;
  return c.json(
    { error: aiUnavailableMessage(u.reason), aiUnavailable: true as const, reason: u.reason },
    503,
  );
}

// Full-text verse search across Tanach via Sefaria's search-wrapper.
// Deduplicates multiple translations of the same verse and caches for 1 hour.
app.get('/api/search', async (c) => {
  const raw = (c.req.query('q') ?? '').trim();
  if (raw.length < 2 || raw.length > 120) {
    return c.json({ error: 'Query must be between 2 and 120 characters' }, 400);
  }
  const cacheKey = `search:v1:${raw.toLowerCase()}`;
  const cached = await c.env.CACHE?.get(cacheKey);
  if (cached) {
    c.header('Cache-Control', 'public, max-age=300');
    return c.body(cached, 200, { 'Content-Type': 'application/json; charset=utf-8' });
  }
  const isHebrew = /[\u0590-\u05FF]/.test(raw);
  const field = isHebrew ? 'exact' : 'naive_lemmatizer';
  let hits: Array<{ _id?: string; highlight?: Record<string, string[]> }> = [];
  try {
    const res = await fetch('https://www.sefaria.org/api/search-wrapper', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: raw,
        type: 'text',
        field,
        size: 30,
        filters: ['Tanakh'],
      }),
    });
    if (!res.ok) return c.json({ error: `Search upstream failed (${res.status})` }, 502);
    const body = (await res.json()) as {
      hits?: { hits?: Array<{ _id?: string; highlight?: Record<string, string[]> }> };
    };
    hits = body.hits?.hits ?? [];
  } catch (e) {
    return c.json({ error: `Search fetch failed: ${(e as Error).message}` }, 502);
  }
  const seen = new Set<string>();
  const results: Array<{
    book: string;
    chapter: number;
    verse: number;
    ref: string;
    snippet: string;
  }> = [];
  for (const hit of hits) {
    const m = /^(.+?)\s+(\d+):(\d+)\s*\(/.exec(hit._id ?? '');
    if (!m) continue;
    const book = m[1];
    const chapter = Number(m[2]);
    const verse = Number(m[3]);
    if (!isBook(book) || !Number.isInteger(chapter) || !Number.isInteger(verse)) continue;
    const key = `${book}:${chapter}:${verse}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rawSnippet = hit.highlight?.[field]?.[0] ?? '';
    const snippet = rawSnippet
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    results.push({ book, chapter, verse, ref: `${book} ${chapter}:${verse}`, snippet });
    if (results.length >= 12) break;
  }
  const payload = JSON.stringify({ query: raw, results });
  if (c.env.CACHE) {
    c.executionCtx.waitUntil(c.env.CACHE.put(cacheKey, payload, { expirationTtl: 3600 }));
  }
  c.header('Cache-Control', 'public, max-age=300');
  return c.body(payload, 200, { 'Content-Type': 'application/json; charset=utf-8' });
});

app.get('/api/chapter/:book/:chapter', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  if (!isBook(book)) {
    return c.json({ error: `Unknown book: ${book}` }, 400);
  }
  if (!/^\d+$/.test(chapter)) {
    return c.json({ error: `Chapter must be a number, got: ${chapter}` }, 400);
  }

  const chapterNum = Number(chapter);
  const lang = parseLang(c.req.query('lang'));
  const ref = `${book} ${chapterNum}`;
  // v2: v1 kept part of some footnotes as if they were the verse.
  const cacheKey = `chapter:v2:${book}:${chapterNum}`;

  type BaseChapterPayload = {
    book: string;
    chapter: number;
    ref: string;
    heRef: string;
    verses: Array<{ n: number; he: string; en: string; translation?: string }>;
    next: string | null;
    prev: string | null;
  };

  let basePayload: BaseChapterPayload | null = null;
  if (c.env.CACHE) {
    const cached = await c.env.CACHE.get(cacheKey);
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as BaseChapterPayload;
        if (Array.isArray(parsed?.verses) && parsed.verses.length > 0) {
          basePayload = parsed;
        }
      } catch {
        // Corrupt cached JSON falls through to a fresh Sefaria fetch.
      }
    }
  }

  if (!basePayload) {
    let data: Awaited<ReturnType<typeof sefaria.getText>>;
    try {
      data = await sefaria.getText(ref);
    } catch (e) {
      return c.json({ error: `Sefaria fetch failed: ${(e as Error).message}` }, 502);
    }
    if (data.error) {
      return c.json({ error: data.error }, 404);
    }

    const he = asVerses(data.he);
    const en = asVerses(data.text);
    const count = Math.max(he.length, en.length);
    const verses = Array.from({ length: count }, (_, i) => ({
      n: i + 1,
      he: he[i] ?? '',
      en: en[i] ?? '',
    }));

    basePayload = {
      book,
      chapter: chapterNum,
      ref: data.ref ?? ref,
      heRef: data.heRef ?? '',
      verses,
      next: data.next ?? null,
      prev: data.prev ?? null,
    };
    if (c.env.CACHE && verses.length > 0) {
      c.executionCtx.waitUntil(
        c.env.CACHE.put(cacheKey, JSON.stringify(basePayload), {
          expirationTtl: 30 * 24 * 3600,
        }).then(() => undefined),
      );
    }
  }

  if (lang !== 'en' && lang !== 'he') {
    const tr = await fetchChapterTranslation(
      c.env.CACHE,
      book,
      chapterNum,
      lang,
      basePayload.verses.length,
      (p) => c.executionCtx.waitUntil(p.then(() => undefined)),
    );
    c.header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
    if (tr) {
      return c.json({
        ...basePayload,
        verses: basePayload.verses.map((v, i) => {
          const text = tr.verses[i]?.trim();
          return text ? { ...v, translation: text } : v;
        }),
        translationLang: lang,
        translationVersion: tr.versionTitle,
        translationFallback: false,
      });
    }
    return c.json({
      ...basePayload,
      translationLang: 'en' as const,
      translationVersion: null,
      translationFallback: true,
    });
  }

  c.header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
  return c.json(basePayload);
});

/** Join a Sefaria he/text payload (nested per-verse arrays) into one continuous
 *  Hebrew string for daf-renderer's flowing columns. Parsha markers (petucha/
 *  setuma spans + braces) are dropped — daf-renderer flows continuously, so a
 *  literal "{ס}" would otherwise render mid-text. */
function joinHe(v: unknown): string {
  return flattenPieces(v)
    .join(' ')
    .replace(/<span class="mam-spi-[^"]*">\{[^}]*\}<\/span>/g, '')
    .replace(/\{[פסש]\}/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

// Mikraot Gedolot: the pasuk text framed by Rashi (inner) + Targum Onkelos
// (outer), fed to daf-renderer on the client. Hebrew only.
app.get('/api/mikraot/:book/:chapter', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter)) return c.json({ error: `Bad chapter: ${chapter}` }, 400);

  const ref = `${book} ${chapter}`;
  const [pasuk, rashi, targum] = await Promise.all([
    sefaria.getText(ref).catch(() => null),
    sefaria.getText(`Rashi on ${ref}`).catch(() => null),
    sefaria.getText(`Onkelos ${ref}`).catch(() => null),
  ]);
  if (!pasuk || pasuk.error) {
    return c.json({ error: pasuk?.error ?? 'Sefaria fetch failed' }, 502);
  }

  // Per-verse alignment: Sefaria returns he[] indexed by verse for all three
  // (Rashi he[i] is the array of comments on verse i+1; Onkelos he[i] is the
  // verse's Targum). Aligning by index lets the client number verses and
  // cross-highlight the pasuk <-> its Rashi/Onkelos.
  const pasukHe = Array.isArray(pasuk.he) ? pasuk.he : [pasuk.he];
  const rashiHe = rashi && !rashi.error && Array.isArray(rashi.he) ? rashi.he : [];
  const targumHe = targum && !targum.error && Array.isArray(targum.he) ? targum.he : [];
  const verses = pasukHe.map((p, i) => ({
    n: i + 1,
    pasuk: joinHe(p),
    rashi: joinHe(rashiHe[i]),
    targum: joinHe(targumHe[i]),
  }));

  return c.json({
    book,
    chapter: Number(chapter),
    ref: pasuk.ref ?? ref,
    heRef: pasuk.heRef ?? '',
    verses,
    next: pasuk.next ?? null,
    prev: pasuk.prev ?? null,
  });
});

// Events anchor (first producer): short margin labels for a chapter's natural
// narrative units ("Day One", "The Burning Bush"), pinned to the verse where
// each begins. Runs through the core runProducer (cache key events:v2:* via
// the template scheme — pre-migration raw-payload entries keep serving through
// the legacy read adapter; fresh runs cache a StoredArtifact envelope with
// provenance). Usage is attributed inside the run ports.
app.get('/api/events/:book/:chapter', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter)) return c.json({ error: `Bad chapter: ${chapter}` }, 400);

  const ref = `${book} ${chapter}`;
  const lang = parseLang(c.req.query('lang'));
  const rc: TanachRunCtx = { env: c.env, ctx: c.executionCtx, ref };
  let artifact: StoredArtifact;
  try {
    artifact = await runTanachEvents(rc, book, chapter, lang);
  } catch (e) {
    return runErrorResponse(c, e);
  }
  // Project the envelope back to the legacy response JSON. `parsed` is the
  // normalized {sections} on fresh/envelope entries and the full legacy
  // payload (which carries the same `sections`) on pre-migration entries.
  const parsed = artifact.parsed as { sections?: EventSection[] } | null;
  return c.json({ book, chapter: Number(chapter), ref, sections: parsed?.sections ?? [] });
});

// Perek overview (whole-chapter enrichment): a short bilingual orienting
// overview — a descriptive title + a few sentences on what the chapter is
// about — opened from the reader's "Overview" pill. Runs through the core
// runProducer; chapter-scoped, so the markInput's `id` ('perek') is nominal —
// the key template owns the bytes (overview:v1:{book}:{chapter}), one entry
// per chapter.
app.get('/api/overview/:book/:chapter', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter)) return c.json({ error: `Bad chapter: ${chapter}` }, 400);

  const ref = `${book} ${chapter}`;
  const lang = parseLang(c.req.query('lang'));
  const rc: TanachRunCtx = { env: c.env, ctx: c.executionCtx, ref };
  let artifact: StoredArtifact;
  try {
    artifact = await runTanachEnrichment(rc, 'overview', book, chapter, { id: 'perek' }, lang);
  } catch (e) {
    return runErrorResponse(c, e);
  }
  const p = artifact.parsed as {
    titleEn?: string;
    titleHe?: string;
    en?: string;
    he?: string;
  } | null;
  // Deterministic per (book, chapter) and lang-independent (both langs in the
  // body) — and already KV-cached server-side. Let the browser cache it too so
  // re-opening the pill / navigating back is instant instead of a worker hit.
  c.header('Cache-Control', 'public, max-age=600, stale-while-revalidate=86400');
  return c.json({
    book,
    chapter: Number(chapter),
    titleEn: String(p?.titleEn ?? '').trim(),
    titleHe: String(p?.titleHe ?? '').trim(),
    en: String(p?.en ?? '').trim(),
    he: String(p?.he ?? '').trim(),
  });
});

// The chapters around the one being read, with their titles, for the line in the
// Chapter panel. The titles come from overviews that are already saved. One that
// is not saved comes back null, and nothing is written for it here.
app.get('/api/chapter-titles/:book', async (c) => {
  const book = c.req.param('book');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  const from = Number(c.req.query('from') ?? 1);
  const to = Number(c.req.query('to') ?? from + LINE_MAX - 1);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) {
    return c.json({ error: 'from and to must be chapter numbers, in order' }, 400);
  }
  const lang = parseLang(c.req.query('lang'));
  const lengths = await bookChapterLengths(c.env.CACHE, book, (p) => c.executionCtx.waitUntil(p));
  const last = Math.min(to, from + LINE_MAX - 1, lengths?.length ?? to);
  const numbers = Array.from({ length: Math.max(0, last - from + 1) }, (_, i) => from + i);
  const rows = await Promise.all(
    numbers.map(async (chapter) => {
      const saved = await savedChapterTitle(c.env, book, chapter, lang);
      return { chapter, titleEn: saved?.titleEn || null, titleHe: saved?.titleHe || null };
    }),
  );
  // If the book's length could not be read, a title is the only proof that a
  // chapter exists.
  const chapters = lengths ? rows : rows.filter((row) => row.titleEn || row.titleHe);
  c.header('Cache-Control', 'public, max-age=600');
  return c.json({ book, chapters });
});

// Perek geography (whole-chapter enrichment): the places a chapter names or is
// set in, for the reader's Geography pill. The LLM only NAMES the places (en +
// he); coordinates come deterministically from the bundled OpenBible gazetteer
// (lookupPlace) — a named place we can't locate is omitted (place-or-omit). So
// the cached artifact is just the AI's place names; coords are a fresh join.
app.get('/api/geography/:book/:chapter', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter)) return c.json({ error: `Bad chapter: ${chapter}` }, 400);

  const ref = `${book} ${chapter}`;
  const rc: TanachRunCtx = { env: c.env, ctx: c.executionCtx, ref };
  let artifact: StoredArtifact;
  try {
    artifact = await runTanachEnrichment(rc, 'geography', book, chapter, { id: 'perek' });
  } catch (e) {
    return runErrorResponse(c, e);
  }
  // A model output that didn't parse is a FAILURE, not a chapter without
  // places. Reporting it as an empty map is what made the itinerary chapters
  // (Numbers 33, Numbers 21, Joshua 15 — the ones a map is most wanted for)
  // read "No mapped places in this chapter": the place list overran the token
  // budget, the JSON came back cut in half, and the reader was told the
  // wilderness itinerary passes through nowhere.
  if (artifact.parse_error) {
    return c.json({ error: `Geography generation failed: ${artifact.parse_error}` }, 502);
  }
  const parsed = artifact.parsed as { places?: NamedPlace[] } | null;
  const places = locatePlaces(parsed?.places, lookupPlace);
  // Deterministic per (book, chapter), lang-independent, already KV-cached
  // server-side — let the browser cache it so re-opening Geography is instant.
  c.header('Cache-Control', 'public, max-age=600, stale-while-revalidate=86400');
  return c.json({ book, chapter: Number(chapter), places });
});

// Perek tidbit (whole-chapter enrichment): ONE curated "did you notice…" — the
// against-the-grain reading the Overview deliberately leaves out — opened from
// available for future composed study surfaces. Chapter-scoped
// (tidbit:v1:{book}:{chapter}).
app.get('/api/tidbit/:book/:chapter', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter)) return c.json({ error: `Bad chapter: ${chapter}` }, 400);

  const ref = `${book} ${chapter}`;
  const lang = parseLang(c.req.query('lang'));
  const rc: TanachRunCtx = { env: c.env, ctx: c.executionCtx, ref };
  let artifact: StoredArtifact;
  try {
    artifact = await runTanachEnrichment(rc, 'tidbit', book, chapter, { id: 'perek' }, lang);
  } catch (e) {
    return runErrorResponse(c, e);
  }
  const p = artifact.parsed as {
    flavor?: string;
    titleEn?: string;
    titleHe?: string;
    en?: string;
    he?: string;
    textConfidence?: string;
    readingConfidence?: string;
  } | null;
  // Deterministic per (book, chapter), lang-independent, already KV-cached
  // server-side — browser-cache it so re-opening the pill is instant.
  c.header('Cache-Control', 'public, max-age=600, stale-while-revalidate=86400');
  return c.json({
    book,
    chapter: Number(chapter),
    flavor: String(p?.flavor ?? '').trim(),
    titleEn: String(p?.titleEn ?? '').trim(),
    titleHe: String(p?.titleHe ?? '').trim(),
    en: String(p?.en ?? '').trim(),
    he: String(p?.he ?? '').trim(),
    textConfidence: String(p?.textConfidence ?? '').trim(),
    readingConfidence: String(p?.readingConfidence ?? '').trim(),
  });
});

// The Places & Finds note (whole-chapter enrichment): how the chapter's real
// finds help a reader picture it. Strictly grounded in the curated catalog
// (`src/lib/archaeology.ts`); chapters without cataloged finds return 404
// rather than inventing historical claims. Written in the site's voice
// (`src/lib/voice.ts`): context for the learner, never doubt about the text.
app.get('/api/archaeology/:book/:chapter', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter)) return c.json({ error: `Bad chapter: ${chapter}` }, 400);

  const finds = archaeologyForChapter(book, Number(chapter));
  if (!finds.length) {
    return c.json({ error: 'No cataloged archaeological finds for this chapter' }, 404);
  }

  const lang = parseLang(c.req.query('lang'));
  const ref = `${book} ${chapter}`;
  const rc: TanachRunCtx = { env: c.env, ctx: c.executionCtx, ref };
  let artifact: StoredArtifact;
  try {
    artifact = await runTanachEnrichment(rc, 'archaeology', book, chapter, { id: 'perek' }, lang);
  } catch (e) {
    return runErrorResponse(c, e);
  }
  if (artifact.parse_error) {
    return c.json({ error: `Archaeology generation failed: ${artifact.parse_error}` }, 502);
  }
  const grounded = groundArchaeologyNote(
    artifact.parsed,
    finds.map((find) => find.id),
  );
  c.header('Cache-Control', 'public, max-age=600, stale-while-revalidate=86400');
  return c.json({
    book,
    chapter: Number(chapter),
    finds: finds.map(({ chapters: _chapters, ...rest }) => rest),
    ...grounded,
  });
});

/** This week's portion for the visitor: their own calendar day, and Israel's or
 *  the Diaspora's reading (?loc=israel). */
function visitorParsha(c: Context<{ Bindings: Env }>): Promise<WeeklyParsha | null> {
  return currentParsha(c.env.CACHE, {
    israel: c.req.query('loc') === 'israel',
    timeZone: visitorTimeZone(c.req.raw),
    waitUntil: (promise) => c.executionCtx.waitUntil(promise),
  });
}

// This week's Torah portion (parashat hashavua), from Sefaria's calendar.
// Returns the parsha name + the verse it starts at, so the reader can jump
// straight there. It changes when the visitor's Sunday begins.
app.get('/api/parsha', async (c) => {
  let parsha: WeeklyParsha | null;
  try {
    parsha = await visitorParsha(c);
  } catch (e) {
    return c.json({ error: `Calendar fetch failed: ${(e as Error).message}` }, 502);
  }
  if (!parsha) return c.json({ error: 'No addressable parsha' }, 502);
  return c.json(parsha);
});

// Whole-parsha orientation: one cached smart note for the current weekly
// reading, spanning chapter boundaries. The route injects the calendar
// identity and deterministic display refs around the producer's semantic map.
app.get('/api/parsha-study', async (c) => {
  let parsha: WeeklyParsha | null;
  try {
    parsha = await visitorParsha(c);
  } catch (e) {
    return c.json({ error: `Calendar fetch failed: ${(e as Error).message}` }, 502);
  }
  if (!parsha) return c.json({ error: 'No addressable parsha' }, 502);

  const lang = parseLang(c.req.query('lang'));
  const rc: TanachRunCtx = { env: c.env, ctx: c.executionCtx, ref: parsha.ref };
  let artifact: StoredArtifact;
  try {
    artifact = await runTanachEnrichment(
      rc,
      'parsha-overview',
      parsha.book,
      parsha.ref,
      {
        id: parsha.ref,
        parshaName: parsha.name,
        parshaRef: parsha.ref,
      },
      lang,
    );
  } catch (e) {
    return runErrorResponse(c, e);
  }
  const parsed = (artifact.parsed ?? {}) as {
    titleEn?: string;
    titleHe?: string;
    overviewEn?: string;
    overviewHe?: string;
    flow?: Omit<ParshaFlowSection, 'ref'>[];
    landmarks?: Omit<ParshaLandmark, 'ref'>[];
    terms?: unknown;
  };
  const flow = (parsed.flow ?? []).map((section) => ({
    ...section,
    ref: formatParshaRange(parsha.book, section),
  }));
  const landmarks = (parsed.landmarks ?? []).map((landmark) => ({
    ...landmark,
    ref: `${parsha.book} ${landmark.chapter}:${landmark.verse}`,
  }));

  // The deterministic half of the drawer: real verse extents, the seven
  // aliyot, chapter starts. The reader draws the map from this, and the
  // legend's percentages are COUNTED off it rather than asserted by the model.
  const chapterLengths = await bookChapterLengths(c.env.CACHE, parsha.book, (promise) =>
    c.executionCtx.waitUntil(promise),
  );
  const map = chapterLengths
    ? buildParshaMap({
        range: parsha,
        chapterLengths,
        flow,
        landmarks,
        aliyot: parsha.aliyot,
      })
    : null;
  const composition = measureComposition(
    map?.totalVerses ?? 0,
    (map?.units ?? []).map((span) => ({
      kind: flow[span.index]?.kind as ParshaSectionKind,
      offset: span.offset,
      verses: span.verses,
    })),
  );

  c.header('Cache-Control', 'public, max-age=600, stale-while-revalidate=86400');
  return c.json({
    name: parsha.name,
    heName: parsha.heName,
    ref: parsha.ref,
    book: parsha.book,
    startChapter: parsha.startChapter,
    titleEn: String(parsed.titleEn ?? '').trim(),
    titleHe: String(parsed.titleHe ?? '').trim(),
    overviewEn: String(parsed.overviewEn ?? '').trim(),
    overviewHe: String(parsed.overviewHe ?? '').trim(),
    composition,
    map,
    flow,
    landmarks,
    terms: sanitizeParshaTerms(parsed.terms),
  });
});

/** Shared front half of the per-section routes (close reading / thread):
 *  resolve the calendar parsha, run/read the cached overview, and pick the
 *  anchored flow section by index — so a client can never float an unanchored
 *  passage into a section-scoped producer. Returns a Response on failure. */
async function resolveParshaSection(
  c: Context<{ Bindings: Env }>,
  rawSection: string,
  lang: ContentLang,
): Promise<
  | {
      parsha: WeeklyParsha;
      rc: TanachRunCtx;
      sectionIndex: number;
      section: Omit<ParshaFlowSection, 'ref'>;
    }
  | Response
> {
  if (!/^\d+$/.test(rawSection)) return c.json({ error: 'Bad parsha section' }, 400);
  const sectionIndex = Number(rawSection);
  let parsha: WeeklyParsha | null;
  try {
    parsha = await visitorParsha(c);
  } catch (e) {
    return c.json({ error: `Calendar fetch failed: ${(e as Error).message}` }, 502);
  }
  if (!parsha) return c.json({ error: 'No addressable parsha' }, 502);

  const rc: TanachRunCtx = { env: c.env, ctx: c.executionCtx, ref: parsha.ref };
  let overview: StoredArtifact;
  try {
    overview = await runTanachEnrichment(
      rc,
      'parsha-overview',
      parsha.book,
      parsha.ref,
      {
        id: parsha.ref,
        parshaName: parsha.name,
        parshaRef: parsha.ref,
      },
      lang,
    );
  } catch (e) {
    return runErrorResponse(c, e);
  }
  const sections =
    (overview.parsed as { flow?: Omit<ParshaFlowSection, 'ref'>[] } | null)?.flow ?? [];
  const section = sections[sectionIndex];
  if (!section) return c.json({ error: 'Parsha section not found' }, 404);
  return { parsha, rc, sectionIndex, section };
}

// One selected flow unit -> an in-depth bilingual close reading (the
// click-a-move surface), with the terms pool for hover hints.
app.get('/api/parsha-section/:section', async (c) => {
  const lang = parseLang(c.req.query('lang'));
  const resolved = await resolveParshaSection(c, c.req.param('section'), lang);
  if (resolved instanceof Response) return resolved;
  const { parsha, rc, sectionIndex, section } = resolved;

  let study: StoredArtifact;
  try {
    study = await runCheckedEnrichment(
      rc,
      'parsha-section',
      parsha.book,
      parsha.ref,
      {
        id: `${parsha.ref}#${sectionIndex}`,
        parshaName: parsha.name,
        parshaRef: parsha.ref,
        ...section,
      },
      lang,
    );
  } catch (e) {
    return runErrorResponse(c, e);
  }
  c.header('Cache-Control', 'public, max-age=600, stale-while-revalidate=86400');
  return c.json({
    parsha: parsha.name,
    parshaRef: parsha.ref,
    section: { ...section, ref: formatParshaRange(parsha.book, section) },
    ...((study.parsed ?? {}) as ParshaSectionStudy),
  });
});

// One selected flow unit -> grounded insight + source packet + dvar Torah.
// The section index resolves through the cached overview, so clients cannot
// float an unanchored passage into the thread producer.
app.get('/api/parsha-thread/:section', async (c) => {
  const lang = parseLang(c.req.query('lang'));
  const resolved = await resolveParshaSection(c, c.req.param('section'), lang);
  if (resolved instanceof Response) return resolved;
  const { parsha, rc, sectionIndex, section } = resolved;

  let thread: StoredArtifact;
  try {
    thread = await runCheckedEnrichment(
      rc,
      'parsha-thread',
      parsha.book,
      parsha.ref,
      {
        id: `${parsha.ref}#${sectionIndex}`,
        parshaName: parsha.name,
        parshaRef: parsha.ref,
        ...section,
      },
      lang,
    );
  } catch (e) {
    return runErrorResponse(c, e);
  }
  c.header('Cache-Control', 'public, max-age=600, stale-while-revalidate=86400');
  return c.json({
    parsha: parsha.name,
    parshaRef: parsha.ref,
    section: { ...section, ref: formatParshaRange(parsha.book, section) },
    ...((thread.parsed ?? {}) as ParshaThread),
  });
});

// A dvar Torah on any parsha, by name, written from one real teaching:
// `plain` (Ramban, Kli Yakar, Or HaChaim, Sforno) or `chassidic` (Sefat Emet,
// Kedushat Levi). The third choice in the pill, a modern essay, is only a link.
app.get('/api/dvar/:parsha/:kind', async (c) => {
  const parsha = parshaBySection(c.req.param('parsha'));
  const kind = c.req.param('kind');
  if (!parsha) return c.json({ error: `Unknown parsha: ${c.req.param('parsha')}` }, 404);
  if (!isDvarKind(kind)) return c.json({ error: 'Kind must be plain or chassidic' }, 400);
  let artifact: StoredArtifact;
  try {
    artifact = await runDvar(
      { env: c.env, ctx: c.executionCtx, ref: `${parsha.book} ${parsha.section}` },
      parsha,
      kind,
      parseLang(c.req.query('lang')),
    );
  } catch (e) {
    return runErrorResponse(c, e);
  }
  const dvar = artifact.parsed as Dvar;
  const teacher = teacherOf(dvar.sourceRef);
  c.header('Cache-Control', 'public, max-age=600, stale-while-revalidate=86400');
  return c.json({
    parsha: parsha.section,
    kind,
    teacherEn: teacher?.en ?? '',
    teacherHe: teacher?.he ?? '',
    ...dvar,
  } satisfies DvarResponse);
});

// Rabbi Sacks's essay on a parsha, word for word (essay.ts has the licence).
app.get('/api/essay/:parsha', async (c) => {
  const parsha = parshaBySection(c.req.param('parsha'));
  if (!parsha) return c.json({ error: `Unknown parsha: ${c.req.param('parsha')}` }, 404);
  try {
    const essay = await parshaEssay(c.env.CACHE, parsha, (p) =>
      c.executionCtx.waitUntil(p.then(() => undefined)),
    );
    if (!essay) return c.json({ error: 'This essay can only be read on Sefaria' }, 404);
    c.header('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    return c.json(essay);
  } catch (e) {
    return c.json({ error: `Essay fetch failed: ${(e as Error).message}` }, 502);
  }
});

// Why this week's haftarah goes with the parsha. `which` is its place in the
// `haftarot` list that /api/parsha returns.
app.get('/api/haftarah/:which', async (c) => {
  let parsha: WeeklyParsha | null;
  try {
    parsha = await visitorParsha(c);
  } catch (e) {
    return c.json({ error: `Calendar fetch failed: ${(e as Error).message}` }, 502);
  }
  const haftarah = parsha?.haftarot[Number(c.req.param('which'))];
  if (!parsha || !haftarah) return c.json({ error: 'No such haftarah' }, 404);
  let artifact: StoredArtifact;
  try {
    artifact = await runCheckedEnrichment(
      { env: c.env, ctx: c.executionCtx, ref: parsha.ref },
      'haftarah-note',
      parsha.book,
      parsha.ref,
      haftarahInput(parsha, haftarah),
      parseLang(c.req.query('lang')),
    );
  } catch (e) {
    return runErrorResponse(c, e);
  }
  const note = artifact.parsed as { en: string; he: string };
  c.header('Cache-Control', 'public, max-age=600, stale-while-revalidate=86400');
  return c.json({ parsha: parsha.name, ...haftarah, en: note.en, he: note.he });
});

// Section note (second producer, composes on events): a short bilingual p'shat
// note for the verse range [start..end] of a chapter. Triggered when the reader
// clicks a margin anchor. Runs through the core runProducer; the markInput's
// `id` (`${start}-${end}`) is the legacy key component, so note:v1:* keys stay
// byte-identical and pre-migration entries keep serving.
app.get('/api/note/:book/:chapter/:start', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  const start = Number(c.req.param('start'));
  const end = Number(c.req.query('end')) || start;
  const label = c.req.query('label') ?? '';
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter) || !start) return c.json({ error: 'Bad chapter/verse' }, 400);

  const ref = end > start ? `${book} ${chapter}:${start}-${end}` : `${book} ${chapter}:${start}`;
  const lang = parseLang(c.req.query('lang'));
  const rc: TanachRunCtx = { env: c.env, ctx: c.executionCtx, ref };
  let artifact: StoredArtifact;
  try {
    artifact = await runTanachEnrichment(
      rc,
      'note',
      book,
      chapter,
      {
        id: `${start}-${end}`,
        start,
        end,
        label,
      },
      lang,
    );
  } catch (e) {
    return runErrorResponse(c, e);
  }
  const p = artifact.parsed as { en?: string; he?: string } | null;
  return c.json({
    book,
    chapter: Number(chapter),
    start,
    end,
    en: String(p?.en ?? '').trim(),
    he: String(p?.he ?? '').trim(),
  });
});

// Word / phrase translation: the reader selects Hebrew and gets an English
// gloss (in the sense it carries in the given verse context). Cached per
// normalized selection.
//
// DELIBERATELY NOT on runProducer/ArtifactStore (the one producer route kept
// on bespoke plumbing): the cache stores a RAW STRING with a 30-day TTL —
// the value isn't a StoredArtifact envelope and the TTL contradicts the
// store's no-TTL contract. Migrating only the orchestration would change
// either the stored bytes or the expiry semantics for zero benefit. The
// producer is still declared in producers/defs.ts (registry completeness);
// see producers/translate.ts for the full rationale.
app.get('/api/translate', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const ctx = (c.req.query('ctx') ?? '').trim().slice(0, 400);
  const lang = parseLang(c.req.query('lang'));
  if (!q) return c.json({ error: 'Missing q' }, 400);
  if (q.length > 120) return c.json({ error: 'Selection too long' }, 400);

  // Cache key ignores niqqud/cantillation so vocalized + bare forms share a hit.
  // English keeps the original translate:v1:{norm} key byte-for-byte.
  const norm = q.replace(/[֑-ׇ]/g, '').replace(/\s+/g, ' ').trim();
  const key = lang === 'en' ? `translate:v1:${norm}` : `translate:v1:${lang}:${norm}`;
  const cached = await c.env.CACHE.get(key);
  if (cached !== null) return c.json({ q, translation: cached, cached: true });

  let result: Awaited<ReturnType<typeof translateHebrew>>;
  try {
    result = await translateHebrew(c.env, q, ctx, lang);
  } catch (e) {
    const ai = aiUnavailableResponse(c, e);
    if (ai) return ai;
    return c.json({ error: `Translate failed: ${(e as Error).message}` }, 502);
  }
  if (!result.translation) return c.json({ error: 'No translation' }, 502);

  c.executionCtx.waitUntil(
    Promise.all([
      c.env.CACHE.put(key, result.translation, { expirationTtl: 60 * 60 * 24 * 30 }),
      recordUsage(c.env.CACHE, {
        ts: Date.now(),
        ref: norm.slice(0, 40),
        producer: 'translate',
        model: result.model,
        tokensIn: result.inTokens,
        tokensOut: result.outTokens,
        costUsd: result.costUsd,
        // Same price table that gave costUsd, split into the in/out buckets.
        ...costSplitUsd(result.model, {
          prompt_tokens: result.inTokens,
          completion_tokens: result.outTokens,
        }),
      }),
    ]).then(() => undefined),
  );
  return c.json({ q, translation: result.translation });
});

// Rich word, phrase, clause, and verse translation with shoresh, morpheme,
// grammar, and word-by-word breakdown. Saved per verse for thirty days
// (translate-detail.ts). Tapping one word also prepares the rest of its verse
// in the background, because the next tap is usually a neighbour.
app.get('/api/translate-detail', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const lang = parseLang(c.req.query('lang'));
  if (!q) return c.json({ error: 'Missing q' }, 400);
  if (q.length > 500) return c.json({ error: 'Selection too long' }, 400);
  if (!/[\u05D0-\u05EA]/.test(q)) return c.json({ error: 'Selection must include Hebrew' }, 400);

  const req: DetailRequest = {
    q,
    ctx: (c.req.query('ctx') ?? '').trim().slice(0, 600),
    lang,
    book: (c.req.query('book') ?? '').trim(),
    chapter: (c.req.query('chapter') ?? '').trim(),
    verse: Number(c.req.query('verse')),
  };
  const waitUntil = (promise: Promise<unknown>) =>
    c.executionCtx.waitUntil(promise.then(() => undefined));
  let result: DetailResult;
  try {
    result = await translateDetail(c.env, waitUntil, req);
  } catch (e) {
    const ai = aiUnavailableResponse(c, e);
    if (ai) return ai;
    return c.json({ error: `Translate detail failed: ${(e as Error).message}` }, 502);
  }
  if (!result.breakdown) return c.json({ error: 'No breakdown available' }, 502);
  if (!result.cached) waitUntil(warmTappedVerse(c.env, waitUntil, req));
  return c.json({
    q,
    lang,
    breakdown: result.breakdown,
    ...(result.cached ? { cached: true } : {}),
  });
});

// Classic commentary for a single verse: each commentator's note from Sefaria
// (Hebrew + English), the empties skipped. Cached per verse. No AI — raw Rishonim.
app.get('/api/commentary/:book/:chapter/:verse', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  const verse = c.req.param('verse');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter) || !/^\d+$/.test(verse))
    return c.json({ error: 'Bad chapter/verse' }, 400);

  const key = `commentary:v1:${book}:${chapter}:${verse}`;
  const cached = await c.env.CACHE.get(key);
  if (cached) return c.json(JSON.parse(cached));

  const commentaries = await fetchVerseCommentaries(book, chapter, verse);
  const payload = { book, chapter: Number(chapter), verse: Number(verse), commentaries };
  c.executionCtx.waitUntil(c.env.CACHE.put(key, JSON.stringify(payload)).then(() => undefined));
  return c.json(payload);
});

// Commentary synthesis (AI): a short balanced overview of how the Rishonim read
// the verse. The reader only requests it on "rich" verses (per the source
// index), so it isn't generated for every pasuk. Runs through the core
// runProducer; the 'commentaries' source resolver reuses the drawer's
// commentary:v1 cache and raises the legacy 404 when fewer than two comment.
app.get('/api/synthesis/:book/:chapter/:verse', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  const verse = c.req.param('verse');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter) || !/^\d+$/.test(verse))
    return c.json({ error: 'Bad chapter/verse' }, 400);

  const lang = parseLang(c.req.query('lang'));
  const rc: TanachRunCtx = { env: c.env, ctx: c.executionCtx, ref: `${book} ${chapter}:${verse}` };
  let artifact: StoredArtifact;
  try {
    // RAW verse string throughout (legacy parity): '007' must reach the source
    // ref, the prompt, and the output key identically.
    artifact = await runTanachEnrichment(
      rc,
      'synthesis',
      book,
      chapter,
      {
        id: verse,
        verse,
      },
      lang,
    );
  } catch (e) {
    return runErrorResponse(c, e);
  }
  const p = artifact.parsed as { en?: string; he?: string } | null;
  return c.json({
    book,
    chapter: Number(chapter),
    verse: Number(verse),
    en: String(p?.en ?? '').trim(),
    he: String(p?.he ?? '').trim(),
  });
});

// Per-chapter rishonim index: how many of the curated commentators comment on
// each verse. ~8 light per-chapter fetches (matches what the drawer shows). The
// reader uses this to show the commentary icon only where many comment.
app.get('/api/sources-index/:book/:chapter', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter)) return c.json({ error: 'Bad chapter' }, 400);

  return c.json(await computeSourcesIndex(c.env.CACHE, book, chapter));
});

// Reverse Gemara lookup: how a verse is used in the Talmud (Sefaria's link
// graph, category "Talmud"). Cached per verse.
app.get('/api/gemara/:book/:chapter/:verse', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  const verse = c.req.param('verse');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter) || !/^\d+$/.test(verse))
    return c.json({ error: 'Bad chapter/verse' }, 400);

  const key = `gemara:v1:${book}:${chapter}:${verse}`;
  const cached = await c.env.CACHE.get(key);
  if (cached) return c.json(withPrimarySources(JSON.parse(cached)));

  let res: Awaited<ReturnType<typeof fetchPassages>>;
  try {
    res = await fetchPassages(`${book} ${chapter}:${verse}`, 'Talmud', 12, true);
  } catch (e) {
    return c.json({ error: `Links fetch failed: ${(e as Error).message}` }, 502);
  }
  const payload = {
    book,
    chapter: Number(chapter),
    verse: Number(verse),
    count: res.count,
    passages: res.passages,
  };
  c.executionCtx.waitUntil(c.env.CACHE.put(key, JSON.stringify(payload)).then(() => undefined));
  return c.json(payload);
});

/** A saved source list as the reader should get it: sources only, with the
 *  count lowered by whatever was taken out (see isPrimarySource). */
function withPrimarySources<T extends { count?: number; passages?: { ref: string }[] }>(
  payload: T,
): T {
  if (!Array.isArray(payload.passages)) return payload;
  const passages = primaryPassages(payload.passages);
  const removed = payload.passages.length - passages.length;
  if (removed === 0) return payload;
  return {
    ...payload,
    passages,
    count: typeof payload.count === 'number' ? Math.max(0, payload.count - removed) : payload.count,
  };
}

// Midrash on a verse (Sefaria's link graph, category "Midrash"). Capped list of
// sources; the synthesis (next endpoint) distills the volume. Cached per verse.
app.get('/api/midrash/:book/:chapter/:verse', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  const verse = c.req.param('verse');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter) || !/^\d+$/.test(verse))
    return c.json({ error: 'Bad chapter/verse' }, 400);

  const key = `midrash:v1:${book}:${chapter}:${verse}`;
  const cached = await c.env.CACHE.get(key);
  if (cached) return c.json(withPrimarySources(JSON.parse(cached)));

  let res: Awaited<ReturnType<typeof fetchPassages>>;
  try {
    res = await fetchPassages(`${book} ${chapter}:${verse}`, 'Midrash', 14);
  } catch (e) {
    return c.json({ error: `Links fetch failed: ${(e as Error).message}` }, 502);
  }
  const payload = {
    book,
    chapter: Number(chapter),
    verse: Number(verse),
    count: res.count,
    passages: res.passages,
  };
  c.executionCtx.waitUntil(c.env.CACHE.put(key, JSON.stringify(payload)).then(() => undefined));
  return c.json(payload);
});

// Midrash synthesis (AI): distills the verse's midrashim into a thematic
// overview. Requested for verses with substantial midrash. Runs through the
// core runProducer (producer id 'midrash-synthesis'; the key template owns the
// legacy midrash-synth:v1:* bytes). The 'midrash-passages' source resolver
// reuses the midrash:v1 SOURCE cache (which stays on direct KV above) and
// raises the legacy 404/502s.
app.get('/api/midrash-synthesis/:book/:chapter/:verse', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  const verse = c.req.param('verse');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter) || !/^\d+$/.test(verse))
    return c.json({ error: 'Bad chapter/verse' }, 400);

  const lang = parseLang(c.req.query('lang'));
  const rc: TanachRunCtx = { env: c.env, ctx: c.executionCtx, ref: `${book} ${chapter}:${verse}` };
  let artifact: StoredArtifact;
  try {
    artifact = await runTanachEnrichment(
      rc,
      'midrash-synthesis',
      book,
      chapter,
      {
        id: verse,
        verse,
      },
      lang,
    );
  } catch (e) {
    return runErrorResponse(c, e);
  }
  const p = artifact.parsed as { en?: string; he?: string } | null;
  return c.json({
    book,
    chapter: Number(chapter),
    verse: Number(verse),
    en: String(p?.en ?? '').trim(),
    he: String(p?.he ?? '').trim(),
  });
});

// Separate source explanations keep legacy summaries and keys unchanged.
app.get('/api/source-question/:kind/:book/:chapter/:verse', async (c) => {
  const { kind, book, chapter, verse } = c.req.param();
  if (
    (kind !== 'gemara' && kind !== 'midrash') ||
    !isBook(book) ||
    !/^[1-9]\d*$/.test(chapter) ||
    !/^[1-9]\d*$/.test(verse)
  )
    return c.json({ error: 'Invalid source or verse' }, 400);
  const lang = parseLang(c.req.query('lang'));
  try {
    const artifact = await runTanachEnrichment(
      { env: c.env, ctx: c.executionCtx, ref: `${book} ${chapter}:${verse}` },
      `${kind}-question`,
      book,
      chapter,
      { id: verse, verse },
      lang,
    );
    if (
      artifact.parse_error ||
      typeof (artifact.parsed as { en?: unknown } | null)?.en !== 'string' ||
      typeof (artifact.parsed as { he?: unknown } | null)?.he !== 'string'
    )
      return c.json({ error: 'Source explanation unavailable' }, 502);
    // Cleaned again on the way out, so a saved note can never show a sentence
    // about its own inputs. Blank on both sides means the sources say nothing
    // about this verse: the reader shows no explanation card.
    const note = readerFacingExplanation(artifact.parsed);
    // `en` and `he` are the whole note, answer first. The answer is also given
    // by itself so the reader can set it apart as the lead line.
    return c.json({
      book,
      chapter: Number(chapter),
      verse: Number(verse),
      ...wholeExplanation(note),
      answerEn: note.answerEn,
      answerHe: note.answerHe,
    });
  } catch (error) {
    return runErrorResponse(c, error);
  }
});

// Self-tracked LLM usage (totals + per-producer + recent calls). `byRef` is
// folded to one row per perek, so the Usage page's page tab reads as cost per
// chapter instead of one row per verse or note.
app.get('/api/usage', async (c) => {
  const ledger = await readUsage(c.env.CACHE);
  return c.json({ ...ledger, summary: foldByChapter(ledger.summary) });
});

// This week's parsha: how much of it is pre-warmed, and what each perek cost.
// Per-perek cost is what the cached pieces report in their own cost stamps
// (the same numbers the inspector shows), so it holds for work done before the
// ledger folded by chapter. `parshaWide` is the ledger's spend on the whole-
// parsha map and close readings, which belong to no single perek.
app.get('/api/parsha-warm', async (c) => {
  const status = await warmStatus(c.env);
  if (!status) return c.json({ error: 'No addressable parsha' }, 502);
  const { book } = status.parsha;
  const chapters = [];
  for (let ch = status.parsha.startChapter; ch <= status.parsha.endChapter; ch++) {
    const { totals } = await chapterRuns(c.env.CACHE, book, String(ch));
    chapters.push({
      chapter: ch,
      pieces: totals.count,
      cached: totals.cached,
      costUsd: totals.cost,
    });
  }
  const ledger = await readUsage(c.env.CACHE);
  const parshaWide = ledger.summary.byRef[status.parsha.ref]?.costUsd ?? 0;
  const costUsd = chapters.reduce((sum, ch) => sum + ch.costUsd, 0) + parshaWide;
  return c.json({ ...status, chapters, parshaWideCostUsd: parshaWide, costUsd });
});

// Inspector: what's cached for a chapter + each piece's cost/time. Enumerates
// the producers' deterministic keys (the cache is the index) — the two
// chapter-level pieces by exact key, the per-instance ones by KV prefix list —
// and reads the telemetry off each StoredArtifact envelope. Read-only.
app.get('/api/chapter-runs/:book/:chapter', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter)) return c.json({ error: `Bad chapter: ${chapter}` }, 400);
  const lang = parseLang(c.req.query('lang'));
  return c.json(await chapterRuns(c.env.CACHE, book, chapter, lang));
});

// GET /api/run-tree/:book/:chapter/:id[?inst=…&lang=…] — the build PROVENANCE of
// ONE piece as its forward dependency DAG, derived by core buildRunTree over the
// tanach producer registry and draped with the root's cached telemetry. The same
// shape talmud's /api/run-tree returns, so both feed the shared @corpus/ui DAG.
// Read-only; a piece with nothing cached reports cached:false. `inst` is the raw
// instance tail (verse / range) for a per-instance piece.
app.get('/api/run-tree/:book/:chapter/:id', async (c) => {
  const book = c.req.param('book');
  const chapter = c.req.param('chapter');
  const id = c.req.param('id');
  if (!isBook(book)) return c.json({ error: `Unknown book: ${book}` }, 400);
  if (!/^\d+$/.test(chapter)) return c.json({ error: `Bad chapter: ${chapter}` }, 400);
  const inst = c.req.query('inst') ?? null;
  const lang = parseLang(c.req.query('lang'));
  const tree = await chapterRunTree(c.env.CACHE, book, chapter, id, inst, lang);
  if (!tree) return c.json({ error: `Unknown producer: ${id}` }, 404);
  return c.json(tree);
});

/**
 * Code-mode MCP server (Streamable HTTP) at /mcp — the shared
 * @corpus/core/mcp/code-mode, the same server talmud.dev mounts. Two tools,
 * `search` (over mcp-openapi.ts) and `execute` (LLM-written code in an
 * isolated sandbox, env.LOADER, whose only outside access is the request
 * bridge that re-enters this Hono app in-process for /api/* paths). Open and
 * read-only: every route here is a GET. Routes generate inline, so the bridge
 * keeps a call alive past the sandbox budget (waitUntil) — a piece that
 * outlives the model's patience still lands in cache for the retry.
 */
app.all('/mcp', async (c) => {
  if (!c.env.LOADER) {
    return c.json({ error: 'MCP unavailable: worker_loaders LOADER binding not configured' }, 503);
  }
  const calls = mcpCallLog(TANACH_OPENAPI);
  return serveCodeModeMcp(c, {
    loader: c.env.LOADER,
    spec: TANACH_OPENAPI,
    name: 'tanach',
    calls,
    onEvent: (ev) => {
      c.executionCtx.waitUntil(recordMcpEvent(c.env.SURFACE, c.req.raw, ev));
      c.executionCtx.waitUntil(recordStudyTool(c.env.BILLING_DB, 'tanach', ev));
    },
    request: apiRequestBridge({
      app,
      env: c.env,
      calls,
      waitUntil: (p) => c.executionCtx.waitUntil(p),
    }),
  });
});

// An old chapter link (/?book=Genesis&chapter=1) moves for good to its current
// address (/chapter/Genesis/1), so link previews and search engines learn it.
// A bare visit to "/" jumps straight to this week's parsha before the client
// renders, so readers never see a blank Genesis 1 screen first.
app.get('/', async (c) => {
  const url = new URL(c.req.url);
  const moved = legacyPath(url);
  if (moved) return c.redirect(moved, 301);
  if (c.env.CACHE) {
    const timeZone = visitorTimeZone(c.req.raw);
    const israel = c.req.query('loc') === 'israel' || timeZone === 'Asia/Jerusalem';
    const parsha = await currentParsha(c.env.CACHE, {
      israel,
      timeZone,
      waitUntil: (promise) => c.executionCtx.waitUntil(promise),
    }).catch(() => null);
    if (parsha) {
      url.pathname = chapterHref(parsha.book, parsha.chapter);
      if (parsha.startVerse > 1 && !url.searchParams.has('v')) {
        url.searchParams.set('v', String(parsha.startVerse));
      }
      c.header('Cache-Control', 'no-store');
      return c.redirect(`${url.pathname}${url.search}`, 302);
    }
  }
  return c.env.ASSETS.fetch(c.req.raw);
});

// Everything else: serve the built SPA (static assets + index.html fallback).
app.get('*', (c) => c.env.ASSETS.fetch(c.req.raw));

// The Hono app, named, for tests (app.request(...)). The runtime entry is the
// default export below.
export { app };

// fetch (the Hono app) + scheduled (the warm-cron that keeps this week's
// parsha's chapter enrichments hot — see warm-cron.ts).
export default {
  fetch: (req: Request, env: Env, ctx: ExecutionContext) =>
    releaseResponse(req, env) ?? app.fetch(req, withStaging(env), ctx),
  scheduled: (_controller: ScheduledController, env: Env, ctx: ExecutionContext) => {
    ctx.waitUntil(
      reconcileBilling(env).catch(() => console.warn('[billing] reconciliation unavailable')),
    );
    ctx.waitUntil(runTanachWarm(env, ctx));
  },
};
