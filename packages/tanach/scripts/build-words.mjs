#!/usr/bin/env node
/**
 * Build the word concordance the reader uses to underline rare words.
 *
 * Input (downloaded, not committed):
 *   - Open Scriptures Hebrew Bible (OSHB), one OSIS XML file per book. It tags
 *     every word with its dictionary form (a Strong's number) and its grammar.
 *   - Open Scriptures Hebrew Lexicon: HebrewStrong.xml (Hebrew spelling and a
 *     short meaning per Strong's number) and LexicalIndex.xml (a newer short
 *     meaning per dictionary word, its part of speech, and its root).
 *
 * Output: static/words/index.json (each rare dictionary word with its places)
 * and static/words/<Book>.json, one file per book, in the Sefaria book names
 * the app uses.
 *
 *   node scripts/build-words.mjs <oshb-dir> <lexicon-dir> [<sefaria-dir>]
 *
 * The rules live in words-lib.mjs. In short:
 *   - A word is rare at RARE_MAX uses or fewer in the whole Tanach; an Aramaic
 *     word at ARAMAIC_RARE_MAX or fewer.
 *   - Names do not count and are not listed.
 *   - A written form (ketiv) and its read form (qere) count once.
 * So a word's count always equals the number of places listed under it.
 * Counts are over all 39 books, so a word's count is the same in every file.
 * Nothing here calls an AI. Run scripts/check-words.mjs afterwards to measure
 * the result. Restore checked entries with build-word-entries.mjs before checking.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { remapBookMarks } from './words-align.mjs';
import {
  ARAMAIC_RARE_MAX,
  annotateBooks,
  buildConcordance,
  OSIS_TO_BOOK,
  parseLexicalIndex,
  parseOshbBook,
  parseStrongLexicon,
  RARE_MAX,
  renumberForReader,
} from './words-lib.mjs';
import { stripFootnotes } from './words-measure.mjs';

function main() {
  const [oshbDir, lexArg, sefariaDir] = process.argv.slice(2);
  if (!oshbDir || !lexArg) {
    console.error('usage: build-words.mjs <oshb-dir> <lexicon-dir> [<sefaria-dir>]');
    process.exit(1);
  }
  // The second argument used to be the path of HebrewStrong.xml; accept that too.
  const lexDir = statSync(lexArg).isDirectory() ? lexArg : dirname(lexArg);
  const strong = parseStrongLexicon(readFileSync(join(lexDir, 'HebrewStrong.xml'), 'utf8'));
  const lexIndex = parseLexicalIndex(readFileSync(join(lexDir, 'LexicalIndex.xml'), 'utf8'));
  const books = {};
  for (const [osis, name] of Object.entries(OSIS_TO_BOOK)) {
    books[name] = renumberForReader(
      name,
      parseOshbBook(readFileSync(join(oshbDir, `${osis}.xml`), 'utf8')),
    );
  }
  annotateBooks(books, lexIndex, strong);
  const { index, bookFiles, stats } = buildConcordance({ books, strong, lexIndex });

  const alignment = { changes: [], unresolved: [] };
  const capture = {
    source:
      'Sefaria Miqra according to the Masorah. Exact saved Hebrew verse HTML, footnotes removed as in the reader.',
    books: {},
    sha256: {},
  };
  if (sefariaDir) {
    for (const [name, file] of Object.entries(bookFiles)) {
      const raw = readFileSync(join(sefariaDir, `${name}.he.json`), 'utf8');
      const { text } = JSON.parse(raw);
      capture.sha256[name] = createHash('sha256').update(raw).digest('hex');
      capture.books[name] = Object.fromEntries(
        Object.keys(file.words).map((ref) => {
          const [c, v] = ref.split(':').map(Number);
          return [ref, stripFootnotes(text[c - 1][v - 1])];
        }),
      );
      const result = remapBookMarks(books[name], text, file);
      alignment.changes.push(...result.changes);
      alignment.unresolved.push(...result.unresolved);
    }
    console.log(
      `Remapped ${alignment.changes.length} marks; left ${alignment.unresolved.length} marks without a safe position.`,
    );
    writeFileSync(
      new URL('../tests/fixtures/words-reader-verses.json.gz', import.meta.url),
      gzipSync(JSON.stringify(capture), { level: 9 }),
    );
    const report = process.env.WORDS_ALIGNMENT_REPORT;
    if (report) writeFileSync(report, JSON.stringify(alignment, null, 2));
  }

  const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'static', 'words');
  mkdirSync(outDir, { recursive: true });
  for (const [name, file] of Object.entries(bookFiles)) {
    writeFileSync(join(outDir, `${name}.json`), JSON.stringify(file));
  }
  // Every rare dictionary word, with each place it appears. Loaded once, on the
  // first tap, so the per-book files stay small.
  writeFileSync(join(outDir, 'index.json'), JSON.stringify(index));
  if (existsSync(join(outDir, 'build', 'entries.json'))) {
    console.warn(
      'Restore the checked meanings next: node scripts/build-word-entries.mjs <entries.json>',
    );
  }
  console.log(
    `words ${stats.words}, rare dictionary words ${Object.keys(index).length} ` +
      `(${stats.aramaicWords} Aramaic), underlines ${stats.marks} ` +
      `(<= ${RARE_MAX} uses, Aramaic <= ${ARAMAIC_RARE_MAX}, no names), without meaning ${stats.noGloss}`,
  );
}

main();
