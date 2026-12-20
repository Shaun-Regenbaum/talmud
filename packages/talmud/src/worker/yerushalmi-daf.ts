import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { YERUSHALMI_BOOK, YERUSHALMI_VERSIONS } from '../lib/yerushalmi';
import {
  vilnaPageLabel,
  vilnaPageNumber,
  type YerushalmiDafCatalog,
  type YerushalmiDafCommentary,
  type YerushalmiDafFragment,
  type YerushalmiDafPage,
  type YerushalmiDafSource,
  yerushalmiCommentaryColumns,
  yerushalmiCommentaryForRef,
} from '../lib/yerushalmi-daf';
import type { Bindings } from './types';
import { YerushalmiSourceError } from './yerushalmi';

export const VILNA_INDEX_URL = 'https://www.sefaria.org/api/v2/raw/index/Jerusalem_Talmud_Berakhot';
const rangePattern =
  /^Jerusalem Talmud Berakhot [1-9]\d*:[1-9]\d*:[1-9]\d*(?:-[1-9]\d*(?::[1-9]\d*){0,2})?$/;
const indexSchema = z.object({
  title: z.literal(YERUSHALMI_BOOK),
  schema: z.object({
    titles: z.array(
      z.object({ text: z.string(), lang: z.string(), primary: z.boolean().optional() }),
    ),
  }),
  alt_structs: z.object({
    Vilna: z.object({
      nodes: z
        .array(
          z.object({
            startingAddress: z.string(),
            refs: z.array(z.string().regex(rangePattern)).min(1).max(300),
          }),
        )
        .min(1)
        .max(30),
    }),
  }),
});
const positive = z.number().int().positive().max(10000);
const textSchema = z.object({
  ref: z.string(),
  book: z.string(),
  sections: z.array(positive).min(3).max(3),
  toSections: z.array(positive).min(3).max(3),
  textDepth: z.number(),
  he: z.unknown(),
  text: z.unknown().optional(),
  heVersionTitle: z.string(),
  heVersionSource: z.string().url(),
  heLicense: z.string().min(1),
});
function invalid(): never {
  throw new YerushalmiSourceError('invalid_source');
}

export function parseVilnaCatalog(raw: unknown): YerushalmiDafCatalog {
  const parsed = indexSchema.safeParse(raw);
  if (!parsed.success) return invalid();
  const refs: Record<string, string[]> = {};
  for (const node of parsed.data.alt_structs.Vilna.nodes) {
    const start = vilnaPageNumber(node.startingAddress);
    if (start === null) return invalid();
    node.refs.forEach((ref, i) => {
      const page = vilnaPageLabel(start + i);
      refs[page] ??= [];
      refs[page].push(ref);
    });
  }
  const pages = Object.keys(refs).sort(
    (a, b) => (vilnaPageNumber(a) ?? 0) - (vilnaPageNumber(b) ?? 0),
  );
  const heTitle = parsed.data.schema.titles.find((t) => t.lang === 'he' && t.primary)?.text;
  if (!heTitle) return invalid();
  return {
    tractate: 'Berakhot',
    heTitle,
    pages,
    refs,
    source: { url: VILNA_INDEX_URL, pagination: 'Vilna Pages' },
  };
}

/** Each commentary reads only its own pinned edition; an unknown commentary is rejected. */
function hebrewVersion(ref: string, commentary: boolean): string {
  if (!commentary) return YERUSHALMI_VERSIONS.he;
  return yerushalmiCommentaryForRef(ref)?.version ?? invalid();
}

export function dafSourceUrl(ref: string, commentary = false): string {
  const url = new URL(`https://www.sefaria.org/api/texts/${encodeURIComponent(ref)}`);
  url.search = new URLSearchParams({
    context: '0',
    commentary: '0',
    vhe: hebrewVersion(ref, commentary),
    ...(commentary ? {} : { ven: YERUSHALMI_VERSIONS.en }),
  }).toString();
  return url.toString();
}

/** Range arrays begin at the first differing address level, not necessarily Segment. */
export function parseDafRange(raw: unknown, expectedRef: string, commentary = false) {
  const parsed = textSchema.safeParse(raw);
  if (!parsed.success) return invalid();
  const d = parsed.data;
  const book = expectedRef.replace(/ \d.*$/, '');
  if (
    d.ref !== expectedRef ||
    d.book !== book ||
    d.textDepth !== (commentary ? 4 : 3) ||
    d.heVersionTitle !== hebrewVersion(expectedRef, commentary)
  )
    return invalid();
  const address = expectedRef.slice(book.length + 1).split('-');
  const start = address[0].split(':').map(Number);
  const suffix = (address[1] ?? address[0]).split(':').map(Number);
  const end = [...start.slice(0, 3 - suffix.length), ...suffix];
  if (
    start.length !== 3 ||
    start.some((n, i) => n !== d.sections[i]) ||
    end.some((n, i) => n !== d.toSections[i])
  )
    return invalid();
  let common = 0;
  while (common < 3 && d.sections[common] === d.toSections[common]) common++;
  const fragments: YerushalmiDafFragment[] = [];
  // Trailing passages a commentary response left off. The loader confirms they
  // really have no comments before accepting the shorter response.
  let omitted: OmittedPassages | null = null;
  function walk(he: unknown, en: unknown, path: number[], first: boolean, last: boolean) {
    if (path.length === (commentary ? 4 : 3)) {
      if (typeof he !== 'string') return invalid();
      fragments.push({
        ref: `${book} ${path.join(':')}`,
        he,
        ...(!commentary && typeof en === 'string' ? { en } : {}),
      });
      return;
    }
    if (!Array.isArray(he) || he.length > 10000) return invalid();
    const start = first ? (d.sections[path.length] ?? 1) : 1;
    // A range's final branch has a known endpoint. Main text has every passage.
    // A commentary's passage list may stop early: Sefaria leaves off the empty
    // comment groups of trailing passages it says nothing on (Sirilio on
    // 3:6:3-4 returns one group). Those are recorded, not trusted.
    const expected = d.toSections[path.length] - start + 1;
    if (last && path.length < 3) {
      const shortTail = commentary && path.length === 2 && he.length < expected;
      if (shortTail) {
        omitted = {
          chapter: path[0],
          halakhah: path[1],
          from: start + he.length,
          to: d.toSections[2],
        };
      } else if (he.length !== expected) {
        return invalid();
      }
    }
    he.forEach((value, i) => {
      walk(
        value,
        Array.isArray(en) ? en[i] : undefined,
        [...path, start + i],
        first && i === 0,
        last && i === he.length - 1,
      );
    });
  }
  walk(d.he, d.text, d.sections.slice(0, common), true, true);
  if (!commentary) {
    if (
      fragments[0]?.ref !== `${book} ${start.join(':')}` ||
      fragments.at(-1)?.ref !== `${book} ${end.join(':')}` ||
      (common >= 2 && fragments.length !== end[2] - start[2] + 1)
    )
      return invalid();
  }
  const source: YerushalmiDafSource = {
    title: d.heVersionTitle,
    license: d.heLicense,
    source: d.heVersionSource,
    url: dafSourceUrl(expectedRef, commentary),
  };
  return { fragments, source, omitted };
}

/** Trailing passages of a commentary range that Sefaria's answer left off. */
export interface OmittedPassages {
  chapter: number;
  halakhah: number;
  from: number;
  to: number;
}

/**
 * Accept a commentary range that stopped early only when Sefaria, asked about
 * the passages it left off, says they have no comments. Sefaria answers a
 * passage with no comments with an empty list; any comment text there means
 * the first answer was cut short.
 */
export async function confirmNoComments(title: string, gap: OmittedPassages): Promise<void> {
  const ref = `${title} on ${YERUSHALMI_BOOK} ${gap.chapter}:${gap.halakhah}:${gap.from}${gap.to > gap.from ? `-${gap.to}` : ''}`;
  const parsed = textSchema.safeParse(await fetchDafSource(dafSourceUrl(ref, true)));
  if (!parsed.success) return invalid();
  const d = parsed.data;
  if (d.ref !== ref || d.textDepth !== 4 || d.heVersionTitle !== hebrewVersion(ref, true))
    return invalid();
  const text = [d.he].flat(Number.POSITIVE_INFINITY);
  if (text.some((t) => typeof t !== 'string' || t.trim())) return invalid();
}

/** Letters only, so a cut can be compared with its whole segment regardless of markup. */
function hebrewLetters(html: string): string {
  return html.replace(/<[^>]*>/g, '').replace(/[^\u05D0-\u05EA]/g, '');
}

const overlay =
  /<i\b(?=[^>]*\bdata-overlay=["']Vilna Pages["'])(?=[^>]*\bdata-value=["']([^"']+)["'])[^>]*>\s*<\/i>/g;
/** Cut within source segments. Never duplicate the Hebrew on either side of a page marker. */
export function cutVilnaPage(
  segments: YerushalmiDafFragment[],
  page: string,
  next: string | null,
  requireEnd = true,
): YerushalmiDafFragment[] {
  let active = false;
  let ended = false;
  const result: YerushalmiDafFragment[] = [];
  for (const segment of segments) {
    let from = 0;
    let he = '';
    let split = false;
    for (const marker of segment.he.matchAll(overlay)) {
      const offset = marker.index;
      if (active) he += segment.he.slice(from, offset);
      if (marker[1] === page) {
        if (ended) return invalid();
        // Preserve a leading Mishnah/Halakhah label preceding the first page marker.
        if (
          !active &&
          !result.length &&
          offset > 0 &&
          !segment.he
            .slice(0, offset)
            .replace(/<[^>]*>/g, '')
            .trim()
            .replace(/^(משנה:|הלכה:)$/, '')
        ) {
          he += segment.he.slice(0, offset);
        }
        active = true;
      } else if (active) {
        if (marker[1] !== next) return invalid();
        active = false;
        ended = true;
      }
      from = offset + marker[0].length;
      split = true;
    }
    if (active) he += segment.he.slice(from);
    if (he.trim()) {
      // A marker at the very start or end of a passage does not cut it, so a
      // passage printed whole keeps its English.
      const partial = split && hebrewLetters(he) !== hebrewLetters(segment.he);
      result.push({
        ref: segment.ref,
        he,
        ...(!partial && segment.en ? { en: segment.en } : {}),
        ...(partial ? { partial: true } : {}),
      });
    }
  }
  if (!result.length || (next && requireEnd && !ended)) return invalid();
  return result;
}

/** Bounded reads, including the streamed body; redirects must not escape the source host. */
export async function fetchDafSource(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: 'manual' });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new YerushalmiSourceError('source_unavailable');
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let bytes = 0;
    let text = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 2 * 1024 * 1024) {
          await reader.cancel();
          return invalid();
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    try {
      return JSON.parse(text);
    } catch {
      return invalid();
    }
  } catch (error) {
    if (controller.signal.aborted) throw new YerushalmiSourceError('source_timeout');
    if (error instanceof YerushalmiSourceError) throw error;
    throw new YerushalmiSourceError('source_unavailable');
  } finally {
    clearTimeout(timer);
  }
}

function columnHtml(fragments: YerushalmiDafFragment[]): string {
  // References originate in validated source coordinates, never user input.
  return fragments.map((f) => `<p data-ref="${f.ref}">${f.he}</p>`).join('\n');
}
export async function loadYerushalmiDaf(
  catalog: YerushalmiDafCatalog,
  page: string,
): Promise<YerushalmiDafPage> {
  const refs = catalog.refs[page];
  if (!refs?.length || refs.length > 3) return invalid();
  const index = catalog.pages.indexOf(page);
  const next = catalog.pages[index + 1] ?? null;
  const ranges = await Promise.all(
    refs.map(async (ref) => parseDafRange(await fetchDafSource(dafSourceUrl(ref)), ref)),
  );
  const segments = ranges.flatMap((r) => r.fragments);
  const nextStart = next ? catalog.refs[next][0].split('-')[0] : null;
  const lastRange = refs[refs.length - 1].slice(YERUSHALMI_BOOK.length + 1).split('-');
  const lastStart = lastRange[0].split(':');
  const lastSuffix = (lastRange[1] ?? lastRange[0]).split(':');
  const expectedEnd = `${YERUSHALMI_BOOK} ${[...lastStart.slice(0, 3 - lastSuffix.length), ...lastSuffix].join(':')}`;
  const requireEnd = expectedEnd === nextStart;
  const fragments = cutVilnaPage(segments, page, next, requireEnd);
  const sourceRefs = new Set(fragments.map((f) => f.ref));
  const defs = yerushalmiCommentaryColumns(catalog.tractate) ?? invalid();
  const commentaries: YerushalmiDafCommentary[] = await Promise.all(
    defs.map(async ({ id, title, heTitle }, i) => {
      const def = { id, title, heTitle, column: i === 0 ? ('inner' as const) : ('outer' as const) };
      try {
        const parts = await Promise.all(
          refs.map(async (ref) => {
            const commentaryRef = `${def.title} on ${ref}`;
            const part = parseDafRange(
              await fetchDafSource(dafSourceUrl(commentaryRef, true)),
              commentaryRef,
              true,
            );
            if (part.omitted) await confirmNoComments(def.title, part.omitted);
            return part;
          }),
        );
        const comments = parts
          .flatMap((part) => part.fragments)
          .map((f) => ({
            ...f,
            sourceRef: f.ref.slice(`${def.title} on `.length).replace(/:\d+$/, ''),
          }))
          .filter((f) => sourceRefs.has(f.sourceRef) && f.he.trim());
        return {
          ...def,
          placement: 'source-segment',
          availability: comments.length ? 'available' : 'empty',
          fragments: comments,
          source: parts[0].source,
        };
      } catch {
        return {
          ...def,
          placement: 'source-segment',
          availability: 'unavailable',
          fragments: [],
          source: null,
        };
      }
    }),
  );
  return {
    tractate: 'Berakhot',
    page,
    previous: catalog.pages[index - 1] ?? null,
    next,
    ref: refs[0],
    refs,
    fragments,
    columns: {
      main: columnHtml(fragments),
      inner: columnHtml(commentaries[0].fragments),
      outer: columnHtml(commentaries[1].fragments),
    },
    commentaries,
    source: ranges[0].source,
    warnings: [
      'Commentaries follow source segments, not exact printed-page or word positions. A boundary segment’s comments may appear on both pages.',
      'English is omitted for passages split between two pages.',
    ],
  };
}

/** Mount exactly at /api/yerushalmi-daf; no KV or generation dependencies. */
export const yerushalmiDafRoutes = new Hono<{ Bindings: Pick<Bindings, 'APP_ENV'> }>();
const requirePilot: MiddlewareHandler<{ Bindings: Pick<Bindings, 'APP_ENV'> }> = async (
  c,
  next,
) => {
  c.header('Cache-Control', 'no-store');
  if (c.env.APP_ENV !== 'staging' && c.env.APP_ENV !== 'local')
    return c.json({ error: 'not_found' }, 404);
  await next();
};
yerushalmiDafRoutes.use('/catalog', requirePilot);
yerushalmiDafRoutes.use('/:tractate/:page', requirePilot);
yerushalmiDafRoutes.onError((error, c) => {
  const code = error instanceof YerushalmiSourceError ? error.code : 'source_unavailable';
  return c.json(
    { error: code },
    code === 'source_timeout' ? 504 : code === 'invalid_source' ? 502 : 503,
  );
});
yerushalmiDafRoutes.get('/catalog', async (c) =>
  c.json(parseVilnaCatalog(await fetchDafSource(VILNA_INDEX_URL))),
);
yerushalmiDafRoutes.get('/:tractate/:page', async (c) => {
  if (c.req.param('tractate') !== 'Berakhot') return c.json({ error: 'not_found' }, 404);
  const page = c.req.param('page');
  if (vilnaPageNumber(page) === null) return c.json({ error: 'invalid_address' }, 400);
  const catalog = parseVilnaCatalog(await fetchDafSource(VILNA_INDEX_URL));
  if (!catalog.refs[page]) return c.json({ error: 'out_of_range' }, 404);
  return c.json(await loadYerushalmiDaf(catalog, page));
});
