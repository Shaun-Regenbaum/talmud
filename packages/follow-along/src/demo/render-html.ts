/**
 * Self-contained interactive Follow-Along Demo Studio renderer.
 *
 * Produces a single standalone HTML page (safe inside sandboxed artifact hosts —
 * no localStorage required) with two views:
 *   1. Catalog table of all tracked recordings (filterable by category, showing
 *      source mode, models run, match rate, median lag, cost, and smart notes).
 *   2. Full demo.talmud.dev-style listening & reading view: streaming audio player
 *      docked at the bottom, exact word-level speech highlighting, auto-follow with
 *      manual-scroll pause, click-any-passage-to-seek, live model switcher (compare
 *      Async Frontier vs. TypeSafe Jev vs. Cloudflare Clef mid-playback!), English
 *      translation toggle, Smart Notes rail, and clause-by-clause comparison log.
 */

import type { CorpusBucket } from '../bench/corpus.ts';
import type { AgreementMetrics, TrackMetrics } from '../bench/metrics.ts';
import type { SourceDocument, TrackOutput } from '../types.ts';

export interface ShowcaseTrackEntry {
  id: string;
  label: string;
  shortLabel: string;
  badge: string;
  output: TrackOutput;
  metrics: TrackMetrics;
  agreementVsBest?: AgreementMetrics;
}

export interface ShowcaseItem {
  slug: string;
  title: string;
  speaker?: string;
  bucket: CorpusBucket;
  sourceMode: 'given' | 'search-first';
  audioUrl: string;
  fullDurationSec: number;
  trackedDurationSec: number;
  discoveredRefs?: string[];
  documents: SourceDocument[];
  tracks: ShowcaseTrackEntry[];
  defaultTrackId: string;
}

export interface ShowcaseBundle {
  generatedAt: string;
  title: string;
  subtitle: string;
  items: ShowcaseItem[];
}

function escapeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/-->/g, '--\\>');
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderDemoHtml(bundle: ShowcaseBundle): string {
  // Compact redundant per-track fields not read by the browser player so the
  // standalone HTML stays fast to load and publish (~300 KB instead of ~870 KB).
  const compactBundle: ShowcaseBundle = {
    ...bundle,
    items: bundle.items.map((item) => ({
      ...item,
      tracks: item.tracks.map((tr) => ({
        id: tr.id,
        label: tr.label,
        shortLabel: tr.shortLabel,
        badge: tr.badge,
        metrics: tr.metrics,
        agreementVsBest: tr.agreementVsBest,
        output: {
          ...tr.output,
          sources: [],
          clauses: tr.output.clauses.map((c) => ({
            id: c.id,
            raw: c.raw.replace(/\\"/g, '"'),
            kind: c.kind,
            action: c.action,
            audioStart: Number(c.audioStart.toFixed(2)),
            audioEnd: Number(c.audioEnd.toFixed(2)),
            validation: c.validation,
            matcherLatencyMs: c.matcherLatencyMs,
            match: c.match
              ? {
                  docId: c.match.docId,
                  segmentId: c.match.segmentId,
                  ref: c.match.ref,
                  quote: c.match.quote.slice(0, 80),
                  wordRange: null,
                  charRange: c.match.charRange,
                  confidence: c.match.confidence,
                  reason: '',
                }
              : null,
          })),
        },
      })),
    })),
  };
  const payload = escapeJsonForScript(compactBundle);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(bundle.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@400;500;700&family=IBM+Plex+Mono:wght@400;500;600&family=Inter+Tight:wght@600;700&family=Inter:wght@400;500;600&family=Spectral:ital,wght@0,400;0,600;1,400&display=swap" rel="stylesheet" />
<style>
:root {
  --bg: #f8f5ee;
  --surface: #ffffff;
  --surface-sunk: #f2ede3;
  --fg: #1a1a1a;
  --muted: #66635b;
  --line: #e4dfd4;
  --accent: #8a2a2b;
  --accent-soft: rgba(138, 42, 43, 0.11);
  --accent-strong: #6f2122;
  --hl-bg: #f9e6b8;
  --hl-border: #b87a14;
  --visited-bg: rgba(138, 42, 43, 0.055);
  --teal: #2d6658;
  --teal-soft: rgba(45, 102, 88, 0.12);
  --blue: #2f4f74;
  --blue-soft: rgba(47, 79, 116, 0.11);
  --plum: #6a4a78;
  --plum-soft: rgba(106, 74, 120, 0.12);
  --font-display: "Inter Tight", Inter, system-ui, sans-serif;
  --font-ui: Inter, system-ui, -apple-system, sans-serif;
  --font-serif: Spectral, Georgia, serif;
  --font-he: "Frank Ruhl Libre", "Times New Roman", serif;
  --font-mono: "IBM Plex Mono", ui-monospace, Menlo, monospace;
  --radius: 8px;
  --radius-pill: 999px;
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: var(--bg); color: var(--fg); font-family: var(--font-ui); -webkit-font-smoothing: antialiased; }
button { font: inherit; color: inherit; cursor: pointer; background: none; border: none; }
a { color: var(--blue); text-decoration: none; }
a:hover { text-decoration: underline; }

/* ---- Top Header ---- */
.topbar {
  position: sticky; top: 0; z-index: 40;
  background: rgba(248, 245, 238, 0.94);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--line);
}
.topbar-inner {
  max-width: 1240px; margin: 0 auto; padding: 12px 20px;
  display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
}
.brand { display: flex; align-items: center; gap: 10px; }
.brand-mark {
  width: 28px; height: 28px; border-radius: 7px; background: var(--accent); color: #fff;
  display: grid; place-items: center; font-family: var(--font-he); font-weight: 700; font-size: 16px;
}
.brand-title { font-family: var(--font-display); font-weight: 700; font-size: 16px; letter-spacing: -0.01em; }
.brand-sub { font-size: 12px; color: var(--muted); }

/* ---- Pills & Buttons ---- */
.btn {
  display: inline-flex; align-items: center; gap: 6px;
  height: 32px; padding: 0 12px; border-radius: var(--radius);
  border: 1px solid var(--line); background: var(--surface);
  font-size: 13px; font-weight: 500; transition: background 0.12s, border-color 0.12s;
}
.btn:hover { background: var(--surface-sunk); border-color: #cfc8b8; }
.btn.active { background: var(--accent); color: #fff; border-color: var(--accent); }
.btn.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
.btn.primary:hover { background: var(--accent-strong); }

.pill {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 9px; border-radius: var(--radius-pill);
  font-size: 11.5px; font-weight: 500; white-space: nowrap;
}
.pill-daf { background: var(--accent-soft); color: var(--accent); }
.pill-struct { background: var(--blue-soft); color: var(--blue); }
.pill-search { background: var(--teal-soft); color: var(--teal); }
.pill-plum { background: var(--plum-soft); color: var(--plum); }
.pill-mono { font-family: var(--font-mono); font-size: 11px; background: var(--surface-sunk); color: var(--fg); border: 1px solid var(--line); }

/* ---- Catalog View ---- */
.wrap { max-width: 1240px; margin: 0 auto; padding: 28px 20px 80px; }
.hero { margin-bottom: 24px; }
.hero h1 { font-family: var(--font-display); font-size: 28px; margin: 0 0 6px; letter-spacing: -0.02em; }
.hero p { margin: 0; color: var(--muted); font-size: 14.5px; max-width: 760px; line-height: 1.5; }

.stats-row {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
  gap: 12px; margin: 20px 0 22px;
}
.stat-card {
  background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius);
  padding: 13px 15px;
}
.stat-label { font-size: 11.5px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; font-family: var(--font-mono); }
.stat-val { font-family: var(--font-display); font-size: 22px; font-weight: 700; margin-top: 4px; }
.stat-hint { font-size: 12px; color: var(--muted); margin-top: 2px; }

.filters {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  flex-wrap: wrap; margin-bottom: 14px;
}
.filter-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.search-input {
  height: 34px; padding: 0 12px; border-radius: var(--radius);
  border: 1px solid var(--line); background: var(--surface);
  font-size: 13px; min-width: 240px; color: var(--fg);
}

.table-card {
  background: var(--surface); border: 1px solid var(--line); border-radius: 10px;
  overflow-x: auto;
}
table.catalog { width: 100%; border-collapse: collapse; font-size: 13.5px; }
table.catalog th {
  text-align: left; padding: 11px 14px; font-size: 11.5px; font-family: var(--font-mono);
  text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted);
  border-bottom: 1px solid var(--line); background: var(--surface-sunk); white-space: nowrap;
}
table.catalog td { padding: 13px 14px; border-bottom: 1px solid var(--line); vertical-align: middle; }
table.catalog tbody tr { cursor: pointer; transition: background 0.1s; }
table.catalog tbody tr:hover { background: #fbf8f1; }
table.catalog tbody tr:last-child td { border-bottom: none; }
.row-title { font-weight: 600; color: var(--fg); line-height: 1.3; }
.row-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
.model-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.num { font-family: var(--font-mono); font-size: 12.5px; white-space: nowrap; }

/* ---- Player View ---- */
.player-shell { max-width: 1280px; margin: 0 auto; padding: 18px 20px 180px; }
.player-header {
  display: flex; flex-direction: column; gap: 12px; margin-bottom: 16px;
  padding-bottom: 14px; border-bottom: 1px solid var(--line);
}
.player-head-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.player-title { font-family: var(--font-display); font-size: 22px; font-weight: 700; margin: 4px 0 2px; }
.player-meta { font-size: 13px; color: var(--muted); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

.controls-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
}
.model-switcher {
  display: inline-flex; background: var(--surface-sunk); padding: 3px;
  border-radius: var(--radius); border: 1px solid var(--line); flex-wrap: wrap; gap: 2px;
}
.model-btn {
  padding: 5px 11px; border-radius: 6px; font-size: 12.5px; font-weight: 500;
  color: var(--muted); display: inline-flex; align-items: center; gap: 6px;
}
.model-btn:hover { color: var(--fg); }
.model-btn.active { background: var(--surface); color: var(--fg); box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
.model-btn .lag { font-family: var(--font-mono); font-size: 11px; color: var(--teal); }

.toggles { display: flex; gap: 6px; flex-wrap: wrap; }

.source-tabs {
  display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px;
}
.source-tab {
  padding: 6px 12px; border-radius: var(--radius-pill); font-size: 12.5px; font-weight: 500;
  border: 1px solid var(--line); background: var(--surface); color: var(--muted);
  display: inline-flex; align-items: center; gap: 6px;
}
.source-tab.active { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); font-weight: 600; }
.source-tab .cnt { font-family: var(--font-mono); font-size: 11px; opacity: 0.75; }

.player-grid {
  display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 20px; align-items: start;
}
.player-grid.no-rail { grid-template-columns: minmax(0, 1fr); }
@media (max-width: 960px) {
  .player-grid { grid-template-columns: minmax(0, 1fr); }
}

/* ---- Source Text Paper ---- */
.paper {
  background: var(--surface); border: 1px solid var(--line); border-radius: 10px;
  padding: 24px 28px; box-shadow: 0 1px 4px rgba(40,30,12,0.04);
}
.paper-head {
  display: flex; align-items: baseline; justify-content: space-between; gap: 10px;
  padding-bottom: 12px; margin-bottom: 16px; border-bottom: 1px solid var(--line);
}
.paper-head h2 { margin: 0; font-family: var(--font-display); font-size: 17px; }
.paper-head .hint { font-size: 12px; color: var(--muted); }

.seg {
  padding: 12px 14px; margin: 0 -14px 10px; border-radius: 8px;
  border-left: 3px solid transparent; transition: background 0.18s, border-color 0.18s;
}
.seg.visited { cursor: pointer; }
.seg.visited:hover { background: var(--visited-bg); }
.seg.active-seg {
  background: #fdfaf2; border-left-color: var(--accent);
  box-shadow: 0 0 0 1px rgba(138, 42, 43, 0.14);
}
.seg-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-bottom: 6px;
}
.seg-ref { font-family: var(--font-mono); font-size: 11.5px; color: var(--muted); }
.seg-jump {
  font-family: var(--font-mono); font-size: 11px; color: var(--accent);
  background: var(--accent-soft); padding: 1px 7px; border-radius: var(--radius-pill);
}
.seg-text {
  font-size: 20px; line-height: 1.85; color: var(--fg);
}
.seg-text.rtl { direction: rtl; text-align: right; font-family: var(--font-he); font-size: 22px; }
.seg-text.ltr { direction: ltr; text-align: left; font-family: var(--font-serif); font-size: 17px; line-height: 1.7; }
.seg-alt {
  margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--line);
  font-family: var(--font-serif); font-size: 14.5px; line-height: 1.6; color: #47443e;
}
mark.speech-hl {
  background: var(--hl-bg); color: inherit; padding: 2px 3px; border-radius: 4px;
  border-bottom: 2px solid var(--hl-border);
  box-shadow: 0 0 0 2px rgba(249, 230, 184, 0.45);
}

/* ---- Side Rail (Smart Notes & Clause Stream) ---- */
.rail { display: flex; flex-direction: column; gap: 14px; position: sticky; top: 72px; }
.rail-card {
  background: var(--surface); border: 1px solid var(--line); border-radius: 10px;
  padding: 15px 16px;
}
.rail-title {
  font-family: var(--font-mono); font-size: 11.5px; text-transform: uppercase;
  letter-spacing: 0.04em; color: var(--muted); margin: 0 0 10px;
  display: flex; align-items: center; justify-content: space-between;
}
.note-item {
  padding: 10px 11px; border-radius: 7px; border: 1px solid var(--line);
  margin-bottom: 8px; cursor: pointer; background: var(--bg); transition: border-color 0.15s;
}
.note-item:last-child { margin-bottom: 0; }
.note-item:hover { border-color: #c8bfa9; }
.note-item.active-note { border-color: var(--accent); background: #fff9f2; }
.note-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 3px; }
.note-title { font-weight: 600; font-size: 13px; }
.note-time { font-family: var(--font-mono); font-size: 11px; color: var(--accent); }
.note-body { font-size: 12.5px; color: #44403a; line-height: 1.45; }

.compare-box { font-size: 12.5px; }
.cmp-row {
  display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;
  padding: 7px 0; border-bottom: 1px solid var(--line);
}
.cmp-row:last-child { border-bottom: none; }
.cmp-model { font-weight: 600; font-size: 12px; }
.cmp-val { text-align: right; font-family: var(--font-mono); font-size: 11.5px; color: var(--muted); max-width: 210px; }
.cmp-quote { font-family: var(--font-he); font-size: 14px; color: var(--fg); direction: rtl; margin-top: 2px; }

.clause-list { max-height: 300px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; }
.clause-row {
  padding: 7px 9px; border-radius: 6px; cursor: pointer; font-size: 12.5px;
  border: 1px solid transparent; transition: background 0.1s;
}
.clause-row:hover { background: var(--surface-sunk); }
.clause-row.active-clause { background: var(--accent-soft); border-color: rgba(138,42,43,0.28); }
.clause-meta { display: flex; justify-content: space-between; font-family: var(--font-mono); font-size: 11px; color: var(--muted); margin-bottom: 2px; }
.clause-speech { color: var(--fg); line-height: 1.38; }

/* ---- Bottom Docked Audio Player ---- */
.dock {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 50;
  background: rgba(255, 255, 255, 0.97); backdrop-filter: blur(10px);
  border-top: 1px solid var(--line);
  box-shadow: 0 -6px 26px rgba(35, 25, 10, 0.08);
}
.dock-inner { max-width: 1240px; margin: 0 auto; padding: 11px 20px 14px; }
.caption-strip {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-bottom: 8px; min-height: 24px;
}
.caption-text {
  font-size: 14px; color: var(--fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  flex: 1;
}
.caption-ref {
  font-family: var(--font-mono); font-size: 11.5px; padding: 2px 9px; border-radius: var(--radius-pill);
  background: var(--hl-bg); color: #5b3b05; font-weight: 600; white-space: nowrap;
}
.caption-ref.cleared { background: var(--surface-sunk); color: var(--muted); font-weight: 400; }

.timeline-wrap { position: relative; margin-bottom: 9px; }
.heat-bar {
  height: 6px; border-radius: 3px; background: var(--surface-sunk);
  overflow: hidden; position: relative; margin-bottom: 3px;
}
.heat-seg { position: absolute; top: 0; bottom: 0; background: rgba(138, 42, 43, 0.35); }
input[type="range"].scrubber {
  width: 100%; accent-color: var(--accent); cursor: pointer; margin: 0;
}

.dock-controls {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
}
.transport { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.play-btn {
  width: 38px; height: 38px; border-radius: 50%; background: var(--accent); color: #fff;
  display: grid; place-items: center; font-size: 14px; font-weight: 700; flex-shrink: 0;
}
.play-btn:hover { background: var(--accent-strong); }
.time-readout { font-family: var(--font-mono); font-size: 12px; color: var(--muted); white-space: nowrap; }
@media (max-width: 520px) {
  .dock-inner { padding: 9px 12px 11px; }
  .transport .btn { height: 28px; padding: 0 8px; font-size: 12px; }
  .play-btn { width: 34px; height: 34px; }
}
.chapters-strip { display: flex; gap: 5px; flex-wrap: wrap; max-width: 620px; }
.chap-btn {
  font-size: 11.5px; padding: 3px 8px; border-radius: var(--radius-pill);
  border: 1px solid var(--line); background: var(--bg); color: var(--muted);
}
.chap-btn:hover { border-color: var(--accent); color: var(--accent); }
.audio-err { font-size: 12px; color: var(--accent); }
.hidden { display: none !important; }
</style>
</head>
<body>
<header class="topbar">
  <div class="topbar-inner">
    <div class="brand" style="cursor:pointer" id="brandHome">
      <div class="brand-mark">ש</div>
      <div>
        <div class="brand-title">${escapeHtml(bundle.title)}</div>
        <div class="brand-sub">${escapeHtml(bundle.subtitle)}</div>
      </div>
    </div>
    <div id="topRightActions" style="display:flex;gap:8px;align-items:center"></div>
  </div>
</header>

<main id="app"></main>

<div id="dock" class="dock hidden">
  <div class="dock-inner">
    <div class="caption-strip">
      <div class="caption-text" id="captionText">Press play or click any passage in the text to start.</div>
      <div class="caption-ref cleared" id="captionRef">No active match</div>
    </div>
    <div class="timeline-wrap">
      <div class="heat-bar" id="heatBar"></div>
      <input type="range" id="scrubber" class="scrubber" min="0" max="100" step="0.1" value="0" />
    </div>
    <div class="dock-controls">
      <div class="transport">
        <button class="play-btn" id="playBtn" title="Play / Pause (Space)">▶</button>
        <button class="btn" id="back10" title="Back 10s">-10s</button>
        <button class="btn" id="fwd10" title="Forward 10s">+10s</button>
        <button class="btn" id="prevClause" title="Previous clause (←)">‹</button>
        <button class="btn" id="nextClause" title="Next clause (→)">›</button>
        <button class="btn" id="speedBtn" title="Playback speed">1×</button>
        <span class="time-readout" id="timeReadout">0:00 / 0:00</span>
      </div>
      <div class="chapters-strip" id="chaptersStrip"></div>
    </div>
    <div class="audio-err hidden" id="audioErr"></div>
  </div>
  <audio id="audioEl" preload="metadata"></audio>
</div>

<script id="bundle-data" type="application/json">${payload}</script>
<script>
(function () {
  const BUNDLE = JSON.parse(document.getElementById('bundle-data').textContent);
  const app = document.getElementById('app');
  const topRight = document.getElementById('topRightActions');
  const dock = document.getElementById('dock');
  const audio = document.getElementById('audioEl');
  const playBtn = document.getElementById('playBtn');
  const scrubber = document.getElementById('scrubber');
  const timeReadout = document.getElementById('timeReadout');
  const captionText = document.getElementById('captionText');
  const captionRef = document.getElementById('captionRef');
  const heatBar = document.getElementById('heatBar');
  const chaptersStrip = document.getElementById('chaptersStrip');
  const speedBtn = document.getElementById('speedBtn');
  const audioErr = document.getElementById('audioErr');

  const SPEEDS = [1, 1.25, 1.5, 2];
  const state = {
    view: 'catalog',
    filter: 'all',
    search: '',
    slug: null,
    trackId: null,
    activeDocId: null,
    showEnglish: true,
    showRail: true,
    follow: true,
    time: 0,
    speedIdx: 0,
    lastPaintedKey: null,
    lastAutoDoc: null,
    ignoreScrollUntil: 0,
  };

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ':' + String(r).padStart(2, '0');
  }

  function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function bucketLabel(b) {
    if (b === 'gemara-daf') return ['Gemara Daf', 'pill-daf'];
    if (b === 'structured-text') return ['Mishnah / Chumash', 'pill-struct'];
    return ['Search-First Topical', 'pill-search'];
  }

  function getCurrentItem() {
    return BUNDLE.items.find((x) => x.slug === state.slug) || null;
  }

  function getCurrentTrack(item) {
    if (!item) return null;
    return item.tracks.find((t) => t.id === state.trackId) || item.tracks[0] || null;
  }

  function findClauseAt(clauses, t) {
    if (!clauses || !clauses.length) return null;
    let lo = 0, hi = clauses.length - 1, found = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (clauses[mid].audioStart <= t) { found = clauses[mid]; lo = mid + 1; }
      else hi = mid - 1;
    }
    if (found && t <= found.audioEnd + 0.6) return found;
    return found;
  }

  function openCatalog() {
    audio.pause();
    state.view = 'catalog';
    state.slug = null;
    dock.classList.add('hidden');
    if (location.hash) history.replaceState(null, '', '#');
    render();
  }

  function openItem(slug, trackId) {
    const item = BUNDLE.items.find((x) => x.slug === slug);
    if (!item) return;
    state.view = 'player';
    state.slug = slug;
    state.trackId = trackId || item.defaultTrackId || (item.tracks[0] && item.tracks[0].id);
    state.activeDocId = item.documents[0] ? item.documents[0].id : null;
    state.follow = true;
    state.time = 0;
    state.lastPaintedKey = null;
    state.lastAutoDoc = null;
    audioErr.classList.add('hidden');
    audio.src = item.audioUrl;
    audio.playbackRate = SPEEDS[state.speedIdx];
    audio.currentTime = 0;
    dock.classList.remove('hidden');
    if (location.hash !== '#' + slug) history.replaceState(null, '', '#' + slug);
    render();
    updateForTime(0, false);
  }

  function seekTo(sec, shouldPlay) {
    const item = getCurrentItem();
    if (!item) return;
    const clamped = Math.max(0, Math.min(sec, item.fullDurationSec || item.trackedDurationSec || 3600));
    state.time = clamped;
    state.follow = true;
    try { audio.currentTime = clamped; } catch {}
    if (shouldPlay && audio.paused) {
      audio.play().catch(() => {});
    }
    updateForTime(clamped, true);
  }

  function renderCatalog() {
    topRight.innerHTML = '<span class="pill pill-mono">' + BUNDLE.items.length + ' recordings ready</span>';
    const counts = {
      all: BUNDLE.items.length,
      'gemara-daf': BUNDLE.items.filter((i) => i.bucket === 'gemara-daf').length,
      'structured-text': BUNDLE.items.filter((i) => i.bucket === 'structured-text').length,
      'topical-search': BUNDLE.items.filter((i) => i.bucket === 'topical-search').length,
    };

    const filtered = BUNDLE.items.filter((item) => {
      if (state.filter !== 'all' && item.bucket !== state.filter) return false;
      if (state.search) {
        const q = state.search.toLowerCase();
        const hay = (item.title + ' ' + (item.speaker || '') + ' ' + item.slug).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const allJevLags = [];
    const allClefLags = [];
    let totalTracks = 0;
    for (const item of BUNDLE.items) {
      for (const tr of item.tracks) {
        totalTracks++;
        if (tr.id === 'jev' && tr.metrics.latencyP50Ms) allJevLags.push(tr.metrics.latencyP50Ms);
        if (tr.id.startsWith('clef') && tr.metrics.latencyP50Ms) allClefLags.push(tr.metrics.latencyP50Ms);
      }
    }
    const avg = (arr) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;

    app.innerHTML = \`
      <div class="wrap">
        <div class="hero">
          <h1>Follow-Along Showcase</h1>
          <p>Click any recording below to open the full reading and listening view. Switch live between Async (Gemini 3.8 Flash), TypeSafe Jev, and Cloudflare Clef while the audio plays.</p>
        </div>

        <div class="stats-row">
          <div class="stat-card">
            <div class="stat-label">Recordings</div>
            <div class="stat-val">\${BUNDLE.items.length}</div>
            <div class="stat-hint">\${totalTracks} tracked model runs</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">TypeSafe Jev lag</div>
            <div class="stat-val">\${avg(allJevLags) ? avg(allJevLags) + ' ms' : '—'}</div>
            <div class="stat-hint">median per spoken phrase</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Cloudflare Clef lag</div>
            <div class="stat-val">\${avg(allClefLags) ? avg(allClefLags) + ' ms' : '—'}</div>
            <div class="stat-hint">Workers AI edge decision model</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Search-First</div>
            <div class="stat-val">\${counts['topical-search']}</div>
            <div class="stat-hint">sources found automatically via Sefaria</div>
          </div>
        </div>

        <div class="filters">
          <div class="filter-tabs">
            <button class="btn \${state.filter === 'all' ? 'active' : ''}" data-filter="all">All (\${counts.all})</button>
            <button class="btn \${state.filter === 'gemara-daf' ? 'active' : ''}" data-filter="gemara-daf">Gemara Daf (\${counts['gemara-daf']})</button>
            <button class="btn \${state.filter === 'structured-text' ? 'active' : ''}" data-filter="structured-text">Mishnah & Chumash (\${counts['structured-text']})</button>
            <button class="btn \${state.filter === 'topical-search' ? 'active' : ''}" data-filter="topical-search">Search-First Topical (\${counts['topical-search']})</button>
          </div>
          <input class="search-input" id="searchInput" type="search" placeholder="Filter by title or speaker..." value="\${esc(state.search)}" />
        </div>

        <div class="table-card">
          <table class="catalog">
            <thead>
              <tr>
                <th>Recording</th>
                <th>Category</th>
                <th>Sources</th>
                <th>Tracked</th>
                <th>Models compared (match % · median lag)</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              \${filtered.map((item) => {
                const [bText, bCls] = bucketLabel(item.bucket);
                const noteCount = item.tracks.reduce((m, t) => Math.max(m, (t.output.smartNotes || []).length), 0);
                const srcSummary = item.sourceMode === 'search-first'
                  ? 'Auto-discovered (' + item.documents.length + ' docs)'
                  : item.documents.map((d) => d.title).slice(0, 2).join(', ') + (item.documents.length > 2 ? ' +' + (item.documents.length - 2) : '');
                return \`
                  <tr data-open="\${esc(item.slug)}">
                    <td>
                      <div class="row-title">\${esc(item.title)}</div>
                      <div class="row-sub">\${esc(item.speaker || item.slug)}</div>
                    </td>
                    <td><span class="pill \${bCls}">\${bText}</span></td>
                    <td>
                      <div style="font-size:12.5px">\${esc(srcSummary)}</div>
                      <div class="row-sub">\${item.sourceMode === 'search-first' ? 'Sefaria search-first' : 'Given source text'}</div>
                    </td>
                    <td class="num">\${fmtTime(item.trackedDurationSec)}<div class="row-sub">of \${fmtTime(item.fullDurationSec)}</div></td>
                    <td>
                      <div class="model-chips">
                        \${item.tracks.map((tr) => {
                          const pct = Math.round((tr.metrics.matchedRate || 0) * 100);
                          const lag = tr.metrics.latencyP50Ms ? tr.metrics.latencyP50Ms + 'ms' : '';
                          return '<span class="pill pill-mono">' + esc(tr.shortLabel) + ' · ' + pct + '%' + (lag ? ' · ' + lag : '') + '</span>';
                        }).join('')}
                      </div>
                    </td>
                    <td class="num">\${noteCount ? '<span class="pill pill-plum">' + noteCount + (noteCount === 1 ? ' note' : ' notes') + '</span>' : '<span style="color:var(--muted)">—</span>'}</td>
                  </tr>
                \`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    \`;

    app.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => { state.filter = btn.dataset.filter; renderCatalog(); });
    });
    const si = document.getElementById('searchInput');
    if (si) si.addEventListener('input', (e) => { state.search = e.target.value; renderCatalog(); });
    app.querySelectorAll('tr[data-open]').forEach((row) => {
      row.addEventListener('click', () => openItem(row.dataset.open));
    });
  }

  function renderPlayer() {
    const item = getCurrentItem();
    const track = getCurrentTrack(item);
    if (!item || !track) return openCatalog();

    topRight.innerHTML = '<button class="btn" id="backCatalog">← All recordings</button>';
    document.getElementById('backCatalog').addEventListener('click', openCatalog);

    const [bText, bCls] = bucketLabel(item.bucket);
    const clauses = track.output.clauses || [];

    // Count hits per document and earliest timestamp per segment for click-to-seek.
    const hitsByDoc = new Map();
    const firstTimeBySeg = new Map();
    for (const c of clauses) {
      if (!c.match) continue;
      hitsByDoc.set(c.match.docId, (hitsByDoc.get(c.match.docId) || 0) + 1);
      if (!firstTimeBySeg.has(c.match.segmentId)) firstTimeBySeg.set(c.match.segmentId, c.audioStart);
    }

    if (!item.documents.some((d) => d.id === state.activeDocId)) {
      state.activeDocId = item.documents[0]?.id || null;
    }
    const activeDoc = item.documents.find((d) => d.id === state.activeDocId) || item.documents[0];
    const isRtl = activeDoc && activeDoc.language === 'he';
    const notes =
      (track.output.smartNotes && track.output.smartNotes.length ? track.output.smartNotes : null) ||
      (item.tracks.find((t) => t.output.smartNotes && t.output.smartNotes.length)?.output.smartNotes) ||
      [];

    app.innerHTML = \`
      <div class="player-shell">
        <div class="player-header">
          <div class="player-head-top">
            <div>
              <div class="player-meta">
                <span class="pill \${bCls}">\${bText}</span>
                <span class="pill pill-mono">\${item.sourceMode === 'search-first' ? 'Sefaria Search-First' : 'Given Source'}</span>
                \${item.speaker ? '<span>' + esc(item.speaker) + '</span>' : ''}
                <span>· \${clauses.length} clauses tracked (\${fmtTime(item.trackedDurationSec)})</span>
              </div>
              <h1 class="player-title">\${esc(item.title)}</h1>
            </div>
          </div>

          <div class="controls-bar">
            <div class="model-switcher" id="modelSwitcher">
              \${item.tracks.map((tr) => {
                const active = tr.id === track.id ? 'active' : '';
                const pct = Math.round((tr.metrics.matchedRate || 0) * 100);
                return '<button class="model-btn ' + active + '" data-track="' + esc(tr.id) + '">' +
                  esc(tr.label) +
                  ' <span class="lag">' + pct + '% · ' + tr.metrics.latencyP50Ms + 'ms</span>' +
                  '</button>';
              }).join('')}
            </div>

            <div class="toggles">
              <button class="btn \${state.follow ? 'active' : ''}" id="toggleFollow">\${state.follow ? 'Following audio' : 'Follow paused'}</button>
              <button class="btn \${state.showEnglish ? 'active' : ''}" id="toggleEn">English</button>
              <button class="btn \${state.showRail ? 'active' : ''}" id="toggleRail">Notes & Compare</button>
            </div>
          </div>
        </div>

        <div class="source-tabs" id="sourceTabs">
          \${item.documents.map((doc) => {
            const active = activeDoc && doc.id === activeDoc.id ? 'active' : '';
            const cnt = hitsByDoc.get(doc.id) || 0;
            return '<button class="source-tab ' + active + '" data-doc="' + esc(doc.id) + '">' +
              esc(doc.title) + ' <span class="cnt">(' + cnt + ')</span></button>';
          }).join('')}
        </div>

        <div class="player-grid \${state.showRail ? '' : 'no-rail'}">
          <section class="paper" id="paper">
            <div class="paper-head">
              <h2>\${esc(activeDoc ? activeDoc.title : 'Source')}</h2>
              <span class="hint">Click any highlighted or timed passage to jump audio there</span>
            </div>
            <div id="segmentsHost">
              \${(activeDoc ? activeDoc.segments : []).map((seg) => {
                const firstT = firstTimeBySeg.get(seg.id);
                const visited = firstT !== undefined;
                return \`
                  <article class="seg \${visited ? 'visited' : ''}" data-seg-id="\${esc(seg.id)}" \${visited ? 'data-seek="' + firstT + '"' : ''}>
                    <div class="seg-head">
                      <span class="seg-ref">\${esc(seg.ref)}</span>
                      \${visited ? '<span class="seg-jump">▶ ' + fmtTime(firstT) + '</span>' : ''}
                    </div>
                    <div class="seg-text \${isRtl ? 'rtl' : 'ltr'}" data-raw-text="1">\${esc(seg.text)}</div>
                    \${state.showEnglish && seg.altText ? '<div class="seg-alt">' + esc(seg.altText) + '</div>' : ''}
                  </article>
                \`;
              }).join('')}
            </div>
          </section>

          \${state.showRail ? \`
            <aside class="rail">
              <div class="rail-card">
                <div class="rail-title">
                  <span>Current Clause Across Models</span>
                  <span id="railTime" class="num">0:00</span>
                </div>
                <div id="compareBox" class="compare-box">Play or click a clause to compare models side-by-side.</div>
              </div>

              <div class="rail-card">
                <div class="rail-title">
                  <span>Smart Notes</span>
                  <span class="num">\${notes.length}</span>
                </div>
                <div id="notesHost">
                  \${notes.length ? notes.map((n) => \`
                    <div class="note-item" data-note-id="\${esc(n.id)}" data-seek="\${n.audioStart}">
                      <div class="note-top">
                        <span class="note-title">\${esc(n.title)}</span>
                        <span class="note-time">\${fmtTime(n.audioStart)}</span>
                      </div>
                      <div class="note-body">\${esc(n.body)}</div>
                    </div>
                  \`).join('') : '<div style="font-size:12.5px;color:var(--muted)">Smart notes are generated on the Async Gemini 3.8 Flash track. Switch to Async above to view them.</div>'}
                </div>
              </div>

              <div class="rail-card">
                <div class="rail-title">
                  <span>Spoken Clauses</span>
                  <span class="num">\${clauses.length}</span>
                </div>
                <div class="clause-list" id="clauseList">
                  \${clauses.map((c) => \`
                    <div class="clause-row" data-clause-id="\${c.id}" data-seek="\${c.audioStart}">
                      <div class="clause-meta">
                        <span>\${fmtTime(c.audioStart)} · \${esc(c.kind)}</span>
                        <span>\${esc(c.match ? c.match.ref : '—')}</span>
                      </div>
                      <div class="clause-speech">\${esc(c.raw)}</div>
                    </div>
                  \`).join('')}
                </div>
              </div>
            </aside>
          \` : ''}
        </div>
      </div>
    \`;

    // Wire events
    app.querySelectorAll('[data-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.trackId = btn.dataset.track;
        state.lastPaintedKey = null;
        renderPlayer();
        updateForTime(state.time, true);
      });
    });
    app.querySelectorAll('[data-doc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeDocId = btn.dataset.doc;
        state.follow = false;
        state.lastPaintedKey = null;
        renderPlayer();
        updateForTime(state.time, false);
      });
    });
    document.getElementById('toggleFollow')?.addEventListener('click', () => {
      state.follow = !state.follow;
      renderPlayer();
      updateForTime(state.time, state.follow);
    });
    document.getElementById('toggleEn')?.addEventListener('click', () => {
      state.showEnglish = !state.showEnglish;
      state.lastPaintedKey = null;
      renderPlayer();
      updateForTime(state.time, false);
    });
    document.getElementById('toggleRail')?.addEventListener('click', () => {
      state.showRail = !state.showRail;
      state.lastPaintedKey = null;
      renderPlayer();
      updateForTime(state.time, false);
    });
    app.querySelectorAll('[data-seek]').forEach((el) => {
      el.addEventListener('click', () => seekTo(Number(el.dataset.seek), true));
    });

    // Build timeline heatbar & chapters
    const dur = Math.max(item.trackedDurationSec || 1, ...clauses.map((c) => c.audioEnd || 0));
    scrubber.max = String(item.fullDurationSec || dur);
    heatBar.innerHTML = clauses
      .filter((c) => c.match)
      .map((c) => {
        const left = (c.audioStart / Number(scrubber.max)) * 100;
        const width = Math.max(0.35, ((c.audioEnd - c.audioStart) / Number(scrubber.max)) * 100);
        return '<div class="heat-seg" style="left:' + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%"></div>';
      })
      .join('');

    const chaps = track.output.chapters || [];
    chaptersStrip.innerHTML = chaps
      .slice(0, 6)
      .map((ch) => '<button class="chap-btn" data-chap="' + ch.start + '">' + fmtTime(ch.start) + ' ' + esc(ch.title) + '</button>')
      .join('');
    chaptersStrip.querySelectorAll('[data-chap]').forEach((b) => {
      b.addEventListener('click', () => seekTo(Number(b.dataset.chap), true));
    });
  }

  function paintHighlight(clause, allowScroll) {
    const item = getCurrentItem();
    if (!item) return;

    // Auto-switch document tab if follow is active and speaker moved to another doc (e.g. Gemara -> Rashi).
    if (clause && clause.match && state.follow && clause.match.docId !== state.activeDocId) {
      state.activeDocId = clause.match.docId;
      state.lastPaintedKey = null;
      renderPlayer();
    }

    const paintKey = clause ? clause.id + ':' + (clause.match ? clause.match.segmentId + ':' + (clause.match.charRange || []).join(',') : 'none') : 'none';
    if (paintKey === state.lastPaintedKey) return;
    state.lastPaintedKey = paintKey;

    // Clear previous segment highlight and restore plain text.
    const activeDoc = item.documents.find((d) => d.id === state.activeDocId);
    if (!activeDoc) return;
    const segMap = new Map(activeDoc.segments.map((s) => [s.id, s]));

    document.querySelectorAll('#segmentsHost .seg').forEach((el) => {
      const id = el.dataset.segId;
      const seg = segMap.get(id);
      const textEl = el.querySelector('[data-raw-text]');
      if (!seg || !textEl) return;

      if (clause && clause.match && clause.match.segmentId === id) {
        el.classList.add('active-seg');
        const range = clause.match.charRange;
        if (range && range.length === 2 && range[1] > range[0] && range[1] <= seg.text.length) {
          const pre = esc(seg.text.slice(0, range[0]));
          const mid = esc(seg.text.slice(range[0], range[1]));
          const post = esc(seg.text.slice(range[1]));
          textEl.innerHTML = pre + '<mark class="speech-hl">' + mid + '</mark>' + post;
        } else {
          textEl.innerHTML = '<mark class="speech-hl">' + esc(seg.text) + '</mark>';
        }
        if (allowScroll && state.follow) {
          state.ignoreScrollUntil = Date.now() + 700;
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      } else {
        if (el.classList.contains('active-seg')) {
          el.classList.remove('active-seg');
          textEl.textContent = seg.text;
        }
      }
    });
  }

  function updateForTime(t, allowScroll) {
    const item = getCurrentItem();
    const track = getCurrentTrack(item);
    if (!item || !track) return;

    state.time = t;
    scrubber.value = String(t);
    timeReadout.textContent = fmtTime(t) + ' / ' + fmtTime(item.fullDurationSec || item.trackedDurationSec);

    const clause = findClauseAt(track.output.clauses, t);
    if (clause) {
      captionText.textContent = clause.raw;
      if (clause.match) {
        captionRef.textContent = clause.match.ref + (clause.matcherLatencyMs ? ' · ' + clause.matcherLatencyMs + 'ms' : '');
        captionRef.classList.remove('cleared');
      } else {
        captionRef.textContent = clause.kind + ' (no source highlight)';
        captionRef.classList.add('cleared');
      }
    } else {
      captionText.textContent = 'Press play or click any passage in the text to start.';
      captionRef.textContent = 'Ready';
      captionRef.classList.add('cleared');
    }

    paintHighlight(clause, allowScroll);

    // Update rail: active clause highlight, active smart note, and cross-model comparison.
    const railTime = document.getElementById('railTime');
    if (railTime) railTime.textContent = fmtTime(t);

    document.querySelectorAll('#clauseList .clause-row').forEach((row) => {
      const isAct = clause && Number(row.dataset.clauseId) === clause.id;
      row.classList.toggle('active-clause', Boolean(isAct));
      if (isAct && state.follow) {
        row.scrollIntoView({ block: 'nearest' });
      }
    });

    document.querySelectorAll('#notesHost .note-item').forEach((el) => {
      const nt = Number(el.dataset.seek);
      el.classList.toggle('active-note', t >= nt - 2 && t <= nt + 45);
    });

    const cmpBox = document.getElementById('compareBox');
    if (cmpBox && clause) {
      cmpBox.innerHTML = item.tracks.map((tr) => {
        const other = findClauseAt(tr.output.clauses, t);
        const ref = other && other.match ? other.match.ref : (other ? other.kind + ' (clear)' : '—');
        const q = other && other.match ? other.match.quote.slice(0, 64) : '';
        const lag = other && other.matcherLatencyMs ? ' · ' + other.matcherLatencyMs + 'ms' : '';
        return '<div class="cmp-row">' +
          '<div class="cmp-model">' + esc(tr.shortLabel) + '</div>' +
          '<div class="cmp-val"><div>' + esc(ref + lag) + '</div>' +
          (q ? '<div class="cmp-quote">' + esc(q) + '</div>' : '') +
          '</div></div>';
      }).join('');
    }
  }

  function render() {
    if (state.view === 'catalog') renderCatalog();
    else renderPlayer();
  }

  // Audio events
  playBtn.addEventListener('click', () => {
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  });
  audio.addEventListener('play', () => { playBtn.textContent = '❚❚'; audioErr.classList.add('hidden'); });
  audio.addEventListener('pause', () => { playBtn.textContent = '▶'; });
  audio.addEventListener('timeupdate', () => updateForTime(audio.currentTime, true));
  audio.addEventListener('error', () => {
    audioErr.textContent = 'Audio stream blocked or unavailable in this browser. You can still step through clauses with ← / → or click any clause on the right.';
    audioErr.classList.remove('hidden');
  });

  scrubber.addEventListener('input', () => seekTo(Number(scrubber.value), false));
  document.getElementById('back10').addEventListener('click', () => seekTo(state.time - 10, false));
  document.getElementById('fwd10').addEventListener('click', () => seekTo(state.time + 10, false));
  speedBtn.addEventListener('click', () => {
    state.speedIdx = (state.speedIdx + 1) % SPEEDS.length;
    audio.playbackRate = SPEEDS[state.speedIdx];
    speedBtn.textContent = SPEEDS[state.speedIdx] + '×';
  });

  function stepClause(delta) {
    const item = getCurrentItem();
    const track = getCurrentTrack(item);
    if (!track) return;
    const clauses = track.output.clauses || [];
    const cur = findClauseAt(clauses, state.time);
    const idx = cur ? Math.max(0, Math.min(clauses.length - 1, cur.id + delta)) : 0;
    if (clauses[idx]) seekTo(clauses[idx].audioStart + 0.05, false);
  }
  document.getElementById('prevClause').addEventListener('click', () => stepClause(-1));
  document.getElementById('nextClause').addEventListener('click', () => stepClause(1));

  document.getElementById('brandHome').addEventListener('click', openCatalog);

  window.addEventListener('keydown', (e) => {
    if (state.view !== 'player') return;
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); playBtn.click(); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); stepClause(1); }
    else if (e.code === 'ArrowLeft') { e.preventDefault(); stepClause(-1); }
  });

  // Pause auto-follow when reader scrolls manually, just like demo.talmud.dev.
  window.addEventListener('wheel', () => {
    if (state.view === 'player' && state.follow && Date.now() > state.ignoreScrollUntil) {
      state.follow = false;
      const btn = document.getElementById('toggleFollow');
      if (btn) { btn.classList.remove('active'); btn.textContent = 'Follow paused'; }
    }
  }, { passive: true });

  // Initial route
  const initialSlug = location.hash ? location.hash.slice(1) : '';
  if (initialSlug && BUNDLE.items.some((i) => i.slug === initialSlug)) {
    openItem(initialSlug);
  } else {
    render();
  }
})();
</script>
</body>
</html>`;
}
