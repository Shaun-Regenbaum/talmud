import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { entryBucket } from '../src/lib/wordLens.ts';

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const letters = (s) =>
  s
    .replace(/<[^>]*>/g, '')
    .normalize('NFKD')
    .replace(/[^א-ת]/g, '');

/** The export may cite a whole verse or one numbered comment within that verse. */
export function hasQuotedPassage(text, address, quote) {
  const verse = (text?.[''] ?? text)?.[address[0] - 1]?.[address[1] - 1];
  const comment = address[2];
  const passage = comment === undefined ? verse : Array.isArray(verse) ? verse[comment - 1] : null;
  const needle = letters(quote);
  return (
    !!needle &&
    [passage].flat(Infinity).some((s) => typeof s === 'string' && letters(s).includes(needle))
  );
}

export function measureEntries({ wordsDir, index, bookFiles, sefariaDir, placement }) {
  const directory = join(wordsDir, 'entries');
  const files = existsSync(directory)
    ? readdirSync(directory).filter((f) => f.endsWith('.json'))
    : [];
  const indexed = Object.keys(index).filter((key) => index[key].e);
  const seen = new Set();
  const byCommentary = new Map();
  const missingQuotes = [];
  let quotes = 0;
  const rebuild = 'Run build-word-entries.mjs <entries.json> after build-words.mjs.';
  if (files.length && !indexed.length)
    throw new Error(`The index has no checked meanings but entry files exist. ${rebuild}`);
  for (const file of files) {
    for (const [key, detail] of Object.entries(read(join(directory, file)))) {
      if (!index[key]?.e || !index[key].k || file !== `${entryBucket(key)}.json`) {
        throw new Error(`Entry ${key} in ${file} does not match the index. ${rebuild}`);
      }
      seen.add(key);
      for (const { ref, quote } of detail.sources) {
        quotes++;
        const match = ref.match(/^([^/]+) (\d+):(\d+)(?::(\d+))?$/);
        if (!match) {
          missingQuotes.push({ key, ref, quote });
          continue;
        }
        const [, title, ...numbers] = match;
        if (!byCommentary.has(title)) byCommentary.set(title, []);
        byCommentary
          .get(title)
          .push({ key, ref, quote, address: numbers.filter(Boolean).map(Number) });
      }
    }
  }
  if (seen.size !== indexed.length)
    throw new Error(`Some checked meanings have no entry file. ${rebuild}`);
  const manifest = join(wordsDir, 'build', 'entries.json');
  const build = existsSync(manifest) ? read(manifest) : { listed: 0, skipped: [] };
  if (build.listed !== seen.size)
    throw new Error(`The entry build count does not match the index. ${rebuild}`);

  for (const [title, sources] of byCommentary) {
    const path = join(sefariaDir, `${title}.he.json`);
    const text = existsSync(path) ? read(path).text : null;
    for (const { key, ref, quote, address } of sources) {
      if (!hasQuotedPassage(text, address, quote)) missingQuotes.push({ key, ref, quote });
    }
  }

  let coveredMarks = 0;
  for (const book of Object.values(bookFiles)) {
    for (const marks of Object.values(book.words)) {
      for (const mark of marks) if (seen.has(mark[2])) coveredMarks++;
    }
  }
  const coveredLanded =
    coveredMarks - placement.problems.filter(({ lemma }) => seen.has(lemma)).length;
  const longMeanings = indexed
    .filter((key) => index[key].e.trim().split(/\s+/u).length > 12)
    .map((key) => ({ key, meaning: index[key].e }));
  return {
    listed: seen.size,
    coveredMarks,
    coveredLanded,
    skipped: build.skipped,
    quotes,
    missingQuotes,
    entriesWithMissingQuotes: new Set(missingQuotes.map(({ key }) => key)).size,
    longMeanings,
  };
}
