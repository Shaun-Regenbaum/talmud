# `@corpus/follow-along`

Follow spoken audio against source text in **live mode** (microphone or streaming audio) or **async mode** (offline post-processing with highest accuracy and study notes).

Works for Talmud, Tanach, Mishnah, topical Sefaria source sheets, and plain English documents.

---

## Entry points

| Import | Where it runs | What it gives you |
|---|---|---|
| `@corpus/follow-along/browser` | Browser (React, Solid, Vue, plain JS) | `createLiveFollowAlong`, `AudioWorklet` mic/audio capture, instant phrase matching, automatic page flipping, live note spots |
| `@corpus/follow-along` | Server / Node / Bun / Workers | Async pipeline (`runAsyncAlignment`), Sefaria loaders & source discovery, live WebSocket clients (`Soniox`, `Deepgram`, `Cloudflare Flux`) |
| `@corpus/follow-along/worker` | Cloudflare Worker / Hono | Ready-to-mount HTTP API (`/api/sources/load`, `/api/sources/discover`, `/api/async/align`) |

---

## 1. Live mode in the browser (mic or `<audio>`)

```ts
import { createLiveFollowAlong } from '@corpus/follow-along/browser';

const session = createLiveFollowAlong({
  documents, // Array of { id, title, language, segments: [{ id, order, ref, text, altText?, role? }] }
  title: 'Kiddushin 11a',
  initialPageHint: 'Kiddushin 11a', // Optional starting page
  engine: 'auto', // Default: Soniox v4 for Hebrew/mixed, Cloudflare Flux for English-only
  anchorSensitivity: 'balanced', // 'off' | 'quiet' | 'balanced' | 'aggressive' (or a getter fn)
  onMatch: ({ highlight, ref, quote, flippedPage, latencyMs }) => {
    // highlight.region = soft band on the current segment
    // highlight.focus  = sharp highlight on the exact spoken words
    // flippedPage      = set whenever the speaker moved to another loaded page
  },
  onAnchor: (noteSpot) => {
    // Live-detected moment where extra context would help
  },
  onCaption: (text) => {
    // Rolling live transcript tail
  },
  onStatus: (status) => console.log(status),
  onError: (err) => console.error(err),
});

// Option A: Follow the user's microphone
await session.startFromMicrophone();

// Option B: Follow a playing <audio> element
// (use edgeAudioProxyUrl(edgeUrl, mp3Url) as <audio src> if the host lacks CORS headers)
await session.startFromAudioElement(audioElement);

// If the reader clicks a different page tab by hand, keep the tracker in sync:
session.setActivePage('Kiddushin 11b');

// Clean up sockets and microphone tracks when done:
session.close();
```

### How live mode picks speed and location

- **Language routing (`engine: 'auto'`):** If any loaded document contains Hebrew or Aramaic, the package picks **Soniox v4 + Cloudflare Clef-2** (~0.96 s total lag, 78% live line accuracy, $0.25/hr). If the documents are English-only, it picks **Cloudflare Edge Flux + Clef-2** (~0.49 s total lag on the nearest Cloudflare POP).
- **Location routing (US vs. EU):** The edge worker (`packages/follow-along/edge`) reads Cloudflare's caller continent (`request.cf.continent`). Callers in North and South America connect to **Soniox US** automatically. Callers in Israel, Europe, and elsewhere connect to **Soniox EU** automatically.
- **Audio capture:** Uses an off-thread `AudioWorklet` (40 ms PCM16 frames at 16 kHz) with automatic fallback to `ScriptProcessorNode` on older browsers.
- **Page flipping:** Every Clef-2 turn checks both the exact phrase on the current page and whether the speaker moved to another loaded page — in one single pass.

### All `createLiveFollowAlong` options

| Option | Default | What it does |
|---|---|---|
| `documents` | required | Pages, source sheets, or plain-text documents to follow |
| `engine` | `'auto'` | `'auto'`, `'soniox-v4'`, `'cf-flux'`, or `'dual-dg-eu'` |
| `edgeUrl` | `https://follow-along-edge.402.workers.dev` | URL of your Follow-Along edge worker |
| `title` | first doc title | Topic hint sent to speech recognition |
| `initialPageHint` | first doc | Starting page ID or title when multiple pages are loaded |
| `anchorSensitivity` | `'balanced'` | `'off'`, `'quiet'` (>=0.80), `'balanced'` (>=0.58), or `'aggressive'` (>=0.35), or `() => sensitivity` |
| `getAudioSec` | `() => 0` | Current audio clock in seconds, used to timestamp live anchors |
| `onMatch` | no-op | Fires with `{ highlight, tier, latencyMs, ref, quote, flippedPage }` |
| `onAnchor` | no-op | Fires when a background contextual note spot crosses the threshold |
| `onCaption` | no-op | Fires with the latest rolling transcript tail |
| `onStatus` / `onError` | no-op | Connection, page-flip, and error callbacks |

---

## 2. Async mode (Node / Bun / Cloudflare Worker)

Use async mode when you have a finished recording and want the highest accuracy, intro trimming, multi-pass post-processing, and researched study notes.

```ts
import {
  discoverSefariaSources,
  loadPlainText,
  loadSefariaRefs,
  runAsyncAlignment,
} from '@corpus/follow-along';

// 1. Load sources — either known Sefaria refs, plain text, or automatic Sefaria search
const documents = await loadSefariaRefs(['Kiddushin 10b', 'Kiddushin 11a', 'Kiddushin 11b'], {
  includeRashi: true,
  includeTosafot: true,
});

// Or load plain text / English articles:
// const documents = [loadPlainText({ title: 'Lecture Notes', text: rawText })];

// Or discover sources automatically from a topical transcript:
// const { documents } = await discoverSefariaSources(transcript.text, {
//   titleHint: 'Coming Late to Shul',
//   geminiApiKey: process.env.GEMINI_API_KEY,
// });

// 2. Align the transcript against the sources
const track = await runAsyncAlignment(
  {
    CLOUDFLARE_EDGE_URL: 'https://follow-along-edge.402.workers.dev',
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  },
  {
    documents,
    transcript, // { text, words: [{ text, start, end }], provider: 'sofer' | 'custom' }
    matcher: 'edge-clef-2', // or 'jev' | 'gemini-decision-2' | 'frontier'
    smartNotes: true,
  },
);

// track.clauses[] each have:
//   - audioStart, audioEnd, raw
//   - highlight: { region, focus } (two-level verified character & word ranges)
//   - match: { docId, segmentId, ref, quote, charRange, confidence } | null
// track.anchorOpportunities[] flags moments where extra context helps
```

### HTTP API (`@corpus/follow-along/worker`)

Mount `createFollowAlongApp()` in any Hono / Cloudflare Worker:

- `GET /api/health` — reports configured backends.
- `POST /api/sources/load` — accepts `{ plainTexts?, sefariaRefs?, sefariaSheetId?, includeRashi?, includeTosafot? }`.
- `POST /api/sources/discover` — accepts `{ transcriptText, maxDocs?, includeRashi? }`.
- `POST /api/async/align` — accepts sources (or `discoverFromSefaria: true`), `soferId` or `transcript`, and `{ matcher, cleanTranscript, smartNotes, maxClauses }`.

---

## 3. Edge Worker (`packages/follow-along/edge`)

The live browser SDK talks to a lightweight Cloudflare Worker (`packages/follow-along/edge/src/index.ts`) that holds API keys safely off the client and runs Cloudflare Workers AI locally:

- `GET /health` — reports POP (`colo`), `country`, `continent`, and chosen `sonioxRegion` (`us` or `eu`).
- `GET /ws/soniox` — geo-routed WebSocket proxy to Soniox (`SONIOX_US_API_KEY` for Americas, `SONIOX_EU_API_KEY` for Israel/Europe/rest).
- `GET /ws/flux` — local Cloudflare `@cf/deepgram/flux` WebSocket.
- `GET /ws/deepgram` — Deepgram EU WebSocket (`DEEPGRAM_API_KEY`).
- `POST /api/clef` — local Cloudflare `@cf/cloudflare/clef-2` decision endpoint.
- `GET /api/audio-proxy?url=...` — CORS proxy for allowlisted Torah audio hosts.
