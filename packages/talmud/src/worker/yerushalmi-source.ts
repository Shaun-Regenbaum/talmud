/**
 * Yerushalmi pages for the shared reader and the shared note writers.
 *
 * The Bavli loaders in source-cache.ts (page text, segments, commentaries) call
 * into this file when the tractate is a Yerushalmi tractate such as
 * "Jerusalem Talmud Berakhot", and hand back the same shapes they return for a
 * Bavli page. Everything above those loaders (the reader, the note writers, the
 * cache keys) then works on the Yerushalmi unchanged. Bavli tractates never
 * reach this file.
 *
 * Page numbers are the Vilna edition's. The text is Guggenheimer's edition, cut
 * at the Vilna page markers; the side columns are Penei Moshe and the tractate's
 * outer commentary (see yerushalmiCommentaryColumns).
 */

import { type Node as HtmlNode, NodeType, parse } from 'node-html-parser';
import berakhotFlow from '../lib/data/yerushalmi-flow-berakhot.json';
import type { RishonimBundle, TalmudPageData } from '../lib/sefref/sefaria/client';
import { yerushalmiBaseTractate } from '../lib/sefref/tractates';
import {
  vilnaPageLabel,
  vilnaPageNumber,
  type YerushalmiDafCatalog,
  type YerushalmiDafPage,
} from '../lib/yerushalmi-daf';
import {
  compareNoteAddress,
  type FlowNote,
  type FlowRange,
  flowColumn,
  flowRoom,
  parseFlowPlan,
  type YerushalmiFlowPlan,
} from '../lib/yerushalmi-flow';
import { coalesce } from './coalesce';
import {
  fetchDafSource,
  loadYerushalmiDaf,
  parseVilnaCatalog,
  VILNA_INDEX_URL,
} from './yerushalmi-daf';

const TTL_30_DAYS = 60 * 60 * 24 * 30;

/** One saved copy per page and one of the page index. `v1`: Guggenheimer text,
 *  Penei Moshe inner, per-tractate outer commentary (PR #966). */
export function keyForYerushalmiPage(tractate: string, page: string): string {
  return `yerushalmi-daf:v1:${tractate}:${page}`;
}
export function keyForYerushalmiCatalog(tractate: string): string {
  return `yerushalmi-vilna:v1:${tractate}`;
}

async function readJson<T>(cache: KVNamespace | undefined, key: string): Promise<T | null> {
  if (!cache) return null;
  try {
    const raw = await cache.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function writeJson(cache: KVNamespace | undefined, key: string, value: unknown) {
  if (!cache) return;
  try {
    await cache.put(key, JSON.stringify(value), { expirationTtl: TTL_30_DAYS });
  } catch (err) {
    console.warn(`[yerushalmi-source] KV put failed for ${key}:`, err);
  }
}

async function getCatalogCached(
  cache: KVNamespace | undefined,
  tractate: string,
): Promise<YerushalmiDafCatalog> {
  const key = keyForYerushalmiCatalog(tractate);
  const hit = await readJson<YerushalmiDafCatalog>(cache, key);
  if (hit?.pages?.length && hit.refs) return hit;
  const catalog = parseVilnaCatalog(await fetchDafSource(VILNA_INDEX_URL));
  await writeJson(cache, key, catalog);
  return catalog;
}

/**
 * The Yerushalmi page, from the saved copy or fetched from Sefaria and saved.
 * Null for a name that is not a supported Yerushalmi tractate, a page outside
 * it, or a fetch that failed (the caller treats that like any missing source).
 */
export function getYerushalmiPageCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
): Promise<YerushalmiDafPage | null> {
  // The page loader only knows Berakhot so far.
  if (yerushalmiBaseTractate(tractate) !== 'Berakhot') return Promise.resolve(null);
  // Many note writers open the same page at once; fetch it once.
  return coalesce(`yerushalmi-page:${tractate}:${page}`, async () => {
    const key = keyForYerushalmiPage(tractate, page);
    const hit = await readJson<YerushalmiDafPage>(cache, key);
    if (hit?.fragments?.length) return hit;
    try {
      const catalog = await getCatalogCached(cache, tractate);
      if (!catalog.refs[page]) return null;
      const loaded = await loadYerushalmiDaf(catalog, page);
      // Save only a complete page. One with a commentary that failed to load is
      // used for this request and fetched again on the next.
      if (!commentaryMissing(loaded)) await writeJson(cache, key, loaded);
      return loaded;
    } catch (err) {
      console.warn(`[yerushalmi-source] load failed for ${tractate} ${page}:`, err);
      return null;
    }
  });
}

/** True when a side commentary could not be fetched (not merely empty on this page). */
export function commentaryMissing(page: YerushalmiDafPage): boolean {
  return page.commentaries.some((c) => c.availability === 'unavailable');
}

/**
 * Hebrew abbreviation marks written with keyboard quotes (ס"ל, מתני') turned
 * into the Hebrew gershayim and geresh (ס״ל, מתני׳). Penei Moshe and Sirilio
 * use keyboard quotes; a note writer that quotes them copies the bare `"`
 * into its JSON answer, which then cannot be read. Only a quote touching
 * Hebrew letters changes. Apply it to text, not markup (see cleanYerushalmiHtml).
 */
export function hebrewQuoteMarks(text: string): string {
  return text
    .replace(/([\u05D0-\u05EA][\u0591-\u05C7]*)"(?=[\u05D0-\u05EA])/g, '$1\u05F4')
    .replace(/([\u05D0-\u05EA][\u0591-\u05C7]*)'/g, '$1\u05F3');
}

/**
 * Source HTML as the page should show it: the translator's footnotes and the
 * empty Vilna page markers removed, abbreviation marks made Hebrew, the rest
 * of the markup kept.
 */
export function cleanYerushalmiHtml(html: string): string {
  const root = parse(html);
  for (const el of root.querySelectorAll('sup, .footnote, .footnote-marker, script, style'))
    el.remove();
  for (const el of root.querySelectorAll('i')) {
    if (el.getAttribute('data-overlay')) el.remove();
  }
  // Text only: an attribute value in single quotes can end in a Hebrew letter.
  const marks = (node: HtmlNode) => {
    for (const child of node.childNodes) {
      if (child.nodeType === NodeType.TEXT_NODE) child.rawText = hebrewQuoteMarks(child.rawText);
      else marks(child);
    }
  };
  marks(root);
  return root.toString();
}

/** The saved page only, never fetched: for reads that must not add a remote call. */
export async function readSavedYerushalmiPage(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
): Promise<YerushalmiDafPage | null> {
  const hit = await readJson<YerushalmiDafPage>(cache, keyForYerushalmiPage(tractate, page));
  return hit?.fragments?.length ? hit : null;
}

/** Hebrew words with vowels, cantillation and punctuation removed, for word-for-word checks. */
export function normalizeHebrewWords(text: string): string[] {
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/[־‐-―]/g, ' ')
    .replace(/[֑-ֽֿ-ׇ]/g, '')
    .replace(/[׳‘’`]/g, "'")
    .replace(/[״“”]/g, '"')
    .replace(/[^א-ת'"\s]/g, ' ')
    .split(/\s+/)
    .map((word) => word.replace(/^['"]+/, '').replace(/"+$/, ''))
    .filter((word) => /[א-ת]/.test(word));
}

const ATTACHED_PREFIX = /^[ודלבהכשמ]{1,2}$/;

/** Whether `phrase` occurs as consecutive whole words in `words`. The first
 *  word may carry one or two attached prefix letters ("ורבי" for "רבי"). */
function containsPhrase(words: readonly string[], target: readonly string[]): boolean {
  if (!target.length) return false;
  const first = (word: string) =>
    word === target[0] ||
    (word.endsWith(target[0]) &&
      ATTACHED_PREFIX.test(word.slice(0, word.length - target[0].length)));
  for (let i = 0; i + target.length <= words.length; i++) {
    if (first(words[i]) && target.every((w, j) => j === 0 || words[i + j] === w)) return true;
  }
  return false;
}

/**
 * A commentary note opens by quoting the words it explains, in bold. Notes are
 * filed by passage, and a passage can be split between two printed pages. On a
 * split passage, keep a note only when the words it quotes are printed on this
 * page; otherwise it explains lines the reader cannot see, and the note writers
 * would describe text from the neighboring page.
 */
export function quotesPrintedText(noteHtml: string, printedWords: readonly string[]): boolean {
  const lead = /^\s*<b>([\s\S]*?)<\/b>/.exec(noteHtml)?.[1];
  if (!lead) return false;
  const words = normalizeHebrewWords(lead).filter((w) => !/^ו?(כו|גו)'$/.test(w));
  return containsPhrase(printedWords, words.slice(0, 3));
}

/** One commentary note placed on this page's passages, or dropped. */
interface PlacedComment {
  title: string;
  heTitle: string;
  column: 'inner' | 'outer';
  /** Zero-based index of the passage on this page. */
  segIdx: number;
  /** The note's number within its passage (1-based, from its Sefaria ref). */
  noteNo: number;
  sourceRef: string;
  he: string;
}

/**
 * Every commentary note that belongs on this page, in page order, with the
 * notes on a split passage that explain the neighboring page left out.
 */
export function placedComments(page: YerushalmiDafPage): PlacedComment[] {
  const indexOf = new Map(page.fragments.map((f, i) => [f.ref, i]));
  const printed = page.fragments.map((f) => normalizeHebrewWords(cleanYerushalmiHtml(f.he)));
  const out: PlacedComment[] = [];
  for (const c of page.commentaries) {
    for (const f of c.fragments) {
      const segIdx = indexOf.get(f.sourceRef);
      if (segIdx === undefined) continue;
      if (page.fragments[segIdx].partial && !quotesPrintedText(f.he, printed[segIdx])) continue;
      const he = cleanYerushalmiHtml(f.he).trim();
      if (!he) continue;
      out.push({
        title: c.title,
        heTitle: c.heTitle,
        column: c.column,
        segIdx,
        noteNo: Number(/:(\d+)$/.exec(f.ref)?.[1] ?? 0),
        sourceRef: f.ref,
        he,
      });
    }
  }
  return out;
}

/** The page text in the shape the Bavli reader loads, with the inner and outer
 *  commentaries in the two side columns. A piece key is "S:P": passage S on this
 *  page and note P on it, both 1-based, like Sefaria's Rashi keys on a Bavli page. */
export function yerushalmiPageData(page: YerushalmiDafPage): TalmudPageData {
  const comments = placedComments(page);
  const column = (side: 'inner' | 'outer') => {
    const notes = comments.filter((c) => c.column === side);
    if (!notes.length) return undefined;
    const pieces = notes.map((n) => n.he);
    return {
      hebrew: pieces.join(' '),
      english: '',
      pieces,
      pieceKeys: notes.map((n) => `${n.segIdx + 1}:${n.noteNo}`),
    };
  };
  const segs = yerushalmiSegments(page);
  return {
    mainText: { hebrew: segs.he.join(' '), english: segs.en.filter(Boolean).join(' ') },
    rashi: column('inner'),
    tosafot: column('outer'),
  };
}

/** Saved flow plans (see yerushalmi-flow.ts), by tractate. */
const FLOW_PLANS: Readonly<Record<string, YerushalmiFlowPlan>> = {
  'Jerusalem Talmud Berakhot': parseFlowPlan(berakhotFlow),
};

/** Page labels from `from` to `to`, inclusive, in Vilna order. */
function pagesFrom(from: string, to: string): string[] {
  const start = vilnaPageNumber(from);
  const end = vilnaPageNumber(to);
  if (start === null || end === null || start > end || end - start > 6) return [to];
  return Array.from({ length: end - start + 1 }, (_, i) => vilnaPageLabel(start + i));
}

/**
 * The page as the reader shows it. Each side column holds the notes the flow
 * plan gives this page, so a long commentary runs over onto the next pages the
 * way a printed book does, instead of piling up beside the passage it
 * explains. A note carried over from an earlier page has no passage here to
 * point at, so its piece key is "0:n". A column falls back to the notes on
 * this page's own passages (as in yerushalmiPageData) when there is no plan
 * for the page, an earlier page cannot be read, or that column's commentary
 * could not be read on one of the pages it draws from. The other column keeps
 * its plan.
 */
export async function yerushalmiDisplayData(
  cache: KVNamespace | undefined,
  tractate: string,
  page: YerushalmiDafPage,
): Promise<TalmudPageData> {
  const plan = FLOW_PLANS[tractate]?.pages[page.page];
  if (!plan) return yerushalmiPageData(page);
  const loaded = await Promise.all(
    pagesFrom(plan.from, page.page).map((label) =>
      label === page.page ? page : getYerushalmiPageCached(cache, tractate, label),
    ),
  );
  const byPassage = yerushalmiPageData(page);
  if (loaded.some((p) => !p)) return byPassage;
  const ready = (side: 'inner' | 'outer') =>
    loaded.every(
      (p) =>
        (p as YerushalmiDafPage).commentaries.find((c) => c.column === side)?.availability !==
        'unavailable',
    );
  const passageHere = new Map(page.fragments.map((f, i) => [f.ref, i]));
  const column = (side: 'inner' | 'outer', range: FlowRange) => {
    if (!range) return undefined;
    const notes = new Map<string, { he: string; key: string }>();
    for (const p of loaded) {
      for (const c of (p as YerushalmiDafPage).commentaries) {
        if (c.column !== side) continue;
        for (const f of c.fragments) {
          const address = addressOf(f.ref);
          if (!address || notes.has(address)) continue;
          if (compareNoteAddress(address, range[0]) < 0) continue;
          if (compareNoteAddress(address, range[1]) > 0) continue;
          const he = cleanYerushalmiHtml(f.he).trim();
          if (!he) continue;
          const at = passageHere.get(f.sourceRef);
          const noteNo = address.split(':')[3];
          notes.set(address, { he, key: at === undefined ? `0:${noteNo}` : `${at + 1}:${noteNo}` });
        }
      }
    }
    const ordered = [...notes.entries()]
      .sort(([a], [b]) => compareNoteAddress(a, b))
      .map(([, n]) => n);
    if (!ordered.length) return undefined;
    return {
      hebrew: ordered.map((n) => n.he).join(' '),
      english: '',
      pieces: ordered.map((n) => n.he),
      pieceKeys: ordered.map((n) => n.key),
    };
  };
  return {
    mainText: byPassage.mainText,
    rashi: ready('inner') ? column('inner', plan.inner) : byPassage.rashi,
    tosafot: ready('outer') ? column('outer', plan.outer) : byPassage.tosafot,
  };
}

/** One entry per passage on the page. English only for passages printed whole. */
export function yerushalmiSegments(page: YerushalmiDafPage): { he: string[]; en: string[] } {
  return {
    he: page.fragments.map((f) => cleanYerushalmiHtml(f.he)),
    en: page.fragments.map((f) => (f.en ? cleanYerushalmiHtml(f.en) : '')),
  };
}

/** The commentary notes as the note writers read them: each note filed under
 *  its commentator's name and tied to the passage it explains. */
export function yerushalmiCommentBundle(page: YerushalmiDafPage): RishonimBundle {
  return placedComments(page).map((c) => ({
    label: c.title,
    ref: c.sourceRef,
    hebrew: c.he,
    english: '',
    segStart: c.segIdx,
    segEnd: c.segIdx,
  }));
}

/** The commentary list the reader's commentary picker shows, in the shape
 *  fetchCommentaryWorks returns for a Bavli page. */
export function yerushalmiCommentaryWorks(page: YerushalmiDafPage, tractate: string) {
  const comments = placedComments(page);
  const works = page.commentaries
    .map((c) => {
      const mine = comments.filter((n) => n.title === c.title);
      return {
        title: c.title,
        titleHe: c.heTitle,
        count: mine.length,
        comments: mine.map((n) => ({
          anchorRef: page.fragments[n.segIdx].ref,
          anchorSegIdx: n.segIdx,
          sourceRef: n.sourceRef,
          textHe: n.he,
          textEn: '',
        })),
      };
    })
    .filter((w) => w.count > 0);
  return { works, tractate, page: page.page, fetchedAt: new Date().toISOString() };
}

/** Words in a piece of Yerushalmi HTML, as shown. */
export function yerushalmiWords(html: string): number {
  return normalizeHebrewWords(cleanYerushalmiHtml(html)).length;
}

const addressOf = (ref: string) => /(\d+:\d+:\d+:\d+)$/.exec(ref)?.[1] ?? '';

/**
 * Every note of one side column across a run of consecutive pages, in reading
 * order, each with the page that owns it: the page that prints its passage, or,
 * for a passage split between pages, the page whose words the note quotes (the
 * first page of the passage when it quotes neither). Owners never go backwards,
 * so a note is never shown before an earlier one. Used to build a flow plan.
 */
export function commentaryFlowNotes(
  pages: readonly YerushalmiDafPage[],
  column: 'inner' | 'outer',
): FlowNote[] {
  const seen = new Map<string, { candidates: number[]; quoted: number | null; words: number }>();
  pages.forEach((page, p) => {
    const commentary = page.commentaries.find((c) => c.column === column);
    if (!commentary) return;
    const printed = new Map(
      page.fragments.map((f) => [f.ref, normalizeHebrewWords(cleanYerushalmiHtml(f.he))]),
    );
    const partial = new Set(page.fragments.filter((f) => f.partial).map((f) => f.ref));
    for (const note of commentary.fragments) {
      const address = addressOf(note.ref);
      const words = printed.get(note.sourceRef);
      if (!address || !words || !cleanYerushalmiHtml(note.he).trim()) continue;
      const entry = seen.get(address) ?? {
        candidates: [],
        quoted: null,
        words: yerushalmiWords(note.he),
      };
      entry.candidates.push(p);
      const here = !partial.has(note.sourceRef) || quotesPrintedText(note.he, words);
      if (here && entry.quoted === null) entry.quoted = p;
      seen.set(address, entry);
    }
  });
  const notes = [...seen.entries()]
    .sort(([a], [b]) => compareNoteAddress(a, b))
    .map(([address, e]) => ({
      address,
      owner: e.quoted ?? e.candidates[0],
      words: e.words,
    }));
  for (let i = 1; i < notes.length; i++) {
    if (notes[i].owner < notes[i - 1].owner) notes[i].owner = notes[i - 1].owner;
  }
  return notes;
}

/**
 * Build a tractate's flow plan from every one of its pages, in order. Used by
 * scripts/build-yerushalmi-flow.mjs; the result is saved under src/lib/data.
 */
export function buildFlowPlan(
  tractate: string,
  labels: readonly string[],
  pages: readonly YerushalmiDafPage[],
): YerushalmiFlowPlan {
  const main = pages.map((page) => page.fragments.reduce((n, f) => n + yerushalmiWords(f.he), 0));
  const notes = {
    inner: commentaryFlowNotes(pages, 'inner'),
    outer: commentaryFlowNotes(pages, 'outer'),
  };
  const total = (list: FlowNote[]) => list.reduce((n, note) => n + note.words, 0);
  const room = flowRoom(main, total(notes.inner), total(notes.outer));
  const shown = {
    inner: flowColumn(notes.inner, main, room.inner),
    outer: flowColumn(notes.outer, main, room.outer),
  };
  const ownerOf = new Map(
    [...notes.inner, ...notes.outer].map((n) => [n.address, n.owner] as const),
  );
  const range = (list: string[]): FlowRange =>
    list.length ? [list[0], list[list.length - 1]] : null;
  const title = (column: 'inner' | 'outer') =>
    pages.flatMap((p) => p.commentaries).find((c) => c.column === column)?.title ?? '';
  const out: YerushalmiFlowPlan['pages'] = {};
  labels.forEach((label, i) => {
    const firsts = [shown.inner[i][0], shown.outer[i][0]].filter(Boolean);
    const from = Math.min(i, ...firsts.map((a) => ownerOf.get(a) ?? i));
    out[label] = { from: labels[from], inner: range(shown.inner[i]), outer: range(shown.outer[i]) };
  });
  return { tractate, titles: { inner: title('inner'), outer: title('outer') }, room, pages: out };
}
