/**
 * Search-first source discovery over Sefaria.
 *
 * When a caller passes audio without naming the source texts (e.g. a topical
 * halacha shiur or derasha), this module extracts quoted Hebrew/Aramaic phrases
 * and named references from the transcript, queries Sefaria's search API, ranks
 * the top candidate sections, and loads them into standard SourceDocuments.
 */

import { SEFARIA_API_BASE } from '@corpus/core/sefaria/client';
import { stripHebrewMarks, stripHtml } from '../text/normalize.ts';
import type { SourceDocument } from '../types.ts';
import { loadSefariaRef } from './sefaria.ts';

export interface SefariaSearchHit {
  ref: string;
  sectionRef: string;
  title: string;
  snippet: string;
  score: number;
  query: string;
}

export interface DiscoveryResult {
  queries: string[];
  candidates: Array<{
    sectionRef: string;
    hits: number;
    score: number;
    sampleRefs: string[];
  }>;
  documents: SourceDocument[];
}

const HEBREW_PHRASE_RE =
  /([\u05D0-\u05EA][\u0591-\u05C7\u05D0-\u05EA"'״׳-]{1,}(?:\s+[\u05D0-\u05EA][\u0591-\u05C7\u05D0-\u05EA"'״׳-]{1,}){1,5})/g;

const KNOWN_WORKS_RE =
  /\b(Berakhot|Berachos|Shabbat|Shabbos|Eruvin|Pesachim|Yoma|Sukkah|Beitzah|Rosh Hashanah|Taanit|Megillah|Moed Katan|Chagigah|Yevamot|Ketubot|Nedarim|Nazir|Sotah|Gittin|Kiddushin|Bava Kamma|Bava Metzia|Bava Batra|Sanhedrin|Makkot|Shevuot|Avodah Zarah|Horayot|Zevachim|Menachot|Chullin|Bekhorot|Arakhin|Temurah|Keritot|Meilah|Niddah|Pirkei Avot|Avos|Shulchan Aruch|Orach Chaim|Yoreh Deah|Choshen Mishpat|Even HaEzer|Mishnah Berurah|Rambam|Sefat Emet|Pnei Yehoshua|Maharal|Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Bereishit|Shemot|Vayikra|Bamidbar|Devarim|Vayeira|Shemini)\b(?:\s+\d+[ab]?(?::\d+)?)?/gi;

/**
 * Extract distinctive Hebrew/Aramaic quoted runs and explicit book citations
 * from a transcript to feed into Sefaria search.
 */
export function extractSearchQueries(transcriptText: string, maxQueries = 8): string[] {
  const candidates = new Map<string, number>();
  const plain = stripHebrewMarks(transcriptText);

  // 1. Multi-word Hebrew/Aramaic spans (2-6 words): strongest signal for exact source lookup.
  for (const match of plain.matchAll(HEBREW_PHRASE_RE)) {
    const phrase = match[1].replace(/\s+/g, ' ').trim();
    const wordCount = phrase.split(' ').length;
    if (wordCount < 2 || phrase.length < 7) continue;
    // Prefer 3-5 word phrases over very short 2-word pairs.
    const weight = wordCount >= 3 ? wordCount * 2 : 1.5;
    candidates.set(phrase, (candidates.get(phrase) ?? 0) + weight);
  }

  // 2. Explicit cited work names + optional daf/chapter numbers.
  for (const match of transcriptText.matchAll(KNOWN_WORKS_RE)) {
    const refLike = match[0].replace(/\s+/g, ' ').trim();
    const hasNumber = /\d/.test(refLike);
    if (hasNumber) {
      candidates.set(refLike, (candidates.get(refLike) ?? 0) + 8);
    }
  }

  return [...candidates.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, maxQueries)
    .map(([q]) => q);
}

/** Collapse a segment ref like "Berakhot 33a:4" to its loadable section ref "Berakhot 33a". */
export function sectionRefOf(ref: string): string {
  // For Talmud dafim: "Berakhot 33a:4" -> "Berakhot 33a".
  const daf = /^(.+\s+\d+[ab]):\d+(?:-\d+)?$/.exec(ref);
  if (daf) return daf[1];
  // For Tanach / Mishnah / Shulchan Aruch: "Orach Chaim 52:1" -> keep siman/chapter "Orach Chaim 52".
  const chapVerse = /^(.+\s+\d+):\d+(?:-\d+)?$/.exec(ref);
  if (chapVerse) return chapVerse[1];
  return ref;
}

interface SefariaSearchWrapperResponse {
  hits?: {
    hits?: Array<{
      _score?: number;
      _source?: {
        ref?: string;
        path?: string;
        exact?: string;
        naive_lemmatizer?: string;
      };
      highlight?: Record<string, string[]>;
    }>;
  };
}

/** Query Sefaria's search-wrapper endpoint for matching passages. */
export async function searchSefaria(
  query: string,
  options?: { size?: number; fetchImpl?: typeof fetch },
): Promise<SefariaSearchHit[]> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const size = options?.size ?? 6;
  const res = await fetchImpl(`${SEFARIA_API_BASE}/search-wrapper`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      aggs: [],
      field: 'naive_lemmatizer',
      filter_fields: [null],
      filters: [],
      query,
      size,
      slop: 4,
      source_proj: true,
      type: 'text',
    }),
  });
  if (!res.ok) {
    throw new Error(`Sefaria search failed for "${query}": ${res.status} ${res.statusText}`);
  }
  const data = (await res.json()) as SefariaSearchWrapperResponse;
  const hits = data.hits?.hits ?? [];
  const out: SefariaSearchHit[] = [];

  for (const hit of hits) {
    const ref = hit._source?.ref;
    if (!ref) continue;
    const rawSnippet =
      hit.highlight?.naive_lemmatizer?.[0] ?? hit.highlight?.exact?.[0] ?? hit._source?.exact ?? '';
    out.push({
      ref,
      sectionRef: sectionRefOf(ref),
      title: hit._source?.path ?? ref,
      snippet: stripHtml(rawSnippet),
      score: hit._score ?? 1,
      query,
    });
  }

  return out;
}

/**
 * Ask Gemini Flash to identify the primary classical Sefaria refs actually taught
 * in a topical transcript (e.g. "Shulchan Arukh, Orach Chayim 52", "Kitzur Shulchan Arukh 34",
 * "Genesis 18:1-8", "Bava Batra 10a"). Every suggested ref is verified against the live
 * Sefaria API before use — never trusted without fetching the real text.
 */
async function suggestPrimarySefariaRefs(
  transcriptText: string,
  titleHint: string,
  geminiApiKey: string,
  fetchImpl: typeof fetch,
): Promise<Array<{ ref: string; includeRashi?: boolean }>> {
  const prompt = [
    'You are a Torah scholar identifying the exact primary Sefaria references taught in a shiur transcript.',
    'Return 3 to 5 canonical English Sefaria refs for the ACTUAL primary texts the speaker quotes, reads, or bases the shiur on.',
    'Prefer primary classical works (Tanach chapters/verses, Bavli dafim like "Shabbat 21b" or "Bava Batra 10a", Mishnah, Shulchan Arukh like "Shulchan Arukh, Orach Chayim 52" or "Shulchan Arukh, Choshen Mishpat 333", Kitzur Shulchan Arukh like "Kitzur Shulchan Arukh 34", Mishneh Torah like "Mishneh Torah, Gifts to the Poor 10", Mishnah Berurah, Sefat Emet, Ner Mitzvah, Pnei Yehoshua).',
    'Avoid obscure modern secondary footnotes or unrelated books.',
    'Set includeRashi=true ONLY when the speaker explicitly quotes or discusses Rashi on that passage.',
    'Return ONLY JSON: {"refs":[{"ref":"string","includeRashi":false}]}',
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${geminiApiKey}`;
  try {
    const resp = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `${prompt}\n\nTitle: ${titleHint}\nTranscript excerpt:\n${transcriptText.slice(0, 6500)}`,
              },
            ],
          },
        ],
      }),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const s = raw.indexOf('{');
    const e = raw.lastIndexOf('}');
    if (s < 0 || e <= s) return [];
    const parsed = JSON.parse(raw.slice(s, e + 1)) as {
      refs?: Array<{ ref?: string; includeRashi?: boolean }>;
    };
    return (parsed.refs ?? [])
      .filter((r): r is { ref: string; includeRashi?: boolean } =>
        Boolean(r.ref && typeof r.ref === 'string'),
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}

/**
 * End-to-end search-first source discovery:
 * transcript -> optional LLM primary-source identification (verified via Sefaria) +
 * Sefaria full-text search -> ranked section refs -> SourceDocument[].
 */
export async function discoverSefariaSources(
  transcriptText: string,
  options?: {
    queries?: string[];
    titleHint?: string;
    geminiApiKey?: string;
    maxQueries?: number;
    maxDocs?: number;
    /** Cap segments kept per discovered doc so huge commentary chapters stay compact (default: 25). */
    maxSegmentsPerDoc?: number;
    includeRashi?: boolean;
    fetchImpl?: typeof fetch;
  },
): Promise<DiscoveryResult> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const queries =
    options?.queries ?? extractSearchQueries(transcriptText, options?.maxQueries ?? 8);
  const maxDocs = options?.maxDocs ?? 5;
  const maxSegmentsPerDoc = options?.maxSegmentsPerDoc ?? 25;

  const documents: SourceDocument[] = [];
  const loadedRefs = new Set<string>();
  const verifiedCandidates: DiscoveryResult['candidates'] = [];

  // 1. Optional LLM primary-source proposals, strictly verified against live Sefaria API
  if (options?.geminiApiKey) {
    const suggested = await suggestPrimarySefariaRefs(
      transcriptText,
      options.titleHint ?? '',
      options.geminiApiKey,
      fetchImpl,
    );
    for (const item of suggested) {
      if (documents.length >= maxDocs) break;
      try {
        const loaded = await loadSefariaRef(item.ref, {
          includeRashi: Boolean(item.includeRashi || options.includeRashi),
          fetchImpl,
        });
        if (loaded.length > 0) {
          for (const doc of loaded) {
            if (loadedRefs.has(doc.id)) continue;
            loadedRefs.add(doc.id);
            const sliced =
              doc.segments.length > maxSegmentsPerDoc
                ? doc.segments.slice(0, maxSegmentsPerDoc).map((s, order) => ({ ...s, order }))
                : doc.segments;
            documents.push({ ...doc, segments: sliced });
          }
          verifiedCandidates.push({
            sectionRef: item.ref,
            hits: 10,
            score: 100,
            sampleRefs: [item.ref],
          });
        }
      } catch {
        // Sefaria could not load the suggested ref — skip quietly
      }
    }
  }

  // 2. Sefaria full-text search fallback / supplement
  const bySection = new Map<string, { hits: number; score: number; sampleRefs: Set<string> }>();

  for (const q of queries) {
    try {
      const hits = await searchSefaria(q, { size: 5, fetchImpl });
      for (const h of hits) {
        const entry = bySection.get(h.sectionRef) ?? {
          hits: 0,
          score: 0,
          sampleRefs: new Set<string>(),
        };
        entry.hits += 1;
        entry.score += h.score;
        entry.sampleRefs.add(h.ref);
        bySection.set(h.sectionRef, entry);
      }
    } catch {
      // One failed search query should not abort discovery.
    }
  }

  const searchCandidates = [...bySection.entries()]
    .map(([sectionRef, v]) => ({
      sectionRef,
      hits: v.hits,
      score: Number(v.score.toFixed(3)),
      sampleRefs: [...v.sampleRefs].slice(0, 5),
    }))
    .sort((a, b) => b.hits - a.hits || b.score - a.score);

  for (const cand of searchCandidates) {
    if (documents.length >= maxDocs) break;
    if (loadedRefs.has(cand.sectionRef)) continue;
    try {
      const loaded = await loadSefariaRef(cand.sectionRef, {
        includeRashi: options?.includeRashi,
        fetchImpl,
      });
      for (const doc of loaded) {
        if (loadedRefs.has(doc.id)) continue;
        loadedRefs.add(doc.id);
        if (doc.segments.length <= maxSegmentsPerDoc) {
          documents.push(doc);
          continue;
        }
        const hitIndices = doc.segments
          .map((s, idx) => (cand.sampleRefs.includes(s.ref) ? idx : -1))
          .filter((idx) => idx >= 0);
        const center = hitIndices.length > 0 ? hitIndices[0] : 0;
        const start = Math.max(0, center - Math.floor(maxSegmentsPerDoc / 3));
        const sliced = doc.segments.slice(start, start + maxSegmentsPerDoc).map((s, order) => ({
          ...s,
          order,
        }));
        documents.push({ ...doc, segments: sliced });
      }
    } catch {
      // Skip sections Sefaria fails to return cleanly.
    }
  }

  const candidates = [...verifiedCandidates, ...searchCandidates].slice(0, 15);
  return { queries, candidates, documents };
}
