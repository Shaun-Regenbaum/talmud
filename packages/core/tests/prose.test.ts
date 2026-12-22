import { describe, expect, it } from 'vitest';
import { fixedSpellings } from '../src/text/hebraize';
import { PROSE_LANGUAGES, respell } from '../src/text/languages';
import { hebrewInsideQuotes, pagePairs, pairsIn } from '../src/text/pairs';
import { heKey } from '../src/text/phrases';
import {
  buildProseList,
  formatProse,
  type ProseItem,
  type ProseListInput,
} from '../src/text/prose';

const en = (text: string, input?: ProseListInput) =>
  formatProse(text, { lang: 'en', list: input && buildProseList('en', input) });
const fr = (text: string, input?: ProseListInput) =>
  formatProse(text, { lang: 'fr', list: input && buildProseList('fr', input) });
const es = (text: string, input?: ProseListInput) =>
  formatProse(text, { lang: 'es', list: input && buildProseList('es', input) });
const name = (local: string, he: string): ProseItem => ({ local, he, kind: 'name' });
const term = (local: string, he: string): ProseItem => ({ local, he, kind: 'term' });
const YOCHANAN = { items: [name('Rabbi Yochanan', 'רַבִּי יוֹחָנָן')] };

describe('the first mention is Hebrew (English), later ones are Hebrew', () => {
  it.each([
    [
      'turns English (Hebrew) round',
      'Rabbi Yoḥanan (רבי יוחנן) holds they were. Later Rabbi Yoḥanan answers.',
      'רבי יוחנן (Rabbi Yoḥanan) holds they were. Later רבי יוחנן answers.',
    ],
    [
      'moves a late gloss to the first mention',
      'Rabbi Yoḥanan holds. Later Rabbi Yoḥanan (רבי יוחנן) answers.',
      'רבי יוחנן (Rabbi Yoḥanan) holds. Later רבי יוחנן answers.',
    ],
    [
      'adds the Hebrew where none was written, and keeps possession',
      "Rabbi Yochanan's objection stands, and Rabbi Yochanan's student agrees.",
      "רבי יוחנן (Rabbi Yochanan's) objection stands, and רבי יוחנן's student agrees.",
    ],
    ['explains a bare Hebrew name', 'רבי יוחנן says so.', 'רבי יוחנן (Rabbi Yochanan) says so.'],
    [
      'reads ר׳ as רבי',
      'ר׳ יוחנן says so, and רבי יוחנן repeats it.',
      'ר׳ יוחנן (Rabbi Yochanan) says so, and רבי יוחנן repeats it.',
    ],
    [
      'leaves a name inside other parentheses',
      'The view (as Rabbi Yochanan held) stands.',
      'The view (as Rabbi Yochanan held) stands.',
    ],
    [
      'never writes English inside a Hebrew phrase',
      "the words 'אמר רבי יוחנן משום רבי שמעון' open it.",
      "the words 'אמר רבי יוחנן משום רבי שמעון' open it.",
    ],
  ])('%s', (_name, input, expected) => {
    expect(en(input, YOCHANAN)).toBe(expected);
    expect(en(expected, YOCHANAN)).toBe(expected);
  });

  it('starts again in each paragraph', () => {
    expect(en('Rashi; Rashi\n\nRashi; Rashi')).toBe('רש״י (Rashi); רש״י\n\nרש״י (Rashi); רש״י');
  });

  it('never splits a longer name', () => {
    const items = [name('Rav', 'רב'), name('Rav Huna', 'רב הונא')];
    expect(en('Rav Papa asks and Rav answers.', { items })).toBe(
      'Rav Papa asks and רב (Rav) answers.',
    );
    const longer = "Rav Huna brei d'Rav Yehoshua agrees.";
    expect(en(longer, { items })).toBe(longer);
  });

  it('recognises a one-word name from the page’s list after its own gloss', () => {
    expect(en("by Rav (רב), and Rav's school", { items: [name('Rav', 'רב')] })).toBe(
      "by רב (Rav), and רב's school",
    );
  });

  it('spreads a phrase, and leaves a one-word term as an ordinary word later', () => {
    const items = [term('the sacred maneh', 'מנה של קודש'), term('halachic', 'הלכתית')];
    expect(en('the sacred maneh (מנה של קודש) was double; the sacred maneh held.', { items })).toBe(
      'the מנה של קודש (sacred maneh) was double; the מנה של קודש held.',
    );
    expect(en('The halachic (הלכתית) standard and halachic (הלכתית) proof.', { items })).toBe(
      'The הלכתית (halachic) standard and halachic proof.',
    );
  });

  it('matches the longest phrase, across aliases and across terms', () => {
    const items = [
      term('analogy', 'גזירה שווה'),
      term('verbal analogy', 'גזירה שווה'),
      term('slaughter', 'שחיטה'),
      term('slaughter knife', 'סכין שחיטה'),
    ];
    expect(en('verbal analogy', { items })).toBe('גזירה שווה (verbal analogy)');
    expect(en('slaughter knife', { items })).toBe('סכין שחיטה (slaughter knife)');
  });
});

describe('works and authorities both readers know', () => {
  const reported =
    'The mishna\'s inference that only redeemed animals are exempt from the firstborn and gifts leads רש״י (רש"י) to explain';
  it.each(['Rashi', 'Rashi (רש"י)', 'Rashi (רש״י)', 'רש״י (רש"י)', 'רש״י (רש”י)'])(
    'repairs the reported sentence with %s',
    (mention) => {
      const out = en(reported.replace('רש״י (רש"י)', mention));
      expect(out).toBe(reported.replace('רש״י (רש"י)', 'רש״י (Rashi)'));
      expect(en(out)).toBe(out);
    },
  );

  it.each(fixedSpellings(PROSE_LANGUAGES.en, 'en').map((i) => [i.local, i.he]))(
    'explains %s once',
    (local, he) => {
      const out = en(`${local}; ${local}`);
      expect(out).toBe(`${he} (${local}); ${he}`);
      expect(en(out)).toBe(out);
      expect(en(`${local} (${he.replace(/״/g, '"')})`)).toBe(`${he} (${local})`);
    },
  );

  it.each([
    ['Tosafot; Tosfos', 'תוספות (Tosafot); תוספות'],
    ['Tosafot HaRosh; Tosafot', 'תוספות הרא״ש (Tosafot HaRosh); תוספות (Tosafot)'],
    ['Mishneh Torah (Hilchot Shabbat 8:1)', 'משנה תורה (Mishneh Torah) (Hilchot Shabbat 8:1)'],
    ['Rosh Hashanah; Rosh Chodesh', 'Rosh Hashanah; Rosh Chodesh'],
    ['Ibn Ezra and Radak agree.', 'אבן עזרא (Ibn Ezra) and רד״ק (Radak) agree.'],
    ['Bekhor Shor explains', 'בכור שור (Bekhor Shor) explains'],
    ["Rashi; רש״י (Rashi's) position", "רש״י (Rashi); רש״י's position"],
    ["רש״י's position", "רש״י (Rashi's) position"],
    ['רש״י (Rashi); רש"י (a commentary)', 'רש״י (Rashi); רש"י (a commentary)'],
    ['רש״י (Rashi); רש״י ( Rashi )', 'רש״י (Rashi); רש״י'],
    ["'Rashi'", "'רש״י' (Rashi)"],
    ["'according to Rashi'", "'according to רש״י' (Rashi)"],
    ["'Rashi's view'", "'רש״י (Rashi's) view'"],
    ["'רש״י' (Rashi); 'רש״י' (Rashi)", "'רש״י' (Rashi); 'רש״י'"],
  ])('%s', (input, expected) => {
    expect(en(input)).toBe(expected);
    expect(en(expected)).toBe(expected);
  });

  it('a page list never undoes a known spelling', () => {
    const items = [name('Rashi', 'רש"י')];
    for (const input of ['Rashi; Rashi', 'Rashi Explains', 'Rashi (רש"י)'])
      expect(en(input, { items })).toBe(en(input));
  });
});

describe('which words a Hebrew parenthesis belongs to', () => {
  const pairs = (text: string) => pairsIn(text, PROSE_LANGUAGES.en).map((p) => [p.local, p.kind]);

  it.each([
    [
      'a known pair',
      'He argued, via a verbal analogy (גזירה שווה), yes.',
      'verbal analogy',
      'term',
    ],
    ['a known place', 'head of the academy at Pumbedita (פומבדיתא)', 'Pumbedita', 'name'],
    ['what the Hebrew sounds like', 'a visit to Mishmahig (משמהיג) followed', 'Mishmahig', 'term'],
    [
      'a sage, title first',
      'Later Rabbi Eliezer ben Hyrcanus (רבי אליעזר בן הורקנוס)',
      'Rabbi Eliezer ben Hyrcanus',
      'name',
    ],
    ['a sage after the Hebrew', 'רב אחאי (Rav Achai) was a sage', 'Rav Achai', 'name'],
  ])('%s', (_name, text, local, kind) => {
    expect(pairs(text)).toEqual([[local, kind]]);
  });

  it.each([
    ['words it cannot place', 'does not reject the prayer of the many (רבים)'],
    ['a name cut short', 'Rabbi Yehuda (רבי יוסי ברבי יהודה)'],
    ['a source reference', 'as he says (5b, s.v. אך חלק)'],
    ['a comment after Hebrew', 'לכתחילה (the ideal) and רש״י (d. 1105)'],
  ])('leaves %s as written', (_name, text) => {
    expect(pairs(text)).toEqual([]);
  });

  it('puts the Hebrew of a quotation inside its quote marks', () => {
    expect(
      hebrewInsideQuotes("the phrase 'from that day onward' (מאותו היום ואילך) shows it."),
    ).toBe("the phrase 'מאותו היום ואילך' (from that day onward) shows it.");
    expect(hebrewInsideQuotes('« tu as prié » (פיללתה)')).toBe('« פיללתה » (tu as prié)');
    const plain = 'the sacred maneh (מנה של קודש) was double.';
    expect(hebrewInsideQuotes(plain)).toBe(plain);
  });
});

describe('what one paragraph teaches the rest of the page', () => {
  const page = (texts: string[], sages = [] as { name: string; nameHe: string }[]) =>
    pagePairs(texts, sages, PROSE_LANGUAGES.en).map((i) => [i.local, heKey(i.he)]);

  it('spreads a sage from one paragraph and a phrase from two', () => {
    const maneh = 'the ritual impurity (טומאה) of';
    expect(page(['Rav Achai (רב אחאי) asked', maneh])).toEqual([['Rav Achai', 'רב אחאי']]);
    expect(page([maneh, `${maneh} it`])).toEqual([['ritual impurity', 'טומאה']]);
  });

  it('keeps the usual Hebrew, and neither when two forms tie', () => {
    const a = 'Rav Achai (רב אחאי)';
    const b = 'Rav Achai (רב אחא)';
    expect(page([a, `${a} said`, b])).toEqual([['Rav Achai', 'רב אחאי']]);
    expect(page([a, b])).toEqual([]);
  });

  it('adds the page’s sages, without vowel marks', () => {
    expect(page([], [{ name: 'Rava', nameHe: 'רָבָא' }])).toEqual([['Rava', 'רבא']]);
    expect(page([], [{ name: 'Rava', nameHe: '' }])).toEqual([]);
  });
});

describe('small repairs', () => {
  it.each([
    ['a repeated Hebrew name', 'רבי שמעון (רבי שמעון) agrees.', 'רבי שמעון agrees.'],
    ['a second spelling', 'after עריפה (עורפה), it is forbidden.', 'after עריפה, it is forbidden.'],
    ['long dashes', 'Shemot 13:13 — the donkey — helps.', 'Shemot 13:13, the donkey, helps.'],
    ['ranges', 'chapters 3—5 and 10a—11b', 'chapters 3 to 5 and 10a to 11b'],
  ])('%s', (_name, input, expected) => {
    expect(en(input)).toBe(expected);
  });

  it.each([
    'מלא צואר (מלא צואר וחוץ לצואר) is wider.',
    'the מצוה (mitzvah) of the priest',
    'the מִצְוָהּ (mitzvah) of the priest',
    'מצוה’s (mitzvah) requirement',
    'Rabban Gamliel of Yavneh (II)',
  ])('leaves alone: %s', (input) => {
    expect(en(input)).toBe(input);
  });

  it('capitalizes the opening when asked', () => {
    expect(formatProse('using a rod', { lang: 'en', capitalize: true })).toBe('Using a rod');
  });
});

describe('French and Spanish follow the same rules', () => {
  it('writes each name one way, Hebrew first, once', () => {
    expect(fr('Rabbi Yochanan (רבי יוחנן) dit, et Rabbi Yohanan répond.')).toBe(
      'רבי יוחנן (Rabbi Yohanan) dit, et רבי יוחנן répond.',
    );
    expect(es('Rabbi Meir (רבי מאיר) dice, y Rabí Meir responde.')).toBe(
      'רבי מאיר (Rabí Meir) dice, y רבי מאיר responde.',
    );
  });

  it('finds the page’s sages under the language’s own spelling', () => {
    const sages = [
      { name: 'Rabbi Yochanan', nameHe: 'רבי יוחנן' },
      { name: 'Rav Chisda', nameHe: 'רב חסדא' },
    ];
    expect(fr("l'avis de Rabbi Yohanan", { sages })).toBe("l'avis de רבי יוחנן (Rabbi Yohanan)");
    expect(es('en nombre de Rav Jisda', { sages })).toBe('en nombre de רב חסדא (Rav Jisda)');
  });

  it('uses its own label for a work and its own word in a range', () => {
    expect(fr('Rashi et les Tosafot, 3—5')).toBe('רש״י (Rachi) et les תוספות (Tossafot), 3 à 5');
    expect(es('Rashi, 3—5')).toBe('רש״י (Rashi), 3 a 5');
    expect(fr("d'Abayé et l'opinion de Rachi")).toBe("d'Abayé et l'opinion de רש״י (Rachi)");
  });

  it.each([
    'El que halla esposa halla el bien.',
    'amar (querer) a Dios',
    'Rema con fuerza y rema otra vez.',
  ])('never takes an ordinary Spanish word for a Hebrew one: %s', (input) => {
    expect(es(input)).toBe(input);
  });

  it('keeps the French spellings, whole words only', () => {
    const s = (text: string) => respell(text, 'fr');
    expect(s('Rabbi Meir et Rabbi Yoḥanan')).toBe('Rabbi Méïr et Rabbi Yohanan');
    expect(s('Shmuel dit selon Rashi et les Tosafot')).toBe(
      'Shmouel dit selon Rachi et les Tossafot',
    );
    expect(s('la Gemara et la Mishna, Shabbat, une baraita')).toBe(
      'la Guemara et la Michna, Chabbat, une baraïta',
    );
    expect(s('Meiri, Yehudit et Rashba')).toBe('Meiri, Yehudit et Rashba');
    expect(s('dans le Talmud, le Talmud Bavli, du Talmud de Jérusalem')).toBe(
      'dans la Guemara, le Talmud Bavli, du Talmud de Jérusalem',
    );
    expect(respell('la Gemara, la Torah y Mishneh Torah', 'es')).toBe(
      'la Guemará, la Torá y Mishneh Torah',
    );
  });

  it('never applies a list made for another language', () => {
    const list = buildProseList('en', { items: [name('Rav Ami', 'רב אמי')] });
    expect(formatProse('Rav Ami dit', { lang: 'fr', list })).toBe('Rav Ami dit');
  });
});

describe('mistakes a reviewer found before release', () => {
  it('never takes a source for a sage’s name', () => {
    const cited = 'Rav Ashi (שבת כג:) rules.';
    expect(en(cited)).toBe(cited);
    expect(en('Rav Ashi objects.', { texts: [cited] })).toBe('Rav Ashi objects.');
  });

  it('keeps a number that a repeat mention adds', () => {
    const out = en(
      'The primary categories of damage (אבות נזיקין) are disputed. He counts four primary categories of damage (אבות נזיקין).',
    );
    expect(out).toContain('four');
    const items = [term('sacred maneh', 'מנה של קודש'), term('double sacred maneh', 'מנה של קודש')];
    expect(en('a sacred maneh and a double sacred maneh', { items })).toBe(
      'a מנה של קודש (sacred maneh) and a מנה של קודש (double sacred maneh)',
    );
  });

  it('gives a one-word term its Hebrew only where the writer put it', () => {
    expect(en('He says it is fine. A fine (קנס) applies.')).toBe(
      'He says it is fine. A קנס (fine) applies.',
    );
  });

  it.each([
    ['en', 'May he get (and keep) the money?'],
    ['es', 'Halla (encuentra) pan.'],
    ['es', 'Rosh Hashaná es un día festivo, y Rosh Jodesh también.'],
    ['en', 'the Rosh Yeshiva of Sura'],
  ] as const)('leaves ordinary words alone (%s): %s', (lang, input) => {
    expect(formatProse(input, { lang })).toBe(input);
  });

  it('drops a letter that belongs to the daf’s sentence, not to the name', () => {
    const he = (name: string, nameHe: string) =>
      pagePairs([], [{ name, nameHe }], PROSE_LANGUAGES.en)[0].he;
    expect(he('Rav', 'לרב')).toBe('רב');
    expect(he('Shmuel', 'ושמואל')).toBe('שמואל');
    expect(he('Rabbi Yochanan', 'דרבי יוחנן')).toBe('רבי יוחנן');
    for (const [name, nameHe] of [
      ['Levi', 'לוי'],
      ['Hillel', 'הלל'],
      ['Shmuel', 'שמואל'],
      ['Mareimar', 'מרימר'],
      ['Rav Huna', 'רב הונא'],
    ])
      expect(he(name, nameHe)).toBe(nameHe);
  });

  it('keeps a French plural plural', () => {
    expect(fr('Deux baraitot (ברייתות) sont citées.')).toBe('Deux ברייתות (baraïtot) sont citées.');
  });
});

it('shows Hebrew exactly as saved', () => {
  const he = 'רש״י (רש"י) מפרש — כאן';
  expect(formatProse(he, { lang: 'he' })).toBe(he);
  expect(formatProse(he, { lang: 'en' })).toBe(he);
  expect(formatProse('Rashi (רש"י) בעברית', { lang: 'he' })).toBe('Rashi (רש"י) בעברית');
});

// A pattern that retries every split of a long run once hung this formatter for
// 12 seconds on one real paragraph (Berakhot 2a).
it.each([
  ['a long Hebrew phrase before a parenthesis', `${'יֵלֵף מִבְּרִיָּיתוֹ '.repeat(80)}— x (Rabbi Meir)`],
  ['a long parenthesis', `a rule (${'מנה של קודש '.repeat(200)})`],
  ['one that never closes', `Rashi (${'רב '.repeat(2000)}`],
  ['many quote marks', `${"'a ".repeat(2000)}(רב)`],
  ['a long run of names', 'Rabbi Yochanan bar '.repeat(300)],
  ['a gap after an open parenthesis', `A (${' '.repeat(4000)}x`],
  ['many open parentheses', '( a '.repeat(3000)],
])('stays quick on %s', (_name, input) => {
  const start = performance.now();
  en(input);
  expect(performance.now() - start).toBeLessThan(500);
});
