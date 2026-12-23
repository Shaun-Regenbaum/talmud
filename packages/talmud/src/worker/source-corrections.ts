// Hand-made fixes for typos in commentary English that we show as-is from
// Sefaria (for example a "Sefaria Community Translation" of Tosafot).
//
// The fixes run when a response is sent, not when the text is fetched or saved.
// So they also reach copies already in the cache, and nothing saved is
// rewritten. Each fix names one comment (its Sefaria `sourceRef`) and the exact
// wrong phrase, so no other text can change. If Sefaria fixes its own text, the
// entry simply stops matching and can be deleted.
//
// One trap, which is why mark instances get special handling below: the reader
// finds a Rishonim segment's cached synthesis note by hashing the segment's
// mark instance, comment text included (`instanceIdOf` in @corpus/core). A
// served instance with different text would hash to a different key, miss the
// saved note and queue a paid rerun. So a corrected instance also carries an
// `id` set to its original hash. `instanceIdOf` reads `id` before anything
// else, so the corrected instance still points at the same saved note.

import { instanceIdOf } from '@corpus/core/cache/keys';

export interface SourceTextCorrection {
  /** The comment's Sefaria ref, e.g. "Tosafot on Rosh Hashanah 2a:1:1". */
  sourceRef: string;
  /** The exact wrong phrase in that comment's English. */
  wrong: string;
  /** What to show instead. */
  right: string;
}

export const SOURCE_TEXT_CORRECTIONS: readonly SourceTextCorrection[] = [
  // Quoting Chullin 17b ("there are three kinds of nicks" in a slaughtering
  // knife). Sefaria's English spells it "knicks".
  {
    sourceRef: 'Tosafot on Rosh Hashanah 2a:1:1',
    wrong: 'They are three types of knicks',
    right: 'They are three types of nicks',
  },
];

/** One comment's English with every fix listed for its ref applied. */
export function correctSourceText(
  sourceRef: string,
  text: string,
  corrections: readonly SourceTextCorrection[] = SOURCE_TEXT_CORRECTIONS,
): string {
  let out = text;
  for (const fix of corrections) {
    if (fix.sourceRef === sourceRef) out = out.split(fix.wrong).join(fix.right);
  }
  return out;
}

/** A list of comments ({sourceRef, textEn, ...}) with their English fixed.
 *  Returns the same array when nothing changes, so callers can tell. */
function correctComments<T>(comments: T[], corrections: readonly SourceTextCorrection[]): T[] {
  let changed = false;
  const out = comments.map((comment) => {
    if (!comment || typeof comment !== 'object') return comment;
    const { sourceRef, textEn } = comment as { sourceRef?: unknown; textEn?: unknown };
    if (typeof sourceRef !== 'string' || typeof textEn !== 'string') return comment;
    const fixed = correctSourceText(sourceRef, textEn, corrections);
    if (fixed === textEn) return comment;
    changed = true;
    return { ...comment, textEn: fixed };
  });
  return changed ? out : comments;
}

/** One commentary's English for a whole daf, sent as a single joined string
 *  (`textRef` like "Tosafot on Rosh Hashanah 2a"). There is no per-comment ref
 *  in that string, so this applies the fixes whose ref is a comment of that
 *  same commentary on that same daf ("Tosafot on Rosh Hashanah 2a:1:1"), each
 *  still only on its exact wrong phrase. */
export function correctDafCommentaryText(
  textRef: string,
  text: string,
  corrections: readonly SourceTextCorrection[] = SOURCE_TEXT_CORRECTIONS,
): string {
  let out = text;
  for (const fix of corrections) {
    if (fix.sourceRef.startsWith(`${textRef}:`)) out = out.split(fix.wrong).join(fix.right);
  }
  return out;
}

/** A /api/daf page with the English of its Rashi and Tosafot fixed. Returns
 *  the same object when nothing changes. */
export function correctDafPage<
  D extends { rashi?: { english?: string }; tosafot?: { english?: string } },
>(
  data: D,
  tractate: string,
  page: string,
  corrections: readonly SourceTextCorrection[] = SOURCE_TEXT_CORRECTIONS,
): D {
  const daf = `${tractate.replace(/_/g, ' ')} ${page}`;
  let out = data;
  for (const work of ['rashi', 'tosafot'] as const) {
    const part = out[work];
    if (typeof part?.english !== 'string') continue;
    const title = work === 'rashi' ? 'Rashi' : 'Tosafot';
    const english = correctDafCommentaryText(`${title} on ${daf}`, part.english, corrections);
    if (english !== part.english) out = { ...out, [work]: { ...part, english } };
  }
  return out;
}

/** The works of a /api/commentaries response with their English fixed. */
export function correctCommentaryWorks<W extends { comments: unknown[] }>(
  works: W[],
  corrections: readonly SourceTextCorrection[] = SOURCE_TEXT_CORRECTIONS,
): W[] {
  return works.map((work) => {
    if (!Array.isArray(work?.comments)) return work;
    const comments = correctComments(work.comments, corrections);
    return comments === work.comments ? work : { ...work, comments };
  });
}

/** One mark instance with its comments' English fixed, keeping the instance id
 *  (and so every cache key built from it) exactly as it was. */
async function correctInstance(
  inst: unknown,
  corrections: readonly SourceTextCorrection[],
): Promise<unknown> {
  if (!inst || typeof inst !== 'object') return inst;
  const fields = (inst as { fields?: unknown }).fields;
  if (!fields || typeof fields !== 'object') return inst;
  const comments = (fields as { comments?: unknown }).comments;
  if (!Array.isArray(comments)) return inst;
  const fixed = correctComments(comments, corrections);
  if (fixed === comments) return inst;
  const iid = await instanceIdOf(inst);
  // An `id` the instance already has wins (spread after), since `instanceIdOf`
  // already keys off it.
  const out = { id: iid, ...inst, fields: { ...fields, comments: fixed } };
  // Never serve a fix that would move the instance to a different cache key.
  return (await instanceIdOf(out)) === iid ? out : inst;
}

/** A served `parsed` output ({instances: [...]}) with the English of any
 *  comment-bearing instances (the Rishonim mark) fixed. Any other shape is
 *  returned untouched. Never throws: on any error the input is returned as is,
 *  so a typo fix can never stop a cached result from being served. */
export async function correctServedParsed(
  parsed: unknown,
  corrections: readonly SourceTextCorrection[] = SOURCE_TEXT_CORRECTIONS,
): Promise<unknown> {
  if (!parsed || typeof parsed !== 'object' || corrections.length === 0) return parsed;
  const instances = (parsed as { instances?: unknown }).instances;
  if (!Array.isArray(instances)) return parsed;
  try {
    let changed = false;
    const out = await Promise.all(
      instances.map(async (inst) => {
        const fixed = await correctInstance(inst, corrections);
        if (fixed !== inst) changed = true;
        return fixed;
      }),
    );
    return changed ? { ...parsed, instances: out } : parsed;
  } catch {
    return parsed;
  }
}

/** An enrichment's `anchors_resolved` ({markId: instances[]}, a copy of the
 *  mark it was written from) with the same fixes. Shown in the raw JSON only;
 *  nothing builds a key from it. */
async function correctAnchorsResolved(
  anchors: unknown,
  corrections: readonly SourceTextCorrection[],
): Promise<unknown> {
  if (!anchors || typeof anchors !== 'object' || Array.isArray(anchors)) return anchors;
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [markId, value] of Object.entries(anchors)) {
    if (!Array.isArray(value)) {
      out[markId] = value;
      continue;
    }
    const fixed = (await correctServedParsed({ instances: value }, corrections)) as {
      instances: unknown[];
    };
    if (fixed.instances !== value) changed = true;
    out[markId] = fixed.instances;
  }
  return changed ? out : anchors;
}

/** A served run result with its `parsed` and `anchors_resolved` fixed. A
 *  computed mark also stores `content` as `parsed` written out as JSON, so that
 *  is rewritten to match, but only when it is exactly that. */
export async function correctServedResult<R>(
  result: R,
  corrections: readonly SourceTextCorrection[] = SOURCE_TEXT_CORRECTIONS,
): Promise<R> {
  if (!result || typeof result !== 'object') return result;
  const { parsed, content, anchors_resolved } = result as {
    parsed?: unknown;
    content?: unknown;
    anchors_resolved?: unknown;
  };
  const fixed = await correctServedParsed(parsed, corrections);
  const fixedAnchors = await correctAnchorsResolved(anchors_resolved, corrections);
  if (fixed === parsed && fixedAnchors === anchors_resolved) return result;
  const contentIsParsed =
    fixed !== parsed && typeof content === 'string' && content === JSON.stringify(parsed);
  return {
    ...result,
    parsed: fixed,
    ...(contentIsParsed ? { content: JSON.stringify(fixed) } : {}),
    ...(fixedAnchors !== anchors_resolved ? { anchors_resolved: fixedAnchors } : {}),
  };
}
