/**
 * Align Sefaria-segmented Hebrew against the rendered HebrewBooks daf by
 * walking .daf-word spans and tagging each with `data-seg="<idx>"`.
 *
 * Differences from the naïve first version:
 *   - Uses `normalizeHebrew` from the existing alignment module, which
 *     correctly strips Hebrew gereshim (U+05F3/U+05F4) and normalizes final
 *     letters — two real mismatches the first version missed (e.g. `גמ׳`
 *     vs `גמ'`, `״וּבָא הַשֶּׁמֶשׁ״`).
 *   - Uses `wordsMatchFuzzy` for fuzzy per-word equality (handles minor
 *     orthographic drift between Sefaria and HebrewBooks).
 *   - Pre-strips HTML so `<big><strong>מֵאֵימָתַי</strong></big>` doesn't leak
 *     tag-letter noise into the word stream.
 *   - Expands common Talmudic abbreviations on the HebrewBooks side: `ר' →
 *     רבי` (1→1), `ר"י → רבי יהודה`, `א"ר → אמר רבי`, `ת"ר → תנו רבנן`,
 *     `ת"ש → תא שמע`, `קמ"ל → קא משמע לן`, `אע"פ → אף על פי` (1→N).
 *   - When a segment's opening probe doesn't match at the current scan
 *     position, we scan forward word-by-word to re-sync; the alignment is
 *     tolerant of gaps on either side.
 */

import { extractTalmudContent, normalizeHebrew, wordsMatchFuzzy } from '../lib/sefref/alignment';

import { sourceBreaks } from './readingBoundaries';

export interface SegmentStats {
  totalSegments: number;
  alignedSegments: number;
  totalWords: number;
  alignedWords: number;
  /** Segments (by Sefaria index) that have words but could not be placed on the
   *  printed page. They get no `data-seg`, so nothing anchored to them can paint. */
  unalignedSegments: number[];
}

/**
 * Return N if the HebrewBooks word at position `i` is an abbreviation whose
 * expansion matches the next N words in `sefWords` starting at `sj`.
 * Returns 0 if no abbreviation pattern matches.
 *
 * `hbRaw` should be the RAW HebrewBooks word (pre-normalization) so we can
 * detect the abbreviation punctuation (geresh / gershayim / ASCII quotes).
 */
export function abbreviationMatches(hbRaw: string, sefWords: string[], sj: number): number {
  // Strip nikkud/cantillation but KEEP punctuation so we can see the ' / ׳ / " / ״ markers.
  // A trailing colon/period ("וחכ"א:") is sentence punctuation, not part of the
  // abbreviation, so drop it before matching.
  const s = hbRaw
    .replace(/[֑-ׇ]/g, '')
    .trim()
    .replace(/[:.,;?!]+$/, '');
  const eq = (a: string, b: string): boolean => normalizeHebrew(a) === normalizeHebrew(b);
  const startsWith = (word: string, prefix: string): boolean =>
    normalizeHebrew(word).startsWith(normalizeHebrew(prefix));

  // ר' / ר׳  →  רבי  (1 Sefaria word)
  if (/^ר[׳'׳]$/.test(s)) {
    return sj < sefWords.length && eq(sefWords[sj], 'רבי') ? 1 : 0;
  }

  // ר"X / ר״X  →  רבי X  (2 Sefaria words; X is the next expanded letter/name)
  let m = s.match(/^ר[״"״](.+)$/);
  if (m) {
    if (sj + 1 < sefWords.length && eq(sefWords[sj], 'רבי') && startsWith(sefWords[sj + 1], m[1]))
      return 2;
    return 0;
  }

  // א"ר → אמר רב / אמר רבי, as written in the corresponding source.
  if (/^א[״"״]ר$/.test(s)) {
    if (
      sj + 1 < sefWords.length &&
      eq(sefWords[sj], 'אמר') &&
      (eq(sefWords[sj + 1], 'רבי') || eq(sefWords[sj + 1], 'רב'))
    )
      return 2;
    return 0;
  }

  // וא"ר  →  ואמר רבי
  if (/^וא[״"״]ר$/.test(s)) {
    if (sj + 1 < sefWords.length && eq(sefWords[sj], 'ואמר') && eq(sefWords[sj + 1], 'רבי'))
      return 2;
    return 0;
  }

  // מדא"ר → מדאמר רבי (Chullin 57a). The prefix belongs to אמר;
  // the generic acronym matcher cannot consume its three initial letters.
  if (/^מדא[״"]ר$/.test(s)) {
    return sj + 1 < sefWords.length && eq(sefWords[sj], 'מדאמר') && eq(sefWords[sj + 1], 'רבי')
      ? 2
      : 0;
  }

  // חכ"א → חכמים אומרים  ;  וחכ"א → וחכמים אומרים  ("(and) the Sages say").
  // Needs an explicit rule: the generic acronym matcher caps each Sefaria word
  // at 2 acronym letters, but חכמים supplies 3 (ח,כ,_ → חכ plus the leading ו),
  // so it can't split חכא/וחכא on its own. Very common in Mishna/baraita.
  m = s.match(/^(ו?)חכ[״"״]א$/);
  if (m) {
    const first = m[1] ? 'וחכמים' : 'חכמים';
    if (sj + 1 < sefWords.length && eq(sefWords[sj], first) && eq(sefWords[sj + 1], 'אומרים'))
      return 2;
    return 0;
  }

  // בא"י  →  ברוך אתה ה׳  (3 Sefaria words; the closing of a blessing)
  if (/^בא[״"״]י$/.test(s)) {
    if (
      sj + 2 < sefWords.length &&
      eq(sefWords[sj], 'ברוך') &&
      eq(sefWords[sj + 1], 'אתה') &&
      eq(sefWords[sj + 2], 'ה')
    )
      return 3;
    return 0;
  }

  // ת"ר  →  תנו רבנן
  if (/^ת[״"״]ר$/.test(s)) {
    if (sj + 1 < sefWords.length && eq(sefWords[sj], 'תנו') && eq(sefWords[sj + 1], 'רבנן'))
      return 2;
    return 0;
  }

  // ת"ש  →  תא שמע
  if (/^ת[״"״]ש$/.test(s)) {
    if (sj + 1 < sefWords.length && eq(sefWords[sj], 'תא') && eq(sefWords[sj + 1], 'שמע')) return 2;
    return 0;
  }

  // ק"ו  →  קל וחומר
  if (/^ק[״"״]ו$/.test(s)) {
    if (sj + 1 < sefWords.length && eq(sefWords[sj], 'קל') && eq(sefWords[sj + 1], 'וחומר'))
      return 2;
    return 0;
  }

  // ק"ש  →  קריאת שמע
  if (/^ק[״"״]ש$/.test(s)) {
    if (sj + 1 < sefWords.length && eq(sefWords[sj], 'קריאת') && eq(sefWords[sj + 1], 'שמע'))
      return 2;
    return 0;
  }

  // ד"א  →  דבר אחר
  if (/^ד[״"״]א$/.test(s)) {
    if (sj + 1 < sefWords.length && eq(sefWords[sj], 'דבר') && eq(sefWords[sj + 1], 'אחר'))
      return 2;
    return 0;
  }

  // ב"ד  →  בית דין
  if (/^ב[״"״]ד$/.test(s)) {
    if (sj + 1 < sefWords.length && eq(sefWords[sj], 'בית') && eq(sefWords[sj + 1], 'דין'))
      return 2;
    return 0;
  }

  // ב"ה  →  בית הלל  (in context — also "blessed is He" but rare as a standalone word)
  if (/^ב[״"״]ה$/.test(s)) {
    if (sj + 1 < sefWords.length && eq(sefWords[sj], 'בית') && eq(sefWords[sj + 1], 'הלל'))
      return 2;
    return 0;
  }

  // ב"ש  →  בית שמאי
  if (/^ב[״"״]ש$/.test(s)) {
    if (sj + 1 < sefWords.length && eq(sefWords[sj], 'בית') && eq(sefWords[sj + 1], 'שמאי'))
      return 2;
    return 0;
  }

  // מ"מ  →  מכל מקום
  if (/^מ[״"״]מ$/.test(s)) {
    if (sj + 1 < sefWords.length && eq(sefWords[sj], 'מכל') && eq(sefWords[sj + 1], 'מקום'))
      return 2;
    return 0;
  }

  // קמ"ל  →  קא משמע לן  (3)
  if (/^קמ[״"״]ל$/.test(s)) {
    if (
      sj + 2 < sefWords.length &&
      eq(sefWords[sj], 'קא') &&
      eq(sefWords[sj + 1], 'משמע') &&
      eq(sefWords[sj + 2], 'לן')
    )
      return 3;
    return 0;
  }

  // הקב"ה  →  הקדוש ברוך הוא (3)
  if (/^הקב[״"״]ה$/.test(s)) {
    if (
      sj + 2 < sefWords.length &&
      eq(sefWords[sj], 'הקדוש') &&
      eq(sefWords[sj + 1], 'ברוך') &&
      eq(sefWords[sj + 2], 'הוא')
    )
      return 3;
    return 0;
  }

  // אע"פ  →  אף על פי  (3)
  if (/^אע[״"״]פ$/.test(s)) {
    if (
      sj + 2 < sefWords.length &&
      eq(sefWords[sj], 'אף') &&
      eq(sefWords[sj + 1], 'על') &&
      eq(sefWords[sj + 2], 'פי')
    )
      return 3;
    return 0;
  }

  // ואע"ג  →  ואף על גב  (3)
  if (/^ואע[״"״]ג$/.test(s)) {
    if (
      sj + 2 < sefWords.length &&
      eq(sefWords[sj], 'ואף') &&
      eq(sefWords[sj + 1], 'על') &&
      eq(sefWords[sj + 2], 'גב')
    )
      return 3;
    return 0;
  }

  // רשב"י  →  רבי שמעון בן יוחאי  (4)
  if (/^רשב[״"״]י$/.test(s)) {
    if (
      sj + 3 < sefWords.length &&
      eq(sefWords[sj], 'רבי') &&
      eq(sefWords[sj + 1], 'שמעון') &&
      eq(sefWords[sj + 2], 'בן') &&
      eq(sefWords[sj + 3], 'יוחאי')
    )
      return 4;
    return 0;
  }

  // רשב"ל  →  רבי שמעון בן לקיש  (4)
  if (/^רשב[״"״]ל$/.test(s)) {
    if (
      sj + 3 < sefWords.length &&
      eq(sefWords[sj], 'רבי') &&
      eq(sefWords[sj + 1], 'שמעון') &&
      eq(sefWords[sj + 2], 'בן') &&
      eq(sefWords[sj + 3], 'לקיש')
    )
      return 4;
    return 0;
  }

  // גמ׳ / גמ'  →  גמרא (1; Sefaria often wraps this as גְּמָ׳ which normalizes to גמ,
  // but some editions use גמרא in full — match either).
  if (/^גמ[׳'׳]$/.test(s)) {
    if (sj < sefWords.length) {
      const n = normalizeHebrew(sefWords[sj]);
      if (n === 'גמ' || n === 'גמרא') return 1;
    }
    return 0;
  }

  // מתני׳ / מתני'  →  מתניתין (1)
  if (/^מתני[׳'׳]$/.test(s)) {
    if (sj < sefWords.length) {
      const n = normalizeHebrew(sefWords[sj]);
      if (n === 'מתני' || n === 'מתניתין') return 1;
    }
    return 0;
  }

  // Gematria numerals: a single Hebrew letter + geresh marks a small number
  // (ב׳ → two, ג׳ → three, … י׳ → ten, כ׳ → twenty, ק׳ → hundred). HebrewBooks
  // writes them this way; Sefaria spells them out, and the spelling varies by
  // gender and construct state (שְׁתֵּי / שְׁנַיִם, שָׁלֹשׁ / שְׁלֹשָׁה / שְׁלֹשֶׁת).
  // Match conditionally on the next Sefaria word so a non-numeric letter+geresh
  // token (e.g. a chapter/verse reference) just falls through to the acronym
  // matcher and isn't forced into a bogus number. Restricted to ONE letter:
  // teens (י״ב, ט״ו) are two-letter tokens that spell out to two words, which
  // this 1→1 rule deliberately doesn't handle.
  const bare = s.replace(/[^א-ת]/g, '');
  if (bare.length === 1 && /[׳'״"]/.test(s)) {
    const forms = NUMBER_WORDS[GEMATRIA[bare] ?? -1];
    if (forms && sj < sefWords.length) {
      const n = normalizeHebrew(sefWords[sj]);
      if (forms.some((f) => normalizeHebrew(f) === n)) return 1;
    }
  }

  // --- Generic fallback: first-letter acronym matcher --------------------
  // Most rabbinic abbreviations are letter-acronyms where each Sefaria word
  // contributes 1 or 2 consecutive letters to the abbreviation (2 when the
  // word has a prefix like הקדוש, ואיבעית, וכי that consumes the article
  // letter and the first root letter). Backtrack to find any valid split.
  return genericAcronymMatch(hbRaw, sefWords, sj);
}

const FINAL_MAP: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };

// Hebrew letter → gematria value (regular letters only; final forms never
// stand alone as a numeral).
const GEMATRIA: Record<string, number> = {
  א: 1,
  ב: 2,
  ג: 3,
  ד: 4,
  ה: 5,
  ו: 6,
  ז: 7,
  ח: 8,
  ט: 9,
  י: 10,
  כ: 20,
  ל: 30,
  מ: 40,
  נ: 50,
  ס: 60,
  ע: 70,
  פ: 80,
  צ: 90,
  ק: 100,
  ר: 200,
  ש: 300,
  ת: 400,
};

// Gematria value → accepted spelled-out cardinal forms (any gender, absolute
// or construct). Compared after normalizeHebrew on both sides, so plain
// consonantal spellings suffice. Only single-word numbers appear here, matching
// the single-letter restriction in the rule above.
const NUMBER_WORDS: Record<number, string[]> = {
  1: ['אחד', 'אחת'],
  2: ['שנים', 'שתים', 'שני', 'שתי', 'שניים', 'שתיים'],
  3: ['שלש', 'שלשה', 'שלוש', 'שלושה', 'שלשת', 'שלושת'],
  4: ['ארבע', 'ארבעה', 'ארבעת'],
  5: ['חמש', 'חמשה', 'חמישה', 'חמשת'],
  6: ['שש', 'ששה', 'שישה', 'ששת'],
  7: ['שבע', 'שבעה', 'שבעת'],
  8: ['שמנה', 'שמונה', 'שמנת', 'שמונת'],
  9: ['תשע', 'תשעה', 'תשעת'],
  10: ['עשר', 'עשרה', 'עשרת'],
  20: ['עשרים'],
  30: ['שלשים', 'שלושים'],
  40: ['ארבעים'],
  50: ['חמשים', 'חמישים'],
  60: ['ששים', 'שישים'],
  70: ['שבעים'],
  80: ['שמנים', 'שמונים'],
  90: ['תשעים'],
  100: ['מאה'],
  200: ['מאתים', 'מאתיים'],
};

function genericAcronymMatch(hbRaw: string, sefWords: string[], sj: number): number {
  // Must contain a gershayim-style separator — that's the marker that this
  // Hebrew token is an abbreviation. Single-apostrophe single-word
  // abbreviations (`שנא'` → `שנאמר`) are caught by `wordsMatchFuzzy`'s
  // substring rule, not here.
  if (!/[״"]/.test(hbRaw)) return 0;

  let letters = hbRaw.replace(/[֑-ׇ]/g, '').replace(/[^א-ת]/g, '');
  letters = letters.replace(/[ךםןףץ]/g, (m) => FINAL_MAP[m] ?? m);
  if (letters.length < 2 || letters.length > 6) return 0;

  const MAX_WORDS = 4;
  const words: string[] = [];
  for (let k = 0; k < MAX_WORDS && sj + k < sefWords.length; k++) {
    words.push(normalizeHebrew(sefWords[sj + k]));
  }

  const consume = (rem: string, wIdx: number): number => {
    if (rem === '') return wIdx;
    if (wIdx >= words.length) return 0;
    const w = words[wIdx];
    if (!w) return 0;
    // 1-letter consumption (common case)
    if (w[0] === rem[0]) {
      const r = consume(rem.slice(1), wIdx + 1);
      if (r > 0) return r;
    }
    // 2-letter consumption (article/prefix case)
    if (rem.length >= 2 && w.startsWith(rem.slice(0, 2))) {
      const r = consume(rem.slice(2), wIdx + 1);
      if (r > 0) return r;
    }
    return 0;
  };

  return consume(letters, 0);
}

/**
 * Does `hbRaw` match `sefWord` directly (fuzzy equality on normalized forms)?
 * This is the base case; `abbreviationMatches` handles 1-to-N expansions.
 */
function singleWordMatch(hbRaw: string, sefWord: string): boolean {
  if (!sefWord) return false;
  const n1 = normalizeHebrew(hbRaw);
  const n2 = normalizeHebrew(sefWord);
  if (!n1 || !n2) return false;
  return wordsMatchFuzzy(n1, n2);
}

export function injectSegmentMarkers(
  html: string,
  segmentsHe: string[],
): { html: string; stats: SegmentStats } {
  if (!html || typeof document === 'undefined' || segmentsHe.length === 0) {
    return {
      html,
      stats: {
        totalSegments: segmentsHe.length,
        alignedSegments: 0,
        totalWords: 0,
        alignedWords: 0,
        unalignedSegments: [],
      },
    };
  }

  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  // Printed footnote labels can interrupt the first three words of a paragraph.
  // Keep them on the page, but exclude them from matching and segment assignment.
  let bracketDepth = 0;
  const words = Array.from(doc.body.querySelectorAll<HTMLSpanElement>('.daf-word')).filter(
    (word) => {
      const text = (word.textContent ?? '').trim();
      if (bracketDepth === 0 && /^[א-ת]{1,3}\]$/.test(text)) return false;
      for (const char of text) {
        if (char === '[') bracketDepth++;
        else if (char === ']') bracketDepth = Math.max(0, bracketDepth - 1);
      }
      return true;
    },
  );
  if (words.length === 0) {
    return {
      html,
      stats: {
        totalSegments: segmentsHe.length,
        alignedSegments: 0,
        totalWords: 0,
        alignedWords: 0,
        unalignedSegments: [],
      },
    };
  }

  // Raw text per rendered daf-word (preserves punctuation so abbreviation
  // detection can read the geresh/gershayim).
  const wordRaw = words.map((el) => (el.textContent ?? '').trim());

  // For each Sefaria segment, strip HTML, then split into words. Also keep
  // the empty-after-normalization marker list so we can skip such tokens.
  const segWordLists = segmentsHe.map((seg) => {
    const plain = extractTalmudContent(seg);
    return sourceBreaks(plain.split(/\s+/), (w) => !!normalizeHebrew(w));
  });

  let hbPtr = 0;
  let alignedSegments = 0;
  const unalignedSegments: number[] = [];
  let alignedWords = 0;

  for (let segIdx = 0; segIdx < segWordLists.length; segIdx++) {
    const { words: segWords, ends } = segWordLists[segIdx];
    if (segWords.length === 0) continue;

    // Find the segment's start. Scan forward from hbPtr; at each candidate
    // position, try to consume the first 3 Sefaria words (or the whole
    // segment if shorter) using singleWordMatch + abbreviationMatches. If
    // we can, that's the start.
    // Sefaria opens some segments with an editorial label (מתני׳ / גמ׳) that the
    // printed page omits or sets apart (Shabbat 137b: the chapter's first word
    // is a big drop-cap, with no "מתני׳" before it). Probe with the label
    // first, then without, so those segments are not skipped whole.
    const leadingLabel = /^(מתני|מתניתין|גמ|גמרא)$/.test(normalizeHebrew(segWords[0]));
    const probeOffsets = leadingLabel && segWords.length > 1 ? [0, 1] : [0];
    let segStart = -1;

    // Scan forward for a starting position where we can consume at least
    // `needed` Sefaria words of this segment in order — via either single-word
    // matches or 1-to-N abbreviation expansions. The counter `sj` measures
    // Sefaria-word progress (not HB iterations), so `א"ר + יצחק` correctly
    // consumes 3 Sefaria words from only 2 HB iterations.
    for (const off of probeOffsets) {
      const probeWords = off === 0 ? segWords : segWords.slice(off);
      const needed = Math.min(3, probeWords.length);
      for (let i = hbPtr; i < words.length; i++) {
        let hb = i;
        let sj = 0;
        while (sj < needed && hb < words.length) {
          const raw = wordRaw[hb];
          if (!normalizeHebrew(raw)) {
            hb++;
            continue;
          }
          const abbrev = abbreviationMatches(raw, probeWords, sj);
          if (abbrev > 0) {
            hb++;
            sj += abbrev;
            continue;
          }
          if (singleWordMatch(raw, probeWords[sj])) {
            hb++;
            sj++;
            continue;
          }
          break;
        }
        if (sj >= needed) {
          segStart = i;
          break;
        }
      }
      if (segStart >= 0) break;
    }

    if (segStart < 0) {
      unalignedSegments.push(segIdx);
      continue;
    }

    // Consume the full segment from segStart. A small lookahead on both
    // sides tolerates single-word insertions/deletions without aborting the
    // whole segment (e.g. a stray punctuation-word in HB, or a Sefaria-only
    // editorial gloss). Up to 2 consecutive unmatchable words are skipped.
    let sj = 0;
    let i = segStart;
    while (sj < segWords.length && i < words.length) {
      const raw = wordRaw[i];
      if (!normalizeHebrew(raw)) {
        i++;
        continue;
      }
      const abbrev = abbreviationMatches(raw, segWords, sj);
      const consumed = abbrev || (singleWordMatch(raw, segWords[sj]) ? 1 : 0);
      if (consumed) {
        const word = words[i];
        word.dataset.seg = String(segIdx);
        const start = sj === 0 ? 'sentence' : ends[sj - 1];
        const end = ends[sj + consumed - 1];
        if (start) word.dataset.readStart = start;
        if (end) word.dataset.readEnd = end;
        i++;
        sj += consumed;
        alignedWords++;
        continue;
      }
      // No direct match. Try a 1-word lookahead on either side.
      let recovered = false;
      for (let look = 1; look <= 2 && !recovered; look++) {
        // Skip one HB word (insertion in HB).
        if (i + look < words.length) {
          const ahead = wordRaw[i + look];
          if (
            normalizeHebrew(ahead) &&
            (abbreviationMatches(ahead, segWords, sj) > 0 || singleWordMatch(ahead, segWords[sj]))
          ) {
            i += look;
            recovered = true;
            break;
          }
        }
        // Skip one Sefaria word (deletion in HB).
        if (sj + look < segWords.length) {
          if (
            abbreviationMatches(raw, segWords, sj + look) > 0 ||
            singleWordMatch(raw, segWords[sj + look])
          ) {
            sj += look;
            recovered = true;
            break;
          }
        }
      }
      if (recovered) continue;
      break;
    }

    alignedSegments++;
    hbPtr = i;
  }

  return {
    html: doc.body.innerHTML,
    stats: {
      totalSegments: segmentsHe.length,
      alignedSegments,
      totalWords: words.length,
      alignedWords,
      unalignedSegments,
    },
  };
}
