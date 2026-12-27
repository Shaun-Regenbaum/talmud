// Commentary works for a daf (Sefaria links, grouped by work) + on-demand
// translation of a single comment. Extracted from index.ts as the first
// route-slice: registerCommentaryRoutes(app) wires the two endpoints, and
// fetchCommentaryWorks is re-exported for the other in-file callers.

import { classifyAiUnavailable } from '@corpus/core/llm/ai-status';
import { type LLMModelId, runLLM } from '@corpus/core/llm/llm';
import type { Hono } from 'hono';
import { z } from 'zod';
import { isYerushalmiTractate } from '../lib/sefref/tractates';
import { aiUnavailableJson } from './ai-failure';
import { keyForCommentaryText, keyForCommentaryWorks } from './cache-keys';
import { kvGetJSONAs } from './kv-json';
import { getSefariaSegmentsCached } from './source-cache';
import { correctCommentaryWorks } from './source-corrections';
import { recordTelemetry } from './telemetry';
import type { Bindings } from './types';
import { getYerushalmiPageCached, yerushalmiCommentaryWorks } from './yerushalmi-source';

interface CommentaryComment {
  anchorRef: string; // e.g. "Berakhot 5a:3" or "Berakhot 5a:3:1-4"
  anchorSegIdx: number; // zero-based index into Sefaria segments
  anchorEndSegIdx?: number; // inclusive end segment when anchorRef spans a multi-segment range
  sourceRef: string; // commentary's own ref, e.g. "Ramban on Berakhot 5a:3:1"
  textHe: string;
  textEn: string;
}

interface CommentaryWork {
  title: string;
  titleHe: string;
  count: number;
  comments: CommentaryComment[];
}

/** The cached picker payload. Only the grouped works matter to the caller -
 *  the daf it was fetched for is already in the key - so the rest is optional,
 *  and a comment's own fields are left to the renderer, which tolerates gaps. */
const commentaryWorksShape = z.looseObject({
  works: z.array(z.looseObject({ title: z.string(), comments: z.array(z.looseObject({})) })),
  tractate: z.string().optional(),
  page: z.string().optional(),
  fetchedAt: z.string().optional(),
});

/** Parse the 0-based segment range out of a Sefaria ref:
 *  - "Berakhot 5a:3"     -> { start: 2, end: 2 }
 *  - "Berakhot 5a:1-5"   -> { start: 0, end: 4 }
 *  - "Berakhot 5a:3:1-4" -> { start: 2, end: 2 } (the ":1-4" is a sub-segment range)
 *  Returns null if no valid segment number is present. */
export function parseAnchorSegmentRange(anchorRef: string): { start: number; end: number } | null {
  // Depth-2 segment range right after the daf (e.g. "Berakhot 2a:1-5") — no second colon.
  const rangeMatch = anchorRef.match(/\d+[ab]:(\d+)-(\d+)$/);
  if (rangeMatch) {
    const start = parseInt(rangeMatch[1], 10);
    const end = parseInt(rangeMatch[2], 10);
    if (Number.isFinite(start) && start > 0) {
      const clampedEnd = Number.isFinite(end) && end >= start ? end : start;
      return { start: start - 1, end: clampedEnd - 1 };
    }
  }
  const singleMatch = anchorRef.match(/:(\d+)/);
  if (!singleMatch) return null;
  const n = parseInt(singleMatch[1], 10);
  if (!Number.isFinite(n) || n <= 0) return null;
  return { start: n - 1, end: n - 1 };
}

// (Rashi / Tosafot are rendered inline on the daf, but we STILL surface them
// in the picker — selecting them highlights the main-text segments they
// anchor to, and clicking a segment also highlights the gloss in the inner
// or outer column. So no work titles are filtered here.)

/** Shared fetch — returns the grouped commentary works for a daf. Cached.
 *  Used by both /api/commentaries (legacy endpoint) and the `commentary`
 *  mark/enrichment path. */
export async function fetchCommentaryWorks(
  env: Bindings,
  tractate: string,
  page: string,
  bypassCache = false,
): Promise<
  | { works: CommentaryWork[]; tractate: string; page: string; fetchedAt: string }
  | { error: string; permanent?: boolean }
> {
  const cache = env.CACHE;
  // A Yerushalmi page lists its two printed commentaries, read from the saved page.
  if (isYerushalmiTractate(tractate)) {
    const y = await getYerushalmiPageCached(cache, tractate, page);
    return y ? yerushalmiCommentaryWorks(y, tractate) : { error: 'Yerushalmi page unavailable' };
  }
  const cacheKey = keyForCommentaryWorks(tractate, page);
  if (cache && !bypassCache) {
    const hit = await kvGetJSONAs<{
      works: CommentaryWork[];
      tractate: string;
      page: string;
      fetchedAt: string;
    }>(cache, cacheKey, commentaryWorksShape);
    if (hit) return hit;
  }
  const ref = `${tractate} ${page}`;
  const url = `https://www.sefaria.org/api/links/${encodeURIComponent(ref)}?with_text=1`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { accept: 'application/json' } });
  } catch (err) {
    return { error: String(err) };
  }
  if (!res.ok) return { error: `Sefaria ${res.status}` };

  // Sefaria's links endpoint normally returns an array, but on some refs it
  // returns an error OBJECT (or non-JSON) with a 200 — which used to crash the
  // rishonim mark with "raw is not iterable" and hard-fail the queue job.
  // Guard the shape so a bad response degrades to a clean error instead.
  let parsed: unknown;
  try {
    parsed = await res.json();
  } catch (err) {
    return { error: `Sefaria links non-JSON: ${String(err)}` };
  }
  if (!Array.isArray(parsed)) {
    // A 200 whose JSON is {"error": "..."} is Sefaria's DELIBERATE answer for
    // a ref it can't resolve ("Megillah ends at Daf 32a.", "Could not find
    // title in reference: Shekalim 2a") — deterministic for that ref, so
    // retrying can never succeed. Flag it permanent so callers degrade to
    // empty instead of throwing into a queue-retry loop. Any other non-array
    // shape stays transient (throw -> retry).
    const errMsg =
      parsed !== null && typeof parsed === 'object' && 'error' in parsed
        ? String((parsed as { error: unknown }).error)
        : null;
    if (errMsg) return { error: `Sefaria links ref error: ${errMsg}`, permanent: true };
    return { error: `Sefaria links non-array response (${typeof parsed})` };
  }
  const raw = parsed as Array<{
    ref?: string;
    sourceRef?: string;
    anchorRef?: string;
    category?: string;
    collectiveTitle?: { en?: string; he?: string };
    index_title?: string;
    he?: string | string[];
    text?: string | string[];
  }>;

  const joinText = (x: string | string[] | undefined): string => {
    if (!x) return '';
    if (Array.isArray(x))
      return x
        .map((t) => String(t ?? ''))
        .join(' ')
        .trim();
    return String(x).trim();
  };

  const byWork = new Map<string, CommentaryWork>();
  for (const l of raw) {
    // Sefaria files Ohr Zarua under Halakhah rather than Commentary; include it with Rishonim.
    const isOhrZarua =
      l.category === 'Halakhah' &&
      /^(?:Ohr|Or) Zarua\b/.test(l.collectiveTitle?.en ?? l.index_title ?? '');
    if (l.category !== 'Commentary' && !isOhrZarua) continue;
    const title = l.collectiveTitle?.en ?? l.index_title ?? 'Unknown';
    const titleHe = l.collectiveTitle?.he ?? '';
    const anchorRef = l.anchorRef ?? '';
    const range = parseAnchorSegmentRange(anchorRef);
    if (!range) continue;
    const comment: CommentaryComment = {
      anchorRef,
      anchorSegIdx: range.start,
      ...(range.end > range.start ? { anchorEndSegIdx: range.end } : {}),
      sourceRef: l.sourceRef ?? l.ref ?? '',
      textHe: joinText(l.he),
      textEn: joinText(l.text),
    };
    let work = byWork.get(title);
    if (!work) {
      work = { title, titleHe, count: 0, comments: [] };
      byWork.set(title, work);
    }
    work.comments.push(comment);
    work.count++;
  }
  // Sort works by count desc so popular ones (Meiri, Ramban, Rashba…) lead.
  const works = Array.from(byWork.values()).sort((a, b) => b.count - a.count);

  const payload = { works, tractate, page, fetchedAt: new Date().toISOString() };
  if (cache) {
    await cache.put(cacheKey, JSON.stringify(payload), { expirationTtl: 60 * 60 * 24 * 30 });
  }
  return payload;
}

// --- Commentary translation ----------------------------------------------
// On-demand English translation of a single commentary comment (used when
// Sefaria has no `text` for it, which is common for Rishonim). Kimi K2.5 is
// the primary translator (no thinking, fast); Gemma-4 26B is the fallback.
// Results are cached forever per Sefaria sourceRef.

interface CommentaryTranslateBody {
  sourceRef: string;
  textHe: string;
  tractate?: string;
  page?: string;
  anchorSegIdx?: number;
}

const COMMENTARY_TX_SYSTEM =
  'You are a scholarly translator of rabbinic commentary on the Talmud. Translate the given Hebrew/Aramaic commentary text into clear, accurate English. ' +
  'Output ONLY the translation — no preamble, no explanation, no quotation marks around the whole thing. ' +
  'Match the register of standard academic Talmud editions (Soncino / Koren-Steinsaltz). Preserve technical terminology where standard ("Mishnah", "Gemara", "Tanna"). ' +
  'The commentary glosses a specific passage of the daf — use the provided source segment to anchor pronouns and references, but translate the commentary (not the source).';

/** Longest commentary text accepted for translation. The longest single
 *  comments on a daf run to a few thousand characters. */
const COMMENTARY_TX_MAX_CHARS = 12_000;

/** A translation is prose. Any markup in it came from the model (or from text
 *  fed to the model), never from us, so it is removed before the translation is
 *  saved or sent. */
export function plainTranslation(text: string): string {
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The Hebrew text of the comment `sourceRef` names, from this daf's own
 *  commentary list (cached per daf), or null when the list has no such comment
 *  or could not be read. */
async function ownCommentaryText(
  env: Bindings,
  tractate: string,
  page: string,
  sourceRef: string,
): Promise<string | null> {
  try {
    const result = await fetchCommentaryWorks(env, tractate, page);
    if ('error' in result) return null;
    for (const work of result.works) {
      const hit = work.comments.find((cm) => cm.sourceRef === sourceRef && cm.textHe.trim());
      if (hit) return hit.textHe;
    }
  } catch (err) {
    console.warn('[commentary-translate] own-text lookup failed:', err);
  }
  return null;
}

/** Register the commentary routes on the worker app. */
export function registerCommentaryRoutes(app: Hono<{ Bindings: Bindings }>): void {
  app.get('/api/commentaries/:tractate/:page', async (c) => {
    const tractate = c.req.param('tractate');
    const page = c.req.param('page');
    const bypassCache = c.req.query('refresh') === '1';
    const result = await fetchCommentaryWorks(c.env, tractate, page, bypassCache);
    if ('error' in result) return c.json(result, 502);
    // Typo fixes apply to what is sent, never to what is cached.
    return c.json({
      ...result,
      works: correctCommentaryWorks(result.works),
      _cached: !bypassCache,
    });
  });

  app.post('/api/commentary-translate', async (c) => {
    let body: CommentaryTranslateBody;
    try {
      body = await c.req.json<CommentaryTranslateBody>();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const sourceRef = (body.sourceRef ?? '').trim();
    const textHe = (body.textHe ?? '').trim();
    if (!sourceRef || !textHe) return c.json({ error: 'Missing sourceRef or textHe' }, 400);

    if (textHe.length > COMMENTARY_TX_MAX_CHARS) {
      return c.json({ error: `textHe is too long (max ${COMMENTARY_TX_MAX_CHARS} chars)` }, 413);
    }

    const cache = c.env.CACHE;
    const cacheKey = keyForCommentaryText(sourceRef);
    const t0 = Date.now();
    if (cache) {
      const cached = await cache.get(cacheKey);
      if (cached !== null) {
        // Plain text on the way out too, for anything saved before the
        // write-side strip below existed.
        return c.json({ translation: plainTranslation(cached), cached: true });
      }
    }
    if (!c.env.AI) return c.json({ error: 'AI binding not available' }, 503);

    // The saved translation is filed under `sourceRef` and then served to every
    // reader who opens that comment. So what gets translated and saved must be
    // the comment that ref really names, not whatever text the caller sent with
    // it: look the comment up in this daf's own commentary list. If it is not
    // there, the caller still gets a translation of their text, but it is not
    // saved for anyone else.
    const ownText =
      body.tractate && body.page
        ? await ownCommentaryText(c.env, body.tractate, body.page, sourceRef)
        : null;
    const sourceText = ownText ?? textHe;

    // Pull the matching daf segment as bilingual anchor context.
    let segHe = '';
    let segEn = '';
    if (body.tractate && body.page && typeof body.anchorSegIdx === 'number') {
      const segments = await getSefariaSegmentsCached(cache, body.tractate, body.page);
      if (segments && body.anchorSegIdx >= 0 && body.anchorSegIdx < segments.he.length) {
        segHe = segments.he[body.anchorSegIdx] ?? '';
        segEn = segments.en[body.anchorSegIdx] ?? '';
      }
    }

    // Strip HTML from the commentary text (Sefaria sometimes embeds <b>/<i>).
    const cleanHe = sourceText
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const userParts: string[] = [];
    if (segHe) {
      userParts.push(
        `Daf segment this commentary anchors to:\nHebrew/Aramaic: ${segHe}` +
          (segEn ? `\nEnglish: ${segEn}` : ''),
      );
    }
    userParts.push(`Commentary source: ${sourceRef}`);
    userParts.push(`Commentary text (translate this):\n${cleanHe}`);

    const models: Array<{ id: LLMModelId; label: string }> = [
      { id: '@cf/moonshotai/kimi-k2.5', label: 'kimi-k2.5' },
      { id: '@cf/google/gemma-4-26b-a4b-it', label: 'gemma-4-26b' },
    ];

    let lastErr: unknown = null;
    for (const m of models) {
      try {
        const r = await runLLM(c.env, {
          model: m.id,
          messages: [
            { role: 'system', content: COMMENTARY_TX_SYSTEM },
            { role: 'user', content: userParts.join('\n\n') },
          ],
          max_tokens: 800,
          temperature: 0.2,
          thinking: false,
          tag: 'commentary-translate',
          attribution: {
            kind: 'translate',
            ...(body.tractate && body.page ? { tractate: body.tractate, page: body.page } : {}),
          },
        });
        const translation = plainTranslation(r.content).replace(/^["']|["']$/g, '');
        if (!translation) continue;
        if (cache && ownText !== null) {
          await cache.put(cacheKey, translation, { expirationTtl: 60 * 60 * 24 * 365 });
        }
        recordTelemetry(c, {
          endpoint: 'translate',
          tractate: body.tractate,
          page: body.page,
          cache_hit: false,
          model: m.label,
          ms: Date.now() - t0,
          ok: true,
        });
        return c.json({ translation, cached: false, _model: m.label });
      } catch (err) {
        lastErr = err;
        console.warn(`[commentary-translate] ${m.label} failed:`, err);
      }
    }
    const unavailable = classifyAiUnavailable(lastErr) ?? { reason: 'provider' as const };
    recordTelemetry(c, {
      endpoint: 'translate',
      tractate: body.tractate,
      page: body.page,
      cache_hit: false,
      ms: Date.now() - t0,
      ok: false,
      error_kind: unavailable.reason,
    });
    return aiUnavailableJson(c, unavailable);
  });
}
