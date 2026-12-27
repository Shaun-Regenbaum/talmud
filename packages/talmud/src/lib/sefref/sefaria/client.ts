import {
  classifyParallelLink,
  PARALLEL_SOURCE_ORDER,
  type ParallelCandidate,
} from '../../aggadata/parallels';
import { cleanCodeText } from '../../halacha/codifiers';

const SEFARIA_API_BASE = 'https://www.sefaria.org/api';

export interface SefariaTextResponse {
  ref: string;
  heRef: string;
  text: string | string[];
  he: string | string[];
  /** Present (with a message) when the ref couldn't be resolved — e.g. a
   *  tractate that has no Yerushalmi. Callers should treat it as "no text". */
  error?: string;
  type?: string;
  book?: string;
  sections?: number[];
  toSections?: number[];
  sectionRef?: string;
  heSectionRef?: string;
  isComplex?: boolean;
  versions?: Array<{
    title: string;
    language: string;
    versionTitle: string;
    versionSource?: string;
  }>;
  /** Present on the v1 response but never read here — shapes left opaque. */
  commentary?: unknown[];
  sheets?: unknown[];
  notes?: unknown[];
  links?: unknown[];
}

export interface SefariaRelatedResponse {
  links: Array<{
    _id: string;
    index_title: string;
    category: string;
    type: string;
    ref: string;
    anchorRef: string;
    sourceRef: string;
    sourceHeRef: string;
    anchorRefExpanded?: string[];
    sourceHasEn: boolean;
    commentaryNum?: number;
  }>;
  /** Present on the /related response but never read here — shapes left opaque. */
  sheets: unknown[];
  notes: unknown[];
}

export interface TalmudPageData {
  mainText: {
    hebrew: string;
    english: string;
  };
  rashi?: {
    hebrew: string;
    english: string;
    /** Per-piece Hebrew text. Sefaria returns commentary as an array where
     *  each entry is one Rashi piece — preserved here so the renderer can
     *  wrap each piece with a data-piece-key marker for the bidirectional
     *  daf↔commentary anchor highlight. */
    pieces?: string[];
    /** Parallel array of "S:P" keys for each piece, matching Sefaria's
     *  1-based depth-2 ref shape ("Rashi on Berakhot 2a:S:P"). Used by the
     *  click-anchor index to resolve link refs back to specific piece spans
     *  in the DOM. */
    pieceKeys?: string[];
  };
  tosafot?: {
    hebrew: string;
    english: string;
    /** Same shape as rashi.pieces. */
    pieces?: string[];
    /** Same shape as rashi.pieceKeys. */
    pieceKeys?: string[];
  };
}

export interface CommentatorSnippet {
  hebrew: string;
  english: string;
  ref: string;
}

/** One Rishon comment, anchored to the daf segment(s) Sefaria links it to.
 *  `segStart`/`segEnd` are 0-indexed against the gemara segment array. */
export interface RishonComment {
  label: string;
  ref: string;
  hebrew: string;
  english: string;
  segStart: number;
  segEnd: number;
}
export type RishonimBundle = RishonComment[];

export interface HalachicSnippet {
  ref: string;
  /** The same ref in Hebrew (Sefaria's heRef), for the Hebrew reader. */
  heRef?: string;
  hebrew: string;
  english: string;
  /** 0-indexed daf segment(s) this ref anchors to (from the link's anchorRef).
   *  The FIRST anchor, kept for older readers; `anchors` has every one. */
  segStart?: number;
  segEnd?: number;
  /** Every daf line range that links to this ref, 0-indexed. Ein Mishpat often
   *  ties one code to several lines (Rambam, Reading the Shema 1:9 is linked
   *  from Berakhot 2a:1, 2a:2 and 2a:3), and a topic matches on any of them. */
  anchors?: Array<{ segStart: number; segEnd: number }>;
  /** True when this codification is asserted by Ein Mishpat / Ner Mitzvah — the
   *  classical index (R. Yehoshua Boaz, printed on the daf) mapping each din to
   *  where it is codified. These are the authoritative "this line → this siman"
   *  links; the rest of the Halakhah category is looser topical matching. */
  einMishpat?: boolean;
}

export type HalachicRefBundle = Record<string, HalachicSnippet[]>;

/** SA-commentary bundle: one CommentatorSnippet per Acharon. Keys are the
 *  canonical book names (Mishnah Berurah, Biur Halakhah, Magen Avraham, etc.). */
export type SaCommentaryBundle = Record<string, CommentatorSnippet>;

/** One Tanakh verse Sefaria links directly to a daf segment, used to ground
 *  the `pesukim` mark so verses are not missed and refs stay canonical. */
export interface DafTanakhLink {
  ref: string;
  segStart: number;
  segEnd: number;
  type?: string;
}

/** Classical Tanach commentaries + Torah Temimah linked to a single verse. */
export interface PasukCommentaryBundle {
  /** Classical Tanach commentaries (Rashi, Ibn Ezra, Radak, Sforno, Metzudat David, Or HaChaim, Ramban). */
  commentaries: Record<string, CommentatorSnippet>;
  /** Torah Temimah entries linking this Torah verse to Talmudic drashot. */
  torahTemimah?: CommentatorSnippet;
}

/** Canonical English book names Sefaria uses for Tanakh refs. Used to filter
 *  out modern books that Sefaria occasionally files under category "Tanakh". */
const CANONICAL_TANAKH_BOOKS = new Set([
  'Genesis',
  'Exodus',
  'Leviticus',
  'Numbers',
  'Deuteronomy',
  'Joshua',
  'Judges',
  'I Samuel',
  'II Samuel',
  'I Kings',
  'II Kings',
  'Isaiah',
  'Jeremiah',
  'Ezekiel',
  'Hosea',
  'Joel',
  'Amos',
  'Obadiah',
  'Jonah',
  'Micah',
  'Nahum',
  'Habakkuk',
  'Zephaniah',
  'Haggai',
  'Zechariah',
  'Malachi',
  'Psalms',
  'Proverbs',
  'Job',
  'Song of Songs',
  'Ruth',
  'Lamentations',
  'Ecclesiastes',
  'Esther',
  'Daniel',
  'Ezra',
  'Nehemiah',
  'I Chronicles',
  'II Chronicles',
]);

/** True when a Sefaria ref names a canonical Tanakh verse (or verse range),
 *  e.g. "Exodus 23:2" or "I Kings 8:27", and not a modern book filed under Tanakh. */
export function isCanonicalTanakhRef(ref: string): boolean {
  const m = (ref ?? '').trim().match(/^(.+?)\s+\d+:\d+(?:-\d+)?$/);
  return m ? CANONICAL_TANAKH_BOOKS.has(m[1]) : false;
}

/** A single Mishnah anchored to a gemara daf. `anchorStartSeg` and
 *  `anchorEndSeg` are 0-indexed against the gemara segment array (Sefaria's
 *  ref segments are 1-indexed; we convert here so callers can compare
 *  directly to mark `startSegIdx` / `endSegIdx`). */
export interface MishnaSnippet {
  ref: string;
  anchorRef: string;
  anchorStartSeg: number;
  anchorEndSeg: number;
  hebrew: string;
  english: string;
}
export type MishnaBundle = MishnaSnippet[];

/** One Jerusalem Talmud passage that parallels this gemara daf, located via the
 *  shared mishnah (Bavli and Yerushalmi both expound the same Mishnah, so the
 *  Yerushalmi on a daf's mishnah IS its direct parallel sugya). `anchorStartSeg`
 *  / `anchorEndSeg` are the 0-indexed gemara segments the shared mishnah anchors
 *  to, so a caller can line the parallel up against the daf. */
export interface YerushalmiSnippet {
  /** Canonical Sefaria ref, e.g. "Jerusalem Talmud Berakhot 1:1". */
  ref: string;
  /** Hebrew ref, e.g. "תלמוד ירושלמי ברכות א׳:א׳". */
  heRef: string;
  /** The Mishnah the parallel was located through, e.g. "Mishnah Berakhot 1:1". */
  mishnahRef: string;
  anchorStartSeg: number;
  anchorEndSeg: number;
  hebrew: string;
  english: string;
}
export type YerushalmiBundle = YerushalmiSnippet[];

/** Sefaria topic with cross-Shas sources. */
export interface SefariaTopic {
  slug: string;
  titleEn?: string;
  titleHe?: string;
  description?: string;
  /** Top refs from Sefaria's topic page, truncated to N. */
  sources: Array<{ ref: string; category?: string; order?: number }>;
}
export type SefariaTopicBundle = SefariaTopic[];

/**
 * Classical Rishonim / Acharonim on the Talmud. Keys are the short labels we
 * expose to the LLM; values are how the book appears in Sefaria's index_title
 * or getText ref. Not every tractate has every commentator — missing ones are
 * simply omitted from the bundle.
 */
/** Rishonim we surface, keyed by the "book part" of Sefaria's index_title
 *  (the index_title with its trailing " on <Tractate>" / " <Tractate>"
 *  stripped) → the short display label. Rashi/Tosafot are their own sources;
 *  Steinsaltz is the modern translation — both excluded here. */
const RISHONIM: ReadonlyMap<string, string> = new Map([
  ['Rashba', 'Rashba'],
  ['Ritva', 'Ritva'],
  ['Ramban', 'Ramban'],
  ['Chiddushei Ramban', 'Ramban'], // Sefaria titles the BB/Sanhedrin Ramban this way
  ['Milchemet Hashem', 'Milchemet Hashem'], // Ramban's defense of the Rif
  ['Beit HaBechira', 'Meiri'],
  ['Meiri', 'Meiri'], // Most tractates use "Meiri on <Tractate>"
  ['Rosh', 'Rosh'],
  ['Commentary of the Rosh', 'Rosh'], // Nedarim / Nazir
  ['Ran', 'Ran'],
  ['Chiddushei HaRan', 'Ran'],
  ['Rabbeinu Chananel', 'Rabbeinu Chananel'],
  ['Rabbeinu Yonah', 'Rabbeinu Yonah'],
  ['Rav Nissim Gaon', 'Rav Nissim Gaon'],
  ['Rif', 'Rif'],
  // Additional Rishonim Sefaria carries on various masechtos (the book part of
  // the index_title -> our label). Keys are the exact post-strip forms verified
  // against Sefaria link index_titles; a key simply doesn't fire on masechtos
  // that lack the work.
  ['Ri Migash', 'Ri Migash'],
  ['Yad Ramah', 'Yad Ramah'],
  ['Rabbeinu Gershom', 'Rabbeinu Gershom'],
  ['Nimukei Yosef', 'Nimukei Yosef'],
  ['Tosafot Rid', 'Tosafot Rid'],
  ['Tosafot HaRosh', 'Tosafot HaRosh'],
  ['Tosafot Yeshanim', 'Tosafot Yeshanim'],
  ['Tosafot Ri HaZaken', 'Tosafot Ri HaZaken'],
  ['Tosafot Shantz', 'Tosafot Shantz'],
  ['Tosafot Chachmei Angliyah', 'Tosafot Chachmei Angliyah'],
  ['Piskei Tosafot', 'Piskei Tosafot'],
  ['Sefer HaYashar', 'Sefer HaYashar'],
  ['Shita Mekubetzet', 'Shita Mekubetzet'],
  ['Shita Mekubbetzet', 'Shita Mekubetzet'], // Sefaria double-b spelling on some tractates
  ['Mordechai', 'Mordechai'],
  ['Ohr Zarua', 'Ohr Zarua'],
  ['Or Zarua', 'Ohr Zarua'],
  ['HaMaor HaKatan', 'Baal HaMaor'],
  ['HaMaor HaGadol', 'Baal HaMaor'],
  ["Ra'ah", "Ra'ah"],
  ["Chiddushei HaRa'ah", "Ra'ah"],
  ['Maharam', 'Maharam'],
  // Maharsha — was surfaced before the discovery refactor dropped it.
  ['Chidushei Halachot', 'Maharsha'],
  ['Chidushei Agadot', 'Maharsha (Aggadah)'],
]);

/** Select Acharonim, keyed the same way (book part of the index_title -> label).
 *  Surfaced alongside the Rishonim in the alignment pool; kept in a separate map
 *  so the two tiers stay distinguishable. */
const ACHARONIM: ReadonlyMap<string, string> = new Map([
  ['Rashash', 'Rashash'],
  ['Gilyon HaShas', 'Gilyon HaShas'],
  ['Penei Yehoshua', 'Penei Yehoshua'],
  ['Ben Yehoyada', 'Ben Yehoyada'],
  ['Chidushei Chatam Sofer', 'Chatam Sofer'],
  ['Chiddushei Rabbi Akiva Eiger', 'Rabbi Akiva Eiger'],
  ['Tzelach', 'Tzelach'],
  ['Chokhmat Shlomo', 'Chokhmat Shlomo'],
  ['Maharam Schiff', 'Maharam Schiff'],
  ["Haggahot Ya'avetz", "Haggahot Ya'avetz"],
  ['Petach Einayim', 'Petach Einayim'],
  ['Marit HaAyin', 'Marit HaAyin'],
  ['Yam shel Shelomoh', 'Yam shel Shelomoh'],
  ['Chiddushei HaRim', 'Chiddushei HaRim'],
]);

/** Map a Sefaria commentary index_title (e.g. "Rashba on Eruvin", "Rif Eruvin",
 *  "Beit HaBechira on Eruvin") to our commentator label, or null if not one we
 *  surface. Covers both the Rishonim and the select Acharonim above. */
export function rishonLabel(indexTitle: string, tractate: string): string | null {
  const esc = tractate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const book = indexTitle.replace(new RegExp(`\\s+(?:on\\s+)?${esc}\\b.*$`), '').trim();
  return RISHONIM.get(book) ?? ACHARONIM.get(book) ?? null;
}

/** Sefaria's link `type` for the Ein Mishpat / Ner Mitzvah codification index
 *  (the classical "this din → this code" cross-reference). Sefaria emits both
 *  the full form and the shorter "ein mishpat" form across Shas. */
export const EIN_MISHPAT_LINK_TYPE = 'ein mishpat / ner mitsvah';

export function isEinMishpatLinkType(type: string | undefined): boolean {
  const t = (type ?? '').trim().toLowerCase();
  return t === EIN_MISHPAT_LINK_TYPE || t === 'ein mishpat';
}

/** One Talmud↔Talmud cross-reference from Sefaria's "Mesorat HaShas" apparatus
 *  (its `category: "Talmud"` related links): `anchorRef` is the segment on the
 *  queried daf, `targetRef` the parallel passage elsewhere in Shas. The raw
 *  Sefaria refs — `talmudParallelsToLinks` (src/lib/context/parallels.ts) parses
 *  them to coordinates. */
export interface TalmudParallel {
  anchorRef: string;
  targetRef: string;
}

/** Parse the trailing segment range from a Sefaria ref like
 *  "Berakhot 2a:1-5" → { start: 1, end: 5 } or "Shabbat 20b:5" →
 *  { start: 5, end: 5 }. Returns null if no trailing segment is present.
 *  Numbers are kept in Sefaria's 1-indexed convention; callers convert. */
function parseAnchorRefRange(anchorRef: string): { start: number; end: number } | null {
  const m = anchorRef.match(/:(\d+)(?:-(\d+))?$/);
  if (!m) return null;
  const start = parseInt(m[1], 10);
  const end = m[2] ? parseInt(m[2], 10) : start;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return { start, end };
}

/**
 * v3 response shape. Unlike v1, v3 returns the actual text shape Sefaria
 * stores: Talmud commentary is depth-2 (`string[][]`, one inner array per
 * main-text segment), while the v1 `/api/texts/` endpoint silently flattens
 * to segment 0 only — losing every piece past the first segment. See
 * `flattenPieces` for the unwrap.
 */
interface SefariaV3Response {
  ref: string;
  versions: Array<{
    language?: string;
    actualLanguage?: string;
    text: unknown;
  }>;
}

/**
 * Flatten any depth of nested string arrays into a flat list of non-empty
 * strings. Sefaria stores Talmud commentary as `string[][]` (segment →
 * pieces), Rishonim as `string[]`, and individual snippets as `string`.
 *
 * @internal Exported for unit tests.
 */
export function flattenPieces(text: unknown): string[] {
  if (typeof text === 'string') return text.length > 0 ? [text] : [];
  if (!Array.isArray(text)) return [];
  const out: string[] = [];
  for (const entry of text) {
    if (typeof entry === 'string') {
      if (entry.length > 0) out.push(entry);
    } else if (Array.isArray(entry)) {
      out.push(...flattenPieces(entry));
    }
  }
  return out;
}

/**
 * Flatten a depth-2 Talmud-commentary tree (string[][]: segment → pieces)
 * into parallel `pieces` and `pieceKeys` arrays. Keys use Sefaria's 1-based
 * "S:P" convention so they line up directly with link refs of the form
 * "Rashi on <Tractate> <Daf>:S:P". Empty pieces are skipped on both sides.
 *
 * Non-depth-2 inputs are accepted defensively: a depth-1 string[] is treated
 * as a single-segment commentary (keys "1:1", "1:2", ...). Scalars and other
 * shapes return empty arrays.
 *
 * @internal Exported for unit tests.
 */
export function flattenTalmudCommentaryPieces(text: unknown): { pieces: string[]; keys: string[] } {
  const pieces: string[] = [];
  const keys: string[] = [];
  if (!Array.isArray(text)) return { pieces, keys };
  for (let s = 0; s < text.length; s++) {
    const seg = text[s];
    if (Array.isArray(seg)) {
      // Key off the raw inner index so empty-string entries (which we drop)
      // don't shift the position numbers used by Sefaria's "S:P" refs.
      for (let p = 0; p < seg.length; p++) {
        const entry = seg[p];
        if (typeof entry === 'string' && entry.length > 0) {
          pieces.push(entry);
          keys.push(`${s + 1}:${p + 1}`);
        }
      }
    } else if (typeof seg === 'string' && seg.length > 0) {
      pieces.push(seg);
      keys.push(`${s + 1}:1`);
    }
  }
  return { pieces, keys };
}

/**
 * Pick the version whose `actualLanguage`/`language` matches the requested
 * tag. Sefaria returns versions[] in catalog order, which is not necessarily
 * the language order we asked for.
 *
 * @internal Exported for unit tests.
 */
export function pickV3Version(versions: SefariaV3Response['versions'], lang: 'he' | 'en'): unknown {
  for (const v of versions) {
    const tag = (v.actualLanguage ?? v.language ?? '').toLowerCase();
    if (lang === 'he' && (tag === 'he' || tag === 'hebrew')) return v.text;
    if (lang === 'en' && (tag === 'en' || tag === 'english')) return v.text;
  }
  return undefined;
}

class SefariaAPI {
  async getText(
    ref: string,
    options?: {
      lang?: string;
      version?: string;
      commentary?: boolean;
      context?: number;
    },
  ): Promise<SefariaTextResponse> {
    const params = new URLSearchParams();

    if (options?.lang) params.append('lang', options.lang);
    if (options?.version) params.append('version', options.version);
    if (options?.commentary !== undefined)
      params.append('commentary', options.commentary ? '1' : '0');
    if (options?.context !== undefined) params.append('context', options.context.toString());

    const queryString = params.toString();
    const url = `${SEFARIA_API_BASE}/texts/${ref}${queryString ? `?${queryString}` : ''}`;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch text: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Fetch a ref via the v3 texts endpoint, requesting both Hebrew and English
   * versions in one round-trip. Required for Talmud commentary (Rashi /
   * Tosafot), which v1 silently truncates to its first segment.
   */
  async getTextV3(ref: string): Promise<SefariaV3Response> {
    const url = `${SEFARIA_API_BASE}/v3/texts/${encodeURIComponent(ref)}?version=hebrew&version=english`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch v3 text: ${response.statusText}`);
    }
    return response.json();
  }

  async getRelated(ref: string): Promise<SefariaRelatedResponse> {
    const url = `${SEFARIA_API_BASE}/related/${ref}`;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch related texts: ${response.statusText}`);
    }

    return response.json();
  }

  async getTalmudPageWithCommentaries(tractate: string, page: string): Promise<TalmudPageData> {
    const mainRef = `${tractate}.${page}`;
    const mainTextResponse = await this.getText(mainRef);
    const relatedResponse = await this.getRelated(mainRef);

    const rashiLink = relatedResponse.links.find(
      (link) => link.index_title === `Rashi on ${tractate}` && link.type === 'commentary',
    );

    const tosafotLink = relatedResponse.links.find(
      (link) => link.index_title === `Tosafot on ${tractate}` && link.type === 'commentary',
    );

    // Talmud commentary lives at depth-2 (`he: string[][]`); v1 only returns
    // segment 0. v3 preserves the full shape — we flatten to one piece per
    // lemma so the renderer's anchor markers map 1:1 to actual Rashi /
    // Tosafot entries.
    //
    // We build the daf-level ref ourselves rather than using
    // `rashiLink.ref` directly — Sefaria's /api/related returns segment-
    // anchored refs like "Rashi on Chullin 21a:1:1" which would narrow the
    // v3 fetch to one piece. The link presence is still our existence
    // check, but the ref we pass is the whole-daf ref.
    const rashiRef = `Rashi on ${tractate} ${page}`;
    const tosafotRef = `Tosafot on ${tractate} ${page}`;
    const [rashiV3, tosafotV3] = await Promise.all([
      rashiLink
        ? this.getTextV3(rashiRef).catch((e) => {
            console.warn('Failed to fetch Rashi:', e);
            return null;
          })
        : Promise.resolve(null),
      tosafotLink
        ? this.getTextV3(tosafotRef).catch((e) => {
            console.warn('Failed to fetch Tosafot:', e);
            return null;
          })
        : Promise.resolve(null),
    ]);

    const formatText = (text: string | string[]): string => {
      return Array.isArray(text) ? text.join(' ') : text;
    };
    const buildCommentary = (data: SefariaV3Response | null) => {
      if (!data) return undefined;
      const heFlat = flattenTalmudCommentaryPieces(pickV3Version(data.versions, 'he'));
      const enPieces = flattenPieces(pickV3Version(data.versions, 'en'));
      if (heFlat.pieces.length === 0 && enPieces.length === 0) return undefined;
      return {
        hebrew: heFlat.pieces.join(' '),
        english: enPieces.join(' '),
        pieces: heFlat.pieces.length > 0 ? heFlat.pieces : undefined,
        pieceKeys: heFlat.keys.length > 0 ? heFlat.keys : undefined,
      };
    };

    return {
      mainText: {
        hebrew: formatText(mainTextResponse.he),
        english: formatText(mainTextResponse.text),
      },
      rashi: buildCommentary(rashiV3),
      tosafot: buildCommentary(tosafotV3),
    };
  }

  /**
   * Fetch classical Rishonim commentary on a given amud (Rashba, Ritva,
   * Ramban, Meiri/Beit HaBechira, Rosh, Maharsha, Chidushei Aggadot).
   * Returns only the commentators Sefaria has for this tractate+page.
   */
  /**
   * Rishonim on the daf, ONE item per comment, anchored to the segment(s)
   * Sefaria links it to. Driven by /api/related (whose Commentary links carry
   * `ref` = the comment and `anchorRef` = the daf segment) rather than the old
   * `"<book> on <daf>"` whole-daf blob — so each comment lands on its line, and
   * chapter-structured books like the Rosh anchor correctly instead of
   * resolving to the wrong sugya.
   */
  async fetchRishonim(
    tractate: string,
    page: string,
    opts: { maxPerBook?: number } = {},
  ): Promise<RishonimBundle> {
    const maxPerBook = opts.maxPerBook ?? 30;
    const ref = `${tractate}.${page}`;
    const related = await this.getRelated(ref).catch(() => null);
    if (!related) return [];
    const byBook = new Map<string, { ref: string; anchorRef: string }[]>();
    for (const l of related.links) {
      // Sefaria files Ohr Zarua under Halakhah rather than Commentary; include it here.
      const isOhrZarua = l.category === 'Halakhah' && /^(?:Ohr|Or) Zarua\b/.test(l.index_title);
      if (l.category !== 'Commentary' && !isOhrZarua) continue;
      const label = rishonLabel(l.index_title, tractate);
      if (!label) continue;
      const arr = byBook.get(label) ?? [];
      if (arr.length < maxPerBook && !arr.some((x) => x.ref === l.ref))
        arr.push({ ref: l.ref, anchorRef: l.anchorRef });
      byBook.set(label, arr);
    }
    const workItems = Array.from(byBook.entries()).flatMap(([label, links]) =>
      links.map((link) => ({ label, ...link })),
    );
    const out: RishonComment[] = [];
    // Batch requests so raising maxPerBook doesn't trigger Sefaria burst throttling.
    for (let i = 0; i < workItems.length; i += 10) {
      await Promise.all(
        workItems.slice(i, i + 10).map(async ({ label, ref: cref, anchorRef }) => {
          const range = parseAnchorRefRange(anchorRef);
          if (!range) return;
          const t = await this.getText(cref).catch(() => null);
          if (!t) return;
          const hebrew = Array.isArray(t.he) ? t.he.join(' ') : (t.he ?? '');
          const english = Array.isArray(t.text) ? t.text.join(' ') : (t.text ?? '');
          if (hebrew || english) {
            out.push({
              label,
              ref: cref,
              hebrew,
              english,
              segStart: range.start - 1,
              segEnd: range.end - 1,
            });
          }
        }),
      );
    }
    out.sort((a, b) => a.segStart - b.segStart || a.label.localeCompare(b.label));
    return out;
  }

  /**
   * Fetch halachic codifications (Mishneh Torah / Rambam, Shulchan Aruch,
   * Tur) that Sefaria links to a given amud, each with the exact text of the
   * cited halacha / seif and every daf line that links to it. Returns up to N
   * snippets per codification book, grouped by book title.
   */
  async fetchHalachicRefs(
    tractate: string,
    page: string,
    opts: { maxPerBook?: number } = {},
  ): Promise<HalachicRefBundle> {
    const maxPerBook = opts.maxPerBook ?? 30;
    const ref = `${tractate}.${page}`;
    const related = await this.getRelated(ref).catch(() => null);
    if (!related) return {};
    const halakhahLinks = related.links.filter((l) => l.category === 'Halakhah');
    // Keep every anchorRef per ref so a snippet can be matched to the daf lines
    // it codifies, and its link `type` so we can flag the Ein Mishpat / Ner
    // Mitzvah refs — the classical, authoritative codification index (vs. looser
    // topical Halakhah links). A ref can appear under several link types; once
    // any of them is Ein Mishpat the ref is authoritative.
    const grouped = new Map<string, { ref: string; anchorRefs: string[]; einMishpat: boolean }[]>();
    for (const link of halakhahLinks) {
      const book = link.index_title;
      const refs = grouped.get(book) ?? [];
      const einMishpat = isEinMishpatLinkType(link.type);
      const existing = refs.find((r) => r.ref === link.ref);
      if (existing) {
        existing.einMishpat = existing.einMishpat || einMishpat;
        if (!existing.anchorRefs.includes(link.anchorRef)) existing.anchorRefs.push(link.anchorRef);
      } else refs.push({ ref: link.ref, anchorRefs: [link.anchorRef], einMishpat });
      grouped.set(book, refs);
    }
    const out: HalachicRefBundle = {};
    await Promise.all(
      Array.from(grouped.entries()).map(async ([book, refs]) => {
        // Ein Mishpat refs are the authoritative codifications — keep them
        // ahead of looser topical links when capping per book.
        const ordered = [...refs].sort((a, b) => Number(b.einMishpat) - Number(a.einMishpat));
        const capped = ordered.slice(0, maxPerBook);
        // context=0: without it the v1 texts API returns the WHOLE chapter / siman
        // around the ref (Rambam, Reading the Shema 1:9 came back as all of
        // chapter 1, ~39k chars), so the snippet was never the cited halacha.
        const texts: Array<{ link: (typeof capped)[number]; t: SefariaTextResponse | null }> = [];
        for (let i = 0; i < capped.length; i += 10) {
          const batch = await Promise.all(
            capped.slice(i, i + 10).map(async (r) => ({
              link: r,
              t: await this.getText(r.ref, { context: 0 }).catch(() => null),
            })),
          );
          texts.push(...batch);
        }
        const snippets: HalachicSnippet[] = [];
        for (const { link, t } of texts) {
          if (!t) continue;
          const hebrew = Array.isArray(t.he) ? t.he.join(' ') : (t.he ?? '');
          const english = Array.isArray(t.text) ? t.text.join(' ') : (t.text ?? '');
          const anchors = link.anchorRefs
            .map(parseAnchorRefRange)
            .filter((r): r is { start: number; end: number } => r !== null)
            .map((r) => ({ segStart: r.start - 1, segEnd: r.end - 1 }))
            .sort((a, b) => a.segStart - b.segStart);
          if (hebrew || english) {
            snippets.push({
              ref: t.ref,
              heRef: t.heRef ?? '',
              hebrew,
              english,
              segStart: anchors[0]?.segStart,
              segEnd: anchors[0]?.segEnd,
              anchors: anchors.length ? anchors : undefined,
              einMishpat: link.einMishpat || undefined,
            });
          }
        }
        if (snippets.length) out[book] = snippets;
      }),
    );
    return out;
  }

  /**
   * Reverse derivation ("where it comes from"): given a CODE ref (a Mishneh
   * Torah / Tur / Shulchan Aruch citation), return the Talmud + Tanakh sources
   * Sefaria links it to — the gemara dapim (and biblical verses) the codified
   * law rests on. The inverse of `fetchHalachicRefs`. Returns the raw
   * `{ ref, category }` links; `buildDerivation` (src/lib/halacha/codifiers)
   * classifies + dedupes them. Returns [] on any fetch error.
   */
  async fetchCodeSources(
    codeRef: string,
  ): Promise<Array<{ ref: string; category: string; einMishpat?: boolean }>> {
    const related = await this.getRelated(codeRef).catch(() => null);
    if (!related) return [];
    return related.links
      .filter((l) => l.category === 'Talmud' || l.category === 'Tanakh')
      .map((l) => ({
        ref: l.ref,
        category: l.category,
        einMishpat: isEinMishpatLinkType(l.type) || undefined,
      }));
  }

  /**
   * Forward Talmud↔Talmud parallels for a gemara daf — the "related gemaras"
   * apparatus (Mesorat HaShas + Sefaria's editorial parallels), surfaced as
   * `category: "Talmud"` links on /api/related. The inverse direction of
   * `fetchCodeSources` (which reads the same category from a CODE ref). Each
   * kept link carries its `anchorRef` (the segment on THIS daf) + `ref` (the
   * parallel passage); the projection to coordinates lives in parallels.ts.
   *
   * Lets `getRelated` throw on failure — the caller's cache wrapper
   * distinguishes "no parallels" (cache an empty array) from "fetch failed"
   * (don't cache, retry later).
   */
  /**
   * Parallel-passage candidates for the daf's aggadot: every passage Sefaria
   * links to a line of the daf that could be a parallel (Mesorat HaShas,
   * Yerushalmi, Tosefta, Midrash, Mishnah, Tanakh), with every line it is linked
   * from and its exact text (context=0), trimmed. Capped per daf, preferring the
   * sources most likely to hold a real parallel.
   */
  async fetchParallelCandidates(
    tractate: string,
    page: string,
    opts: { maxRefs?: number; textCap?: number } = {},
  ): Promise<ParallelCandidate[]> {
    const maxRefs = opts.maxRefs ?? 80;
    const textCap = opts.textCap ?? 1500;
    const related = await this.getRelated(`${tractate}.${page}`);
    const byRef = new Map<string, ParallelCandidate>();
    for (const l of related.links) {
      const source = classifyParallelLink(l, { tractate, page });
      if (!source) continue;
      const range = parseAnchorRefRange(l.anchorRef ?? '');
      if (!range) continue;
      const anchor = { segStart: range.start - 1, segEnd: range.end - 1 };
      const c = byRef.get(l.ref);
      if (!c) {
        byRef.set(l.ref, { ref: l.ref, source, anchors: [anchor], hebrew: '', english: '' });
      } else if (
        !c.anchors.some((a) => a.segStart === anchor.segStart && a.segEnd === anchor.segEnd)
      ) {
        c.anchors.push(anchor);
      }
    }
    const picked = [...byRef.values()]
      .sort(
        (a, b) => PARALLEL_SOURCE_ORDER.indexOf(a.source) - PARALLEL_SOURCE_ORDER.indexOf(b.source),
      )
      .slice(0, maxRefs);
    const trim = (s: string) => (s.length > textCap ? `${s.slice(0, textCap - 1)}…` : s);
    const flat = (x: unknown): string =>
      Array.isArray(x) ? x.map(flat).join(' ') : typeof x === 'string' ? x : '';
    // Small batches: a busy daf links dozens of passages, and Sefaria throttles bursts.
    for (let i = 0; i < picked.length; i += 8) {
      await Promise.all(
        picked.slice(i, i + 8).map(async (c) => {
          const t = await this.getText(c.ref, { context: 0 }).catch(() => null);
          if (!t) return;
          c.hebrew = trim(cleanCodeText(flat(t.he)));
          c.english = trim(cleanCodeText(flat(t.text)));
        }),
      );
    }
    return picked.filter((c) => c.hebrew || c.english);
  }

  async fetchTalmudParallels(tractate: string, page: string): Promise<TalmudParallel[]> {
    const ref = `${tractate}.${page}`;
    const related = await this.getRelated(ref);
    const out: TalmudParallel[] = [];
    const seen = new Set<string>();
    for (const l of related.links) {
      if (l.category !== 'Talmud') continue;
      if (!l.ref || !l.anchorRef) continue;
      const dedup = `${l.anchorRef}|${l.ref}`;
      if (seen.has(dedup)) continue;
      seen.add(dedup);
      out.push({ anchorRef: l.anchorRef, targetRef: l.ref });
    }
    return out;
  }

  /**
   * Fetch the Mishnayot that the gemara on this daf is discussing. Sefaria's
   * /api/related surfaces these as `category: "Mishnah"` links — typically
   * 1-2 per daf, with `type: "mishnah in talmud"` marking the canonical
   * "this gemara discusses this mishna" anchor (other types like
   * "mesorat hashas" are cross-references and excluded).
   *
   * `anchorRef` (e.g. "Berakhot 2a:1-5") is parsed into 0-indexed segment
   * bounds against the gemara so callers can match against an argument's
   * (startSegIdx, endSegIdx) range without re-parsing.
   */
  async fetchMishnaForDaf(tractate: string, page: string): Promise<MishnaBundle> {
    const ref = `${tractate}.${page}`;
    const related = await this.getRelated(ref).catch(() => null);
    if (!related) return [];

    const mishnaLinks = related.links.filter(
      (l) => l.category === 'Mishnah' && l.type === 'mishnah in talmud',
    );
    if (mishnaLinks.length === 0) return [];

    // Dedupe by mishna ref — same mishna can appear with multiple anchorRef
    // entries (different anchor types or sub-segments). Keep the widest
    // anchor range we see.
    const byRef = new Map<string, { anchorStart: number; anchorEnd: number; anchorRef: string }>();
    for (const l of mishnaLinks) {
      const range = parseAnchorRefRange(l.anchorRef);
      if (!range) continue;
      const existing = byRef.get(l.ref);
      if (!existing) {
        byRef.set(l.ref, {
          anchorStart: range.start,
          anchorEnd: range.end,
          anchorRef: l.anchorRef,
        });
      } else {
        if (range.start < existing.anchorStart) existing.anchorStart = range.start;
        if (range.end > existing.anchorEnd) existing.anchorEnd = range.end;
      }
    }

    const out: MishnaBundle = [];
    await Promise.all(
      Array.from(byRef.entries()).map(async ([mishnaRef, anchor]) => {
        try {
          const t = await this.getText(mishnaRef);
          const hebrew = Array.isArray(t.he) ? t.he.join(' ') : (t.he ?? '');
          const english = Array.isArray(t.text) ? t.text.join(' ') : (t.text ?? '');
          if (!hebrew && !english) return;
          out.push({
            ref: mishnaRef,
            anchorRef: anchor.anchorRef,
            anchorStartSeg: anchor.anchorStart - 1, // Sefaria 1-indexed → mark 0-indexed
            anchorEndSeg: anchor.anchorEnd - 1,
            hebrew,
            english,
          });
        } catch {
          // skip on fetch failure
        }
      }),
    );
    out.sort((a, b) => a.anchorStartSeg - b.anchorStartSeg);
    return out;
  }

  /**
   * The Jerusalem Talmud passages that directly parallel a Bavli daf.
   *
   * Sefaria's /api/related does NOT carry Bavli↔Yerushalmi sugya parallels as
   * links, so we locate them through the MISHNAH the two Talmuds share: the
   * mishnayot anchored to this daf give us a perek:mishnah, and the Yerushalmi
   * on that same mishnah ("Jerusalem Talmud <Tractate> <perek>:<halacha>") is
   * the parallel discussion. We fetch its real Hebrew+English so a producer can
   * contrast the two against the source text, not from memory.
   *
   * Tractates with no Yerushalmi (most of Kodashim/Taharot) simply have every
   * getText fail → an empty bundle, which is correct (no parallel to show).
   */
  async fetchYerushalmiForDaf(tractate: string, page: string): Promise<YerushalmiBundle> {
    const ref = `${tractate}.${page}`;
    const related = await this.getRelated(ref).catch(() => null);
    if (!related) return [];

    const mishnaLinks = related.links.filter(
      (l) => l.category === 'Mishnah' && l.type === 'mishnah in talmud',
    );
    if (mishnaLinks.length === 0) return [];

    // Build the parallel Yerushalmi ref from each shared mishnah. The mishnah
    // ref carries Sefaria's canonical tractate spelling ("Mishnah Bava Kamma
    // 1:1"); reuse it so the Yerushalmi ref matches Sefaria's index. Dedupe by
    // Yerushalmi ref, keeping the widest Bavli anchor range we see.
    const byYRef = new Map<
      string,
      { mishnahRef: string; anchorStart: number; anchorEnd: number }
    >();
    for (const l of mishnaLinks) {
      const segRange = parseAnchorRefRange(l.anchorRef);
      const m = l.ref.match(/^Mishnah (.+?) (\d+):(\d+)/);
      if (!segRange || !m) continue;
      const yRef = `Jerusalem Talmud ${m[1]} ${m[2]}:${m[3]}`;
      const existing = byYRef.get(yRef);
      if (!existing) {
        byYRef.set(yRef, {
          mishnahRef: l.ref,
          anchorStart: segRange.start,
          anchorEnd: segRange.end,
        });
      } else {
        if (segRange.start < existing.anchorStart) existing.anchorStart = segRange.start;
        if (segRange.end > existing.anchorEnd) existing.anchorEnd = segRange.end;
      }
    }
    if (byYRef.size === 0) return [];

    const out: YerushalmiBundle = [];
    await Promise.all(
      Array.from(byYRef.entries()).map(async ([yRef, anchor]) => {
        try {
          const t = await this.getText(yRef);
          if (t.error) return;
          const hebrew = Array.isArray(t.he) ? t.he.join(' ') : (t.he ?? '');
          const english = Array.isArray(t.text) ? t.text.join(' ') : (t.text ?? '');
          if (!hebrew && !english) return;
          out.push({
            ref: t.ref ?? yRef,
            heRef: t.heRef ?? '',
            mishnahRef: anchor.mishnahRef,
            anchorStartSeg: anchor.anchorStart - 1, // Sefaria 1-indexed → mark 0-indexed
            anchorEndSeg: anchor.anchorEnd - 1,
            hebrew,
            english,
          });
        } catch {
          // skip on fetch failure (e.g. a tractate with no Yerushalmi)
        }
      }),
    );
    out.sort((a, b) => a.anchorStartSeg - b.anchorStartSeg);
    return out;
  }

  /**
   * Walk the commentary chain off a Shulchan Aruch reference.
   *
   * Sefaria links Gemara → SA refs directly, but the Acharonim commentary
   * (Mishnah Berurah, Biur Halakhah, Sha'ar HaTziyun, Magen Avraham,
   * Turei Zahav, Siftei Kohen, Ba'er Heitev, etc.) lives on the SA ref
   * side — not the Gemara side. To surface them we need a second-step
   * traversal: take a SA ref like "Shulchan Arukh, Orach Chayim 235:1",
   * hit /api/related on it, and filter to the post-medieval commentaries.
   *
   * Returns one SaCommentarySnippet per commentary book, with concatenated
   * Hebrew + English text of matching passages. Empty object if no SA-
   * commentary is linked for this ref (e.g. obscure simanim).
   */
  async fetchSaCommentary(
    saRef: string,
    opts: { maxPerBook?: number } = {},
  ): Promise<SaCommentaryBundle> {
    const maxPerBook = opts.maxPerBook ?? 4;
    const related = await this.getRelated(saRef).catch(() => null);
    if (!related) return {};

    // Known SA-commentary books across OC, YD, EH, and CM, mapped from Sefaria
    // index_title prefixes to canonical display labels. Sefaria spells several
    // titles differently from common transliteration (e.g. "Biur Halacha",
    // "Kaf HaChayim", "Ba'er Hetev"), so aliases normalize to one key.
    const SA_COMMENTARY_BOOKS: ReadonlyArray<readonly [prefix: string, label: string]> = [
      ['Mishnah Berurah', 'Mishnah Berurah'],
      ['Biur Halacha', 'Biur Halacha'],
      ['Biur Halakhah', 'Biur Halacha'],
      ["Sha'ar HaTziyun", "Sha'ar HaTziyun"],
      ['Beur HaGra', 'Beur HaGra'],
      ['Magen Avraham', 'Magen Avraham'],
      ['Turei Zahav', 'Taz'],
      ['Taz', 'Taz'],
      ['Siftei Kohen', 'Shach'],
      ['Shach', 'Shach'],
      ['Kaf HaChayim', 'Kaf HaChayim'],
      ['Kaf HaChaim', 'Kaf HaChayim'],
      ['Arukh HaShulchan', 'Arukh HaShulchan'],
      ["Ba'er Hetev", "Ba'er Hetev"],
      ["Ba'er Heitev", "Ba'er Hetev"],
      ["Sha'arei Teshuvah", "Sha'arei Teshuvah"],
      ['Pitchei Teshuva', 'Pitchei Teshuva'],
      ['Pithei Teshuva', 'Pitchei Teshuva'],
      ['Beit Shmuel', 'Beit Shmuel'],
      ['Chelkat Mechokek', 'Chelkat Mechokek'],
      ["Me'irat Einayim", 'Sema'],
      ['Meirat Einayim', 'Sema'],
      ['Sema', 'Sema'],
      ['Ketzot HaChoshen', 'Ketzot HaChoshen'],
      ['Netivot HaMishpat', 'Netivot HaMishpat'],
      ['Eliyah Rabbah', 'Eliyah Rabbah'],
      ['Rabbi Akiva Eiger', 'Rabbi Akiva Eiger'],
      ['Kereti', 'Kereti'],
      ['Peleti', 'Peleti'],
      ['Urim VeTumim', 'Urim VeTumim'],
      ['Beit Meir', 'Beit Meir'],
      ['Chokhmat Shlomo', 'Chokhmat Shlomo'],
      ["Be'er HaGolah", "Be'er HaGolah"],
      ['Levushei Serad', 'Levushei Serad'],
      ['Yad Avraham', 'Yad Avraham'],
      ['Yad Ephraim', 'Yad Ephraim'],
      ['Ateret Zekenim', 'Ateret Zekenim'],
      ['Kessef HaKodashim', 'Kessef HaKodashim'],
      ['Beit Yosef', 'Beit Yosef'],
      ['Chayei Adam', 'Chayei Adam'],
      ['Chochmat Adam', 'Chochmat Adam'],
      ['Kitzur Shulchan Arukh', 'Kitzur Shulchan Arukh'],
      ['Pri Megadim', 'Pri Megadim'],
      ['Mishbetzot Zahav', 'Mishbetzot Zahav'],
      ['Eshel Avraham', 'Eshel Avraham'],
    ];

    const byBook = new Map<string, string[]>();
    for (const link of related.links) {
      const title = link.index_title || '';
      for (const [prefix, label] of SA_COMMENTARY_BOOKS) {
        if (
          title === prefix ||
          title.startsWith(`${prefix},`) ||
          title.startsWith(`${prefix} on`)
        ) {
          const refs = byBook.get(label) ?? [];
          if (!refs.includes(link.ref)) refs.push(link.ref);
          byBook.set(label, refs);
          break;
        }
      }
    }

    const out: SaCommentaryBundle = {};
    await Promise.all(
      Array.from(byBook.entries()).map(async ([book, refs]) => {
        const capped = refs.slice(0, maxPerBook);
        // context=0 returns just the cited seif-katan instead of the whole siman.
        const texts = await Promise.all(
          capped.map((r) => this.getText(r, { context: 0 }).catch(() => null)),
        );
        const hebrewParts: string[] = [];
        const englishParts: string[] = [];
        const refParts: string[] = [];
        for (const t of texts) {
          if (!t) continue;
          const hebrew = Array.isArray(t.he) ? t.he.join(' ') : (t.he ?? '');
          const english = Array.isArray(t.text) ? t.text.join(' ') : (t.text ?? '');
          if (hebrew) hebrewParts.push(hebrew);
          if (english) englishParts.push(english);
          if (t.ref) refParts.push(t.ref);
        }
        if (hebrewParts.length || englishParts.length) {
          out[book] = {
            hebrew: hebrewParts.join('\n\n'),
            english: englishParts.join('\n\n'),
            ref: refParts.join(' | '),
          };
        }
      }),
    );
    return out;
  }
  async fetchDafTopics(ref: string, maxSourcesPerTopic = 10): Promise<SefariaTopicBundle> {
    // 1. Use /api/related/{ref}?lang=en which returns a `topics` array with
    //    full topic metadata (slug, title, description, tfidf, anchorRef).
    //    /api/ref-topic-links requires a specific `?lang=` and is redundant.
    const relatedUrl = `${SEFARIA_API_BASE}/related/${ref}?lang=en`;
    const relatedRes = await fetch(relatedUrl);
    if (!relatedRes.ok) return [];
    const related = (await relatedRes.json()) as {
      topics?: Array<{
        topic: string;
        title?: { en?: string; he?: string };
        description?: { en?: string };
        descriptions?: { en?: { title?: string; prompt?: string } };
        order?: { tfidf?: number; curatedPrimacy?: { en?: number } };
        anchorRef?: string;
      }>;
    };
    const topicLinks = related.topics;
    if (!Array.isArray(topicLinks) || topicLinks.length === 0) return [];

    // Dedupe by slug, keep highest-ranked entry. Rank by tfidf primarily,
    // then by curatedPrimacy as a tiebreaker. Keep top 8.
    const bySlug = new Map<string, (typeof topicLinks)[number]>();
    for (const t of topicLinks) {
      const existing = bySlug.get(t.topic);
      if (!existing) {
        bySlug.set(t.topic, t);
        continue;
      }
      const curScore = (t.order?.tfidf ?? 0) + (t.order?.curatedPrimacy?.en ?? 0) * 0.1;
      const oldScore =
        (existing.order?.tfidf ?? 0) + (existing.order?.curatedPrimacy?.en ?? 0) * 0.1;
      if (curScore > oldScore) bySlug.set(t.topic, t);
    }
    const ranked = Array.from(bySlug.values())
      .sort((a, b) => (b.order?.tfidf ?? 0) - (a.order?.tfidf ?? 0))
      .slice(0, 8);

    // 2. For each topic slug, fetch topic page (with refs). Prefer the
    //    curator title + prompt over the raw topic title when available.
    const out: SefariaTopicBundle = [];
    await Promise.all(
      ranked.map(async (lnk) => {
        try {
          const tUrl = `${SEFARIA_API_BASE}/topics/${encodeURIComponent(lnk.topic)}?with_refs=1&annotate_time_period=0&annotate_links=0`;
          const res = await fetch(tUrl);
          if (!res.ok) return;
          const body = (await res.json()) as {
            slug?: string;
            primaryTitle?: { en?: string; he?: string };
            description?: { en?: string };
            refs?: Array<{
              ref: string;
              linkType?: string;
              order?: { tfidf?: number; curatedPrimacy?: { en?: number }; pr?: number };
              descriptions?: { en?: { title?: string; prompt?: string } };
            }>;
          };
          const sources: Array<{ ref: string; category?: string; order?: number }> = [];
          if (Array.isArray(body.refs)) {
            const seen = new Set<string>();
            // Dedupe by ref; prefer the highest-ranked entry.
            const byRef = new Map<string, (typeof body.refs)[number]>();
            for (const r of body.refs) {
              if (!r.ref) continue;
              const cur = r.order?.tfidf ?? 0;
              const old = byRef.get(r.ref)?.order?.tfidf ?? 0;
              if (!byRef.has(r.ref) || cur > old) byRef.set(r.ref, r);
            }
            const ranked = Array.from(byRef.values()).sort(
              (a, b) => (b.order?.tfidf ?? 0) - (a.order?.tfidf ?? 0),
            );
            for (const r of ranked) {
              if (seen.has(r.ref)) continue;
              seen.add(r.ref);
              sources.push({
                ref: r.ref,
                category: r.linkType,
                order: r.order?.curatedPrimacy?.en ?? r.order?.tfidf,
              });
            }
          }
          const capped = sources.slice(0, maxSourcesPerTopic);
          out.push({
            slug: body.slug ?? lnk.topic,
            titleEn: lnk.descriptions?.en?.title ?? lnk.title?.en ?? body.primaryTitle?.en,
            titleHe: lnk.title?.he ?? body.primaryTitle?.he,
            description:
              lnk.descriptions?.en?.prompt ?? lnk.description?.en ?? body.description?.en,
            sources: capped,
          });
        } catch {
          // skip on error
        }
      }),
    );
    return out;
  }

  /**
   * Tanakh verses Sefaria links to a daf's segments. Used to ground the
   * `pesukim` mark so explicit citations are not missed and canonical Sefaria
   * refs are copied verbatim rather than recalled from memory.
   */
  async fetchDafTanakhLinks(tractate: string, page: string): Promise<DafTanakhLink[]> {
    const related = await this.getRelated(`${tractate}.${page}`).catch(() => null);
    if (!related) return [];
    const seen = new Set<string>();
    const out: DafTanakhLink[] = [];
    for (const l of related.links) {
      if (l.category !== 'Tanakh') continue;
      const ref = (l.ref ?? '').trim();
      if (!isCanonicalTanakhRef(ref)) continue;
      const range = parseAnchorRefRange(l.anchorRef ?? '');
      if (!range) continue;
      const segStart = range.start - 1;
      const segEnd = range.end - 1;
      const dedup = `${ref}|${segStart}|${segEnd}`;
      if (seen.has(dedup)) continue;
      seen.add(dedup);
      out.push({ ref, segStart, segEnd, ...(l.type ? { type: l.type } : {}) });
    }
    out.sort((a, b) => a.segStart - b.segStart || a.ref.localeCompare(b.ref));
    return out;
  }

  /**
   * Classical Tanach commentaries (Rashi, Ramban, Ibn Ezra, Rashbam, Radak,
   * Sforno, Metzudat David, Metzudat Zion, Malbim, Or HaChaim, Haamek Davar,
   * Kli Yakar, Chizkuni, Daat Zkenim, Ralbag, Rav Hirsch, Shadal, Gur Aryeh)
   * plus Torah Temimah (Torah, Psalms, and Megillot) linked to a single verse.
   * Cached globally per verse ref.
   */
  async fetchPasukCommentaries(verseRef: string): Promise<PasukCommentaryBundle> {
    const related = await this.getRelated(verseRef).catch(() => null);
    if (!related) return { commentaries: {} };

    const TANACH_COMMENTARY_PREFIXES: ReadonlyArray<readonly [prefix: string, label: string]> = [
      ['Rashi on ', 'Rashi'],
      ['Ramban on ', 'Ramban'],
      ['Ibn Ezra on ', 'Ibn Ezra'],
      ['Rashbam on ', 'Rashbam'],
      ['Radak on ', 'Radak'],
      ['Sforno on ', 'Sforno'],
      ['Metzudat David on ', 'Metzudat David'],
      ['Metzudat Zion on ', 'Metzudat Zion'],
      ['Malbim on ', 'Malbim'],
      ['Malbim Beur Hamilot on ', 'Malbim'],
      ['Or HaChaim on ', 'Or HaChaim'],
      ['Haamek Davar on ', 'Haamek Davar'],
      ['Kli Yakar on ', 'Kli Yakar'],
      ['Chizkuni,', 'Chizkuni'],
      ['Chizkuni on ', 'Chizkuni'],
      ['Daat Zkenim on ', 'Daat Zkenim'],
      ['Ralbag on ', 'Ralbag'],
      ['Ralbag ', 'Ralbag'],
      ['Rav Hirsch on ', 'Rav Hirsch'],
      ['Shadal on ', 'Shadal'],
      ['Gur Aryeh on ', 'Gur Aryeh'],
    ];

    const byBook = new Map<string, string[]>();
    const torahTemimahRefs: string[] = [];
    for (const l of related.links) {
      const title = l.index_title ?? '';
      if (title.startsWith('Torah Temimah')) {
        if (torahTemimahRefs.length < 3 && !torahTemimahRefs.includes(l.ref)) {
          torahTemimahRefs.push(l.ref);
        }
        continue;
      }
      if (l.category !== 'Commentary') continue;
      for (const [prefix, label] of TANACH_COMMENTARY_PREFIXES) {
        if (title.startsWith(prefix)) {
          const refs = byBook.get(label) ?? [];
          if (refs.length < 2 && !refs.includes(l.ref)) refs.push(l.ref);
          byBook.set(label, refs);
          break;
        }
      }
    }

    const fetchGroup = async (refs: string[]): Promise<CommentatorSnippet | null> => {
      const texts = await Promise.all(
        refs.map((r) => this.getText(r, { context: 0 }).catch(() => null)),
      );
      const heParts: string[] = [];
      const enParts: string[] = [];
      const refParts: string[] = [];
      for (const t of texts) {
        if (!t) continue;
        const he = cleanCodeText(Array.isArray(t.he) ? t.he.join(' ') : (t.he ?? ''));
        const en = cleanCodeText(Array.isArray(t.text) ? t.text.join(' ') : (t.text ?? ''));
        if (he) heParts.push(he);
        if (en) enParts.push(en);
        if (t.ref) refParts.push(t.ref);
      }
      if (!heParts.length && !enParts.length) return null;
      return {
        hebrew: heParts.join('\n'),
        english: enParts.join('\n'),
        ref: refParts.join(' | '),
      };
    };

    const commentaries: Record<string, CommentatorSnippet> = {};
    const [tt] = await Promise.all([
      torahTemimahRefs.length ? fetchGroup(torahTemimahRefs) : Promise.resolve(null),
      ...Array.from(byBook.entries()).map(async ([label, refs]) => {
        const snip = await fetchGroup(refs);
        if (snip) commentaries[label] = snip;
      }),
    ]);

    return {
      commentaries,
      ...(tt ? { torahTemimah: tt } : {}),
    };
  }
}

export const sefariaAPI = new SefariaAPI();
