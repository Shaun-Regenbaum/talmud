import { afterEach, describe, expect, it, vi } from 'vitest';
import { PARSHIYOT, parshaForChapter, parshaRange, parshiyotIn } from '../src/lib/parshiyot';
import { hebrewQuotes, misquotes } from '../src/lib/quoteCheck';
import { sefariaHref } from '../src/lib/sources';
import { parshaTeachings, placeInRange, spread } from '../src/worker/dvar-sources';
import { tidyHebrew } from '../src/worker/run-ports';

const EXODUS_1_14 = 'וַיְמָרְרוּ אֶת־חַיֵּיהֶם בַּעֲבֹדָה קָשָׁה בְּחֹמֶר וּבִלְבֵנִים וּבְכָל־עֲבֹדָה בַּשָּׂדֶה';

describe('Hebrew quotations are checked against their sources', () => {
  it('catches the misquote that reached readers: with sons, for with bricks', () => {
    const dvar = 'Israel’s life was made bitter "בחומר ובבנים" (with mortar and with bricks).';
    expect(misquotes(dvar, [EXODUS_1_14])).toEqual(['בחומר ובבנים']);
  });

  it('accepts the same words with other vowels, maqaf and full spelling', () => {
    expect(misquotes('"בחומר ובלבנים" and "את חייהם"', [EXODUS_1_14])).toEqual([]);
    // Quoting from "And as they oppressed them" people leave off the "and".
    expect(misquotes('"כאשר יענו אותו"', ['וְכַאֲשֶׁר יְעַנּוּ אֹתוֹ כֵּן יִרְבֶּה'])).toEqual([]);
    expect(misquotes('"יענו אותו כן ירבה"', ['וְכַאֲשֶׁר יְעַנּוּ אֹתוֹ כֵּן יִרְבֶּה'])).toEqual([]);
  });

  it('lets a quotation start after a word’s prefix, and nothing looser', () => {
    const verse = 'וַיִּרְבּוּ וַיַּעַצְמוּ בִּמְאֹד מְאֹד';
    expect(misquotes('"מאד מאד"', [verse])).toEqual([]);
    expect(misquotes('"במאד במאד"', [verse])).toEqual(['במאד במאד']);
    expect(misquotes('"בנים ובכל"', [EXODUS_1_14])).toEqual(['בנים ובכל']);
  });

  it('reads God’s name and an ellipsis the way people write them', () => {
    const verse = 'וַיֹּאמֶר יְהוָה אֶל־מֹשֶׁה עַתָּה תִרְאֶה';
    expect(misquotes('"ויאמר ה׳ אל משה"', [verse])).toEqual([]);
    expect(misquotes('"ויאמר ה\' … עתה תראה"', [verse])).toEqual([]);
  });

  it('does not mistake abbreviations for quotations', () => {
    expect(hebrewQuotes('רמב"ן ורש"י מפרשים את הפסוק הזה, וכן כתב רשב"ם.')).toEqual([]);
    expect(hebrewQuotes('שנאמר ש"הבה נתחכמה לו", כך אמר פרעה')).toEqual(['הבה נתחכמה לו']);
  });

  it('does not join words from two sources into one quotation', () => {
    expect(misquotes('"אחת שתים"', ['אחת', 'שתים'])).toEqual(['אחת שתים']);
  });
});

describe('Hebrew fields are tidied', () => {
  it('drops Latin letters in parentheses and a quotation repeated after itself', () => {
    expect(tidyHebrew('הכלי יקר (Kli Yakar) שואל')).toBe('הכלי יקר שואל');
    expect(tidyHebrew('ואמר "כי אהיה עמך" (כי אהיה עמך).')).toBe('ואמר "כי אהיה עמך".');
  });

  it('keeps a reference to a verse', () => {
    const text = 'כתוב "לך לך" (בראשית יב, א).';
    expect(tidyHebrew(text)).toBe(text);
  });
});

describe('the parsha table', () => {
  const EXODUS = [
    22, 25, 22, 31, 23, 30, 29, 28, 35, 29, 10, 51, 22, 31, 27, 36, 16, 27, 25, 23, 37, 30, 33, 18,
    40, 37, 21, 43, 46, 38, 18, 35, 23, 35, 35, 38, 29, 31, 43, 38,
  ];
  const named = (section: string) => PARSHIYOT.find((p) => p.section === section)!;

  it('has 54 parshiyot, each with a modern essay', () => {
    expect(PARSHIYOT).toHaveLength(54);
    expect(PARSHIYOT.every((p) => p.essay.title && p.essay.ref.includes(p.section))).toBe(true);
  });

  it('ends a parsha where the next one starts, and the last at the end of the book', () => {
    expect(parshaRange(named('Shemot'), EXODUS)).toMatchObject({ endChapter: 6, endVerse: 1 });
    expect(parshaRange(named('Vaera'), EXODUS)).toMatchObject({ endChapter: 9, endVerse: 35 });
    expect(parshaRange(named('Pekudei'), EXODUS)).toMatchObject({ endChapter: 40, endVerse: 38 });
  });

  it('gives a shared chapter to this week’s parsha, or else to the one with more of it', () => {
    const shemot = { book: 'Exodus', startChapter: 1, startVerse: 1, endChapter: 6, endVerse: 1 };
    expect(parshaForChapter('Exodus', 6, 30, shemot)?.section).toBe('Shemot');
    expect(parshaForChapter('Exodus', 6, 30)?.section).toBe('Vaera');
    expect(parshaForChapter('Genesis', 47, 31)?.section).toBe('Vayigash');
    expect(parshaForChapter('Isaiah', 27, 13)).toBeNull();
  });

  it('finds both parshiyot of a joined week', () => {
    const joined = {
      book: 'Exodus',
      startChapter: 35,
      startVerse: 1,
      endChapter: 40,
      endVerse: 38,
    };
    expect(parshiyotIn(joined).map((p) => p.section)).toEqual(['Vayakhel', 'Pekudei']);
  });
});

describe('teachings for a dvar', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('numbers a range from its real first verse', () => {
    const range = { book: 'Exodus', startChapter: 6, startVerse: 2, endChapter: 9, endVerse: 35 };
    expect(placeInRange(range, [1, 1, 3])).toEqual({ chapter: 6, verse: 2, rest: [3] });
    expect(placeInRange(range, [2, 5])).toEqual({ chapter: 7, verse: 5, rest: [] });
    const one = { ...range, startChapter: 31, startVerse: 1, endChapter: 31, endVerse: 30 };
    expect(placeInRange(one, [4, 2])).toEqual({ chapter: 31, verse: 4, rest: [2] });
  });

  it('takes whole teachings only, and leaves out a teacher Sefaria cannot supply', async () => {
    const whole = 'תורה '.repeat(120).trim();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) =>
        decodeURIComponent(String(input)).includes('Kedushat Levi')
          ? new Response(null, { status: 500 })
          : Response.json({
              versions: [{ language: 'he', text: [['קצר', whole], ['תורה '.repeat(900)]] }],
            }),
      ),
    );
    const parsha = PARSHIYOT.find((p) => p.section === 'Shemot')!;
    const range = { book: 'Exodus', startChapter: 1, startVerse: 1, endChapter: 6, endVerse: 1 };
    const found = await parshaTeachings(parsha, range, 'chassidic');
    expect(found.map(({ ref }) => ref)).toEqual(['Sefat Emet, Exodus, Shemot 1:2']);
    expect(found[0].teacher).toBe('Sefat Emet (שפת אמת)');
  });

  it('spreads its choices over the whole list', () => {
    expect(spread([1, 2, 3, 4, 5, 6, 7, 8], 4)).toEqual([1, 3, 5, 7]);
    expect(spread([1, 2], 4)).toEqual([1, 2]);
  });
});

it('links to Sefaria titles that hold punctuation', () => {
  expect(sefariaHref('Kli Yakar on Exodus 1:9:3')).toBe(
    'https://www.sefaria.org/Kli_Yakar_on_Exodus_1.9.3',
  );
  expect(sefariaHref('Covenant and Conversation; Numbers, What Made Joshua Different?')).toContain(
    'Different%3F',
  );
});
