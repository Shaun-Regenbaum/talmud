/**
 * Measurements behind scripts/check-words.mjs.
 *
 * Each function takes data already read from disk and returns plain objects,
 * so the tests can run them on a few verses. Nothing here reads a file, calls
 * the network or calls an AI.
 */
import { verseFingerprint, wordMeaning } from '../src/lib/wordLens.ts';
import {
  chooseHeading,
  consonants,
  hasLetter,
  isAramaic,
  isAramaicLemma,
  isGentilic,
  isMostlyName,
  isNamePartKey,
  isProperName,
  isRare,
  plainHeading,
  RARE_MAX,
  rareLimit,
  readerVerseOf,
  skipReason,
  strongId,
  usesInVerse,
} from './words-lib.mjs';
import { reviewedPlacements } from './words-reviewed.mjs';

// ---------------------------------------------------------------------------
// The verse as the reader sees it
// ---------------------------------------------------------------------------

/**
 * The worker drops Sefaria's footnotes before a verse reaches the reader
 * (stripFootnotes in src/worker/sefaria-sources.ts). The check must look at the
 * same text, and that file cannot be loaded outside the worker, so the two
 * replacements are repeated here. tests/check-words.test.ts fails if they drift.
 */
export function stripFootnotes(html) {
  return html
    .replace(/<sup class="footnote-marker">.*?<\/sup>/g, '')
    .replace(/<i class="footnote">.*?<\/i>/g, '')
    .trim();
}

/** A Hebrew vowel point or accent, or the invisible joiner Sefaria puts between two of them. */
function isVowelOrAccent(ch) {
  const code = ch.charCodeAt(0);
  return (code >= 0x591 && code <= 0x5c7) || code === 0x34f;
}

/**
 * The words a reader sees in a verse, found without wordLens.ts so the two can
 * be compared. A word is a run of characters between spaces or a maqaf. Tags
 * take no room, so a large or small letter inside a word does not split it.
 * The section marks {פ} and {ס} are not words.
 *
 * Each word: { letters, start, end, role, pair }. start and end are offsets
 * into `html`, from the first letter to after the last letter or vowel mark.
 * role says how Sefaria marks it: 'k' written form, 'q' read form, 't' a
 * written/read pair shown as one pointed word, 'main' otherwise. pair numbers
 * the written/read pair the word belongs to (0 for none).
 */
export function readerWords(html) {
  const words = [];
  const open = [];
  let cur = null;
  let pairs = 0;
  let pair = 0;
  const close = () => {
    if (cur?.letters) words.push(cur);
    cur = null;
  };
  const role = () => {
    if (open.includes('mam-kq-k')) return 'k';
    if (open.includes('mam-kq-q')) return 'q';
    if (open.includes('mam-kq-trivial')) return 't';
    return 'main';
  };
  let i = 0;
  while (i < html.length) {
    const ch = html[i];
    if (ch === '<') {
      const end = html.indexOf('>', i);
      if (end < 0) break;
      const tag = html.slice(i + 1, end);
      if (/^br\b/i.test(tag)) {
        close();
      } else if (tag.startsWith('/')) {
        if (open.pop() === 'mam-kq') pair = 0;
      } else {
        const cls = tag.match(/class="([^"]*)"/)?.[1] ?? tag.split(/\s/)[0];
        open.push(cls);
        if (cls === 'mam-kq') pair = ++pairs;
      }
      i = end + 1;
      continue;
    }
    if (ch === '{' && /^\{[ספ]\}/.test(html.slice(i))) {
      close();
      i += 3;
      continue;
    }
    if (ch === '&') {
      const entity = html.slice(i, i + 10).match(/^&[a-z#0-9]+;/i);
      if (entity) {
        close();
        i += entity[0].length;
        continue;
      }
    }
    if (/[\s־]/.test(ch)) {
      close();
    } else if (/[א-ת]/.test(ch) && !open.some((c) => c.startsWith('mam-spi'))) {
      cur ??= { letters: '', start: i, end: i, role: role(), pair };
      cur.letters += ch;
      cur.end = i + 1;
    } else if (cur && isVowelOrAccent(ch)) {
      cur.end = i + 1;
    }
    i++;
  }
  close();
  return words;
}

// ---------------------------------------------------------------------------
// Lining up two word lists
// ---------------------------------------------------------------------------

/**
 * Line up word list `a` with word list `b` by their letters.
 *
 * First the longest run of equal words in the same order (kind 'same'). Words
 * left between two matches are then paired by position when both sides have
 * the same number of them (kind 'respelled': same place, different letters).
 * When the numbers differ the texts divide the words differently there, or one
 * has a word the other lacks (kind 'split', with the range of `b` it faces).
 * A word of `a` with nothing facing it is kind 'none'.
 *
 * Returns one entry per word of `a`: { b: index in b or -1, kind, lo?, hi? }.
 */
export function alignWords(a, b) {
  const n = a.length;
  const m = b.length;
  const width = m + 1;
  // Equal words score 100, two different words facing each other score 1, a
  // word facing nothing scores 0. So the most equal words win, and among those
  // the line-up that keeps the most words facing each other, which is the one
  // that does not slide a repeated word onto its neighbour's copy.
  const score = new Int32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      score[i * width + j] = Math.max(
        score[(i + 1) * width + j + 1] + (a[i] === b[j] ? 100 : 1),
        score[(i + 1) * width + j],
        score[i * width + j + 1],
      );
    }
  }
  const out = a.map(() => ({ b: -1, kind: 'none' }));
  const pairs = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    const here = score[i * width + j];
    if (here === score[(i + 1) * width + j + 1] + (a[i] === b[j] ? 100 : 1)) {
      if (a[i] === b[j]) {
        out[i] = { b: j, kind: 'same' };
        pairs.push([i, j]);
      }
      i++;
      j++;
    } else if (here === score[(i + 1) * width + j]) {
      i++;
    } else {
      j++;
    }
  }
  let prevA = -1;
  let prevB = -1;
  for (const [nextA, nextB] of [...pairs, [n, m]]) {
    const gapA = nextA - prevA - 1;
    const gapB = nextB - prevB - 1;
    if (gapA > 0 && gapB > 0) {
      for (let d = 1; d <= gapA; d++) {
        out[prevA + d] =
          gapA === gapB
            ? { b: prevB + d, kind: 'respelled' }
            : { b: -1, kind: 'split', lo: prevB + 1, hi: nextB - 1 };
      }
    }
    prevA = nextA;
    prevB = nextB;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Placement: does each underline land on the word OSHB meant?
// ---------------------------------------------------------------------------

const RW_OPEN =
  /<span class="rw[^"]*" data-lemma="([^"]*)" data-w="([^"]*)" data-k="(\d+)"(?: data-kq="([kq])")?>/g;

/**
 * Find the underline spans markVerseHtml added, as offsets into the verse
 * before it was marked. `intact` is false if taking the spans back out does
 * not give the original verse, which would mean the marking changed the text.
 */
export function locateSpans(html, marked) {
  const spans = [];
  let removed = 0;
  let restored = '';
  let last = 0;
  for (const m of marked.matchAll(RW_OPEN)) {
    const openEnd = m.index + m[0].length;
    const closeAt = marked.indexOf('</span>', openEnd);
    const start = m.index - removed;
    spans.push({
      start,
      end: start + (closeAt - openEnd),
      lemma: m[1],
      letters: m[2],
      k: Number(m[3]),
      kq: m[4] ?? null,
    });
    restored += marked.slice(last, m.index) + marked.slice(openEnd, closeAt);
    last = closeAt + 7;
    removed += m[0].length + 7;
  }
  restored += marked.slice(last);
  return { spans, intact: restored === html };
}

const plain = (html) => html.replace(/<[^>]*>/g, '').replace(/&[a-z#0-9]+;/gi, ' ');

/**
 * OSHB always gives the written form before the read form. Sefaria sometimes
 * prints the read form first. Put each pair written-first so the two word
 * lists can be lined up; the words keep their own offsets into the verse.
 */
function inOshbOrder(words) {
  const rank = { k: 0, t: 1, q: 2, main: 1 };
  const out = [...words];
  let i = 0;
  while (i < out.length) {
    let j = i + 1;
    if (out[i].pair) {
      while (j < out.length && out[j].pair === out[i].pair) j++;
      const run = out.slice(i, j).sort((x, y) => rank[x.role] - rank[y.role] || x.start - y.start);
      out.splice(i, j - i, ...run);
    }
    i = j;
  }
  return out;
}

/**
 * Check every mark of one verse.
 *
 * `html` is the verse as the reader gets it, `marks` the marks from the book
 * file, `oshbWords` the verse's words from parseOshbBook, and `markVerseHtml`
 * the real function from src/lib/wordLens.ts.
 *
 * A mark names a word by its letters and which copy of those letters it is in
 * the verse. The OSHB word it stands for is found the same way, then lined up
 * with the reader's words by position. Each mark gets a status:
 *   landed       underlined, on the word OSHB meant
 *   misplaced    underlined, on a different word
 *   dropped      not underlined (with the reason)
 *   unconfirmed  underlined, but the two texts differ too much here to say
 *                which reader word OSHB meant
 *   stale        the mark does not match any OSHB word (the files are out of
 *                step with the source)
 */
export function checkVerse({ html, marks, oshbWords, markVerseHtml, ref }) {
  const marked = markVerseHtml(html, marks);
  const { spans, intact } = locateSpans(html, marked);
  const printed = readerWords(html);
  const reader = inOshbOrder(printed);
  const reviewed = reviewedPlacements(ref, oshbWords, printed, false);
  const hash = verseFingerprint(printed);
  const lined = alignWords(
    oshbWords.map((w) => w.cons),
    reader.map((w) => w.letters),
  );
  const owner = new Map();
  lined.forEach((x, i) => {
    if (x.b >= 0) owner.set(x.b, i);
  });
  const same = lined.filter((x) => x.kind === 'same').length;
  // A re-division is a stretch where both texts have the same letters in a different number of words.
  let redivided = false;
  for (let i = 0; i < lined.length; i++) {
    if (lined[i].kind !== 'split' || (i > 0 && lined[i - 1].kind === 'split')) continue;
    let j = i;
    while (j < lined.length && lined[j].kind === 'split') j++;
    const ours = oshbWords
      .slice(i, j)
      .map((w) => w.cons)
      .join('');
    const theirs = reader
      .slice(lined[i].lo, lined[i].hi + 1)
      .map((w) => w.letters)
      .join('');
    if (ours === theirs) redivided = true;
  }
  const flags = {
    intact,
    oshbWords: oshbWords.length,
    readerWords: reader.length,
    same,
    hasPair: oshbWords.some((w) => w.role !== 'main') || reader.some((w) => w.role !== 'main'),
    redivided,
    // Fewer than half the words line up: the verse numbers of the two texts differ here.
    verseDiffers: oshbWords.length > 0 && same * 2 < oshbWords.length,
  };
  const text = (w) => (w ? plain(html.slice(w.start, w.end)) : null);
  const results = [];
  for (const mark of marks ?? []) {
    const [letters, k, lemma, , role, source, position] = mark;
    const [sourceLetters, sourceK] = source ?? [letters, k];
    const row = { letters, k, lemma, role: role ?? null };
    let seen = 0;
    let at = -1;
    for (let i = 0; i < oshbWords.length; i++) {
      if (oshbWords[i].cons === sourceLetters && ++seen === sourceK) {
        at = i;
        break;
      }
    }
    if (at < 0 || oshbWords[at].key !== lemma) {
      results.push({ ...row, status: 'stale' });
      continue;
    }
    const want = lined[at];
    const decision = reviewed.get(at);
    const expected = decision
      ? decision.w.map((_, offset) => printed[decision.p + offset])
      : want.b >= 0
        ? [reader[want.b]]
        : null;
    const found =
      position && position.h === hash
        ? position.w.map((_, offset) => {
            const word = printed[position.p + offset];
            return spans.find(
              (s) => s.lemma === lemma && word && word.start < s.end && word.end > s.start,
            );
          })
        : [spans.find((s) => s.letters === letters && s.k === k && s.lemma === lemma)];
    const span = found[0];
    if (!span || found.some((s) => !s)) {
      results.push({
        ...row,
        status: 'dropped',
        reason: dropReason({ want, reader, html, letters, k, flags }),
        readerHas: want.b >= 0 ? text(reader[want.b]) : null,
      });
      continue;
    }
    const got = reader.findIndex((w) => w.start < span.end && w.end > span.start);
    let status;
    if (expected) {
      status =
        expected.length === found.length &&
        expected.every((w, i) => w && w.start < found[i].end && w.end > found[i].start)
          ? 'landed'
          : 'misplaced';
    } else if (got >= 0 && owner.has(got) && owner.get(got) !== at) status = 'misplaced';
    else status = 'unconfirmed';
    const res = { ...row, status, readerRole: got >= 0 ? reader[got].role : null };
    if (status !== 'landed') {
      res.oshbPosition = at + 1;
      res.readerPosition = got + 1;
      res.readerHas = want.b >= 0 ? text(reader[want.b]) : null;
      res.underlined = text(reader[got]);
    }
    results.push(res);
  }
  return { results, flags };
}

function dropReason({ want, reader, html, letters, k, flags }) {
  if (flags.readerWords === 0) return 'verse-missing';
  if (flags.verseDiffers) return 'verse-differs';
  if (want.kind === 'respelled') return 'spelled-differently';
  if (want.kind === 'split') return 'divided-differently';
  if (want.kind === 'none') return 'not-in-reader-text';
  const w = reader[want.b];
  if (html.slice(w.start, w.end).includes('<')) return 'tag-inside-word';
  const copy = reader.slice(0, want.b).filter((x) => x.letters === letters).length + 1;
  // The reader shows the word, but it is a different copy of those letters
  // than in OSHB, because an earlier copy is missing or extra in one text.
  if (copy !== k) return 'copy-number-differs';
  return 'word-boundary-differs';
}

/**
 * Run checkVerse over every verse of every book and add it up.
 *
 * `sefaria` is { [book]: text } with text[chapter-1][verse-1] the verse HTML.
 * `bookFiles` is { [book]: { words: { 'ch:v': marks } } }.
 */
export function measurePlacement({ books, bookFiles, sefaria, markVerseHtml }) {
  const blank = () => ({ marks: 0, landed: 0, misplaced: 0, dropped: 0, unconfirmed: 0, stale: 0 });
  const total = blank();
  const perBook = {};
  const inPairVerses = blank();
  const pairForms = blank();
  const inRedividedVerses = blank();
  const reasons = {};
  const problems = [];
  const differingVerses = [];
  const label = { agree: 0, disagree: 0, readerShowsPairAsOneWord: 0, readerShowsNoPair: 0 };
  let unlabelledOnAPairWord = 0;
  let verses = 0;
  let pairVerses = 0;
  let redividedVerses = 0;
  let changedText = 0;
  for (const [book, bookVerses] of Object.entries(books)) {
    const tally = blank();
    perBook[book] = tally;
    const marksByVerse = bookFiles[book]?.words ?? {};
    const known = new Set();
    for (const verse of bookVerses) {
      verses++;
      const ref = `${verse.ch}:${verse.v}`;
      known.add(ref);
      const marks = marksByVerse[ref];
      const raw = sefaria[book]?.[verse.ch - 1]?.[verse.v - 1];
      const html = stripFootnotes(typeof raw === 'string' ? raw : '');
      const { results, flags } = checkVerse({
        html,
        ref: `${book} ${ref}`,
        marks: marks ?? [],
        oshbWords: verse.words,
        markVerseHtml,
      });
      if (!flags.intact) changedText++;
      if (flags.hasPair) pairVerses++;
      if (flags.redivided) redividedVerses++;
      if (flags.verseDiffers || flags.readerWords === 0) {
        differingVerses.push({
          ref: `${book} ${ref}`,
          oshbWords: flags.oshbWords,
          readerWords: flags.readerWords,
          same: flags.same,
          marks: (marks ?? []).length,
        });
      }
      for (const r of results) {
        for (const t of [
          total,
          tally,
          flags.hasPair ? inPairVerses : null,
          r.role ? pairForms : null,
          flags.redivided ? inRedividedVerses : null,
        ]) {
          if (!t) continue;
          t.marks++;
          t[r.status]++;
        }
        if (r.status === 'dropped') reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
        if (r.status !== 'landed') problems.push({ ref: `${book} ${ref}`, ...r });
        if (r.role && r.status === 'landed') {
          if (r.readerRole === r.role) label.agree++;
          else if (r.readerRole === 't') label.readerShowsPairAsOneWord++;
          else if (r.readerRole === 'main') label.readerShowsNoPair++;
          else label.disagree++;
        } else if (r.status === 'landed' && r.readerRole !== 'main') {
          unlabelledOnAPairWord++;
        }
      }
    }
    // Marks filed under a verse OSHB does not have.
    for (const [ref, marks] of Object.entries(marksByVerse)) {
      if (known.has(ref)) continue;
      for (const [letters, k, lemma] of marks) {
        total.marks++;
        total.stale++;
        tally.marks++;
        tally.stale++;
        problems.push({ ref: `${book} ${ref}`, letters, k, lemma, status: 'stale' });
      }
    }
  }
  return {
    verses,
    total,
    perBook,
    dropReasons: reasons,
    pairs: { verses: pairVerses, marksInThoseVerses: inPairVerses, marksThatAreAForm: pairForms },
    writtenReadLabel: label,
    unlabelledUnderlinesOnAPairWord: unlabelledOnAPairWord,
    redivided: { verses: redividedVerses, marksInThoseVerses: inRedividedVerses },
    differingVerses,
    versesWhereMarkingChangedTheText: changedText,
    problems,
  };
}

// ---------------------------------------------------------------------------
// Counts
// ---------------------------------------------------------------------------

/**
 * Per dictionary word, the tallies needed to explain a wrong count:
 *   every   every <w> in OSHB, the way the list was first built (a written
 *           form and its read form are two, names count)
 *   once    a written/read pair counted once, names still counted
 *   ng, np  uses tagged people-of-a-place and proper noun
 *   aramaic, hebrew  word-forms by language tag
 *   skips   how many uses the build leaves out, by reason
 */
export function rawTallies(books) {
  const out = new Map();
  const entry = (key) => {
    let e = out.get(key);
    if (!e) {
      e = {
        every: 0,
        once: 0,
        ng: 0,
        np: 0,
        aramaic: 0,
        hebrew: 0,
        onlyWritten: true,
        onlyRead: true,
        skips: {},
      };
      out.set(key, e);
    }
    return e;
  };
  for (const verses of Object.values(books)) {
    for (const verse of verses) {
      for (const w of verse.words) {
        const e = entry(w.key);
        e.every++;
        if (isGentilic(w.morph)) e.ng++;
        if (isProperName(w.morph)) e.np++;
        if (isAramaic(w.morph)) e.aramaic++;
        else e.hebrew++;
        if (w.role !== 'k') e.onlyWritten = false;
        if (w.role !== 'q') e.onlyRead = false;
        const skip = skipReason(w);
        if (skip) e.skips[skip] = (e.skips[skip] ?? 0) + 1;
      }
      for (const [key, n] of usesInVerse(verse.words, (w) => w.key)) entry(key).once += n;
    }
  }
  return out;
}

/**
 * Compare the shipped counts with a recount.
 *
 * `counts` is countLemmas(books): the count each word should show, with a
 * written/read pair counted once and names left out. Returns the listed words
 * whose shown count is wrong, the words on the list that should not be, and
 * the words that should be on it and are not.
 *
 * Two numbers about pairs, which are easy to confuse:
 *   listedWordsWithBothFormsOfAPair   the text has a written and a read form
 *                                     of this word somewhere (a fact about the
 *                                     text, true however the list counts)
 *   listedWordsWithAPairCountedTwice  and the shown count counts them as two
 */
export function measureCounts({ index, counts, tallies }) {
  const wrongCount = [];
  const wronglyOn = [];
  const wronglyOff = [];
  let bothForms = 0;
  let pairCountedTwice = 0;
  for (const [key, row] of Object.entries(index)) {
    const e = counts.get(key);
    const raw = tallies.get(key);
    const actual = e?.c ?? 0;
    // How many uses a pair of the same word adds when each form is counted.
    const extra = raw ? raw.every - raw.once : 0;
    if (extra > 0) {
      bothForms++;
      // The shown count is too high by at least that much: the pair was counted twice.
      if (row.c - actual >= extra) pairCountedTwice++;
    }
    if (!e || !isRare(e)) {
      let reason = 'more-than-the-limit';
      if (isNamePartKey(key)) reason = 'first-word-of-a-name';
      else if (!raw) reason = 'not-in-oshb';
      else if (actual === 0) reason = whyNothingCounts(raw);
      else if (isMostlyName(e)) reason = 'mostly-a-name';
      else if (isAramaicLemma(e)) reason = 'aramaic-with-more-than-two-uses';
      wronglyOn.push({ key, meaning: wordMeaning(row), shown: row.c, actual, reason });
      continue;
    }
    if (row.c !== actual) {
      wrongCount.push({
        key,
        meaning: wordMeaning(row),
        shown: row.c,
        actual,
        becauseOfPair: raw.every !== raw.once,
        becauseOfNames: raw.once !== actual,
      });
    }
  }
  for (const [key, e] of counts) {
    if (!isRare(e) || index[key]) continue;
    const raw = tallies.get(key);
    wronglyOff.push({
      key,
      actual: e.c,
      countedBefore: raw.every,
      reason:
        raw.every > rareLimit(e) && raw.once <= rareLimit(e)
          ? 'pair-counted-twice'
          : raw.once > rareLimit(e)
            ? 'names-were-counted'
            : 'other',
    });
  }
  const pairOnly = (pick) =>
    Object.keys(index).filter((k) => tallies.get(k)?.[pick] && tallies.get(k).every > 0);
  return {
    listed: Object.keys(index).length,
    listedWordsWithBothFormsOfAPair: bothForms,
    listedWordsWithAPairCountedTwice: pairCountedTwice,
    listedOnlyAsWrittenForm: pairOnly('onlyWritten').length,
    listedOnlyAsReadForm: pairOnly('onlyRead').length,
    wrongCount,
    wronglyOn,
    wronglyOff,
  };
}

/** For a listed word with no countable use: the reason most of its uses are left out. */
function whyNothingCounts(raw) {
  const top = Object.entries(raw.skips ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0];
  return (
    {
      'people-of-a-place': 'every-use-is-a-people-of-a-place-word',
      'proper-name': 'every-use-is-a-proper-noun',
      'name-tail': 'last-word-of-a-multi-word-name',
      'dictionary-name': 'filed-as-a-name-in-the-dictionaries',
      unlettered: 'number-without-its-letter',
    }[top] ?? 'every-use-is-left-out'
  );
}

/** Listed words whose count is not the number of places listed under it. */
export function measurePlaces(index) {
  const mismatches = [];
  for (const [key, row] of Object.entries(index)) {
    if (row.c !== row.o.length) {
      mismatches.push({ key, meaning: wordMeaning(row), count: row.c, places: row.o.length });
    }
  }
  return { listed: Object.keys(index).length, mismatches };
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

/**
 * Listed words that look like names, by three signs:
 *   people-of-a-place  a use tagged Ng (and how many have every use tagged so)
 *   first word         the key ends in "+"
 *   capital            the shown meaning starts with a capital letter, and the
 *                      word is not already in the first two groups
 * Plus the signs the build uses beyond those: the last word of a multi-word
 * name, and a word the dictionaries file as a name.
 */
export function measureNames({ books, index, tallies, lexIndex }) {
  const peopleAny = [];
  const peopleAll = [];
  const firstWord = [];
  const capital = [];
  for (const [key, row] of Object.entries(index)) {
    const raw = tallies.get(key);
    const show = { key, meaning: wordMeaning(row), count: row.c };
    if (raw?.ng) {
      peopleAny.push(show);
      if (raw.ng === raw.every) peopleAll.push(show);
    } else if (isNamePartKey(key)) {
      firstWord.push(show);
    } else if (/^[A-Z]/.test(show.meaning)) {
      capital.push(show);
    }
  }
  const plusAndPeople = Object.keys(index).filter(
    (k) => isNamePartKey(k) && tallies.get(k)?.ng,
  ).length;
  const tail = new Set();
  const dictionary = new Set();
  for (const verses of Object.values(books)) {
    for (const verse of verses) {
      for (const w of verse.words) {
        if (!index[w.key]) continue;
        if (skipReason(w) === 'name-tail') tail.add(w.key);
        if (skipReason(w) === 'dictionary-name') dictionary.add(w.key);
      }
    }
  }
  const pos = (k) => lexIndex?.byKey.get(k)?.pos ?? '';
  return {
    listed: Object.keys(index).length,
    usedAsPeopleOfAPlace: peopleAny.length,
    onlyEverPeopleOfAPlace: peopleAll.length,
    keysEndingInPlus: firstWord.length + plusAndPeople,
    capitalisedMeaningOtherwise: capital.length,
    lastWordOfAMultiWordName: tail.size,
    filedAsANameInTheDictionaries: dictionary.size,
    lists: {
      usedAsPeopleOfAPlace: peopleAny,
      keysEndingInPlus: Object.keys(index)
        .filter(isNamePartKey)
        .map((key) => ({ key, meaning: wordMeaning(index[key]), count: index[key].c })),
      capitalisedMeaningOtherwise: capital.map((x) => ({ ...x, lexicalIndexSays: pos(x.key) })),
      lastWordOfAMultiWordName: [...tail],
      filedAsANameInTheDictionaries: [...dictionary],
    },
  };
}

// ---------------------------------------------------------------------------
// Aramaic, and how much of each chapter is underlined
// ---------------------------------------------------------------------------

export function measureAramaic({ books, index, bookFiles, tallies }) {
  const listedKeys = Object.keys(index);
  const aramaicOnly = listedKeys.filter((k) => {
    const raw = tallies.get(k);
    return raw && raw.aramaic > 0 && raw.hebrew === 0;
  });
  const mixed = listedKeys.filter((k) => {
    const raw = tallies.get(k);
    return raw && raw.aramaic > 0 && raw.hebrew > 0;
  });
  const overTwo = aramaicOnly.filter((k) => index[k].c > 2);
  const flagged = listedKeys.filter((k) => index[k].a);
  const perBook = [];
  const chapters = [];
  let marks = 0;
  let aramaicMarks = 0;
  for (const [book, verses] of Object.entries(books)) {
    const byChapter = new Map();
    const bookRow = { book, words: 0, marks: 0, aramaicMarks: 0 };
    for (const verse of verses) {
      const row = byChapter.get(verse.ch) ?? {
        book,
        chapter: verse.ch,
        words: 0,
        marks: 0,
        aramaicMarks: 0,
      };
      byChapter.set(verse.ch, row);
      row.words += verse.words.length;
      for (const mark of bookFiles[book]?.words[`${verse.ch}:${verse.v}`] ?? []) {
        const [letters, k] = mark[5] ?? mark;
        let seen = 0;
        const word = verse.words.find((w) => w.cons === letters && ++seen === k);
        row.marks++;
        if (word && isAramaic(word.morph)) row.aramaicMarks++;
      }
    }
    for (const row of byChapter.values()) {
      row.share = row.words ? row.marks / row.words : 0;
      chapters.push(row);
      bookRow.words += row.words;
      bookRow.marks += row.marks;
      bookRow.aramaicMarks += row.aramaicMarks;
    }
    bookRow.share = bookRow.words ? bookRow.marks / bookRow.words : 0;
    perBook.push(bookRow);
    marks += bookRow.marks;
    aramaicMarks += bookRow.aramaicMarks;
  }
  return {
    listed: listedKeys.length,
    listedAramaicOnly: aramaicOnly.length,
    listedAramaicWithMoreThanTwoUses: overTwo.length,
    listedBothLanguages: mixed,
    listedWithAramaicFlag: flagged.length,
    aramaicOnlyWithoutFlag: aramaicOnly.filter((k) => !index[k].a).length,
    marks,
    aramaicMarks,
    perBook,
    chapters,
  };
}

// ---------------------------------------------------------------------------
// Meanings
// ---------------------------------------------------------------------------

/**
 * Which meaning does each listed word show, and is it the word's own?
 *
 * Keys with a letter ("3724 b") are words Strong's filed under one number and
 * OSHB split. Looking the meaning up by number gives both words the same
 * meaning, so one of them is wrong. Counts how often the shown meaning is
 * shared with a sibling, how often it comes from LexicalIndex (one entry per
 * letter) and how often from Strong's, and how often a shown Strong's meaning
 * is only the first piece of a longer entry. The Hebrew heading has the same
 * fault: taken by number, a word with a letter can be headed by another form.
 */
export function measureMeanings({ index, strong, lexIndex, tallies }) {
  const keys = Object.keys(index);
  const lettered = keys.filter(hasLetter);
  const number = (k) => k.match(/^\d+/)?.[0];
  const byNumber = new Map();
  for (const k of tallies.keys()) {
    if (!hasLetter(k)) continue;
    const list = byNumber.get(number(k)) ?? [];
    list.push(k);
    byNumber.set(number(k), list);
  }
  const own = (k) => lexIndex.byKey.get(k)?.m ?? '';
  const byNum = (k) => strong.get(strongId(k))?.g ?? '';
  const ownHeading = (k) => plainHeading(lexIndex.byKey.get(k)?.h ?? '');
  const numberHeading = (k) => strong.get(strongId(k))?.h ?? '';
  // Headed by the Strong's spelling of the number where the build would use the word's own spelling.
  const headedByNumber = keys.filter(
    (k) =>
      index[k].h === numberHeading(k) &&
      index[k].h !== chooseHeading(k, strong.get(strongId(k)), lexIndex.byKey.get(k)),
  );

  const sharedWithListed = [];
  const showsNumberMeaning = [];
  for (const k of lettered) {
    const shown = wordMeaning(index[k]);
    const siblings = (byNumber.get(number(k)) ?? []).filter((o) => o !== k);
    const twin = siblings.find((o) => index[o] && wordMeaning(index[o]) === shown);
    if (twin) sharedWithListed.push({ key: k, sibling: twin, meaning: shown });
    if (siblings.length && shown === byNum(k) && own(k) && own(k) !== shown) {
      showsNumberMeaning.push({ key: k, shown, lexicalIndex: own(k), siblings });
    }
  }
  const showsLexicalIndex = keys.filter((k) => !index[k].e && own(k) && index[k].g === own(k));
  const showsStrong = keys.filter(
    (k) => !index[k].e && index[k].g !== own(k) && index[k].g === byNum(k),
  );
  const cut = showsStrong.filter((k) => strong.get(strongId(k)).defs > 1);
  return {
    listed: keys.length,
    showingTheLexicalIndexMeaning: showsLexicalIndex.length,
    showingTheStrongMeaning: showsStrong.length,
    showingStrongThoughLexicalIndexHasOne: showsStrong.filter((k) => own(k)).length,
    shownStrongMeaningIsFirstPieceOfSeveral: cut.length,
    withALetter: lettered.length,
    letteredShowingTheNumberMeaning: showsNumberMeaning.length,
    letteredSharingMeaningWithAListedSibling: sharedWithListed.length,
    shownMeaningsLongerThan30Letters: keys.filter((k) => wordMeaning(index[k]).length > 30).length,
    headedByTheLexicalIndexSpelling: keys.filter(
      (k) => ownHeading(k) && index[k].h === ownHeading(k),
    ).length,
    headedByTheNumberSpellingThoughTheWordHasItsOwn: headedByNumber.length,
    letteredHeadedByTheNumberSpelling: headedByNumber.filter(hasLetter).length,
    lists: {
      letteredHeadedByTheNumberSpelling: headedByNumber.filter(hasLetter).map((key) => ({
        key,
        heading: index[key].h,
        lexicalIndex: ownHeading(key),
        meaning: wordMeaning(index[key]),
      })),
      longerThan30Letters: keys
        .filter((k) => wordMeaning(index[k]).length > 30)
        .map((key) => ({ key, shown: wordMeaning(index[key]) })),
      sharedWithListed,
      showsNumberMeaning,
      firstPieceOfSeveral: cut.map((key) => ({ key, shown: wordMeaning(index[key]) })),
      showsStrong: showsStrong.map((key) => ({ key, shown: wordMeaning(index[key]) })),
    },
  };
}

// ---------------------------------------------------------------------------
// Word notes
// ---------------------------------------------------------------------------

/**
 * How many shipped notes sit on a word with a rare-word underline of its own,
 * and how many do not. A noted word is underlined either way; `reachTheReader`
 * counts the notes whose word the marking code actually finds in the verse.
 */
export function measureNotes({ notes, bookFiles, sefaria, markVerseHtml }) {
  let total = 0;
  let underlined = 0;
  let reach = 0;
  const without = [];
  const lost = [];
  for (const [book, file] of Object.entries(notes)) {
    for (const [ref, list] of Object.entries(file.notes ?? {})) {
      const marks = bookFiles[book]?.words[ref] ?? [];
      const [ch, v] = ref.split(':').map(Number);
      const raw = sefaria[book]?.[ch - 1]?.[v - 1];
      const html = stripFootnotes(typeof raw === 'string' ? raw : '');
      const { spans } = locateSpans(html, markVerseHtml(html, [], list));
      for (const n of list) {
        total++;
        if (marks.some(([letters, k]) => letters === n.letters && k === n.k)) underlined++;
        else without.push(`${book} ${ref} ${n.letters}#${n.k}`);
        if (spans.some((s) => s.letters === n.letters && s.k === n.k)) reach++;
        else lost.push(`${book} ${ref} ${n.letters}#${n.k}`);
      }
    }
  }
  return {
    total,
    onAnUnderlinedWord: underlined,
    onAWordWithoutItsOwnUnderline: without.length,
    reachTheReader: reach,
    doNotReachTheReader: lost,
    without,
  };
}

// ---------------------------------------------------------------------------
// A second dictionary: STEPBible's tagged Hebrew Bible (TAHOT)
// ---------------------------------------------------------------------------

export const TAHOT_BOOKS = {
  Gen: 'Genesis',
  Exo: 'Exodus',
  Lev: 'Leviticus',
  Num: 'Numbers',
  Deu: 'Deuteronomy',
  Jos: 'Joshua',
  Jdg: 'Judges',
  Rut: 'Ruth',
  '1Sa': 'I Samuel',
  '2Sa': 'II Samuel',
  '1Ki': 'I Kings',
  '2Ki': 'II Kings',
  '1Ch': 'I Chronicles',
  '2Ch': 'II Chronicles',
  Ezr: 'Ezra',
  Neh: 'Nehemiah',
  Est: 'Esther',
  Job: 'Job',
  Psa: 'Psalms',
  Pro: 'Proverbs',
  Ecc: 'Ecclesiastes',
  Sng: 'Song of Songs',
  Isa: 'Isaiah',
  Jer: 'Jeremiah',
  Lam: 'Lamentations',
  Ezk: 'Ezekiel',
  Dan: 'Daniel',
  Hos: 'Hosea',
  Jol: 'Joel',
  Amo: 'Amos',
  Oba: 'Obadiah',
  Jon: 'Jonah',
  Mic: 'Micah',
  Nam: 'Nahum',
  Hab: 'Habakkuk',
  Zep: 'Zephaniah',
  Hag: 'Haggai',
  Zec: 'Zechariah',
  Mal: 'Malachi',
};

const TAHOT_ROW = /^([1-3A-Z][A-Za-z0-9]*)\.(\d+)\.(\d+)(?:\((\d+)\.(\d+)\))?#\d+=(\S+)\t/;

/**
 * TAHOT's dictionary word for a tag. TAHOT adds a letter to a Strong's number
 * for two different reasons: A to F split words that share a number (the same
 * split OSHB makes with a, b, c), and G onward split one word into senses or
 * a name into the people who bear it. A sense is not a dictionary word, so G
 * onward is dropped: H3318G (come out) and H3318H (send out) are both H3318.
 */
export function tahotWord(tag) {
  const m = tag.match(/^H0*(\d+)([A-Za-z]?)$/);
  if (!m) return null;
  return `H${m[1]}${/[A-F]/.test(m[2]) ? m[2] : ''}`;
}

/** TAHOT's letters without the punctuation it writes after a backslash (sof pasuq, maqaf, section marks). */
function tahotLetters(hebrew) {
  const [first, ...rest] = hebrew.split('\\');
  // A backslash normally opens punctuation. Keep what follows only if it is a real word part.
  return consonants(first + rest.filter((p) => consonants(p).length > 1).join(''));
}

/**
 * Read TAHOT into verses of words, keyed "Genesis 1:1" by the Hebrew verse
 * numbers as the reader's text counts them. Each word: { letters, word, tag, name, aramaic, gloss, head }.
 *
 * TAHOT's rows follow the text as read; the written form is a note on the row,
 * not a row. Rows marked X are words added from the Greek and are skipped.
 */
export function parseTahot(text, into = new Map()) {
  for (const line of text.split('\n')) {
    const m = line.match(TAHOT_ROW);
    if (!m) continue;
    const book = TAHOT_BOOKS[m[1]];
    if (!book || !/^[LQR]/.test(m[6])) continue;
    const cols = line.split('\t');
    const tags = [...cols[4].matchAll(/\{([^}]+)\}/g)].map((x) => x[1]);
    if (tags.length === 0) continue;
    const [ch, v] = readerVerseOf(book, Number(m[4] ?? m[2]), Number(m[5] ?? m[3]));
    const ref = `${book} ${ch}:${v}`;
    const list = into.get(ref) ?? [];
    into.set(ref, list);
    const lang = cols[5][0];
    const expanded = [...(cols[11] ?? '').matchAll(/\{([^}]+)\}/g)].map((x) => x[1].split('='));
    const glosses = expanded.map((e) =>
      (e[2] ?? '').split('»')[0].replace(/^:\s*/, '').replace(/_/g, ' '),
    );
    const heads = expanded.map((e) => consonants((e[1] ?? '').split(',')[0]));
    // A row holds one word, except where a written and a read form divide the
    // letters differently; then it holds two or three, split by "//" or "/ /".
    const pieces = tags.length > 1 ? cols[1].split(/\/\/|\/ \/|\/־\//) : [cols[1]];
    const grammar = cols[5].replace(/^[HA]/, '');
    if (pieces.length !== tags.length) {
      list.push(tahotUnit(cols[1], tags[0], cols[4], grammar, lang, glosses[0], heads[0]));
      continue;
    }
    const grammars = tags.length > 1 ? grammar.split('//') : [grammar];
    tags.forEach((tag, i) => {
      const tagCol = tags.length > 1 ? `{${tag}}` : cols[4];
      list.push(
        tahotUnit(pieces[i], tag, tagCol, grammars[i] ?? grammar, lang, glosses[i], heads[i]),
      );
    });
  }
  return into;
}

function tahotUnit(hebrew, tag, tagCol, grammar, lang, gloss, head) {
  // The grammar code has one part per part of the word; pick the part of the tagged root.
  const at = tagCol.split('/').findIndex((s) => s.includes('{'));
  const parts = grammar.split('/');
  const part = parts[at] ?? parts[parts.length - 1] ?? '';
  return {
    letters: tahotLetters(hebrew),
    word: tahotWord(tag),
    tag,
    name: /^N[pgt]/.test(part),
    aramaic: lang === 'A',
    gloss: gloss ?? '',
    head: head ?? '',
  };
}

/**
 * Compare our list with TAHOT's dictionary words.
 *
 * Words are lined up verse by verse, by letters and position, using the text
 * as read on both sides. A written form takes the TAHOT word of its read form
 * when OSHB gives both the same dictionary word. "We call it rare" means the
 * use has an underline in the book files.
 */
export function compareTahot({ books, index, counts, tahot, bookFiles }) {
  const theirCount = new Map();
  const theirNames = new Map();
  const theirGloss = new Map();
  // The "G onward is a sense, not a word" rule is ours. Count where it is
  // doubtful: a word whose merged tags carry different Hebrew headwords.
  const headwords = new Map();
  for (const list of tahot.values()) {
    for (const u of list) {
      if (!u.word) continue;
      const m = u.name ? theirNames : theirCount;
      m.set(u.word, (m.get(u.word) ?? 0) + 1);
      if (!theirGloss.has(u.word) && u.gloss) theirGloss.set(u.word, u.gloss);
      if (!u.name && u.head) {
        const set = headwords.get(u.word) ?? new Set();
        headwords.set(u.word, set);
        set.add(u.head);
      }
    }
  }
  const mergedWithDifferentHeadwords = [...headwords.values()].filter((s) => s.size > 1).length;
  const lineup = {
    oshbWords: 0,
    same: 0,
    respelled: 0,
    noCounterpart: 0,
    writtenForms: 0,
    writtenFormsPlaced: 0,
  };
  const ours = new Map(); // our key -> Map their word -> uses
  const oursAsName = new Map();
  const oursUnplaced = new Map();
  const theirs = new Map(); // their word -> { keys: Map our key -> uses, marked }
  const bump = (map, k, n = 1) => map.set(k, (map.get(k) ?? 0) + n);
  for (const [book, verses] of Object.entries(books)) {
    for (const verse of verses) {
      const units = tahot.get(`${book} ${verse.ch}:${verse.v}`) ?? [];
      const read = verse.words.filter((w) => w.role !== 'k');
      const lined = alignWords(
        read.map((w) => w.cons),
        units.map((u) => u.letters),
      );
      const unitOf = new Map();
      read.forEach((w, i) => {
        lineup.oshbWords++;
        if (lined[i].kind === 'same') lineup.same++;
        else if (lined[i].kind === 'respelled') lineup.respelled++;
        else lineup.noCounterpart++;
        if (lined[i].b >= 0) unitOf.set(w, units[lined[i].b]);
      });
      for (const w of verse.words) {
        if (w.role !== 'k') continue;
        lineup.writtenForms++;
        const twin = verse.words.find(
          (o) => o.spot === w.spot && o.role === 'q' && o.key === w.key,
        );
        if (twin && unitOf.has(twin)) {
          unitOf.set(w, unitOf.get(twin));
          lineup.writtenFormsPlaced++;
        }
      }
      const underlined = new Set();
      for (const mark of bookFiles[book]?.words[`${verse.ch}:${verse.v}`] ?? []) {
        const [letters, k] = mark[5] ?? mark;
        const lemma = mark[2];
        let seen = 0;
        const word = verse.words.find((w) => w.cons === letters && ++seen === k);
        if (word && word.key === lemma) underlined.add(word);
      }
      for (const w of verse.words) {
        const unit = unitOf.get(w);
        const marked = underlined.has(w);
        if (marked) {
          if (!unit?.word) bump(oursUnplaced, w.key);
          else {
            const m = ours.get(w.key) ?? new Map();
            ours.set(w.key, m);
            bump(m, unit.word);
            if (unit.name) bump(oursAsName, w.key);
          }
        }
        // A written form shares its read form's row; count each row once.
        if (unit?.word && !unit.name && w.role !== 'k') {
          const t = theirs.get(unit.word) ?? { keys: new Map(), marked: 0, names: 0 };
          theirs.set(unit.word, t);
          bump(t.keys, w.key);
          if (marked) t.marked++;
          if (skipReason(w) && skipReason(w) !== 'unlettered' && skipReason(w) !== 'no-number')
            t.names++;
        }
      }
    }
  }
  const top = (map) => [...map].sort((a, b) => b[1] - a[1])[0];
  const weRareTheyNot = [];
  const theyCallName = [];
  let placed = 0;
  let agree = 0;
  for (const key of Object.keys(index)) {
    const m = ours.get(key);
    if (!m) continue;
    placed++;
    const [word, uses] = top(m);
    const n = theirCount.get(word) ?? 0;
    const asName = oursAsName.get(key) ?? 0;
    if (asName * 2 > [...m.values()].reduce((a, b) => a + b, 0)) {
      theyCallName.push({
        key,
        meaning: wordMeaning(index[key]),
        ourCount: index[key].c,
        theirWord: word,
        theirMeaning: theirGloss.get(word) ?? '',
      });
    } else if (n > RARE_MAX) {
      weRareTheyNot.push({
        key,
        meaning: wordMeaning(index[key]),
        ourCount: index[key].c,
        theirWord: word,
        theirMeaning: theirGloss.get(word) ?? '',
        theirCount: n,
        usesLinedUp: uses,
      });
    } else {
      agree++;
    }
  }
  weRareTheyNot.sort((a, b) => b.theirCount - a.theirCount);
  const theyRareWeNot = [];
  const byReason = {};
  let theirRare = 0;
  // TAHOT, like OSHB, sometimes leaves the letter off a number that has
  // lettered words (H5892 once, H5892B a thousand times). Such a tag is not a
  // rare word, so it is left out, as the build leaves out ours.
  const letteredNumbers = new Set(
    [...theirCount.keys()].filter((w) => /[A-F]$/.test(w)).map((w) => w.slice(0, -1)),
  );
  let unlettered = 0;
  for (const [word, n] of theirCount) {
    if (n > RARE_MAX) continue;
    if (letteredNumbers.has(word)) {
      unlettered++;
      continue;
    }
    theirRare++;
    const t = theirs.get(word);
    if (t?.marked) continue;
    const ourKey = t ? top(t.keys)[0] : null;
    const e = ourKey ? counts.get(ourKey) : null;
    let reason = 'we-count-more-uses';
    if (!t) reason = 'no-counterpart-in-oshb';
    else if (t.names * 2 > [...t.keys.values()].reduce((a, b) => a + b, 0))
      reason = 'we-treat-it-as-a-name';
    else if (!e || !strongId(ourKey)) reason = 'no-number-in-oshb';
    else if (isAramaicLemma(e) && e.c > rareLimit(e) && e.c <= RARE_MAX)
      reason = 'aramaic-left-off-by-choice';
    else if (isRare(e)) reason = 'rare-here-but-this-use-is-not-marked';
    byReason[reason] = (byReason[reason] ?? 0) + 1;
    theyRareWeNot.push({
      theirWord: word,
      theirMeaning: theirGloss.get(word) ?? '',
      theirCount: n,
      ourKey,
      ourCount: e?.c ?? 0,
      reason,
    });
  }
  theyRareWeNot.sort((a, b) => b.ourCount - a.ourCount);
  return {
    lineup,
    tahotVerses: tahot.size,
    tahotDictionaryWords: theirCount.size,
    tahotWordsMergedFromDifferentHeadwords: mergedWithDifferentHeadwords,
    tahotWordsWithTenUsesOrFewer: theirRare,
    tahotTagsLeftOutForMissingLetter: unlettered,
    listedWordsLinedUp: placed,
    listedWordsNotLinedUp: Object.keys(index).length - placed,
    bothCallItRare: agree,
    weCallItRareTheyDoNot: weRareTheyNot.length,
    weListItTheyCallItAName: theyCallName.length,
    theyCallItRareWeDoNotListIt: theyRareWeNot.length,
    theyCallItRareWeDoNotListItByReason: byReason,
    lists: { weRareTheyNot, theyCallName, theyRareWeNot },
  };
}
