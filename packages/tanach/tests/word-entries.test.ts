import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error Offline build script has no type declarations.
import { buildWordEntries } from '../scripts/build-word-entries.mjs';
// @ts-expect-error Offline check script has no type declarations.
import { hasQuotedPassage, measureEntries } from '../scripts/check-word-entries.mjs';
import { checkedWordCount, wordKindLabel } from '../src/client/i18n';
import {
  entryBucket,
  type LemmaIndex,
  type WordEntryDetail,
  wordMeaning,
} from '../src/lib/wordLens';

const wordsDir = fileURLToPath(new URL('../static/words/', import.meta.url));
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const index: LemmaIndex = read(join(wordsDir, 'index.json'));
const entriesDir = join(wordsDir, 'entries');
const checkedKeys = Object.keys(index).filter((key) => index[key].e);

describe('the checked entries that ship with the reader', () => {
  it('finds each entry in its numbered file and each source has a reference, quote and explanation', () => {
    const keys: string[] = [];
    for (const file of existsSync(entriesDir) ? readdirSync(entriesDir) : []) {
      const bucket: Record<string, WordEntryDetail> = read(join(entriesDir, file));
      for (const [key, detail] of Object.entries(bucket)) {
        keys.push(key);
        expect(file).toBe(`${entryBucket(key)}.json`);
        expect(index[key].e).toBeTruthy();
        expect(index[key].k).toBeTruthy();
        expect(Object.keys(detail.checks).sort()).toEqual(['readers', 'strength']);
        expect(Number.isSafeInteger(detail.checks.readers)).toBe(true);
        expect(Number.isSafeInteger(detail.checks.strength)).toBe(true);
        expect(detail.summary.trim()).toBeTruthy();
        expect(detail.sources.length).toBeGreaterThan(0);
        for (const source of detail.sources) {
          expect([source.ref, source.quote, source.says].every((s) => s?.trim())).toBe(true);
        }
      }
    }
    expect(keys.sort()).toEqual([...checkedKeys].sort());
    expect(keys).toHaveLength(read(join(wordsDir, 'build/entries.json')).listed);
  });
});

describe('building checked entries', () => {
  let scratch: string;
  afterEach(() => {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  });

  it('keeps lettered forms of a dictionary number in the same bucket', () => {
    expect(entryBucket('3724 a')).toBe('18');
    expect(entryBucket('3724 b')).toBe('18');
    expect(entryBucket('859 b')).toBe('4');
  });

  it('splits real entries between the index and the card, counts skips and removes withdrawn entries', () => {
    // Two approved records from the 2026-12-15 13:56 UTC export.
    const entries = read(
      fileURLToPath(new URL('./fixtures/checked-word-entries.json', import.meta.url)),
    );
    const dictionary = Object.fromEntries(
      Object.keys(entries).map((key) => {
        const { e, k, rel, u, ...base } = index[key];
        return [key, base];
      }),
    );
    scratch = mkdtempSync(join(tmpdir(), 'word-entries-'));
    const indexPath = join(scratch, 'index.json');
    const exportPath = join(scratch, 'export.json');
    writeFileSync(indexPath, JSON.stringify(dictionary));
    writeFileSync(exportPath, JSON.stringify(entries));
    expect(buildWordEntries(exportPath, scratch)).toMatchObject({ listed: 2, skipped: [] });

    const built = read(indexPath);
    for (const key of Object.keys(entries)) {
      const { meaning, kind, related, ...detail } = entries[key];
      expect(built[key]).toEqual({
        ...dictionary[key],
        e: meaning,
        k: kind,
        ...(related && { rel: related }),
        ...(detail.certainty === 'uncertain' && { u: 1 }),
      });
      expect(wordMeaning(built[key])).toBe(meaning);
      expect(wordMeaning(dictionary[key])).toBe(dictionary[key].g);
      expect(read(join(scratch, 'entries', `${entryBucket(key)}.json`))).toEqual({ [key]: detail });
    }

    // Rebuilding just the base dictionary must give an actionable error.
    writeFileSync(indexPath, JSON.stringify({ '5903': dictionary['5903'] }));
    expect(() => measureEntries({ wordsDir: scratch, index: read(indexPath) })).toThrow(
      /build-word-entries/,
    );
    expect(buildWordEntries(exportPath, scratch)).toMatchObject({ listed: 1, skipped: ['1613'] });
    expect(read(join(scratch, 'build/entries.json')).skipped).toEqual(['1613']);
    expect(readdirSync(join(scratch, 'entries'))).toEqual([`${entryBucket('5903')}.json`]);

    writeFileSync(exportPath, '{}');
    buildWordEntries(exportPath, scratch);
    expect(read(indexPath)).toEqual({ '5903': dictionary['5903'] });
    expect(readdirSync(join(scratch, 'entries'))).toEqual([]);
  });
});

it('matches Hebrew letters only within the cited comment', () => {
  // Opening words of the third and fourth comments of Rashi on Genesis 6:14, from Sefaria.
  const text: string[][][] = [];
  text[5] = [];
  text[5][13] = [];
  text[5][13][2] = '<b>קנים.</b> מְדוֹרִים מְדוֹרִים';
  text[5][13][3] = '<b>בכפר.</b> זֶפֶת בְלָשׁוֹן אֲרַמִּי,';
  expect(hasQuotedPassage(text, [6, 14, 4], 'זפת בלשון ארמי')).toBe(true);
  expect(hasQuotedPassage(text, [6, 14, 3], 'זפת בלשון ארמי')).toBe(false);
  expect(hasQuotedPassage({ '': text }, [6, 14], 'זפת בלשון ארמי')).toBe(true);
  expect(hasQuotedPassage(text, [6, 13], 'זפת בלשון ארמי')).toBe(false);
});

it('names the relationship in the selected language and leaves a rare root unlabelled', () => {
  expect(wordKindLabel(undefined, 'en')).toBeUndefined();
  expect(wordKindLabel('rare-root', 'he')).toBeUndefined();
  expect(wordKindLabel('common-root', 'en')).toBe('A rare word from a common root');
  expect(wordKindLabel('variant', 'he')).toBe('צורה אחרת של מילה נפוצה');
  expect(checkedWordCount(1, 'he')).toBe('פעם אחת');
  expect(checkedWordCount(2, 'he')).toBe('פעמיים');
  expect(checkedWordCount(3, 'he')).toBe('3 פעמים');
  expect(checkedWordCount(2, 'en')).toBe('twice');
});
