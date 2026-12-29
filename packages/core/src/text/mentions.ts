/**
 * The house rule for Hebrew inside English, French or Spanish prose:
 *   - the first mention of a name or term is its Hebrew, with the reader's
 *     language in parentheses: רבי יוחנן (Rabbi Yoḥanan);
 *   - every later mention is the Hebrew alone. A one-word term that is an
 *     ordinary word ("halachic") stays in the reader's language after its
 *     first mention.
 */
import type { ProseLanguage } from './languages';
import {
  applyEdits,
  type Edit,
  fullTitle,
  HE_LETTER,
  heKey,
  isHebrewOnly,
  keyOf,
  NAME_LINKS,
  NIKUD,
  phraseKey,
  startsUpper,
  wordsOf,
} from './phrases';

/** One name or term: how the prose writes it, and its Hebrew. */
export interface ProseItem {
  /** The words in the prose's own language. */
  local: string;
  he: string;
  kind: 'name' | 'term';
  /** A fixed romanization (Rashi, baraita): matches in lower case too. */
  transliteration?: boolean;
  /** An ordinary word ("blessing"): matches only right beside its own Hebrew. */
  requireGloss?: boolean;
  /** Read in one direction only: these words get this Hebrew, but this Hebrew
   *  standing in the text is not taken for them. A name's letters are often an
   *  ordinary word too: אדם is Adam, and אָדֹם is "red". */
  localOnly?: boolean;
}

/** An item as indexed, with every spelling given for it. */
interface Entry extends ProseItem {
  spellings: readonly string[];
}

/** Items ready for lookup. Compile a list once and reuse it for every
 *  paragraph it applies to. */
export interface ItemIndex {
  local: ReadonlyMap<string, Entry>;
  /** By Hebrew: the first item given, whose spelling and label win. */
  he: ReadonlyMap<string, Entry>;
  longest: number;
}

export function indexItems(items: readonly ProseItem[], language: ProseLanguage): ItemIndex {
  const local = new Map<string, Entry>();
  const he = new Map<string, Entry>();
  let longest = 0;
  for (const it of items) {
    const written = it.local.replace(language.article, '').trim();
    const words = wordsOf(written, language);
    // One way to write a title and an abbreviation: רבי, and רש״י not רש"י.
    const hebrew = fullTitle(it.he.replace(NIKUD, '').trim()).replace(/"/g, '״').replace(/'/g, '׳');
    const key = phraseKey(words);
    if (!key || !HE_LETTER.test(hebrew)) continue;
    const item: Entry = { ...it, local: written, he: hebrew, spellings: [written] };
    const prior = local.get(key);
    // The first Hebrew given for a phrase wins.
    if (prior && heKey(prior.he) !== heKey(hebrew)) continue;
    if (prior) {
      prior.transliteration ||= item.transliteration;
      prior.spellings = [...prior.spellings, written];
      if (item.transliteration) prior.requireGloss = false;
    } else local.set(key, item);
    const hk = heKey(hebrew);
    if (!item.localOnly && !he.has(hk)) he.set(hk, item);
    longest = Math.max(longest, words.length, hk.split(' ').length);
  }
  return { local, he, longest };
}

const insideParen = (text: string, at: number): boolean =>
  text.lastIndexOf('(', at) > text.lastIndexOf(')', at);

/** Whether a quote mark closes an earlier opener rather than marking
 *  possession. */
function closesQuote(text: string, at: number): boolean {
  const close = text[at];
  const open = ({ '’': '‘', '”': '“', "'": "'", '"': '"' } as Record<string, string>)[close];
  if (!open || /\p{L}/u.test(text[at + 1] ?? '')) return false;
  let inside = false;
  for (let i = 0; i < at; i++) {
    const c = text[i];
    if (c === open && (i === 0 || /[\s([{,:;]/.test(text[i - 1])) && !/\s/.test(text[i + 1] ?? ''))
      inside = true;
    else if (inside && c === close && !/\p{L}/u.test(text[i + 1] ?? '')) inside = false;
  }
  return inside;
}

interface Mention {
  start: number;
  end: number;
  /** Characters of the words themselves: the longest match wins an overlap. */
  length: number;
  script: 'local' | 'he';
  item: ProseItem;
  /** The words as written, for the first mention's parentheses. */
  written?: string;
  poss?: string;
  quote?: string;
  /** A parenthesis already follows (Hebrew mentions only). */
  glossed?: boolean;
}

/** Look a phrase up in every list, the earlier list winning. */
function find(indexes: readonly ItemIndex[], key: string, side: 'local' | 'he'): Entry | undefined {
  let hit: Entry | undefined;
  for (const index of indexes) {
    const it = index[side].get(key);
    if (!it) continue;
    if (!hit) hit = it;
    else if (heKey(it.he) === heKey(hit.he)) {
      // The same pair from two lists: what either is sure of holds.
      if (it.kind === 'name' && hit.kind !== 'name') hit = { ...hit, kind: 'name' };
      if (hit.requireGloss && !it.requireGloss) hit = { ...hit, requireGloss: false };
      if (it.transliteration)
        hit = {
          ...hit,
          transliteration: true,
          requireGloss: false,
          spellings: [...hit.spellings, ...it.spellings],
        };
    }
  }
  return hit;
}

const letters = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\p{M}'’]/gu, '');

/** The same word, accents and all: Italian "Sarà" (it will be) is not Sara.
 *  Only capitals and the style of the apostrophe may differ. */
const exactly = (s: string): string => s.normalize('NFC').toLowerCase().replace(/[’ʼ]/g, "'");

/** A fixed romanization of one word is close to ordinary words, so it needs
 *  more than the fold: Rema needs its capital, and challa its exact letters
 *  (Spanish "halla" is "finds"). */
function spelledLike(written: string, entry: string): boolean {
  if (/[\s-]/.test(entry)) return true;
  if (/^\p{Lu}/u.test(entry)) return /^\p{Lu}/u.test(written);
  return letters(written) === letters(entry);
}

const wordCount = (s: string): number => s.trim().split(/\s+/).length;

/** Rewrite one paragraph to the house rule. Lists are tried in order.
 *  Idempotent. */
export function hebrewFirst(
  text: string,
  indexes: readonly ItemIndex[],
  language: ProseLanguage,
): string {
  const longest = Math.max(0, ...indexes.map((x) => x.longest));
  if (!text || longest === 0) return text;
  const words = wordsOf(text, language);
  /** The spelling and label every mention of this Hebrew uses. */
  const canonical = (he: string): Entry | undefined => find(indexes, heKey(he), 'he');
  const mentions: Mention[] = [];

  for (let i = 0; i < words.length; i++) {
    const at = words[i].start;
    if (insideParen(text, at)) continue;
    for (let n = 1; n <= longest && i + n <= words.length; n++) {
      if (n > 1 && !words[i + n - 1].gap) break;
      const last = words[i + n - 1];
      const key = phraseKey(words.slice(i, i + n));
      let end = last.end;
      const next = words[i + n];
      if (words[i].he) {
        // Only a whole run of Hebrew is a mention. A name inside a longer
        // Hebrew phrase or quotation is part of that phrase.
        if (words[i].gap || next?.gap) continue;
        const item = find(indexes, key, 'he');
        if (!item) continue;
        const quote = closesQuote(text, end) ? text[end] : undefined;
        const after = !quote && text.slice(end).match(/^['’]s(?![\p{L}])/u)?.[0];
        end += (quote ?? (after || '')).length;
        const paren = text.slice(end).match(/^\s*\(([^()]*)\)/);
        const inner = paren?.[1].trim().replace(/['’]s?$/, '') ?? '';
        const own = inner ? find(indexes, keyOf(inner, language), 'local') : undefined;
        const ownGloss = !!own && heKey(own.he) === key;
        if (paren && ownGloss) end += paren[0].length;
        mentions.push({
          start: at,
          end,
          length: last.end - at,
          script: 'he',
          item,
          quote,
          glossed: !!paren,
          written: ownGloss ? paren?.[1] : undefined,
          poss: after || (ownGloss ? paren?.[1].match(/['’]s?$/)?.[0] : undefined),
        });
        continue;
      }
      const item = find(indexes, key, 'local');
      if (!item) continue;
      const written = text.slice(at, end);
      if (item.localOnly) {
        // Its exact letters: the fold that joins two spellings of a sage's name
        // also joins Авраам to Аврам, who are two names here.
        if (!item.spellings.some((entry) => exactly(written) === exactly(entry))) continue;
        // A book and its place ("Isaiah 6:1", "Shabbat 119b") is a reference,
        // and "Nile-fed" is one word.
        if (/^\s+\d/.test(text.slice(end)) || /^-\p{L}/u.test(text.slice(end))) continue;
        if (/\p{L}-$/u.test(text.slice(0, at))) continue;
      }
      if (item.kind === 'name') {
        if (!item.transliteration) {
          if (!/^\p{Lu}/u.test(written)) continue;
          // Part of a longer name: "Rav" in "Rav Papa", "Rabbi Elazar" in
          // "Rabbi Elazar ben Pedat", "Yochanan" in "Rabbi Yochanan".
          if (next?.gap && (startsUpper(text, next) || NAME_LINKS.has(next.key))) continue;
          const before = words[i].gap && words[i - 1].key;
          if (before && (language.titles.has(before) || NAME_LINKS.has(before))) continue;
        } else if (!item.spellings.some((entry) => spelledLike(written, entry))) continue;
        else if (
          // Rosh Hashanah, Rosh Chodesh and Rosh Yeshiva are not the commentator.
          /^rosh$/i.test(written) &&
          next?.gap &&
          (startsUpper(text, next) || /^(?:ha|.*hana|.*hodesh)$/.test(next.key))
        )
          continue;
      }
      const quote = closesQuote(text, end) ? text[end] : undefined;
      const poss =
        !quote && (item.kind === 'name' || item.localOnly)
          ? text.slice(end).match(/^['’]s?(?![\p{L}])/u)?.[0]
          : undefined;
      end += (quote ?? poss ?? '').length;
      const paren = text.slice(end).match(/^\s*\(([^()]*)\)/);
      const ownParen = !!paren && isHebrewOnly(paren[1]) && heKey(paren[1]) === heKey(item.he);
      // "Yaakov (Jacob)": the same name twice. The parenthesis is its label.
      const twice =
        paren && item.localOnly ? find(indexes, keyOf(paren[1], language), 'local') : undefined;
      const relabel = !!twice && heKey(twice.he) === heKey(item.he);
      if (item.requireGloss && !ownParen) continue;
      if (paren && (ownParen || relabel)) end += paren[0].length;
      mentions.push({
        start: at,
        end,
        length: last.end - at,
        script: 'local',
        item: { ...item, he: canonical(item.he)?.he ?? item.he },
        written: relabel ? paren?.[1].trim() : written,
        poss,
        quote,
      });
    }
  }

  const claimed: Mention[] = [];
  for (const mn of mentions.sort((a, b) => b.length - a.length)) {
    if (!claimed.some((c) => mn.start < c.end && mn.end > c.start)) claimed.push(mn);
  }
  claimed.sort((a, b) => a.start - b.start);

  const edits: Edit[] = [];
  /** How many words of each item have been explained so far. */
  const explained = new Map<string, number>();
  for (const mn of claimed) {
    const { item, start, end } = mn;
    const key = heKey(item.he);
    // A longer wording than the one explained says something more ("four primary
    // categories" after "primary categories"), so it is explained again.
    const size = (mn.written ?? '').trim().split(/\s+/).length;
    const known = explained.get(key);
    const first = known === undefined || (mn.script === 'local' && size > known);
    explained.set(key, Math.max(known ?? 0, mn.written ? size : 0, wordCount(item.local)));
    const poss = mn.poss ?? '';
    const quote = mn.quote ?? '';
    const replace = (ins: string) => edits.push({ at: start, del: end - start, ins });
    if (mn.script === 'he') {
      if (first && !mn.glossed) {
        if (poss) replace(`${item.he} (${item.local}${poss})`);
        else edits.push({ at: end, del: 0, ins: ` (${item.local})` });
      } else if (!first && mn.written) replace(`${item.he}${poss}${quote}`);
      continue;
    }
    const local = `${mn.written}${poss}`;
    const hebrewLater = item.kind === 'name' || /\s/.test(item.local);
    if (first) replace(`${item.he}${quote} (${local})`);
    else if (hebrewLater) replace(`${item.he}${poss}${quote}`);
    else replace(`${local}${quote}`);
  }
  return applyEdits(text, edits);
}
