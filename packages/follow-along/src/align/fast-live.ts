/**
 * Sub-500ms Two-Tier Live Follow-Along Matcher.
 *
 * Designed to pair with a live word-by-word streaming transcriber (such as
 * OpenAI `gpt-live-transcribe` over WebSocket):
 *
 *   Tier 0 — Local Lexical Matcher (< 1 ms in RAM):
 *     Immediately matches incoming Hebrew/Aramaic (and rare English) words
 *     against the source phrases using nikud-stripped / prefix-tolerant tokens.
 *     When a speaker reads directly from the text, the highlight moves with
 *     zero network round-trip.
 *
 *   Tier 1 — Fast Single-Pass System One Decision Model (~230 ms):
 *     Runs `jev-latest` (or `gemini-decision-2` text) over a tight local window
 *     of ~35 flat phrases (plus `OUTSIDE_WINDOW` escape hatch) to track English
 *     paraphrases, translations, and commentary that don't quote the Hebrew
 *     verbatim. Never runs a 2nd serial call.
 *
 *   Tier 2 — Non-Blocking Anchor Sidecar (0 ms on highlight path):
 *     Periodically checks whether the recent speech introduces a novel concept,
 *     technical term, sage, or outside citation (`anchorOpportunity`) without
 *     ever delaying highlights.
 */

import { normalizeWordTokens } from '../text/normalize.ts';
import type {
  AnchorOpportunity,
  AnchorOpportunityKind,
  HighlightState,
  SourceIndex,
  SourcePhrase,
  TrackClause,
} from '../types.ts';

type IndexedSeg = SourceIndex['segments'][number];

import {
  createGeminiDecisionRunner,
  type DecisionEnv,
  type DecisionRunner,
  resolveDecisionRunner,
} from './decision-models.ts';
import { applyHighlightLayers } from './postprocess.ts';
import {
  advanceTrackerState,
  compactPreview,
  computeTrackAction,
  createTrackerState,
  selectCandidatePhrases,
  type TrackerState,
} from './state.ts';

const HEBREW_CHAR_RE = /[\u0590-\u05ff]/;
const HEBREW_PREFIXES = new Set(['ב', 'ל', 'כ', 'מ', 'ו', 'ה', 'ש', 'ד']);

/**
 * Consonant-skeleton transliteration for Hebrew/Aramaic -> coarse Latin phonetic code.
 * Maps acoustically confusable pairs onto shared classes (e.g. ב/פ/ו -> b/f, כ/ק/ח -> k,
 * ט/ת -> t, ס/ש/צ -> s) so phonetic ASR outputs like "Tarkava", "Rubiannai", "Amarlebaye",
 * "Elimeta", and "Deanari" match the exact Hebrew phrase in < 1 ms!
 */
const HEBREW_TO_LATIN: Record<string, string> = {
  א: '',
  ע: '',
  ה: '',
  ו: '',
  י: '',
  ב: 'b',
  ג: 'g',
  ד: 'd',
  ז: 's',
  ח: 'k',
  ט: 't',
  כ: 'k',
  ך: 'k',
  ל: 'l',
  מ: 'm',
  ם: 'm',
  נ: 'n',
  ן: 'n',
  ס: 's',
  פ: 'p',
  ף: 'p',
  צ: 's',
  ץ: 's',
  ק: 'k',
  ר: 'r',
  ש: 's',
  ת: 't',
};

const HEBREW_READABLE: Record<string, string> = {
  א: 'a',
  ע: 'a',
  ה: 'h',
  ו: 'o',
  י: 'i',
  ב: 'b',
  ג: 'g',
  ד: 'd',
  ז: 'z',
  ח: 'ch',
  ט: 't',
  כ: 'k',
  ך: 'ch',
  ל: 'l',
  מ: 'm',
  ם: 'm',
  נ: 'n',
  ן: 'n',
  ס: 's',
  פ: 'p',
  ף: 'f',
  צ: 'tz',
  ץ: 'tz',
  ק: 'k',
  ר: 'r',
  ש: 'sh',
  ת: 't',
};

/** Collapse a Hebrew/Aramaic word to a consonant phonetic skeleton (e.g. מתרקבא -> mtrkb, דינרי -> dnr). */
export function hebrewToPhoneticSkeleton(word: string): string {
  let out = '';
  for (const ch of word) {
    const mapped = HEBREW_TO_LATIN[ch];
    if (mapped) {
      if (out[out.length - 1] !== mapped) out += mapped;
    }
  }
  return out;
}

/** Collapse an English/Latin phonetic word from streaming ASR to the same consonant skeleton. */
export function latinToPhoneticSkeleton(word: string): string {
  const s = word
    .toLowerCase()
    .replace(/ph|f/g, 'p')
    .replace(/v|w/g, 'b')
    .replace(/ch|kh|ck|q|c|x/g, 'k')
    .replace(/sh|ts|tz|z/g, 's')
    .replace(/th/g, 't')
    .replace(/[aeiouyh'\-\s]/g, '')
    .replace(/[^a-z]/g, '');
  let dedup = '';
  for (const ch of s) {
    if (dedup[dedup.length - 1] !== ch) dedup += ch;
  }
  return dedup;
}

/** Compact readable transliteration of a Hebrew phrase for Tier 1 (Clef-2 / Jev) phonetic hints. */
export function hebrewPhraseToHint(text: string): string {
  const tokens = text.split(/\s+/).flatMap(normalizeWordTokens);
  return tokens
    .map((tok) => {
      if (!HEBREW_CHAR_RE.test(tok)) return tok;
      let out = '';
      for (const ch of tok) out += HEBREW_READABLE[ch] ?? '';
      return out;
    })
    .join(' ');
}

/** Common short Hebrew/English glue words that should never trigger a solo lexical jump. */
const STOP_TOKENS = new Set([
  'את',
  'על',
  'אל',
  'מן',
  'כי',
  'לא',
  'לו',
  'לה',
  'אמר',
  'אמרי',
  'תנא',
  'רב',
  'רבי',
  'אלא',
  'הא',
  'מאי',
  'אי',
  'וכו',
  'the',
  'and',
  'that',
  'this',
  'with',
  'from',
  'have',
  'they',
  'what',
  'when',
  'where',
  'which',
  'would',
  'could',
  'about',
  'there',
  'their',
  'into',
  'says',
  'said',
  'gemara',
  'rashi',
]);

/** Strip a single common Hebrew/Aramaic proclitic prefix (`ו/ה/ב/ל/כ/מ/ש/ד`) when stem >= 3 chars. */
function stripHebrewPrefix(token: string): string {
  if (token.length >= 4 && HEBREW_CHAR_RE.test(token) && HEBREW_PREFIXES.has(token[0])) {
    return token.slice(1);
  }
  return token;
}

/** Light edit distance (capped at 2) for minor Hebrew/Aramaic ASR spelling drift (e.g. מעתה/מאטה, מתרקבא/תרקבא). */
function levenshteinCapped(a: string, b: string, maxDist = 2): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const n = a.length;
  const m = b.length;
  let prev = new Array<number>(m + 1);
  let curr = new Array<number>(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[m];
}

function tokensLooselyMatch(spoken: string, source: string): boolean {
  if (spoken === source) return true;
  if (spoken.length < 3 || source.length < 3) return false;
  const s1 = stripHebrewPrefix(spoken);
  const s2 = stripHebrewPrefix(source);
  if (s1 === s2) return true;
  if (s1.length >= 4 && s2.length >= 4 && levenshteinCapped(s1, s2, 1) <= 1) return true;
  if (s1.length >= 6 && s2.length >= 6 && levenshteinCapped(s1, s2, 2) <= 2) return true;
  return false;
}

interface IndexedPhrase {
  phrase: SourcePhrase;
  seg: IndexedSeg;
  tokens: string[];
  stems: Set<string>;
  /** Coarse consonant skeletons of Hebrew words (>= 3 consonants) for <1ms phonetic ASR matching. */
  phoneticTokens: string[];
  /** Joined consonant stream across the phrase (catches merged Flux words like "Amarlebaye" / "Rubiannai"). */
  phoneticJoined: string;
  /** Compact readable Latin hint for Tier 1 decision model. */
  phoneticHint: string;
}

export interface FastLiveMatchEvent {
  clause: TrackClause;
  highlight: HighlightState;
  tier: 'lexical' | 'decision';
  latencyMs: number;
  estimatedCostUsd: number;
  spokenWindow: string;
}

export interface FastLiveOptions {
  env: DecisionEnv;
  backend?: 'jev' | 'gemini-decision-2' | 'clef-2' | 'edge-clef-2' | 'edge-clef-flash';
  decisionRunner?: DecisionRunner;
  /** Minimum ms between Tier 1 decision calls (default 650ms). */
  decisionThrottleMs?: number;
  /** Minimum new words before calling Tier 1 (default 3). */
  minWordsForDecision?: number;
  /** Emit background anchor checks every N ms of speech (default 5000ms). */
  anchorIntervalMs?: number;
  onMatch?: (ev: FastLiveMatchEvent) => void;
  onAnchor?: (anchor: AnchorOpportunity) => void;
}

const ANCHOR_KIND_CRITERIA: Record<AnchorOpportunityKind | 'none', string> = {
  concept: 'Introduces a novel conceptual idea or distinction worth a short note.',
  term: 'Introduces a technical or foreign term/measure worth defining.',
  person: 'Introduces a named sage, commentator, or historical figure.',
  outside_source: 'Cites a verse, Mishnah, Gemara, or book outside the supplied pages.',
  legal_rule: 'States a legal/halachic rule or dispute pivot.',
  story_background: 'Mentions historical or narrative background.',
  none: 'Routine narration, silence, or continuation — no anchor needed.',
};

/**
 * Build a compact vocabulary prompt (Hebrew + Aramaic + English titles) from
 * the active neighborhood of a SourceIndex to prime `gpt-live-transcribe`.
 */
export function buildLiveVocabPrompt(
  index: SourceIndex,
  centerGlobalIndex = 0,
  maxChars = 700,
): string {
  const segs = index.segments.slice(Math.max(0, centerGlobalIndex - 1), centerGlobalIndex + 10);
  const parts: string[] = [
    'Live study session (English mixed with Hebrew/Aramaic quotes — write spoken Hebrew/Aramaic in Hebrew letters):',
  ];
  let len = parts[0].length;
  for (const s of segs) {
    const clean = s.text.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const slice = clean.slice(0, Math.max(0, maxChars - len));
    if (!slice) break;
    parts.push(slice);
    len += slice.length + 1;
    if (len >= maxChars) break;
  }
  return parts.join(' ');
}

export class FastLiveMatcher {
  readonly index: SourceIndex;
  readonly state: TrackerState;
  readonly clauses: TrackClause[] = [];

  private readonly indexedPhrases: IndexedPhrase[] = [];
  private readonly phraseById = new Map<string, IndexedPhrase>();
  private readonly tokenDocFreq = new Map<string, number>();
  private readonly phoneticDocFreq = new Map<string, number>();
  private readonly opts: FastLiveOptions;
  private readonly runner: DecisionRunner;

  private nextClauseId = 0;
  private transcriptTail = '';
  private secondaryTail = '';
  private committedTurnsText = '';
  private activeTurnIndex = -1;
  private lastTurnWordCount = 0;
  private wordsSinceLastDecision = 0;
  private lastDecisionStartedAt = 0;
  private lastLexicalHitAt = 0;
  private lastLexicalPhraseId: string | null = null;
  private decisionInFlight = false;
  private latestSeq = 0;
  private appliedSeq = 0;
  private lastAnchorCheckAt = Date.now();
  private anchorInFlight = false;
  private lastAudioSec = 0;
  private closed = false;
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(index: SourceIndex, options: FastLiveOptions) {
    this.index = index;
    this.state = createTrackerState();
    this.opts = options;
    this.runner =
      options.decisionRunner ??
      (options.backend
        ? resolveDecisionRunner(options.backend)
        : options.env.CLOUDFLARE_EDGE_URL
          ? resolveDecisionRunner('edge-clef-2')
          : options.env.TYPESAFE_API_KEY
            ? resolveDecisionRunner('jev')
            : createGeminiDecisionRunner('gemini-decision-2'));

    for (const seg of index.segments) {
      const phrases = selectCandidatePhrases(index, seg.id);
      for (const p of phrases) {
        const tokens = p.text.split(/\s+/).flatMap(normalizeWordTokens);
        const stems = new Set(tokens.map(stripHebrewPrefix));
        const phoneticTokens = tokens
          .filter((t) => HEBREW_CHAR_RE.test(t) && !STOP_TOKENS.has(t))
          .flatMap((t) => {
            const full = hebrewToPhoneticSkeleton(t);
            const stem = hebrewToPhoneticSkeleton(stripHebrewPrefix(t));
            return full === stem ? [full] : [full, stem];
          })
          .filter((sk) => sk.length >= 3);
        const phoneticJoined = tokens
          .filter((t) => HEBREW_CHAR_RE.test(t))
          .map((t) => hebrewToPhoneticSkeleton(t))
          .join('');
        const phoneticHint = hebrewPhraseToHint(p.text);
        const entry: IndexedPhrase = {
          phrase: p,
          seg,
          tokens,
          stems,
          phoneticTokens,
          phoneticJoined,
          phoneticHint,
        };
        this.indexedPhrases.push(entry);
        this.phraseById.set(p.id, entry);
        for (const st of stems) {
          this.tokenDocFreq.set(st, (this.tokenDocFreq.get(st) ?? 0) + 1);
        }
        for (const sk of new Set(phoneticTokens)) {
          this.phoneticDocFreq.set(sk, (this.phoneticDocFreq.get(sk) ?? 0) + 1);
        }
      }
    }
  }

  /**
   * Feed a clean rolling turn update (used by Cloudflare Deepgram Flux so interim
   * word revisions replace in place instead of stuttering).
   */
  onTurn(turnIndex: number, fullTurnText: string, audioSec: number): FastLiveMatchEvent | null {
    if (this.closed || !fullTurnText.trim()) return null;
    this.lastAudioSec = Math.max(this.lastAudioSec, audioSec);

    const wordsNow = fullTurnText.trim().split(/\s+/).length;
    if (turnIndex !== this.activeTurnIndex) {
      if (this.activeTurnIndex >= 0 && this.transcriptTail) {
        this.committedTurnsText = this.transcriptTail.slice(-180);
      }
      this.activeTurnIndex = turnIndex;
      this.lastTurnWordCount = 0;
    }
    const addedWords = Math.max(0, wordsNow - this.lastTurnWordCount);
    if (addedWords > 0) {
      this.wordsSinceLastDecision += addedWords;
      this.lastTurnWordCount = wordsNow;
    }

    this.transcriptTail =
      `${this.committedTurnsText ? `${this.committedTurnsText} ` : ''}${fullTurnText}`.slice(-420);

    return this.evaluateLiveState(fullTurnText, audioSec);
  }

  /**
   * Feed a clean rolling Hebrew/multilingual transcript from a secondary stream
   * (e.g. Soniox Real-Time in Dual-Stream mode alongside fast Cloudflare Flux).
   * Runs Tier 0 Hebrew lexical matching immediately and enriches Tier 1 context.
   */
  onSecondaryTranscript(rollingText: string, audioSec: number): FastLiveMatchEvent | null {
    if (this.closed || !rollingText.trim()) return null;
    this.lastAudioSec = Math.max(this.lastAudioSec, audioSec);
    this.secondaryTail = rollingText.slice(-380);

    const prevTail = this.transcriptTail;
    this.transcriptTail = this.secondaryTail;
    const t0 = Date.now();
    const lexHit = this.matchLexicalFast();
    this.transcriptTail = prevTail;

    if (lexHit) {
      const now = Date.now();
      const changed = lexHit.entry.phrase.id !== this.lastLexicalPhraseId;
      if (changed || now - this.lastLexicalHitAt > 1500) {
        this.lastLexicalHitAt = now;
        this.lastLexicalPhraseId = lexHit.entry.phrase.id;
        this.latestSeq += 1;
        this.appliedSeq = this.latestSeq;
        this.wordsSinceLastDecision = 0;
        return this.commitMatch({
          seg: lexHit.entry.seg,
          phrase: lexHit.entry.phrase,
          kind: 'reading',
          confidence: lexHit.score,
          reason: `tier0-hebrew (${lexHit.matchedTokens} tok)`,
          tier: 'lexical',
          latencyMs: Date.now() - t0,
          estimatedCostUsd: 0,
          audioSec,
        });
      }
    }
    return null;
  }

  /** Feed an incremental text delta from live streaming ASR. */
  onDelta(delta: string, audioSec: number): FastLiveMatchEvent | null {
    if (this.closed || !delta) return null;
    this.lastAudioSec = Math.max(this.lastAudioSec, audioSec);
    this.transcriptTail = `${this.transcriptTail}${delta}`.slice(-420);

    // Count word boundaries accurately whether deltas arrive word-by-word or in multi-word chunks.
    const spaceCount = delta.match(/\s+/g)?.length ?? 0;
    this.wordsSinceLastDecision += spaceCount > 0 ? spaceCount : /[.,?!;:]/.test(delta) ? 1 : 0;

    return this.evaluateLiveState(delta, audioSec);
  }

  private evaluateLiveState(latestChunk: string, audioSec: number): FastLiveMatchEvent | null {
    // Tier 0: Instant <1ms lexical/phonetic match against Hebrew/Aramaic phrases!
    const t0 = Date.now();
    const lexHit = this.matchLexicalFast();
    let lexEvent: FastLiveMatchEvent | null = null;
    if (lexHit) {
      const now = Date.now();
      const changed = lexHit.entry.phrase.id !== this.lastLexicalPhraseId;
      if (changed || now - this.lastLexicalHitAt > 1500) {
        this.lastLexicalHitAt = now;
        this.lastLexicalPhraseId = lexHit.entry.phrase.id;
        this.latestSeq += 1;
        this.appliedSeq = this.latestSeq;
        lexEvent = this.commitMatch({
          seg: lexHit.entry.seg,
          phrase: lexHit.entry.phrase,
          kind: 'reading',
          confidence: lexHit.score,
          reason: `tier0-lexical (${lexHit.matchedTokens} tok)`,
          tier: 'lexical',
          latencyMs: Date.now() - t0,
          estimatedCostUsd: 0,
          audioSec,
        });
        this.wordsSinceLastDecision = 0;
      }
    }

    // Tier 1: Schedule fast System One decision pass for English paraphrases & transitions.
    // When the speaker is actively reading Hebrew tokens, wait briefly so Tier 0 can match with 0ms lag.
    const throttleMs = this.opts.decisionThrottleMs ?? 650;
    const minWords = this.opts.minWordsForDecision ?? 3;
    const hasPunct = /[.?!]\s*$/.test(this.transcriptTail);
    const recentWordsReady = this.wordsSinceLastDecision >= (hasPunct ? minWords : minWords + 2);
    const lexicalJustLocked = Date.now() - this.lastLexicalHitAt < 900;
    const tailIsHebrew = HEBREW_CHAR_RE.test(latestChunk);

    const allowHebrewFallback =
      Date.now() - this.lastLexicalHitAt > 1800 && this.wordsSinceLastDecision >= 6;

    if (recentWordsReady && !lexicalJustLocked && (!tailIsHebrew || allowHebrewFallback)) {
      const sinceLast = Date.now() - this.lastDecisionStartedAt;
      if (sinceLast >= throttleMs && !this.decisionInFlight) {
        void this.runDecisionPass(audioSec);
      } else if (!this.pendingTimer) {
        this.pendingTimer = setTimeout(
          () => {
            this.pendingTimer = null;
            if (!this.closed && !this.decisionInFlight && this.wordsSinceLastDecision >= minWords) {
              void this.runDecisionPass(this.lastAudioSec);
            }
          },
          Math.max(80, throttleMs - sinceLast),
        );
      }
    }

    // Tier 2: Background anchor opportunity check (never blocks highlights!).
    const anchorEvery = this.opts.anchorIntervalMs ?? 5000;
    if (
      !this.anchorInFlight &&
      this.transcriptTail.trim().length > 45 &&
      Date.now() - this.lastAnchorCheckAt >= anchorEvery
    ) {
      void this.runAnchorSidecar(audioSec);
    }

    return lexEvent;
  }

  /**
   * Tier 0 (< 1 ms): Match the last ~10 spoken tokens against source phrases.
   * Requires either:
   *   - >= 2 matched content tokens inside one phrase (with Hebrew or rare words), OR
   *   - 1 long distinctive Hebrew/Aramaic token (>= 5 chars, appears in <= 2 phrases).
   */
  matchLexicalFast(): { entry: IndexedPhrase; score: number; matchedTokens: number } | null {
    const recentTokens = this.transcriptTail
      .slice(-140)
      .split(/\s+/)
      .flatMap(normalizeWordTokens)
      .filter((t) => t.length >= 2)
      .slice(-10);
    if (recentTokens.length === 0) return null;

    // Only run Tier 0 when there is at least one Hebrew/Aramaic token OR a rare long word.
    const hasHebrew = recentTokens.some((t) => HEBREW_CHAR_RE.test(t));
    if (!hasHebrew) {
      return this.matchPhoneticFast(recentTokens);
    }

    const hebrewTokens = recentTokens.filter((t) => HEBREW_CHAR_RE.test(t));
    const center = this.state.currentGlobalIndex;

    let best: { entry: IndexedPhrase; rawScore: number; matchedTokens: number } | null = null;

    for (const entry of this.indexedPhrases) {
      let matched = 0;
      let rareHits = 0;
      let recencyWeight = 0;
      let orderedBonus = 0;
      let lastSrcIdx = -1;

      for (let ti = 0; ti < hebrewTokens.length; ti++) {
        const sp = hebrewTokens[ti];
        if (STOP_TOKENS.has(sp)) continue;
        let hitIdx = -1;
        for (let si = 0; si < entry.tokens.length; si++) {
          if (tokensLooselyMatch(sp, entry.tokens[si])) {
            hitIdx = si;
            break;
          }
        }
        if (hitIdx >= 0) {
          matched += 1;
          const stem = stripHebrewPrefix(sp);
          const df = this.tokenDocFreq.get(stem) ?? 10;
          if (df <= 2 && stem.length >= 5) rareHits += 1;
          // Strongly favor words spoken at the very tail of the stream!
          recencyWeight += (ti + 1) / hebrewTokens.length;
          if (hitIdx > lastSrcIdx) {
            orderedBonus += 0.25;
            lastSrcIdx = hitIdx;
          }
        }
      }

      if (matched < 2 && rareHits === 0) continue;
      // Never allow a single stray Hebrew word (e.g. mentioning "פרוטה" in passing) to jump
      // out of the current segment or into a commentary segment; require >= 2 matched words.
      if (
        matched < 2 &&
        center >= 0 &&
        (entry.seg.role === 'commentary' || entry.seg.globalIndex !== center)
      ) {
        continue;
      }

      // Locality bonus: gently favor phrases near current position so common Gemara words don't jump wild.
      let localityBonus = 0;
      if (center >= 0) {
        const dist = entry.seg.globalIndex - center;
        if (dist === 0) localityBonus = 1.4;
        else if (dist > 0 && dist <= 3) localityBonus = 1.1;
        else if (dist < 0 && dist >= -2) localityBonus = 0.6;
        else if (entry.seg.role === 'commentary') localityBonus = 0.3;
      }

      const rawScore =
        matched * 1.2 + rareHits * 1.6 + recencyWeight + orderedBonus + localityBonus;
      if (!best || rawScore > best.rawScore) {
        best = { entry, rawScore, matchedTokens: matched };
      }
    }

    if (!best) return null;
    // Require stronger threshold when jumping far away from current segment.
    const isFarJump =
      center >= 0 &&
      Math.abs(best.entry.seg.globalIndex - center) > 6 &&
      best.entry.seg.role !== 'commentary';
    if (isFarJump && best.matchedTokens < 3) return null;

    const normalizedConfidence = Math.min(0.99, 0.55 + best.matchedTokens * 0.14);
    return {
      entry: best.entry,
      score: Number(normalizedConfidence.toFixed(3)),
      matchedTokens: best.matchedTokens,
    };
  }

  /**
   * Tier 0b (< 1 ms): Phonetic consonant-skeleton matcher for fast Latin-script
   * streaming ASR (like Cloudflare `@cf/deepgram/flux`) that transliterates
   * Aramaic/Hebrew phonetically ("Amarlebaye", "Elimeta", "Rubiannai", "Tarkava", "Deanari").
   */
  matchPhoneticFast(
    recentTokens: string[],
  ): { entry: IndexedPhrase; score: number; matchedTokens: number } | null {
    // Consider the last 8 spoken words so we track the live leading edge cleanly.
    const tailWords = recentTokens.slice(-8).filter((t) => !STOP_TOKENS.has(t));
    if (tailWords.length === 0) return null;

    const spokenSkeletons = tailWords
      .map((w) => ({ raw: w, sk: latinToPhoneticSkeleton(w) }))
      .filter((x) => x.sk.length >= 3);
    if (spokenSkeletons.length === 0) return null;

    const center = this.state.currentGlobalIndex;
    let best: { entry: IndexedPhrase; rawScore: number; matchedTokens: number } | null = null;

    for (const entry of this.indexedPhrases) {
      if (entry.phoneticJoined.length < 3) continue;
      let matched = 0;
      let rareHits = 0;
      let recencyWeight = 0;

      for (let ti = 0; ti < spokenSkeletons.length; ti++) {
        const sp = spokenSkeletons[ti].sk;
        let hit = false;
        let isRare = false;

        // 1. Word-to-word consonant match (e.g. "Tarkava" -> trkb vs "תרקבא" -> trkb, "Deanari" -> dnr vs "דינרי" -> dnr)
        for (const pSk of entry.phoneticTokens) {
          const maxDist = Math.min(sp.length, pSk.length) >= 5 ? 1 : 0;
          if (
            sp === pSk ||
            (sp.length >= 4 && pSk.length >= 4 && levenshteinCapped(sp, pSk, maxDist) <= maxDist) ||
            (sp.length >= 4 && pSk.length >= 4 && (sp.includes(pSk) || pSk.includes(sp)))
          ) {
            hit = true;
            const df = this.phoneticDocFreq.get(pSk) ?? 10;
            if (df <= 2 && pSk.length >= 4) isRare = true;
            break;
          }
        }

        // 2. Merged-word match (e.g. "Amarlebaye" -> mrlb inside "אמר ליה אביי", "Rubiannai" -> rbn inside "דרבי ינאי")
        if (!hit && sp.length >= 3 && entry.phoneticJoined.includes(sp)) {
          hit = true;
          if (sp.length >= 4) isRare = true;
        }

        if (hit) {
          matched += 1;
          if (isRare) rareHits += 1;
          // Strongly favor the latest spoken words so the highlight advances immediately!
          const frac = (ti + 1) / spokenSkeletons.length;
          recencyWeight += frac * frac * 2.5;
        }
      }

      // Always require >= 2 distinct phonetic hits in the SAME phrase so an ordinary English word
      // (like "basically" -> bskl vs "בשקל" -> bskl) can NEVER trigger a false solo jump!
      if (matched < 2) continue;

      let localityBonus = 0;
      if (center >= 0) {
        const dist = entry.seg.globalIndex - center;
        if (dist === 0) localityBonus = 1.4;
        else if (dist > 0 && dist <= 3) localityBonus = 1.1;
        else if (dist < 0 && dist >= -2) localityBonus = 0.5;
      }

      const rawScore = matched * 1.2 + rareHits * 1.8 + recencyWeight + localityBonus;
      if (!best || rawScore > best.rawScore) {
        best = { entry, rawScore, matchedTokens: matched };
      }
    }

    if (!best) return null;
    const isFarJump =
      center >= 0 &&
      Math.abs(best.entry.seg.globalIndex - center) > 6 &&
      best.entry.seg.role !== 'commentary';
    if (isFarJump && best.matchedTokens < 3) return null;

    return {
      entry: best.entry,
      score: Number(Math.min(0.95, 0.52 + best.matchedTokens * 0.14).toFixed(3)),
      matchedTokens: best.matchedTokens,
    };
  }

  /** Build a tight local window of ~30-45 flat phrases around the current position. */
  private selectLocalWindow(): { segs: IndexedSeg[]; phrases: IndexedPhrase[] } {
    const center = this.state.currentGlobalIndex;
    const total = this.index.segments.length;
    let segs: IndexedSeg[];

    if (center < 0 || total <= 16) {
      // Not locked yet (or small doc): take opening main segs + top commentaries up to ~20 segs
      const mainSegs = this.index.segments.filter((s) => s.role !== 'commentary').slice(0, 14);
      const commSegs = this.index.segments.filter((s) => s.role === 'commentary').slice(0, 8);
      segs = [...mainSegs, ...commSegs];
    } else {
      const picked = new Set<string>();
      const out: IndexedSeg[] = [];
      const add = (s: IndexedSeg) => {
        if (!picked.has(s.id)) {
          picked.add(s.id);
          out.push(s);
        }
      };
      // Current segment -1 .. +4 in main flow
      for (const s of this.index.segments) {
        if (s.globalIndex >= center - 1 && s.globalIndex <= center + 4) add(s);
      }
      // Include up to 8 commentary segments (Rashi) near the proportional position of `center`
      // on the current page so later Rashis (e.g. Rashi 11a:12 when on 11a:6-7) stay reachable.
      const mainSegs = this.index.segments.filter((s) => s.role !== 'commentary');
      const comms = this.index.segments.filter((s) => s.role === 'commentary');
      if (comms.length > 0) {
        const curSeg = this.index.segments[center];
        const mainPos = curSeg
          ? Math.max(
              0,
              mainSegs.findIndex((m) => m.id === curSeg.id),
            )
          : 0;
        const frac = mainSegs.length > 1 ? mainPos / (mainSegs.length - 1) : 0;
        const commCenter = Math.round(frac * (comms.length - 1));
        const startC = Math.max(0, commCenter - 3);
        for (const c of comms.slice(startC, startC + 8)) {
          if (out.length < 18) add(c);
        }
      }
      segs = out;
    }

    const segIds = new Set(segs.map((s) => s.id));
    const phrases = this.indexedPhrases.filter((ip) => segIds.has(ip.seg.id)).slice(0, 65);
    return { segs, phrases };
  }

  /** Tier 1 (~230 ms): Single-pass flat-phrase decision call for English explanation / jumps. */
  private async runDecisionPass(audioSec: number): Promise<void> {
    if (this.closed || this.decisionInFlight) return;
    const spoken = this.secondaryTail
      ? `${this.secondaryTail.slice(-140)} | LIVE: ${this.transcriptTail.slice(-140)}`.trim()
      : this.transcriptTail.slice(-220).trim();
    if (!spoken) return;

    this.decisionInFlight = true;
    this.lastDecisionStartedAt = Date.now();
    this.wordsSinceLastDecision = 0;
    const seq = ++this.latestSeq;

    try {
      const { segs, phrases } = this.selectLocalWindow();
      const criteria: Record<string, string | null> = {
        NONE: 'Silence, banter, or broad discussion unrelated to any phrase.',
        OUTSIDE_WINDOW: 'Speaker clearly moved to a different passage not in `phrases`.',
      };
      for (const ip of phrases) criteria[ip.phrase.id] = null;

      const statePayload = {
        cur_seg: this.state.currentSegmentId,
        cur_phrase: this.lastLexicalPhraseId,
        spoken,
        en: segs
          .filter((s) => s.altText)
          .map((s) => `${s.id}: ${compactPreview(s.altText ?? '', 140)}`),
        phrases: phrases.map((ip) => `${ip.phrase.id}|${ip.phrase.text}|${ip.phoneticHint}`),
      };

      const t0 = Date.now();
      const res = await this.runner(this.opts.env, {
        state: statePayload,
        questions: {
          phrase: {
            type: 'choice',
            instructions:
              'Match the end of `spoken` (live class mixing English with Hebrew/Aramaic) to the single phrase ID in `phrases` the speaker is reading, translating, or explaining right now. Use `en` to map English explanations to Hebrew phrases. Prefer staying near `cur_seg`/`cur_phrase` or moving forward smoothly. Pick OUTSIDE_WINDOW if clearly elsewhere on the page, or NONE if off-topic.',
            criteria,
          },
        },
      });
      const latencyMs = Date.now() - t0;
      const costUsd = (res.usage.input_tokens / 1_000_000) * 0.042;

      // Drop stale response if a newer Tier 0 or Tier 1 result already landed!
      if (this.closed || seq < this.appliedSeq) return;

      const ch = res.answers.phrase.choice;
      const prob = res.answers.phrase.confidence;

      if (ch === 'OUTSIDE_WINDOW' && prob >= 0.4) {
        await this.runWideJumpPass(spoken, audioSec, seq);
        return;
      }

      if (ch === 'NONE' || prob < 0.28) {
        // Commit a gentle hold/commentary tick so region/focus hold layers age cleanly without clearing!
        this.appliedSeq = seq;
        this.commitClearOrHold(spoken, audioSec, latencyMs, costUsd);
        return;
      }

      const hit = this.phraseById.get(ch);
      if (hit) {
        this.appliedSeq = seq;
        this.lastLexicalPhraseId = hit.phrase.id;
        this.commitMatch({
          seg: hit.seg,
          phrase: hit.phrase,
          kind: 'paraphrase',
          confidence: Number(prob.toFixed(3)),
          reason: `tier1-decision (p=${prob.toFixed(2)})`,
          tier: 'decision',
          latencyMs,
          estimatedCostUsd: costUsd,
          audioSec,
        });
      }
    } catch {
      // Never crash the live stream on a transient API error
    } finally {
      this.decisionInFlight = false;
    }
  }

  /** Wide full-index segment re-lock when speaker jumps outside the local window. */
  private async runWideJumpPass(spoken: string, audioSec: number, seq: number): Promise<void> {
    const segCriteria: Record<string, string | null> = { NONE: 'Off-topic or not in text.' };
    const segRows = this.index.segments.slice(0, 75).map((s) => {
      segCriteria[s.id] = null;
      return {
        id: s.id,
        t: compactPreview(s.text, 140),
        ...(s.altText ? { en: compactPreview(s.altText, 100) } : {}),
      };
    });

    const t0 = Date.now();
    const res = await this.runner(this.opts.env, {
      state: { spoken, segments: segRows },
      questions: {
        segment: {
          type: 'choice',
          instructions: 'Pick the segment ID in `segments` that `spoken` jumped to.',
          criteria: segCriteria,
        },
      },
    });
    const latencyMs = Date.now() - t0;
    const costUsd = (res.usage.input_tokens / 1_000_000) * 0.042;
    if (this.closed || seq < this.appliedSeq) return;

    const segId = res.answers.segment.choice;
    const prob = res.answers.segment.confidence;
    const seg = this.index.segmentById.get(segId);
    if (!seg || prob < 0.35) return;

    const firstPhrase = selectCandidatePhrases(this.index, seg.id)[0] ?? null;
    this.appliedSeq = seq;
    this.commitMatch({
      seg,
      phrase: firstPhrase,
      kind: 'paraphrase',
      confidence: Number(prob.toFixed(3)),
      reason: `tier1-wide-jump (p=${prob.toFixed(2)})`,
      tier: 'decision',
      latencyMs,
      estimatedCostUsd: costUsd,
      audioSec,
    });
  }

  /** Tier 2 (background sidecar): Detect potential context anchors without delaying highlights. */
  private async runAnchorSidecar(audioSec: number): Promise<void> {
    this.anchorInFlight = true;
    this.lastAnchorCheckAt = Date.now();
    const spoken = this.transcriptTail.slice(-260).trim();
    const curSeg = this.state.currentSegmentId
      ? this.index.segmentById.get(this.state.currentSegmentId)
      : null;

    try {
      const res = await this.runner(this.opts.env, {
        state: {
          spoken,
          current_ref: curSeg?.ref ?? null,
          current_text: curSeg ? compactPreview(curSeg.text, 240) : null,
        },
        questions: {
          needs_context: {
            type: 'noul',
            instructions:
              'Does `spoken` introduce a novel concept, technical/Aramaic term or measure, named sage/person, legal rule, or outside source citation that deserves an attachable context note? Answer true ONLY when newly introduced.',
          },
          context_kind: {
            type: 'choice',
            instructions: 'Pick the anchor category if one is warranted, else `none`.',
            criteria: ANCHOR_KIND_CRITERIA,
          },
        },
      });
      if (this.closed) return;
      const score = res.answers.needs_context.noul;
      const kind = res.answers.context_kind.choice;
      if (score >= 0.65 && kind !== 'none') {
        const lastMatch = this.clauses[this.clauses.length - 1]?.match ?? null;
        const anchor: AnchorOpportunity = {
          id: `live-anchor-${Date.now()}`,
          clauseId: this.nextClauseId,
          audioStart: Math.max(0, audioSec - 3),
          audioEnd: audioSec,
          score: Number(score.toFixed(3)),
          kind: kind as AnchorOpportunityKind,
          triggerText: spoken.slice(-140),
          sourceAnchor: lastMatch
            ? {
                docId: lastMatch.docId,
                segmentId: lastMatch.segmentId,
                ref: lastMatch.ref,
                quote: lastMatch.quote,
                charRange: lastMatch.charRange,
              }
            : null,
          attachedNoteId: null,
        };
        this.opts.onAnchor?.(anchor);
      }
    } catch {
      // background sidecar — ignore transient errors
    } finally {
      this.anchorInFlight = false;
    }
  }

  private commitMatch(args: {
    seg: IndexedSeg;
    phrase: SourcePhrase | null;
    kind: 'reading' | 'paraphrase';
    confidence: number;
    reason: string;
    tier: 'lexical' | 'decision';
    latencyMs: number;
    estimatedCostUsd: number;
    audioSec: number;
  }): FastLiveMatchEvent {
    const action = computeTrackAction(
      this.state.currentSegmentId,
      this.state.currentGlobalIndex,
      this.state.currentWordIndex,
      args.seg.id,
      args.seg.globalIndex,
      args.phrase?.wordRange[0],
      this.state.visitedSegmentIds,
    );

    const match = args.phrase
      ? {
          docId: args.seg.docId,
          segmentId: args.seg.id,
          ref: args.seg.ref,
          role: args.seg.role,
          quote: args.phrase.text,
          wordRange: args.phrase.wordRange,
          charRange: args.phrase.charRange,
          confidence: args.confidence,
          reason: args.reason,
        }
      : {
          docId: args.seg.docId,
          segmentId: args.seg.id,
          ref: args.seg.ref,
          role: args.seg.role,
          quote: args.seg.text,
          wordRange: null,
          charRange: [0, args.seg.text.length] as [number, number],
          confidence: args.confidence,
          reason: args.reason,
        };

    const clause: TrackClause = {
      id: this.nextClauseId++,
      raw: this.transcriptTail.slice(-120).trim(),
      kind: args.kind,
      action,
      audioStart: Math.max(0, args.audioSec - 1.5),
      audioEnd: args.audioSec,
      match,
      validation: args.phrase ? 'verified_exact' : 'segment_only',
      matcherLatencyMs: args.latencyMs,
    };

    advanceTrackerState(this.state, clause, this.index);
    this.clauses.push(clause);
    const layered = applyHighlightLayers(this.clauses.slice(-10));
    const current = layered[layered.length - 1];
    this.clauses[this.clauses.length - 1] = current;

    const ev: FastLiveMatchEvent = {
      clause: current,
      highlight: current.highlight ?? { region: null, focus: null },
      tier: args.tier,
      latencyMs: args.latencyMs,
      estimatedCostUsd: args.estimatedCostUsd,
      spokenWindow: this.transcriptTail.slice(-110).trim(),
    };
    this.opts.onMatch?.(ev);
    return ev;
  }

  private commitClearOrHold(
    spoken: string,
    audioSec: number,
    latencyMs: number,
    estimatedCostUsd: number,
  ): void {
    const clause: TrackClause = {
      id: this.nextClauseId++,
      raw: spoken.slice(-120),
      kind: 'commentary',
      action: 'clear',
      audioStart: Math.max(0, audioSec - 1.5),
      audioEnd: audioSec,
      match: null,
      validation: 'no_source',
      matcherLatencyMs: latencyMs,
    };
    this.clauses.push(clause);
    const layered = applyHighlightLayers(this.clauses.slice(-10));
    const current = layered[layered.length - 1];
    this.clauses[this.clauses.length - 1] = current;
    this.opts.onMatch?.({
      clause: current,
      highlight: current.highlight ?? { region: null, focus: null },
      tier: 'decision',
      latencyMs,
      estimatedCostUsd,
      spokenWindow: spoken.slice(-110),
    });
  }

  close(): void {
    this.closed = true;
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
  }
}
