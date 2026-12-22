# Follow-Along

Audio-to-text alignment engine for both offline (async) post-processing and live (real-time) tracking.

## What it does

Given one or more source documents (a Talmud daf, a Mishnah, Chumash with Rashi, a Sefaria source sheet, or any plain-text article/lecture notes) and spoken audio, Follow-Along tracks which passage and exact words the speaker is reading, translating, paraphrasing, or commenting on at each moment.

Two modes share the same document index, quote verifier, and closed-space decision matcher:

- **Async mode**: Supports given sources OR search-first discovery (transcribe first, search Sefaria for the best candidate texts, then align). Runs optional transcript repair, clause-level alignment, quote verification, jump smoothing, topic chapters, and optional smart notes.
- **Real-time mode**: Loads sources up front, extracts up to 1,000 vocabulary biasing terms for `gemini-transcribe-live-1`, skips heavy cleanup, and runs a fast two-step decision matcher (TypeSafe Jev or `gemini-3.1-flash-lite`) over each spoken phrase as it lands.

## Layout

- `src/types.ts` — Shared document, transcript, track, chapter, and smart-note types
- `src/text/` — Normalization, quote verification, segment/phrase chunking, vocabulary biasing, clause splitting
- `src/loaders/` — Plain text / Markdown, Sefaria refs & sheets, Sefaria search-first discovery, Sofer.AI transcript loader
- `src/transcribe/` — Google `gemini-transcribe-1` (batch) and `gemini-transcribe-live-1` (streaming) helpers
- `src/align/` — Two-step fast matchers (Jev, Gemini Flash-Lite), frontier async matcher + cleanup, verification/smoothing, optional smart notes, unified async pipeline, and real-time / 1x replay runner
- `src/worker/app.ts` — Hono API surface
- `src/bench/` — 20-shiur Sofer.AI benchmark manifest and accuracy/latency/cost metrics
- `scripts/` — Local fetch and benchmark runners (data stored in `~/data/follow-along/`, never committed)
