import { nameBoundaryMatches } from '../lib/rabbi/nameBoundaries';
import { colorForGeneration, type GenerationId } from './generations';

export interface GenerationRabbi {
  name: string;
  nameHe: string;
  generation: GenerationId;
  slug?: string;
  segIdx?: number;
  tokenStart?: number;
}

/**
 * Normalize Hebrew for fuzzy matching: drop nikkud/cantillation and common
 * punctuation, collapse whitespace. Keeps letters + geresh variants.
 */
export function normalizeHebrew(s: string): string {
  return s
    .replace(/[֑-ׇ]/g, '') // nikkud + cantillation
    .replace(/[.,:;?!"'״׳]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The printed text puts round or square brackets around a variant reading:
 * `רב (פפא)`, `רבה בר [רב] הונא`. They are not part of the name. Used only
 * when comparing names of two words or more (see `sourceAgrees` below).
 */
function normalizeNameText(s: string): string {
  return normalizeHebrew(s.replace(/[()[\]]/g, ''));
}

// Titles that are also somebody's complete one-word name: Rav, Rabbi (Yehuda
// HaNasi), Rabbah, Rava, Mar. Listed for a daf, such a name matches the first
// word of every longer name that starts with it.
const BARE_TITLES: ReadonlySet<string> = new Set(['רב', 'רבי', 'רבה', 'רבא', 'מר', 'רבן']);
const HEBREW_PARTICLES = ['ו', 'ד', 'ל', 'כ', 'ש'];
/** `ורב`, `דרבי`, `למר` -> the title. Any other word is returned unchanged. */
function stripTitlePrefix(token: string): string {
  return token.length > 2 && HEBREW_PARTICLES.includes(token[0]) && BARE_TITLES.has(token.slice(1))
    ? token.slice(1)
    : token;
}
// Words that join a name to the father's name.
const PATRONYMIC: ReadonlySet<string> = new Set(['בר', 'בן', 'בריה', 'ברבי']);
// After `בר` or `בן` these are not a father's name, so the name before them is
// complete. Each one comes from a real line where the old code linked the
// right sage (`אומר` is listed beside its twin `אמר`):
//   "רב בר אחוה דרבי חייא ובר אחתיה"  Rav, Rabbi Chiyya's nephew (Sanhedrin 5a, Pesachim 4a)
//   "רב יהודה בן אחותו של ..."          (Bava Batra 139a)
//   "רבי בר חמיסר הוה", "בר ארביסר"    which day Rabbi's town read the Megillah (Megillah 5b)
//   "אמר רבא בר מתא אבר מתא"            a townsman (Bava Kamma 113b)
//   "רבי מיישא בר בריה דרבי יהושע"     a grandson (Chullin 106b, Menachot 53a, Taanit 23a)
//   "... בן פרטא בן בנו של רבי פרטא"    a grandson (Gittin 33b)
//   "עולא בן שנתו קאמר"                 a year-old animal (Chullin 122b)
//   "רבי מאיר בן פקועה טעון שחיטה"      (Chullin 74a)
//   "אמר רבא בן נח", "בן כפר", "בן כרך" (Sanhedrin 58b, Megillah 19a)
//   "רבי אבין בר סמכא הוא"              reliable (Kiddushin 44a)
//   "רבי חייא בר יוסף בר אודועי הוא"    (Bava Metzia 48b)
//   "... בר אוריא תא", "בר אריא תא"     a scholar, a lion (Sukkah 43b, Yoma 78a, Berakhot 12a)
//   "דרבן גמליאל ב"ר אמר ליה"           the honorific, then a verb (Ketubot 10b)
const NOT_A_FATHER: ReadonlySet<string> = new Set([
  'אחוה',
  'אחתיה',
  'אחותו',
  'חמיסר',
  'ארביסר',
  'מתא',
  'בריה',
  'בנו',
  'שנתו',
  'פקועה',
  'נח',
  'כפר',
  'כרך',
  'סמכא',
  'אודועי',
  'אוריא',
  'אוריאן',
  'אריא',
  'אמר',
  'אומר',
]);
// Printed `ר' X` and `רבי X` are one title.
const sameTitle = (t: string): string => (t === 'ר' ? 'רבי' : t);
// The title the other edition may print for the same sage: Kiddushin 13b reads
// `רב אסי` in the Vilna text and `רבי אסי` in Sefaria's.
const OTHER_TITLES: Readonly<Record<string, readonly string[]>> = {
  רבי: ['רב'],
  ר: ['רב'],
  רב: ['רבי', 'ר'],
};

/** Does `name` occur as consecutive words? Its first word may carry a prefix letter in the text. */
function hasName(text: readonly string[], name: readonly string[]): boolean {
  if (name.length === 0) return false;
  const first = sameTitle(name[0]);
  for (let i = 0; i <= text.length - name.length; i++) {
    if (sameTitle(stripTitlePrefix(text[i])) !== first) continue;
    let ok = true;
    for (let j = 1; j < name.length; j++) {
      if (text[i + j] !== name[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

/**
 * For each rabbi in the provided list, find every occurrence of their Hebrew
 * name in the tokenized daf HTML and wrap the run of `.daf-word` spans in a
 * `<span class="rabbi-underline rabbi-gen-<id>">` so CSS can render a colored
 * underline. The underline only covers the rabbi's name, not the surrounding
 * text.
 *
 * Matching is word-by-word: the name "ר' אליעזר" is tokenized to
 * ["ר", "אליעזר"] (since our tokenizer splits on whitespace and our
 * normalizer strips geresh). We look for that sequence in consecutive word
 * spans. Matches multiple occurrences per rabbi.
 *
 * The list is read from Sefaria's text and the page shows the printed Vilna
 * text, so a listed name is also tried in the spellings the print uses for it
 * (see `rank` below). A name that still finds no match is left without a link:
 * a shorter listed name never takes its first word (see `standsForLongerName`).
 */
export function injectRabbiUnderlines(
  html: string,
  rabbis: GenerationRabbi[],
  segmentsHe: readonly string[] = [],
): string {
  if (!html || typeof document === 'undefined' || rabbis.length === 0) return html;

  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const words = Array.from(doc.body.querySelectorAll<HTMLSpanElement>('.daf-word'));
  if (words.length === 0) return html;

  // `exact` is each printed word as it always was compared. `normed` also drops
  // the brackets of a variant reading; names of two words or more compare
  // against it.
  const exact = words.map((el) => normalizeHebrew(el.textContent ?? ''));
  const normed = words.map((el) => normalizeNameText(el.textContent ?? ''));

  // Build a list of (normalized-tokens, generation) pairs, longest first so
  // multi-word names match before single-word ones that might be a prefix.
  // `ר` covers `ר'`, `רבי` is the full form. For each candidate we also emit:
  //   - an `אר` variant for the abbreviation `א"ר X` (= "Rabbi X said"),
  //   - prefix-particle variants (ו/ד/ל/כ/ש + רבי) so `ורבי יוסי` underlines,
  //   - a single-token abbreviation like `ארי` / `ריבל` / `רשבי` when the
  //     canonical name matches one of the well-known collapsed forms.
  // Candidate: a token sequence we try to find in `normed`. By default the
  // entire match is underlined, but for context-dependent abbreviations (e.g.
  // `ר"מ` which means Rabbi Meir only in specific phrases) `underlineStart` /
  // `underlineEnd` narrow the underline to a subset of the matched tokens.
  type Candidate = {
    tokens: string[];
    generation: GenerationId;
    rabbiName: string;
    slug?: string;
    segIdx?: number;
    tokenStart?: number;
    underlineStart?: number; // default 0
    underlineEnd?: number; // default tokens.length - 1
    // How far this spelling is from the listed one. A lower rank is tried
    // first at equal length, and only equals dispute a match.
    //   0  the listed name and its long-standing abbreviations
    //   1  a spelling the print uses for the same name (a prefix letter on
    //      the title, `בר'` for `ברבי`)
    //   2  the other title, accepted only where the two editions disagree
    rank: 0 | 1 | 2;
    // The listed name's own words, to look for in Sefaria's text.
    name: string[];
    // For rank 2: this spelling without any prefix letter.
    printed?: string[];
    // The listed name itself has brackets: compare it with the exact words.
    listedWithBrackets: boolean;
  };
  const TITLE_PREFIXES = new Set(['רבי', 'ר', 'רב']);
  // Single-token collapsed abbreviations. Matched against the candidate's
  // canonical token sequence — if the name contains that sequence, add a
  // single-word candidate so `אר"י` / `ריב"ל` / `רשב"י` underline correctly.
  const ABBREV_TOKENS: Array<{ abbrev: string; canonicalTokens: string[] }> = [
    { abbrev: 'ארי', canonicalTokens: ['רבי', 'יוחנן'] },
    { abbrev: 'ארל', canonicalTokens: ['ריש', 'לקיש'] },
    { abbrev: 'ארז', canonicalTokens: ['רבי', 'זירא'] },
    { abbrev: 'ריבל', canonicalTokens: ['רבי', 'יהושע', 'בן', 'לוי'] },
    { abbrev: 'רשבי', canonicalTokens: ['רבי', 'שמעון', 'בר', 'יוחאי'] },
  ];
  // Context-dependent abbreviations. The abbreviation by itself (e.g. `ר"מ`
  // → `רמ`) is ambiguous; we only underline it when the surrounding tokens
  // confirm the rabbi. Each rule says: if the canonical name contains
  // `canonicalTokens`, emit a contextual candidate matching `contextTokens`
  // and underline only the range `[underlineStart, underlineEnd]` within it.
  const CONTEXTUAL_ABBREVS: Array<{
    canonicalTokens: string[];
    contextTokens: string[];
    underlineIndex: number;
  }> = [
    // Rabbi Meir — `ר"מ` disambiguated by classic Mishna attribution phrases.
    { canonicalTokens: ['רבי', 'מאיר'], contextTokens: ['דברי', 'רמ'], underlineIndex: 1 },
    { canonicalTokens: ['רבי', 'מאיר'], contextTokens: ['לדברי', 'רמ'], underlineIndex: 1 },
    { canonicalTokens: ['רבי', 'מאיר'], contextTokens: ['כדברי', 'רמ'], underlineIndex: 1 },
    { canonicalTokens: ['רבי', 'מאיר'], contextTokens: ['אמר', 'רמ'], underlineIndex: 1 },
    { canonicalTokens: ['רבי', 'מאיר'], contextTokens: ['ואמר', 'רמ'], underlineIndex: 1 },
    { canonicalTokens: ['רבי', 'מאיר'], contextTokens: ['רמ', 'וחכמים'], underlineIndex: 0 },
    { canonicalTokens: ['רבי', 'מאיר'], contextTokens: ['רמ', 'אומר'], underlineIndex: 0 },
  ];
  const tokensContainSequence = (tokens: string[], seq: string[]): boolean => {
    if (seq.length === 0 || seq.length > tokens.length) return false;
    for (let i = 0; i <= tokens.length - seq.length; i++) {
      let ok = true;
      for (let j = 0; j < seq.length; j++) {
        if (tokens[i + j] !== seq[j]) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
    return false;
  };
  // Every listed name, as words. A list written from the printed text can
  // carry the print's own brackets (`ר' (אמי)`); such a name keeps them and
  // matches its exact words, as it always has.
  const hasBrackets = (s: string) => /[()[\]]/.test(s);
  const listedNames = rabbis.map((r) =>
    (hasBrackets(r.nameHe) ? normalizeHebrew(r.nameHe) : normalizeNameText(r.nameHe))
      .split(' ')
      .filter(Boolean),
  );
  // A word that follows a title inside a listed name is a given name on this
  // daf: `אסי` from `רבי אסי`, `אידי` from `רב שישא בריה דרב אידי`.
  const givenNames = new Set<string>();
  for (const listed of listedNames) {
    const t = listed.map(normalizeNameText);
    for (let k = 0; k < t.length - 1; k++) {
      const head = stripTitlePrefix(t[k]);
      if ((BARE_TITLES.has(head) || head === 'ר') && !PATRONYMIC.has(t[k + 1])) {
        givenNames.add(t[k + 1]);
      }
    }
  }

  // Every spelling to look for one listed name under. `floor` is the best
  // rank any of them may take.
  const spellingsOf = (
    r: GenerationRabbi,
    tokens: string[],
    floor: 0 | 1,
    listedWithBrackets: boolean,
  ): Candidate[] => {
    const derived = (rank: 0 | 1 | 2): 1 | 2 => (rank === 2 ? 2 : 1);
    const base: Candidate = {
      tokens,
      generation: r.generation,
      rabbiName: r.name,
      slug: r.slug,
      segIdx: r.segIdx,
      tokenStart: r.tokenStart,
      rank: floor,
      name: tokens,
      listedWithBrackets,
    };
    const variants: Candidate[] = [base];
    // `א"ר X` variant.
    if (tokens.length >= 2 && TITLE_PREFIXES.has(tokens[0])) {
      variants.push({ ...base, tokens: ['אר', ...tokens.slice(1)] });
    }
    // Particle-prefix variants: `ורבי יוסי`, `דרב נחמן`, `לרבה בר בר חנה`.
    // Only on a full name, where the given name that follows pins it down.
    if (tokens.length >= 2 && BARE_TITLES.has(tokens[0])) {
      for (const p of HEBREW_PARTICLES) {
        variants.push({
          ...base,
          tokens: [`${p}${tokens[0]}`, ...tokens.slice(1)],
          rank: tokens[0] === 'רבי' ? floor : 1,
        });
      }
    }
    // `ר` variant covers the geresh-shorthand form `ר' X`, which normalizes
    // to a bare `ר` first token. Only for `רבי`-prefixed names to avoid
    // adding too many single-character false-positive opportunities.
    if (tokens.length >= 2 && tokens[0] === 'רבי') {
      variants.push({ ...base, tokens: ['ר', ...tokens.slice(1)] });
    }
    // And the reverse, for a list written from the printed text: its
    // `ר' יוחנן בן זכאי` is also printed `רבי יוחנן בן זכאי` and `ורבי ...`.
    if (tokens.length >= 2 && tokens[0] === 'ר') {
      variants.push({ ...base, tokens: ['רבי', ...tokens.slice(1)], rank: 1 });
      for (const p of HEBREW_PARTICLES) {
        variants.push({ ...base, tokens: [`${p}רבי`, ...tokens.slice(1)], rank: 1 });
      }
    }
    // Single-token collapsed abbreviations.
    for (const { abbrev, canonicalTokens } of ABBREV_TOKENS) {
      if (tokensContainSequence(tokens, canonicalTokens)) {
        variants.push({ ...base, tokens: [abbrev] });
      }
    }
    // Context-dependent abbreviations (e.g. `ר"מ` → Rabbi Meir only in
    // certain phrases). Underline narrows to the single abbreviation token.
    for (const rule of CONTEXTUAL_ABBREVS) {
      if (tokensContainSequence(tokens, rule.canonicalTokens)) {
        variants.push({
          ...base,
          tokens: rule.contextTokens,
          underlineStart: rule.underlineIndex,
          underlineEnd: rule.underlineIndex,
        });
      }
    }
    // The other title, with and without a prefix letter. Accepted further
    // down only where Sefaria's text for the same segment has the listed
    // title and not this one.
    if (tokens.length >= 2) {
      for (const title of OTHER_TITLES[tokens[0]] ?? []) {
        const printed = [title, ...tokens.slice(1)];
        variants.push({ ...base, tokens: printed, rank: 2, printed });
        for (const p of HEBREW_PARTICLES) {
          variants.push({
            ...base,
            tokens: [`${p}${title}`, ...tokens.slice(1)],
            rank: 2,
            printed,
          });
        }
      }
    }
    // The print writes `בר'` where Sefaria writes `ברבי` or `בריבי`:
    // `ר' יוסי בר' חנינא` is the listed `רבי יוסי ברבי חנינא`.
    const isBerabbi = (t: string) => t === 'ברבי' || t === 'בריבי';
    for (const v of [...variants]) {
      if (v.underlineStart !== undefined || !v.tokens.some(isBerabbi)) continue;
      variants.push({
        ...v,
        tokens: v.tokens.map((t) => (isBerabbi(t) ? 'בר' : t)),
        rank: derived(v.rank),
        printed: v.printed?.map((t) => (isBerabbi(t) ? 'בר' : t)),
      });
    }
    return variants;
  };

  const candidates: Candidate[] = rabbis
    .flatMap((r, at) => {
      const listed = listedNames[at];
      const listedWithBrackets = hasBrackets(r.nameHe);
      // A full name copied with its prefix letter (`ורב אסי`) also names the
      // sage without it. The form as listed keeps first claim on its own
      // words; the name without the letter is a derived spelling. A one-word
      // form such as `לרב` stays as listed.
      const plain = listed.length >= 2 ? [stripTitlePrefix(listed[0]), ...listed.slice(1)] : listed;
      if (plain[0] === listed[0]) return spellingsOf(r, listed, 0, listedWithBrackets);
      const [asListed] = spellingsOf(r, listed, 0, listedWithBrackets);
      return [{ ...asListed, name: plain }, ...spellingsOf(r, plain, 1, listedWithBrackets)];
    })
    // Eight words covers the longest names in the Bavli
    // (`רבי תנחום בריה דרבי חייא איש כפר עכו`) and still rejects a sentence
    // the extractor copied by mistake.
    .filter((c) => c.tokens.length > 0 && c.tokens.length <= 8)
    .sort(
      (a, b) =>
        Number(b.tokenStart !== undefined) - Number(a.tokenStart !== undefined) ||
        Number(b.segIdx !== undefined) - Number(a.segIdx !== undefined) ||
        b.tokens.length - a.tokens.length ||
        a.rank - b.rank,
    );

  // Track which word indices have already been wrapped so we don't double-wrap
  // when a shorter name is a prefix of a longer one.
  const wrapped = new Uint8Array(words.length);

  // Group consecutive wrapped words by (generation, occurrence) so we wrap
  // once per match, not per word.
  interface Wrap {
    start: number;
    end: number;
    generation: GenerationId;
    rabbiName: string;
    slug?: string;
  }
  const wraps: Wrap[] = [];
  const sourceMatches = segmentsHe.map(nameBoundaryMatches);

  const segmentWords = new Map<number, number[]>();
  words.forEach((word, index) => {
    const raw = word.getAttribute('data-seg');
    if (raw === null) return;
    const seg = Number(raw);
    const indices = segmentWords.get(seg) ?? [];
    indices.push(index);
    segmentWords.set(seg, indices);
  });
  const matchesScope = (c: Candidate, i: number): boolean => {
    if (c.segIdx !== undefined) {
      if (!Number.isInteger(c.segIdx) || c.segIdx < 0) return false;
      if (
        words[i + (c.underlineStart ?? 0)].getAttribute('data-seg') !== String(c.segIdx) ||
        words[i + (c.underlineEnd ?? c.tokens.length - 1)].getAttribute('data-seg') !==
          String(c.segIdx)
      )
        return false;
      if (c.tokenStart !== undefined) {
        const indices = segmentWords.get(c.segIdx) ?? [];
        const sourceTokens = normalizeHebrew(segmentsHe[c.segIdx] ?? '')
          .split(' ')
          .filter(Boolean);
        // Token offsets are safe only when the displayed and source segment agree.
        if (
          !Number.isInteger(c.tokenStart) ||
          c.tokenStart < 0 ||
          sourceTokens.length !== indices.length ||
          !indices.every((index, ordinal) => exact[index] === sourceTokens[ordinal]) ||
          indices[c.tokenStart] !== i + (c.underlineStart ?? 0)
        )
          return false;
      }
    } else if (c.tokenStart !== undefined) {
      return false;
    }
    return true;
  };

  // After its first word a name is compared with the print's abbreviations
  // spelled out: `בנו של ר' יוסי` is the listed `בנו של רבי יוסי`, `בריה דר'
  // חייא` is `בריה דרבי חייא`, and `ברבי` is `בריבי`.
  const spelledOut = (w: string): string => {
    if (w === 'בריבי') return 'ברבי';
    if (w === 'ר') return 'רבי';
    if (w.length === 2 && w[1] === 'ר' && HEBREW_PARTICLES.includes(w[0])) return `${w}בי`;
    return w;
  };
  // A one-word name matches the printed word exactly, as it always has. A
  // longer name also reads through the brackets of a variant reading, unless
  // it was listed with brackets of its own.
  const matchesAt = (c: Candidate, i: number): boolean => {
    const n = c.tokens.length;
    if (n === 1) return exact[i] === c.tokens[0];
    const shown = c.listedWithBrackets ? exact : normed;
    if (i + n > words.length || shown[i] !== c.tokens[0]) return false;
    for (let j = 1; j < n; j++) {
      if (spelledOut(shown[i + j]) !== spelledOut(c.tokens[j])) return false;
    }
    return true;
  };

  // Where each printed word occurs, so a name is tried only where its first
  // word does.
  const positionsOf = (list: readonly string[]): Map<string, number[]> => {
    const at = new Map<string, number[]>();
    list.forEach((w, i) => {
      const seen = at.get(w);
      if (seen) seen.push(i);
      else at.set(w, [i]);
    });
    return at;
  };
  const exactAt = positionsOf(exact);
  const normedAt = positionsOf(normed);

  // Sefaria's words for each segment, compared the same way as a name. The
  // opening words of a Mishnah or Gemara come wrapped in <big><strong>.
  const sourceText = segmentsHe.map((s) => s.replace(/<[^>]+>/g, ' '));
  const sourceWords = sourceText.map((s) => normalizeNameText(s).split(' ').filter(Boolean));
  const speakerSplits = sourceText.map(nameBoundaryMatches);
  const segmentOf = (i: number): number | null => {
    const seg = words[i].getAttribute('data-seg');
    return seg === null ? null : Number(seg);
  };

  // Two kinds of match lean on Sefaria's text for the same segment, and are
  // refused where there is none (Rashi, Tosafot, a word the aligner left out):
  //   - one that reads through brackets. `רב (הונא) [חסדא]` prints a reading
  //     to drop and one to add, so `רב הונא` counts only if Sefaria has it.
  //   - the other title (rank 2), only where Sefaria has the listed title and
  //     does not also have the printed one.
  const sourceAgrees = (c: Candidate, i: number): boolean => {
    const readsThroughBrackets =
      !c.listedWithBrackets &&
      c.tokens.length > 1 &&
      c.tokens.some((_, j) => exact[i + j] !== normed[i + j]);
    if (c.rank !== 2 && !readsThroughBrackets) return true;
    const seg = segmentOf(i);
    const source = seg === null ? undefined : sourceWords[seg];
    if (!source || !hasName(source, c.name)) return false;
    return c.rank !== 2 || !hasName(source, c.printed ?? c.tokens);
  };

  // "רב: פנחס לא חטא" (Shabbat 55b), "אמר רבא: בן כפר שהלך לעיר" (Megillah
  // 19a). Sefaria's punctuation shows the name is a speaker and the next word
  // begins what was said.
  const isSpeaker = (c: Candidate, i: number, lead: readonly string[], next: string): boolean => {
    const seg = segmentOf(i);
    if (seg === null) return false;
    const splits = speakerSplits[seg]?.(`${lead.join(' ')} ${next}`) ?? [];
    if (!splits.some(Boolean)) return false;
    if (splits.every(Boolean)) return true;
    // The segment has the pair both ways. Match the occurrences up in order;
    // if the editions disagree on how many there are, do not guess.
    const n = c.tokens.length;
    const same = (segmentWords.get(seg) ?? []).filter(
      (w) => matchesAt(c, w) && normed[w + n] === next,
    );
    return same.length === splits.length && splits[same.indexOf(i)] === true;
  };

  // A listed name must not stand in for a longer one. In `רב אסי` the word `רב`
  // is not Rav, and `רבי יוסי` in `רבי יוסי בר' חנינא` is not Rabbi Yosei ben
  // Chalafta. When the longer name found no match of its own (the editions
  // spell it differently, or it is not on the list), its words stay unlinked:
  // a missing link is better than a link to the wrong sage.
  const standsForLongerName = (c: Candidate, i: number): boolean => {
    // A saved position names these exact words, and a contextual abbreviation
    // was already confirmed by the words around it.
    if (c.tokenStart !== undefined || c.underlineStart !== undefined) return false;
    const n = c.tokens.length;
    const next = normed[i + n];
    if (!next) return false;
    const after = normed[i + n + 1] ?? '';
    const title = n === 1 ? stripTitlePrefix(c.tokens[0]) : '';
    // `רב"א` in a mnemonic line is an abbreviation, not the title `רבא`.
    const isBareTitle = BARE_TITLES.has(title) && !/["״]/.test(words[i].textContent ?? '');
    let continues = isBareTitle && givenNames.has(next);
    if (next === 'בריה') {
      // `רבה בריה` is "Rabbah, his son"; only `בריה ד...` names a father.
      continues = after.startsWith('ד');
    } else if (next === 'ברבי') {
      // Spelled out, `ברבי` is also an honorific that ends a name
      // (`רבי יוסי ברבי`). It joins a father only before a given name.
      continues = givenNames.has(after);
    } else if (PATRONYMIC.has(next)) {
      continues = !NOT_A_FATHER.has(after);
    }
    if (!continues) return false;
    // `דברי רבי עקיבא בן עזאי אומר`: the next word opens a listed name of its
    // own (`בן עזאי`), whichever of the two is placed first.
    if (candidates.some((o) => o !== c && o.tokens.length > 1 && matchesAt(o, i + n))) return false;
    const lead = isBareTitle ? [title] : [sameTitle(c.name[0]), ...c.name.slice(1)];
    return !isSpeaker(c, i, lead, next);
  };

  for (const c of candidates) {
    const n = c.tokens.length;
    const uStart = c.underlineStart ?? 0;
    const uEnd = c.underlineEnd ?? n - 1;
    const firstWordAt = n === 1 || c.listedWithBrackets ? exactAt : normedAt;
    const occurrences = (firstWordAt.get(c.tokens[0]) ?? []).filter((i) => matchesAt(c, i));
    const blocked = new Set<number>();
    const bySegment = new Map<number, number[]>();
    for (const i of occurrences) {
      const text = words
        .slice(i, i + n)
        .map((w) => w.textContent ?? '')
        .join(' ');
      if (nameBoundaryMatches(text)(c.tokens.join(' ')).some(Boolean)) blocked.add(i);
      const seg = words[i].getAttribute('data-seg');
      if (seg === null || seg !== words[i + n - 1].getAttribute('data-seg')) continue;
      const indices = bySegment.get(Number(seg)) ?? [];
      indices.push(i);
      bySegment.set(Number(seg), indices);
    }
    for (const [seg, indices] of bySegment) {
      const boundaries = sourceMatches[seg]?.(c.tokens.join(' ')) ?? [];
      if (!boundaries.some(Boolean)) continue;
      // Align repeated names by occurrence within the source segment. If the
      // editions disagree on the count, leave the uncertain matches unmarked.
      indices.forEach((i, ordinal) => {
        if (boundaries.length !== indices.length || boundaries[ordinal]) blocked.add(i);
      });
    }
    for (const i of occurrences) {
      if (blocked.has(i)) continue;
      if (!matchesScope(c, i)) continue;
      // Only the tokens within the underline range must be free — context
      // tokens (e.g. דברי before רמ) are allowed to be already wrapped or
      // free, since we don't wrap them. Check the underline window only.
      let clear = true;
      for (let j = uStart; j <= uEnd; j++) {
        if (wrapped[i + j]) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;

      if (!sourceAgrees(c, i) || standsForLongerName(c, i)) continue;
      const conflicting = candidates.some(
        (other) =>
          other !== c &&
          // A spelling variant never disputes the listed form of another name.
          other.rank === c.rank &&
          (other.tokenStart !== undefined) === (c.tokenStart !== undefined) &&
          (other.segIdx !== undefined) === (c.segIdx !== undefined) &&
          other.tokens.join(' ') === c.tokens.join(' ') &&
          matchesScope(other, i) &&
          (other.slug ?? other.rabbiName) !== (c.slug ?? c.rabbiName),
      );
      if (conflicting) {
        // Reserve the disputed words so a less precise match cannot claim them.
        for (let j = uStart; j <= uEnd; j++) wrapped[i + j] = 1;
        continue;
      }

      // Record the wrap over the underline range and mark those indices only.
      wraps.push({
        start: i + uStart,
        end: i + uEnd,
        generation: c.generation,
        rabbiName: c.rabbiName,
        slug: c.slug,
      });
      for (let j = uStart; j <= uEnd; j++) wrapped[i + j] = 1;
    }
  }

  if (wraps.length === 0) return html;

  // Apply wraps in DOM order. For each wrap, create a parent span wrapping
  // the contiguous word spans.
  for (const w of wraps) {
    const first = words[w.start];
    const last = words[w.end];
    const parent = first.parentNode;
    if (!parent || last.parentNode !== parent) continue;

    const wrapperEl = doc.createElement('span');
    // Keep the rabbi-gen-<id> class for hover/highlight targeting, but drive
    // the underline color from the computed generation spectrum inline so the
    // CSS doesn't carry a parallel (drift-prone) per-id color table.
    wrapperEl.className = `rabbi-underline rabbi-gen-${w.generation}`;
    wrapperEl.style.textDecorationColor = colorForGeneration(w.generation);
    wrapperEl.setAttribute('data-rabbi', w.rabbiName);
    if (w.slug) wrapperEl.setAttribute('data-rabbi-slug', w.slug);

    // Move first..last (inclusive) + any whitespace/text nodes between them
    // into the wrapper. We need to walk siblings from `first` until we hit
    // `last`, collecting nodes, then insert the wrapper at first's position.
    parent.insertBefore(wrapperEl, first);
    const nodesToMove: Node[] = [];
    let current: Node | null = first;
    while (current) {
      nodesToMove.push(current);
      if (current === last) break;
      current = current.nextSibling;
    }
    for (const n of nodesToMove) wrapperEl.appendChild(n);
  }

  return doc.body.innerHTML;
}
