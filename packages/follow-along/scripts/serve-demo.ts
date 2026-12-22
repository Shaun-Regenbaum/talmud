/**
 * Local Follow-Along Studio & Live Direct-Audio Server.
 *
 * Serves:
 *   GET  /                                 — Interactive Catalog + Player + Live Mic/1x Replay UI
 *   POST /api/live/session                 — Load Sefaria ref(s) or plain text into a DirectAudioSession
 *   POST /api/live/session/:id/audio       — Match a live 3-5s raw WAV/audio chunk via gemini-decision-2
 *   POST /api/live/session/:id/replay-slice— Slice [startSec, endSec] from a cached MP3 and match live
 *   GET  /api/live/replay-audio/:slug      — Stream cached MP3 locally for 1x live replay
 *
 * Usage:
 *   Export GEMINI_API_KEY from Vault, then run:
 *   bun scripts/serve-demo.ts
 */

import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DirectAudioSession } from '../src/align/audio-decision.ts';
import { BENCHMARK_CORPUS, findBenchmarkShiur } from '../src/bench/corpus.ts';
import { loadPlainText } from '../src/loaders/plain.ts';
import { loadSefariaRefs } from '../src/loaders/sefaria.ts';
import { buildSourceIndex } from '../src/text/chunk.ts';
import type { SourceDocument } from '../src/types.ts';

function resolveDataDir(): string {
  if (process.env.FOLLOW_ALONG_DATA_DIR) return process.env.FOLLOW_ALONG_DATA_DIR;
  if (existsSync('/Users/shaunie/data')) return '/Users/shaunie/data/follow-along';
  return path.join(os.homedir(), 'data', 'follow-along');
}

const dataDir = resolveDataDir();
const htmlPath = path.join(dataDir, 'demo', 'index.html');
const port = Number(process.env.PORT ?? '4179');

interface ActiveLiveSession {
  id: string;
  title: string;
  documents: SourceDocument[];
  session: DirectAudioSession;
  createdAt: number;
}

const sessions = new Map<string, ActiveLiveSession>();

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

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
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

    // 3. Create a live direct-audio session from Sefaria refs OR plain text
    if (req.method === 'POST' && pathname === '/api/live/session') {
      const body = await readJsonBody<{
        title?: string;
        sefariaRefs?: string[];
        includeRashi?: boolean;
        plainText?: string;
        language?: string;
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

      const index = buildSourceIndex(docs);
      const id = randomUUID();
      sessions.set(id, {
        id,
        title: body.title || docs[0].title,
        documents: docs,
        session: new DirectAudioSession(index),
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

    // 4. Push a live recorded audio chunk (base64 WAV/WebM/MP3) -> gemini-decision-2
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
      const result = await active.session.pushAudioChunk(
        { GEMINI_API_KEY: process.env.GEMINI_API_KEY },
        bytes,
        body.mimeType ?? 'audio/wav',
        body.audioStart ?? 0,
        body.audioEnd ?? 4,
      );
      sendJson(res, 200, {
        clause: result.clause,
        usage: result.usage,
      });
      return;
    }

    // 5. 1x Live Replay slice: slice [startSec, endSec] of a real MP3 and run DirectAudioSession live!
    const replayMatch = /^\/api\/live\/session\/([^/]+)\/replay-slice$/.exec(pathname);
    if (req.method === 'POST' && replayMatch) {
      const active = sessions.get(replayMatch[1]);
      if (!active) {
        sendJson(res, 404, { error: 'Live session not found' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        sendJson(res, 503, { error: 'GEMINI_API_KEY is not configured on this local server' });
        return;
      }
      const body = await readJsonBody<{
        slug: string;
        startSec: number;
        endSec: number;
      }>(req);
      const mp3Path = await ensureMp3(body.slug);
      const dur = Math.max(1, Math.min(10, body.endSec - body.startSec));
      const tmpWav = path.join(os.tmpdir(), `fa-replay-${randomUUID()}.wav`);
      execFileSync(
        'ffmpeg',
        [
          '-nostdin',
          '-y',
          '-ss',
          String(Math.max(0, body.startSec)),
          '-t',
          String(dur),
          '-i',
          mp3Path,
          '-vn',
          '-ac',
          '1',
          '-ar',
          '16000',
          '-c:a',
          'pcm_s16le',
          tmpWav,
        ],
        { stdio: 'ignore' },
      );
      const bytes = new Uint8Array(readFileSync(tmpWav));
      const result = await active.session.pushAudioChunk(
        { GEMINI_API_KEY: process.env.GEMINI_API_KEY },
        bytes,
        'audio/wav',
        body.startSec,
        body.endSec,
      );
      sendJson(res, 200, {
        clause: result.clause,
        usage: result.usage,
      });
      return;
    }

    // 6. Stream cached MP3 for 1x live replay (supports Range requests for seeking)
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
    `Follow-Along Studio & Live Server running at http://localhost:${port}/ (directAudio=${Boolean(process.env.GEMINI_API_KEY)})`,
  );
});
