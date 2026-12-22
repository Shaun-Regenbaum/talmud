/**
 * Self-contained Follow-Along Demo Studio renderer.
 *
 * Designed for calm, distraction-free reading and listening:
 *   1. Catalog table of tracked recordings -> click any row to open.
 *   2. Traditional Hebrew-only Mikraot Gedolot / Tzurat HaDaf page layout:
 *      - Main text (Gemara / Chumash / Mishnah) flows continuously in classic
 *        Hebrew serif, with Rashi side-by-side in the commentary column on the
 *        same page (no tab-hopping between Gemara and Rashi).
 *      - English translations stay hidden (used behind the scenes for matching;
 *        optional quiet toggle if wanted).
 *      - No permanent sidebars or debug cards competing with the text; model
 *        comparison and Smart Notes live in a quiet slide-over drawer.
 *      - Minimal bottom-docked player scoped to the tracked audio span.
 */

import { applyHighlightLayers } from '../align/postprocess.ts';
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
          clauses: applyHighlightLayers(tr.output.clauses).map((c) => ({
            id: c.id,
            raw: c.raw.replace(/\\"/g, '"'),
            kind: c.kind,
            action: c.action,
            audioStart: Number(c.audioStart.toFixed(2)),
            audioEnd: Number(c.audioEnd.toFixed(2)),
            validation: c.validation,
            matcherLatencyMs: c.matcherLatencyMs,
            highlight: c.highlight,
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
  --bg: #f6f2e9;
  --paper: #fcfaf4;
  --surface: #ffffff;
  --surface-sunk: #efeae0;
  --fg: #1b1916;
  --muted: #6e695f;
  --line: #e2dcd0;
  --accent: #8a2a2b;
  --accent-soft: rgba(138, 42, 43, 0.1);
  --accent-strong: #6e2021;
  --hl-bg: #f8e2a4;
  --hl-border: #ba7812;
  --hl-glow: rgba(248, 226, 164, 0.55);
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

/* ---- Minimal Sticky Header ---- */
.topbar {
  position: sticky; top: 0; z-index: 40;
  background: rgba(246, 242, 233, 0.94);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--line);
}
.topbar-inner {
  max-width: 1120px; margin: 0 auto; padding: 10px 18px;
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
}
.brand { display: flex; align-items: center; gap: 9px; cursor: pointer; }
.brand-mark {
  width: 26px; height: 26px; border-radius: 6px; background: var(--accent); color: #fff;
  display: grid; place-items: center; font-family: var(--font-he); font-weight: 700; font-size: 15px;
}
.brand-title { font-family: var(--font-display); font-weight: 700; font-size: 15px; letter-spacing: -0.01em; }
.top-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

.btn {
  display: inline-flex; align-items: center; gap: 5px;
  height: 30px; padding: 0 11px; border-radius: var(--radius);
  border: 1px solid var(--line); background: var(--surface);
  font-size: 12.5px; font-weight: 500; transition: background 0.12s, border-color 0.12s;
}
.btn:hover { background: var(--surface-sunk); }
.btn.active { background: var(--accent); color: #fff; border-color: var(--accent); }

.pill {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 8px; border-radius: var(--radius-pill);
  font-size: 11.5px; font-weight: 500; white-space: nowrap;
}
.pill-daf { background: var(--accent-soft); color: var(--accent); }
.pill-struct { background: var(--blue-soft); color: var(--blue); }
.pill-search { background: var(--teal-soft); color: var(--teal); }
.pill-plum { background: var(--plum-soft); color: var(--plum); }
.pill-mono { font-family: var(--font-mono); font-size: 11px; background: var(--surface-sunk); color: var(--fg); border: 1px solid var(--line); }

/* ---- Catalog View ---- */
.wrap { max-width: 1120px; margin: 0 auto; padding: 28px 18px 80px; }
.hero { margin-bottom: 20px; }
.hero h1 { font-family: var(--font-display); font-size: 26px; margin: 0 0 5px; letter-spacing: -0.02em; }
.hero p { margin: 0; color: var(--muted); font-size: 14px; max-width: 680px; line-height: 1.5; }

.filters { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
.filter-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.search-input {
  height: 32px; padding: 0 11px; border-radius: var(--radius);
  border: 1px solid var(--line); background: var(--surface);
  font-size: 13px; min-width: 220px; color: var(--fg);
}

.table-card { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; overflow-x: auto; }
table.catalog { width: 100%; border-collapse: collapse; font-size: 13.5px; }
table.catalog th {
  text-align: left; padding: 10px 14px; font-size: 11px; font-family: var(--font-mono);
  text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted);
  border-bottom: 1px solid var(--line); background: var(--surface-sunk); white-space: nowrap;
}
table.catalog td { padding: 12px 14px; border-bottom: 1px solid var(--line); vertical-align: middle; }
table.catalog tbody tr { cursor: pointer; transition: background 0.1s; }
table.catalog tbody tr:hover { background: #fbf8f1; }
table.catalog tbody tr:last-child td { border-bottom: none; }
.row-title { font-weight: 600; color: var(--fg); line-height: 1.3; }
.row-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
.model-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.num { font-family: var(--font-mono); font-size: 12px; white-space: nowrap; }

/* ---- Calm Single-Focus Reading Page (Mikraot Gedolot / Tzurat HaDaf) ---- */
.reader-shell { max-width: 980px; margin: 0 auto; padding: 18px 18px 155px; }

.page-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  flex-wrap: wrap; margin-bottom: 14px;
}
.page-title-block h1 { font-family: var(--font-display); font-size: 19px; margin: 0; }
.page-title-block .sub { font-size: 12.5px; color: var(--muted); margin-top: 2px; }

.page-pills { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.model-select {
  height: 30px; padding: 0 10px; border-radius: var(--radius);
  border: 1px solid var(--line); background: var(--surface);
  font-size: 12.5px; font-weight: 500; color: var(--fg); cursor: pointer;
}

/* The Book Page */
.sefer-page {
  background: var(--paper);
  border: 1px solid #dfd7c7;
  border-radius: 6px;
  padding: 28px 32px 34px;
  box-shadow: 0 2px 14px rgba(45, 32, 12, 0.055), inset 0 0 0 1px rgba(255,255,255,0.6);
}
.sefer-header {
  display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
  padding-bottom: 10px; margin-bottom: 20px; border-bottom: 2px double #d7cebc;
  direction: rtl;
}
.sefer-heading { font-family: var(--font-he); font-size: 22px; font-weight: 700; color: var(--fg); }
.sefer-amud-tabs { display: flex; gap: 6px; direction: ltr; flex-wrap: wrap; }
.amud-tab {
  font-size: 12px; padding: 3px 10px; border-radius: var(--radius-pill);
  border: 1px solid var(--line); background: var(--surface); color: var(--muted);
}
.amud-tab.active { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); font-weight: 600; }

/* Traditional two-column Mikraot Gedolot / Daf layout (RTL: Main on right, Rashi on left) */
.daf-columns {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(240px, 1fr);
  gap: 28px;
  direction: rtl;
  align-items: start;
}
.daf-columns.single-col { grid-template-columns: minmax(0, 1fr); max-width: 720px; margin: 0 auto; }
@media (max-width: 780px) {
  .sefer-page { padding: 18px 16px 24px; }
  .daf-columns { grid-template-columns: minmax(0, 1fr); gap: 20px; }
}

.col-label {
  font-family: var(--font-mono); font-size: 10.5px; text-transform: uppercase;
  letter-spacing: 0.06em; color: var(--muted); margin-bottom: 10px;
  padding-bottom: 5px; border-bottom: 1px solid var(--line);
  direction: ltr; display: flex; justify-content: space-between;
}

.main-flow {
  font-family: var(--font-he); font-size: 23px; line-height: 1.9;
  text-align: justify; color: var(--fg);
}
.main-flow.ltr-flow {
  direction: ltr; font-family: var(--font-serif); font-size: 17.5px; line-height: 1.75; text-align: left;
}

.rashi-col {
  border-right: 1px solid #dfd7c7;
  padding-right: 22px;
}
@media (max-width: 780px) {
  .rashi-col { border-right: none; padding-right: 0; border-top: 1px solid #dfd7c7; padding-top: 16px; }
}
.rashi-flow {
  font-family: var(--font-he); font-size: 16.5px; line-height: 1.72;
  text-align: justify; color: #2b2722;
}

/* Continuous inline segments on the page */
.seg-inline {
  display: inline; border-radius: 4px; transition: background 0.15s;
}
.seg-inline.visited { cursor: pointer; }
.seg-inline.visited:hover { background: rgba(138, 42, 43, 0.065); }
.seg-sep {
  display: inline-block; margin: 0 5px; color: #b9ae98; font-size: 14px; vertical-align: middle;
  user-select: none;
}

.rashi-entry {
  margin-bottom: 8px; padding: 3px 5px; margin-right: -5px; border-radius: 5px;
  transition: background 0.15s;
}
.rashi-entry.visited { cursor: pointer; }
.rashi-entry.visited:hover { background: rgba(138, 42, 43, 0.06); }
.rashi-dh { font-weight: 700; color: #161411; }

/* Optional English translation (hidden by default) */
.seg-en-block {
  display: block; direction: ltr; text-align: left;
  font-family: var(--font-serif); font-size: 14px; line-height: 1.55;
  color: #5b564c; margin: 6px 0 12px; padding-left: 10px; border-left: 2px solid var(--line);
}

/* Two-level highlight: subtle general-area wash + crisp active phrase focus */
.region-active {
  background: rgba(138, 42, 43, 0.068);
  border-radius: 5px;
  padding: 2px 3px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
.region-held {
  background: rgba(138, 42, 43, 0.045);
  border-radius: 5px;
  padding: 2px 3px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
mark.speech-hl {
  background: var(--hl-bg); color: inherit;
  padding: 2px 4px; border-radius: 4px;
  border-bottom: 2.5px solid var(--hl-border);
  box-shadow: 0 0 0 3px var(--hl-glow);
}
mark.speech-hl.held {
  background: rgba(248, 226, 164, 0.62);
  border-bottom: 2px solid rgba(186, 120, 18, 0.55);
  box-shadow: 0 0 0 2px rgba(248, 226, 164, 0.25);
}

/* Subtle floating Smart Note / Potential Anchor toast (docked cleanly off the Hebrew text) */
.note-toast {
  position: fixed; left: 20px; bottom: 120px; z-index: 45;
  max-width: 310px; background: var(--surface); border: 1px solid #d9cfbd;
  border-left: 3px solid var(--accent); border-radius: 9px;
  padding: 10px 13px; box-shadow: 0 8px 24px rgba(35, 25, 10, 0.12);
}
.note-toast.anchor-only { border-left-color: var(--teal); cursor: pointer; }
.note-toast-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 3px; }
.note-toast-title { font-weight: 600; font-size: 12.5px; color: var(--accent); }
.note-toast.anchor-only .note-toast-title { color: var(--teal); }
.note-toast-body { font-size: 12px; color: #3d3933; line-height: 1.42; }
.scrubber-wrap { position: relative; margin: 0 0 7px; }
.anchor-pins { position: relative; height: 8px; margin-bottom: 2px; }
.anchor-pin {
  position: absolute; top: 1px; width: 7px; height: 7px; border-radius: 50%;
  background: var(--teal); border: 1.5px solid #fff; transform: translateX(-50%);
  cursor: pointer; box-shadow: 0 0 0 1px rgba(45, 102, 88, 0.35);
}
.anchor-pin.has-note { background: var(--accent); box-shadow: 0 0 0 1px rgba(138, 42, 43, 0.35); }

/* Slide-over Inspect Drawer (closed by default so the page stays calm) */
.drawer-backdrop {
  position: fixed; inset: 0; z-index: 60; background: rgba(25, 20, 12, 0.25);
}
.drawer {
  position: fixed; top: 0; right: 0; bottom: 0; width: min(400px, 92vw); z-index: 65;
  background: var(--surface); border-left: 1px solid var(--line);
  box-shadow: -8px 0 32px rgba(25, 20, 12, 0.14);
  display: flex; flex-direction: column;
}
.drawer-head {
  padding: 14px 16px; border-bottom: 1px solid var(--line);
  display: flex; align-items: center; justify-content: space-between;
}
.drawer-head h3 { margin: 0; font-family: var(--font-display); font-size: 15px; }
.drawer-body { padding: 14px 16px 28px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 16px; }
.drawer-sec-title {
  font-family: var(--font-mono); font-size: 11px; text-transform: uppercase;
  letter-spacing: 0.05em; color: var(--muted); margin-bottom: 8px;
}
.cmp-row { display: flex; justify-content: space-between; gap: 8px; padding: 7px 0; border-bottom: 1px solid var(--line); font-size: 12.5px; }
.cmp-row:last-child { border-bottom: none; }
.cmp-val { text-align: right; font-family: var(--font-mono); font-size: 11px; color: var(--muted); max-width: 220px; }
.cmp-q { font-family: var(--font-he); font-size: 14px; color: var(--fg); direction: rtl; margin-top: 2px; }
.note-card {
  padding: 9px 11px; border-radius: 7px; border: 1px solid var(--line); background: var(--bg);
  cursor: pointer; margin-bottom: 7px;
}
.note-card:hover { border-color: var(--accent); }
.clause-row { padding: 6px 8px; border-radius: 6px; cursor: pointer; font-size: 12.5px; }
.clause-row:hover { background: var(--surface-sunk); }
.clause-row.active-clause { background: var(--accent-soft); }
.clause-meta { display: flex; justify-content: space-between; font-family: var(--font-mono); font-size: 10.5px; color: var(--muted); }

/* ---- Minimal Bottom Dock ---- */
.dock {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 50;
  background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(10px);
  border-top: 1px solid var(--line);
  box-shadow: 0 -4px 20px rgba(35, 25, 10, 0.07);
}
.dock-inner { max-width: 980px; margin: 0 auto; padding: 10px 18px 12px; }
.caption-strip {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  margin-bottom: 6px; min-height: 22px;
}
.caption-text {
  font-size: 13.5px; color: var(--fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1;
}
.caption-ref {
  font-family: var(--font-mono); font-size: 11px; padding: 2px 8px; border-radius: var(--radius-pill);
  background: var(--hl-bg); color: #5b3b05; font-weight: 600; white-space: nowrap;
}
.caption-ref.cleared { background: var(--surface-sunk); color: var(--muted); font-weight: 400; }

input[type="range"].scrubber { width: 100%; accent-color: var(--accent); cursor: pointer; margin: 0 0 7px; }
.dock-controls { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.transport { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.play-btn {
  width: 36px; height: 36px; border-radius: 50%; background: var(--accent); color: #fff;
  display: grid; place-items: center; font-size: 13px; font-weight: 700; flex-shrink: 0;
}
.play-btn:hover { background: var(--accent-strong); }
.time-readout { font-family: var(--font-mono); font-size: 12px; color: var(--muted); white-space: nowrap; }
.slice-note { font-size: 11.5px; color: var(--muted); }
.audio-err { font-size: 11.5px; color: var(--accent); margin-top: 5px; }
.hidden { display: none !important; }

/* ---- Live Mic & 1x Replay View ---- */
.live-setup {
  position: sticky; top: 54px; z-index: 25;
  background: var(--surface); border: 1px solid var(--line); border-radius: 10px;
  padding: 14px 18px; margin-bottom: 16px; display: flex; flex-direction: column; gap: 10px;
  box-shadow: 0 4px 16px rgba(40, 30, 20, 0.06);
}
.live-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.live-input {
  height: 32px; padding: 0 11px; border-radius: var(--radius);
  border: 1px solid var(--line); background: var(--bg); font-size: 13px; color: var(--fg); min-width: 240px;
}
.live-textarea {
  width: 100%; min-height: 110px; padding: 10px 12px; border-radius: var(--radius);
  border: 1px solid var(--line); background: var(--bg); font-family: var(--font-serif);
  font-size: 14px; color: var(--fg); resize: vertical;
}
.live-dot {
  width: 9px; height: 9px; border-radius: 50%; background: #c92a2a;
  display: inline-block; animation: pulse 1.2s infinite;
}
@keyframes pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.4; transform: scale(0.85); } }
.live-metrics { font-family: var(--font-mono); font-size: 11.5px; color: var(--muted); display: flex; gap: 12px; flex-wrap: wrap; }
.live-caption {
  font-size: 13px; color: var(--fg); background: var(--bg);
  border: 1px solid var(--line); border-radius: 6px; padding: 6px 10px;
  min-height: 29px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

@media (max-width: 520px) {
  .dock-inner { padding: 8px 12px 10px; }
  .transport .btn { height: 28px; padding: 0 8px; font-size: 12px; }
  .play-btn { width: 32px; height: 32px; }
}
</style>
</head>
<body>
<header class="topbar">
  <div class="topbar-inner">
    <div class="brand" id="brandHome">
      <div class="brand-mark">ש</div>
      <div class="brand-title">${escapeHtml(bundle.title)}</div>
    </div>
    <div class="top-actions" id="topActions"></div>
  </div>
</header>

<main id="app"></main>

<div id="noteToast" class="note-toast hidden"></div>

<div id="drawerBackdrop" class="drawer-backdrop hidden"></div>
<aside id="drawer" class="drawer hidden">
  <div class="drawer-head">
    <h3>Models & Notes</h3>
    <button class="btn" id="closeDrawer">Close</button>
  </div>
  <div class="drawer-body" id="drawerBody"></div>
</aside>

<div id="dock" class="dock hidden">
  <div class="dock-inner">
    <div class="caption-strip">
      <div class="caption-text" id="captionText">Press play or click any passage to start.</div>
      <div class="caption-ref cleared" id="captionRef">Ready</div>
    </div>
    <div class="scrubber-wrap">
      <div class="anchor-pins" id="anchorPins"></div>
      <input type="range" id="scrubber" class="scrubber" style="margin:0" min="0" max="100" step="0.1" value="0" />
    </div>
    <div class="dock-controls">
      <div class="transport">
        <button class="play-btn" id="playBtn" title="Play / Pause (Space)">▶</button>
        <button class="btn" id="back10">-10s</button>
        <button class="btn" id="fwd10">+10s</button>
        <button class="btn" id="prevClause" title="Previous clause (←)">‹</button>
        <button class="btn" id="nextClause" title="Next clause (→)">›</button>
        <button class="btn" id="speedBtn">1×</button>
        <span class="time-readout" id="timeReadout">0:00 / 0:00</span>
      </div>
      <div class="slice-note" id="sliceNote"></div>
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
  const topActions = document.getElementById('topActions');
  const dock = document.getElementById('dock');
  const audio = document.getElementById('audioEl');
  const playBtn = document.getElementById('playBtn');
  const scrubber = document.getElementById('scrubber');
  const anchorPins = document.getElementById('anchorPins');
  const timeReadout = document.getElementById('timeReadout');
  const sliceNote = document.getElementById('sliceNote');
  const captionText = document.getElementById('captionText');
  const captionRef = document.getElementById('captionRef');
  const speedBtn = document.getElementById('speedBtn');
  const audioErr = document.getElementById('audioErr');
  const noteToast = document.getElementById('noteToast');
  const drawer = document.getElementById('drawer');
  const drawerBackdrop = document.getElementById('drawerBackdrop');
  const drawerBody = document.getElementById('drawerBody');

  const SPEEDS = [1, 1.25, 1.5, 2];
  const state = {
    view: 'catalog',
    filter: 'all',
    search: '',
    slug: null,
    trackId: null,
    pageGroupIdx: 0,
    showEnglish: false,
    drawerOpen: false,
    follow: true,
    time: 0,
    speedIdx: 0,
    lastPaintedKey: null,
    ignoreScrollUntil: 0,
    dismissedNotes: new Set(),
    // Live sub-500ms streaming state (1x live MP3 simulator + live microphone)
    live: {
      modeTab: 'sim', // 'sim' | 'mic'
      clips: [],
      selectedSlug: 'kiddushin-11-levin',
      engine: 'dual-stream', // 'dual-stream' | 'soniox-clef2' | 'openai-clef2' | 'cf-edge'
      rate: 1,
      preset: 'kiddushin-11',
      customRef: 'Berakhot 33a',
      customRashi: true,
      customText: '',
      customTitle: 'English Lecture Sample',
      sessionId: null,
      title: '',
      documents: [],
      pageGroupIdx: 0,
      runningMode: null, // 'mic' | 'replay' | null
      status: 'Pick any audio clip and press Simulate Live.',
      liveCaption: '',
      lastClause: null,
      lastTier: '',
      lastScrollKey: '',
      anchors: [],
      chunksSent: 0,
      lastLatencyMs: 0,
      totalCostUsd: 0,
      curSec: 0,
      durSec: 0,
      error: '',
    },
  };
  let micCleanup = null;
  let replayTimer = null;
  let replayAudio = null;
  let liveEventSource = null;

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function bucketLabel(b) {
    if (b === 'gemara-daf') return ['Gemara Daf', 'pill-daf'];
    if (b === 'structured-text') return ['Mishnah / Chumash', 'pill-struct'];
    return ['Search-First Topical', 'pill-search'];
  }

  /**
   * Pair each main document with its matching Rashi/commentary document onto ONE
   * Mikraot Gedolot / Tzurat HaDaf page so the reader never hops between Gemara & Rashi tabs.
   */
  function buildPageGroups(item) {
    const groups = [];
    const used = new Set();
    for (const doc of item.documents) {
      if (used.has(doc.id)) continue;
      if (doc.sourceKind === 'commentary') continue;
      used.add(doc.id);
      const rashi = item.documents.find(
        (d) => !used.has(d.id) && d.sourceKind === 'commentary' && d.title.includes(doc.title),
      );
      if (rashi) used.add(rashi.id);
      groups.push({ label: doc.title, main: doc, commentary: rashi || null });
    }
    for (const doc of item.documents) {
      if (!used.has(doc.id)) {
        groups.push({ label: doc.title, main: doc, commentary: null });
      }
    }
    return groups;
  }

  function getCurrentItem() { return BUNDLE.items.find((x) => x.slug === state.slug) || null; }
  function getCurrentTrack(item) {
    if (!item) return null;
    return item.tracks.find((t) => t.id === state.trackId) || item.tracks[0] || null;
  }
  function getItemNotes(item, track) {
    if (track?.output.smartNotes?.length) return track.output.smartNotes;
    return item.tracks.find((t) => t.output.smartNotes?.length)?.output.smartNotes || [];
  }
  function getItemAnchors(item, track) {
    if (track?.output.anchorOpportunities?.length) return track.output.anchorOpportunities;
    return item.tracks.find((t) => t.output.anchorOpportunities?.length)?.output.anchorOpportunities || [];
  }

  function findClauseAt(clauses, t) {
    if (!clauses || !clauses.length) return null;
    let lo = 0, hi = clauses.length - 1, found = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (clauses[mid].audioStart <= t) { found = clauses[mid]; lo = mid + 1; }
      else hi = mid - 1;
    }
    return found;
  }

  function stopLive() {
    if (liveEventSource) { try { liveEventSource.close(); } catch {} liveEventSource = null; }
    if (micCleanup) { try { micCleanup(); } catch {} micCleanup = null; }
    if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
    if (replayAudio) { try { replayAudio.pause(); } catch {} replayAudio = null; }
    state.live.runningMode = null;
  }

  function openCatalog() {
    audio.pause();
    stopLive();
    state.view = 'catalog';
    state.slug = null;
    setDrawer(false);
    noteToast.classList.add('hidden');
    dock.classList.add('hidden');
    if (location.hash) history.replaceState(null, '', '#');
    render();
  }

  function openLive() {
    audio.pause();
    stopLive();
    state.view = 'live';
    state.slug = null;
    setDrawer(false);
    noteToast.classList.add('hidden');
    dock.classList.add('hidden');
    if (location.hash !== '#live') history.replaceState(null, '', '#live');
    render();
    initLiveClips();
  }

  function openItem(slug) {
    const item = BUNDLE.items.find((x) => x.slug === slug);
    if (!item) return;
    state.view = 'player';
    state.slug = slug;
    state.trackId = item.defaultTrackId || item.tracks[0]?.id;
    state.pageGroupIdx = 0;
    state.follow = true;
    state.showEnglish = false;
    state.time = 0;
    state.lastPaintedKey = null;
    state.dismissedNotes = new Set();
    setDrawer(false);
    audioErr.classList.add('hidden');
    audio.src = item.audioUrl;
    audio.playbackRate = SPEEDS[state.speedIdx];
    audio.currentTime = 0;
    dock.classList.remove('hidden');
    if (location.hash !== '#' + slug) history.replaceState(null, '', '#' + slug);

    // Start on the page group of the first matched clause (e.g. 11a).
    const track = getCurrentTrack(item);
    const groups = buildPageGroups(item);
    const firstMatch = track?.output.clauses.find((c) => c.match);
    if (firstMatch?.match) {
      const idx = groups.findIndex(
        (g) => g.main.id === firstMatch.match.docId || g.commentary?.id === firstMatch.match.docId,
      );
      if (idx >= 0) state.pageGroupIdx = idx;
    }
    render();
    updateForTime(0, false);
  }

  function setDrawer(open) {
    state.drawerOpen = open;
    drawer.classList.toggle('hidden', !open);
    drawerBackdrop.classList.toggle('hidden', !open);
    if (open) renderDrawer();
  }

  function seekTo(sec, shouldPlay) {
    const item = getCurrentItem();
    if (!item) return;
    const maxT = item.trackedDurationSec || item.fullDurationSec || 3600;
    const clamped = Math.max(0, Math.min(sec, maxT));
    state.time = clamped;
    state.follow = true;
    try { audio.currentTime = clamped; } catch {}
    if (shouldPlay && audio.paused) audio.play().catch(() => {});
    updateForTime(clamped, true);
  }

  function renderCatalog() {
    topActions.innerHTML =
      '<button class="btn active" id="openLiveBtn">● Live Simulator</button>' +
      '<span class="pill pill-mono">' + BUNDLE.items.length + ' shiurim</span>';
    document.getElementById('openLiveBtn')?.addEventListener('click', openLive);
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
        if (!(item.title + ' ' + (item.speaker || '')).toLowerCase().includes(q)) return false;
      }
      return true;
    });

    app.innerHTML = \`
      <div class="wrap">
        <div class="hero">
          <h1>Follow-Along Showcase</h1>
          <p>Click any recording to follow along on the Hebrew page. Gemara and Chumash recordings show the text and Rashi side by side.</p>
        </div>

        <div class="filters">
          <div class="filter-tabs">
            <button class="btn \${state.filter === 'all' ? 'active' : ''}" data-filter="all">All (\${counts.all})</button>
            <button class="btn \${state.filter === 'gemara-daf' ? 'active' : ''}" data-filter="gemara-daf">Gemara Daf (\${counts['gemara-daf']})</button>
            <button class="btn \${state.filter === 'structured-text' ? 'active' : ''}" data-filter="structured-text">Mishnah & Chumash (\${counts['structured-text']})</button>
            <button class="btn \${state.filter === 'topical-search' ? 'active' : ''}" data-filter="topical-search">Search-First (\${counts['topical-search']})</button>
          </div>
          <input class="search-input" id="searchInput" type="search" placeholder="Filter by title or speaker..." value="\${esc(state.search)}" />
        </div>

        <div class="table-card">
          <table class="catalog">
            <thead>
              <tr>
                <th>Recording</th>
                <th>Type</th>
                <th>Sources</th>
                <th>Clip tracked</th>
                <th>Models (match % · median lag)</th>
              </tr>
            </thead>
            <tbody>
              \${filtered.map((item) => {
                const [bText, bCls] = bucketLabel(item.bucket);
                const srcSummary = item.sourceMode === 'search-first'
                  ? 'Auto-found (' + item.documents.length + ' docs)'
                  : item.documents.filter((d) => d.sourceKind !== 'commentary').map((d) => d.title).join(', ');
                return \`
                  <tr data-open="\${esc(item.slug)}">
                    <td>
                      <div class="row-title">\${esc(item.title)}</div>
                      <div class="row-sub">\${esc(item.speaker || '')}</div>
                    </td>
                    <td><span class="pill \${bCls}">\${bText}</span></td>
                    <td>
                      <div style="font-size:12.5px">\${esc(srcSummary)}</div>
                      <div class="row-sub">\${item.sourceMode === 'search-first' ? 'Sefaria search' : 'Given text'}</div>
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
                  </tr>
                \`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    \`;

    app.querySelectorAll('[data-filter]').forEach((b) =>
      b.addEventListener('click', () => { state.filter = b.dataset.filter; renderCatalog(); }),
    );
    document.getElementById('searchInput')?.addEventListener('input', (e) => {
      state.search = e.target.value; renderCatalog();
    });
    app.querySelectorAll('tr[data-open]').forEach((r) =>
      r.addEventListener('click', () => openItem(r.dataset.open)),
    );
  }

  function formatRashiPlain(text) {
    const dash = text.indexOf(' - ');
    const ndash = text.indexOf(' – ');
    const cut = dash > 0 && dash < 70 ? dash : (ndash > 0 && ndash < 70 ? ndash : -1);
    if (cut > 0) {
      return '<span class="rashi-dh">' + esc(text.slice(0, cut)) + '</span>' + esc(text.slice(cut));
    }
    return esc(text);
  }

  function renderPlayer() {
    const item = getCurrentItem();
    const track = getCurrentTrack(item);
    if (!item || !track) return openCatalog();

    const groups = buildPageGroups(item);
    if (state.pageGroupIdx >= groups.length) state.pageGroupIdx = 0;
    const group = groups[state.pageGroupIdx];
    const clauses = track.output.clauses || [];

    const firstTimeBySeg = new Map();
    for (const c of clauses) {
      if (c.match && !firstTimeBySeg.has(c.match.segmentId)) {
        firstTimeBySeg.set(c.match.segmentId, c.audioStart);
      }
    }

    const notesCount = getItemNotes(item, track).length;
    const anchorsCount = getItemAnchors(item, track).length;
    const inspectBadge = notesCount + anchorsCount;
    topActions.innerHTML = \`
      <select class="model-select" id="modelSelect" title="Switch alignment model">
        \${item.tracks.map((tr) => {
          const pct = Math.round((tr.metrics.matchedRate || 0) * 100);
          return '<option value="' + esc(tr.id) + '" ' + (tr.id === track.id ? 'selected' : '') + '>' +
            esc(tr.shortLabel) + ' (' + pct + '% · ' + tr.metrics.latencyP50Ms + 'ms)</option>';
        }).join('')}
      </select>
      <button class="btn \${state.showEnglish ? 'active' : ''}" id="toggleEn">En</button>
      <button class="btn" id="openDrawer">Inspect\${inspectBadge ? ' (' + inspectBadge + ')' : ''}</button>
      <button class="btn" id="backCatalog">← All</button>
    \`;

    document.getElementById('modelSelect').addEventListener('change', (e) => {
      state.trackId = e.target.value;
      state.lastPaintedKey = null;
      renderPlayer();
      updateForTime(state.time, true);
    });
    document.getElementById('toggleEn').addEventListener('click', () => {
      state.showEnglish = !state.showEnglish;
      state.lastPaintedKey = null;
      renderPlayer();
      updateForTime(state.time, false);
    });
    document.getElementById('openDrawer').addEventListener('click', () => setDrawer(true));
    document.getElementById('backCatalog').addEventListener('click', openCatalog);

    const isRtl = group.main.language === 'he';
    const hasRashi = Boolean(group.commentary);

    app.innerHTML = \`
      <div class="reader-shell">
        <div class="page-bar">
          <div class="page-title-block">
            <h1>\${esc(item.title)}</h1>
            <div class="sub">\${item.speaker ? esc(item.speaker) + ' · ' : ''}\${item.sourceMode === 'search-first' ? 'Sources found via Sefaria search' : 'Click any spoken text to jump audio'}</div>
          </div>
          \${!state.follow ? '<button class="btn active" id="resumeFollow">Resume following audio</button>' : ''}
        </div>

        <article class="sefer-page">
          <div class="sefer-header">
            <div class="sefer-heading">\${esc(group.label)}</div>
            \${groups.length > 1 ? \`
              <div class="sefer-amud-tabs">
                \${groups.map((g, i) => '<button class="amud-tab ' + (i === state.pageGroupIdx ? 'active' : '') + '" data-pg="' + i + '">' + esc(g.label) + '</button>').join('')}
              </div>
            \` : ''}
          </div>

          <div class="daf-columns \${hasRashi ? '' : 'single-col'}">
            <div>
              \${hasRashi ? '<div class="col-label"><span>' + esc(group.main.title) + '</span><span>Main text</span></div>' : ''}
              <div class="main-flow \${isRtl ? '' : 'ltr-flow'}" id="mainFlow">
                \${group.main.segments.map((seg, idx) => {
                  const firstT = firstTimeBySeg.get(seg.id);
                  const visited = firstT !== undefined;
                  const sep = idx > 0 ? '<span class="seg-sep">·</span>' : '';
                  const enBlock = state.showEnglish && seg.altText ? '<span class="seg-en-block">' + esc(seg.altText) + '</span>' : '';
                  return sep + '<span class="seg-inline ' + (visited ? 'visited' : '') + '" data-seg-id="' + esc(seg.id) + '" ' + (visited ? 'data-seek="' + firstT + '"' : '') + '>' + esc(seg.text) + '</span>' + enBlock;
                }).join('')}
              </div>
            </div>

            \${hasRashi ? \`
              <div class="rashi-col">
                <div class="col-label"><span>רש״י</span><span>Rashi</span></div>
                <div class="rashi-flow" id="rashiFlow">
                  \${group.commentary.segments.map((seg) => {
                    const firstT = firstTimeBySeg.get(seg.id);
                    const visited = firstT !== undefined;
                    const enBlock = state.showEnglish && seg.altText ? '<div class="seg-en-block">' + esc(seg.altText) + '</div>' : '';
                    return '<div class="rashi-entry ' + (visited ? 'visited' : '') + '" data-seg-id="' + esc(seg.id) + '" ' + (visited ? 'data-seek="' + firstT + '"' : '') + '>' + formatRashiPlain(seg.text) + '</div>' + enBlock;
                  }).join('')}
                </div>
              </div>
            \` : ''}
          </div>
        </article>
      </div>
    \`;

    document.getElementById('resumeFollow')?.addEventListener('click', () => {
      state.follow = true;
      renderPlayer();
      updateForTime(state.time, true);
    });
    app.querySelectorAll('[data-pg]').forEach((b) => {
      b.addEventListener('click', () => {
        state.pageGroupIdx = Number(b.dataset.pg);
        state.follow = false;
        state.lastPaintedKey = null;
        renderPlayer();
        updateForTime(state.time, false);
      });
    });
    app.querySelectorAll('[data-seek]').forEach((el) => {
      el.addEventListener('click', () => seekTo(Number(el.dataset.seek), true));
    });

    // Scope scrubber cleanly to the tracked clip duration and pin potential anchors + notes.
    const maxSec = Math.max(10, item.trackedDurationSec || item.fullDurationSec || 60);
    scrubber.max = String(maxSec);
    const pinsHtml = [];
    for (const a of getItemAnchors(item, track)) {
      const pct = Math.max(0, Math.min(100, (a.audioStart / maxSec) * 100));
      pinsHtml.push(
        '<span class="anchor-pin ' + (a.attachedNoteId ? 'has-note' : '') +
        '" style="left:' + pct.toFixed(2) + '%" data-pin="' + a.audioStart +
        '" title="' + esc(fmtTime(a.audioStart) + ' · Potential anchor (' + a.kind + ', ' + Math.round(a.score * 100) + '%)') + '"></span>',
      );
    }
    for (const n of getItemNotes(item, track)) {
      const pct = Math.max(0, Math.min(100, (n.audioStart / maxSec) * 100));
      pinsHtml.push(
        '<span class="anchor-pin has-note" style="left:' + pct.toFixed(2) + '%" data-pin="' + n.audioStart +
        '" title="' + esc(fmtTime(n.audioStart) + ' · Note: ' + n.title) + '"></span>',
      );
    }
    anchorPins.innerHTML = pinsHtml.join('');
    anchorPins.querySelectorAll('[data-pin]').forEach((p) => {
      p.addEventListener('click', () => seekTo(Number(p.dataset.pin), true));
    });
    sliceNote.textContent =
      item.fullDurationSec > maxSec + 15
        ? 'Tracked opening ' + fmtTime(maxSec) + ' of ' + fmtTime(item.fullDurationSec) + ' recording'
        : 'Full recording tracked (' + fmtTime(maxSec) + ')';
  }

  function renderDrawer() {
    if (!state.drawerOpen) return;
    const item = getCurrentItem();
    const track = getCurrentTrack(item);
    if (!item || !track) return;
    const notes = getItemNotes(item, track);
    const anchors = getItemAnchors(item, track);
    const clauses = track.output.clauses || [];
    const cur = findClauseAt(clauses, state.time);

    drawerBody.innerHTML = \`
      <div>
        <div class="drawer-sec-title">Current clause across models (\${fmtTime(state.time)})</div>
        \${item.tracks.map((tr) => {
          const other = findClauseAt(tr.output.clauses, state.time);
          const ref = other?.match ? other.match.ref : (other ? other.kind + ' (clear)' : '—');
          const q = other?.match ? other.match.quote.slice(0, 64) : '';
          const lag = other?.matcherLatencyMs ? ' · ' + other.matcherLatencyMs + 'ms' : '';
          return '<div class="cmp-row"><div><strong>' + esc(tr.shortLabel) + '</strong></div>' +
            '<div class="cmp-val"><div>' + esc(ref + lag) + '</div>' +
            (q ? '<div class="cmp-q">' + esc(q) + '</div>' : '') + '</div></div>';
        }).join('')}
      </div>

      \${anchors.length ? \`
        <div>
          <div class="drawer-sec-title">Potential Anchors (\${anchors.length})</div>
          \${anchors.map((a) => \`
            <div class="note-card" data-dseek="\${a.audioStart}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:3px">
                <span class="pill pill-search">\${esc(a.kind.replace('_', ' '))} · \${Math.round(a.score * 100)}%</span>
                <span class="num" style="color:var(--teal)">\${fmtTime(a.audioStart)}</span>
              </div>
              <div style="font-size:12px;color:#3d3933;line-height:1.4">\${esc(a.triggerText)}</div>
              <div style="font-size:11px;color:var(--muted);margin-top:3px">\${esc(a.sourceAnchor ? a.sourceAnchor.ref : 'Audio-only anchor (external/concept)')} · \${a.attachedNoteId ? 'Note attached' : 'Open anchor slot'}</div>
            </div>
          \`).join('')}
        </div>
      \` : ''}

      \${notes.length ? \`
        <div>
          <div class="drawer-sec-title">Attached Smart Notes (\${notes.length})</div>
          \${notes.map((n) => \`
            <div class="note-card" data-dseek="\${n.audioStart}">
              <div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:600;margin-bottom:2px">
                <span>\${esc(n.title)}</span>
                <span class="num" style="color:var(--accent)">\${fmtTime(n.audioStart)}</span>
              </div>
              <div style="font-size:12px;color:#47433c;line-height:1.4">\${esc(n.body)}</div>
            </div>
          \`).join('')}
        </div>
      \` : ''}

      <div>
        <div class="drawer-sec-title">Spoken clauses (\${clauses.length})</div>
        \${clauses.map((c) => \`
          <div class="clause-row \${cur && cur.id === c.id ? 'active-clause' : ''}" data-dseek="\${c.audioStart}">
            <div class="clause-meta"><span>\${fmtTime(c.audioStart)} · \${esc(c.kind)}</span><span>\${esc(c.match ? c.match.ref : '—')}</span></div>
            <div>\${esc(c.raw)}</div>
          </div>
        \`).join('')}
      </div>
    \`;

    drawerBody.querySelectorAll('[data-dseek]').forEach((el) => {
      el.addEventListener('click', () => {
        seekTo(Number(el.dataset.dseek), true);
        setDrawer(false);
      });
    });
  }

  function paintHighlight(clause, allowScroll) {
    const item = getCurrentItem();
    if (!item) return;
    const groups = buildPageGroups(item);

    const hl = clause?.highlight || {
      region: clause?.match ? { docId: clause.match.docId, segmentId: clause.match.segmentId, ref: clause.match.ref, state: 'active' } : null,
      focus: clause?.match ? { docId: clause.match.docId, segmentId: clause.match.segmentId, ref: clause.match.ref, quote: clause.match.quote, charRange: clause.match.charRange, state: 'active' } : null,
    };
    const activeDocTarget = hl.focus?.docId || hl.region?.docId || null;

    // Auto-switch amud/source page if follow is on and the highlight moved to another page group.
    if (activeDocTarget && state.follow) {
      const targetIdx = groups.findIndex(
        (g) => g.main.id === activeDocTarget || g.commentary?.id === activeDocTarget,
      );
      if (targetIdx >= 0 && targetIdx !== state.pageGroupIdx) {
        state.pageGroupIdx = targetIdx;
        state.lastPaintedKey = null;
        renderPlayer();
      }
    }

    const paintKey = [
      hl.region ? hl.region.segmentId + ':' + hl.region.state : 'nr',
      hl.focus ? hl.focus.segmentId + ':' + hl.focus.state + ':' + (hl.focus.charRange || []).join(',') : 'nf',
    ].join('|');
    if (paintKey === state.lastPaintedKey) return;
    state.lastPaintedKey = paintKey;

    const group = groups[state.pageGroupIdx];
    if (!group) return;
    const segById = new Map();
    for (const s of group.main.segments) segById.set(s.id, { seg: s, isRashi: false });
    if (group.commentary) {
      for (const s of group.commentary.segments) segById.set(s.id, { seg: s, isRashi: true });
    }

    let scrollTarget = null;
    document.querySelectorAll('[data-seg-id]').forEach((el) => {
      const id = el.dataset.segId;
      const entry = segById.get(id);
      if (!entry) return;

      const isRegion = Boolean(hl.region && hl.region.segmentId === id);
      const isFocus = Boolean(hl.focus && hl.focus.segmentId === id);

      el.classList.toggle('region-active', isRegion && hl.region.state === 'active');
      el.classList.toggle('region-held', isRegion && hl.region.state === 'held');

      if (isFocus) {
        const range = hl.focus.charRange;
        const heldCls = hl.focus.state === 'held' ? ' held' : '';
        if (range && range.length === 2 && range[1] > range[0] && range[1] <= entry.seg.text.length) {
          el.innerHTML =
            esc(entry.seg.text.slice(0, range[0])) +
            '<mark class="speech-hl' + heldCls + '">' + esc(entry.seg.text.slice(range[0], range[1])) + '</mark>' +
            esc(entry.seg.text.slice(range[1]));
        } else {
          el.innerHTML = '<mark class="speech-hl' + heldCls + '">' + esc(entry.seg.text) + '</mark>';
        }
        el.dataset.hl = '1';
        scrollTarget = el.querySelector('mark.speech-hl') || el;
      } else if (el.dataset.hl === '1') {
        delete el.dataset.hl;
        el.innerHTML = entry.isRashi ? formatRashiPlain(entry.seg.text) : esc(entry.seg.text);
        if (isRegion && !scrollTarget) scrollTarget = el;
      } else if (isRegion && !scrollTarget) {
        scrollTarget = el;
      }
    });

    if (scrollTarget && allowScroll && state.follow) {
      state.ignoreScrollUntil = Date.now() + 600;
      scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function updateForTime(t, allowScroll) {
    const item = getCurrentItem();
    const track = getCurrentTrack(item);
    if (!item || !track) return;
    const maxSec = item.trackedDurationSec || item.fullDurationSec || 60;

    state.time = t;
    scrubber.value = String(Math.min(t, maxSec));
    timeReadout.textContent = fmtTime(t) + ' / ' + fmtTime(maxSec);

    const clause = findClauseAt(track.output.clauses, t);
    if (clause) {
      captionText.textContent = clause.raw;
      if (clause.match) {
        captionRef.textContent = clause.match.ref;
        captionRef.classList.remove('cleared');
      } else {
        captionRef.textContent = clause.kind;
        captionRef.classList.add('cleared');
      }
    }

    paintHighlight(clause, allowScroll);

    // Show attached Smart Note if passing one, else a quiet Potential Anchor indicator if flagged.
    const notes = getItemNotes(item, track);
    const activeNote = notes.find((n) => t >= n.audioStart && t <= n.audioStart + 20 && !state.dismissedNotes.has(n.id));
    const anchors = getItemAnchors(item, track);
    const activeAnchor = !activeNote
      ? anchors.find((a) => t >= a.audioStart && t <= a.audioStart + 10 && !state.dismissedNotes.has(a.id))
      : null;

    if (activeNote) {
      noteToast.className = 'note-toast';
      noteToast.innerHTML =
        '<div class="note-toast-head"><span class="note-toast-title">' + esc(activeNote.title) + '</span>' +
        '<button style="font-size:11px;color:var(--muted)" id="dismissToast">✕</button></div>' +
        '<div class="note-toast-body">' + esc(activeNote.body) + '</div>';
      noteToast.onclick = null;
      document.getElementById('dismissToast')?.addEventListener('click', () => {
        state.dismissedNotes.add(activeNote.id);
        noteToast.classList.add('hidden');
      });
    } else if (activeAnchor) {
      noteToast.className = 'note-toast anchor-only';
      noteToast.innerHTML =
        '<div class="note-toast-head"><span class="note-toast-title">+ Potential anchor · ' +
        esc(activeAnchor.kind.replace('_', ' ')) + ' (' + Math.round(activeAnchor.score * 100) + '%)</span>' +
        '<button style="font-size:11px;color:var(--muted)" id="dismissToast">✕</button></div>' +
        '<div class="note-toast-body">' + esc(activeAnchor.triggerText.slice(0, 95)) + '</div>';
      noteToast.onclick = (e) => {
        if (e.target && e.target.id === 'dismissToast') return;
        setDrawer(true);
      };
      document.getElementById('dismissToast')?.addEventListener('click', (e) => {
        e.stopPropagation();
        state.dismissedNotes.add(activeAnchor.id);
        noteToast.classList.add('hidden');
      });
    } else {
      noteToast.classList.add('hidden');
    }

    if (state.drawerOpen) renderDrawer();
  }

  // --- Live Mic & 1x Direct-Audio Replay (powered by gemini-decision-2, zero ASR) ---
  const LIVE_PRESETS = {
    'kiddushin-11': { label: 'Kiddushin 11a + Rashi', sefariaRefs: ['Kiddushin 11a'], includeRashi: true, replaySlug: 'kiddushin-11-levin' },
    'berakhot-33a': { label: 'Berakhot 33a + Rashi', sefariaRefs: ['Berakhot 33a'], includeRashi: true, replaySlug: null },
    'pirkei-avot': { label: 'Pirkei Avot 1:6–7', sefariaRefs: ['Pirkei Avot 1:6-7'], includeRashi: false, replaySlug: 'pirkei-avot-1-6-7' },
    'shemini-rashi': { label: 'Shemini (Lev 10:16–20) + Rashi', sefariaRefs: ['Leviticus 10:16-20'], includeRashi: true, replaySlug: 'chumash-rashi-shemini-chamishi' },
    'custom-ref': { label: 'Custom Sefaria Ref', custom: 'ref' },
    'custom-text': { label: 'Paste Any Text', custom: 'text' },
  };

  function encodePcm(float32Samples, sampleRate, targetRate) {
    const ratio = sampleRate / targetRate;
    const outLen = Math.floor(float32Samples.length / ratio);
    const buf = new ArrayBuffer(outLen * 2);
    const view = new DataView(buf);
    for (let i = 0; i < outLen; i++) {
      const s = Math.max(-1, Math.min(1, float32Samples[Math.floor(i * ratio)] || 0));
      view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buf);
  }

  async function loadLiveSessionPayload(payload) {
    stopLive();
    state.live.error = '';
    state.live.status = 'Loading source text...';
    state.live.liveCaption = '';
    state.live.lastClause = null;
    state.live.lastTier = '';
    state.live.lastScrollKey = '';
    state.live.anchors = [];
    state.live.chunksSent = 0;
    state.live.totalCostUsd = 0;
    state.live.curSec = 0;
    state.live.durSec = 0;
    renderLive();
    try {
      const r = await fetch('/api/live/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
      state.live.sessionId = data.sessionId;
      state.live.title = data.title;
      state.live.documents = data.documents || [];
      state.live.pageGroupIdx = 0;
      state.live.status = 'Ready (' + data.segmentCount + ' segments, ' + data.phraseCount + ' phrases). ' +
        (state.live.modeTab === 'sim' ? 'Press Simulate Live or drag the scrubber to start.' : 'Click Start Live Mic to begin.');
    } catch (err) {
      state.live.error = 'Live server unavailable here (' + err.message + '). Open http://localhost:4179/#live to use live audio.';
      state.live.status = 'Live mode requires the local server (http://localhost:4179).';
    }
    renderLive();
  }

  async function initLiveClips() {
    if (!state.live.clips.length) {
      try {
        const r = await fetch('/api/live/clips');
        if (r.ok) {
          const d = await r.json();
          state.live.clips = d.clips || [];
        }
      } catch {}
    }
    if (state.live.modeTab === 'sim') {
      await selectLiveClip(state.live.selectedSlug);
    } else if (!state.live.sessionId) {
      await loadLivePreset(state.live.preset);
    }
  }

  async function selectLiveClip(slug) {
    state.live.selectedSlug = slug;
    const clip = state.live.clips.find((c) => c.slug === slug);
    if (!clip) {
      await loadLivePreset('kiddushin-11');
      return;
    }
    // Load the first 2 refs (e.g. amud a + b) with Rashi and pre-decode PCM in background.
    await loadLiveSessionPayload({
      title: clip.title,
      sefariaRefs: clip.knownRefs.slice(0, 2),
      includeRashi: clip.includeRashi,
      preloadSlug: clip.slug,
    });
  }

  async function loadLivePreset(key) {
    state.live.preset = key;
    const p = LIVE_PRESETS[key];
    if (!p || p.custom) { renderLive(); return; }
    await loadLiveSessionPayload({ title: p.label, sefariaRefs: p.sefariaRefs, includeRashi: p.includeRashi });
  }

  function showLiveAnchorToast(a) {
    if (!a) return;
    state.live.anchors.push(a);
    noteToast.className = 'note-toast anchor-only';
    noteToast.innerHTML = '<div class="note-toast-head"><span class="note-toast-title">+ Live anchor · ' +
      esc(a.kind.replace('_', ' ')) + ' (' + Math.round(a.score * 100) + '%)</span>' +
      '<button style="font-size:11px;color:var(--muted)" id="dismissLiveToast">✕</button></div>' +
      '<div class="note-toast-body">' + esc(a.sourceAnchor ? a.sourceAnchor.ref + ' — ' + a.sourceAnchor.quote.slice(0, 60) : a.triggerText) + '</div>';
    document.getElementById('dismissLiveToast')?.addEventListener('click', () => noteToast.classList.add('hidden'));
    const metEl = document.getElementById('liveMetrics');
    if (metEl) {
      metEl.textContent = 'Updates: ' + state.live.chunksSent + ' · Match: ' + state.live.lastLatencyMs + 'ms (' + (state.live.lastTier || '-') + ') · Cost: $' + state.live.totalCostUsd.toFixed(4) + ' · Anchors: ' + state.live.anchors.length;
    }
  }

  function applyLiveMatchEvent(payload) {
    const clause = payload.clause;
    if (!clause) return;
    const tierLabel = payload.tier === 'lexical' ? 'Tier 0 instant' : (payload.decisionLabel || 'CF Clef-2');
    state.live.lastClause = clause;
    state.live.chunksSent += 1;
    state.live.lastLatencyMs = typeof payload.latencyMs === 'number' ? payload.latencyMs : (clause.matcherLatencyMs || 0);
    state.live.lastTier = tierLabel;
    state.live.totalCostUsd += payload.estimatedCostUsd || 0;
    state.live.status = clause.match
      ? tierLabel + ' (' + state.live.lastLatencyMs + 'ms) → ' + clause.match.ref
      : 'Listening (' + state.live.lastLatencyMs + 'ms)';

    // Paint two-level highlight directly on the live sefer page without re-rendering DOM!
    const groups = buildPageGroups({ documents: state.live.documents });
    const hl = payload.highlight || clause.highlight || { region: null, focus: null };
    const targetDoc = hl.focus?.docId || hl.region?.docId;
    if (targetDoc) {
      const idx = groups.findIndex((g) => g.main.id === targetDoc || g.commentary?.id === targetDoc);
      if (idx >= 0 && idx !== state.live.pageGroupIdx) {
        state.live.pageGroupIdx = idx;
        renderLive();
      }
    }
    const group = groups[state.live.pageGroupIdx];
    if (group) {
      const segMap = new Map();
      for (const s of group.main.segments) segMap.set(s.id, { seg: s, isRashi: false });
      if (group.commentary) for (const s of group.commentary.segments) segMap.set(s.id, { seg: s, isRashi: true });
      let scrollTarget = null;
      const scrollKey = (hl.focus?.segmentId || hl.region?.segmentId || '') + ':' + (hl.focus?.charRange || []).join(',');
      document.querySelectorAll('#liveSefer [data-seg-id]').forEach((el) => {
        const id = el.dataset.segId;
        const entry = segMap.get(id);
        if (!entry) return;
        const isRegion = Boolean(hl.region && hl.region.segmentId === id);
        const isFocus = Boolean(hl.focus && hl.focus.segmentId === id);
        el.classList.toggle('region-active', isRegion && hl.region.state === 'active');
        el.classList.toggle('region-held', isRegion && hl.region.state === 'held');
        if (isFocus) {
          const range = hl.focus.charRange;
          const heldCls = hl.focus.state === 'held' ? ' held' : '';
          if (range && range.length === 2 && range[1] > range[0] && range[1] <= entry.seg.text.length) {
            el.innerHTML = esc(entry.seg.text.slice(0, range[0])) +
              '<mark class="speech-hl' + heldCls + '">' + esc(entry.seg.text.slice(range[0], range[1])) + '</mark>' +
              esc(entry.seg.text.slice(range[1]));
          } else {
            el.innerHTML = '<mark class="speech-hl' + heldCls + '">' + esc(entry.seg.text) + '</mark>';
          }
          el.dataset.hl = '1';
          scrollTarget = el.querySelector('mark.speech-hl') || el;
        } else if (el.dataset.hl === '1') {
          delete el.dataset.hl;
          el.innerHTML = entry.isRashi ? formatRashiPlain(entry.seg.text) : esc(entry.seg.text);
        }
      });
      if (scrollTarget && scrollKey !== state.live.lastScrollKey) {
        state.live.lastScrollKey = scrollKey;
        scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
    const statusEl = document.getElementById('liveStatus');
    if (statusEl) statusEl.textContent = state.live.status;
    const metEl = document.getElementById('liveMetrics');
    if (metEl) {
      metEl.textContent = 'Updates: ' + state.live.chunksSent + ' · Match: ' + state.live.lastLatencyMs + 'ms (' + tierLabel + ') · Cost: $' + state.live.totalCostUsd.toFixed(4) + ' · Anchors: ' + state.live.anchors.length;
    }
  }

  function appendLiveDelta(delta) {
    if (!delta) return;
    state.live.liveCaption = (state.live.liveCaption + delta).slice(-140);
    const capEl = document.getElementById('liveCaption');
    if (capEl) capEl.textContent = state.live.liveCaption;
  }

  function setLiveCaption(text) {
    if (!text) return;
    state.live.liveCaption = text.slice(-140);
    const capEl = document.getElementById('liveCaption');
    if (capEl) capEl.textContent = state.live.liveCaption;
  }

  async function startLiveMic() {
    if (!state.live.sessionId) return;
    stopLive();
    state.live.error = '';
    state.live.liveCaption = '';
    state.live.runningMode = 'mic';
    state.live.status = 'Connecting live microphone stream...';
    renderLive();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const source = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);

      const micRate = (state.live.engine === 'openai-clef2' || state.live.engine === 'openai-jev') ? 24000 : 16000;
      const es = new EventSource('/api/live/mic-stream/' + encodeURIComponent(state.live.sessionId) + '?engine=' + encodeURIComponent(state.live.engine));
      liveEventSource = es;

      es.addEventListener('ready', (ev) => {
        const d = JSON.parse(ev.data || '{}');
        state.live.status = 'Live mic active (' + (d.engine || 'streaming') + ')';
        const st = document.getElementById('liveStatus');
        if (st) st.textContent = state.live.status;
      });
      es.addEventListener('delta', (ev) => {
        try { appendLiveDelta(JSON.parse(ev.data).delta); } catch {}
      });
      es.addEventListener('caption', (ev) => {
        try { setLiveCaption(JSON.parse(ev.data).text); } catch {}
      });
      es.addEventListener('match', (ev) => {
        try { applyLiveMatchEvent(JSON.parse(ev.data)); } catch {}
      });
      es.addEventListener('anchor', (ev) => {
        try { showLiveAnchorToast(JSON.parse(ev.data)); } catch {}
      });
      es.addEventListener('error', (ev) => {
        if (ev.data) {
          try { state.live.error = JSON.parse(ev.data).message; renderLive(); } catch {}
        }
      });

      proc.onaudioprocess = (ev) => {
        if (state.live.runningMode !== 'mic') return;
        const ch = ev.inputBuffer.getChannelData(0);
        const pcm = encodePcm(ch, ctx.sampleRate, micRate);
        fetch('/api/live/session/' + encodeURIComponent(state.live.sessionId) + '/pcm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: pcm,
        }).catch(() => {});
      };
      source.connect(proc);
      proc.connect(ctx.destination);
      micCleanup = () => {
        proc.disconnect();
        source.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        ctx.close();
      };
    } catch (err) {
      stopLive();
      state.live.error = 'Microphone error: ' + err.message;
      renderLive();
    }
  }

  async function startLiveReplay(slug, startAtSec) {
    if (!state.live.sessionId) return;
    stopLive();
    state.live.error = '';
    state.live.liveCaption = '';
    state.live.runningMode = 'replay';
    state.live.curSec = startAtSec || 0;
    state.live.status = 'Connecting sub-second live stream (zero precomputed data)...';
    renderLive();

    const rate = state.live.rate || 1;
    replayAudio = new Audio('/api/live/replay-audio/' + encodeURIComponent(slug));
    replayAudio.preload = 'auto';
    replayAudio.playbackRate = rate;
    replayAudio.addEventListener('loadedmetadata', () => {
      state.live.durSec = replayAudio.duration || 0;
      const sc = document.getElementById('liveScrubber');
      if (sc) sc.max = String(Math.floor(state.live.durSec || 600));
    });

    const streamUrl =
      '/api/live/stream/' + encodeURIComponent(state.live.sessionId) +
      '?slug=' + encodeURIComponent(slug) +
      '&startSec=' + encodeURIComponent(String(startAtSec || 0)) +
      '&rate=' + encodeURIComponent(String(rate)) +
      '&engine=' + encodeURIComponent(state.live.engine || 'dual-stream');
    const es = new EventSource(streamUrl);
    liveEventSource = es;

    es.addEventListener('status', (ev) => {
      try {
        state.live.status = JSON.parse(ev.data).message;
        const st = document.getElementById('liveStatus');
        if (st) st.textContent = state.live.status;
      } catch {}
    });

    es.addEventListener('ready', (ev) => {
      try {
        const d = JSON.parse(ev.data);
        if (d.durationSec) {
          state.live.durSec = d.durationSec;
          const sc = document.getElementById('liveScrubber');
          if (sc) sc.max = String(Math.floor(d.durationSec));
        }
        state.live.status = 'Live (' + (d.engine || 'streaming') + ')';
        const st = document.getElementById('liveStatus');
        if (st) st.textContent = state.live.status;
        if (replayAudio) {
          try { replayAudio.currentTime = d.startSec || 0; } catch {}
          replayAudio.playbackRate = rate;
          replayAudio.play().catch(() => {});
        }
      } catch {}
    });

    es.addEventListener('delta', (ev) => {
      try { appendLiveDelta(JSON.parse(ev.data).delta); } catch {}
    });

    es.addEventListener('caption', (ev) => {
      try { setLiveCaption(JSON.parse(ev.data).text); } catch {}
    });

    es.addEventListener('match', (ev) => {
      try { applyLiveMatchEvent(JSON.parse(ev.data)); } catch {}
    });

    es.addEventListener('anchor', (ev) => {
      try { showLiveAnchorToast(JSON.parse(ev.data)); } catch {}
    });

    es.addEventListener('done', () => {
      stopLive();
      state.live.status = 'Finished clip.';
      renderLive();
    });

    es.addEventListener('error', (ev) => {
      if (ev.data) {
        try {
          state.live.error = JSON.parse(ev.data).message;
          stopLive();
          renderLive();
        } catch {}
      }
    });

    replayTimer = setInterval(() => {
      if (state.live.runningMode !== 'replay' || !replayAudio) return;
      const cur = replayAudio.currentTime || 0;
      state.live.curSec = cur;
      const sc = document.getElementById('liveScrubber');
      if (sc) sc.value = String(cur);
      const tr = document.getElementById('liveTime');
      if (tr) tr.textContent = fmtTime(cur) + (state.live.durSec ? ' / ' + fmtTime(state.live.durSec) : '');
    }, 150);
  }

  function renderLive() {
    topActions.innerHTML =
      '<button class="btn ' + (state.live.modeTab === 'sim' ? 'active' : '') + '" id="tabSim">Simulate Clips</button>' +
      '<button class="btn ' + (state.live.modeTab === 'mic' ? 'active' : '') + '" id="tabMic">Live Mic / Custom</button>' +
      '<button class="btn ' + (state.showEnglish ? 'active' : '') + '" id="liveToggleEn">En</button>' +
      '<button class="btn" id="liveBackCatalog">← All</button>';
    document.getElementById('tabSim')?.addEventListener('click', () => {
      stopLive(); state.live.modeTab = 'sim'; selectLiveClip(state.live.selectedSlug);
    });
    document.getElementById('tabMic')?.addEventListener('click', () => {
      stopLive(); state.live.modeTab = 'mic'; loadLivePreset(state.live.preset);
    });
    document.getElementById('liveToggleEn')?.addEventListener('click', () => { state.showEnglish = !state.showEnglish; renderLive(); });
    document.getElementById('liveBackCatalog')?.addEventListener('click', openCatalog);

    const groups = buildPageGroups({ documents: state.live.documents });
    const group = groups[state.live.pageGroupIdx] || null;
    const hasRashi = Boolean(group?.commentary);
    const isRtl = group?.main.language === 'he';

    app.innerHTML = \`
      <div class="reader-shell" style="padding-bottom:60px">
        <div class="live-setup">
          \${state.live.modeTab === 'sim' ? \`
            <div class="live-row" style="justify-content:space-between">
              <div class="live-row" style="flex:1">
                <select class="model-select" id="clipSelect" style="max-width:380px">
                  \${state.live.clips.map((c) =>
                    '<option value="' + esc(c.slug) + '" ' + (c.slug === state.live.selectedSlug ? 'selected' : '') + '>' +
                    esc(c.title) + (c.speaker ? ' — ' + esc(c.speaker) : '') + '</option>'
                  ).join('')}
                </select>
                <select class="model-select" id="engineSelect" title="Live streaming engine">
                  <option value="dual-dg-eu" \${state.live.engine === 'dual-dg-eu' ? 'selected' : ''}>Dual-Stream (CF Flux + Deepgram EU He + Clef-2)</option>
                  <option value="dg-eu-multi" \${state.live.engine === 'dg-eu-multi' ? 'selected' : ''}>Deepgram EU Nova-3 (multi) + CF Clef-2</option>
                  <option value="dual-stream" \${state.live.engine === 'dual-stream' ? 'selected' : ''}>Dual-Stream (CF Flux + Soniox v4 + Clef-2)</option>
                  <option value="soniox-clef2" \${state.live.engine === 'soniox-clef2' ? 'selected' : ''}>Soniox v4 (Hebrew) + CF Clef-2</option>
                  <option value="openai-clef2" \${state.live.engine === 'openai-clef2' ? 'selected' : ''}>OpenAI Live (Hebrew) + CF Clef-2</option>
                  <option value="cf-edge" \${state.live.engine === 'cf-edge' ? 'selected' : ''}>CF Edge TLV (Flux + Clef-2 · fastest)</option>
                </select>
                <select class="model-select" id="rateSelect" title="Playback speed">
                  <option value="1" \${state.live.rate === 1 ? 'selected' : ''}>1× speed</option>
                  <option value="1.25" \${state.live.rate === 1.25 ? 'selected' : ''}>1.25× speed</option>
                  <option value="1.5" \${state.live.rate === 1.5 ? 'selected' : ''}>1.5× speed</option>
                </select>
              </div>
              <div class="live-row">
                \${state.live.runningMode === 'replay'
                  ? '<button class="btn active" id="stopLiveBtn"><span class="live-dot" style="background:#fff"></span> Stop</button>'
                  : '<button class="btn active" id="startReplayBtn" ' + (state.live.sessionId ? '' : 'disabled') + '>▶ Simulate Live</button>'
                }
              </div>
            </div>
            <div class="live-row">
              <input type="range" id="liveScrubber" class="scrubber" style="flex:1;margin:0" min="0" max="\${Math.floor(state.live.durSec || 600)}" step="1" value="\${Math.floor(state.live.curSec)}" />
              <span class="time-readout" id="liveTime">\${fmtTime(state.live.curSec)}\${state.live.durSec ? ' / ' + fmtTime(state.live.durSec) : ''}</span>
            </div>
          \` : \`
            <div class="live-row" style="justify-content:space-between">
              <div class="live-row">
                \${Object.entries(LIVE_PRESETS).map(([k, v]) =>
                  '<button class="btn ' + (state.live.preset === k ? 'active' : '') + '" data-preset="' + k + '">' + esc(v.label) + '</button>'
                ).join('')}
              </div>
              <div class="live-row">
                \${state.live.runningMode === 'mic'
                  ? '<button class="btn active" id="stopLiveBtn"><span class="live-dot" style="background:#fff"></span> Stop Mic</button>'
                  : '<button class="btn active" id="startMicBtn" ' + (state.live.sessionId ? '' : 'disabled') + '>● Start Live Mic</button>'
                }
              </div>
            </div>
            \${state.live.preset === 'custom-ref' ? \`
              <div class="live-row">
                <input class="live-input" id="customRefInput" placeholder="e.g. Berakhot 33a or Shabbat 21b" value="\${esc(state.live.customRef)}" />
                <label style="font-size:12.5px;display:flex;align-items:center;gap:5px"><input type="checkbox" id="customRashiChk" \${state.live.customRashi ? 'checked' : ''} /> Include Rashi</label>
                <button class="btn active" id="loadCustomRefBtn">Load Ref</button>
              </div>
            \` : ''}
            \${state.live.preset === 'custom-text' ? \`
              <div style="display:flex;flex-direction:column;gap:8px">
                <input class="live-input" id="customTitleInput" placeholder="Document title" value="\${esc(state.live.customTitle)}" />
                <textarea class="live-textarea" id="customTextInput" placeholder="Paste any English lecture notes, article, book chapter, or Hebrew text here...">\${esc(state.live.customText)}</textarea>
                <div><button class="btn active" id="loadCustomTextBtn">Load Text</button></div>
              </div>
            \` : ''}
          \`}

          <div class="live-row" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:8px">
            <div style="font-size:12.5px;display:flex;align-items:center;gap:7px">
              \${state.live.runningMode ? '<span class="live-dot"></span>' : ''}
              <span id="liveStatus">\${esc(state.live.status)}</span>
            </div>
            <div class="live-metrics" id="liveMetrics">Updates: \${state.live.chunksSent} · Match: \${state.live.lastLatencyMs}ms (\${esc(state.live.lastTier || '-')}) · Cost: $\${state.live.totalCostUsd.toFixed(4)} · Anchors: \${state.live.anchors.length}</div>
          </div>
          \${state.live.runningMode ? '<div class="live-caption" id="liveCaption" dir="auto">' + esc(state.live.liveCaption || 'Listening...') + '</div>' : ''}
          \${state.live.error ? '<div class="audio-err">' + esc(state.live.error) + '</div>' : ''}
        </div>

        \${group ? \`
          <article class="sefer-page" id="liveSefer">
            <div class="sefer-header">
              <div class="sefer-heading">\${esc(group.label)}</div>
              \${groups.length > 1 ? \`
                <div class="sefer-amud-tabs">
                  \${groups.map((g, i) => '<button class="amud-tab ' + (i === state.live.pageGroupIdx ? 'active' : '') + '" data-lpg="' + i + '">' + esc(g.label) + '</button>').join('')}
                </div>
              \` : ''}
            </div>
            <div class="daf-columns \${hasRashi ? '' : 'single-col'}">
              <div>
                \${hasRashi ? '<div class="col-label"><span>' + esc(group.main.title) + '</span><span>Main text</span></div>' : ''}
                <div class="main-flow \${isRtl ? '' : 'ltr-flow'}">
                  \${group.main.segments.map((seg, idx) => {
                    const sep = idx > 0 ? '<span class="seg-sep">·</span>' : '';
                    const enBlock = state.showEnglish && seg.altText ? '<span class="seg-en-block">' + esc(seg.altText) + '</span>' : '';
                    return sep + '<span class="seg-inline" data-seg-id="' + esc(seg.id) + '">' + esc(seg.text) + '</span>' + enBlock;
                  }).join('')}
                </div>
              </div>
              \${hasRashi ? \`
                <div class="rashi-col">
                  <div class="col-label"><span>רש״י</span><span>Rashi</span></div>
                  <div class="rashi-flow">
                    \${group.commentary.segments.map((seg) => {
                      const enBlock = state.showEnglish && seg.altText ? '<div class="seg-en-block">' + esc(seg.altText) + '</div>' : '';
                      return '<div class="rashi-entry" data-seg-id="' + esc(seg.id) + '">' + formatRashiPlain(seg.text) + '</div>' + enBlock;
                    }).join('')}
                  </div>
                </div>
              \` : ''}
            </div>
          </article>
        \` : ''}
      </div>
    \`;

    document.getElementById('clipSelect')?.addEventListener('change', (e) => selectLiveClip(e.target.value));
    document.getElementById('engineSelect')?.addEventListener('change', (e) => {
      state.live.engine = e.target.value;
      if (state.live.runningMode === 'replay') {
        startLiveReplay(state.live.selectedSlug, state.live.curSec || 0);
      }
    });
    document.getElementById('rateSelect')?.addEventListener('change', (e) => {
      state.live.rate = Number(e.target.value);
      if (state.live.runningMode === 'replay') {
        startLiveReplay(state.live.selectedSlug, state.live.curSec || 0);
      }
    });
    document.getElementById('liveScrubber')?.addEventListener('change', (e) => {
      const target = Number(e.target.value);
      state.live.curSec = target;
      if (state.live.runningMode === 'replay') {
        startLiveReplay(state.live.selectedSlug, target);
      } else {
        const tr = document.getElementById('liveTime');
        if (tr) tr.textContent = fmtTime(target);
      }
    });
    app.querySelectorAll('[data-lpg]').forEach((b) =>
      b.addEventListener('click', () => { state.live.pageGroupIdx = Number(b.dataset.lpg); renderLive(); }),
    );
    app.querySelectorAll('[data-preset]').forEach((b) =>
      b.addEventListener('click', () => loadLivePreset(b.dataset.preset)),
    );
    document.getElementById('loadCustomRefBtn')?.addEventListener('click', () => {
      state.live.customRef = document.getElementById('customRefInput').value.trim();
      state.live.customRashi = document.getElementById('customRashiChk').checked;
      if (state.live.customRef) {
        loadLiveSessionPayload({ title: state.live.customRef, sefariaRefs: [state.live.customRef], includeRashi: state.live.customRashi });
      }
    });
    document.getElementById('loadCustomTextBtn')?.addEventListener('click', () => {
      state.live.customTitle = document.getElementById('customTitleInput').value.trim() || 'Custom Text';
      state.live.customText = document.getElementById('customTextInput').value;
      if (state.live.customText.trim()) {
        loadLiveSessionPayload({ title: state.live.customTitle, plainText: state.live.customText });
      }
    });
    document.getElementById('startMicBtn')?.addEventListener('click', startLiveMic);
    document.getElementById('startReplayBtn')?.addEventListener('click', () => {
      startLiveReplay(state.live.selectedSlug, state.live.curSec || 0);
    });
    document.getElementById('stopLiveBtn')?.addEventListener('click', () => {
      stopLive();
      state.live.status = 'Stopped.';
      renderLive();
    });
  }

  function render() {
    if (state.view === 'catalog') renderCatalog();
    else if (state.view === 'live') renderLive();
    else renderPlayer();
  }

  playBtn.addEventListener('click', () => {
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  });
  audio.addEventListener('play', () => { playBtn.textContent = '❚❚'; audioErr.classList.add('hidden'); });
  audio.addEventListener('pause', () => { playBtn.textContent = '▶'; });
  audio.addEventListener('timeupdate', () => updateForTime(audio.currentTime, true));
  audio.addEventListener('error', () => {
    audioErr.textContent = 'Audio stream blocked by page sandbox. Open locally (http://localhost:4179) for live audio, or step with ← / →.';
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
  document.getElementById('closeDrawer').addEventListener('click', () => setDrawer(false));
  drawerBackdrop.addEventListener('click', () => setDrawer(false));

  window.addEventListener('keydown', (e) => {
    if (state.view !== 'player') return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); playBtn.click(); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); stepClause(1); }
    else if (e.code === 'ArrowLeft') { e.preventDefault(); stepClause(-1); }
  });

  window.addEventListener('wheel', () => {
    if (state.view === 'player' && state.follow && Date.now() > state.ignoreScrollUntil) {
      state.follow = false;
      renderPlayer();
      updateForTime(state.time, false);
    }
  }, { passive: true });

  const initialSlug = location.hash ? location.hash.slice(1) : '';
  if (initialSlug === 'live') openLive();
  else if (initialSlug && BUNDLE.items.some((i) => i.slug === initialSlug)) openItem(initialSlug);
  else render();
})();
</script>
</body>
</html>`;
}
