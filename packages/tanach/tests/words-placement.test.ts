import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script
import { remapVerseMarks, spellingMatch } from '../scripts/words-align.mjs';
// @ts-expect-error plain .mjs script
import { parseOshbBook } from '../scripts/words-lib.mjs';
// @ts-expect-error plain .mjs script
import { checkVerse, locateSpans, readerWords } from '../scripts/words-measure.mjs';
// @ts-expect-error plain .mjs script
import { checkPositions, MAX_DROPPED, placementFailures } from '../scripts/words-placement.mjs';
import {
  type BookWords,
  markVerseHtml,
  splitVerseHtml,
  verseFingerprint,
  type WordMark,
} from '../src/lib/wordLens';
import sample from './fixtures/words-placement.json';

function load(book: string, ref: string) {
  const row = sample.verses.find((v) => v.book === book && v.ref === ref)!;
  const words = parseOshbBook(row.oshb)[0].words;
  const marks: WordMark[] = remapVerseMarks(words, row.html, row.marks, `${book} ${ref}`).marks;
  return { ...row, words, marks };
}

describe('real verses with reviewed positions', () => {
  it.each(sample.verses.map((v) => [v.book, v.ref]))('checks every mark in %s %s', (book, ref) => {
    const { words, marks, html } = load(book, ref);
    const checked = checkVerse({
      html,
      marks,
      oshbWords: words,
      markVerseHtml,
      ref: `${book} ${ref}`,
    });
    expect(checkPositions(html, marks)).toEqual([]);
    expect(checked.flags.intact).toBe(true);
    const missing = checked.results.filter((r: { status: string }) => r.status !== 'landed');
    expect(missing.map((r: { letters: string; status: string }) => [r.letters, r.status])).toEqual(
      book === 'Isaiah' && ref === '27:2' ? [['חמד', 'dropped']] : [],
    );
  });

  it.each([
    ['II Kings', '6:25', '1686', ['דב', 'יונים']],
    ['Isaiah', '9:6', '4766', ['לם', 'רבה']],
    ['Daniel', '1:8', '6598', ['בפת', 'בג']],
    ['Psalms', '102:4', '4168', ['כמוקד']],
    ['Song of Songs', '8:6', '7957', ['שלהבתיה']],
  ])('underlines every printed part in %s %s', (book, ref, lemma, printed) => {
    const { marks, html } = load(book as string, ref as string);
    const mark = marks.find(
      (m) => m[2] === lemma && m[6]?.w.join(' ') === (printed as string[]).join(' '),
    )!;
    const { spans, intact } = locateSpans(html, markVerseHtml(html, [mark]));
    expect(intact).toBe(true);
    expect(spans.map((s: { letters: string }) => s.letters)).toEqual(printed);
  });

  it('keeps a shared written/read underline unlabelled in Ruth 3:14', () => {
    const { marks, html } = load('Ruth', '3:14');
    const pair = marks.filter((m) => m[2] === '4772');
    expect(pair.map((m) => m[4])).toEqual(['k', 'q']);
    const { spans } = locateSpans(html, markVerseHtml(html, pair));
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ letters: 'מרגלותו', kq: null });
  });

  it('uses the position before the old spelling address in the matching edition', () => {
    const { marks, html } = load('Job', '10:11');
    const mark = structuredClone(marks.find((m) => m[2] === '5526 f')!);
    // Change only the legacy address to another word in this real verse.
    mark[0] = 'עור';
    const { spans } = locateSpans(html, markVerseHtml(html, [mark]));
    expect(spans.map((s: { letters: string }) => s.letters)).toEqual(['תשככני']);
  });

  it('uses the old spelling address when the saved fingerprint differs', () => {
    const { marks, html } = load('Job', '10:11');
    const old = marks.map((m) => m.slice(0, 6) as WordMark);
    const stale = structuredClone(marks);
    for (const mark of stale)
      mark[6]!.h = verseFingerprint(splitVerseHtml(load('Daniel', '1:8').html).words);
    expect(markVerseHtml(html, stale)).toBe(markVerseHtml(html, old));
    expect(markVerseHtml(html, stale)).toContain('data-w="תשככני"');
    expect(
      checkPositions(html, stale).some(
        (e: { reason: string }) => e.reason === 'verse-fingerprint-changed',
      ),
    ).toBe(true);
  });

  it('reports the wrong copy even when the printed letters still match', () => {
    const { marks, html, words } = load('Ezekiel', '43:11');
    const broken = structuredClone(marks);
    const mark = broken.find((m) => m[5]?.[0] === 'צורתו' && m[5][1] === 2)!;
    mark[6]!.p = 11;
    expect(checkPositions(html, broken)).toEqual([]);
    const checked = checkVerse({
      html,
      marks: broken,
      oshbWords: words,
      markVerseHtml,
      ref: 'Ezekiel 43:11',
    });
    expect(
      checked.results.filter((r: { status: string }) => r.status === 'misplaced'),
    ).toHaveLength(1);
  });

  it('rejects a damaged position even when the verse fingerprint matches', () => {
    const { marks, html } = load('Daniel', '1:8');
    const mark = structuredClone(marks.find((m) => m[2] === '6598')!);
    mark[6]!.p++;
    expect(checkPositions(html, [mark])).toMatchObject([{ reason: 'position-letters-changed' }]);
    expect(markVerseHtml(html, [mark])).toBe(html);
  });

  it('fails the guard for changed fingerprints, wrong positions and a rising drop count', () => {
    const { html, marks } = load('Job', '10:11');
    const check = (errors: unknown[], dropped: number) =>
      placementFailures({
        positions: { errors },
        placement: {
          total: { dropped, misplaced: 0, unconfirmed: 0, stale: 0 },
          versesWhereMarkingChangedTheText: 0,
        },
      });
    expect(check([], MAX_DROPPED)).toEqual([]);
    expect(check([], MAX_DROPPED + 1)).toHaveLength(1);
    const broken = structuredClone(marks);
    broken[0][6]!.p++;
    expect(check(checkPositions(html, broken), MAX_DROPPED)).toHaveLength(1);
    broken[0][6]!.h = '';
    expect(check(checkPositions(html, broken), MAX_DROPPED)).toHaveLength(1);
  });

  it('keeps different words distinct when their vav or yod is a consonant', () => {
    expect(spellingMatch('בית', 'בת')).toBe(false);
    expect(spellingMatch('בַּיִת', 'בַּת')).toBe(false);
    expect(spellingMatch('בֵּית', 'בַּת')).toBe(false);
    expect(spellingMatch('עֵד', 'עוֹד')).toBe(false);
    expect(spellingMatch('תֹאֲמִים', 'תֹאֲמִם')).toBe(true);
    expect(spellingMatch('בָּרִיחַ', 'בָּרִחַ')).toBe(true);
  });

  it('does not count the real section marks as words', () => {
    const { html } = load('Exodus', '22:4');
    expect(html).toContain('{ס}');
    const actual = splitVerseHtml(html).words.map((w) => w.letters);
    expect(actual).toEqual(readerWords(html).map((w: { letters: string }) => w.letters));
    expect(actual).not.toContain('ס');
    // The marker itself is copied from the captured verse, including its class.
    const section = html.match(/<span class="mam-spi-samekh">.*?<\/span>/)![0];
    expect(splitVerseHtml(section).words).toEqual([]);
    expect(splitVerseHtml('{ס}').words).toEqual([]);
    expect(splitVerseHtml('{פ}').words).toEqual([]);
    expect(readerWords('{ס}')).toEqual([]);
    expect(readerWords('{פ}')).toEqual([]);
  });
});

describe('positions in every committed book', () => {
  it('matches the captured edition and allows only the one known missing mark', () => {
    const capture = JSON.parse(
      gunzipSync(
        readFileSync(new URL('./fixtures/words-reader-verses.json.gz', import.meta.url)),
      ).toString(),
    );
    const root = new URL('../static/words/', import.meta.url);
    let checked = 0;
    const dropped: string[] = [];
    for (const name of readdirSync(root).filter((f) => f.endsWith('.json') && f !== 'index.json')) {
      const file: BookWords = JSON.parse(readFileSync(new URL(name, root), 'utf8'));
      expect(Object.keys(file.words).sort()).toEqual(Object.keys(capture.books[file.book]).sort());
      for (const [ref, marks] of Object.entries(file.words)) {
        const html: string = capture.books[file.book][ref];
        expect(checkPositions(html, marks), `${file.book} ${ref}`).toEqual([]);
        const printed = readerWords(html);
        expect(splitVerseHtml(html).words.map((w) => w.letters)).toEqual(
          printed.map((w: { letters: string }) => w.letters),
        );
        const { spans, intact } = locateSpans(html, markVerseHtml(html, marks));
        expect(intact).toBe(true);
        for (const mark of marks) {
          checked++;
          const position = mark[6]!;
          if (
            !position.w.length ||
            !position.w.every((_, offset) => {
              const word = printed[position.p + offset];
              return spans.some(
                (s: { lemma: string; start: number; end: number }) =>
                  s.lemma === mark[2] && word.start < s.end && word.end > s.start,
              );
            })
          )
            dropped.push(`${file.book} ${ref} ${mark[0]}`);
        }
      }
    }
    expect(checked).toBe(11856);
    expect(dropped.length).toBeLessThanOrEqual(MAX_DROPPED);
    expect(dropped).toEqual(['Isaiah 27:2 חמד']);
  });
});
