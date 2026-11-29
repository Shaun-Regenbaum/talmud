/**
 * Attribution grounding for commentary summaries.
 *
 * The model is asked to return claims, not prose. Each claim names the source
 * it comes from and copies the words it relies on. This file checks that, with
 * no model call:
 *
 *   1. The named source is one of the sources we actually passed in.
 *   2. The copied words really appear in THAT source's text (not in another
 *      commentator, not elsewhere on the daf).
 *   3. If the sentence names a hermeneutic rule or a d'oraita / d'rabbanan
 *      label, that source's text uses the matching Hebrew or Aramaic term.
 *
 * A claim that fails any check is dropped. The reader sees only what passed.
 * Pure functions, no env, so it is unit-testable.
 */

import { normalizeHebrew } from '../place/verbatim';

/** One piece of source text a claim may be attributed to. */
export interface AttributionSource {
  /** Name the model must use, e.g. "Rashi", "Tosafot", "Gemara". */
  name: string;
  /** Plain Hebrew/Aramaic text (HTML already stripped). */
  he: string;
}

export interface Claim {
  source: string;
  quote: string;
  sentence: string;
}

export type DropReason =
  | 'unknown-source'
  | 'no-quote'
  | 'quote-not-in-source'
  | 'term-not-in-source'
  | 'names-other-source';

export interface GroundedClaim extends Claim {
  ok: boolean;
  reason?: DropReason;
  detail?: string;
}

/**
 * Terms a sentence may use, and the Hebrew/Aramaic words that justify it.
 * `en` matches the sentence (case-insensitive). `he` matches the source text
 * after normalisation. A term is only justified by words the source itself
 * uses; the model's own knowledge does not count.
 */
export const TERM_RULES: ReadonlyArray<{ id: string; en: RegExp; he: RegExp }> = [
  {
    id: 'gezera-shava',
    en: /gezer(?:a|ah|ei?rah)\s+sha(?:va|vah)|verbal analog/i,
    he: /גזירה שוה|גזרה שוה|גזירות שוות|גז"?ש|גמר|גמרי|גמירי|גמרינן|למדו בגזירה/,
  },
  {
    id: 'hekesh',
    en: /\bhekesh\b|\bheikesh\b|scriptural juxtaposition|\bjuxtapos/i,
    he: /היקש|הקש|מקיש|מקשי|הקישא|הקישו|הקיש/,
  },
  {
    id: 'kal-vachomer',
    en: /kal\s*[-']?\s*va[-']?\s*chomer|kal\s*v[a']?chomer|a fortiori|minor to major|lenient to stringent/i,
    he: /קל וחומר|קו"?ח|ק"ו|קל וחמר/,
  },
  {
    id: 'binyan-av',
    en: /binyan\s+av|bin'?yan\s+av|paradigm from|building a (?:father|paradigm)/i,
    he: /בנין אב|בניין אב|בנין אב/,
  },
  {
    id: 'ribui-miut',
    en: /\bribui\b|\bribbui\b|\bmiut\b|\bmi'ut\b/i,
    he: /ריבוי|רבוי|ריבה|מיעוט|מיעט|ריבויא|מיעוטא/,
  },
  {
    id: 'gezerat-hakatuv',
    en: /gezerat\s+ha-?katuv|decree of the (?:verse|torah)/i,
    he: /גזירת הכתוב|גזרת הכתוב/,
  },
  {
    id: 'doraita',
    en: /d['’]?oraita|de['’]?oraita|biblical(?:ly)? (?:law|obligation|level)|from the torah\b|torah law|torah-level/i,
    he: /דאורייתא|מדאורייתא|מן התורה|מהתורה|דאורית|דין תורה|דברי תורה/,
  },
  {
    id: 'drabbanan',
    en: /d['’]?rabbanan|de['’]?rabbanan|rabbinic(?:ally)?\b|by (?:the )?sages'? (?:decree|enactment)|from the sages\b/i,
    he: /דרבנן|מדרבנן|מדברי סופרים|דברי סופרים|תקנת|תקנו|גזרו|גזירת חכמים|דרבנו/,
  },
];

/** Names we recognise inside a sentence, for the cross-naming check. */
const KNOWN_NAMES = [
  'Rashi',
  'Tosafot',
  'Ramban',
  'Rashba',
  'Ritva',
  'Ran',
  'Rosh',
  'Meiri',
  'Rif',
  'Rabbeinu Chananel',
  'Rabbeinu Gershom',
  'Ri Migash',
  'Rabbenu Tam',
  'Maharsha',
  'Gemara',
  'Mishnah',
  'Mishna',
] as const;

/** Names a commentary work answers to, so "Chiddushei Ramban" == "Ramban". */
export function aliasesOf(workName: string): string[] {
  const w = workName.trim();
  const out = new Set<string>([w]);
  const map: Array<[RegExp, string[]]> = [
    [/ramban/i, ['Ramban']],
    [/rashba/i, ['Rashba']],
    [/ritva/i, ['Ritva']],
    [/^ran$/i, ['Ran']],
    [/^rosh$|commentary of the rosh/i, ['Rosh']],
    [/meiri/i, ['Meiri']],
    [/^rif$/i, ['Rif']],
    [/^rashi$/i, ['Rashi']],
    [/tosafot/i, ['Tosafot', 'Tosfot']],
    [/chananel/i, ['Rabbeinu Chananel', 'Rabbenu Chananel']],
    [/gershom/i, ['Rabbeinu Gershom', 'Rabbenu Gershom']],
    [/migash/i, ['Ri Migash']],
    [/chidushei halachot|maharsha/i, ['Maharsha']],
    [/^gemara$/i, ['Gemara', 'Talmud', 'Bavli']],
  ];
  for (const [re, names] of map) if (re.test(w)) for (const n of names) out.add(n);
  return [...out];
}

/** Does a normalised Hebrew text contain the normalised quote as one run? */
export function quoteInText(quote: string, text: string): boolean {
  const q = normalizeHebrew(quote);
  if (!q) return false;
  // Whole words only: pad with spaces so a quote cannot match half a word.
  return ` ${normalizeHebrew(text)} `.includes(` ${q} `);
}

/** Hebrew letters in a string (the quote must be real Hebrew, not English). */
function hebrewWordCount(s: string): number {
  return normalizeHebrew(s)
    .split(' ')
    .filter((w) => /[א-ת]/.test(w)).length;
}

export interface GroundOptions {
  /** Fewest Hebrew words a quote may have. Two words is the floor: a single
   *  common word proves nothing. */
  minQuoteWords?: number;
}

/** Check each claim. Never throws; a malformed claim is simply not ok. */
export function groundClaims(
  claims: unknown,
  sources: AttributionSource[],
  opts: GroundOptions = {},
): GroundedClaim[] {
  const minWords = opts.minQuoteWords ?? 2;
  if (!Array.isArray(claims)) return [];
  // Exact work names win. An alias ("Tosafot" for "Tosafot HaRosh") only fills a
  // name no work already holds, so a family member cannot steal the plain name.
  const byName = new Map<string, AttributionSource>();
  for (const s of sources) byName.set(s.name.toLowerCase(), s);
  for (const s of sources) {
    for (const a of aliasesOf(s.name))
      if (!byName.has(a.toLowerCase())) byName.set(a.toLowerCase(), s);
  }
  const out: GroundedClaim[] = [];
  for (const raw of claims) {
    const c = (raw ?? {}) as Partial<Claim>;
    const claim: Claim = {
      source: typeof c.source === 'string' ? c.source.trim() : '',
      quote: typeof c.quote === 'string' ? c.quote.trim() : '',
      sentence: typeof c.sentence === 'string' ? c.sentence.trim() : '',
    };
    if (!claim.sentence) continue;
    const fail = (reason: DropReason, detail?: string): void => {
      out.push({ ...claim, ok: false, reason, detail });
    };

    const src = byName.get(claim.source.toLowerCase());
    if (!src) {
      fail('unknown-source', claim.source);
      continue;
    }
    if (hebrewWordCount(claim.quote) < minWords) {
      fail('no-quote');
      continue;
    }
    if (!quoteInText(claim.quote, src.he)) {
      fail('quote-not-in-source', claim.quote);
      continue;
    }
    // Every named rule in the sentence needs the source's own matching term.
    const srcNorm = normalizeHebrew(src.he);
    const unsupported = TERM_RULES.find((t) => t.en.test(claim.sentence) && !t.he.test(srcNorm));
    if (unsupported) {
      fail('term-not-in-source', unsupported.id);
      continue;
    }
    // The sentence may not credit the claim to a different source.
    const own = new Set(aliasesOf(src.name).map((n) => n.toLowerCase()));
    const other = KNOWN_NAMES.find(
      (n) =>
        !own.has(n.toLowerCase()) &&
        new RegExp(`\\b${n}\\b`, 'i').test(claim.sentence) &&
        // "Tosafot ... Rabbenu Tam" etc. are allowed when the source text itself names them.
        !normalizeHebrew(src.he).includes(n.toLowerCase()),
    );
    if (other && startsWithName(claim.sentence, other)) {
      fail('names-other-source', other);
      continue;
    }
    out.push({ ...claim, ok: true });
  }
  return out;
}

/** True when the sentence's subject is the given name (credits the claim to it). */
function startsWithName(sentence: string, name: string): boolean {
  return new RegExp(`^(?:the\\s+)?${name}\\b`, 'i').test(sentence.trim());
}

/** Rebuild the reader-facing paragraph from the claims that passed. */
export function composeSynthesis(grounded: GroundedClaim[]): string {
  return grounded
    .filter((g) => g.ok)
    .map((g) => g.sentence.trim())
    .join(' ')
    .trim();
}

const stripTags = (s: string): string =>
  s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&thinsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * The sources a rishonim claim may cite: one per commentary work on THIS
 * segment (all that work's comments joined), plus "Gemara" = the daf's own text.
 * `markInput` is the rishonim mark instance the producer was run on, as an
 * object or as its JSON string.
 */
export function attributionSourcesFor(
  markInput: unknown,
  gemaraSegmentsHe: string[],
): AttributionSource[] {
  let inst: unknown = markInput;
  if (typeof inst === 'string') {
    try {
      inst = JSON.parse(inst);
    } catch {
      inst = null;
    }
  }
  const comments = (
    (inst as { fields?: { comments?: Array<{ work?: unknown; textHe?: unknown }> } } | null)?.fields
      ?.comments ?? []
  ).filter((c) => typeof c?.work === 'string');
  const byWork = new Map<string, string[]>();
  for (const c of comments) {
    const w = c.work as string;
    const list = byWork.get(w) ?? [];
    if (typeof c.textHe === 'string') list.push(stripTags(c.textHe));
    byWork.set(w, list);
  }
  const out: AttributionSource[] = [...byWork].map(([name, texts]) => ({
    name,
    he: texts.join(' '),
  }));
  out.push({ name: 'Gemara', he: gemaraSegmentsHe.map(stripTags).join(' ') });
  return out;
}
