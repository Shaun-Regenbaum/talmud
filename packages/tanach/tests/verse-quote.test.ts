import { describe, expect, it } from 'vitest';
import { bareHebrew, whereVerseIsQuoted, windowAround } from '../src/lib/verseQuote';

const EXODUS_2_3 =
  'וְלֹא־יָכְלָה עוֹד הַצְּפִינוֹ וַתִּקַּֽח־לוֹ תֵּבַת גֹּמֶא וַתַּחְמְרָה בַחֵמָר וּבַזָּפֶת וַתָּשֶׂם בָּהּ אֶת־הַיֶּלֶד וַתָּשֶׂם בַּסּוּף עַל־שְׂפַת הַיְאֹר׃';
const EXODUS_3_18 =
  'וְשָׁמְעוּ לְקֹלֶךָ וּבָאתָ אַתָּה וְזִקְנֵי יִשְׂרָאֵל אֶל־מֶלֶךְ מִצְרַיִם וַאֲמַרְתֶּם אֵלָיו יְהֹוָה אֱלֹהֵי הָעִבְרִיִּים נִקְרָה עָלֵינוּ';
const EXODUS_1_13 = 'וַיַּעֲבִדוּ מִצְרַיִם אֶת־בְּנֵי יִשְׂרָאֵל בְּפָרֶךְ׃';

describe('does a source quote the verse', () => {
  it('reads Hebrew without its vowels, and the Name one way', () => {
    expect(bareHebrew('וְלֹא־יָכְלָה עוֹד')).toBe('ולא יכלה עוד');
    expect(bareHebrew('יְהֹוָה אֱלֹהֵי')).toBe(bareHebrew('ה׳ אלהי'));
  });

  it('finds the verse where two of its neighbouring words appear', () => {
    const sotah = '״וְלֹא יָכְלָה עוֹד הַצְּפִינוֹ״. אַמַּאי? תִּצְפְּנֵיהּ וְתֵיזִיל! אֶלָּא, כֹּל הֵיכָא דַּהֲווֹ שָׁמְעִי מִצְרָאֵי';
    expect(whereVerseIsQuoted({ he: sotah, en: '' }, EXODUS_2_3, 'Exodus 2:3')).not.toBeNull();
  });

  it('finds a single word brought in quotation marks to be expounded', () => {
    const sotah = '״בְּפָרֶךְ״, רַבִּי אֶלְעָזָר אָמַר: בְּפֶה רַךְ.';
    expect(whereVerseIsQuoted({ he: sotah, en: '' }, EXODUS_1_13, 'Exodus 1:13')).not.toBeNull();
  });

  it('finds it by the reference in the translation, but not inside a longer number', () => {
    const he = 'הַנּוֹדֵר בָּרַבִּים אֵין לוֹ הֵיתֵר';
    expect(
      whereVerseIsQuoted(
        { he, en: 'as it is stated (Exodus 2:3), and so on' },
        EXODUS_2_3,
        'Exodus 2:3',
      ),
    ).not.toBeNull();
    expect(
      whereVerseIsQuoted({ he, en: 'as it is stated (Exodus 2:30)' }, EXODUS_2_3, 'Exodus 2:3'),
    ).toBeNull();
  });

  it('finds a quotation spelled with or without the vowel letters', () => {
    // Genesis 46:14 writes זבלון; Midrash Sekhel Tov quoting it writes זבולון.
    const verse = 'וּבְנֵי זְבֻלוּן סֶרֶד וְאֵלוֹן וְיַחְלְאֵל׃';
    const sekhelTov = 'ובני זבולון סרד ואלון ויחלאל. סרד, ששימשו את אחיהם בני יששכר';
    expect(whereVerseIsQuoted({ he: sekhelTov, en: '' }, verse, 'Genesis 46:14')).not.toBeNull();
  });

  it('says no for a passage that does not bring the verse', () => {
    // Jerusalem Talmud Nedarim 5:4:3, linked to Exodus 3:18. A note written
    // from it claimed the verse was its source and misquoted the verse.
    const nedarim =
      'הַנּוֹדֵר מִבְּנֵי הָעִיר וּבָא אַחֵר וְיָשַׁב שָׁם שְׁלֹשִׁים יוֹם מוּתָּר בּוֹ. נֵדֶר שֶׁלָּרַבִּים אֵין לוֹ הֵיתֵר. הַנּוֹדֵר בָּרַבִּים אֵין לוֹ הֵיתֵר.';
    expect(
      whereVerseIsQuoted(
        { he: nedarim, en: 'A person who makes a vow' },
        EXODUS_3_18,
        'Exodus 3:18',
      ),
    ).toBeNull();
  });

  it('does not mistake one word for another that only shares its consonants', () => {
    // Yoma 60b has "לא כלה"; Exodus 2:3 has "ולא יכלה". Not the same words.
    const yoma = 'וְהָא לֹא כִּלָּה אֶת הַדָּם';
    expect(whereVerseIsQuoted({ he: yoma, en: '' }, EXODUS_2_3, 'Exodus 2:3')).toBeNull();
    // Sifrei quotes the word "דבר"; Ecclesiastes 1:1 has "דברי".
    const kohelet = 'דִּבְרֵי קֹהֶלֶת בֶּן־דָּוִד מֶלֶךְ בִּירוּשָׁלָ͏ִם׃';
    const sifrei = '״דָּבָר״ אֵין דָּבָר בְּכׇל מָקוֹם אֶלָּא לְשׁוֹן קָשֶׁה';
    expect(whereVerseIsQuoted({ he: sifrei, en: '' }, kohelet, 'Ecclesiastes 1:1')).toBeNull();
  });

  it('finds a quotation made only of common words when four come together', () => {
    const verse = 'וַיְדַבֵּר יְהֹוָה אֶל־מֹשֶׁה לֵּאמֹר׃';
    const source = 'מַאי דִּכְתִיב וַיְדַבֵּר ה׳ אֶל מֹשֶׁה לֵּאמֹר, אָמַר לוֹ';
    expect(whereVerseIsQuoted({ he: source, en: '' }, verse, 'Numbers 1:1')).not.toBeNull();
  });

  it('finds the reference even after a longer one that starts the same', () => {
    expect(
      whereVerseIsQuoted(
        { he: 'נדר', en: 'see (Exodus 2:30), and it is stated (Exodus 2:3) as well' },
        EXODUS_2_3,
        'Exodus 2:3',
      ),
    ).not.toBeNull();
  });

  it('does not count words every verse shares', () => {
    const other = 'וַיֹּאמֶר אֵלָיו אֶת כׇּל בְּנֵי יִשְׂרָאֵל';
    expect(whereVerseIsQuoted({ he: other, en: '' }, EXODUS_1_13, 'Exodus 1:13')).toBeNull();
  });
});

describe('cutting a long source around the quotation', () => {
  const long = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ');

  it('leaves a short text whole', () => {
    expect(windowAround('a short text', 0.5, 100)).toBe('a short text');
  });

  it('keeps the part around the point, and marks what was cut', () => {
    const cut = windowAround(long, 0.5, 300);
    expect(cut.length).toBeLessThanOrEqual(310);
    expect(cut.startsWith('… ')).toBe(true);
    expect(cut.endsWith(' …')).toBe(true);
    expect(cut).toContain('word200');
    expect(cut).not.toContain('word0 ');
  });

  it('starts at the beginning for a quotation near the start', () => {
    const cut = windowAround(long, 0, 300);
    expect(cut.startsWith('word0 ')).toBe(true);
    expect(cut.endsWith(' …')).toBe(true);
  });
});
