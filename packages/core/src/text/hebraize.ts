/**
 * Hebraize — replace transliterated Talmudic technical terms inside
 * parentheses with their Hebrew script equivalent.
 *
 * Input  : `the dispute hinges on designation (yi'ud)`
 * Output : `the dispute hinges on designation (ייעוד)`
 *
 * Only parentheticals whose normalized text matches a dictionary entry are
 * swapped — anything else (verse refs, English asides, dates) is left alone.
 *
 * Adding a term:
 *   1. Pick the conventional transliteration the AI emits (Sefaria-style).
 *   2. Add the lowercase form, with apostrophes normalized to `'`, mapping
 *      to the unvocalized Hebrew.
 *   3. Both `ma'aseh` and `maaseh` (with and without apostrophe) should
 *      map to the same Hebrew — the lookup normalizes both.
 */

import { canonicalDictEntries } from './hebrewTerms';
import { type ProseLang, type ProseLanguage, respell } from './languages';
import type { ProseItem } from './mentions';
import { heKey } from './phrases';

const HEBRAIZE_DICT: Record<string, string> = {
  // HEBREW_GLOSS_STYLE "ALWAYS hebraize" core terms — single-sourced from
  // src/lib/hebrewTerms so the prompt's always-list and this dict can't drift.
  // Spread first; everything below is the long tail (sugya structure, places,
  // texts, codices) that lives only here.
  ...canonicalDictEntries(),
  // Additional spellings used by the display allowlist below.
  'tosafot harosh': 'תוספות הרא״ש',
  'tosfos harosh': 'תוספות הרא״ש',
  'tosafot rid': 'תוספות רי״ד',
  'tosfos rid': 'תוספות רי״ד',
  'tosafot yeshanim': 'תוספות ישנים',
  'tosfos yeshanim': 'תוספות ישנים',
  tosfos: 'תוספות',
  'orach chayim': 'אורח חיים',
  'orach chayyim': 'אורח חיים',
  'even haezer': 'אבן העזר',
  treif: 'טריפה',
  treifa: 'טריפה',
  trefah: 'טריפה',
  baraitot: 'ברייתות',

  // ── Sugya structure / argument moves ─────────────────────────────────
  "yi'ud": 'ייעוד',
  hakhanah: 'הכנה',
  kushya: 'קושיא',
  terutz: 'תירוץ',
  derashah: 'דרשה',
  derash: 'דרש',
  peshat: 'פשט',
  pilpul: 'פלפול',
  hava: 'הוה אמינא',
  'hava amina': 'הוה אמינא',
  'gezera shava': 'גזרה שוה',
  'kal vachomer': 'קל וחומר',
  'binyan av': 'בנין אב',
  'al tikri': 'אל תקרי',

  // ── Halachic concepts ─────────────────────────────────────────────────
  muktzeh: 'מוקצה',
  muktzah: 'מוקצה',
  mashal: 'משל',
  nimshal: 'נמשל',
  kaparah: 'כפרה',
  shemirah: 'שמירה',
  mitzvah: 'מצוה',
  aveirah: 'עבירה',
  takanah: 'תקנה',
  gezeirah: 'גזרה',
  minhag: 'מנהג',
  halakhah: 'הלכה',
  halacha: 'הלכה',
  agadah: 'אגדה',
  aggadah: 'אגדה',
  "tum'ah": 'טומאה',
  tahor: 'טהור',
  tamei: 'טמא',
  asur: 'אסור',
  mutar: 'מותר',
  patur: 'פטור',
  chayav: 'חייב',
  bittul: 'ביטול',
  hefsek: 'הפסק',
  "shi'ur": 'שיעור',
  // (lechatchila, bedieved, sugya, psak, rov, chazaka, safek, tahara,
  //  terumah, maaser, chametz, matzah, treif, kosher, pesach, yom tov,
  //  bracha, tzitzit, tefillin, bet din, eved, get, kiddushin, rov basar,
  //  mafreket, siman/simanim, veshet, kaneh, bnei Noach, ben shnato, bekhor,
  //  pidyon haben, … now come from canonicalDictEntries() spread above.)
  // Halachic procedures + categories — common bare-transliteration leaks
  // (also added to BARE_HEBRAIZE_NAMES below for whole-word swap).
  melikah: 'מליקה',
  melikha: 'מליקה',
  shechita: 'שחיטה',
  shechitah: 'שחיטה',
  chalitza: 'חליצה',
  chalitzah: 'חליצה',
  yibum: 'יבום',
  neveilah: 'נבלה',
  neveila: 'נבלה',
  nevelah: 'נבלה',
  ketubah: 'כתובה',
  ketuba: 'כתובה',
  challah: 'חלה',
  challa: 'חלה',
  pidyon: 'פדיון',
  bechor: 'בכור',
  bekhor: 'בכור',
  siyum: 'סיום',
  chazal: 'חז״ל',
  hazal: 'חז״ל',

  // ── Composite phrases (multi-word) ────────────────────────────────────
  'yetzer hara': 'יצר הרע',
  'yetzer ha-tov': 'יצר הטוב',
  'pasuk shel rachamim': 'פסוק של רחמים',
  'yissurin shel ahavah': 'יסורים של אהבה',
  'keriat shema al ha-mitah': 'קריאת שמע על המיטה',
  'keriat shema': 'קריאת שמע',
  "keri'at shema": 'קריאת שמע',
  'neger hanegrar': 'נגר הנגרר',
  'tevua tzvura': 'תבואה צבורה',
  'olam haba': 'עולם הבא',
  'olam ha-zeh': 'עולם הזה',
  'bnei yisrael': 'בני ישראל',
  'eretz yisrael': 'ארץ ישראל',
  'beit din': 'בית דין',
  'beit ha-mikdash': 'בית המקדש',
  'tikkun olam': 'תיקון עולם',
  'lashon ha-ra': 'לשון הרע',
  // Times of day / liturgical deadlines
  'amud ha-shachar': 'עמוד השחר',
  'amud hashachar': 'עמוד השחר',
  'ha-ashmurah ha-rishonah': 'האשמורה הראשונה',
  'ashmurah ha-rishonah': 'האשמורה הראשונה',
  'ashmurah rishonah': 'האשמורה הראשונה',
  ashmurah: 'אשמורה',
  chatzot: 'חצות',
  hatzot: 'חצות',
  'alot ha-shachar': 'עלות השחר',
  'shkiat ha-chamah': 'שקיעת החמה',
  'tzeit ha-kochavim': 'צאת הכוכבים',
  'bein ha-shmashot': 'בין השמשות',
  "ne'etzu": 'נאצו',
  // Sacrificial / temple terms
  'haqtarat chalavim ve-evarim': 'הקטרת חלבים ואיברים',
  'haktarat chalavim ve-eivarim': 'הקטרת חלבים ואיברים',
  'haktarat chalavim': 'הקטרת חלבים',
  'chalavim ve-evarim': 'חלבים ואיברים',
  korban: 'קרבן',
  korbanot: 'קרבנות',
  olah: 'עולה',
  chatat: 'חטאת',
  asham: 'אשם',
  shelamim: 'שלמים',
  // Rabbinic-fence / homiletic
  geder: 'גדר',
  syag: 'סייג',
  'syag la-torah': 'סייג לתורה',
  'le-harchik adam min ha-aveirah': 'להרחיק אדם מן העבירה',
  'harchakah min ha-aveirah': 'הרחקה מן העבירה',
  'harchik min ha-aveirah': 'הרחיק מן העבירה',
  // Rhetorical formulas
  've-lo zu bilvad': 'ולא זו בלבד',
  've-lo zu af zu': 'ולא זו אף זו',
  'kal she-ken': 'כל שכן',
  'kol she-ken': 'כל שכן',
  'mi-divrei sofrim': 'מדברי סופרים',
  'de-orayta': 'דאורייתא',
  'de-oraita': 'דאורייתא',
  'de-rabbanan': 'דרבנן',
  // Variants from real LLM output
  'richuk min ha-aveirah': 'ריחוק מן העבירה',
  richuk: 'ריחוק',
  'beit ha-mishteh': 'בית המשתה',
  'beit mishteh': 'בית משתה',
  asmakhta: 'אסמכתא',
  hekdesh: 'הקדש',
  malkhut: 'מלכות',
  rabbanan: 'רבנן',
  hakhamim: 'חכמים',
  chakhamim: 'חכמים',
  // Verbs and aspect
  hitkin: 'התקין',
  takinu: 'תקנו',
  takin: 'תקן',
  amar: 'אמר',
  tana: 'תנא',
  tanu: 'תנו',
  tanu_rabbanan: 'תנו רבנן',
  'tanu rabbanan': 'תנו רבנן',

  // ── Texts & literature ────────────────────────────────────────────────
  mishnah: 'משנה',
  gemara: 'גמרא',
  baraita: 'ברייתא',
  amora: 'אמורא',
  amoraim: 'אמוראים',
  tanna: 'תנא',
  tannaim: 'תנאים',
  stam: 'סתם',
  rishonim: 'ראשונים',
  acharonim: 'אחרונים',
  tosefta: 'תוספתא',
  midrash: 'מדרש',
  tanakh: 'תנ״ך',
  torah: 'תורה',
  "nevi'im": 'נביאים',
  ketuvim: 'כתובים',
  yerushalmi: 'ירושלמי',
  bavli: 'בבלי',
  shas: 'ש״ס',

  // ── Halacha codices ───────────────────────────────────────────────────
  'shulchan aruch': 'שולחן ערוך',
  'mishneh torah': 'משנה תורה',
  'orach chaim': 'אורח חיים',
  'yoreh deah': 'יורה דעה',
  'even ha-ezer': 'אבן העזר',
  'choshen mishpat': 'חושן משפט',
  rema: 'רמ״א',
  rambam: 'רמב״ם',
  ramban: 'רמב״ן',
  rashba: 'רשב״א',
  ritva: 'ריטב״א',
  meiri: 'מאירי',
  rosh: 'רא״ש',
  rashi: 'רש״י',
  tosafot: 'תוספות',
  maharsha: 'מהרש״א',
  tur: 'טור',

  // ── Aggadic theme tags ────────────────────────────────────────────────
  "ma'aseh": 'מעשה',
  maaseh: 'מעשה',
  chazon: 'חזון',
  tefillah: 'תפילה',
  "ma'amar": 'מאמר',
  maamar: 'מאמר',

  // ── Reference structure ───────────────────────────────────────────────
  siman: 'סימן',
  seif: 'סעיף',
  perek: 'פרק',
  daf: 'דף',
  amud: 'עמוד',
  parashah: 'פרשה',
  pasuk: 'פסוק',
  pesukim: 'פסוקים',
  passuk: 'פסוק',
  'd.h.': 'ד״ה',
  'dibbur ha-matchil': 'דיבור המתחיל',

  // ── Locations ─────────────────────────────────────────────────────────
  pumbedita: 'פומבדיתא',
  sura: 'סורא',
  bavel: 'בבל',
  babylonia: 'בבל',
  lod: 'לוד',
  tzippori: 'ציפורי',
  tiberias: 'טבריה',
  yavneh: 'יבנה',
  galilee: 'גליל',
  judea: 'יהודה',
  jerusalem: 'ירושלים',
  yerushalayim: 'ירושלים',

  // ── Common nouns ──────────────────────────────────────────────────────
  shvil: 'שביל',
  letekh: 'לתך',
  kor: 'כור',
  shabbat: 'שבת',
  yom: 'יום',
  zman: 'זמן',
  brachah: 'ברכה',
  brachot: 'ברכות',
  shema: 'שמע',
  amen: 'אמן',

  // ── Process verbs ─────────────────────────────────────────────────────
  tikku: 'תיקו',
  itmar: 'איתמר',
  meytivi: 'מיתיבי',
  taneha: 'תנא',
};

/** Normalize variants so the dictionary lookup is forgiving. Strips combining
 *  diacritic marks (so `ḥatzot` and `hatzot` both hit the same key), unifies
 *  apostrophe-like glyphs and the `ʾ`/`ʿ` glottal markers, and folds `ch`
 *  and `kh` into `h` so academic transliterations (`ḥalavim`, `harḥik`) and
 *  Sefaria-style ones (`chalavim`, `harchik`) both land on the same key.
 *  ח and כ both render as the same glottal sound in modern Hebrew, so this
 *  conflation is safe within the transliteration→Hebrew direction. */
function normalizeKey(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[ʿʼʾʻʽ‘’]/g, "'")
    .normalize('NFKC')
    .replace(/ch/g, 'h')
    .replace(/kh/g, 'h')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Pre-built lookup with both apostrophe-bearing and stripped forms. */
const NORMALIZED_DICT: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(HEBRAIZE_DICT)) {
    const nk = normalizeKey(k);
    out[nk] = v;
    const stripped = nk.replace(/'/g, '');
    if (stripped !== nk) out[stripped] = v;
  }
  return out;
})();

// Allow Latin (incl. Extended A: À-ſ and Extended Additional: Ḁ-ỿ — covers
// ḥ, ṣ, ṭ, ḵ, etc. used in academic transliterations), spacing modifier
// letters (ʿ, ʼ, ʾ, ʻ), and the ASCII apostrophe / Unicode quotes.
const PAREN_RE = /\(([A-Za-zÀ-ſḀ-ỿʼʻʿʾʹʺ'‘’ \-.]{2,80})\)/g;

/** Bare-word lookup for the inverted-format pass. Includes BOTH the
 *  original dict keys (e.g. `lechatchila`) and their normalized forms
 *  (`lehathila`) — otherwise `ch`/`kh`/`ḥ`-containing transliterations
 *  never match because the regex only sees the post-normalization form.
 *  Longest first so multi-word phrases win over single-word substrings. */
const BARE_KEYS_SORTED = Array.from(
  new Set([...Object.keys(HEBRAIZE_DICT), ...Object.keys(NORMALIZED_DICT)]),
).sort((a, b) => b.length - a.length);
const ESCAPED_KEYS = BARE_KEYS_SORTED.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
// Match "<known-transliteration> (english gloss)" — bare transliteration
// outside parens followed by a Latin-only gloss inside parens. Word boundary
// on the left, no leading letter to avoid mid-word matches.
const INVERTED_RE = new RegExp(
  `(?<![A-Za-zÀ-ſḀ-ỿ])(${ESCAPED_KEYS.join('|')})\\s*\\(([A-Za-z][A-Za-z \\-./']{1,40})\\)`,
  'gi',
);

/** Bare-word allowlist — names of authorities + work titles that
 *  should be in Hebrew script whenever they appear, even outside parens.
 *  Curated CONSERVATIVELY: each entry must be unambiguous in halachic
 *  context. Generic religious terms ("Torah", "Mishnah", "Gemara",
 *  "Halacha") are deliberately excluded — they flow naturally as English
 *  in this corpus and bare-swapping would hurt readability. Multi-word
 *  entries are matched first via longest-first sort so "Mishneh Torah"
 *  wins over a hypothetical bare "Torah" entry. */
const BARE_DISPLAY_SPELLINGS = [
  // Halachic authorities
  'Rambam',
  'Ramban',
  'Rashba',
  'Ritva',
  'Rashi',
  // Tosafot — compound forms listed alongside the bare word. Longest-first
  // matching makes the compounds win, so "Tosafot HaRosh" swaps whole
  // instead of half-translating to "תוספות HaRosh" (one author rendered half
  // Hebrew, half English). The HaRosh/Rid/Yeshanim suffixes are not bare-list
  // entries on their own, so without these the second word leaks through.
  'Tosafot HaRosh',
  'Tosfos HaRosh',
  'Tosafot Rid',
  'Tosfos Rid',
  'Tosafot Yeshanim',
  'Tosfos Yeshanim',
  'Tosafot',
  'Tosfos',
  'Meiri',
  'Maharsha',
  'Rema',
  'Tur',
  'Rosh',
  // Work titles (multi-word — listed alongside their spelling variants).
  'Mishneh Torah',
  'Shulchan Aruch',
  'Orach Chaim',
  'Orach Chayim',
  'Orach Chayyim',
  'Yoreh Deah',
  'Even HaEzer',
  'Even Ha-Ezer',
  'Choshen Mishpat',
  // Halachic procedures (unambiguous in this corpus).
  'melikah',
  'melikha',
  'shechita',
  'shechitah',
  'chalitza',
  'chalitzah',
  'yibum',
  // Kashrut categories.
  'neveilah',
  'neveila',
  'nevelah',
  'treif',
  'treifa',
  'trefah',
  // Sacrifices.
  'chatat',
  'asham',
  'korban',
  'korbanot',
  // Marriage / family.
  'ketubah',
  'ketuba',
  // Priestly portions / firstborn.
  'challah',
  'challa',
  'pidyon',
  'bechor',
  'bekhor',
  // Concluding / collective sages.
  'siyum',
  'Chazal',
  'Hazal',
  // Generation labels.
  'amoraim',
  'tannaim',
  'rishonim',
  'acharonim',
  // Discourse / argument terms.
  'baraita',
  'baraitot',
  'kushya',
  'terutz',
] as const;

/** Commentators and works both readers cite. They are names only, so they stay
 *  out of the dictionary above, which also rewrites what stands in parentheses. */
const COMMENTATORS: readonly (readonly [string, string])[] = [
  ['Rashbam', 'רשב״ם'],
  ['Ibn Ezra', 'אבן עזרא'],
  ['Radak', 'רד״ק'],
  ['Ralbag', 'רלב״ג'],
  ['Sforno', 'ספורנו'],
  ['Seforno', 'ספורנו'],
  ['Abarbanel', 'אברבנאל'],
  ['Malbim', 'מלבי״ם'],
  ['Shadal', 'שד״ל'],
  ['Chizkuni', 'חזקוני'],
  ['Hizkuni', 'חזקוני'],
  ['Bekhor Shor', 'בכור שור'],
  ['Bechor Shor', 'בכור שור'],
  ['Kli Yakar', 'כלי יקר'],
  ['Or HaChaim', 'אור החיים'],
  ['Baal HaTurim', 'בעל הטורים'],
  ['Metzudat David', 'מצודת דוד'],
  ['Metzudat Zion', 'מצודת ציון'],
  ['Metzudot', 'מצודות'],
  ['Onkelos', 'אונקלוס'],
  ['Targum Jonathan', 'תרגום יונתן'],
  ['Targum Yonatan', 'תרגום יונתן'],
  ['Maharshal', 'מהרש״ל'],
  ['Rabbeinu Tam', 'רבינו תם'],
  ['Rabbeinu Chananel', 'רבינו חננאל'],
];

/** [romanization, Hebrew] for every spelling above, with the longer entries that
 * begin with one, so a shorter spelling cannot split a work or term. */
const FIXED: readonly (readonly [string, string])[] = [
  ...COMMENTATORS,
  ...BARE_DISPLAY_SPELLINGS.map((en) => [en, NORMALIZED_DICT[normalizeKey(en)]] as const),
  ...Object.entries(HEBRAIZE_DICT).filter(([en]) =>
    BARE_DISPLAY_SPELLINGS.some((bare) => en.toLowerCase().startsWith(`${bare.toLowerCase()} `)),
  ),
];

/** The fixed spellings in one language: its own label first, then the
 *  romanizations models write in any language. */
export function fixedSpellings(language: ProseLanguage, lang: ProseLang): ProseItem[] {
  const own = Object.entries(language.labels).map(([he, local]) => [local, he] as const);
  const fixed = FIXED.filter(([local]) => !language.ordinary?.has(local));
  return [...own, ...fixed].map(([local, he]) => ({
    local: respell(local, lang),
    he,
    kind: 'name',
    transliteration: true,
  }));
}

const strayParens = new WeakMap<ProseLanguage, RegExp>();

/** `the (מליקה) procedure` reads as prose without the parentheses. A Hebrew-only
 *  parenthesis right after a function word explains nothing before it; after a
 *  content word (`Tanna (תנא)`) it does, and stays. */
export function dropStrayParens(text: string, language: ProseLanguage): string {
  let re = strayParens.get(language);
  if (!re) {
    re = new RegExp(
      `((?<![\\p{L}\\p{M}])(?:${[...language.smallWords].join('|')})\\s+)\\(([\\u0590-\\u05FF][\\u0590-\\u05FF\\s'".,:;-]*)\\)`,
      'giu',
    );
    strayParens.set(language, re);
  }
  return text.replace(re, '$1$2');
}

const HEBREW_LETTER = /[א-ת]/;

/** Hebrew final-form letters → their medial form, so a word at the end of a
 *  parenthetical (final kaf/mem/nun/pe/tsadi) compares equal to the same word
 *  used mid-phrase. */
const HEBREW_FINAL_FORMS: Record<string, string> = {
  ך: 'כ',
  ם: 'מ',
  ן: 'נ',
  ף: 'פ',
  ץ: 'צ',
};

/** A spelling-invariant skeleton of a Hebrew word: drop the optional matres
 *  lectionis (vav and yud — the letters that vary between male/plene and
 *  chaser/defective spelling, e.g. טריפה vs טרפה) and fold final-form letters to
 *  their medial form. Two spellings of the SAME word collapse to one skeleton.
 *  Lossy: vav/yud are often consonantal, so two DIFFERENT short words can share
 *  a skeleton (בית→בת, מום→ממ, דין→דנ) — the caller gates skeleton matching on a
 *  minimum length so only long, low-collision skeletons are trusted. */
function hebrewSpellingSkeleton(word: string): string {
  return word.replace(/[וי]/g, '').replace(/[ךםןףץ]/g, (c) => HEBREW_FINAL_FORMS[c] ?? c);
}

/** Minimum skeleton length for a male/chaser match to count. Below this, the
 *  matres-stripping is too lossy — distinct short words collide (בית vs בת, מום
 *  vs מים, דין vs דן) — so short paren words must restate the term EXACTLY. The
 *  reported leaks (טרפה/טריפה, skeleton "טרפה") are well above this. */
const MIN_SKELETON_MATCH_LEN = 3;

const HEBREW_RUN_CHAR = /[\u0590-\u05FF\uFB1D-\uFB4F'"‘’“” -]/;
const HAS_LATIN_OR_DIGIT = /[A-Za-z0-9\u0400-\u04FF]/;

/** Whether a Hebrew parenthesis adds nothing to the Hebrew before it: every word
 *  is already there, exactly or in its fuller or shorter spelling ("a טרפה
 *  (טריפה)"). One new word makes it a clarification, which stays. */
function restatesHebrew(term: string, paren: string): boolean {
  const termWords = heKey(term).split(' ').filter(Boolean);
  const parenWords = heKey(paren).split(' ').filter(Boolean);
  if (!parenWords.length) return false;
  const exact = new Set(termWords);
  // Only long skeletons are trusted for variant matching (see MIN_… above).
  const skeletons = new Set(
    termWords.map(hebrewSpellingSkeleton).filter((w) => w.length >= MIN_SKELETON_MATCH_LEN),
  );
  return parenWords.every((w) => {
    const skeleton = hebrewSpellingSkeleton(w);
    return exact.has(w) || (skeleton.length >= MIN_SKELETON_MATCH_LEN && skeletons.has(skeleton));
  });
}

/** Drop a parenthesis that only repeats what stands before it: `רבי עקיבא
 *  (רבי עקיבא)`, `(X) (X)`, and a Hebrew word given again in another spelling.
 *  `Rabbi Akiva (רבי עקיבא)` is two scripts, so it is never an echo. One walk
 *  over the parentheses, so the work grows only with the text. */
export function dropEchoes(text: string): string {
  if (!text.includes('(')) return text;
  let out = '';
  let from = 0;
  for (const m of text.matchAll(/\(([^()]*)\)/g)) {
    out += text.slice(from, m.index);
    from = m.index + m[0].length;
    const inner = m[1].trim();
    const before = out.trimEnd();
    const at = before.length - inner.length;
    const sameWords =
      !!inner &&
      before.endsWith(inner) &&
      inner.split(/\s+/).length <= 6 &&
      !/[\p{L}\p{M}\p{N}]/u.test(before[at - 1] ?? '');
    if (sameWords || (inner && before.endsWith(`(${inner})`))) {
      out = before;
      continue;
    }
    if (HEBREW_LETTER.test(inner) && !HAS_LATIN_OR_DIGIT.test(inner)) {
      // The Hebrew just before, up to a closing quote mark that belongs to it.
      let start = out.length;
      while (start > 0 && out.length - start < 200 && HEBREW_RUN_CHAR.test(out[start - 1])) start--;
      if (restatesHebrew(out.slice(start), inner)) {
        out = before;
        continue;
      }
    }
    out += m[0];
  }
  return out + text.slice(from);
}

/** Capitalize an English opening after formatting. Hebrew has no letter case. */
export function capitalizeFirst(text: string): string {
  if (!text) return text;
  const i = text.search(/[^\s'"“”‘’([]/);
  if (i < 0) return text;
  return text.slice(0, i) + text.charAt(i).toUpperCase() + text.slice(i + 1);
}

/** Dictionary spellings that are also ordinary words in a language we write:
 *  "may he get (and keep) it", Spanish "amar (querer)". */
const ORDINARY_WORDS: ReadonlySet<string> = new Set(['get', 'amar', 'rema', 'sura', 'mar', 'tur']);

/** Put known romanizations into Hebrew script: `(yi'ud)` becomes `(ייעוד)`, and
 *  `kushya (a difficulty)` becomes `קושיא (a difficulty)`. A parenthesis that
 *  already explains Hebrew is left alone, and so is an unknown word. The
 *  dictionary was written against English, so elsewhere a lone lower-case word
 *  is left too: it may be an ordinary one (Spanish "amar" is "to love"). */
export function dictionaryHebrew(text: string, lang: ProseLang): string {
  const lookup = (raw: string, alone: boolean): string | undefined => {
    const word = raw.trim();
    const hebrew = NORMALIZED_DICT[normalizeKey(word)];
    if (/\s/.test(word) || !hebrew) return hebrew;
    // Alone in parentheses, an English "(get)" can only be the term.
    if (ORDINARY_WORDS.has(word.toLowerCase()) && !(alone && lang === 'en')) return undefined;
    if (lang === 'en') return hebrew;
    const exact = word.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
    return /^\p{Lu}/u.test(word) && exact in HEBRAIZE_DICT ? hebrew : undefined;
  };
  const out = text.replace(PAREN_RE, (full, inner: string, at: number) => {
    if (/[א-ת][\u0591-\u05C7"'׳״’”]*(?:['’]s)?\s*$/.test(text.slice(0, at))) return full;
    const heb = lookup(inner, true);
    return heb ? `(${heb})` : full;
  });
  return out.replace(INVERTED_RE, (full, translit: string, gloss: string) => {
    // A numeral explains nothing: "Rabban Gamliel of Yavneh (II)".
    const heb = /[a-z]/.test(gloss) ? lookup(translit, false) : undefined;
    return heb ? `${heb} (${gloss})` : full;
  });
}
