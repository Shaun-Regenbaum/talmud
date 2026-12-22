/**
 * Local Follow-Along Studio & Sub-500ms Live Streaming Server.
 *
 * Serves:
 *   GET  /                                      — Catalog + Async Player + Live Simulator UI
 *   GET  /api/live/health                       — Server capability check
 *   GET  /api/live/clips                        — All 16 known-source clips from the benchmark corpus
 *   POST /api/live/session                      — Load Sefaria ref(s) or plain text (+ optional PCM preload)
 *   GET  /api/live/stream/:id?slug=...&startSec — Sub-500ms SSE live simulation (gpt-live-transcribe WS + Tier 0/1)
 *   GET  /api/live/mic-stream/:id               — Sub-500ms SSE live microphone stream
 *   POST /api/live/session/:id/pcm              — Push 100ms 24kHz PCM16 mic frames into active stream
 *   POST /api/live/session/:id/audio            — Direct-audio fallback chunk endpoint
 *   GET  /api/live/replay-audio/:slug           — Stream cached MP3 locally with Range support
 *
 * Usage:
 *   Export OPENAI_API_KEY, TYPESAFE_API_KEY, and GEMINI_API_KEY from Vault, then run:
 *   bun scripts/serve-demo.ts
 */

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { DirectAudioSession } from '../src/align/audio-decision.ts';
import { buildLiveVocabPrompt, FastLiveMatcher } from '../src/align/fast-live.ts';
import { BENCHMARK_CORPUS, findBenchmarkShiur } from '../src/bench/corpus.ts';
import { loadPlainText } from '../src/loaders/plain.ts';
import { loadSefariaRefs } from '../src/loaders/sefaria.ts';
import { buildSourceIndex } from '../src/text/chunk.ts';
import { CloudflareFluxTranscriber } from '../src/transcribe/cf-flux.ts';
import { DeepgramRealtimeTranscriber } from '../src/transcribe/deepgram-realtime.ts';
import { OpenAIRealtimeTranscriber } from '../src/transcribe/openai-realtime.ts';
import { SonioxRealtimeTranscriber } from '../src/transcribe/soniox-realtime.ts';
import type { SourceDocument, SourceIndex } from '../src/types.ts';

const execFileAsync = promisify(execFile);

/** Load local gitignored .dev.vars into process.env if not already provided. */
function loadLocalDevVars(): void {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(scriptDir, '..', '.dev.vars'),
    path.resolve(process.cwd(), 'packages/follow-along/.dev.vars'),
  ];
  for (const p of candidates) {
    if (!existsSync(p)) continue;
    try {
      const text = readFileSync(p, 'utf8');
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        const val = line.slice(eq + 1).trim();
        if (key && val && !process.env[key]) {
          process.env[key] = val;
        }
      }
    } catch {
      // ignore unreadable local vars
    }
    break;
  }
}
loadLocalDevVars();

function resolveDataDir(): string {
  if (process.env.FOLLOW_ALONG_DATA_DIR) return process.env.FOLLOW_ALONG_DATA_DIR;
  if (existsSync('/Users/shaunie/data')) return '/Users/shaunie/data/follow-along';
  return path.join(os.homedir(), 'data', 'follow-along');
}

const dataDir = resolveDataDir();
const htmlPath = path.join(dataDir, 'demo', 'index.html');
const port = Number(process.env.PORT ?? '4179');
const defaultEdgeUrl = (
  process.env.CLOUDFLARE_EDGE_URL ?? 'https://follow-along-edge.402.workers.dev'
).replace(/\/$/, '');

interface ActiveMicPipe {
  appendPcm16: (pcmBytes: Uint8Array | Buffer) => void;
  matcher: FastLiveMatcher;
  startedAt: number;
  bytesReceived: number;
  cleanup: () => void;
}

interface ActiveLiveSession {
  id: string;
  title: string;
  documents: SourceDocument[];
  index: SourceIndex;
  directAudioSession: DirectAudioSession;
  micPipe: ActiveMicPipe | null;
  createdAt: number;
}

const sessions = new Map<string, ActiveLiveSession>();
const pcmCache = new Map<string, Promise<Buffer>>();

function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function writeSse(res: ServerResponse, event: string, data: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function ensureMp3(slug: string): Promise<string> {
  const shiur = findBenchmarkShiur(slug);
  if (!shiur) throw new Error(`Unknown benchmark slug: ${slug}`);
  const dir = path.join(dataDir, 'asr-bench', slug);
  mkdirSync(dir, { recursive: true });
  const mp3Path = path.join(dir, 'source.mp3');
  if (!existsSync(mp3Path)) {
    const r = await fetch(shiur.audioUrl);
    if (!r.ok) throw new Error(`Failed to fetch audio (${r.status})`);
    writeFileSync(mp3Path, Buffer.from(await r.arrayBuffer()));
  }
  return mp3Path;
}

/** Decode an MP3 once into mono PCM16 in RAM so live streaming has 0ms slicing latency. */
function ensurePcm(slug: string, sampleRate: 16000 | 24000): Promise<Buffer> {
  const key = `${slug}:${sampleRate}`;
  const cached = pcmCache.get(key);
  if (cached) return cached;
  const p = (async () => {
    const mp3Path = await ensureMp3(slug);
    const { stdout } = await execFileAsync(
      'ffmpeg',
      [
        '-nostdin',
        '-i',
        mp3Path,
        '-vn',
        '-ac',
        '1',
        '-ar',
        String(sampleRate),
        '-f',
        's16le',
        'pipe:1',
      ],
      { maxBuffer: 512 * 1024 * 1024, encoding: 'buffer' },
    );
    return stdout as Buffer;
  })().catch((err) => {
    pcmCache.delete(key);
    throw err;
  });
  pcmCache.set(key, p);
  return p;
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://localhost:${port}`);
    const pathname = url.pathname;

    // 1. Main Demo & Live Studio HTML
    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      if (!existsSync(htmlPath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Demo HTML not built yet. Run bun scripts/build-showcase.ts first.');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(readFileSync(htmlPath));
      return;
    }

    // 2. Live API health + list all simulator-ready audio clips from corpus
    if (req.method === 'GET' && pathname === '/api/live/health') {
      sendJson(res, 200, {
        ok: true,
        cfEdgeReady: Boolean(defaultEdgeUrl),
        cfEdgeUrl: defaultEdgeUrl,
        deepgramReady: Boolean(process.env.DEEPGRAM_API_KEY),
        sonioxReady: Boolean(process.env.SONIOX_API_KEY),
        realtimeStreamReady: Boolean(process.env.OPENAI_API_KEY),
        jevReady: Boolean(process.env.TYPESAFE_API_KEY),
        directAudioReady: Boolean(process.env.GEMINI_API_KEY),
        activeSessions: sessions.size,
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/live/clips') {
      const clips = BENCHMARK_CORPUS.filter((s) => s.knownRefs.length > 0).map((s) => ({
        slug: s.slug,
        title: s.title,
        speaker: s.speaker ?? '',
        bucket: s.bucket,
        knownRefs: s.knownRefs,
        includeRashi: Boolean(s.includeRashi),
      }));
      sendJson(res, 200, { clips });
      return;
    }

    // 3. Create a live session from Sefaria refs OR plain text (+ optional background PCM preload)
    if (req.method === 'POST' && pathname === '/api/live/session') {
      const body = await readJsonBody<{
        title?: string;
        sefariaRefs?: string[];
        includeRashi?: boolean;
        plainText?: string;
        language?: string;
        preloadSlug?: string;
      }>(req);

      const docs: SourceDocument[] = [];
      if (body.sefariaRefs?.length) {
        docs.push(
          ...(await loadSefariaRefs(body.sefariaRefs, {
            includeRashi: body.includeRashi ?? true,
          })),
        );
      }
      if (body.plainText?.trim()) {
        docs.push(
          loadPlainText({
            title: body.title?.trim() || 'Custom Text',
            text: body.plainText,
            language: body.language,
          }),
        );
      }
      if (docs.length === 0) {
        sendJson(res, 400, { error: 'Provide sefariaRefs or plainText' });
        return;
      }

      if (body.preloadSlug) {
        // Warm MP3 download + 16kHz RAM PCM decode in background so Play starts instantly!
        void ensurePcm(body.preloadSlug, 16000).catch(() => {});
      }

      const index = buildSourceIndex(docs);
      const id = randomUUID();
      sessions.set(id, {
        id,
        title: body.title || docs[0].title,
        documents: docs,
        index,
        directAudioSession: new DirectAudioSession(index),
        micPipe: null,
        createdAt: Date.now(),
      });

      sendJson(res, 200, {
        sessionId: id,
        title: body.title || docs[0].title,
        documents: docs,
        segmentCount: index.segments.length,
        phraseCount: index.phraseById.size,
      });
      return;
    }

    // 4. Sub-500ms SSE Live Simulation Stream (Soniox, Dual-Stream Flux+Soniox, OpenAI+Clef-2, CF Flux)
    const streamSseMatch = /^\/api\/live\/stream\/([^/]+)$/.exec(pathname);
    if (req.method === 'GET' && streamSseMatch) {
      const active = sessions.get(streamSseMatch[1]);
      if (!active) {
        sendJson(res, 404, { error: 'Live session not found' });
        return;
      }

      const slug = url.searchParams.get('slug') ?? '';
      const startSec = Math.max(0, Number(url.searchParams.get('startSec') ?? '0') || 0);
      const rate = Math.max(0.75, Math.min(2.0, Number(url.searchParams.get('rate') ?? '1') || 1));
      const engineParam = url.searchParams.get('engine') ?? 'dual-dg-eu';

      const useDgMulti = engineParam === 'dg-eu-multi';
      const useDualDg = engineParam === 'dual-dg-eu';
      const useSoniox = engineParam === 'soniox-clef2';
      const useDualSoniox = engineParam === 'dual-stream';
      const useDual = useDualDg || useDualSoniox;
      const useOpenAIClef2 = engineParam === 'openai-clef2';
      const useOpenAIJev = engineParam === 'openai-jev';
      const useCfFluxOnly = engineParam === 'cf-edge';

      if ((useDgMulti || useDualDg) && !process.env.DEEPGRAM_API_KEY) {
        sendJson(res, 503, {
          error: 'DEEPGRAM_API_KEY is not configured for Deepgram EU streaming',
        });
        return;
      }
      if ((useSoniox || useDualSoniox) && !process.env.SONIOX_API_KEY) {
        sendJson(res, 503, { error: 'SONIOX_API_KEY is not configured for Soniox streaming' });
        return;
      }
      if ((useOpenAIClef2 || useOpenAIJev) && !process.env.OPENAI_API_KEY) {
        sendJson(res, 503, { error: 'OPENAI_API_KEY is not configured for OpenAI live streaming' });
        return;
      }

      const useClef2 = !useOpenAIJev && Boolean(defaultEdgeUrl);
      const engineLabel = useDualDg
        ? 'Dual-Stream (CF Flux TLV + Deepgram EU He + CF Clef-2)'
        : useDgMulti
          ? 'Deepgram EU Nova-3 (multi) + Tier 0 + CF Clef-2'
          : useDualSoniox
            ? 'Dual-Stream (CF Flux TLV + Soniox v4 + CF Clef-2)'
            : useSoniox
              ? 'Soniox v4 (Hebrew) + Tier 0 + CF Clef-2'
              : useOpenAIClef2
                ? 'OpenAI Live (Hebrew) + Tier 0 + CF Clef-2'
                : useOpenAIJev
                  ? 'OpenAI Live (Hebrew) + Tier 0 + Jev'
                  : 'CF Edge TLV (Flux + Phonetic Tier 0 + Clef-2)';

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders?.();
      writeSse(res, 'status', { message: `Connecting ${engineLabel}...` });

      let closed = false;
      let pacer: ReturnType<typeof setInterval> | null = null;
      let lastPromptCenter = 0;

      const matcher = new FastLiveMatcher(active.index, {
        env: {
          CLOUDFLARE_EDGE_URL: defaultEdgeUrl,
          CLOUDFLARE_EDGE_KEY: process.env.CLOUDFLARE_EDGE_KEY,
          TYPESAFE_API_KEY: process.env.TYPESAFE_API_KEY,
          GEMINI_API_KEY: process.env.GEMINI_API_KEY,
        },
        backend: useClef2
          ? 'edge-clef-2'
          : process.env.TYPESAFE_API_KEY
            ? 'jev'
            : 'gemini-decision-2',
        decisionThrottleMs: useCfFluxOnly || useDual ? 450 : 600,
        minWordsForDecision: 3,
        onMatch: (ev) => {
          writeSse(res, 'match', {
            clause: ev.clause,
            highlight: ev.highlight,
            tier: ev.tier,
            decisionLabel: useClef2 ? 'CF Clef-2' : 'Jev',
            latencyMs: ev.latencyMs,
            estimatedCostUsd: ev.estimatedCostUsd,
            spokenWindow: ev.spokenWindow,
          });
          if (openaiTranscriber) {
            const curIdx = matcher.state.currentGlobalIndex;
            if (curIdx >= 0 && Math.abs(curIdx - lastPromptCenter) >= 6) {
              lastPromptCenter = curIdx;
              openaiTranscriber.sendSessionUpdate(buildLiveVocabPrompt(active.index, curIdx));
            }
          }
        },
        onAnchor: (anchor) => {
          writeSse(res, 'anchor', anchor);
        },
      });

      let currentAudioSec = startSec;
      let fluxTranscriber: CloudflareFluxTranscriber | null = null;
      let dgTranscriber: DeepgramRealtimeTranscriber | null = null;
      let sonioxTranscriber: SonioxRealtimeTranscriber | null = null;
      let openaiTranscriber: OpenAIRealtimeTranscriber | null = null;

      const heContext = active.index.segments
        .slice(0, 14)
        .map((s) => s.text)
        .join(' ')
        .slice(0, 2600);
      const biasTerms = (active.index.biasTerms ?? []).slice(0, 200);
      const heKeyterms = biasTerms.filter((t) => /[\u0590-\u05ff]/.test(t)).slice(0, 25);

      if (useCfFluxOnly || useDual) {
        fluxTranscriber = new CloudflareFluxTranscriber({
          edgeUrl: defaultEdgeUrl,
          edgeKey: process.env.CLOUDFLARE_EDGE_KEY,
          sampleRate: 16000,
          onTurn: (turnIdx, fullText) => {
            if (closed) return;
            if (!useDual) {
              writeSse(res, 'caption', {
                text: fullText,
                audioSec: Number(currentAudioSec.toFixed(2)),
              });
            }
            matcher.onTurn(turnIdx, fullText, currentAudioSec);
          },
          onError: (err) => {
            if (!closed) writeSse(res, 'error', { message: err.message });
          },
        });
      }

      if (useDgMulti || useDualDg) {
        dgTranscriber = new DeepgramRealtimeTranscriber({
          apiKey: process.env.DEEPGRAM_API_KEY ?? '',
          language: useDualDg ? 'he' : 'multi',
          sampleRate: 16000,
          keyterms: heKeyterms,
          onTranscript: (rolling) => {
            if (closed) return;
            writeSse(res, 'caption', {
              text: rolling.slice(-140),
              audioSec: Number(currentAudioSec.toFixed(2)),
            });
            if (useDualDg) matcher.onSecondaryTranscript(rolling, currentAudioSec);
            else matcher.onTurn(0, rolling, currentAudioSec);
          },
          onError: (err) => {
            if (!closed) writeSse(res, 'error', { message: err.message });
          },
        });
      }

      if (useSoniox || useDualSoniox) {
        sonioxTranscriber = new SonioxRealtimeTranscriber({
          apiKey: process.env.SONIOX_API_KEY ?? '',
          wsUrl: process.env.SONIOX_WS_URL,
          model: 'stt-rt-v4',
          sampleRate: 16000,
          contextText: heContext,
          contextTerms: biasTerms,
          topicLabel: active.title,
          onTranscript: (rolling) => {
            if (closed) return;
            writeSse(res, 'caption', {
              text: rolling.slice(-140),
              audioSec: Number(currentAudioSec.toFixed(2)),
            });
            if (useDual) {
              matcher.onSecondaryTranscript(rolling, currentAudioSec);
            } else {
              matcher.onTurn(0, rolling, currentAudioSec);
            }
          },
          onError: (err) => {
            if (!closed) writeSse(res, 'error', { message: err.message });
          },
        });
      }

      if (useOpenAIClef2 || useOpenAIJev) {
        openaiTranscriber = new OpenAIRealtimeTranscriber({
          apiKey: process.env.OPENAI_API_KEY ?? '',
          model: 'gpt-live-transcribe',
          sampleRate: 24000,
          prompt: buildLiveVocabPrompt(active.index, 0),
          onDelta: (delta) => {
            if (closed) return;
            writeSse(res, 'delta', { delta, audioSec: Number(currentAudioSec.toFixed(2)) });
            matcher.onDelta(delta, currentAudioSec);
          },
          onError: (err) => {
            if (!closed) writeSse(res, 'error', { message: err.message });
          },
        });
      }

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (pacer) {
          clearInterval(pacer);
          pacer = null;
        }
        fluxTranscriber?.close();
        dgTranscriber?.close();
        sonioxTranscriber?.close();
        openaiTranscriber?.close();
        matcher.close();
      };

      req.on('close', cleanup);
      res.on('close', cleanup);

      try {
        const sampleRate: 16000 | 24000 = openaiTranscriber ? 24000 : 16000;
        const connectTasks: Promise<unknown>[] = [ensurePcm(slug, sampleRate)];
        if (fluxTranscriber) connectTasks.push(fluxTranscriber.connect());
        if (dgTranscriber) connectTasks.push(dgTranscriber.connect());
        if (sonioxTranscriber) connectTasks.push(sonioxTranscriber.connect());
        if (openaiTranscriber) connectTasks.push(openaiTranscriber.connect());

        const [pcm] = (await Promise.all(connectTasks)) as [Buffer];
        if (closed) return;

        const bytesPerSec = sampleRate * 2;
        const startByte = Math.min(pcm.length, Math.floor(startSec * bytesPerSec) & ~1);
        const totalDurationSec = pcm.length / bytesPerSec;
        let sentByte = startByte;
        const wallStart = Date.now();

        writeSse(res, 'ready', {
          startSec,
          durationSec: Number(totalDurationSec.toFixed(2)),
          engine: engineLabel,
        });

        pacer = setInterval(() => {
          if (closed) return;
          const elapsedAudioSec = ((Date.now() - wallStart) / 1000) * rate;
          const targetByte = Math.min(
            pcm.length,
            startByte + (Math.floor(elapsedAudioSec * bytesPerSec) & ~1),
          );
          if (targetByte > sentByte) {
            const slice = pcm.subarray(sentByte, targetByte);
            sentByte = targetByte;
            currentAudioSec = sentByte / bytesPerSec;
            fluxTranscriber?.appendPcm16(slice);
            dgTranscriber?.appendPcm16(slice);
            sonioxTranscriber?.appendPcm16(slice);
            openaiTranscriber?.appendPcm16(slice);
          }
          if (sentByte >= pcm.length) {
            if (pacer) {
              clearInterval(pacer);
              pacer = null;
            }
            writeSse(res, 'done', { audioSec: totalDurationSec });
          }
        }, 40);
      } catch (err) {
        writeSse(res, 'error', { message: err instanceof Error ? err.message : String(err) });
        cleanup();
        res.end();
      }
      return;
    }

    // 5. Sub-500ms SSE Live Microphone Stream
    const micSseMatch = /^\/api\/live\/mic-stream\/([^/]+)$/.exec(pathname);
    if (req.method === 'GET' && micSseMatch) {
      const active = sessions.get(micSseMatch[1]);
      if (!active) {
        sendJson(res, 404, { error: 'Live session not found' });
        return;
      }
      const engineParam = url.searchParams.get('engine') ?? 'dual-dg-eu';
      const useDgMulti = engineParam === 'dg-eu-multi';
      const useDualDg = engineParam === 'dual-dg-eu';
      const useSoniox = engineParam === 'soniox-clef2';
      const useDualSoniox = engineParam === 'dual-stream';
      const useDual = useDualDg || useDualSoniox;
      const useOpenAIClef2 = engineParam === 'openai-clef2';
      const useOpenAIJev = engineParam === 'openai-jev';
      const useCfFluxOnly = engineParam === 'cf-edge';

      if ((useDgMulti || useDualDg) && !process.env.DEEPGRAM_API_KEY) {
        sendJson(res, 503, { error: 'DEEPGRAM_API_KEY is not configured for Deepgram microphone' });
        return;
      }
      if ((useSoniox || useDualSoniox) && !process.env.SONIOX_API_KEY) {
        sendJson(res, 503, { error: 'SONIOX_API_KEY is not configured for Soniox microphone' });
        return;
      }
      if ((useOpenAIClef2 || useOpenAIJev) && !process.env.OPENAI_API_KEY) {
        sendJson(res, 503, { error: 'OPENAI_API_KEY is not configured for OpenAI microphone' });
        return;
      }

      if (active.micPipe) {
        active.micPipe.cleanup();
        active.micPipe = null;
      }

      const useClef2 = !useOpenAIJev && Boolean(defaultEdgeUrl);
      const engineLabel = useDualDg
        ? 'Dual-Stream (CF Flux TLV + Deepgram EU He + CF Clef-2)'
        : useDgMulti
          ? 'Deepgram EU Nova-3 (multi) + Tier 0 + CF Clef-2'
          : useDualSoniox
            ? 'Dual-Stream (CF Flux TLV + Soniox v4 + CF Clef-2)'
            : useSoniox
              ? 'Soniox v4 (Hebrew) + Tier 0 + CF Clef-2'
              : useOpenAIClef2
                ? 'OpenAI Live (Hebrew) + Tier 0 + CF Clef-2'
                : useOpenAIJev
                  ? 'OpenAI Live (Hebrew) + Tier 0 + Jev'
                  : 'CF Edge TLV (Flux + Phonetic Tier 0 + Clef-2)';

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders?.();
      writeSse(res, 'status', { message: `Connecting mic (${engineLabel})...` });

      let closed = false;
      let lastPromptCenter = 0;
      const startedAt = Date.now();

      let fluxTranscriber: CloudflareFluxTranscriber | null = null;
      let dgTranscriber: DeepgramRealtimeTranscriber | null = null;
      let sonioxTranscriber: SonioxRealtimeTranscriber | null = null;
      let openaiTranscriber: OpenAIRealtimeTranscriber | null = null;

      const matcher = new FastLiveMatcher(active.index, {
        env: {
          CLOUDFLARE_EDGE_URL: defaultEdgeUrl,
          CLOUDFLARE_EDGE_KEY: process.env.CLOUDFLARE_EDGE_KEY,
          TYPESAFE_API_KEY: process.env.TYPESAFE_API_KEY,
          GEMINI_API_KEY: process.env.GEMINI_API_KEY,
        },
        backend: useClef2
          ? 'edge-clef-2'
          : process.env.TYPESAFE_API_KEY
            ? 'jev'
            : 'gemini-decision-2',
        decisionThrottleMs: useCfFluxOnly || useDual ? 450 : 600,
        onMatch: (ev) => {
          writeSse(res, 'match', {
            clause: ev.clause,
            highlight: ev.highlight,
            tier: ev.tier,
            decisionLabel: useClef2 ? 'CF Clef-2' : 'Jev',
            latencyMs: ev.latencyMs,
            estimatedCostUsd: ev.estimatedCostUsd,
            spokenWindow: ev.spokenWindow,
          });
          if (openaiTranscriber) {
            const curIdx = matcher.state.currentGlobalIndex;
            if (curIdx >= 0 && Math.abs(curIdx - lastPromptCenter) >= 6) {
              lastPromptCenter = curIdx;
              openaiTranscriber.sendSessionUpdate(buildLiveVocabPrompt(active.index, curIdx));
            }
          }
        },
        onAnchor: (anchor) => writeSse(res, 'anchor', anchor),
      });

      const heContext = active.index.segments
        .slice(0, 14)
        .map((s) => s.text)
        .join(' ')
        .slice(0, 2600);
      const biasTerms = (active.index.biasTerms ?? []).slice(0, 200);
      const heKeyterms = biasTerms.filter((t) => /[\u0590-\u05ff]/.test(t)).slice(0, 25);

      if (useCfFluxOnly || useDual) {
        fluxTranscriber = new CloudflareFluxTranscriber({
          edgeUrl: defaultEdgeUrl,
          edgeKey: process.env.CLOUDFLARE_EDGE_KEY,
          sampleRate: 16000,
          onTurn: (turnIdx, fullText) => {
            if (closed) return;
            const audioSec = (Date.now() - startedAt) / 1000;
            if (!useDual) {
              writeSse(res, 'caption', { text: fullText, audioSec: Number(audioSec.toFixed(2)) });
            }
            matcher.onTurn(turnIdx, fullText, audioSec);
          },
          onError: (err) => {
            if (!closed) writeSse(res, 'error', { message: err.message });
          },
        });
      }

      if (useDgMulti || useDualDg) {
        dgTranscriber = new DeepgramRealtimeTranscriber({
          apiKey: process.env.DEEPGRAM_API_KEY ?? '',
          language: useDualDg ? 'he' : 'multi',
          sampleRate: 16000,
          keyterms: heKeyterms,
          onTranscript: (rolling) => {
            if (closed) return;
            const audioSec = (Date.now() - startedAt) / 1000;
            writeSse(res, 'caption', {
              text: rolling.slice(-140),
              audioSec: Number(audioSec.toFixed(2)),
            });
            if (useDualDg) matcher.onSecondaryTranscript(rolling, audioSec);
            else matcher.onTurn(0, rolling, audioSec);
          },
          onError: (err) => {
            if (!closed) writeSse(res, 'error', { message: err.message });
          },
        });
      }

      if (useSoniox || useDualSoniox) {
        sonioxTranscriber = new SonioxRealtimeTranscriber({
          apiKey: process.env.SONIOX_API_KEY ?? '',
          wsUrl: process.env.SONIOX_WS_URL,
          model: 'stt-rt-v4',
          sampleRate: 16000,
          contextText: heContext,
          contextTerms: biasTerms,
          topicLabel: active.title,
          onTranscript: (rolling) => {
            if (closed) return;
            const audioSec = (Date.now() - startedAt) / 1000;
            writeSse(res, 'caption', {
              text: rolling.slice(-140),
              audioSec: Number(audioSec.toFixed(2)),
            });
            if (useDual) matcher.onSecondaryTranscript(rolling, audioSec);
            else matcher.onTurn(0, rolling, audioSec);
          },
          onError: (err) => {
            if (!closed) writeSse(res, 'error', { message: err.message });
          },
        });
      }

      if (useOpenAIClef2 || useOpenAIJev) {
        openaiTranscriber = new OpenAIRealtimeTranscriber({
          apiKey: process.env.OPENAI_API_KEY ?? '',
          model: 'gpt-live-transcribe',
          sampleRate: 24000,
          prompt: buildLiveVocabPrompt(active.index, 0),
          onDelta: (delta) => {
            if (closed) return;
            const audioSec = (Date.now() - startedAt) / 1000;
            writeSse(res, 'delta', { delta, audioSec: Number(audioSec.toFixed(2)) });
            matcher.onDelta(delta, audioSec);
          },
          onError: (err) => {
            if (!closed) writeSse(res, 'error', { message: err.message });
          },
        });
      }

      const pipeObj: ActiveMicPipe = {
        appendPcm16: (buf) => {
          fluxTranscriber?.appendPcm16(buf);
          dgTranscriber?.appendPcm16(buf);
          sonioxTranscriber?.appendPcm16(buf);
          openaiTranscriber?.appendPcm16(buf);
        },
        matcher,
        startedAt,
        bytesReceived: 0,
        cleanup: () => {
          if (closed) return;
          closed = true;
          fluxTranscriber?.close();
          dgTranscriber?.close();
          sonioxTranscriber?.close();
          openaiTranscriber?.close();
          matcher.close();
          if (active.micPipe === pipeObj) {
            active.micPipe = null;
          }
        },
      };

      req.on('close', pipeObj.cleanup);
      res.on('close', pipeObj.cleanup);

      try {
        const connects: Promise<void>[] = [];
        if (fluxTranscriber) connects.push(fluxTranscriber.connect());
        if (dgTranscriber) connects.push(dgTranscriber.connect());
        if (sonioxTranscriber) connects.push(sonioxTranscriber.connect());
        if (openaiTranscriber) connects.push(openaiTranscriber.connect());
        await Promise.all(connects);
        if (closed) return;
        active.micPipe = pipeObj;
        writeSse(res, 'ready', {
          sampleRate: openaiTranscriber ? 24000 : 16000,
          engine: engineLabel,
        });
      } catch (err) {
        writeSse(res, 'error', { message: err instanceof Error ? err.message : String(err) });
        pipeObj.cleanup();
        res.end();
      }
      return;
    }

    // 6. Push 100ms PCM16 frame from browser microphone into active micPipe
    const pcmMatch = /^\/api\/live\/session\/([^/]+)\/pcm$/.exec(pathname);
    if (req.method === 'POST' && pcmMatch) {
      const active = sessions.get(pcmMatch[1]);
      if (!active?.micPipe) {
        sendJson(res, 404, { error: 'Active mic stream not found' });
        return;
      }
      const raw = await readRawBody(req);
      if (raw.length > 0) {
        active.micPipe.bytesReceived += raw.length;
        active.micPipe.appendPcm16(raw);
      }
      res.writeHead(204);
      res.end();
      return;
    }

    // 7. Direct-audio chunk fallback (when OpenAI realtime is unavailable)
    const audioMatch = /^\/api\/live\/session\/([^/]+)\/audio$/.exec(pathname);
    if (req.method === 'POST' && audioMatch) {
      const active = sessions.get(audioMatch[1]);
      if (!active) {
        sendJson(res, 404, { error: 'Live session not found' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        sendJson(res, 503, { error: 'GEMINI_API_KEY is not configured on this local server' });
        return;
      }
      const body = await readJsonBody<{
        audioBase64: string;
        mimeType?: string;
        audioStart?: number;
        audioEnd?: number;
      }>(req);
      const bytes = new Uint8Array(Buffer.from(body.audioBase64, 'base64'));
      const result = await active.directAudioSession.pushAudioChunk(
        { GEMINI_API_KEY: process.env.GEMINI_API_KEY },
        bytes,
        body.mimeType ?? 'audio/wav',
        body.audioStart ?? 0,
        body.audioEnd ?? 4,
      );
      sendJson(res, 200, { clause: result.clause, usage: result.usage });
      return;
    }

    // 8. Stream cached MP3 for 1x live replay (supports Range requests for seeking)
    const streamMatch = /^\/api\/live\/replay-audio\/([^/]+)$/.exec(pathname);
    if (req.method === 'GET' && streamMatch) {
      const mp3Path = await ensureMp3(streamMatch[1]);
      const stat = statSync(mp3Path);
      const range = req.headers.range;
      const buf = readFileSync(mp3Path);
      if (range) {
        const m = /bytes=(\d+)-(\d*)/.exec(range);
        const start = m ? Number(m[1]) : 0;
        const end = m?.[2] ? Math.min(stat.size - 1, Number(m[2])) : stat.size - 1;
        res.writeHead(206, {
          'Content-Type': 'audio/mpeg',
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(end - start + 1),
        });
        res.end(buf.subarray(start, end + 1));
      } else {
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Content-Length': String(stat.size),
          'Accept-Ranges': 'bytes',
        });
        res.end(buf);
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(
    `Follow-Along Studio & Sub-500ms Live Server running at http://localhost:${port}/ (deepgram=${Boolean(process.env.DEEPGRAM_API_KEY)}, soniox=${Boolean(process.env.SONIOX_API_KEY)}, realtime=${Boolean(process.env.OPENAI_API_KEY)}, jev=${Boolean(process.env.TYPESAFE_API_KEY)}, gemini=${Boolean(process.env.GEMINI_API_KEY)})`,
  );
});
