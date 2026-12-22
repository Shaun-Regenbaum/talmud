/**
 * Build the complete 20-shiur (+ Berakhot 33a baseline) demo.talmud.dev catalog
 * with pre-calculated alignments AND tiered contextual anchors for every item.
 *
 * Writes:
 *   packages/talmud/demo/public/data/catalog.json
 *   packages/talmud/demo/public/data/items/<slug>.json
 *
 * Uses:
 *   - Cached tracks from ~/data/follow-along/demo/cache when available
 *   - Fast Cloudflare Edge Clef-2 (~212ms/call) for any remaining shiurim
 *   - Gemini 2.5 Flash (direct via GEMINI_API_KEY) to generate tiered contextual
 *     anchors (essential >= 0.80, balanced >= 0.58, aggressive >= 0.35) for all 20 items!
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  flattenPieces,
  pickV3Version,
  SEFARIA_API_BASE,
  type SefariaV3Response,
} from '@corpus/core/sefaria/client';
import { runAsyncAlignment } from '../src/align/pipeline.ts';
import { applyHighlightLayers } from '../src/align/postprocess.ts';
import { BENCHMARK_CORPUS, type BenchmarkShiur, type CorpusBucket } from '../src/bench/corpus.ts';
import { scoreTrack } from '../src/bench/metrics.ts';
import { loadSefariaRefs } from '../src/loaders/sefaria.ts';
import { discoverSefariaSources } from '../src/loaders/sefaria-search.ts';
import { buildSourceIndex } from '../src/text/chunk.ts';
import { stripHtml } from '../src/text/normalize.ts';
import type {
  AnchorOpportunityKind,
  SourceDocument,
  TimedTranscript,
  TrackClause,
} from '../src/types.ts';

function resolveDataDir(): string {
  if (process.env.FOLLOW_ALONG_DATA_DIR) return process.env.FOLLOW_ALONG_DATA_DIR;
  if (existsSync('/Users/shaunie/data')) return '/Users/shaunie/data/follow-along';
  return path.join(os.homedir(), 'data', 'follow-along');
}

const EDGE_URL = (
  process.env.CLOUDFLARE_EDGE_URL ?? 'https://follow-along-edge.402.workers.dev'
).replace(/\/$/, '');
const GEMINI_KEY = process.env.GEMINI_API_KEY ?? '';

export interface AnchorSourceExcerpt {
  ref: string;
  he?: string;
  en?: string;
  url: string;
}

export interface DemoContextualAnchor {
  id: string;
  clauseId: number;
  audioStart: number;
  audioEnd: number;
  kind: AnchorOpportunityKind;
  /** 0.35..0.98 — drives Quiet (>=0.80), Balanced (>=0.58), and Aggressive (>=0.35) sensitivity! */
  score: number;
  term: string;
  title: string;
  body: string;
  whyHere?: string;
  deeperContext?: string;
  sourceExcerpt?: AnchorSourceExcerpt;
  docId?: string;
  segmentId?: string;
  ref?: string;
  quote?: string;
  charRange?: [number, number] | null;
}

export interface DemoCatalogSummary {
  slug: string;
  title: string;
  speaker: string;
  bucket: CorpusBucket;
  layoutStyle: 'tzurat-hadaf' | 'mikraot-gedolot' | 'tanach-scroll';
  tractate?: string;
  pages?: string[];
  sourceMode: 'given' | 'search-first';
  audioUrl: string;
  fullDurationSec: number;
  clipStartSec: number;
  clipEndSec: number;
  trackedDurationSec: number;
  matchedRate: number;
  clauseCount: number;
  anchorCounts: { quiet: number; balanced: number; aggressive: number };
  refs: string[];
}

export interface DemoItemPayload extends DemoCatalogSummary {
  documents: SourceDocument[];
  clauses: Array<{
    id: number;
    raw: string;
    kind: TrackClause['kind'];
    action: TrackClause['action'];
    audioStart: number;
    audioEnd: number;
    highlight: TrackClause['highlight'];
    match: {
      docId: string;
      segmentId: string;
      ref: string;
      quote: string;
      charRange: [number, number] | null;
      confidence: number;
    } | null;
  }>;
  anchors: DemoContextualAnchor[];
}

function parseTractatePages(shiur: BenchmarkShiur): { tractate?: string; pages?: string[] } {
  if (shiur.bucket !== 'gemara-daf' || shiur.knownRefs.length === 0) return {};
  const m = /^(.+?)\s+(\d+[ab])$/.exec(shiur.knownRefs[0].trim());
  if (!m) return {};
  const tractate = m[1].trim();
  const pages = shiur.knownRefs
    .map((r) => {
      const pm = /^.+?\s+(\d+[ab])$/.exec(r.trim());
      return pm ? pm[1] : null;
    })
    .filter((x): x is string => Boolean(x));
  return { tractate, pages };
}

function layoutStyleFor(shiur: BenchmarkShiur): DemoCatalogSummary['layoutStyle'] {
  if (shiur.bucket === 'gemara-daf') return 'tzurat-hadaf';
  if (shiur.bucket === 'structured-text' && shiur.includeRashi) return 'mikraot-gedolot';
  return 'tanach-scroll';
}

function extractJson(raw: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  if (fenced) return fenced[1].trim();
  const s = raw.indexOf('{');
  const e = raw.lastIndexOf('}');
  return s >= 0 && e > s ? raw.slice(s, e + 1) : raw.trim();
}

/** Fetch a real, verified primary-source excerpt from Sefaria's live v3 API. Never invents text. */
const sefariaExcerptCache = new Map<string, AnchorSourceExcerpt | null>();

async function fetchVerifiedSefariaExcerpt(ref: string): Promise<AnchorSourceExcerpt | null> {
  const clean = ref.trim();
  if (!clean) return null;
  if (sefariaExcerptCache.has(clean)) return sefariaExcerptCache.get(clean) ?? null;
  try {
    const url = `${SEFARIA_API_BASE}/v3/texts/${encodeURIComponent(clean)}?version=hebrew&version=english&return_format=text_only`;
    const resp = await fetch(url);
    if (!resp.ok) {
      sefariaExcerptCache.set(clean, null);
      return null;
    }
    const data = (await resp.json()) as SefariaV3Response & { ref?: string; error?: string };
    if (data.error) {
      sefariaExcerptCache.set(clean, null);
      return null;
    }
    const hePieces = flattenPieces(pickV3Version(data.versions ?? [], 'he'))
      .map(stripHtml)
      .filter(Boolean);
    const enPieces = flattenPieces(pickV3Version(data.versions ?? [], 'en'))
      .map(stripHtml)
      .filter(Boolean);
    if (hePieces.length === 0 && enPieces.length === 0) {
      sefariaExcerptCache.set(clean, null);
      return null;
    }
    const canonical = data.ref || clean;
    const heRaw = hePieces[0] ?? '';
    const enRaw = enPieces[0] ?? '';
    const clipText = (t: string, max: number) =>
      t.length <= max ? t : `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
    const excerpt: AnchorSourceExcerpt = {
      ref: canonical,
      he: heRaw ? clipText(heRaw, 220) : undefined,
      en: enRaw ? clipText(enRaw, 280) : undefined,
      url: `https://www.sefaria.org/${encodeURIComponent(canonical.replace(/\s+/g, '_'))}`,
    };
    sefariaExcerptCache.set(clean, excerpt);
    return excerpt;
  } catch {
    sefariaExcerptCache.set(clean, null);
    return null;
  }
}

/**
 * Generate 10–14 deeply researched, tiered contextual study notes across a shiur's tracked
 * clauses using Gemini + live Sefaria verification so Async mode brings in real, helpful
 * extra context (why it matters here, the underlying dispute/background, and verified Sefaria
 * primary text excerpts whenever an outside source is cited).
 */
async function generateTieredAnchors(
  shiur: BenchmarkShiur,
  clauses: TrackClause[],
  docs: SourceDocument[],
): Promise<DemoContextualAnchor[]> {
  if (!GEMINI_KEY || clauses.length === 0) return [];

  const compact = clauses.map((c) => ({
    id: c.id,
    t: Math.round(c.audioStart),
    spoken: (c.cleaned ?? c.raw).slice(0, 260),
    ref: c.match?.ref ?? null,
    quote: c.match?.quote?.slice(0, 80) ?? null,
  }));

  const sourceDigest = docs
    .slice(0, 6)
    .map((d) => {
      const sample = d.segments
        .slice(0, 6)
        .map(
          (s) =>
            `${s.ref}: ${s.text.slice(0, 80)}${s.altText ? ` (${s.altText.slice(0, 100)})` : ''}`,
        )
        .join(' | ');
      return `${d.title}: ${sample}`;
    })
    .join('\n');

  const prompt = [
    'You are a Talmud and Jewish studies researcher writing rich, well-researched contextual study notes for an Async Torah audio reader.',
    'Given the timed clauses of a shiur and its source texts, return 10 to 13 genuinely insightful study notes spread across the recording.',
    'Every note MUST be historically and textually accurate — NEVER invent a citation, verse, biography, or halachic ruling.',
    'Write in crisp, plain English that a smart reader outside yeshiva understands on the first read (use Hebrew letters for Hebrew terms when natural).',
    '',
    'For EACH note, provide:',
    '  - `clauseId`: the clause ID where this topic comes up',
    '  - `kind`: one of "concept", "term", "person", "outside_source", "legal_rule", "story_background"',
    '  - `score`: importance from 0.36 to 0.96 so the reader can tune note density:',
    '      * 3–4 essential notes (0.82–0.96): core legal dispute, key unfamiliar Aramaic/Hebrew term, or major outside source',
    '      * 4–5 balanced notes (0.60–0.79): helpful conceptual distinction, key sage/commentator, or clarifying nuance',
    '      * 3–4 deeper notes (0.36–0.57): secondary terminology, subtle callback, or extra historical context',
    '  - `term`: the specific Hebrew/Aramaic term, name, or concept being anchored',
    '  - `title`: clear, descriptive title (<= 7 words)',
    '  - `body`: 2–3 substantive plain-English sentences (~35–60 words) that truly teach the concept, rule, or figure. For a sage/commentator, explain what they are known for and their actual approach — not just birth/death dates!',
    '  - `whyHere`: 1–2 crisp sentences explaining specifically WHY the speaker brings this up right at this point in the shiur and how it connects to the passage on screen.',
    '  - `deeperContext`: 1–2 crisp sentences bringing in genuinely useful EXTRA context — who argues with whom and why, the practical halachic difference, historical/textual background, or how the parallel Gemara resolves the issue.',
    '  - `lookupRef`: optional canonical English Sefaria reference (e.g. "Berakhot 61b:1", "Bava Batra 10a:5", "Song of Songs 1:4", "Shulchan Arukh, Orach Chayim 52:1", "Mishneh Torah, Gifts to the Poor 10:7", "Rashi on Genesis 18:1:1", "Tosafot on Shabbat 2a:1", "Kitzur Shulchan Arukh 34:1") ONLY when a specific classical text on Sefaria directly illustrates this note. Omit or leave null if unsure of the exact ref.',
    '',
    'Return ONLY JSON: {"anchors":[{"clauseId":number,"kind":string,"score":number,"term":string,"title":string,"body":string,"whyHere":string,"deeperContext":string,"lookupRef":string|null}]}.',
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${GEMINI_KEY}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `${prompt}\n\nTitle: ${shiur.title}\nSpeaker: ${shiur.speaker ?? 'Unknown'}\nLoaded Sources:\n${sourceDigest}\n\nTimed Clauses:\n${JSON.stringify(compact)}`,
            },
          ],
        },
      ],
    }),
  });

  if (!resp.ok) {
    console.warn(`  [anchors] Gemini HTTP ${resp.status} for ${shiur.slug}`);
    return [];
  }
  const data = (await resp.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  if (!rawText) return [];

  let parsed: {
    anchors?: Array<{
      clauseId: number;
      kind: string;
      score: number;
      term: string;
      title: string;
      body: string;
      whyHere?: string;
      deeperContext?: string;
      lookupRef?: string | null;
    }>;
  };
  try {
    parsed = JSON.parse(extractJson(rawText));
  } catch {
    return [];
  }

  const validKinds = new Set<AnchorOpportunityKind>([
    'concept',
    'term',
    'person',
    'outside_source',
    'legal_rule',
    'story_background',
  ]);
  const byId = new Map<number, TrackClause>(clauses.map((c) => [c.id, c]));
  const seenClause = new Set<number>();
  const rawList = (parsed.anchors ?? []).filter((a) => {
    const cl = byId.get(a.clauseId);
    if (!cl || seenClause.has(cl.id)) return false;
    seenClause.add(cl.id);
    return Boolean(String(a.title ?? '').trim() && String(a.body ?? '').trim());
  });

  // Verify every suggested Sefaria lookupRef in parallel so attached excerpts are 100% real text
  const out = await Promise.all(
    rawList.map(async (a): Promise<DemoContextualAnchor> => {
      const cl = byId.get(a.clauseId)!;
      const kind: AnchorOpportunityKind = validKinds.has(a.kind as AnchorOpportunityKind)
        ? (a.kind as AnchorOpportunityKind)
        : 'concept';
      const score = Number(Math.max(0.36, Math.min(0.98, Number(a.score) || 0.65)).toFixed(2));
      const title = String(a.title ?? '').trim();
      const body = String(a.body ?? '').trim();
      const term = String(a.term ?? title).trim();
      const whyHere = String(a.whyHere ?? '').trim() || undefined;
      const deeperContext = String(a.deeperContext ?? '').trim() || undefined;
      const lookupRef = typeof a.lookupRef === 'string' ? a.lookupRef.trim() : '';
      const sourceExcerpt = lookupRef
        ? ((await fetchVerifiedSefariaExcerpt(lookupRef)) ?? undefined)
        : undefined;

      return {
        id: `anc-${shiur.slug}-${cl.id}`,
        clauseId: cl.id,
        audioStart: Number(cl.audioStart.toFixed(2)),
        audioEnd: Number(cl.audioEnd.toFixed(2)),
        kind,
        score,
        term,
        title,
        body,
        whyHere,
        deeperContext,
        sourceExcerpt,
        docId: cl.match?.docId,
        segmentId: cl.match?.segmentId,
        ref: cl.match?.ref,
        quote: cl.match?.quote?.slice(0, 90),
        charRange: cl.match?.charRange ?? null,
      };
    }),
  );

  out.sort((a, b) => a.audioStart - b.audioStart);
  return out;
}

async function buildOneShiur(
  shiur: BenchmarkShiur,
  dataDir: string,
  cacheDir: string,
  outItemsDir: string,
): Promise<DemoCatalogSummary | null> {
  const transcriptPath = path.join(dataDir, 'sofer', `${shiur.slug}.json`);
  if (!existsSync(transcriptPath)) {
    console.warn(`[skip] No Sofer transcript for ${shiur.slug}`);
    return null;
  }

  const saved = JSON.parse(readFileSync(transcriptPath, 'utf8')) as {
    transcript: TimedTranscript;
  };
  const clipStartSec = shiur.clipStartSec ?? 0;
  const activeTranscript: TimedTranscript =
    clipStartSec > 0
      ? (() => {
          const slicedWords = (saved.transcript.words ?? []).filter(
            (w) => w.start >= clipStartSec - 0.2,
          );
          return {
            ...saved.transcript,
            words: slicedWords,
            text: slicedWords.map((w) => w.text).join(' '),
          };
        })()
      : saved.transcript;

  const useSearch = shiur.knownRefs.length === 0;
  const upgraded = Boolean(
    clipStartSec > 0 || shiur.includeTosafot || shiur.includeBartenura || useSearch,
  );
  const cacheTag = upgraded ? '.v3' : '';

  // 1. Load or discover source documents (cached in ~/data/follow-along/demo/cache)
  const docsCachePath = path.join(cacheDir, `${shiur.slug}${cacheTag}.docs.json`);
  let docs: SourceDocument[];
  let discoveredRefs: string[] = [];
  if (existsSync(docsCachePath)) {
    const c = JSON.parse(readFileSync(docsCachePath, 'utf8')) as {
      documents: SourceDocument[];
      discoveredRefs?: string[];
    };
    docs = c.documents;
    discoveredRefs = c.discoveredRefs ?? [];
  } else if (useSearch) {
    console.log(`  [${shiur.slug}] Discovering primary Sefaria sources...`);
    const disc = await discoverSefariaSources(activeTranscript.text, {
      titleHint: shiur.title,
      geminiApiKey: GEMINI_KEY || undefined,
      maxDocs: 5,
      maxSegmentsPerDoc: 25,
      includeRashi: false,
    });
    docs = disc.documents;
    discoveredRefs = disc.documents.map((d) => d.title);
    writeFileSync(docsCachePath, JSON.stringify({ documents: docs, discoveredRefs }, null, 2));
  } else {
    console.log(`  [${shiur.slug}] Loading Sefaria refs: ${shiur.knownRefs.join(', ')}`);
    docs = await loadSefariaRefs(shiur.knownRefs, {
      includeRashi: Boolean(shiur.includeRashi),
      includeTosafot: Boolean(shiur.includeTosafot),
      includeBartenura: Boolean(shiur.includeBartenura),
    });
    writeFileSync(docsCachePath, JSON.stringify({ documents: docs }, null, 2));
  }

  if (!docs.length) {
    console.warn(`[skip] No docs for ${shiur.slug}`);
    return null;
  }

  const index = buildSourceIndex(docs);

  // 2. Reuse best existing cached track (prefer jev / frontier / clef-2), or run fast Edge Clef-2
  const cachedTrackCandidates = upgraded
    ? [path.join(cacheDir, `${shiur.slug}.v3.edge-clef-2.json`)]
    : [
        path.join(cacheDir, `${shiur.slug}.jev.json`),
        path.join(cacheDir, `${shiur.slug}.clef-2.json`),
        path.join(cacheDir, `${shiur.slug}.edge-clef-2.json`),
        path.join(cacheDir, `${shiur.slug}.frontier.json`),
      ];
  let clauses: TrackClause[] | null = null;
  for (const p of cachedTrackCandidates) {
    if (existsSync(p)) {
      const parsed = JSON.parse(readFileSync(p, 'utf8')) as {
        output?: { clauses?: TrackClause[] };
      };
      if (parsed.output?.clauses?.length) {
        clauses = parsed.output.clauses;
        console.log(
          `  [${shiur.slug}] Reused cached track (${path.basename(p)}, ${clauses.length} clauses)`,
        );
        break;
      }
    }
  }

  if (!clauses) {
    console.log(
      `  [${shiur.slug}] Aligning with Cloudflare Edge Clef-2${clipStartSec > 0 ? ` (from ${clipStartSec}s)` : ''}...`,
    );
    const output = await runAsyncAlignment(
      { CLOUDFLARE_EDGE_URL: EDGE_URL },
      {
        documents: docs,
        transcript: activeTranscript,
        audioUrl: shiur.audioUrl,
        matcher: 'edge-clef-2',
        maxClauses: 65,
        smartNotes: false,
      },
    );
    clauses = output.clauses;
    const metrics = scoreTrack(output, index);
    writeFileSync(
      path.join(cacheDir, `${shiur.slug}${cacheTag}.edge-clef-2.json`),
      JSON.stringify({ id: 'edge-clef-2', output, metrics }, null, 2),
    );
    console.log(
      `  [${shiur.slug}] Built alignment: ${metrics.matchedCount}/${metrics.clauseCount} (${Math.round(metrics.matchedRate * 100)}%)`,
    );
  }

  const layeredClauses = applyHighlightLayers(clauses);

  // 3. Load or generate deeply researched tiered contextual notes for ALL 20 shiurim!
  const anchorsCachePath = path.join(cacheDir, `${shiur.slug}.anchors-v4-researched.json`);
  let anchors: DemoContextualAnchor[];
  if (existsSync(anchorsCachePath)) {
    anchors = JSON.parse(readFileSync(anchorsCachePath, 'utf8')) as DemoContextualAnchor[];
  } else {
    anchors = [];
  }
  if (anchors.length === 0) {
    console.log(`  [${shiur.slug}] Generating tiered contextual anchors...`);
    anchors = await generateTieredAnchors(shiur, layeredClauses, docs);
    if (anchors.length > 0) {
      writeFileSync(anchorsCachePath, JSON.stringify(anchors, null, 2));
    }
    console.log(`  [${shiur.slug}] Generated ${anchors.length} contextual anchors`);
  }

  const matchedCount = layeredClauses.filter((c) => Boolean(c.match)).length;
  const matchedRate = Number((matchedCount / Math.max(1, layeredClauses.length)).toFixed(3));
  const clipEndSec = layeredClauses.length
    ? Math.round(layeredClauses[layeredClauses.length - 1].audioEnd)
    : clipStartSec;
  const trackedDurationSec = Math.max(0, clipEndSec - clipStartSec);
  const fullDurationSec = Math.round(saved.transcript.duration ?? clipEndSec);
  const { tractate, pages } = parseTractatePages(shiur);

  const summary: DemoCatalogSummary = {
    slug: shiur.slug,
    title: shiur.title,
    speaker: shiur.speaker ?? '',
    bucket: shiur.bucket,
    layoutStyle: layoutStyleFor(shiur),
    tractate,
    pages,
    sourceMode: useSearch ? 'search-first' : 'given',
    audioUrl: shiur.audioUrl,
    fullDurationSec,
    clipStartSec,
    clipEndSec,
    trackedDurationSec,
    matchedRate,
    clauseCount: layeredClauses.length,
    anchorCounts: {
      quiet: anchors.filter((a) => a.score >= 0.8).length,
      balanced: anchors.filter((a) => a.score >= 0.58).length,
      aggressive: anchors.length,
    },
    refs: useSearch ? discoveredRefs : shiur.knownRefs,
  };

  const payload: DemoItemPayload = {
    ...summary,
    documents: docs.map((d) => ({
      ...d,
      segments: d.segments.map((s) => ({
        id: s.id,
        order: s.order,
        ref: s.ref,
        text: s.text,
        altText: s.altText ? s.altText.slice(0, 320) : undefined,
        role: s.role,
      })),
    })),
    clauses: layeredClauses.map((c) => ({
      id: c.id,
      raw: c.raw.replace(/\\"/g, '"'),
      kind: c.kind,
      action: c.action,
      audioStart: Number(c.audioStart.toFixed(2)),
      audioEnd: Number(c.audioEnd.toFixed(2)),
      highlight: c.highlight,
      match: c.match
        ? {
            docId: c.match.docId,
            segmentId: c.match.segmentId,
            ref: c.match.ref,
            quote: c.match.quote.slice(0, 90),
            charRange: c.match.charRange,
            confidence: c.match.confidence,
          }
        : null,
    })),
    anchors,
  };

  writeFileSync(path.join(outItemsDir, `${shiur.slug}.json`), JSON.stringify(payload));
  return summary;
}

async function main() {
  const dataDir = resolveDataDir();
  const cacheDir = path.join(dataDir, 'demo', 'cache');
  const outRoot = path.resolve(process.cwd(), 'packages/talmud/demo/public/data');
  const outItemsDir = path.join(outRoot, 'items');
  mkdirSync(cacheDir, { recursive: true });
  mkdirSync(outItemsDir, { recursive: true });

  const soferShiurim = BENCHMARK_CORPUS.filter((s) => Boolean(s.soferId));
  console.log(
    `Building complete 20-shiur demo catalog (${soferShiurim.length} Sofer recordings)...`,
  );

  // Process in parallel batches of 4 for fast completion
  const summaries: DemoCatalogSummary[] = [];
  const batchSize = 4;
  for (let i = 0; i < soferShiurim.length; i += batchSize) {
    const batch = soferShiurim.slice(i, i + batchSize);
    const res = await Promise.all(
      batch.map((s) => buildOneShiur(s, dataDir, cacheDir, outItemsDir)),
    );
    for (const item of res) {
      if (item) summaries.push(item);
    }
  }

  const catalog = {
    generatedAt: new Date().toISOString(),
    edgeUrl: EDGE_URL,
    totalItems: summaries.length,
    items: summaries,
  };
  writeFileSync(path.join(outRoot, 'catalog.json'), JSON.stringify(catalog, null, 2));
  console.log(`\nWrote catalog.json (${summaries.length} shiurim) -> ${outRoot}`);
  for (const s of summaries) {
    console.log(
      `  ${s.slug.padEnd(36)} | ${s.layoutStyle.padEnd(15)} | match=${Math.round(s.matchedRate * 100)}% | anchors Q/B/A=${s.anchorCounts.quiet}/${s.anchorCounts.balanced}/${s.anchorCounts.aggressive}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
