import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script, no types
import * as lib from '../scripts/words-lib.mjs';
// @ts-expect-error plain .mjs script, no types
import * as measure from '../scripts/words-measure.mjs';
import { markVerseHtml, type WordMark } from '../src/lib/wordLens';
import { stripFootnotes } from '../src/worker/sefaria-sources';
// A few real verses and dictionary entries cut from the sources; see `source` and `why` in the file.
import sample from './fixtures/words-sample.json';

interface Word {
  key: string;
  morph: string;
  text: string;
  cons: string;
  role: 'main' | 'k' | 'q';
  spot: number;
  skip?: string | null;
}
interface Verse {
  ch: number;
  v: number;
  words: Word[];
}
type Books = Record<string, Verse[]>;
interface Entry {
  h: string;
  g: string;
  c: number;
  o: string[];
  s?: string;
  m?: string;
  r?: string;
  rc?: number;
  a?: 1;
}
interface CheckResult {
  letters: string;
  status: string;
  reason?: string;
  role: string | null;
  readerRole?: string | null;
}

const BOOK_OF: Record<string, string> = lib.OSIS_TO_BOOK;
// The sources do not agree on the order of two marks on one letter (dagesh and
// vowel). The order does not change what is shown, so compare without it.
const heading = (hebrew: string) => hebrew.normalize('NFC');
const reader: Record<string, Record<string, string>> = sample.sefaria;

function load() {
  const lexIndex = lib.parseLexicalIndex(sample.lexicalIndex);
  const strong = lib.parseStrongLexicon(sample.strong);
  const books: Books = {};
  for (const [osis, xml] of Object.entries(sample.oshb)) {
    books[BOOK_OF[osis]] = lib.renumberForReader(BOOK_OF[osis], lib.parseOshbBook(xml));
  }
  lib.annotateBooks(books, lexIndex, strong);
  return { books, strong, lexIndex };
}

function verse(books: Books, book: string, ch: number, v: number): Verse {
  const found = books[book].find((x) => x.ch === ch && x.v === v);
  if (!found) throw new Error(`no ${book} ${ch}:${v} in the fixture`);
  return found;
}

function build() {
  const data = load();
  const built: {
    index: Record<string, Entry>;
    bookFiles: Record<string, { book: string; words: Record<string, WordMark[]> }>;
  } = lib.buildConcordance(data);
  return { ...data, ...built };
}

function place(book: string, ref: string, html = reader[book][ref]): CheckResult[] {
  const { books, bookFiles } = build();
  const [ch, v] = ref.split(':').map(Number);
  return measure.checkVerse({
    html: measure.stripFootnotes(html),
    marks: bookFiles[book].words[ref],
    oshbWords: verse(books, book, ch, v).words,
    markVerseHtml,
  }).results;
}

describe('reading the Open Scriptures Hebrew Bible', () => {
  it('keeps a written form and its read form in one spot', () => {
    const words = verse(load().books, 'Genesis', 8, 17).words;
    const written = words.find((w) => w.role === 'k');
    const read = words.find((w) => w.role === 'q');
    expect(written?.cons).toBe('הוצא');
    expect(read?.cons).toBe('היצא');
    expect(read?.spot).toBe(written?.spot);
    const mainSpots = words.filter((w) => w.role === 'main').map((w) => w.spot);
    expect(new Set(mainSpots).size).toBe(mainSpots.length);
  });

  it('numbers verses the way the reader does', () => {
    expect(lib.readerVerseOf('Exodus', 20, 16)).toEqual([20, 13]);
    expect(lib.readerVerseOf('Exodus', 20, 18)).toEqual([20, 15]);
    expect(lib.readerVerseOf('Deuteronomy', 5, 21)).toEqual([5, 18]);
    expect(lib.readerVerseOf('Numbers', 25, 19)).toEqual([26, 1]);
    expect(lib.readerVerseOf('Genesis', 8, 17)).toEqual([8, 17]);
    // OSHB Exodus 20:13-16 are four short verses; the reader shows one.
    const { books } = load();
    const joined = verse(books, 'Exodus', 20, 13).words.map((w) => w.cons);
    expect(joined).toEqual([
      'לא',
      'תרצח',
      'לא',
      'תנאף',
      'לא',
      'תגנב',
      'לא',
      'תענה',
      'ברעך',
      'עד',
      'שקר',
    ]);
    expect(books.Exodus.some((x) => x.ch === 20 && x.v === 14)).toBe(false);
  });
});

describe('counting dictionary words', () => {
  it('counts a written form and its read form once when they are the same word', () => {
    const counts = lib.countLemmas(load().books);
    expect(counts.get('3318')).toMatchObject({ c: 1, o: ['Genesis 8:17'] });
    expect(counts.get('1487')).toMatchObject({ c: 1, o: ['Job 7:5'] });
  });

  it('counts each once when they are different words', () => {
    const counts = lib.countLemmas(load().books);
    expect(counts.get('3455').o).toEqual(['Genesis 24:33']);
    // "Put" is also in Esther 3:1; the pair adds one use, not two.
    expect(counts.get('7760 a').o).toEqual(['Genesis 24:33', 'Esther 3:1']);
  });

  it('counts a two-word pair by the larger side', () => {
    const word = (key: string, role: string, spot: number) => ({ key, role, spot });
    // Written "he and-she", read "she and-he": two uses of the pronoun, not four.
    const pair = [
      word('1931', 'k', 1),
      word('1931', 'k', 1),
      word('1931', 'q', 1),
      word('1931', 'q', 1),
    ];
    expect(lib.usesInVerse(pair, (w: { key: string }) => w.key).get('1931')).toBe(2);
    // One written word against two read words of other dictionary words: one use each.
    const split = [word('1144', 'k', 1), word('1137', 'q', 1), word('4480 a', 'q', 1)];
    const uses = lib.usesInVerse(split, (w: { key: string }) => w.key);
    expect([uses.get('1144'), uses.get('1137'), uses.get('4480 a')]).toEqual([1, 1, 1]);
  });

  it('leaves names out, whichever way the sources mark them', () => {
    const { books } = load();
    const reason = (book: string, ch: number, v: number, key: string) =>
      verse(books, book, ch, v).words.find((w) => w.key === key)?.skip;
    expect(reason('Esther', 3, 1, '91')).toBe('people-of-a-place');
    expect(reason('Genesis', 23, 2, '7153+')).toBe('name-part');
    // The Arba of Kiriath-Arba is tagged as the number four.
    expect(reason('Genesis', 23, 2, '7153')).toBe('name-tail');
    // Baca is tagged as an ordinary noun; both dictionaries file it as a name.
    expect(reason('Psalms', 84, 7, '1056')).toBe('dictionary-name');
    expect(reason('Genesis', 8, 17, '3318')).toBeNull();
    const counts = lib.countLemmas(books);
    expect(counts.get('91')).toMatchObject({ c: 0, names: 1 });
    expect(counts.has('7153+')).toBe(false);
  });

  it('needs both dictionaries to call an ordinary-looking word a name', () => {
    const word = (key: string): Word => ({
      key,
      morph: 'HNcmsa',
      text: '',
      cons: 'א',
      role: 'main',
      spot: 1,
    });
    const run = (strongSaysName: boolean) => {
      const books: Books = { Test: [{ ch: 1, v: 1, words: [word('4136'), word('7218 b')] }] };
      const lexIndex = {
        byKey: new Map([
          ['4136', { pos: 'Np' }],
          ['7218 b', { pos: 'Ng' }],
        ]),
      };
      const strong = new Map([
        ['H4136', { name: strongSaysName }],
        ['H7218', { name: false }],
      ]);
      lib.annotateBooks(books, lexIndex, strong);
      return books.Test[0].words.map((w) => w.skip);
    };
    // LexicalIndex files "opposite" (4136) as a name; Strong's does not, so it still counts.
    // A key with a letter has no Strong's entry of its own, so LexicalIndex decides alone.
    expect(run(false)).toEqual([null, 'dictionary-name']);
    expect(run(true)).toEqual(['dictionary-name', 'dictionary-name']);
  });

  it('does not count a number without its letter when the letter is used elsewhere', () => {
    const word = (key: string): Word => ({
      key,
      morph: 'HNcbsc',
      text: 'עַיִן',
      cons: 'עין',
      role: 'main',
      spot: 1,
    });
    const books: Books = {
      Test: [{ ch: 1, v: 1, words: [word('5869 a'), word('5869'), word('922')] }],
    };
    lib.annotateBooks(books, null);
    expect(books.Test[0].words.map((w) => w.skip)).toEqual([null, 'unlettered', null]);
  });

  it('refuses to count before the names have been decided', () => {
    const books = {
      Test: [{ ch: 1, v: 1, words: [{ key: '922', morph: 'HNcmsa', role: 'main', spot: 1 }] }],
    };
    expect(() => lib.countLemmas(books)).toThrow(/annotateBooks/);
  });

  it('calls a word rare at ten uses, an Aramaic word at two', () => {
    const hebrew = (c: number, names = 0) => ({ c, names, hebrew: c, aramaic: 0 });
    const aramaic = (c: number) => ({ c, names: 0, hebrew: 0, aramaic: c });
    expect(lib.isRare(hebrew(10))).toBe(true);
    expect(lib.isRare(hebrew(11))).toBe(false);
    expect(lib.isRare(hebrew(0))).toBe(false);
    expect(lib.isRare(aramaic(lib.ARAMAIC_RARE_MAX))).toBe(true);
    expect(lib.isRare(aramaic(lib.ARAMAIC_RARE_MAX + 1))).toBe(false);
    // Sheol: an ordinary noun twice, a proper noun 64 times.
    expect(lib.isRare(hebrew(2, 64))).toBe(false);
    // A forest three times and a place name four times is still a rare word.
    expect(lib.isRare(hebrew(3, 4))).toBe(true);
  });
});

describe('building the list', () => {
  it('gives every listed word as many places as its count, and lists no name', () => {
    const { index } = build();
    for (const [key, row] of Object.entries(index)) {
      expect(row.o.length, key).toBe(row.c);
      expect(key.endsWith('+'), key).toBe(false);
    }
    expect(index['91']).toBeUndefined();
    expect(index['7153']).toBeUndefined();
    expect(index['1056']).toBeUndefined();
    expect(index['1487'].c).toBe(1);
  });

  it('marks both forms of a pair and says which is which', () => {
    const marks = build().bookFiles.Job.words['7:5'];
    expect(marks).toContainEqual(['וגיש', 1, '1487', 1, 'k']);
    expect(marks).toContainEqual(['וגוש', 1, '1487', 1, 'q']);
    expect(marks.filter((m) => m[2] === '3847')).toEqual([['לבש', 1, '3847', 1]]);
  });

  it('flags Aramaic words', () => {
    const { index } = build();
    // Jeremiah 10:11 is Aramaic and has "heavens" twice.
    expect(index['8065']).toMatchObject({ c: 2, a: 1 });
    expect(index['772'].a).toBe(1);
    expect(index['1487'].a).toBeUndefined();
  });

  it('shows the newer meaning, for the exact word, and keeps the Strong meaning beside it', () => {
    const { index } = build();
    // Strong's has one entry for 3724: "cover". The word in Genesis 6:14 is pitch.
    expect(index['3724 b']).toMatchObject({ g: 'pitch', m: 'pitch', s: 'cover', r: 'כפר' });
    expect(index['3724 b'].rc).toBeGreaterThanOrEqual(index['3724 b'].c);
    expect(index['1487']).toMatchObject({ g: 'clod', s: 'mass of earth' });
    expect(lib.chooseMeaning({ g: 'cover' }, undefined)).toEqual({ g: 'cover', s: 'cover' });
  });

  it('heads a word with a letter by its own form, not by the form of its number', () => {
    const { index, bookFiles } = build();
    // Judges 17:2 writes the old feminine "you", אתי, tagged 859 b. Strong's heads
    // the whole number 859 with the masculine אַתָּה, which is a different word.
    expect(bookFiles.Judges.words['17:2']).toContainEqual(['ואתי', 1, '859 b', 1, 'k']);
    expect(index['859 b']).toMatchObject({ g: 'thou', c: 1, o: ['Judges 17:2'] });
    expect(heading(index['859 b'].h)).toBe(heading('אתִּי'));
    expect(heading(index['859 b'].h)).not.toBe(heading('אַתָּה'));
    // The read form there is another key of the same number, with its own heading.
    expect(heading(index['859 c'].h)).toBe(heading('אַתְּ'));
    // LexicalIndex marks the stressed syllable (כֹּ֫פֶר); the mark is dropped, the vowels stay.
    expect(heading(index['3724 b'].h)).toBe(heading('כֹּפֶר'));
    expect(lib.plainHeading('כֹּ֫פֶר')).not.toMatch(/[\u0591-\u05AF]/);
    // No entry for the exact key: Strong's heading for the number.
    expect(lib.chooseHeading('859', { h: 'אַתָּה' }, undefined)).toBe('אַתָּה');
    expect(lib.chooseHeading('859', { h: 'אַתָּה' }, { h: '' })).toBe('אַתָּה');
  });

  it('keeps a heading with vowels where LexicalIndex gives bare letters', () => {
    // Key 10: LexicalIndex has the letters only. The key has no letter suffix, so
    // Strong's entry is this very word and its vowelled heading is safe.
    expect(lib.chooseHeading('10', { h: 'אֲבַדֹּה' }, { h: 'אבדה' })).toBe('אֲבַדֹּה');
    // A key with a letter: Strong's heading may be another word, unless the letters agree.
    expect(lib.chooseHeading('862 a', { h: 'אַתּוּק' }, { h: 'אתוק' })).toBe('אַתּוּק');
    expect(lib.chooseHeading('859 b', { h: 'אַתָּה' }, { h: 'אתי' })).toBe('אתי');
  });
});

describe('placing the underlines', () => {
  it('underlines both forms of a pair, through a small letter inside the word', () => {
    const results = place('Job', '7:5');
    expect(results.map((r) => r.status)).toEqual(results.map(() => 'landed'));
    const forms = results.filter((r) => r.role);
    expect(forms.map((r) => [r.letters, r.role, r.readerRole])).toEqual([
      ['וגיש', 'k', 'k'],
      ['וגוש', 'q', 'q'],
    ]);
  });

  it('lines up a pair the reader prints read form first', () => {
    const results = place('Leviticus', '21:5');
    expect(results.filter((r) => r.status !== 'landed')).toEqual([]);
    expect(results.filter((r) => r.role).map((r) => r.role)).toEqual(['k', 'q']);
  });

  it('finds a word at the edge of a song half-line', () => {
    const hit = place('Exodus', '15:2').find((r) => r.letters === 'ואנוהו');
    expect(hit?.status).toBe('landed');
  });

  it('reports a dropped underline with the reason', () => {
    // The same verse with the written form taken out, as the reader's text does for some pairs.
    const html = reader.Genesis['8:17'].replace(/<span class="mam-kq-k">[^<]*<\/span> /, '');
    const results = place('Genesis', '8:17', html);
    expect(results.find((r) => r.letters === 'הוצא')).toMatchObject({
      status: 'dropped',
      reason: 'not-in-reader-text',
    });
    expect(results.find((r) => r.letters === 'היצא')?.status).toBe('landed');
  });

  it('reports a mark that matches no OSHB word', () => {
    const { books } = load();
    const { results } = measure.checkVerse({
      html: reader.Genesis['8:17'],
      marks: [['שלום', 1, '7965', 1]],
      oshbWords: verse(books, 'Genesis', 8, 17).words,
      markVerseHtml,
    });
    expect(results[0].status).toBe('stale');
  });

  it('adds up a book and keeps every problem', () => {
    const { books, bookFiles } = build();
    const sefaria: Record<string, string[][]> = {};
    for (const [book, verses] of Object.entries(reader)) {
      sefaria[book] = [];
      for (const [ref, html] of Object.entries(verses)) {
        const [ch, v] = ref.split(':').map(Number);
        sefaria[book][ch - 1] ??= [];
        sefaria[book][ch - 1][v - 1] = html;
      }
    }
    const report = measure.measurePlacement({
      books: { Job: books.Job, Leviticus: books.Leviticus },
      bookFiles,
      sefaria,
      markVerseHtml,
    });
    expect(report.total.marks).toBe(report.total.landed);
    expect(report.problems).toEqual([]);
    expect(report.pairs.marksThatAreAForm.landed).toBe(4);
    expect(report.writtenReadLabel.agree).toBe(4);
  });
});

describe('lining up two word lists', () => {
  it('keeps a repeated word on its own copy when a neighbour is spelled differently', () => {
    const lined = measure.alignWords(['הוה', 'צבא', 'הוא', 'קטל'], ['הוא', 'צבא', 'הוה', 'קטל']);
    expect(lined.map((x: { b: number; kind: string }) => [x.b, x.kind])).toEqual([
      [0, 'respelled'],
      [1, 'same'],
      [2, 'respelled'],
      [3, 'same'],
    ]);
  });

  it('says when the two texts divide a word differently', () => {
    const lined = measure.alignWords(['מלך', 'בפתבג', 'המלך'], ['מלך', 'בפת', 'בג', 'המלך']);
    expect(lined[1]).toEqual({ b: -1, kind: 'split', lo: 1, hi: 2 });
  });

  it('leaves a word with nothing facing it unmatched', () => {
    expect(measure.alignWords(['אב', 'בן'], ['אב'])[1]).toEqual({ b: -1, kind: 'none' });
  });
});

describe('the verse as the reader sees it', () => {
  it('strips footnotes exactly as the worker does', () => {
    const raw = reader.Genesis['4:13'];
    expect(raw).toContain('footnote');
    expect(measure.stripFootnotes(raw)).toBe(stripFootnotes(raw));
    expect(measure.stripFootnotes(raw)).not.toContain('footnote');
  });

  it('reads a word with a large letter as one word, and skips section marks', () => {
    const words = measure.readerWords('<big>בְּ</big>רֵאשִׁ֖ית בָּרָ֣א');
    expect(words.map((w: { letters: string }) => w.letters)).toEqual(['בראשית', 'ברא']);
    const aramaic = measure.readerWords(reader.Jeremiah['10:11']);
    expect(aramaic.map((w: { letters: string }) => w.letters)).not.toContain('ס');
    expect(aramaic).toHaveLength(15);
  });

  it('knows a written form from a read form', () => {
    const words = measure.readerWords(reader.Leviticus['21:5']);
    const pair = words.filter((w: { role: string }) => w.role !== 'main');
    expect(pair.map((w: { letters: string; role: string }) => [w.letters, w.role])).toEqual([
      ['יקרחו', 'q'],
      ['יקרחה', 'k'],
    ]);
  });
});

describe('checking a list against the recount', () => {
  it('finds a pair counted twice, a name, and a missing word', () => {
    const { books, index, lexIndex } = build();
    const wrong: Record<string, Entry> = structuredClone(index);
    wrong['1487'].c = 2; // the written and the read form counted as two
    wrong['7153+'] = { h: '', g: 'Kirjath-Arba', c: 1, o: ['Genesis 23:2'] };
    wrong['91'] = { h: '', g: 'Agagite', c: 1, o: ['Esther 3:1'] };
    delete wrong['3455'];
    const tallies = measure.rawTallies(books);
    const counts = lib.countLemmas(books);
    const report = measure.measureCounts({ index: wrong, counts, tallies });
    expect(report.wrongCount).toEqual([
      {
        key: '1487',
        meaning: 'clod',
        shown: 2,
        actual: 1,
        becauseOfPair: true,
        becauseOfNames: false,
      },
    ]);
    expect(report.wronglyOn.map((x: { key: string; reason: string }) => [x.key, x.reason])).toEqual(
      expect.arrayContaining([
        ['7153+', 'first-word-of-a-name'],
        ['91', 'every-use-is-a-people-of-a-place-word'],
      ]),
    );
    expect(report.wronglyOff.map((x: { key: string }) => x.key)).toEqual(['3455']);
    expect(measure.measurePlaces(wrong).mismatches).toEqual([
      { key: '1487', meaning: 'clod', count: 2, places: 1 },
    ]);
    const names = measure.measureNames({ books, index: wrong, tallies, lexIndex });
    expect(names).toMatchObject({ usedAsPeopleOfAPlace: 1, keysEndingInPlus: 1 });
    // Four words of the fixture have both forms of a pair in the text. Only the
    // one whose shown count is too high counts as "counted twice".
    expect(report.listedWordsWithBothFormsOfAPair).toBe(3);
    expect(report.listedWordsWithAPairCountedTwice).toBe(1);
    // The list as built passes all three.
    const clean = measure.measureCounts({ index, counts, tallies });
    expect([clean.wrongCount, clean.wronglyOn, clean.wronglyOff]).toEqual([[], [], []]);
    expect(clean.listedWordsWithBothFormsOfAPair).toBe(3);
    expect(clean.listedWordsWithAPairCountedTwice).toBe(0);
    expect(measure.measurePlaces(index).mismatches).toEqual([]);
  });

  it('counts words that show the meaning of their number instead of their own', () => {
    const { books, index, strong, lexIndex } = build();
    const tallies = measure.rawTallies(books);
    const old: Record<string, Entry> = structuredClone(index);
    old['3724 b'].g = 'cover';
    // A sibling key has to exist in OSHB for the number to be shared.
    tallies.set('3724 a', { every: 13 });
    const report = measure.measureMeanings({ index: old, strong, lexIndex, tallies });
    expect(report.letteredShowingTheNumberMeaning).toBe(1);
    expect(report.lists.showsNumberMeaning[0]).toMatchObject({
      key: '3724 b',
      shown: 'cover',
      lexicalIndex: 'pitch',
    });
    const fixed = measure.measureMeanings({ index, strong, lexIndex, tallies });
    expect(fixed.letteredShowingTheNumberMeaning).toBe(0);
    // The same fault in the Hebrew heading: 859 b headed by the masculine form of 859.
    old['859 b'].h = strong.get('H859').h;
    const headed = measure.measureMeanings({ index: old, strong, lexIndex, tallies });
    expect(headed.letteredHeadedByTheNumberSpelling).toBe(1);
    expect(headed.lists.letteredHeadedByTheNumberSpelling[0].key).toBe('859 b');
    expect(fixed.letteredHeadedByTheNumberSpelling).toBe(0);
    expect(fixed.headedByTheNumberSpellingThoughTheWordHasItsOwn).toBe(0);
  });
});

describe('the second dictionary', () => {
  it('merges senses into one word and keeps different words apart', () => {
    expect(measure.tahotWord('H3318G')).toBe('H3318');
    expect(measure.tahotWord('H3318H')).toBe('H3318');
    expect(measure.tahotWord('H1254A')).toBe('H1254A');
    expect(measure.tahotWord('H0776G')).toBe('H776');
  });

  it('reads the rows and lines a written form up through its read form', () => {
    const tahot: Map<string, { letters: string; word: string; name: boolean }[]> =
      measure.parseTahot(sample.tahot);
    const row = tahot.get('Genesis 8:17')?.find((u) => u.letters === 'היצא');
    expect(row).toMatchObject({ word: 'H3318', name: false });
    const { books, index, bookFiles } = build();
    const only = { Genesis: [verse(books, 'Genesis', 8, 17)] };
    const report = measure.compareTahot({
      books: only,
      index,
      counts: lib.countLemmas(books),
      tahot,
      bookFiles,
    });
    expect(report.lineup.noCounterpart).toBe(0);
    expect(report.lineup.writtenFormsPlaced).toBe(1);
    expect(report.weCallItRareTheyDoNot).toBe(0);
    expect(report.bothCallItRare).toBeGreaterThan(0);
  });
});
