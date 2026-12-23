import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error Offline build script has no type declarations.
import { buildWordEntries } from '../scripts/build-word-entries.mjs';
// @ts-expect-error Offline check script has no type declarations.
import { hasQuotedPassage, measureEntries } from '../scripts/check-word-entries.mjs';
import {
  checkedWordCount,
  morePlacesLabel,
  rootFactLabel,
  sourceCountLabel,
  sourcesButtonName,
  usesInTanach,
} from '../src/client/i18n';
import {
  entryBucket,
  type Lemma,
  type LemmaIndex,
  rootFact,
  rootShowsInWord,
  shortPlace,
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

const word = (fields: Partial<Lemma>): Lemma => ({ h: 'x', g: 'x', c: 1, o: [], ...fields });

it('says what kind of rare a checked word is, and nothing for an unchecked one', () => {
  expect(rootFact(word({ h: 'בָּלַק' }))).toBeNull();
  // Isaiah 24:1: the whole root family is used twice, so the card can say so.
  expect(rootFact(word({ h: 'בָּלַק', k: 'rare-root', r: 'בלק', rc: 2 }))).toEqual({
    kind: 'rare',
    root: 'בלק',
    uses: 2,
  });
  // The dictionary files this branch under "say" (5,405 uses): rare, but no number.
  expect(rootFact(word({ h: 'אָמִיר', k: 'rare-root', r: 'אמר', rc: 5405 }))).toEqual({
    kind: 'rare',
  });
  expect(rootFact(word({ h: 'זָמַר', k: 'rare-root', r: 'זמר', rc: 20 }))).toEqual({
    kind: 'rare',
    root: 'זמר',
    uses: 20,
  });
  expect(rootFact(word({ h: 'נִקְפָּה', k: 'rare-root', r: 'נקף', rc: 21 }))).toEqual({
    kind: 'rare',
  });
  expect(rootFact(word({ h: 'כְּנָת', k: 'rare-root' }))).toEqual({ kind: 'rare' });
  expect(rootFact(word({ k: 'variant', rel: 'בְּרוֹשׁ (cypress)' }))).toEqual({
    kind: 'form',
    related: 'בְּרוֹשׁ (cypress)',
  });
  expect(rootFact(word({ k: 'unclear' }))).toEqual({ kind: 'unclear' });
  expect(rootFact(word({ k: 'name' }))).toEqual({ kind: 'name' });
});

it('gives a common root its letters and count only when the dictionary agrees with the entry', () => {
  const live = JSON.parse(readFileSync(join(wordsDir, 'index.json'), 'utf8')) as LemmaIndex;
  // Jeremiah 3:7: בגד, 269 uses, and the entry relates the word to בגד.
  expect(rootFact(live['901'])).toMatchObject({ kind: 'common', root: 'בגד', uses: 269 });
  // Judges 5:17: the dictionary keeps a second פרץ with one use; the entry ties the word to the common one.
  expect(rootFact(live['4664'])).toEqual({ kind: 'common', related: live['4664'].rel });
  expect(live['4664'].rel).toContain('(break through / gap)');
  // Daniel 6:11: the dictionary files קַדְמָה under קבל (47 uses). The entry relates it to קדם, so no root is printed.
  expect(live['6928'].r).toBe('קבל');
  expect(rootFact(live['6928'])).toEqual({ kind: 'common', related: live['6928'].rel });
  expect(rootShowsInWord('קבל', 'קַדְמָה')).toBe(false);
  expect(rootShowsInWord('קדם', 'קַדְמָה')).toBe(true);
  // Weak roots still show: sleep from ישן, and a final letter counts as its plain form.
  expect(rootShowsInWord('ישׁן', 'שְׁנָה')).toBe(true);
  expect(rootShowsInWord('פרץ', 'מִפְרָץ')).toBe(true);
});

it('labels the card facts in the selected language', () => {
  expect(rootFactLabel('rare', 'en')).toBe('Its shoresh');
  expect(rootFactLabel('common', 'he')).toBe('השורש שלה');
  expect(rootFactLabel('form', 'en')).toBe('Form');
  expect(rootFactLabel('name', 'en')).toBe('Kind');
  // The word's count and its root's count use the same words, so they can be compared.
  expect(usesInTanach(2, 'en')).toBe('twice in Tanach');
  expect(usesInTanach(17, 'en')).toBe('17 times in Tanach');
  expect(usesInTanach(1, 'he')).toBe('פעם אחת בתנ״ך');
  expect(morePlacesLabel(3, 'en')).toBe('and 3 more');
  expect(morePlacesLabel(3, 'he')).toBe('ועוד 3');
  expect(sourceCountLabel(1, 'en')).toBe('1 source');
  expect(sourceCountLabel(3, 'en')).toBe('3 sources');
  expect(sourceCountLabel(1, 'he')).toBe('מקור אחד');
  expect(sourceCountLabel(3, 'he')).toBe('3 מקורות');
  expect(sourcesButtonName('note', 3, 'en')).toBe('3 sources for the note on this verse');
  expect(sourcesButtonName('entry', 1, 'en')).toBe('1 source for the meaning of this word');
  expect(sourcesButtonName('entry', 3, 'he')).toBe('3 מקורות למשמעות המילה');
  expect(checkedWordCount(1, 'he')).toBe('פעם אחת');
  expect(checkedWordCount(2, 'he')).toBe('פעמיים');
  expect(checkedWordCount(3, 'he')).toBe('3 פעמים');
  expect(checkedWordCount(2, 'en')).toBe('twice');
});

it('shortens the book of a place and keeps the verse', () => {
  expect(shortPlace('Deuteronomy 25:3')).toBe('Deut. 25:3');
  expect(shortPlace('I Samuel 18:23')).toBe('I Sam. 18:23');
  expect(shortPlace('Song of Songs 2:9')).toBe('Song 2:9');
  expect(shortPlace('II Chronicles 3:1')).toBe('II Chron. 3:1');
  expect(shortPlace('Job 40:15')).toBe('Job 40:15');
  expect(shortPlace('Ruth')).toBe('Ruth');
});
