/**
 * Scoring for the model benchmark (packages/talmud/evals/bench). Pure functions,
 * no model calls: each takes a model's answer and the item's fixed key.
 *
 * Where a task has a fixed answer, code scores it. A model judge is only for
 * open prose, and is not in this file.
 */

import { normalizeHebrew } from '../place/verbatim';

// ---- shared ------------------------------------------------------------------

/** Pull the first JSON object out of a model reply (handles ``` fences and chatter). */
export function parseJsonLoose(s: string): Record<string, unknown> | null {
  const t = s.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  try {
    const v = JSON.parse(t);
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      const v = JSON.parse(m[0]);
      return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
}

// ---- which interpretive rule ---------------------------------------------------

export const RULE_IDS = [
  'gezera-shava',
  'hekesh',
  'kal-vachomer',
  'binyan-av',
  'ribui-miut',
  'gezerat-hakatuv',
  'none',
] as const;
export type RuleId = (typeof RULE_IDS)[number];

/** Spellings a model may use for each rule (English, French, Hebrew). */
const RULE_ALIASES: Array<[RuleId, RegExp]> = [
  [
    'gezera-shava',
    /gez[eé]r(?:a|ah|ei?rah)\s*-?\s*sha(?:va|vah)|gu[eé]z[eé]ra\s*chava|gezerah\s*shavah|גזירה\s*שוה|גזרה\s*שוה|גז"ש/i,
  ],
  ['hekesh', /h[eé]?kesh|heikesh|h[eé]quech|היקש|הקש/i],
  [
    'kal-vachomer',
    /kal\s*[-']?\s*va[-']?\s*(?:ch|h)omer|kal\s*v[a']?(?:ch|h)omer|kal\s*vehomer|קל\s*וחומר|ק"ו/i,
  ],
  ['binyan-av', /bin'?yan\s*av|binyan\s*av|בניין\s*אב|בנין\s*אב/i],
  ['ribui-miut', /ribui|ribbui|miut|mi'ut|ריבוי|רבוי|מיעוט|inclusion|exclusion/i],
  ['gezerat-hakatuv', /gezerat\s*ha-?katuv|gu[eé]zerat\s*ha-?katouv|גזירת\s*הכתוב/i],
  ['none', /^\s*(?:none|no rule|aucune?|aucun|ללא|אין)\b/i],
];

/** Map a free-text answer onto a rule id, or null if it names none we know. */
export function ruleOf(answer: unknown): RuleId | null {
  const a = String(answer ?? '').trim();
  if ((RULE_IDS as readonly string[]).includes(a)) return a as RuleId;
  for (const [id, re] of RULE_ALIASES) if (re.test(a)) return id;
  return null;
}

export function scoreRule(answer: unknown, key: string): boolean {
  return ruleOf(answer) === key;
}

// ---- abbreviation expansion ------------------------------------------------------

const abbrNorm = (s: string): string => normalizeHebrew(s).replace(/\s+/g, ' ').trim();

/** Right when the model's expansion equals the key, or contains it as whole words. */
export function scoreAbbrev(answer: unknown, key: string | string[]): boolean {
  const a = abbrNorm(String(answer ?? ''));
  if (!a) return false;
  return (Array.isArray(key) ? key : [key]).some((raw) => {
    const k = abbrNorm(raw);
    return !!k && (a === k || ` ${a} `.includes(` ${k} `));
  });
}

// ---- supported / not supported ---------------------------------------------------

export function scorePlanted(answer: unknown, key: boolean): boolean {
  return typeof answer === 'boolean' ? answer === key : answer === String(key);
}

// ---- who holds which view ---------------------------------------------------------

/**
 * Mark a placement answer: the model says which numbered view each authority holds.
 * Returns one right/wrong per authority in the key. A missing or non-numeric answer is wrong.
 */
export function scoreHolds(answer: unknown, key: Record<string, number>): Record<string, boolean> {
  const a = answer && typeof answer === 'object' ? (answer as Record<string, unknown>) : {};
  const out: Record<string, boolean> = {};
  for (const [who, view] of Object.entries(key)) {
    const v = a[who];
    const n =
      typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : NaN;
    out[who] = n === view;
  }
  return out;
}

// ---- French output checks ---------------------------------------------------------

/** French spellings fixed by FRENCH_OUTPUT_DIRECTIVE. Each name is paired with
 *  the Hebrew a first mention must be preceded by. */
const FR_NAMES: Array<{ fr: string; he: RegExp }> = [
  { fr: 'Rabbi Yohanan', he: /רבי יוחנן/ },
  { fr: 'Resh Lakish', he: /ריש לקיש/ },
  { fr: 'Rav Ashi', he: /רב אשי/ },
  { fr: 'Rabbi Méïr', he: /רבי מאיר/ },
  { fr: 'Rabbi Yehouda', he: /רבי יהודה/ },
  { fr: 'Rabbi Chimon', he: /רבי שמעון/ },
  { fr: 'Rabbi Éliézer', he: /רבי אליעזר/ },
  { fr: 'Rabbi Akiva', he: /רבי עקיבא/ },
  { fr: 'Rabban Gamliel', he: /רבן גמליאל/ },
  { fr: 'Rabbi Yossi', he: /רבי יוסי/ },
  { fr: 'Rabbi Yehoshoua', he: /רבי יהושע/ },
  { fr: 'Rav Hisda', he: /רב חסדא/ },
  { fr: 'Rav Yossef', he: /רב יוסף/ },
  { fr: 'Rabbi Zéira', he: /רבי זירא/ },
  { fr: 'Rav Papa', he: /רב פפא/ },
  { fr: 'Rabbi Hanina', he: /רבי חנינא/ },
  { fr: 'Shmouel', he: /שמואל/ },
  { fr: 'Rava', he: /רבא/ },
  { fr: 'Abayé', he: /אביי/ },
  { fr: 'Ravina', he: /רבינא/ },
];

/** Spellings the directive forbids (the English ones). */
const FR_FORBIDDEN: Array<[string, RegExp]> = [
  ['Gemara', /\bGemara\b/],
  ['Mishnah', /\bMishnah?\b/],
  ['Rashi', /\bRashi\b/],
  ['Tosafot', /\bTosafot\b|\bTosfot\b|\bTosafos\b/],
  ['sugya', /\bsugya\b/],
  ['Halacha', /\bHalacha\b|\bHalakhah\b|\bHalachah\b/],
  ['Aggadah', /\bAggadah\b|\bAggadata\b/],
  ['Shmuel', /\bShmuel\b/],
  ['Yochanan', /\bYochanan\b|\bYohanan\b(?!\))/],
  ['Abaye', /\bAbaye\b/],
  ['Shulchan Aruch', /Shulchan Aruch|Shulhan Arukh/],
];

const FR_WORDS = new Set(
  'le la les un une des du de et est sont que qui dans pour par sur avec ne pas ce cette ces il elle ils elles nous vous au aux se son sa ses leur leurs mais ou donc car si comme plus aussi selon quand parce lorsque cela celui celle'.split(
    ' ',
  ),
);
const EN_WORDS = new Set(
  'the and is are that which in for by on with not this these it they we you to of as but or because if when than also according its their his her was were be been has have'.split(
    ' ',
  ),
);

export interface FrenchReport {
  /** Share of recognisable function words that are French (1 = all French). */
  frenchShare: number;
  forbiddenSpellings: string[];
  /** Directive names whose first mention is not Hebrew-then-French-in-parentheses. */
  hebrewFirstViolations: string[];
  /** Uses tu/toi/tes instead of vous. */
  informalYou: boolean;
  /** Hebrew runs (3+ words) most of whose words are not in the source. */
  invented: string[];
  ok: boolean;
}

/** Plain-text checks on French output. `sourceHe` is the Hebrew text the model was given. */
export function frenchChecks(text: string, sourceHe = ''): FrenchReport {
  const words = text.toLowerCase().match(/[a-zàâçéèêëîïôûùüÿœ']+/g) ?? [];
  let fr = 0;
  let en = 0;
  for (const w of words) {
    if (FR_WORDS.has(w)) fr++;
    if (EN_WORDS.has(w)) en++;
  }
  const frenchShare = fr + en === 0 ? 1 : fr / (fr + en);

  const forbiddenSpellings = FR_FORBIDDEN.filter(([, re]) => re.test(text)).map(([n]) => n);

  const hebrewFirstViolations: string[] = [];
  for (const { fr: name, he } of FR_NAMES) {
    const re = new RegExp(`(?<![\\p{L}])${name}(?![\\p{L}])`, 'u');
    const m = re.exec(text);
    if (!m) continue;
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    // first mention must read: <Hebrew> (<French name> ...
    if (!(/[א-ת][^()]*\(\s*$/.test(before) && he.test(before))) hebrewFirstViolations.push(name);
  }

  // Ignore text inside ( ) and « »: a translated verse may say "tu" for good reason.
  const outsideQuotes = text.replace(/\([^)]*\)|«[^»]*»|"[^"]*"|'[^']*'/g, ' ');
  const informalYou = /(?<![\p{L}])(?:tu|toi|tes|ton)(?![\p{L}])/iu.test(outsideQuotes);

  const src = normalizeHebrew(sourceHe);
  const invented: string[] = [];
  for (const run of text.match(/[א-ת"'״׳]+(?:\s+[א-ת"'״׳]+){2,}/g) ?? []) {
    const n = normalizeHebrew(run);
    if (src && !` ${src} `.includes(` ${n} `)) invented.push(run);
  }

  const ok =
    frenchShare >= 0.8 &&
    forbiddenSpellings.length === 0 &&
    hebrewFirstViolations.length === 0 &&
    !informalYou &&
    invented.length === 0;
  return { frenchShare, forbiddenSpellings, hebrewFirstViolations, informalYou, invented, ok };
}

// ---- aggregation ------------------------------------------------------------------

/** Mean and a 95% bootstrap interval over items (seeded, so a re-run gives the same numbers). */
export function rateWithInterval(
  hits: boolean[],
  seed = 1,
): { n: number; rate: number; lo: number; hi: number } {
  const n = hits.length;
  if (n === 0) return { n: 0, rate: 0, lo: 0, hi: 0 };
  const rate = hits.filter(Boolean).length / n;
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
  const means: number[] = [];
  for (let b = 0; b < 1000; b++) {
    let c = 0;
    for (let i = 0; i < n; i++) if (hits[Math.floor(rand() * n)]) c++;
    means.push(c / n);
  }
  means.sort((a, b) => a - b);
  return { n, rate, lo: means[25], hi: means[974] };
}
