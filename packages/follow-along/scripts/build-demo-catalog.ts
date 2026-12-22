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
import { runAsyncAlignment } from '../src/align/pipeline.ts';
import { applyHighlightLayers } from '../src/align/postprocess.ts';
import { BENCHMARK_CORPUS, type BenchmarkShiur, type CorpusBucket } from '../src/bench/corpus.ts';
import { scoreTrack } from '../src/bench/metrics.ts';
import { loadSefariaRefs } from '../src/loaders/sefaria.ts';
import { discoverSefariaSources } from '../src/loaders/sefaria-search.ts';
import { buildSourceIndex } from '../src/text/chunk.ts';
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

/**
 * Generate 10–14 tiered contextual anchors across a shiur's tracked clauses using
 * Gemini 2.5 Flash so Quiet / Balanced / Aggressive sensitivity levels each reveal
 * distinct, accurate, non-fabricated contextual anchors on every single recording!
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
    spoken: (c.cleaned ?? c.raw).slice(0, 220),
    ref: c.match?.ref ?? null,
    quote: c.match?.quote?.slice(0, 70) ?? null,
  }));

  const prompt = [
    'You are building contextual study anchors for a live audio-to-text Torah study reader.',
    'Given the timed clauses of a shiur and its source texts, return 10 to 14 genuine anchor spots spread across the recording.',
    'Every anchor MUST be directly grounded in the spoken words or quoted source text — never invent facts, citations, or historical claims.',
    'Assign each anchor an importance `score` from 0.36 to 0.96 so the reader can adjust anchor aggressiveness:',
    '  - 3–4 anchors with score 0.82–0.96 (essential: core legal dispute, key unfamiliar Aramaic/Hebrew term, or major outside source)',
    '  - 4–5 anchors with score 0.60–0.79 (balanced: helpful conceptual distinction, named sage/commentator, or clarifying nuance)',
    '  - 3–5 anchors with score 0.36–0.57 (aggressive: secondary terminology, minor callback, or background detail)',
    'Allowed kinds: "concept", "term", "person", "outside_source", "legal_rule", "story_background".',
    'Keep `title` <= 6 words and `body` <= 30 words in crisp, plain English. Write Hebrew terms in Hebrew letters when natural.',
    'Return ONLY JSON: {"anchors":[{"clauseId":number,"kind":string,"score":number,"term":string,"title":string,"body":string}]}.',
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
              text: `${prompt}\n\nTitle: ${shiur.title}\nSources: ${docs.map((d) => d.title).join(', ')}\nClauses:\n${JSON.stringify(compact)}`,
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
  const out: DemoContextualAnchor[] = [];

  for (const a of parsed.anchors ?? []) {
    const cl = byId.get(a.clauseId);
    if (!cl || seenClause.has(cl.id)) continue;
    seenClause.add(cl.id);
    const kind: AnchorOpportunityKind = validKinds.has(a.kind as AnchorOpportunityKind)
      ? (a.kind as AnchorOpportunityKind)
      : 'concept';
    const score = Number(Math.max(0.36, Math.min(0.98, Number(a.score) || 0.65)).toFixed(2));
    const title = String(a.title ?? '').trim();
    const body = String(a.body ?? '').trim();
    const term = String(a.term ?? title).trim();
    if (!title || !body) continue;

    out.push({
      id: `anc-${shiur.slug}-${cl.id}`,
      clauseId: cl.id,
      audioStart: Number(cl.audioStart.toFixed(2)),
      audioEnd: Number(cl.audioEnd.toFixed(2)),
      kind,
      score,
      term,
      title,
      body,
      docId: cl.match?.docId,
      segmentId: cl.match?.segmentId,
      ref: cl.match?.ref,
      quote: cl.match?.quote?.slice(0, 90),
      charRange: cl.match?.charRange ?? null,
    });
  }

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

  // 3. Load or generate tiered contextual anchors for ALL 20 shiurim!
  const anchorsCachePath = path.join(
    cacheDir,
    `${shiur.slug}${upgraded ? '.anchors-v3' : '.anchors-v2'}.json`,
  );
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
