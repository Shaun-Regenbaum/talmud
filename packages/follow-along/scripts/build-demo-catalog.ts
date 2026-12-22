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
import { applyHighlightLayers, postprocessTrack } from '../src/align/postprocess.ts';
import { BENCHMARK_CORPUS, type BenchmarkShiur, type CorpusBucket } from '../src/bench/corpus.ts';
import { scoreTrack } from '../src/bench/metrics.ts';
import { loadSefariaRefs } from '../src/loaders/sefaria.ts';
import { discoverSefariaSources } from '../src/loaders/sefaria-search.ts';
import { buildSourceIndex } from '../src/text/chunk.ts';
import { stripHtml, verifyQuoteInSegment } from '../src/text/normalize.ts';
import type {
  AnchorOpportunityKind,
  SourceDocument,
  SourceIndex,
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

const PRO_MODEL = process.env.FOLLOW_ALONG_PRO_MODEL ?? 'gemini-3.1-pro-preview';

/**
 * Pass 2 (Async Frontier Post-Processing): Send the complete timed clauses and complete
 * loaded source segments to Gemini 3.1 Pro so it can look both backward and forward across
 * the whole shiur to:
 *   1) recover English paraphrases & commentary explanations that fast Pass 1 missed,
 *   2) fix premature jumps or wrong main-vs-Rashi/Tosafot attributions,
 *   3) lock onto exact verbatim Hebrew/Aramaic quotes (deterministically verified via
 *      `verifyQuoteInSegment` — never accepts a hallucinated quote!).
 */
async function refineAlignmentWithPro(
  shiur: BenchmarkShiur,
  clauses: TrackClause[],
  docs: SourceDocument[],
  index: SourceIndex,
): Promise<TrackClause[]> {
  if (!GEMINI_KEY || clauses.length === 0) return clauses;

  const segList = docs.flatMap((d) =>
    d.segments.map((s) => ({
      id: s.id,
      role: s.role,
      he: s.text.slice(0, 260),
      en: s.altText ? s.altText.slice(0, 220) : undefined,
    })),
  );

  const clauseList = clauses.map((c) => ({
    id: c.id,
    t: Math.round(c.audioStart),
    raw: (c.cleaned ?? c.raw).slice(0, 240),
    curSeg: c.match?.segmentId ?? null,
    curQuote: c.match?.quote?.slice(0, 65) ?? null,
  }));

  const prompt = [
    'You are performing a careful, full-context async post-processing pass on an audio-to-text alignment of a Torah shiur.',
    'You can see ALL timed spoken clauses (past and future) alongside ALL loaded source segments (`segments`, with Hebrew `he` and English `en`).',
    '',
    "For EVERY clause in `clauses`, decide the true `segmentId` (must match an exact `id` from `segments`, or null if genuinely off-page/unrelated) and an exact verbatim `quote` copied directly from that segment's `he` text (4–14 words that best match what the speaker is reading, translating, or explaining right then).",
    '',
    'Rules:',
    '1. Recover missed matches: when the speaker translates, explains, or discusses a passage in English (even without quoting Hebrew verbatim), match it to the exact `segmentId` and `quote` they are explaining.',
    '2. Fix wrong jumps: if `curSeg` jumped to a random distant segment on one stray word, fix it using the surrounding clauses.',
    '3. Commentary awareness: if the speaker says "Rashi says", "Tosafot asks", or "Bartenura explains", match the matching commentary segment when loaded.',
    '4. Precision over recall: if the speaker is telling an unrelated anecdote, giving a general intro, or citing an outside tractate not in `segments`, set `segmentId: null` and `quote: null`.',
    "5. NEVER invent a segmentId or quote. Every `quote` must be an exact substring of that segment's `he` text.",
    '',
    'Return ONLY JSON: {"updates":[{"id":number,"segmentId":string|null,"quote":string|null,"kind":"reading"|"translation"|"paraphrase"|"commentary"|"unrelated"}]}',
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${PRO_MODEL}:generateContent?key=${GEMINI_KEY}`;
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `${prompt}\n\nTitle: ${shiur.title}\nSegments:\n${JSON.stringify(segList)}\n\nClauses:\n${JSON.stringify(clauseList)}`,
              },
            ],
          },
        ],
      }),
    });
    if (!resp.ok) {
      console.warn(`  [pro-refine] HTTP ${resp.status} for ${shiur.slug}`);
      return clauses;
    }
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    if (!rawText) return clauses;

    const parsed = JSON.parse(extractJson(rawText)) as {
      updates?: Array<{
        id: number;
        segmentId: string | null;
        quote?: string | null;
        kind?: TrackClause['kind'];
      }>;
    };
    const byId = new Map((parsed.updates ?? []).map((u) => [u.id, u]));

    const refined: TrackClause[] = clauses.map((c) => {
      const upd = byId.get(c.id);
      if (!upd) return c;
      if (!upd.segmentId) {
        return {
          ...c,
          kind: upd.kind ?? 'unrelated',
          action: 'clear',
          match: null,
          validation: 'no_source',
        };
      }
      const seg = index.segmentById.get(upd.segmentId);
      if (!seg) return c;

      const rawQuote = (upd.quote ?? '').trim();
      const verified = rawQuote ? verifyQuoteInSegment(seg.text, rawQuote) : null;
      if (verified) {
        return {
          ...c,
          kind: upd.kind ?? c.kind,
          action: c.match?.segmentId === seg.id ? 'stay' : 'advance',
          validation: verified.status,
          match: {
            docId: seg.docId,
            segmentId: seg.id,
            ref: seg.ref,
            role: seg.role,
            quote: verified.quote,
            wordRange: verified.wordRange,
            charRange: verified.charRange,
            confidence: 0.92,
            reason: `pro-refined (${PRO_MODEL})`,
          },
        };
      }

      const fallbackEnd = Math.min(seg.text.length, 90);
      return {
        ...c,
        kind: upd.kind ?? c.kind,
        action: c.match?.segmentId === seg.id ? 'stay' : 'advance',
        validation: 'segment_only',
        match: {
          docId: seg.docId,
          segmentId: seg.id,
          ref: seg.ref,
          role: seg.role,
          quote: seg.text.slice(0, fallbackEnd),
          wordRange: null,
          charRange: [0, fallbackEnd],
          confidence: 0.82,
          reason: `pro-refined segment (${PRO_MODEL})`,
        },
      };
    });

    return postprocessTrack(refined, index);
  } catch (err) {
    console.warn(
      `  [pro-refine] error for ${shiur.slug}:`,
      err instanceof Error ? err.message : err,
    );
    return clauses;
  }
}

/**
 * Pass 3 (Chavruta-Quality Study Notes with Gemini 3.1 Pro + Live Sefaria Verification):
 * Writes plain-English, genuinely helpful notes like a great study partner sitting next to
 * you — zero textbook filler, clear side-by-side disputes, real stories when assumed, and
 * verified primary-source excerpts fetched live from Sefaria.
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
    'You are a warm, sharp Torah study partner (chavruta) sitting next to a smart listener who is hearing this shiur for the first time.',
    'Pick 10 to 12 moments where a real listener would actually pause and think: "Wait — what did that Hebrew word mean?", "Wait — what is the dispute here?", or "Wait — what is that story/Gemara the rabbi assumed I know?"',
    '',
    'WRITING STYLE (strictly follow):',
    '- Plain, everyday English. Short sentences. One idea per sentence.',
    '- Concrete before abstract. NEVER write academic or textbook filler like "synthesized rigorous Lithuanian-style analysis", "hermeneutical method positing", or generic Wikipedia birth/death-date bios.',
    '- NEVER use markdown asterisks (*like this*). Write clean plain text, using Hebrew letters when natural.',
    '- For a Hebrew/Aramaic term: give its literal meaning AND what it does in this argument.',
    '- For a dispute (e.g., Beit Shammai vs. Beit Hillel, Rav Huna vs. Rav Pappa): spell out Side A and Side B plainly and state the practical difference.',
    '- For an outside story, verse, or Gemara the rabbi refers to quickly: tell the actual story or rule directly so the listener is never lost.',
    '- For a rabbi or commentator (e.g., Chiddushei HaRim, Vilna Gaon, Rashi, Rambam): explain ONLY their specific idea here and why it is surprising — skip generic bio padding.',
    '- NEVER invent a citation, verse, or ruling. Only use `lookupRef` when you know the exact canonical English Sefaria ref.',
    '',
    'Fields for each note:',
    '  - `clauseId`: clause ID where the listener needs this help',
    '  - `kind`: "concept" | "term" | "person" | "outside_source" | "legal_rule" | "story_background"',
    '  - `score`: importance 0.36..0.96 so the reader can dial notes up or down:',
    '      * 3–4 essential (0.82–0.96): things that will confuse a listener if unexplained',
    '      * 4–5 balanced (0.60–0.79): disputes, key outside sources, or core distinctions',
    '      * 3–4 extra (0.36–0.57): helpful background or secondary terms',
    '  - `term`: the specific Hebrew/Aramaic phrase, name, or concept',
    '  - `title`: crisp, concrete plain-English heading (<= 7 words, e.g., "What Chisuri Mechasra means", "Why she needs a full dinar")',
    '  - `body`: 2–3 short, crystal-clear sentences that immediately unlock the idea on the first read',
    '  - `whyHere`: 1 short sentence linking this note directly to what the speaker just said',
    '  - `deeperContext`: 1–2 short sentences with the practical takeaway, the competing view, or the real-world consequence',
    '  - `lookupRef`: exact canonical Sefaria ref (e.g., "Shabbat 21b:3", "Bava Batra 10a:5", "Berakhot 61b:1", "Shulchan Arukh, Orach Chayim 52:1", "Mishneh Torah, Gifts to the Poor 10:7", "Song of Songs 1:4", "Rashi on Genesis 18:1:1") if a real passage on Sefaria illustrates this note; otherwise null.',
    '',
    'Return ONLY JSON: {"anchors":[{"clauseId":number,"kind":string,"score":number,"term":string,"title":string,"body":string,"whyHere":string,"deeperContext":string,"lookupRef":string|null}]}.',
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${PRO_MODEL}:generateContent?key=${GEMINI_KEY}`;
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

  // 2b. Pass 2 (Async Frontier Refinement with Gemini 3.1 Pro): recover missed paraphrases,
  // fix jumps using full forward+backward context, and verify every verbatim quote!
  const proTrackPath = path.join(cacheDir, `${shiur.slug}.v4-pro.aligned.json`);
  if (existsSync(proTrackPath)) {
    const cachedPro = JSON.parse(readFileSync(proTrackPath, 'utf8')) as {
      clauses?: TrackClause[];
    };
    if (cachedPro.clauses?.length) {
      clauses = cachedPro.clauses;
      console.log(`  [${shiur.slug}] Reused Gemini Pro refined track (${clauses.length} clauses)`);
    }
  } else {
    const beforePct = Math.round(
      (clauses.filter((c) => Boolean(c.match)).length / Math.max(1, clauses.length)) * 100,
    );
    console.log(`  [${shiur.slug}] Running Pass 2 frontier refinement (${PRO_MODEL})...`);
    clauses = await refineAlignmentWithPro(shiur, clauses, docs, index);
    const afterPct = Math.round(
      (clauses.filter((c) => Boolean(c.match)).length / Math.max(1, clauses.length)) * 100,
    );
    writeFileSync(proTrackPath, JSON.stringify({ model: PRO_MODEL, clauses }, null, 2));
    console.log(`  [${shiur.slug}] Pro refinement: ${beforePct}% -> ${afterPct}%`);
  }

  const layeredClauses = applyHighlightLayers(clauses);

  // 3. Pass 3: Generate plain-English Chavruta study notes with Gemini 3.1 Pro + Sefaria verification!
  const anchorsCachePath = path.join(cacheDir, `${shiur.slug}.anchors-v5-pro-chavruta.json`);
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
