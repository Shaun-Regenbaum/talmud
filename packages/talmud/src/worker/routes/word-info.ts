/**
 * POST /api/word-info: the language, borrowed-from language and shoresh of one
 * tapped word.
 *
 * The reader asks for it beside POST /api/translate and shows it under the
 * translation. It is a second request on purpose. The translation stays
 * exactly as fast and as worded as it was, and its saved answers stay valid.
 *
 * This line is an extra. When the model is paused, capped or wrong, the route
 * answers `{ info: null }` and the reader shows the translation alone. It
 * never reports an AI failure of its own; /api/translate does that.
 */

import { runLLM } from '@corpus/core/llm/llm';
import type { Hono } from 'hono';
import { isValidAmud } from '../../lib/sefref/amudim';
import {
  type LexiconEntry,
  lexiconNotes,
  plainWord,
  type WordInfo,
  wordInfoEligible,
  wordInfoFromModel,
} from '../../lib/word-info';
import { readAiDown } from '../ai-down';
import { keyForLexiconNotes, keyForWordInfo } from '../cache-keys';
import { getSefariaSegmentsCached } from '../source-cache';
import { recordTelemetry } from '../telemetry';
import { TRANSLATE_CACHE_TTL_S, TRANSLATE_MODELS } from '../translate-fallback';
import type { Bindings } from '../types';
import {
  findAlignedSegment,
  MAX_TRANSLATE_REQUEST_BYTES,
  readBoundedText,
  sefariaWordsUrl,
  shortHash,
} from './translate';

/** The translation's first model. Its local fallback was not tested for this
 *  question, so there is no second model: no answer is better than a guess. */
const WORD_INFO_MODEL = TRANSLATE_MODELS[0];

/**
 * Tested before it shipped on 90 words drawn at random from three dapim and
 * on 180 hard ones. A change here needs that test rerun, and a new version
 * in keyForWordInfo.
 *
 * `translation` is asked for first and then ignored. Writing the meaning down
 * makes the model settle which word it is looking at before it names a root
 * (עלה "he went up" against עלה "upon it").
 */
const SYSTEM = `You annotate one word from the Talmud for a reader who tapped it. Reply with one JSON object and nothing else:

{"translation": string, "language": "Hebrew" | "Aramaic" | "Hebrew or Aramaic", "origin": null | "Greek" | "Latin" | "Persian" | "Akkadian" | another language name, "origin_word": null | string, "root": null | string, "kind": "word" | "name" | "abbreviation"}

translation: a short English gloss in the Talmudic sense, as the word is used in this sentence.
language: the language the word is in as written here. Hebrew covers Biblical and Mishnaic Hebrew. Aramaic covers Babylonian and Palestinian Jewish Aramaic. Use "Hebrew or Aramaic" only when the form is the same in both and nothing decides it.
origin: only for a word borrowed from outside Hebrew and Aramaic (Greek, Latin, Persian, Akkadian and so on). Otherwise null. origin_word is the source word in Latin letters with a short meaning, like "theatron (theatre)".
root: the shoresh as bare Hebrew letters, no vowels, dots or spaces. Strip prefixes and suffixes first. Give the dictionary root even when a letter has dropped out: קעביד is עבד, הב is יהב, הכיר is נכר, הציל is נצל. Use null when there is no shoresh: borrowed words, names, particles, pronouns, and compounds of particles such as אינהו or לאו.
kind: "name" for a person or a place, "abbreviation" for a shortened form.
Do not guess. If you are not sure of the root, use null.`;

interface WordInfoBody {
  word?: unknown;
  tractate?: unknown;
  page?: unknown;
  hebrewBefore?: unknown;
  hebrewAfter?: unknown;
  segIdx?: unknown;
}

/** Sefaria's dictionary entries for a word as prompt lines, saved for a year.
 *  "No entries" is saved for a week. A failed lookup is not saved at all. */
async function getLexiconNotes(word: string, cache: KVNamespace | undefined): Promise<string> {
  const key = keyForLexiconNotes(word);
  if (cache) {
    const hit = await cache.get(key);
    if (hit !== null) return hit;
  }
  try {
    const res = await fetch(sefariaWordsUrl(word), { headers: { accept: 'application/json' } });
    // A refusal or an outage is not "the dictionary has nothing": do not save it.
    if (!res.ok) return '';
    const entries: unknown = await res.json();
    const notes = Array.isArray(entries) ? lexiconNotes(entries as LexiconEntry[], word) : '';
    if (cache) {
      await cache.put(key, notes, { expirationTtl: 60 * 60 * 24 * (notes ? 365 : 7) });
    }
    return notes;
  } catch {
    return '';
  }
}

function savedWordInfo(raw: string): WordInfo | null {
  try {
    const v = JSON.parse(raw) as Partial<WordInfo> | null;
    if (!v || typeof v !== 'object') return null;
    return { language: v.language ?? null, origin: v.origin ?? null, root: v.root ?? null };
  } catch {
    return null;
  }
}

export function registerWordInfoRoutes(app: Hono<{ Bindings: Bindings }>): void {
  app.post('/api/word-info', async (c) => {
    let body: WordInfoBody;
    try {
      if (!c.req.raw.body) return c.json({ error: 'Invalid JSON body' }, 400);
      body = JSON.parse(await readBoundedText(c.req.raw.body, MAX_TRANSLATE_REQUEST_BYTES));
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return c.json({ error: 'Invalid request' }, 400);
    }
    // Same rule as /api/translate: a tab still open on the old Yerushalmi page
    // must not have its words saved under the Bavli page of the same name.
    if ('corpus' in body) return c.json({ error: 'Invalid request' }, 400);
    const text = (v: unknown): string | null => (v == null ? '' : typeof v === 'string' ? v : null);
    const fields = [body.word, body.tractate, body.page, body.hebrewBefore, body.hebrewAfter].map(
      text,
    );
    if (fields.some((f) => f === null)) return c.json({ error: 'Invalid request' }, 400);
    const [rawWord, tractate, page, hebrewBefore, hebrewAfter] = fields.map((f) =>
      (f as string).trim(),
    );
    if (!rawWord || !tractate || !page) {
      return c.json({ error: 'Missing word/tractate/page' }, 400);
    }
    // Only a page the reader can show. Otherwise any made-up page name would
    // be a new key, and a new paid call, every time.
    if (!isValidAmud(tractate, page)) return c.json({ error: 'no such page' }, 404);

    // A phrase, an abbreviation or a stray mark: nothing to say, and no call.
    if (!wordInfoEligible(rawWord)) return c.json({ info: null, cached: false });
    const word = plainWord(rawWord);

    const cache = c.env.CACHE;
    const t0 = Date.now();
    const givenSeg =
      typeof body.segIdx === 'number' && Number.isInteger(body.segIdx) && body.segIdx >= 0
        ? body.segIdx
        : -1;
    // The same hash of the surrounding words as the translation. With no
    // surrounding words, the segment still tells two places on a page apart.
    const ctxHash =
      hebrewBefore || hebrewAfter
        ? `:${shortHash(`${hebrewBefore}${hebrewAfter}`)}`
        : givenSeg >= 0
          ? `:seg${givenSeg}`
          : '';
    const cacheKey = keyForWordInfo(tractate, page, word, ctxHash);
    const telemetry = (rec: { cache_hit: boolean; ok: boolean; model?: string }) =>
      recordTelemetry(c, { endpoint: 'word-info', tractate, page, ms: Date.now() - t0, ...rec });

    if (cache) {
      const hit = await cache.get(cacheKey);
      const saved = hit === null ? null : savedWordInfo(hit);
      if (saved) {
        telemetry({ cache_hit: true, ok: true });
        return c.json({ info: saved, cached: true });
      }
    }

    const [segments, notes, down] = await Promise.all([
      getSefariaSegmentsCached(cache, tractate, page).catch(() => null),
      getLexiconNotes(word, cache),
      readAiDown(cache),
    ]);
    // The key is capped or out of credit: every call would be refused.
    if (down?.reason === 'key-limit' || down?.reason === 'credits') {
      return c.json({ info: null, cached: false });
    }

    let segIdx = -1;
    if (segments) {
      if (givenSeg >= 0 && givenSeg < segments.he.length) {
        segIdx = givenSeg;
      } else if (hebrewBefore || hebrewAfter) {
        segIdx = findAlignedSegment(`${hebrewBefore} ${word} ${hebrewAfter}`, segments);
      }
    }
    const parts: string[] = [];
    if (segments && segIdx >= 0 && segments.he[segIdx] && segments.en[segIdx]) {
      parts.push(
        `Aligned Sefaria segment (the block of the daf this word sits in):\nHebrew/Aramaic: ${segments.he[segIdx]}\nEnglish:        ${segments.en[segIdx]}`,
      );
    }
    if (hebrewBefore || hebrewAfter) {
      parts.push(
        `On-page surrounding text (from the rendered daf, immediately around the word):\n…${hebrewBefore} «${word}» ${hebrewAfter}…`,
      );
    }
    if (notes) parts.push(`Dictionary entries (Sefaria: Jastrow, Klein, BDB):\n${notes}`);
    parts.push(`Word: ${word}`);

    let info: WordInfo | null = null;
    try {
      const r = await runLLM(c.env, {
        model: WORD_INFO_MODEL.id,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: parts.join('\n\n') },
        ],
        max_tokens: 200,
        temperature: 0.1,
        thinking: false,
        response_format: { type: 'json_object' },
        tag: 'word-info',
        attribution: { kind: 'translate', tractate, page },
      });
      info = wordInfoFromModel(r.content, word);
    } catch (err) {
      console.warn('[word-info] model call failed:', err instanceof Error ? err.name : 'error');
    }

    if (!info) {
      telemetry({ cache_hit: false, ok: false });
      return c.json({ info: null, cached: false });
    }
    if (cache) {
      await cache.put(cacheKey, JSON.stringify(info), { expirationTtl: TRANSLATE_CACHE_TTL_S });
    }
    telemetry({ cache_hit: false, ok: true, model: WORD_INFO_MODEL.label });
    return c.json({ info, cached: false });
  });
}
