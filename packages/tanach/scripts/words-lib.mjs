/**
 * Shared reading and counting rules for the rare-word list.
 *
 * build-words.mjs uses this to write static/words/, and check-words.mjs uses
 * it to recount and compare. Both read the Open Scriptures Hebrew Bible (OSHB)
 * the same way, so a rule lives in one place. Nothing here touches the disk or
 * the network.
 */

/** A dictionary word is rare when it has this many uses or fewer. */
export const RARE_MAX = 10;

/**
 * Aramaic words are underlined only when they appear this many times or fewer.
 *
 * This is a choice, not a fact about the language. The Tanach has little
 * Aramaic (parts of Daniel and Ezra, one verse in Jeremiah, two words in
 * Genesis), so almost every Aramaic word has ten uses or fewer and the plain
 * rule underlined one word in five in Daniel. Two keeps the words a reader of
 * Aramaic would also call rare.
 */
export const ARAMAIC_RARE_MAX = 2;

export const OSIS_TO_BOOK = {
  Gen: 'Genesis',
  Exod: 'Exodus',
  Lev: 'Leviticus',
  Num: 'Numbers',
  Deut: 'Deuteronomy',
  Josh: 'Joshua',
  Judg: 'Judges',
  '1Sam': 'I Samuel',
  '2Sam': 'II Samuel',
  '1Kgs': 'I Kings',
  '2Kgs': 'II Kings',
  Isa: 'Isaiah',
  Jer: 'Jeremiah',
  Ezek: 'Ezekiel',
  Hos: 'Hosea',
  Joel: 'Joel',
  Amos: 'Amos',
  Obad: 'Obadiah',
  Jonah: 'Jonah',
  Mic: 'Micah',
  Nah: 'Nahum',
  Hab: 'Habakkuk',
  Zeph: 'Zephaniah',
  Hag: 'Haggai',
  Zech: 'Zechariah',
  Mal: 'Malachi',
  Ps: 'Psalms',
  Prov: 'Proverbs',
  Job: 'Job',
  Song: 'Song of Songs',
  Ruth: 'Ruth',
  Lam: 'Lamentations',
  Eccl: 'Ecclesiastes',
  Esth: 'Esther',
  Dan: 'Daniel',
  Ezra: 'Ezra',
  Neh: 'Nehemiah',
  '1Chr': 'I Chronicles',
  '2Chr': 'II Chronicles',
};

/** Letters only: drop vowels, cantillation, maqaf, and the OSHB "/" prefix splits. */
export function consonants(s) {
  return s.replace(/[֑-ׇ־/]/g, '').replace(/[^א-ת]/g, '');
}

export function decode(s) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** The main dictionary form of a word: the last "/" segment, e.g. "b/7225" -> "7225", "1254 a" -> "1254 a". */
export function lemmaOf(lemmaAttr) {
  const segs = lemmaAttr.split('/');
  return segs[segs.length - 1].trim();
}

/** Strong's id ("H1254") for a lemma key ("1254 a"), or null for a bare prefix such as "l". */
export function strongId(key) {
  const m = key.match(/^(\d+)/);
  return m ? `H${m[1]}` : null;
}

function morphSegments(morph) {
  return morph.replace(/^[HA]/, '').split('/');
}

/** True when any part of the grammar code is a proper noun (Np). */
export function isProperName(morph) {
  return morphSegments(morph).some((seg) => seg.startsWith('Np'));
}

/** True when any part of the grammar code is a "people of a place" word (Ng): Agagite, Abiezrite. */
export function isGentilic(morph) {
  return morphSegments(morph).some((seg) => seg.startsWith('Ng'));
}

/** OSHB marks every word of a multi-word name except the last with a "+": "1008+" is the Beth of Bethel. */
export function isNamePartKey(key) {
  return key.endsWith('+');
}

/** OSHB grammar codes start with the language: H for Hebrew, A for Aramaic. */
export function isAramaic(morph) {
  return morph.startsWith('A');
}

/** True when the grammar code says name: a proper noun or a people-of-a-place word. */
export function isNameMorph(morph) {
  return isProperName(morph) || isGentilic(morph);
}

/** LexicalIndex part-of-speech codes for names: proper noun, people-of-a-place noun or adjective. */
const NAME_POS = /^(Np|Ng|Ag)/;

/**
 * Decide, for every word of every book, whether it counts toward its
 * dictionary word's total. Sets `skip` on each word: null when it counts, or
 * the reason it does not.
 *
 *   no-number          a bare prefix or particle with no Strong's number
 *   name-part          the key ends in "+": a first word of a multi-word name
 *   proper-name        the grammar code says proper noun (Np)
 *   people-of-a-place  the grammar code says Ng (Agagite, Abiezrite)
 *   name-tail          the last word of a multi-word name. OSHB tags the Arba
 *                      of Kiriath-Arba as the number four; the "+" on the word
 *                      before it says both belong to one name.
 *   dictionary-name    the dictionaries file the word as a name, though OSHB
 *                      tagged this use as an ordinary word (Baca, Bether). Both
 *                      dictionaries must say so: LexicalIndex by its part of
 *                      speech and Strong's by its name mark. LexicalIndex alone
 *                      is wrong now and then (it files the preposition
 *                      "opposite" as a name). For a key with a letter only
 *                      LexicalIndex can say, because Strong's has one entry for
 *                      the whole number.
 *   unlettered         the number carries a letter everywhere else ("5869 a",
 *                      "5869 b") and none here, so we cannot tell which of the
 *                      words it is
 *
 * This needs every book at once (the last rule) and the dictionaries (the one
 * before it), which is why it is a pass of its own. Call it once after
 * parseOshbBook; the counting functions refuse books that have not had it.
 * `lexIndex` is parseLexicalIndex's result and `strong` parseStrongLexicon's.
 */
export function annotateBooks(books, lexIndex, strong) {
  const filedAsName = (key) =>
    NAME_POS.test(lexIndex?.byKey.get(key)?.pos ?? '') &&
    (hasLetter(key) || strong?.get(strongId(key))?.name === true);
  const lettered = new Set();
  for (const verses of Object.values(books)) {
    for (const verse of verses) {
      for (const w of verse.words) {
        const m = w.key.match(/^(\d+) [a-z]$/);
        if (m) lettered.add(m[1]);
      }
    }
  }
  for (const verses of Object.values(books)) {
    for (const verse of verses) {
      const ws = verse.words;
      for (let i = 0; i < ws.length; i++) {
        const w = ws[i];
        w.skip = null;
        if (!strongId(w.key)) w.skip = 'no-number';
        else if (isNamePartKey(w.key)) w.skip = 'name-part';
        else if (isProperName(w.morph)) w.skip = 'proper-name';
        else if (isGentilic(w.morph)) w.skip = 'people-of-a-place';
        else if (closesName(ws, i)) w.skip = 'name-tail';
        else if (filedAsName(w.key)) w.skip = 'dictionary-name';
        else if (lettered.has(w.key)) w.skip = 'unlettered';
      }
    }
  }
  return books;
}

/** True when word i directly follows "+" words of its own number and one of them is tagged as a name. */
function closesName(ws, i) {
  let named = false;
  let j = i - 1;
  while (j >= 0 && ws[j].key === `${ws[i].key}+` && ws[j].role === ws[i].role) {
    named ||= isNameMorph(ws[j].morph);
    j--;
  }
  return named;
}

/** Why a use is left out of the counts, or null when it counts. Needs annotateBooks first. */
export function skipReason(word) {
  if (word.skip === undefined) throw new Error('annotateBooks must run before counting');
  return word.skip;
}

const TOKEN = /<w ([^>]*)>([^<]*)<\/w>|<note([^>]*)>([\s\S]*?)<\/note>/g;
const WORD = /<w ([^>]*)>([^<]*)<\/w>/g;

function readWord(attrs, text, role) {
  const lemma = attrs.match(/lemma="([^"]*)"/)?.[1] ?? '';
  const morph = attrs.match(/morph="([^"]*)"/)?.[1] ?? '';
  const decoded = decode(text);
  return { key: lemmaOf(lemma), lemma, morph, text: decoded, cons: consonants(decoded), role };
}

/**
 * Read one OSHB book into verses of words.
 *
 * Where the text has a written form (ketiv) and a read form (qere), OSHB holds
 * the ketiv as <w type="x-ketiv"> and the qere inside the <note type="variant">
 * that follows it. Both are words of the same spot in the text, so each word
 * carries:
 *   role  'main' (ordinary word), 'k' (written form) or 'q' (read form)
 *   spot  a number shared by a written form and its read form
 *   n     its place among all <w> of the verse, in file order (0-based)
 */
export function parseOshbBook(xml) {
  const verses = [];
  for (const vm of xml.matchAll(/<verse osisID="([^"]+)">([\s\S]*?)<\/verse>/g)) {
    const [, id, body] = vm;
    const [, ch, v] = id.split('.');
    const words = [];
    let spot = 0;
    let openKetiv = false;
    const push = (w, s) => {
      w.spot = s;
      w.n = words.length;
      words.push(w);
    };
    for (const m of body.matchAll(TOKEN)) {
      if (m[1] !== undefined) {
        const isKetiv = /type="x-ketiv"/.test(m[1]);
        if (isKetiv) {
          if (!openKetiv) {
            spot++;
            openKetiv = true;
          }
          push(readWord(m[1], m[2], 'k'), spot);
        } else {
          // A written form with no note after it still closes here.
          openKetiv = false;
          spot++;
          push(readWord(m[1], m[2], 'main'), spot);
        }
      } else if (/type="variant"/.test(m[3]) && /x-qere/.test(m[4])) {
        // The read form belongs to the written run just before it. A read form
        // with nothing written (qere without ketiv) is a spot of its own.
        if (!openKetiv) spot++;
        openKetiv = false;
        for (const qm of m[4].matchAll(WORD)) push(readWord(qm[1], qm[2], 'q'), spot);
      }
    }
    verses.push({ ch: Number(ch), v: Number(v), words });
  }
  return verses;
}

/**
 * The reader's text (Sefaria) numbers three stretches differently from OSHB.
 * In both tellings of the Ten Commandments it keeps "do not murder, do not
 * commit adultery, do not steal, do not bear false witness" as one verse where
 * OSHB has four, and it has no Numbers 25:19 (those three words open 26:1).
 * Returns [chapter, verse] as the reader numbers it.
 */
export function readerVerseOf(book, ch, v) {
  if (book === 'Exodus' && ch === 20 && v >= 13) return [20, v <= 16 ? 13 : v - 3];
  if (book === 'Deuteronomy' && ch === 5 && v >= 17) return [5, v <= 20 ? 17 : v - 3];
  if (book === 'Numbers' && ch === 25 && v === 19) return [26, 1];
  return [ch, v];
}

/**
 * Renumber a book's verses the way the reader numbers them, joining OSHB
 * verses that the reader shows as one. Marks and places are filed under these
 * numbers, so an underline and a "see also" link reach the right verse.
 */
export function renumberForReader(book, verses) {
  const out = [];
  let last = null;
  for (const verse of verses) {
    const [ch, v] = readerVerseOf(book, verse.ch, verse.v);
    if (last && last.ch === ch && last.v === v) {
      const shift = last.words.reduce((max, w) => Math.max(max, w.spot), 0);
      for (const w of verse.words) {
        w.spot += shift;
        w.n = last.words.length;
        last.words.push(w);
      }
    } else {
      last = { ch, v, words: verse.words };
      out.push(last);
    }
  }
  return out;
}

/**
 * Group a verse's words by spot and say how many uses each spot gives a key.
 *
 * An ordinary word is one use. In a written/read pair the same dictionary word
 * on both sides is one use, not two, and two different dictionary words are
 * one use each. With two-word pairs the rule is "the larger of the two sides":
 * written [he, she] against read [she, he] is two uses of the pronoun.
 *
 * `keyOf(word)` returns the thing to count (or null to skip the word).
 * Returns a Map from that key to its uses in the verse.
 */
export function usesInVerse(words, keyOf) {
  const total = new Map();
  let i = 0;
  while (i < words.length) {
    let j = i;
    while (j < words.length && words[j].spot === words[i].spot) j++;
    const sides = { main: new Map(), k: new Map(), q: new Map() };
    for (const w of words.slice(i, j)) {
      const key = keyOf(w);
      if (key === null || key === undefined) continue;
      sides[w.role].set(key, (sides[w.role].get(key) ?? 0) + 1);
    }
    for (const key of new Set([...sides.main.keys(), ...sides.k.keys(), ...sides.q.keys()])) {
      const n = (sides.main.get(key) ?? 0) + Math.max(sides.k.get(key) ?? 0, sides.q.get(key) ?? 0);
      total.set(key, (total.get(key) ?? 0) + n);
    }
    i = j;
  }
  return total;
}

/**
 * Count every dictionary word over the whole Tanach.
 *
 * `books` is { 'Genesis': verses, ... } from parseOshbBook, in canon order.
 * Names do not count (see skipReason), and a written/read pair counts once.
 * Returns a Map from lemma key to:
 *   c        uses
 *   o        the place of each use, "Genesis 27:36", one entry per use
 *   names    uses left out because they are names
 *   aramaic  how many of the counted word-forms are tagged Aramaic
 *   hebrew   how many are tagged Hebrew
 */
export function countLemmas(books) {
  const out = new Map();
  const entry = (key) => {
    let e = out.get(key);
    if (!e) {
      e = { c: 0, o: [], names: 0, aramaic: 0, hebrew: 0 };
      out.set(key, e);
    }
    return e;
  };
  for (const [name, verses] of Object.entries(books)) {
    for (const verse of verses) {
      const uses = usesInVerse(verse.words, (w) => (skipReason(w) ? null : w.key));
      for (const [key, n] of uses) {
        const e = entry(key);
        e.c += n;
        for (let i = 0; i < n; i++) e.o.push(`${name} ${verse.ch}:${verse.v}`);
      }
      const names = usesInVerse(verse.words, (w) => (NAME_SKIPS.has(skipReason(w)) ? w.key : null));
      for (const [key, n] of names) entry(key).names += n;
      for (const w of verse.words) {
        if (skipReason(w)) continue;
        const e = entry(w.key);
        if (isAramaic(w.morph)) e.aramaic++;
        else e.hebrew++;
      }
    }
  }
  return out;
}

/** The skip reasons that mean "this use is a name". */
const NAME_SKIPS = new Set(['proper-name', 'people-of-a-place', 'name-tail', 'dictionary-name']);

/** Uses of each exact spelling of each dictionary word, by the same rules as countLemmas. */
export function countSpellings(books) {
  const out = new Map();
  for (const verses of Object.values(books)) {
    for (const verse of verses) {
      const uses = usesInVerse(verse.words, (w) => (skipReason(w) ? null : `${w.key}|${w.cons}`));
      for (const [key, n] of uses) out.set(key, (out.get(key) ?? 0) + n);
    }
  }
  return out;
}

/**
 * A dictionary word is treated as Aramaic when at least as many of its counted
 * uses are tagged Aramaic as Hebrew. Strong's gives Aramaic words their own
 * numbers, so the two rarely mix.
 */
export function isAramaicLemma(entry) {
  return entry.aramaic > 0 && entry.aramaic >= entry.hebrew;
}

/** The most uses a word may have and still be underlined. */
export function rareLimit(entry) {
  return isAramaicLemma(entry) ? ARAMAIC_RARE_MAX : RARE_MAX;
}

/**
 * True for a word that is a name most of the time and common as one. Sheol is
 * tagged as a proper noun 64 times and as an ordinary noun twice; calling it
 * "twice in the whole Tanach" would be wrong, so it is left off the list.
 */
export function isMostlyName(entry) {
  return entry.names > entry.c && entry.c + entry.names > rareLimit(entry);
}

export function isRare(entry) {
  return entry.c >= 1 && entry.c <= rareLimit(entry) && !isMostlyName(entry);
}

/**
 * HebrewStrong.xml: Strong's id -> { h, g, defs, name }.
 *   h     Hebrew spelling, with vowels
 *   g     short meaning (Strong's, 1890)
 *   defs  how many <def> pieces the entry's meaning has
 *   name  true when Strong's marks the entry as a proper name
 *
 * Strong's writes a meaning as a sentence with the key words tagged:
 * "to <def>be</def> (or <def>become</def>) <def>white</def>; to <def>make
 * bricks</def>". We keep only the first tagged piece, so that entry gives
 * "be". `defs` lets the check count how often that cut loses something.
 */
export function parseStrongLexicon(xml) {
  const out = new Map();
  for (const m of xml.matchAll(/<entry id="(H\d+)">([\s\S]*?)<\/entry>/g)) {
    const [, id, body] = m;
    const heb = body.match(/<w ([^>]*)>([^<]+)<\/w>/);
    const def = body.match(/<def>([^<]+)<\/def>/);
    const usage = body.match(/<usage>([^<]+)<\/usage>/);
    out.set(id, {
      h: heb ? decode(heb[2]) : '',
      g: decode((def ? def[1] : usage ? usage[1] : '').trim()),
      defs: (body.match(/<def>/g) ?? []).length,
      name: /xml:lang="x-pn"/.test(heb?.[1] ?? ''),
    });
  }
  return out;
}

/** True for a key with a letter suffix ("3724 b"): Strong's gave one number to two or more words and OSHB split them. */
export function hasLetter(key) {
  return / [a-z]$/.test(key);
}

/**
 * The meanings to store for a rare word: { g, s?, m? }.
 *   s  Strong's meaning for the number
 *   m  LexicalIndex meaning for the exact key
 *   g  the one the popup shows: `m` when there is one, otherwise `s`
 *
 * Two reasons for preferring LexicalIndex. Strong's has one entry per number,
 * so "3724 a" (ransom) and "3724 b" (pitch) both got "cover"; LexicalIndex has
 * an entry per letter. And in a reader benchmark (December 2026, 141 rare
 * words read alone by two models) the Strong's meaning was judged right for
 * about a third of the words and wrong for about a fifth, the LexicalIndex
 * meaning right for about three in five and wrong for two or three in a
 * hundred. Strong's stays in `s` as the fallback and for comparison.
 */
export function chooseMeaning(strongEntry, lexEntry) {
  const s = strongEntry?.g ?? '';
  const m = lexEntry?.m ?? '';
  const out = { g: m || s };
  if (s) out.s = s;
  if (m) out.m = m;
  return out;
}

/**
 * LexicalIndex marks the stressed syllable of a heading with an accent
 * (כֹּ֫פֶר). That is dictionary notation, not part of the word, so it is
 * dropped. Letters and vowels are kept.
 */
export function plainHeading(hebrew) {
  return hebrew.replace(/[\u0591-\u05AF]/g, '');
}

/** A vowel point, a dagesh or a shuruk dot: any sign that a heading is more than bare letters. */
const POINTED = /[\u05B0-\u05BC\u05C7]/;

/**
 * The Hebrew heading for a rare word: the LexicalIndex spelling for the exact
 * key when there is one, otherwise Strong's spelling for the number.
 *
 * The heading must be the same word as the meaning and the count. Strong's has
 * one heading per number, so "859 b" (the old feminine "you", אתי, seven uses)
 * was headed by the masculine אַתָּה of the number 859.
 *
 * For a handful of words LexicalIndex gives bare letters with no vowels
 * (אבדה for אֲבַדֹּה). Strong's vowelled heading is used there when it is safe:
 * the key has no letter, so Strong's entry is for this very word, or the two
 * headings have the same letters.
 */
export function chooseHeading(key, strongEntry, lexEntry) {
  const own = plainHeading(lexEntry?.h ?? '');
  const byNumber = strongEntry?.h ?? '';
  if (!own || !byNumber || POINTED.test(own)) return own || byNumber;
  return !hasLetter(key) || consonants(own) === consonants(byNumber) ? byNumber : own;
}

/**
 * LexicalIndex.xml: the newer index that joins Strong's numbers to
 * Brown-Driver-Briggs. One entry per dictionary word, keyed here the way OSHB
 * keys a word: Strong's number plus the letter suffix ("7363 b").
 *
 * Each entry gives a short meaning, a part of speech, and its place in a root
 * family: a root entry lists its members, a member names its root entry.
 * Returns:
 *   byKey   Map lemma key -> { id, h, m (meaning), pos, family }
 *   roots   Map family id -> root letters ("רחף")
 * `family` is the id of the root entry the word belongs to, or null.
 */
export function parseLexicalIndex(xml) {
  const entries = new Map();
  for (const m of xml.matchAll(/<entry id="([^"]+)">([\s\S]*?)<\/entry>/g)) {
    const [, id, body] = m;
    const xref = body.match(/<xref ([^>]*)\/>/)?.[1] ?? '';
    const etym = body.match(/<etym([^>]*?)(?:\/>|>([^<]*)<\/etym>)/);
    entries.set(id, {
      id,
      h: decode(body.match(/<w [^>]*>([^<]+)<\/w>/)?.[1] ?? ''),
      m: decode((body.match(/<def>([^<]*)<\/def>/)?.[1] ?? '').trim()),
      pos: body.match(/<pos>([^<]*)<\/pos>/)?.[1] ?? '',
      strong: xref.match(/strong="([^"]*)"/)?.[1] ?? '',
      aug: xref.match(/aug="([^"]*)"/)?.[1] ?? '',
      etymType: etym?.[1].match(/type="([^"]*)"/)?.[1] ?? '',
      root: etym?.[1].match(/root="([^"]*)"/)?.[1] ?? '',
      parent: (etym?.[2] ?? '').trim(),
    });
  }
  const roots = new Map();
  const familyOf = (e) => {
    // A member names its root entry; follow at most a few links in case a
    // member points at another member.
    let cur = e;
    for (let hops = 0; cur && hops < 5; hops++) {
      if (cur.etymType === 'main') return cur.root ? cur : null;
      if (cur.etymType !== 'sub') return null;
      cur = entries.get(cur.parent.split(/[,\s]+/)[0]);
    }
    return null;
  };
  const byKey = new Map();
  for (const e of entries.values()) {
    if (!e.strong) continue;
    const fam = familyOf(e);
    if (fam) roots.set(fam.id, fam.root);
    const key = e.aug ? `${e.strong} ${e.aug}` : e.strong;
    // The first entry for a key wins; the index lists a few numbers twice.
    if (!byKey.has(key)) {
      byKey.set(key, { id: e.id, h: e.h, m: e.m, pos: e.pos, family: fam ? fam.id : null });
    }
  }
  return { byKey, roots };
}

/** Total counted uses of every word in each root family: Map family id -> uses. */
export function countRoots(counts, lexIndex) {
  const out = new Map();
  for (const [key, e] of counts) {
    const fam = lexIndex.byKey.get(key)?.family;
    if (fam) out.set(fam, (out.get(fam) ?? 0) + e.c);
  }
  return out;
}

/**
 * Build the files the reader loads.
 *
 * Returns { index, bookFiles, stats }:
 *   index      { [lemma key]: { h, g, c, o, s?, m?, r?, rc?, a? } } for every rare word
 *   bookFiles  { [book]: { book, words: { 'ch:v': marks } } }
 * A mark is [letters, which occurrence of those letters in the verse, lemma
 * key, uses of this spelling] plus 'k' or 'q' as a fifth element when the word
 * is a written or a read form.
 */
export function buildConcordance({ books, strong, lexIndex }) {
  const counts = countLemmas(books);
  const spellings = countSpellings(books);
  const rootCounts = lexIndex ? countRoots(counts, lexIndex) : new Map();
  const index = {};
  const bookFiles = {};
  const stats = { words: 0, marks: 0, noGloss: 0, aramaicWords: 0 };
  for (const [key, e] of counts) {
    if (!isRare(e)) continue;
    const s = strong.get(strongId(key));
    const li = lexIndex?.byKey.get(key);
    const meaning = chooseMeaning(s, li);
    if (!meaning.g) stats.noGloss++;
    const row = { h: chooseHeading(key, s, li), g: meaning.g, c: e.c, o: e.o };
    if (meaning.s) row.s = meaning.s;
    if (meaning.m) row.m = meaning.m;
    if (li?.family) {
      row.r = lexIndex.roots.get(li.family);
      row.rc = rootCounts.get(li.family) ?? e.c;
    }
    if (isAramaicLemma(e)) {
      row.a = 1;
      stats.aramaicWords++;
    }
    index[key] = row;
  }
  for (const [name, verses] of Object.entries(books)) {
    const words = {};
    for (const verse of verses) {
      const seen = new Map();
      const list = [];
      for (const w of verse.words) {
        stats.words++;
        // k = which occurrence of this letter-string in the verse (1st, 2nd...),
        // over every word of the verse, written and read forms included, because
        // the reader's text shows both.
        const k = (seen.get(w.cons) ?? 0) + 1;
        seen.set(w.cons, k);
        if (!index[w.key] || skipReason(w)) continue;
        const mark = [w.cons, k, w.key, spellings.get(`${w.key}|${w.cons}`) ?? 1];
        if (w.role !== 'main') mark.push(w.role);
        list.push(mark);
        stats.marks++;
      }
      if (list.length) words[`${verse.ch}:${verse.v}`] = list;
    }
    bookFiles[name] = { book: name, words };
  }
  return { index, bookFiles, stats, counts };
}
