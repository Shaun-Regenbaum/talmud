/**
 * What differs between the languages we write prose in. Everything else about
 * formatting a paragraph is shared (see prose.ts), so adding a language means
 * adding one entry here.
 *
 * Hebrew has no entry on purpose: Hebrew prose needs no Hebrew put into it, so
 * it is shown exactly as saved.
 */
import type { ContentLang } from '../cache/lang';

/** A language whose prose carries Hebrew names and terms. */
export type ProseLang = Exclude<ContentLang, 'he'>;

export interface ProseLanguage {
  /** One spelling per name and term, applied before anything else. */
  spellings: readonly (readonly [RegExp, string])[];
  /** Two spellings of one word must fold to the same string. */
  fold(word: string): string;
  /** Words that open a sage's name, folded. */
  titles: ReadonlySet<string>;
  /** Function words. A Hebrew-only parenthesis right after one explains nothing
   *  before it ("the (מליקה) procedure"), so its parentheses go. Lower case. */
  smallWords: ReadonlySet<string>;
  /** A leading article, ignored when comparing phrases. */
  article: RegExp;
  /** An article or preposition glued to the next word (l'opinion, d'Abayé). */
  elision?: RegExp;
  /** The word between two numbers: "10a to 11b". */
  to: string;
  /** Fixed spellings that are ordinary words here, so they are left alone. */
  ordinary?: ReadonlySet<string>;
  /** This language's usual spelling of a work or authority, by its Hebrew. */
  labels: Readonly<Record<string, string>>;
}

const words = (s: string): ReadonlySet<string> => new Set(s.split(/\s+/));
const L = '\\p{L}\\p{M}';
/** Whole words only, so Meir never touches Meiri. Case-sensitive. */
const spell = (from: string, to: string): readonly [RegExp, string] => [
  new RegExp(`(?<![${L}])(?:${from})(?![${L}])`, 'gu'),
  to,
];

/** Shared by all three: marks and apostrophes off, and the usual choices made
 *  equal: ח and כ (Yoḥanan, Yochanan), a long vowel (Reish, Resh), a doubled
 *  consonant (Ammi, Ami) and a silent last h (Yehudah, Yehuda). */
const foldBase = (word: string): string =>
  word
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’‘ʼʿʾʻʽ]/g, '')
    .replace(/kh|ch/g, 'h')
    .replace(/ei/g, 'e')
    .replace(/([^aeiou\s])\1/g, '$1')
    .replace(/([aeiou])h$/, '$1');

const EN: ProseLanguage = {
  spellings: [],
  fold: foldBase,
  titles: words('rabi rebi raban rabenu rav mar r'),
  smallWords: words(
    'the a an his her its their our my your this that these those of in on at by for with to from as into onto upon against between among through over under before after about and or but nor so yet',
  ),
  article: /^(?:the|a|an)\s+/i,
  to: 'to',
  labels: {},
};

const FR: ProseLanguage = {
  spellings: [
    spell('Yochanan|Yoḥanan|Yohanan|Yochonon', 'Yohanan'),
    spell('Meir|Meïr|Méir', 'Méïr'),
    spell("Shmuel|Shemuel|Shmu'el|Shmouël", 'Shmouel'),
    spell('Rashi', 'Rachi'),
    spell('Tosafot|Tosafos|Tosfot|Tosefot', 'Tossafot'),
    spell('(?:Reish|Rech) Lakish', 'Resh Lakish'),
    spell('Pappa', 'Papa'),
    spell('Yosef|Yoseph', 'Yossef'),
    spell('Yosei|Yose|Yosi', 'Yossi'),
    spell('Yehoshua|Yehoshuah', 'Yehoshoua'),
    spell('Yehuda|Yehudah', 'Yehouda'),
    spell('Eliezer|Éliezer|Eliézer', 'Éliézer'),
    spell('Chanina|Hannina', 'Hanina'),
    spell('Shimon|Shimeon', 'Chimon'),
    spell('Abaye|Abbaye', 'Abayé'),
    spell('Zeira|Zera', 'Zéira'),
    spell('Gemara|Gemarah', 'Guemara'),
    spell('Mishna|Mishnah', 'Michna'),
    spell('Shabbat|Shabbath', 'Chabbat'),
    spell('baraita|beraita|barayta', 'baraïta'),
    spell('baraitot', 'baraïtot'),
    spell('sugya', 'sougya'),
    spell('halacha|halakhah|halachah', 'halakha'),
    spell('Halacha|Halakhah|Halachah', 'Halakha'),
    spell('(?:Shulchan|Shulḥan|Shulhan) (?:Aruch|Arukh)', 'Choulhan Aroukh'),
    // "le Talmud" is the text of the page, which French calls the Guemara. The
    // names of the two whole works stay.
    ...(
      [
        ['dans le Talmud', 'dans la Guemara'],
        ['du Talmud', 'de la Guemara'],
        ['le Talmud', 'la Guemara'],
        ['Le Talmud', 'La Guemara'],
      ] as const
    ).map(([from, to]) => spell(`${from}(?! (?:Bavli|de Babylone|de Jérusalem|Yerushalmi))`, to)),
  ],
  // sh and ch are both ש in French (Shimon, Chimon); ou is the vowel u.
  fold: (w) => foldBase(w).replace(/sh/g, 'h').replace(/ou/g, 'u'),
  titles: words('rabi rebi raban rabenu rav mar r'),
  smallWords: words(
    'le la les un une des du de au aux en dans par pour avec sur sous entre chez vers sans contre et ou mais ni donc ce cet cette ces son sa ses leur leurs mon ma mes notre nos votre vos avant après',
  ),
  article: /^(?:les?|la|une?|des|du|l['’])\s*/i,
  elision: /^(?:l|d|j|m|n|s|t|c|qu|jusqu|lorsqu|puisqu)['’](?=\p{L})/iu,
  to: 'à',
  labels: {
    'רש״י': 'Rachi',
    תוספות: 'Tossafot',
    'שולחן ערוך': 'Choulhan Aroukh',
    'משנה תורה': 'Michné Torah',
    'אורח חיים': 'Orah Haïm',
    'יורה דעה': 'Yoré Déa',
    'אבן העזר': 'Even HaEzer',
    'חושן משפט': 'Hoshen Mishpat',
    ברייתא: 'baraïta',
  },
};

const ES: ProseLanguage = {
  spellings: [
    spell('Rabbi', 'Rabí'),
    spell('Gemara|Gemarah|Guemara', 'Guemará'),
    spell('Mishna|Mishnah', 'Mishná'),
    // "Mishneh Torah" is one title and keeps its own spelling.
    [/(?<!\bMishneh )(?<![\p{L}\p{M}])Torah(?![\p{L}\p{M}])/gu, 'Torá'],
    spell('halacha|halakha|halakhah|halachah', 'halajá'),
    spell('Halacha|Halakha|Halakhah|Halachah', 'Halajá'),
    spell('sugya|sugiá|sugia', 'suguiá'),
    spell('(?:Shulchan|Shulḥan|Shulhan|Shulján) (?:Aruch|Arukh|Aruj)', 'Shulján Aruj'),
  ],
  // j is ח or כ in Spanish.
  fold: (w) => foldBase(w).replace(/j/g, 'h'),
  titles: words('rabi rebi raban rabenu rav mar r'),
  smallWords: words(
    'el la los las un una unos unas de del al en por para con sin sobre entre contra hacia hasta desde tras y e o u ni pero su sus este esta estos estas ese esa esos esas aquel antes después',
  ),
  article: /^(?:el|la|los|las|una?|unos|unas)\s+/i,
  to: 'a',
  ordinary: words('Rema'), // "row!"
  labels: { 'שולחן ערוך': 'Shulján Aruj' },
};

const RU: ProseLanguage = {
  spellings: [
    spell('Gemara|Gemarah', 'Гемара'),
    spell('Mishna|Mishnah', 'Мишна'),
    spell('Rashi', 'Раши'),
    spell('Tosafot|Tosafos|Tosfot|Tosefot', 'Тосафот'),
    spell('(?:Shulchan|Shulḥan|Shulhan) (?:Aruch|Arukh)', 'Шулхан Арух'),
  ],
  fold: (w) => foldBase(w).replace(/([а-я])\1/g, '$1'),
  titles: words('раби рав рабан рабейну рабби мар р rabi rebi raban rabenu rav mar r'),
  smallWords: words(
    'и в во на с со к ко о об от из за по у для при про до без под над перед через между или но а да ни же ли бы не то это этот эта эти тот та те его её их наш ваш мой твой свой как что чтобы который',
  ),
  article: /^(?:$)/,
  to: 'до',
  labels: {
    'רש״י': 'Раши',
    תוספות: 'Тосафот',
    'שולחן ערוך': 'Шулхан Арух',
    'משנה תורה': 'Мишне Тора',
    'אורח חיים': 'Орах Хаим',
    'יורה דעה': 'Йоре Деа',
    'אבן העזר': 'Эвен ха-Эзер',
    'חושן משפט': 'Хошен Мишпат',
    ברייתא: 'барайта',
  },
};

const IT: ProseLanguage = {
  spellings: [
    spell('Gemara|Gemarah', 'Ghemarà'),
    spell('Mishna|Mishnah', 'Mishnà'),
    [/(?<!\bMishneh )(?<![\p{L}\p{M}])Torah(?![\p{L}\p{M}])/gu, 'Torà'],
    spell('halacha|halakha|halakhah|halachah', 'halakhà'),
    spell('Halacha|Halakha|Halakhah|Halachah', 'Halakhà'),
    spell('sugya|sugia', 'sughià'),
    spell('baraita|beraita|barayta', 'baraità'),
    spell('(?:Shulchan|Shulḥan|Shulhan) (?:Aruch|Arukh)', 'Shulchan Arukh'),
  ],
  fold: (w) => foldBase(w).replace(/gh/g, 'g'),
  titles: words('rabi rebi raban rabenu rav mar r'),
  smallWords: words(
    'il lo la i gli le un uno una di del dello della dei degli delle a al allo alla ai agli alle da dal dallo dalla dai dagli dalle in nel nello nella nei negli nelle con su sul sullo sulla sui sugli sulle per tra fra e ed o ma né che questo questa questi queste quel quello quella quei quegli quelle suo sua suoi sue loro prima dopo',
  ),
  article: /^(?:(?:il|lo|la|i|gli|le|un|uno|una)\s+|l['’]\s*)/i,
  elision: /^(?:l|d|un|dell|all|dall|nell|sull)['’](?=\p{L})/iu,
  to: 'a',
  labels: {
    'רש״י': 'Rashi',
    תוספות: 'Tosafot',
    'שולחן ערוך': 'Shulchan Arukh',
    'משנה תורה': 'Mishneh Torah',
    'אורח חיים': 'Orach Chayim',
    'יורה דעה': 'Yoreh Deah',
    'אבן העזר': 'Even HaEzer',
    'חושן משפט': 'Choshen Mishpat',
    ברייתא: 'baraità',
  },
};

export const PROSE_LANGUAGES: Readonly<Record<ProseLang, ProseLanguage>> = {
  en: EN,
  fr: FR,
  es: ES,
  ru: RU,
  it: IT,
};

/** One spelling per name and term, and nothing else: for a bare label such as
 *  a sage's name on a map, where there is no paragraph to format. */
export function respell(text: string, lang: ContentLang): string {
  if (lang === 'he') return text;
  let out = text;
  for (const [from, to] of PROSE_LANGUAGES[lang].spellings) out = out.replace(from, to);
  return out;
}
