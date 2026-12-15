#!/usr/bin/env node
/**
 * Measure the rare-word list in static/words/ against its sources.
 *
 *   node scripts/check-words.mjs <oshb-dir> <lexicon-dir> <sefaria-dir> <out> [<tahot-dir>]
 *        [--words=<dir>] [--lens=<wordLens.ts>]
 *
 *   <oshb-dir>     Open Scriptures Hebrew Bible, the wlc/ folder (Gen.xml ...)
 *   <lexicon-dir>  Open Scriptures Hebrew Lexicon (HebrewStrong.xml, LexicalIndex.xml)
 *   <sefaria-dir>  the Hebrew text the reader shows, one <Book>.he.json per
 *                  book with text[chapter-1][verse-1]
 *   <out>          where to write: <out>.json (everything) and <out>.md (short)
 *   <tahot-dir>    optional: STEPBible's tagged Hebrew Bible (the four
 *                  "TAHOT ...txt" files), as a second dictionary
 *   --words, --lens  check another copy of the list and of the placement code
 *                  (an older commit, say) instead of static/words and
 *                  src/lib/wordLens.ts
 *
 * It reads the files as they are on disk, so run it before and after a rebuild
 * to see what changed. It measures:
 *   placement   does each underline land on the word OSHB meant
 *   counts      is each shown count right, and is each word rightly on the list
 *   places      does each count equal the number of places listed
 *   names       how many listed words are names
 *   aramaic     how many are Aramaic, and how much of each chapter is underlined
 *   meanings    how many words share a meaning that belongs to another word
 *   notes       how many word notes sit on a word with no underline of its own
 *   tahot       where a second dictionary disagrees about what is rare
 *
 * Nothing here calls an AI or the network. It needs Node 22.18 or newer,
 * because it loads src/lib/wordLens.ts directly to run the real placement code.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { measureEntries } from './check-word-entries.mjs';
import {
  ARAMAIC_RARE_MAX,
  annotateBooks,
  countLemmas,
  OSIS_TO_BOOK,
  parseLexicalIndex,
  parseOshbBook,
  parseStrongLexicon,
  RARE_MAX,
  renumberForReader,
} from './words-lib.mjs';
import {
  compareTahot,
  measureAramaic,
  measureCounts,
  measureMeanings,
  measureNames,
  measureNotes,
  measurePlacement,
  measurePlaces,
  parseTahot,
  rawTallies,
  stripFootnotes,
} from './words-measure.mjs';
import { checkPositions, MAX_DROPPED, placementFailures } from './words-placement.mjs';

const here = dirname(fileURLToPath(import.meta.url));

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : '0%');
const num = (n) => n.toLocaleString('en-US');

/** Everything the check measures, as one object. `wordsDir` is static/words. */
export async function runCheck({ oshbDir, lexiconDir, sefariaDir, tahotDir, wordsDir, lensPath }) {
  const { markVerseHtml } = await import(
    pathToFileURL(lensPath ?? join(here, '..', 'src', 'lib', 'wordLens.ts')).href
  );
  const strong = parseStrongLexicon(readFileSync(join(lexiconDir, 'HebrewStrong.xml'), 'utf8'));
  const lexIndex = parseLexicalIndex(readFileSync(join(lexiconDir, 'LexicalIndex.xml'), 'utf8'));
  const books = {};
  const sefaria = {};
  const bookFiles = {};
  const notes = {};
  for (const [osis, name] of Object.entries(OSIS_TO_BOOK)) {
    books[name] = renumberForReader(
      name,
      parseOshbBook(readFileSync(join(oshbDir, `${osis}.xml`), 'utf8')),
    );
    sefaria[name] = readJson(join(sefariaDir, `${name}.he.json`)).text;
    bookFiles[name] = readJson(join(wordsDir, `${name}.json`));
    const notePath = join(wordsDir, 'notes', `${name}.json`);
    if (existsSync(notePath)) notes[name] = readJson(notePath);
  }
  annotateBooks(books, lexIndex, strong);
  const index = readJson(join(wordsDir, 'index.json'));
  const counts = countLemmas(books);
  const tallies = rawTallies(books);

  const placement = measurePlacement({ books, bookFiles, sefaria, markVerseHtml });
  const positions = { checked: 0, errors: [] };
  for (const [book, file] of Object.entries(bookFiles)) {
    for (const [ref, marks] of Object.entries(file.words)) {
      const [chapter, verse] = ref.split(':').map(Number);
      const html = stripFootnotes(sefaria[book]?.[chapter - 1]?.[verse - 1] ?? '');
      positions.checked += marks.length;
      positions.errors.push(
        ...checkPositions(html, marks).map((error) => ({ ref: `${book} ${ref}`, ...error })),
      );
    }
  }
  const report = {
    positions,
    rules: { RARE_MAX, ARAMAIC_RARE_MAX },
    placement,
    counts: measureCounts({ index, counts, tallies }),
    places: measurePlaces(index),
    names: measureNames({ books, index, tallies, lexIndex }),
    aramaic: measureAramaic({ books, index, bookFiles, tallies }),
    meanings: measureMeanings({ index, strong, lexIndex, tallies }),
    entries: measureEntries({ wordsDir, index, bookFiles, sefariaDir, placement }),
    notes: measureNotes({ notes, bookFiles, sefaria, markVerseHtml }),
    tahot: null,
  };
  if (tahotDir) {
    const files = readdirSync(tahotDir).filter((f) => /^TAHOT .*\.txt$/.test(f));
    if (files.length === 0) {
      report.tahot = { skipped: `no "TAHOT ...txt" files in ${tahotDir}` };
    } else {
      const tahot = new Map();
      for (const f of files.sort()) parseTahot(readFileSync(join(tahotDir, f), 'utf8'), tahot);
      report.tahot = compareTahot({ books, index, counts, tahot, bookFiles });
    }
  } else {
    report.tahot = { skipped: 'no TAHOT folder was given' };
  }
  return report;
}

/** The short report: the headline numbers and the start of each list. */
export function toMarkdown(r) {
  const p = r.placement;
  const c = r.counts;
  const a = r.aramaic;
  const m = r.meanings;
  const out = [];
  const say = (...lines) => out.push(...lines);
  const table = (head, rows) => {
    say(`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`);
    for (const row of rows) say(`| ${row.join(' | ')} |`);
    say('');
  };

  say('# Rare-word list check', '');
  say(
    `The list has ${num(c.listed)} dictionary words and ${num(p.total.marks)} underlines.`,
    `A word is rare at ${r.rules.RARE_MAX} uses or fewer (Aramaic: ${r.rules.ARAMAIC_RARE_MAX} or fewer).`,
    'The full lists are in the JSON file next to this one.',
    '',
  );

  say('## Do the underlines land on the right word', '');
  if (r.positions)
    say(
      `${num(r.positions.checked)} position addresses checked; ${num(r.positions.errors.length)} errors. Dropped-mark limit: ${MAX_DROPPED}.`,
      '',
    );
  table(
    ['What happens to an underline', 'How many'],
    [
      [
        'Lands on the word OSHB meant',
        `${num(p.total.landed)} (${pct(p.total.landed, p.total.marks)})`,
      ],
      [
        "Dropped: the reader's text has no such word at that place, so nothing is underlined",
        num(p.total.dropped),
      ],
      ['Lands on a different word', num(p.total.misplaced)],
      [
        'Lands, but the two texts differ too much there to confirm the word',
        num(p.total.unconfirmed),
      ],
      ['Matches no OSHB word (the files are out of step with the source)', num(p.total.stale)],
    ],
  );
  table(
    ['Why an underline was dropped', 'How many'],
    Object.entries(p.dropReasons)
      .sort((x, y) => y[1] - x[1])
      .map(([k, n]) => [DROP_WORDS[k] ?? k, num(n)]),
  );
  const pv = p.pairs.marksInThoseVerses;
  const pf = p.pairs.marksThatAreAForm;
  const rv = p.redivided.marksInThoseVerses;
  table(
    ['Where', 'Underlines', 'Landed', 'Dropped', 'Misplaced'],
    [
      [
        `Verses with a written and a read form (${num(p.pairs.verses)} verses)`,
        pv.marks,
        pv.landed,
        pv.dropped,
        pv.misplaced,
      ],
      [
        'Underlines that are themselves a written or a read form',
        pf.marks,
        pf.landed,
        pf.dropped,
        pf.misplaced,
      ],
      [
        `Verses where the two texts divide the words differently (${num(p.redivided.verses)} verses)`,
        rv.marks,
        rv.landed,
        rv.dropped,
        rv.misplaced,
      ],
    ].map((row) => row.map((x) => (typeof x === 'number' ? num(x) : x))),
  );
  const wl = p.writtenReadLabel;
  if (wl.agree + wl.disagree + wl.readerShowsPairAsOneWord + wl.readerShowsNoPair > 0) {
    say(
      `Underlines labelled written or read: ${num(wl.agree)} sit on a word the reader's text marks the same way, ${num(wl.disagree)} on the opposite form, ${num(wl.readerShowsPairAsOneWord)} on a pair the reader's text prints as one word, ${num(wl.readerShowsNoPair)} on a word it prints as an ordinary word.`,
      `${num(p.unlabelledUnderlinesOnAPairWord)} underlines without a label sit on a word the reader's text marks as written or read.`,
      '',
    );
  }
  if (p.differingVerses.length) {
    say(
      `Verses that could not be lined up at all (missing from the reader's text, or numbered differently): ${p.differingVerses.length}. ${p.differingVerses
        .slice(0, 12)
        .map((v) => v.ref)
        .join(', ')}${p.differingVerses.length > 12 ? ', ...' : ''}.`,
      '',
    );
  }
  table(
    ['Book', 'Underlines', 'Landed', 'Dropped', 'Misplaced', 'Unconfirmed'],
    Object.entries(p.perBook).map(([book, t]) => [
      book,
      num(t.marks),
      pct(t.landed, t.marks),
      num(t.dropped),
      num(t.misplaced),
      num(t.unconfirmed),
    ]),
  );
  const bad = p.problems.filter((x) => x.status === 'misplaced');
  if (bad.length) {
    say('Underlines on the wrong word:', '');
    for (const x of bad.slice(0, 40)) {
      say(
        `- ${x.ref}: ${x.letters} (copy ${x.k}) should be word ${x.oshbPosition}, landed on "${x.underlined}"${x.readerHas ? ` instead of "${x.readerHas}"` : ''}`,
      );
    }
    if (bad.length > 40) say(`- ... and ${bad.length - 40} more in the JSON file.`);
    say('');
  }

  say('## Are the counts right', '');
  say(
    `${num(c.wrongCount.length)} listed words show a wrong count.`,
    `${num(c.listedWordsWithBothFormsOfAPair)} listed words have a written and a read form of the same word somewhere in the text. For ${num(c.listedWordsWithAPairCountedTwice)} of them the shown count counts the two forms as two uses.`,
    `${num(c.wronglyOn.length)} words are on the list and should not be.`,
    `${num(c.wronglyOff.length)} words should be on the list and are not.`,
    `${num(c.listedOnlyAsWrittenForm)} listed words appear only as a written form, ${num(c.listedOnlyAsReadForm)} only as a read form.`,
    '',
  );
  const onReasons = {};
  for (const x of c.wronglyOn) onReasons[x.reason] = (onReasons[x.reason] ?? 0) + 1;
  if (c.wronglyOn.length) {
    table(
      ['Why a word should not be on the list', 'Words'],
      Object.entries(onReasons)
        .sort((x, y) => y[1] - x[1])
        .map(([k, n]) => [ON_WORDS[k] ?? k, num(n)]),
    );
  }
  if (c.wronglyOff.length) {
    say(
      `Missing from the list: ${c.wronglyOff
        .slice(0, 30)
        .map((x) => `${x.key} (${x.actual} uses, was counted as ${x.countedBefore})`)
        .join('; ')}.`,
      '',
    );
  }
  if (c.wrongCount.length) {
    say(
      `Wrong counts, first 20: ${c.wrongCount
        .slice(0, 20)
        .map((x) => `${x.key} ${x.meaning} shows ${x.shown}, is ${x.actual}`)
        .join('; ')}.`,
      '',
    );
  }

  say('## Does each count equal the places listed', '');
  say(
    r.places.mismatches.length === 0
      ? 'Yes, for every listed word.'
      : `No: ${num(r.places.mismatches.length)} listed words show a count that is not the number of places under it. First 15: ${r.places.mismatches
          .slice(0, 15)
          .map((x) => `${x.key} ${x.meaning} (${x.count} against ${x.places})`)
          .join('; ')}.`,
    '',
  );

  say('## Names on the list', '');
  const n = r.names;
  table(
    ['Sign that a listed word is a name', 'Words'],
    [
      ['Used as a people-of-a-place word (Agagite)', num(n.usedAsPeopleOfAPlace)],
      ['... and never used any other way', num(n.onlyEverPeopleOfAPlace)],
      ['Key ends in "+": a first word of a multi-word name', num(n.keysEndingInPlus)],
      [
        'Shown meaning starts with a capital, not counted above',
        num(n.capitalisedMeaningOtherwise),
      ],
      ['Last word of a multi-word name', num(n.lastWordOfAMultiWordName)],
      ['The dictionaries file the word as a name', num(n.filedAsANameInTheDictionaries)],
    ],
  );
  if (n.lists.capitalisedMeaningOtherwise.length) {
    say(
      `Capitalised meanings: ${n.lists.capitalisedMeaningOtherwise
        .slice(0, 60)
        .map((x) => `${x.meaning} (${x.key})`)
        .join(', ')}.`,
      '',
    );
  }

  say('## Aramaic', '');
  say(
    `${num(a.listedAramaicOnly)} listed words are Aramaic only. ${num(a.listedAramaicWithMoreThanTwoUses)} of them have more than two uses.`,
    `${num(a.aramaicMarks)} of the ${num(a.marks)} underlines are on Aramaic words (${pct(a.aramaicMarks, a.marks)}).`,
    `${num(a.listedWithAramaicFlag)} listed words carry the Aramaic flag; ${num(a.aramaicOnlyWithoutFlag)} Aramaic-only words lack it.`,
    '',
  );
  table(
    [
      'Chapters with the largest share of words underlined',
      'Words',
      'Underlines',
      'Share',
      'Aramaic underlines',
    ],
    [...a.chapters]
      .sort((x, y) => y.share - x.share)
      .slice(0, 20)
      .map((ch) => [
        `${ch.book} ${ch.chapter}`,
        num(ch.words),
        num(ch.marks),
        pct(ch.marks, ch.words),
        num(ch.aramaicMarks),
      ]),
  );
  table(
    ['Books with the largest share', 'Words', 'Underlines', 'Share'],
    [...a.perBook]
      .sort((x, y) => y.share - x.share)
      .slice(0, 8)
      .map((b) => [b.book, num(b.words), num(b.marks), pct(b.marks, b.words)]),
  );

  say('## Meanings', '');
  say(
    `${num(m.showingTheLexicalIndexMeaning)} of the ${num(m.listed)} listed words show the LexicalIndex meaning. ${num(m.showingTheStrongMeaning)} show the Strong's meaning; for ${num(m.showingStrongThoughLexicalIndexHasOne)} of those LexicalIndex has one too.`,
    `${num(m.shownStrongMeaningIsFirstPieceOfSeveral)} listed words show only the first piece of a Strong's meaning that has several (H3835 "be (or become) white; make bricks" shows as "be").`,
    `${num(m.withALetter)} listed words have a key with a letter (like "3724 b"): Strong's gave one number to two or more words.`,
    `${num(m.letteredShowingTheNumberMeaning)} of them show the meaning of the number, not of the word, though LexicalIndex has one for the word.`,
    `${num(m.letteredSharingMeaningWithAListedSibling)} show exactly the same meaning as another listed word of the same number.`,
    `${num(m.headedByTheLexicalIndexSpelling)} listed words are headed by the LexicalIndex spelling of the exact word. ${num(m.headedByTheNumberSpellingThoughTheWordHasItsOwn)} are headed by the Strong's spelling of the number though the word has its own; ${num(m.letteredHeadedByTheNumberSpelling)} of those have a key with a letter, so the heading can be another word's${
      m.lists.letteredHeadedByTheNumberSpelling.length
        ? ` (${m.lists.letteredHeadedByTheNumberSpelling
            .slice(0, 6)
            .map((x) => `${x.key} is headed ${x.heading}, its own spelling is ${x.lexicalIndex}`)
            .join('; ')})`
        : ''
    }.`,
    `${num(m.shownMeaningsLongerThan30Letters)} shown meanings are longer than 30 letters${
      m.lists.longerThan30Letters.length
        ? `: ${m.lists.longerThan30Letters
            .slice(0, 8)
            .map((x) => `${x.key} "${x.shown}"`)
            .join('; ')}`
        : ''
    }.`,
    '',
  );
  if (m.lists.showsNumberMeaning.length) {
    say(
      `Examples: ${m.lists.showsNumberMeaning
        .slice(0, 15)
        .map((x) => `${x.key} shows "${x.shown}", LexicalIndex says "${x.lexicalIndex}"`)
        .join('; ')}.`,
      '',
    );
  }
  if (m.lists.sharedWithListed.length && !m.lists.showsNumberMeaning.length) {
    say(
      `Same meaning as a sibling: ${m.lists.sharedWithListed
        .slice(0, 15)
        .map((x) => `${x.key} and ${x.sibling} both "${x.meaning}"`)
        .join('; ')}.`,
      '',
    );
  }

  say('## Checked word entries', '');
  const e = r.entries;
  say(
    `${num(e.listed)} of ${num(c.listed)} listed words have a checked entry. They cover ${num(e.coveredMarks)} of ${num(p.total.marks)} rare-word marks (${pct(e.coveredMarks, p.total.marks)}).`,
    `Of the ${num(p.total.landed)} underlines on the intended word, ${num(e.coveredLanded)} have a checked entry (${pct(e.coveredLanded, p.total.landed)}).`,
    `${num(e.skipped.length)} export entries were skipped because their word is not listed.`,
    `${num(e.entriesWithMissingQuotes)} entries have a quote missing from the cited passage (${num(e.missingQuotes.length)} of ${num(e.quotes)} quotes).`,
    `${num(e.longMeanings.length)} checked meanings are longer than twelve words.`,
    '',
  );
  if (e.skipped.length) say(`Skipped keys: ${e.skipped.join(', ')}.`, '');
  if (e.missingQuotes.length) {
    say('Missing quotes:', '');
    for (const { key, ref } of e.missingQuotes) say(`- ${key} — ${ref}`);
    say('');
  }
  if (e.longMeanings.length) {
    say('Meanings over twelve words:', '');
    for (const { key, meaning } of e.longMeanings) say(`- ${key} — ${meaning}`);
    say('');
  }

  say('## Word notes', '');
  say(
    `${num(r.notes.total)} notes. ${num(r.notes.onAnUnderlinedWord)} sit on a word with a rare-word underline. ${num(r.notes.onAWordWithoutItsOwnUnderline)} sit on a word without one; they still show, because a noted word is always underlined.`,
    `${num(r.notes.reachTheReader)} notes reach the reader: the marking code finds their word in the verse. ${num(r.notes.doNotReachTheReader.length)} do not.`,
    '',
  );

  say('## A second dictionary (STEPBible TAHOT)', '');
  const t = r.tahot;
  if (t.skipped) {
    say(`Skipped: ${t.skipped}.`, '');
  } else {
    const l = t.lineup;
    say(
      `Lined up ${num(l.same)} of ${num(l.oshbWords)} OSHB words with the same letters at the same place (${pct(l.same, l.oshbWords)}); ${num(l.respelled)} more by place with a different spelling; ${num(l.noCounterpart)} have no counterpart.`,
      `TAHOT has ${num(t.tahotDictionaryWords)} dictionary words that are not names. ${num(t.tahotWordsWithTenUsesOrFewer)} of them have ${r.rules.RARE_MAX} uses or fewer.`,
      `TAHOT splits one word into senses (letters G onward). We merge those back into one word; ${num(t.tahotWordsMergedFromDifferentHeadwords)} merged words carry more than one Hebrew headword, so a few merges may be wrong.`,
      '',
    );
    table(
      ['Our list against TAHOT', 'Words'],
      [
        ['Both call it rare', num(t.bothCallItRare)],
        ['We call it rare, TAHOT counts more than ten', num(t.weCallItRareTheyDoNot)],
        ['We list it, TAHOT tags it as a name', num(t.weListItTheyCallItAName)],
        [
          'Listed words not lined up (mostly found only as a written form, which TAHOT keeps in a side note)',
          num(t.listedWordsNotLinedUp),
        ],
        ['TAHOT calls it rare, we do not list it', num(t.theyCallItRareWeDoNotListIt)],
      ],
    );
    table(
      ['Why we do not list a word TAHOT calls rare', 'Words'],
      Object.entries(t.theyCallItRareWeDoNotListItByReason)
        .sort((x, y) => y[1] - x[1])
        .map(([k, v]) => [TAHOT_WORDS[k] ?? k, num(v)]),
    );
    table(
      ['We call it rare (50 largest gaps)', 'Our count', 'TAHOT word', 'TAHOT count'],
      t.lists.weRareTheyNot
        .slice(0, 50)
        .map((x) => [
          `${x.key} ${x.meaning}`,
          x.ourCount,
          `${x.theirWord} ${x.theirMeaning}`,
          num(x.theirCount),
        ]),
    );
    table(
      ['TAHOT calls it rare (50 largest gaps)', 'TAHOT count', 'Our word', 'Our count', 'Why'],
      t.lists.theyRareWeNot
        .slice(0, 50)
        .map((x) => [
          `${x.theirWord} ${x.theirMeaning}`,
          x.theirCount,
          x.ourKey ?? '-',
          num(x.ourCount),
          TAHOT_WORDS[x.reason] ?? x.reason,
        ]),
    );
  }
  return `${out.join('\n')}\n`;
}

const DROP_WORDS = {
  'spelled-differently': "The reader's text spells the word differently",
  'divided-differently': 'The two texts divide the words differently there',
  'not-in-reader-text':
    "The reader's text does not have the word (often a written form it does not show)",
  'tag-inside-word': 'A tag sits inside the word (a large, small or raised letter)',
  'copy-number-differs': 'The word is there, but as a different copy of those letters',
  'word-boundary-differs': 'The marking code cuts the word differently from what a reader sees',
  'verse-differs': 'The two texts number the verses differently',
  'verse-missing': "The verse is missing from the reader's text",
};

const ON_WORDS = {
  'first-word-of-a-name': 'Key ends in "+": a first word of a multi-word name',
  'every-use-is-a-people-of-a-place-word': 'Every use is a people-of-a-place word (Agagite)',
  'every-use-is-a-proper-noun': 'Every use is tagged as a proper noun',
  'last-word-of-a-multi-word-name': 'The last word of a multi-word name',
  'filed-as-a-name-in-the-dictionaries': 'The dictionaries file the word as a name',
  'number-without-its-letter':
    'A number used without its letter, so we cannot tell which word it is',
  'every-use-is-left-out': 'Every use is left out',
  'mostly-a-name': 'A name most of the time, and common as one',
  'aramaic-with-more-than-two-uses': 'Aramaic with more than two uses',
  'more-than-the-limit': 'More uses than the limit once counted properly',
  'not-in-oshb': 'Not in OSHB',
};

const TAHOT_WORDS = {
  'we-count-more-uses': 'We count more than ten uses of our word',
  'we-treat-it-as-a-name': 'We treat it as a name',
  'aramaic-left-off-by-choice': 'Aramaic with three to ten uses, left off by choice',
  'no-counterpart-in-oshb': 'No counterpart in OSHB',
  'no-number-in-oshb': "OSHB gives it no Strong's number",
  'rare-here-but-this-use-is-not-marked': 'Rare for us too, but these uses are not marked',
};

async function main() {
  const args = process.argv.slice(2);
  const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const [oshbDir, lexiconDir, sefariaDir, outPath, tahotDir] = args.filter(
    (a) => !a.startsWith('--'),
  );
  if (!oshbDir || !lexiconDir || !sefariaDir || !outPath) {
    console.error(
      'usage: check-words.mjs <oshb-dir> <lexicon-dir> <sefaria-dir> <out> [<tahot-dir>] [--words=<dir>] [--lens=<wordLens.ts>]',
    );
    process.exit(1);
  }
  const wordsDir = flag('words') ?? join(here, '..', 'static', 'words');
  const report = await runCheck({
    oshbDir,
    lexiconDir,
    sefariaDir,
    tahotDir,
    wordsDir,
    lensPath: flag('lens'),
  });
  const base = outPath.replace(/\.(json|md)$/, '');
  writeFileSync(`${base}.json`, JSON.stringify(report, null, 1));
  const md = toMarkdown(report);
  writeFileSync(`${base}.md`, md);
  console.log(md);
  console.log(`Wrote ${base}.json and ${base}.md`);
  const failures = placementFailures(report);
  if (report.entries.missingQuotes.length) failures.push('Missing entry quotes');
  if (failures.length) {
    console.error(`Check failed: ${failures.join('; ')}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
