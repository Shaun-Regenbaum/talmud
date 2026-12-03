/**
 * The French house style, enforced in code.
 *
 * The prompt tells the model how to spell names and which terms to use, but a
 * model drifts: one daf had Méïr 107 times and Meir 10 times. So the same rules
 * run again here on whatever the model wrote, and on everything already cached.
 * It is the French counterpart of the English style guide and its checks.
 *
 * What it does, in order:
 *   1. one spelling per name and term (Rashi -> Rachi, Gemara -> Guemara);
 *   2. "Talmud" on its own becomes "Guemara" (the page text), but "Talmud
 *      Bavli" and "Talmud de Jérusalem" stay;
 *   3. Hebrew first: "Rabbi Yohanan (רבי יוחנן)" becomes
 *      "רבי יוחנן (Rabbi Yohanan)";
 *   4. a doubled gloss, "Rabbi Yohanan (Rabbi Yohanan)", becomes one name.
 *
 * Pure and idempotent: running it twice gives the same result as once.
 */

/** Object keys whose string values are data, not prose. They are never touched. */
export const PROTECTED_KEYS = new Set([
  'id',
  'iid',
  'slug',
  'ref',
  'refs',
  'sefariaRef',
  'kind',
  'type',
  'status',
  'lang',
  'key',
  'url',
  'tractate',
  'page',
  'generation',
  'region',
  'category',
  'direction',
  'aliases',
  'text',
  'textEn',
  'textHe',
  'nameHe',
  'quote',
  'excerpt',
  'hebrew',
  'cityName',
  'place',
]);

const L = '\\p{L}';
/** A name token must not sit inside a longer word. */
const before = `(?<![${L}])`;
const after = `(?![${L}])`;

/** [pattern, replacement]. Word-bounded and case-sensitive. */
const NAME_RULES: Array<[RegExp, string]> = [
  [new RegExp(`${before}(?:Yochanan|Yoḥanan|Yohanan|Yochonon)${after}`, 'gu'), 'Yohanan'],
  [new RegExp(`${before}(?:Meir|Meïr|Méir)${after}`, 'gu'), 'Méïr'],
  [new RegExp(`${before}(?:Shmuel|Shemuel|Shmu'el|Shmouël)${after}`, 'gu'), 'Shmouel'],
  [new RegExp(`${before}(?:Rashi|Rachi)${after}`, 'gu'), 'Rachi'],
  [new RegExp(`${before}(?:Tosafot|Tosafos|Tosfot|Tosefot|Tossafot)${after}`, 'gu'), 'Tossafot'],
  [new RegExp(`${before}(?:Reish|Resh|Rech) Lakish${after}`, 'gu'), 'Resh Lakish'],
  [new RegExp(`${before}(?:Pappa|Papa)${after}`, 'gu'), 'Papa'],
  [new RegExp(`${before}(?:Yosef|Yossef|Yoseph)${after}`, 'gu'), 'Yossef'],
  [new RegExp(`${before}(?:Yosei|Yose|Yosi|Yossi)${after}`, 'gu'), 'Yossi'],
  [new RegExp(`${before}(?:Yehoshua|Yehoshoua|Yehoshuah)${after}`, 'gu'), 'Yehoshoua'],
  [new RegExp(`${before}(?:Yehuda|Yehudah|Yehouda)${after}`, 'gu'), 'Yehouda'],
  [new RegExp(`${before}(?:Eliezer|Éliezer|Eliézer|Éliézer)${after}`, 'gu'), 'Éliézer'],
  [new RegExp(`${before}(?:Chanina|Hanina|Hannina)${after}`, 'gu'), 'Hanina'],
  [new RegExp(`${before}(?:Shimon|Shimeon|Chimon)${after}`, 'gu'), 'Chimon'],
  [new RegExp(`${before}(?:Abaye|Abayé|Abbaye)${after}`, 'gu'), 'Abayé'],
  [new RegExp(`${before}(?:Zeira|Zera|Zéira)${after}`, 'gu'), 'Zéira'],
  [new RegExp(`${before}(?:Gemara|Gemarah|Guemara)${after}`, 'gu'), 'Guemara'],
  [new RegExp(`${before}(?:Mishna|Mishnah|Michna)${after}`, 'gu'), 'Michna'],
  [new RegExp(`${before}(?:Shabbat|Shabbath|Chabbat)${after}`, 'gu'), 'Chabbat'],
  [new RegExp(`${before}(?:baraita|baraitot|beraita)${after}`, 'gu'), 'baraïta'],
  [new RegExp(`${before}barayta${after}`, 'gu'), 'baraïta'],
];

/** "le Talmud" means the page text, which the style calls the Guemara. */
const TALMUD_RULES: Array<[RegExp, string]> = [
  [/\bdans le Talmud(?! (?:Bavli|de Babylone|de Jérusalem|Yerushalmi))/gu, 'dans la Guemara'],
  [/\bdu Talmud(?! (?:Bavli|de Babylone|de Jérusalem|Yerushalmi))/gu, 'de la Guemara'],
  [/\ble Talmud(?! (?:Bavli|de Babylone|de Jérusalem|Yerushalmi))/gu, 'la Guemara'],
  [/\bLe Talmud(?! (?:Bavli|de Babylone|de Jérusalem|Yerushalmi))/gu, 'La Guemara'],
];

const TITLE = '(?:Rabbi|Rav|Rabban|Rava|Rabba|Resh|Abayé|Ravina|Shmouel|Rebbi)';
const NAME_WORD = `(?:bar|ben|b\\.|de|[A-ZÉÈ][${L}'’]*)`;
const FRENCH_NAME = `${TITLE}(?: ${NAME_WORD}){0,4}`;
const HEBREW_RUN = '[֐-׿][֐-׿ ׳״"\'’\\-־]*';

/** "Rabbi Yohanan (רבי יוחנן)" -> "רבי יוחנן (Rabbi Yohanan)". */
const HEBREW_FIRST = new RegExp(`(?<![${L}])(${FRENCH_NAME}) \\((${HEBREW_RUN})\\)`, 'gu');
/** "Rabbi Yohanan (Rabbi Yohanan)" -> "Rabbi Yohanan". */
const DOUBLED = new RegExp(`(?<![${L}])(${FRENCH_NAME}) \\(\\s*\\1\\s*\\)`, 'gu');

/** Apply the French style to one string. */
export function normalizeFrenchString(s: string): string {
  if (!s || !/[A-Za-zÀ-ÿ]/.test(s)) return s;
  let out = s;
  for (const [re, to] of NAME_RULES) out = out.replace(re, to);
  for (const [re, to] of TALMUD_RULES) out = out.replace(re, to);
  out = out.replace(DOUBLED, '$1');
  out = out.replace(HEBREW_FIRST, '$2 ($1)');
  return out;
}

export interface NormalizeOpts {
  /** Keys to treat as prose even though they are normally protected. */
  proseKeys?: string[];
  /** Extra keys to leave alone, on top of the built-in list. */
  protectKeys?: string[];
}

/** Apply the French style to every prose string in a value. Returns a new value. */
export function normalizeFrench<T>(value: T, opts: NormalizeOpts = {}): T {
  const prose = new Set(opts.proseKeys ?? []);
  const extra = new Set(opts.protectKeys ?? []);
  const walk = (v: unknown, key: string | null): unknown => {
    if (typeof v === 'string') {
      if (key !== null && extra.has(key)) return v;
      if (key !== null && PROTECTED_KEYS.has(key) && !prose.has(key)) return v;
      return normalizeFrenchString(v);
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = walk(x, k);
      return out;
    }
    return v;
  };
  return walk(value, null) as T;
}

const HAS_HEBREW = /[֐-׿]/;

/**
 * The geography piece carries a computed model. Its sage names are plain
 * transliterations that need the same spelling as the prose. Its `detail`
 * lines ("Yeshiva of Pumbedita · youth onward") come from an English-only
 * source, so in French they are dropped instead of shown in English. Hebrew
 * details are kept.
 */
export function localizedGeographyModel<T>(model: T, lang: 'fr' | 'es'): T {
  const walk = (v: unknown, key: string | null): unknown => {
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (k === 'detail' && typeof x === 'string') {
          out[k] = HAS_HEBREW.test(x) ? x : '';
        } else if (lang === 'fr' && k === 'name' && typeof x === 'string') {
          out[k] = normalizeFrenchString(x);
        } else out[k] = walk(x, k);
      }
      return out;
    }
    return v;
  };
  return walk(model, null) as T;
}

/**
 * Apply the French style to the pieces of a daf-view.
 *
 * Marks are left alone on purpose: the reader builds the id of each enrichment
 * from the mark's own fields, so changing a title there would make every card
 * under it look uncached. Enrichments are safe (nothing is keyed off their
 * text), and the geography piece gets its own pass.
 */
export function localizeDafPieces<
  P extends { producerId?: string; kind?: string; parsed?: unknown },
>(pieces: Record<string, P>, lang: 'fr' | 'es'): Record<string, P> {
  const out: Record<string, P> = {};
  for (const [k, p] of Object.entries(pieces)) {
    if (!p || typeof p !== 'object') {
      out[k] = p;
      continue;
    }
    if (p.producerId === 'geography') {
      out[k] = {
        ...p,
        parsed: localizedGeographyModel(lang === 'fr' ? normalizeFrench(p.parsed) : p.parsed, lang),
      };
    } else if (lang === 'fr' && p.kind === 'enrichment') {
      out[k] = { ...p, parsed: normalizeFrench(p.parsed) };
    } else out[k] = p;
  }
  return out;
}
