/**
 * Browser-native Sub-500ms Live Follow-Along Engine for demo.talmud.dev.
 *
 * Works identically for:
 *   1. Realtime audio playback of any of the 20 shiurim (captures PCM directly from <audio>
 *      via AudioContext.createMediaElementSource through the edge CORS audio proxy).
 *   2. Live microphone ("My Voice") on any of the 20 shiurim OR any custom uploaded text.
 *   3. User-uploaded local audio files (MP3/WAV/M4A) paired with custom text.
 *
 * Streams 16kHz PCM16 over WebSockets to `follow-along-edge` (TLV POP) using:
 *   - `dual-dg-eu`: Cloudflare Flux (English, ~240ms) + Deepgram EU Hebrew (~168ms) + CF Clef-2
 *   - `soniox-v4`:  Soniox Real-Time v4 (mixed Hebrew+English) + CF Clef-2
 *   - `cf-flux`:    Cloudflare Edge Flux + phonetic Tier 0 + CF Clef-2
 *
 * Runs Tier 0 (<1ms Hebrew/Aramaic + phonetic matching) locally in browser RAM,
 * Tier 1 (~212ms CF Clef-2) over fetch, and Tier 2 background contextual anchor detection
 * honoring the user's chosen Anchor Sensitivity (`off | quiet | balanced | aggressive`).
 */

import {
  type AnchorKind,
  type AnchorSensitivity,
  anchorThreshold,
  type DemoContextualAnchor,
  type DemoDocument,
  type DemoSegment,
  type HighlightState,
  type LiveEngineId,
} from './catalogTypes';

const DEFAULT_EDGE_URL = 'https://follow-along-edge.402.workers.dev';
const HEBREW_RE = /[\u0590-\u05ff]/;
const HE_PREFIXES = new Set(['ב', 'ל', 'כ', 'מ', 'ו', 'ה', 'ש', 'ד']);
const STOP_WORDS = new Set([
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

const HE_TO_SKEL: Record<string, string> = {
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

const HE_READABLE: Record<string, string> = {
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

function stripNikud(s: string): string {
  return s.normalize('NFD').replace(/[\u0591-\u05c7]/g, '');
}

function normTokens(text: string): string[] {
  return stripNikud(text)
    .toLowerCase()
    .replace(/[^\u0590-\u05ffa-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function stripPrefix(tok: string): string {
  return tok.length >= 4 && HEBREW_RE.test(tok) && HE_PREFIXES.has(tok[0]) ? tok.slice(1) : tok;
}

function heSkeleton(word: string): string {
  let out = '';
  for (const ch of word) {
    const m = HE_TO_SKEL[ch];
    if (m && out[out.length - 1] !== m) out += m;
  }
  return out;
}

function latinSkeleton(word: string): string {
  const s = word
    .toLowerCase()
    .replace(/ph|f/g, 'p')
    .replace(/v|w/g, 'b')
    .replace(/ch|kh|ck|q|c|x/g, 'k')
    .replace(/sh|ts|tz|z/g, 's')
    .replace(/th/g, 't')
    .replace(/[aeiouyh'\-\s]/g, '')
    .replace(/[^a-z]/g, '');
  let out = '';
  for (const ch of s) if (out[out.length - 1] !== ch) out += ch;
  return out;
}

function phraseHint(text: string): string {
  return normTokens(text)
    .map((tok) => {
      if (!HEBREW_RE.test(tok)) return tok;
      let out = '';
      for (const ch of tok) out += HE_READABLE[ch] ?? '';
      return out;
    })
    .join(' ');
}

function levCapped(a: string, b: string, maxDist = 1): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const n = a.length;
  const m = b.length;
  let prev = Array.from({ length: m + 1 }, (_, j) => j);
  let curr = new Array<number>(m + 1);
  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    let rowMin = i;
    for (let j = 1; j <= m; j++) {
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[m];
}

function looseMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 3 || b.length < 3) return false;
  const s1 = stripPrefix(a);
  const s2 = stripPrefix(b);
  if (s1 === s2) return true;
  if (s1.length >= 4 && s2.length >= 4 && levCapped(s1, s2, 1) <= 1) return true;
  if (s1.length >= 6 && s2.length >= 6 && levCapped(s1, s2, 2) <= 2) return true;
  return false;
}

interface FlatPhrase {
  id: string;
  docId: string;
  pageId: string;
  seg: DemoSegment;
  globalIdx: number;
  text: string;
  charRange: [number, number];
  tokens: string[];
  phoneticTokens: string[];
  phoneticJoined: string;
  hint: string;
}

interface PageSummary {
  pageId: string;
  title: string;
  firstGlobalIdx: number;
  lastGlobalIdx: number;
  shortTopic: string;
  preview: string;
}

function splitSegmentPhrases(
  docId: string,
  pageId: string,
  seg: DemoSegment,
  globalIdx: number,
): FlatPhrase[] {
  const raw = seg.text;
  if (!raw.trim()) return [];
  const out: FlatPhrase[] = [];
  // Split on natural punctuation clauses (keeping ~25–90 char chunks)
  const parts = raw.split(/(?<=[.:;?!־])\s+/);
  let cursor = 0;
  let pIdx = 0;
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const start = raw.indexOf(trimmed, cursor);
    const charStart = start >= 0 ? start : cursor;
    const charEnd = Math.min(raw.length, charStart + trimmed.length);
    cursor = charEnd;
    const tokens = normTokens(trimmed);
    const phoneticTokens = tokens
      .filter((t) => HEBREW_RE.test(t) && !STOP_WORDS.has(t))
      .flatMap((t) => {
        const a = heSkeleton(t);
        const b = heSkeleton(stripPrefix(t));
        return a === b ? [a] : [a, b];
      })
      .filter((sk) => sk.length >= 3);
    const phoneticJoined = tokens
      .filter((t) => HEBREW_RE.test(t))
      .map(heSkeleton)
      .join('');
    out.push({
      id: `${seg.id}#${pIdx++}`,
      docId,
      pageId,
      seg,
      globalIdx,
      text: trimmed,
      charRange: [charStart, charEnd],
      tokens,
      phoneticTokens,
      phoneticJoined,
      hint: phraseHint(trimmed),
    });
  }
  if (out.length === 0) {
    const tokens = normTokens(raw);
    out.push({
      id: `${seg.id}#0`,
      docId,
      pageId,
      seg,
      globalIdx,
      text: raw,
      charRange: [0, raw.length],
      tokens,
      phoneticTokens: [],
      phoneticJoined: '',
      hint: phraseHint(raw),
    });
  }
  return out;
}

export interface LiveUpdateEvent {
  highlight: HighlightState;
  tier: 'tier0' | 'clef-2';
  latencyMs: number;
  ref: string;
  quote: string;
  flippedPage?: string;
}

export interface LiveControllerOptions {
  edgeUrl?: string;
  engine: LiveEngineId;
  documents: DemoDocument[];
  title: string;
  initialPageHint?: string;
  getSensitivity: () => AnchorSensitivity;
  getAudioSec: () => number;
  onStatus: (status: string) => void;
  onCaption: (caption: string) => void;
  onMatch: (ev: LiveUpdateEvent) => void;
  onAnchor: (anchor: DemoContextualAnchor) => void;
  onError: (msg: string) => void;
}

/** Downsample Float32 audio buffer to 16kHz mono PCM16 bytes. */
function float32ToPcm16(input: Float32Array, fromRate: number, toRate = 16000): Uint8Array {
  if (fromRate === toRate) {
    const buf = new ArrayBuffer(input.length * 2);
    const view = new DataView(buf);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buf);
  }
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const buf = new ArrayBuffer(outLen * 2);
  const view = new DataView(buf);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    const avg = end > start ? sum / (end - start) : (input[start] ?? 0);
    const s = Math.max(-1, Math.min(1, avg));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

export function edgeAudioProxyUrl(edgeUrl: string, rawAudioUrl: string): string {
  if (rawAudioUrl.startsWith('blob:') || rawAudioUrl.startsWith('/')) return rawAudioUrl;
  return `${edgeUrl.replace(/\/$/, '')}/api/audio-proxy?url=${encodeURIComponent(rawAudioUrl)}`;
}

/** Auto-pick the fastest accurate live engine for the loaded documents:
 *  - Any Hebrew/Aramaic text -> Soniox EU v4 (~0.96s, full Hebrew+English)
 *  - English-only documents  -> CF Edge Flux (~0.49s, runs on nearest Cloudflare POP)
 */
export function resolveLiveEngine(
  engine: LiveEngineId,
  documents: DemoDocument[],
): Exclude<LiveEngineId, 'auto'> {
  if (engine !== 'auto') return engine;
  const hasHebrew = documents.some(
    (d) => d.language === 'he' || d.segments.some((s) => HEBREW_RE.test(s.text)),
  );
  return hasHebrew ? 'soniox-v4' : 'cf-flux';
}

export class BrowserLiveEngine {
  private readonly opts: LiveControllerOptions;
  private readonly resolvedEngine: Exclude<LiveEngineId, 'auto'>;
  private readonly edgeUrl: string;
  private readonly segs: Array<{
    docId: string;
    pageId: string;
    seg: DemoSegment;
    globalIdx: number;
  }> = [];
  private readonly phrases: FlatPhrase[] = [];
  private readonly pages: PageSummary[] = [];
  private readonly segTokens = new Map<string, string[]>();
  private readonly docFreq = new Map<string, number>();

  private sockets: WebSocket[] = [];
  private audioCleanup: (() => void) | null = null;
  private closed = false;

  private curSegId: string | null = null;
  private curDocId: string | null = null;
  private curPageId: string | null = null;
  private curPhraseId: string | null = null;
  private curGlobalIdx = -1;
  private curRef = '';
  private curQuote = '';
  private curCharRange: [number, number] | null = null;

  private primaryTail = '';
  private secondaryTail = '';
  private committedFlux = '';
  private activeFluxTurn = -1;
  private lastFluxWords = 0;
  private wordsSinceDecision = 0;
  private lastDecisionAt = 0;
  private lastTier0At = 0;
  private decisionInFlight = false;
  private lastAnchorAt = 0;
  private anchorInFlight = false;
  private anchorSeq = 0;
  private committedDg = '';
  private committedSoniox = '';
  private pendingDecisionTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(opts: LiveControllerOptions) {
    this.opts = opts;
    this.resolvedEngine = resolveLiveEngine(opts.engine, opts.documents);
    this.edgeUrl = (opts.edgeUrl ?? DEFAULT_EDGE_URL).replace(/\/$/, '');

    // Identify main pages first so commentaries (like Rashi on Kiddushin 11a) attach to their page
    const mainDocs = opts.documents.filter(
      (d) => d.sourceKind !== 'commentary' && d.segments.some((s) => s.role !== 'commentary'),
    );
    const fallbackDocs = mainDocs.length > 0 ? mainDocs : opts.documents;
    const pageMeta = new Map<
      string,
      { title: string; firstIdx: number; lastIdx: number; mainSegs: DemoSegment[] }
    >();
    for (const d of fallbackDocs) {
      pageMeta.set(d.id, { title: d.title, firstIdx: -1, lastIdx: -1, mainSegs: [] });
    }

    const resolvePageId = (doc: DemoDocument, prevMainPageId: string | null): string => {
      if (pageMeta.has(doc.id)) return doc.id;
      for (const pid of pageMeta.keys()) {
        if (doc.id.endsWith(pid) || doc.title.endsWith(pid)) return pid;
      }
      if (prevMainPageId && pageMeta.has(prevMainPageId)) return prevMainPageId;
      const firstPid = pageMeta.keys().next().value;
      return firstPid ?? doc.id;
    };

    let gIdx = 0;
    let lastMainPageId: string | null = null;
    for (const doc of opts.documents) {
      const pageId = resolvePageId(doc, lastMainPageId);
      if (pageMeta.has(doc.id)) lastMainPageId = doc.id;
      const meta = pageMeta.get(pageId);
      for (const seg of doc.segments) {
        this.segs.push({ docId: doc.id, pageId, seg, globalIdx: gIdx });
        this.segTokens.set(seg.id, normTokens(seg.text));
        if (meta) {
          if (meta.firstIdx < 0) meta.firstIdx = gIdx;
          meta.lastIdx = gIdx;
          if (seg.role !== 'commentary') meta.mainSegs.push(seg);
        }
        const ps = splitSegmentPhrases(doc.id, pageId, seg, gIdx);
        for (const p of ps) {
          this.phrases.push(p);
          for (const st of new Set(p.tokens.map(stripPrefix))) {
            this.docFreq.set(st, (this.docFreq.get(st) ?? 0) + 1);
          }
        }
        gIdx += 1;
      }
    }

    const activePageCount = [...pageMeta.values()].filter((m) => m.firstIdx >= 0).length;
    const budgetPerPage = Math.max(
      360,
      Math.min(720, Math.floor(2400 / Math.max(1, activePageCount))),
    );

    for (const [pageId, meta] of pageMeta.entries()) {
      if (meta.firstIdx < 0) continue;
      const ms = meta.mainSegs;
      const perSeg = Math.max(40, Math.floor(budgetPerPage / Math.max(1, Math.min(ms.length, 10))));
      const step = ms.length > 10 ? Math.ceil(ms.length / 10) : 1;
      const digestParts: string[] = [];
      for (let i = 0; i < ms.length; i += step) {
        const s = ms[i];
        const he = stripNikud(s.text).slice(0, 32).trim();
        const enClean = (s.altText ?? '')
          .replace(/^§\s*/, '')
          .replace(
            /^The Gemara (asks|answers|explains|raises an objection|discusses|states|cites|relates)[^:]*:\s*/i,
            '',
          )
          .trim()
          .slice(0, Math.max(28, perSeg));
        const piece = enClean ? `${he} (${enClean})` : he;
        if (piece) digestParts.push(piece);
      }
      const preview = digestParts.join(' · ').slice(0, budgetPerPage);
      const shortTopic = digestParts.slice(0, 2).join(' · ').slice(0, 130);
      this.pages.push({
        pageId,
        title: meta.title,
        firstGlobalIdx: meta.firstIdx,
        lastGlobalIdx: meta.lastIdx,
        shortTopic,
        preview,
      });
    }

    if (opts.initialPageHint) {
      this.setActivePage(opts.initialPageHint);
    }
    if (!this.curPageId && this.pages.length > 0) {
      this.curPageId = this.pages[0].pageId;
    }
  }

  /** Sync the engine's active page when the reader manually clicks a page/source tab. */
  setActivePage(pageHint: string): void {
    const clean = pageHint.trim().toLowerCase();
    if (!clean) return;
    const hit = this.pages.find(
      (pg) =>
        pg.pageId.toLowerCase() === clean ||
        pg.title.toLowerCase() === clean ||
        pg.pageId.toLowerCase().endsWith(clean) ||
        clean.endsWith(pg.pageId.toLowerCase()),
    );
    if (hit && hit.pageId !== this.curPageId) {
      this.curPageId = hit.pageId;
      this.curGlobalIdx = hit.firstGlobalIdx;
    }
  }

  private collectMultiPageContextText(maxChars: number): string {
    if (this.pages.length <= 1) {
      return this.segs
        .slice(0, 18)
        .map((s) => s.seg.text)
        .join(' ')
        .slice(0, maxChars);
    }
    const perPage = Math.max(300, Math.floor(maxChars / this.pages.length));
    const chunks: string[] = [];
    for (const pg of this.pages) {
      const text = this.segs
        .filter((s) => s.pageId === pg.pageId && s.seg.role !== 'commentary')
        .map((s) => s.seg.text)
        .join(' ')
        .slice(0, perPage);
      if (text) chunks.push(text);
    }
    return chunks.join(' ').slice(0, maxChars);
  }

  private collectHebrewTerms(limit: number): string[] {
    const set = new Set<string>();
    for (const p of this.phrases) {
      for (const t of p.tokens) {
        if (HEBREW_RE.test(t) && t.length >= 3 && !STOP_WORDS.has(t)) {
          set.add(t);
          if (set.size >= limit) return [...set];
        }
      }
    }
    return [...set];
  }

  private connectSockets(): Promise<void> {
    const wsBase = this.edgeUrl.replace(/^http/, 'ws');
    const engine = this.resolvedEngine;
    const tasks: Promise<void>[] = [];

    if (engine === 'dual-dg-eu' || engine === 'cf-flux') {
      tasks.push(
        new Promise<void>((resolve, reject) => {
          const ws = new WebSocket(`${wsBase}/ws/flux?sample_rate=16000`);
          this.sockets.push(ws);
          const timer = setTimeout(() => reject(new Error('Cloudflare Flux WS timeout')), 10_000);
          ws.onopen = () => {
            clearTimeout(timer);
            resolve();
          };
          ws.onerror = () => {
            clearTimeout(timer);
            reject(new Error('Cloudflare Flux WebSocket failed'));
          };
          ws.onmessage = (ev) => {
            if (this.closed) return;
            try {
              const msg = JSON.parse(String(ev.data)) as {
                turn_index?: number;
                transcript?: string;
              };
              const full = (msg.transcript ?? '').trim();
              if (!full) return;
              const ti = typeof msg.turn_index === 'number' ? msg.turn_index : this.activeFluxTurn;
              if (ti !== this.activeFluxTurn) {
                if (this.activeFluxTurn >= 0 && this.primaryTail) {
                  this.committedFlux = this.primaryTail.slice(-160);
                }
                this.activeFluxTurn = ti;
                this.lastFluxWords = 0;
              }
              const wc = full.split(/\s+/).length;
              this.wordsSinceDecision += Math.max(0, wc - this.lastFluxWords);
              this.lastFluxWords = wc;
              this.primaryTail =
                `${this.committedFlux ? `${this.committedFlux} ` : ''}${full}`.slice(-380);
              if (engine === 'cf-flux') this.opts.onCaption(full.slice(-130));
              this.handleLiveUpdate(this.primaryTail, false);
            } catch {
              // ignore malformed frame
            }
          };
        }),
      );
    }

    if (engine === 'dual-dg-eu') {
      const kts = this.collectHebrewTerms(20);
      const qs = new URLSearchParams({ language: 'he', sample_rate: '16000' });
      for (const k of kts) qs.append('keyterm', k);
      tasks.push(
        new Promise<void>((resolve, reject) => {
          const ws = new WebSocket(`${wsBase}/ws/deepgram?${qs.toString()}`);
          this.sockets.push(ws);
          const timer = setTimeout(() => reject(new Error('Deepgram EU WS timeout')), 10_000);
          ws.onopen = () => {
            clearTimeout(timer);
            resolve();
          };
          ws.onerror = () => {
            clearTimeout(timer);
            reject(new Error('Deepgram EU WebSocket failed'));
          };
          ws.onmessage = (ev) => {
            if (this.closed) return;
            try {
              const msg = JSON.parse(String(ev.data)) as {
                is_final?: boolean;
                channel?: { alternatives?: Array<{ transcript?: string }> };
              };
              const tr = (msg.channel?.alternatives?.[0]?.transcript ?? '').trim();
              if (!tr) return;
              if (msg.is_final) this.committedDg = `${this.committedDg} ${tr}`.trim().slice(-1000);
              const rolling = msg.is_final ? this.committedDg : `${this.committedDg} ${tr}`.trim();
              this.secondaryTail = rolling.slice(-380);
              const cap = `${this.primaryTail.slice(-70)} · ${tr.slice(-65)}`.trim();
              this.opts.onCaption(cap);
              this.handleLiveUpdate(this.secondaryTail, true);
            } catch {
              // ignore
            }
          };
        }),
      );
    }

    if (engine === 'soniox-v4') {
      const heText = this.collectMultiPageContextText(2600);
      const terms = this.collectHebrewTerms(180);
      tasks.push(
        new Promise<void>((resolve, reject) => {
          const ws = new WebSocket(`${wsBase}/ws/soniox`);
          this.sockets.push(ws);
          const timer = setTimeout(() => reject(new Error('Soniox WS timeout')), 10_000);
          ws.onopen = () => {
            clearTimeout(timer);
            ws.send(
              JSON.stringify({
                model: 'stt-rt-v4',
                audio_format: 'pcm_s16le',
                sample_rate: 16000,
                num_channels: 1,
                language_hints: ['en', 'he'],
                enable_language_identification: true,
                max_non_final_tokens_duration_ms: 400,
                context: {
                  general: [
                    { key: 'domain', value: 'Torah and Talmud study class' },
                    { key: 'topic', value: this.opts.title },
                  ],
                  text: heText,
                  terms,
                },
              }),
            );
            resolve();
          };
          ws.onerror = () => {
            clearTimeout(timer);
            reject(new Error('Soniox WebSocket failed'));
          };
          ws.onmessage = (ev) => {
            if (this.closed) return;
            try {
              const msg = JSON.parse(String(ev.data)) as {
                tokens?: Array<{ text?: string; is_final?: boolean }>;
              };
              const toks = msg.tokens ?? [];
              if (!toks.length) return;
              let fin = '';
              let nf = '';
              for (const t of toks) {
                if (t.is_final) fin += t.text ?? '';
                else nf += t.text ?? '';
              }
              if (fin) this.committedSoniox = `${this.committedSoniox}${fin}`.slice(-1200);
              const rolling = `${this.committedSoniox}${nf}`.trim();
              if (!rolling) return;
              const prevWords = this.primaryTail.split(/\s+/).length;
              this.primaryTail = rolling.slice(-380);
              this.wordsSinceDecision += Math.max(
                1,
                this.primaryTail.split(/\s+/).length - prevWords,
              );
              this.opts.onCaption(rolling.slice(-130));
              this.handleLiveUpdate(this.primaryTail, false);
            } catch {
              // ignore
            }
          };
        }),
      );
    }

    return Promise.all(tasks).then(() => undefined);
  }

  private sendPcm(bytes: Uint8Array): void {
    if (this.closed) return;
    for (const ws of this.sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(bytes);
      }
    }
  }

  async startFromAudioElement(audioEl: HTMLAudioElement): Promise<void> {
    this.opts.onStatus('Connecting live edge streams...');
    await this.connectSockets();
    if (this.closed) return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const src = ctx.createMediaElementSource(audioEl);
    const proc = ctx.createScriptProcessor(2048, 1, 1);
    src.connect(proc);
    src.connect(ctx.destination);
    proc.connect(ctx.destination);

    proc.onaudioprocess = (ev) => {
      if (this.closed || audioEl.paused) return;
      const ch = ev.inputBuffer.getChannelData(0);
      this.sendPcm(float32ToPcm16(ch, ctx.sampleRate, 16000));
    };

    this.audioCleanup = () => {
      try {
        proc.disconnect();
        src.disconnect();
        void ctx.close();
      } catch {
        // ignore
      }
    };
    this.opts.onStatus('Live tracking active');
  }

  async startFromMicrophone(): Promise<void> {
    this.opts.onStatus('Requesting microphone & connecting edge streams...');
    const [stream] = await Promise.all([
      navigator.mediaDevices.getUserMedia({ audio: true }),
      this.connectSockets(),
    ]);
    if (this.closed) {
      for (const t of stream.getTracks()) t.stop();
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const src = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(2048, 1, 1);
    src.connect(proc);
    proc.connect(ctx.destination);

    proc.onaudioprocess = (ev) => {
      if (this.closed) return;
      const ch = ev.inputBuffer.getChannelData(0);
      this.sendPcm(float32ToPcm16(ch, ctx.sampleRate, 16000));
    };

    this.audioCleanup = () => {
      try {
        proc.disconnect();
        src.disconnect();
        for (const t of stream.getTracks()) t.stop();
        void ctx.close();
      } catch {
        // ignore
      }
    };
    this.opts.onStatus('Live microphone active — read or explain any passage');
  }

  private matchTier0(text: string, restrictPageId?: string): FlatPhrase | null {
    const tokens = normTokens(text.slice(-150)).slice(-10);
    if (!tokens.length) return null;
    const heToks = tokens.filter((t) => HEBREW_RE.test(t) && !STOP_WORDS.has(t));
    const center = this.curGlobalIdx;
    const pool = restrictPageId
      ? this.phrases.filter((p) => p.pageId === restrictPageId)
      : this.phrases;

    if (heToks.length > 0) {
      let best: { phrase: FlatPhrase; score: number; matched: number; rare: number } | null = null;
      for (const p of pool) {
        let matched = 0;
        let rare = 0;
        let recency = 0;
        for (let i = 0; i < heToks.length; i++) {
          const sp = heToks[i];
          if (p.tokens.some((src) => looseMatch(sp, src))) {
            matched += 1;
            const stem = stripPrefix(sp);
            if ((this.docFreq.get(stem) ?? 10) <= 2 && stem.length >= 5) rare += 1;
            recency += (i + 1) / heToks.length;
          }
        }
        if (matched < 2 && rare === 0) continue;
        const isCrossPage = Boolean(
          !restrictPageId && this.curPageId && p.pageId !== this.curPageId,
        );
        // Never allow a single stray Hebrew word to jump out of the current segment or into Rashi
        if (
          matched < 2 &&
          center >= 0 &&
          (isCrossPage || p.seg.role === 'commentary' || p.globalIdx !== center)
        ) {
          continue;
        }
        // Require stronger evidence to flip to another page on Tier 0 alone.
        // Count matches across the whole segment too so phrases split at ":" still trigger.
        if (isCrossPage) {
          const wholeSegToks = this.segTokens.get(p.seg.id) ?? p.tokens;
          let segMatched = matched;
          if (segMatched < 3) {
            segMatched = 0;
            for (const sp of heToks) {
              if (wholeSegToks.some((src) => looseMatch(sp, src))) segMatched += 1;
            }
          }
          if (segMatched < 3 && !(matched >= 2 && rare >= 1)) {
            continue;
          }
        }
        let loc = 0;
        if (!restrictPageId && center >= 0 && !isCrossPage) {
          const d = p.globalIdx - center;
          if (d === 0) loc = 1.4;
          else if (d > 0 && d <= 3) loc = 1.1;
          else if (d < 0 && d >= -2) loc = 0.5;
        }
        const score = matched * 1.2 + rare * 1.6 + recency + loc;
        if (!best || score > best.score) best = { phrase: p, score, matched, rare };
      }
      if (!best) return null;
      const isCrossPage = Boolean(
        !restrictPageId && this.curPageId && best.phrase.pageId !== this.curPageId,
      );
      if (
        !restrictPageId &&
        !isCrossPage &&
        center >= 0 &&
        Math.abs(best.phrase.globalIdx - center) > 6 &&
        best.matched < 3
      ) {
        return null;
      }
      return best.phrase;
    }

    // Tier 0c: Direct English/Latin word matching (for English-only documents or English explanations)
    const enToks = tokens.filter((t) => !HEBREW_RE.test(t) && t.length >= 3 && !STOP_WORDS.has(t));
    if (enToks.length >= 2) {
      let bestEn: { phrase: FlatPhrase; score: number; matched: number } | null = null;
      for (const p of pool) {
        const hasHe = p.tokens.some((t) => HEBREW_RE.test(t));
        const hayToks = hasHe ? normTokens((p.seg.altText ?? '').slice(0, 320)) : p.tokens;
        if (hayToks.length === 0) continue;
        let matched = 0;
        let recency = 0;
        for (let i = 0; i < enToks.length; i++) {
          const sp = enToks[i];
          if (
            hayToks.some((src) => src === sp || (sp.length >= 5 && src.startsWith(sp.slice(0, 5))))
          ) {
            matched += 1;
            recency += (i + 1) / enToks.length;
          }
        }
        const need = hasHe ? 3 : 2;
        if (matched < need) continue;
        const isCrossPage = Boolean(
          !restrictPageId && this.curPageId && p.pageId !== this.curPageId,
        );
        if (isCrossPage && matched < 3) continue;
        const loc =
          !restrictPageId && !isCrossPage && center >= 0 && Math.abs(p.globalIdx - center) <= 3
            ? 1.2
            : 0;
        const score = matched * 1.4 + recency + loc;
        if (!bestEn || score > bestEn.score) bestEn = { phrase: p, score, matched };
      }
      if (bestEn) return bestEn.phrase;
    }

    // Tier 0b: Phonetic consonant-skeleton match for Latin-script Flux against Hebrew text
    const skels = tokens
      .slice(-8)
      .filter((t) => !STOP_WORDS.has(t))
      .map(latinSkeleton)
      .filter((s) => s.length >= 3);
    if (skels.length < 2) return null;

    let best: { phrase: FlatPhrase; score: number; matched: number } | null = null;
    for (const p of pool) {
      if (p.phoneticJoined.length < 3) continue;
      let matched = 0;
      for (const sk of skels) {
        if (
          p.phoneticTokens.some(
            (pk) => sk === pk || (sk.length >= 4 && pk.length >= 4 && levCapped(sk, pk, 1) <= 1),
          ) ||
          (sk.length >= 4 && p.phoneticJoined.includes(sk))
        ) {
          matched += 1;
        }
      }
      if (matched < 2) continue;
      const isCrossPage = Boolean(!restrictPageId && this.curPageId && p.pageId !== this.curPageId);
      if (isCrossPage && matched < 3) continue;
      const loc =
        !restrictPageId && !isCrossPage && center >= 0 && Math.abs(p.globalIdx - center) <= 3
          ? 1.2
          : 0;
      const score = matched * 1.5 + loc;
      if (!best || score > best.score) best = { phrase: p, score, matched };
    }
    if (!best) return null;
    if (
      !restrictPageId &&
      center >= 0 &&
      Math.abs(best.phrase.globalIdx - center) > 6 &&
      best.matched < 3
    ) {
      return null;
    }
    return best.phrase;
  }

  private emitHighlight(p: FlatPhrase, tier: 'tier0' | 'clef-2', latencyMs: number): void {
    const prevPageId = this.curPageId;
    const flipped = Boolean(prevPageId && prevPageId !== p.pageId);
    const pageTitle = this.pages.find((pg) => pg.pageId === p.pageId)?.title ?? p.pageId;

    this.curDocId = p.docId;
    this.curPageId = p.pageId;
    this.curSegId = p.seg.id;
    this.curPhraseId = p.id;
    this.curGlobalIdx = p.globalIdx;
    this.curRef = p.seg.ref;
    this.curQuote = p.text;
    this.curCharRange = p.charRange;

    if (flipped) {
      this.opts.onStatus(`Switched page → ${pageTitle}`);
    }

    const highlight: HighlightState = {
      region: {
        docId: p.docId,
        segmentId: p.seg.id,
        ref: p.seg.ref,
        charRange: null,
        quote: p.seg.text.slice(0, 90),
        state: 'active',
      },
      focus: {
        docId: p.docId,
        segmentId: p.seg.id,
        ref: p.seg.ref,
        charRange: p.charRange,
        quote: p.text,
        state: 'active',
      },
    };
    this.opts.onMatch({
      highlight,
      tier,
      latencyMs,
      ref: p.seg.ref,
      quote: p.text,
      flippedPage: flipped ? pageTitle : undefined,
    });
  }

  private handleLiveUpdate(buf: string, isSecondary: boolean): void {
    const now = Date.now();
    const t0 = performance.now();
    const hit = this.matchTier0(buf);
    if (hit && (hit.id !== this.curPhraseId || now - this.lastTier0At > 1600)) {
      this.lastTier0At = now;
      this.wordsSinceDecision = 0;
      if (this.pendingDecisionTimer) {
        clearTimeout(this.pendingDecisionTimer);
        this.pendingDecisionTimer = null;
      }
      this.emitHighlight(hit, 'tier0', Math.max(1, Math.round(performance.now() - t0)));
    }

    if (!isSecondary) {
      const spoken = this.secondaryTail
        ? `${this.secondaryTail.slice(-140)} | LIVE: ${this.primaryTail.slice(-140)}`.trim()
        : this.primaryTail.slice(-220).trim();
      const wordCount = spoken.split(/\s+/).filter(Boolean).length;

      if (
        !this.decisionInFlight &&
        now - this.lastDecisionAt >= 900 &&
        now - this.lastTier0At >= 650 &&
        this.wordsSinceDecision >= 2 &&
        wordCount >= 2
      ) {
        if (this.pendingDecisionTimer) {
          clearTimeout(this.pendingDecisionTimer);
          this.pendingDecisionTimer = null;
        }
        void this.runTier1Clef2(spoken);
      } else if (wordCount >= 2 && spoken.length >= 6) {
        // Trailing debounce: if the speaker finishes a short phrase and pauses (common in My Voice),
        // guarantee Clef-2 still runs on what they just said instead of waiting for more speech.
        if (this.pendingDecisionTimer) clearTimeout(this.pendingDecisionTimer);
        this.pendingDecisionTimer = setTimeout(() => {
          this.pendingDecisionTimer = null;
          if (this.closed || this.decisionInFlight) return;
          const latest = this.secondaryTail
            ? `${this.secondaryTail.slice(-140)} | LIVE: ${this.primaryTail.slice(-140)}`.trim()
            : this.primaryTail.slice(-220).trim();
          if (
            latest.split(/\s+/).filter(Boolean).length >= 2 &&
            Date.now() - this.lastTier0At >= 450
          ) {
            void this.runTier1Clef2(latest);
          }
        }, 380);
      }

      // Tier 2: Background live contextual anchor check (respects Anchor Sensitivity!)
      const sens = this.opts.getSensitivity();
      if (
        sens !== 'off' &&
        !this.anchorInFlight &&
        now - this.lastAnchorAt >=
          (sens === 'aggressive' ? 4500 : sens === 'balanced' ? 7500 : 11000) &&
        spoken.length > 50
      ) {
        void this.runTier2AnchorCheck(spoken, sens);
      }
    }
  }

  private selectWindowPhrases(overridePageId?: string): {
    localSegs: Array<{ docId: string; pageId: string; seg: DemoSegment; globalIdx: number }>;
    winPhrases: FlatPhrase[];
  } {
    const activePageId = overridePageId ?? this.curPageId ?? this.pages[0]?.pageId ?? null;
    const pageSegs = activePageId ? this.segs.filter((s) => s.pageId === activePageId) : this.segs;
    const mains = pageSegs.filter((s) => s.seg.role !== 'commentary');
    const comms = pageSegs.filter((s) => s.seg.role === 'commentary');

    const curInPage =
      !overridePageId && this.curGlobalIdx >= 0
        ? pageSegs.find((s) => s.globalIdx === this.curGlobalIdx)
        : undefined;

    let localSegs: typeof this.segs;
    if ((overridePageId || !curInPage) && pageSegs.length > 14) {
      // On cold start (My Voice starting anywhere on the page) or after a page flip,
      // rank ALL segments (main + Rashi/Tosafot) by quick word overlap with `spoken`
      // so starting in the middle or bottom of a long page is always reachable!
      const qToks = new Set(
        normTokens(`${this.secondaryTail} ${this.primaryTail}`.slice(-260)).filter(
          (t) => t.length >= 2 && !STOP_WORDS.has(t),
        ),
      );
      const scored = pageSegs.map((s, idx) => {
        const hay = `${stripNikud(s.seg.text)} ${s.seg.altText ?? ''}`.toLowerCase();
        let hits = 0;
        for (const t of qToks) {
          if (hay.includes(t)) hits += HEBREW_RE.test(t) ? 2 : 1;
        }
        return { s, hits, idx };
      });
      scored.sort((a, b) => b.hits - a.hits || a.idx - b.idx);
      const chosen = new Set<string>();
      localSegs = [];
      for (const x of scored.slice(0, 12)) {
        chosen.add(x.s.seg.id);
        localSegs.push(x.s);
      }
      for (const s of mains.slice(0, 5)) {
        if (!chosen.has(s.seg.id)) {
          chosen.add(s.seg.id);
          localSegs.push(s);
        }
      }
      localSegs.sort((a, b) => a.globalIdx - b.globalIdx);
    } else if (!curInPage || pageSegs.length <= 18) {
      localSegs = [...mains.slice(0, 14), ...comms.slice(0, 6)];
    } else {
      const picked = new Set<string>();
      localSegs = [];
      const mPos = Math.max(
        0,
        mains.findIndex((x) => x.seg.id === curInPage.seg.id),
      );
      const startM = Math.max(0, mPos - 3);
      for (const s of mains.slice(startM, startM + 10)) {
        picked.add(s.seg.id);
        localSegs.push(s);
      }
      if (comms.length > 0) {
        const frac = mains.length > 1 ? mPos / (mains.length - 1) : 0;
        const cMid = Math.round(frac * (comms.length - 1));
        for (const c of comms.slice(Math.max(0, cMid - 3), cMid + 5)) {
          if (!picked.has(c.seg.id) && localSegs.length < 18) {
            picked.add(c.seg.id);
            localSegs.push(c);
          }
        }
      }
    }
    const segSet = new Set(localSegs.map((s) => s.seg.id));
    const winPhrases = this.phrases.filter((p) => segSet.has(p.seg.id)).slice(0, 55);
    return { localSegs, winPhrases };
  }

  private buildDynamicPageDigest(pg: PageSummary, spoken: string): string {
    const qToks = new Set(
      normTokens(spoken.slice(-260)).filter((t) => t.length >= 3 && !STOP_WORDS.has(t)),
    );
    if (qToks.size === 0) return `${pg.pageId} | ${pg.preview}`;

    const pageSegs = this.segs.filter((s) => s.pageId === pg.pageId && s.seg.role !== 'commentary');
    const scored: Array<{ seg: DemoSegment; score: number }> = [];
    for (const s of pageSegs) {
      const hay = `${stripNikud(s.seg.text)} ${s.seg.altText ?? ''}`.toLowerCase();
      let score = 0;
      for (const t of qToks) {
        if (hay.includes(t)) score += t.length >= 5 ? 2 : 1;
      }
      if (score > 0) scored.push({ seg: s.seg, score });
    }
    scored.sort((a, b) => b.score - a.score);
    const topSnips = scored
      .slice(0, 2)
      .map((x) => {
        const he = stripNikud(x.seg.text).slice(0, 95).trim();
        const en = (x.seg.altText ?? '').slice(0, 150).trim();
        return `${x.seg.id}: ${he}${en ? ` (${en})` : ''}`;
      })
      .join(' ; ');

    return topSnips
      ? `${pg.pageId} | TOP CANDIDATES: ${topSnips} | OVERVIEW: ${pg.preview.slice(0, 280)}`
      : `${pg.pageId} | ${pg.preview.slice(0, 360)}`;
  }

  /** Run a single live decision turn (Tier 0 + Clef-2 with page-flipping). Useful for tests. */
  async decideSpokenOnce(spoken: string): Promise<void> {
    this.primaryTail = spoken.slice(-380);
    const t0 = performance.now();
    const hit = this.matchTier0(spoken);
    if (hit) {
      this.emitHighlight(hit, 'tier0', Math.max(1, Math.round(performance.now() - t0)));
      return;
    }
    await this.runTier1Clef2(spoken);
  }

  private async runTier1Clef2(spoken: string, forcedPageId?: string): Promise<boolean> {
    const isOuter = !forcedPageId;
    if (isOuter) {
      this.decisionInFlight = true;
      this.lastDecisionAt = Date.now();
      this.wordsSinceDecision = 0;
    }

    try {
      const activePageId = forcedPageId ?? this.curPageId ?? this.pages[0]?.pageId ?? null;
      const multiPage = isOuter && this.pages.length > 1;
      const { localSegs, winPhrases } = this.selectWindowPhrases(activePageId ?? undefined);

      const phraseCriteria: Record<string, string | null> = {
        NONE: 'Silence, off-topic banter, or unrelated speech.',
      };
      if (multiPage) {
        phraseCriteria.OTHER_PAGE =
          'Speaker is reading, quoting, or explaining a passage from a different loaded page in `pages`, not `cur_page`.';
      }
      for (const p of winPhrases) phraseCriteria[p.id] = null;

      const questions: Record<string, unknown> = {
        phrase: {
          type: 'choice',
          instructions: multiPage
            ? 'Match the end of `spoken` (live class mixing English with Hebrew/Aramaic) to the single phrase ID in `phrases` on `cur_page` being read, translated, or explained right now. Use `en` for English explanations. Pick OTHER_PAGE if the speaker moved to one of the other pages in `pages`. Pick NONE only if silence or unrelated.'
            : 'Match the end of `spoken` (live class mixing English with Hebrew/Aramaic) to the single phrase ID in `phrases` being read, translated, or explained right now. Use `en` for English explanations. Prefer staying near `cur_seg`/`cur_phrase` or advancing smoothly. Pick NONE only if completely unrelated.',
          criteria: phraseCriteria,
        },
      };

      const statePayload: Record<string, unknown> = {
        cur_page: activePageId,
        cur_seg: this.curSegId,
        cur_phrase: this.curPhraseId,
        spoken,
        en: localSegs
          .filter((s) => s.seg.altText)
          .map((s) => `${s.seg.id}: ${(s.seg.altText ?? '').slice(0, 180)}`),
        phrases: winPhrases.map((p) => `${p.id}|${p.text}|${p.hint}`),
      };

      if (multiPage) {
        const curTitle =
          this.pages.find((pg) => pg.pageId === activePageId)?.title ?? activePageId ?? '';
        const pageCriteria: Record<string, string | null> = {
          STAY: `Still on current page (${curTitle}), or silence / general intro.`,
        };
        for (const pg of this.pages) {
          if (pg.pageId !== activePageId) {
            pageCriteria[pg.pageId] = `Moved to ${pg.title}: ${pg.shortTopic}`;
          }
        }
        statePayload.pages = this.pages.map((pg) => this.buildDynamicPageDigest(pg, spoken));
        questions.page = {
          type: 'choice',
          instructions:
            'Decide whether `spoken` is still on `cur_page` (STAY) or has moved to / is quoting a different page in `pages`. Pick STAY for silence, general intro, or continuing on `cur_page`. Pick another page ID when the speaker clearly reads, quotes, or teaches content from that other page.',
          criteria: pageCriteria,
        };
      }

      const t0 = performance.now();
      const resp = await fetch(`${this.edgeUrl}/api/clef`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: '@cf/cloudflare/clef-2',
          state: statePayload,
          questions,
        }),
      });
      if (!resp.ok || this.closed) return false;
      const data = (await resp.json()) as {
        result?: {
          answers?: {
            phrase?: { choice?: string; probabilities?: Record<string, number> };
            page?: { choice?: string; probabilities?: Record<string, number> };
          };
        };
      };
      const dt = Math.round(performance.now() - t0);
      const phraseAns = data.result?.answers?.phrase;
      const ch = phraseAns?.choice ?? 'NONE';
      const prob = phraseAns?.probabilities?.[ch] ?? 0;

      // Check single-pass page-flip decision when multiple pages/sources are loaded
      if (multiPage) {
        const pageAns = data.result?.answers?.page;
        const pageChoice = pageAns?.choice ?? 'STAY';
        const pageProbs = pageAns?.probabilities ?? {};
        let targetPageId: string | null = null;
        let targetPageProb = 0;

        if (pageChoice !== 'STAY' && pageChoice !== activePageId) {
          const pp = pageProbs[pageChoice] ?? 0;
          if (pp >= 0.45 || (ch === 'OTHER_PAGE' && pp >= 0.28)) {
            targetPageId = pageChoice;
            targetPageProb = pp;
          }
        } else if (ch === 'OTHER_PAGE') {
          let bestAlt: { pid: string; p: number } | null = null;
          for (const [pid, pv] of Object.entries(pageProbs)) {
            if (pid === 'STAY' || pid === activePageId) continue;
            if (!bestAlt || pv > bestAlt.p) bestAlt = { pid, p: pv };
          }
          if (bestAlt && bestAlt.p >= 0.25) {
            targetPageId = bestAlt.pid;
            targetPageProb = bestAlt.p;
          }
        }

        if (targetPageId) {
          const targetPage = this.pages.find((pg) => pg.pageId === targetPageId);
          if (targetPage) {
            // Fast path: check Tier 0 on the new page before doing a second network hop
            const t0OnNew = this.matchTier0(spoken, targetPageId);
            if (t0OnNew) {
              this.emitHighlight(t0OnNew, 'clef-2', dt);
              return true;
            }
            this.opts.onStatus(`Flipping page → ${targetPage.title}...`);
            const locked = await this.runTier1Clef2(spoken, targetPageId);
            if (locked) return true;
            if (targetPageProb >= 0.62) {
              const firstPhrase = this.phrases.find((p) => p.pageId === targetPageId);
              if (firstPhrase) {
                this.emitHighlight(firstPhrase, 'clef-2', dt);
                return true;
              }
            }
          }
        }
      }

      const probsObj = phraseAns?.probabilities ?? {};
      let secondProb = 0;
      for (const [k, v] of Object.entries(probsObj)) {
        if (k !== ch && v > secondProb) secondProb = v;
      }
      const minProb = forcedPageId ? 0.16 : 0.2;
      const clearWinner = prob >= 0.14 && prob >= secondProb * 1.75;
      if (ch !== 'NONE' && ch !== 'OTHER_PAGE' && (prob >= minProb || clearWinner)) {
        const hit = winPhrases.find((p) => p.id === ch);
        if (hit) {
          this.emitHighlight(hit, 'clef-2', dt);
          return true;
        }
      }
      return false;
    } catch {
      // swallow transient network error during live stream
      return false;
    } finally {
      if (isOuter) this.decisionInFlight = false;
    }
  }

  private async runTier2AnchorCheck(spoken: string, sens: AnchorSensitivity): Promise<void> {
    this.anchorInFlight = true;
    this.lastAnchorAt = Date.now();
    try {
      const resp = await fetch(`${this.edgeUrl}/api/clef`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: '@cf/cloudflare/clef-2',
          state: { spoken, ref: this.curRef, quote: this.curQuote.slice(0, 90) },
          questions: {
            kind: {
              type: 'choice',
              instructions:
                'Does this live speech introduce a novel concept, technical Hebrew/Aramaic term, named sage/person, legal rule, or outside source citation worth attaching a contextual note to? Pick none for routine continuation.',
              criteria: {
                concept: 'Novel conceptual distinction or main idea worth a short note.',
                term: 'Unfamiliar technical, legal, or Aramaic/Hebrew term worth defining.',
                person: 'Named sage, rabbi, or commentator.',
                outside_source:
                  'Cites a verse, Mishnah, Gemara, or commentary outside the current line.',
                legal_rule: 'States a halachic or legal rule / dispute.',
                story_background: 'Historical or narrative background.',
                none: 'Routine continuation — no anchor needed.',
              },
            },
          },
        }),
      });
      if (!resp.ok || this.closed) return;
      const data = (await resp.json()) as {
        result?: {
          answers?: {
            kind?: { choice?: string; probabilities?: Record<string, number> };
          };
        };
      };
      const ans = data.result?.answers?.kind;
      const probs = ans?.probabilities ?? {};
      const noneProb = probs.none ?? 1;
      const anchorScore = Number(Math.max(0, Math.min(0.99, 1 - noneProb)).toFixed(2));
      const threshold = anchorThreshold(sens);
      if (anchorScore < threshold) return;

      let bestKind: AnchorKind = 'concept';
      let bestP = -1;
      for (const k of [
        'concept',
        'term',
        'person',
        'outside_source',
        'legal_rule',
        'story_background',
      ] as AnchorKind[]) {
        if ((probs[k] ?? 0) > bestP) {
          bestP = probs[k] ?? 0;
          bestKind = k;
        }
      }

      const audioSec = this.opts.getAudioSec();
      const seq = ++this.anchorSeq;
      const snippet = spoken.split(/\s+/).slice(-14).join(' ');
      this.opts.onAnchor({
        id: `live-anc-${seq}`,
        clauseId: seq,
        audioStart: audioSec,
        audioEnd: audioSec + 12,
        kind: bestKind,
        score: anchorScore,
        term: this.curRef || 'Live context',
        title: `Live ${bestKind.replace('_', ' ')} spot (${Math.round(anchorScore * 100)}%)`,
        body: `"${snippet}"`,
        docId: this.curDocId ?? undefined,
        segmentId: this.curSegId ?? undefined,
        ref: this.curRef || undefined,
        quote: this.curQuote.slice(0, 90) || undefined,
        charRange: this.curCharRange,
        liveDetected: true,
      });
    } catch {
      // non-blocking sidecar
    } finally {
      this.anchorInFlight = false;
    }
  }

  close(): void {
    this.closed = true;
    if (this.pendingDecisionTimer) {
      clearTimeout(this.pendingDecisionTimer);
      this.pendingDecisionTimer = null;
    }
    this.audioCleanup?.();
    this.audioCleanup = null;
    for (const ws of this.sockets) {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    this.sockets = [];
  }
}
