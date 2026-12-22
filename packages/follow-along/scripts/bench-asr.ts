/**
 * A/B transcription & end-to-end alignment benchmark:
 * Compares Sofer.AI (Jewish-tuned baseline) against Google's `gemini-transcribe-1`
 * (raw vs. biased with up to 1,000 source terms) and `gemini-3.5-transcribe` on a
 * real MP3 clip, then runs `gemini-decision-2` (fast System One matcher, no cleanup)
 * on every transcript to measure actual end-to-end highlight agreement.
 *
 * Audio clips and results are saved under ~/data/follow-along/asr-bench/ (outside git).
 *
 * Usage:
 *   Export GEMINI_API_KEY and run:
 *   bun scripts/bench-asr.ts --slug kiddushin-11-levin --seconds 90
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runAsyncAlignment } from '../src/align/pipeline.ts';
import { findBenchmarkShiur } from '../src/bench/corpus.ts';
import { scoreTrack } from '../src/bench/metrics.ts';
import { loadSefariaRefs } from '../src/loaders/sefaria.ts';
import { buildSourceIndex } from '../src/text/chunk.ts';
import { normalizeWordTokens } from '../src/text/normalize.ts';
import { GEMINI_API_BASE } from '../src/transcribe/gemini.ts';
import type { TimedTranscript, TrackOutput, TranscriptWord } from '../src/types.ts';

function resolveDataDir(): string {
  if (process.env.FOLLOW_ALONG_DATA_DIR) return process.env.FOLLOW_ALONG_DATA_DIR;
  const userData = '/Users/shaunie/data';
  if (existsSync(userData)) return path.join(userData, 'follow-along');
  return path.join(os.homedir(), 'data', 'follow-along');
}

function argValue(flag: string, fallback?: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  return fallback;
}

function wordOverlapF1(
  a: string,
  b: string,
): { precision: number; recall: number; f1: number; hebrewCount: number } {
  const tokA = a.split(/\s+/).flatMap(normalizeWordTokens);
  const tokB = b.split(/\s+/).flatMap(normalizeWordTokens);
  const bagB = new Map<string, number>();
  for (const t of tokB) bagB.set(t, (bagB.get(t) ?? 0) + 1);
  let hits = 0;
  for (const t of tokA) {
    const c = bagB.get(t) ?? 0;
    if (c > 0) {
      hits += 1;
      bagB.set(t, c - 1);
    }
  }
  const precision = tokA.length ? hits / tokA.length : 0;
  const recall = tokB.length ? hits / tokB.length : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const hebrewCount = tokA.filter((t) => /[\u05D0-\u05EA]/.test(t)).length;
  return {
    precision: Number(precision.toFixed(3)),
    recall: Number(recall.toFixed(3)),
    f1: Number(f1.toFixed(3)),
    hebrewCount,
  };
}

/** Compare two tracks by sampling every 2 seconds across the clip duration. */
function timeSampledAgreement(
  cand: TrackOutput,
  ref: TrackOutput,
  durationSec: number,
): { samples: number; bothActive: number; exactSegmentRate: number; activeRate: number } {
  const atTime = (out: TrackOutput, t: number) =>
    out.clauses.find((c) => t >= c.audioStart && t <= c.audioEnd + 0.5) ?? null;
  let samples = 0;
  let activeSame = 0;
  let bothActive = 0;
  let exactSeg = 0;
  for (let t = 1; t < durationSec; t += 2) {
    const c = atTime(cand, t);
    const r = atTime(ref, t);
    samples += 1;
    const cm = c?.match ?? null;
    const rm = r?.match ?? null;
    if (Boolean(cm) === Boolean(rm)) activeSame += 1;
    if (cm && rm) {
      bothActive += 1;
      if (cm.segmentId === rm.segmentId) exactSeg += 1;
    }
  }
  return {
    samples,
    bothActive,
    activeRate: samples ? Number((activeSame / samples).toFixed(3)) : 0,
    exactSegmentRate: bothActive ? Number((exactSeg / bothActive).toFixed(3)) : 0,
  };
}

async function callGeminiAsr(
  apiKey: string,
  model: string,
  wavBytes: Uint8Array,
  biasTerms?: string[],
): Promise<{
  transcript: TimedTranscript;
  elapsedMs: number;
  inputTokens: number;
  outputTokens: number;
  rawPreview: string;
}> {
  const t0 = Date.now();
  const base64 = Buffer.from(wavBytes).toString('base64');

  const parts: Array<Record<string, unknown>> = [
    { inlineData: { mimeType: 'audio/wav', data: base64 } },
  ];

  // Dedicated transcribe models (`gemini-transcribe-1`) take audio + optional text hint;
  // general/3.5 models also accept structured word-timestamp prompts.
  const vocabHint =
    biasTerms && biasTerms.length > 0
      ? `Vocabulary hints (write spoken Hebrew/Aramaic terms in Hebrew script): ${biasTerms.slice(0, 250).join(', ')}.`
      : '';
  const prompt = [
    'Transcribe every spoken word verbatim. Preserve English and Hebrew/Aramaic code-switching (write spoken Hebrew/Aramaic in Hebrew letters).',
    vocabHint,
  ]
    .filter(Boolean)
    .join(' ');
  parts.push({ text: prompt });

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature: 0 },
  };

  const res = await fetch(
    `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  const elapsedMs = Date.now() - t0;
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`${model} HTTP ${res.status}: ${err.slice(0, 400)}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  const rawText = (data.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? '')
    .join('')
    .trim();

  // Parse either JSON (if returned) or plain verbatim text.
  let text = rawText;
  let words: TranscriptWord[] = [];
  if (rawText.startsWith('{') || rawText.startsWith('[')) {
    try {
      const parsed = JSON.parse(rawText) as {
        text?: string;
        transcript?: string;
        words?: Array<{ text?: string; word?: string; start?: number; end?: number }>;
      };
      if (typeof parsed.text === 'string') text = parsed.text;
      else if (typeof parsed.transcript === 'string') text = parsed.transcript;
      if (Array.isArray(parsed.words)) {
        words = parsed.words
          .filter((w) => typeof w.start === 'number' && typeof w.end === 'number')
          .map((w) => ({
            text: String(w.text ?? w.word ?? '').trim(),
            start: w.start!,
            end: Math.max(w.start!, w.end!),
          }))
          .filter((w) => Boolean(w.text));
      }
    } catch {
      // Plain text fallback.
    }
  }

  return {
    transcript: {
      text,
      words,
      provider: model === 'gemini-transcribe-1' ? 'gemini-transcribe-1' : 'custom',
    },
    elapsedMs,
    inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
    rawPreview: rawText.slice(0, 260),
  };
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('Set GEMINI_API_KEY');
    process.exit(1);
    return;
  }

  const slug = argValue('--slug', 'kiddushin-11-levin')!;
  const clipSeconds = Number(argValue('--seconds', '90'));
  const shiur = findBenchmarkShiur(slug);
  if (!shiur) {
    console.error(`Unknown slug: ${slug}`);
    process.exit(1);
    return;
  }

  const dataDir = resolveDataDir();
  const outDir = path.join(dataDir, 'asr-bench', slug);
  await mkdir(outDir, { recursive: true });

  // 1. Download MP3 once & slice first `clipSeconds` to 16kHz mono WAV.
  const mp3Path = path.join(outDir, 'source.mp3');
  if (!existsSync(mp3Path)) {
    console.log(`Downloading ${shiur.audioUrl}...`);
    const r = await fetch(shiur.audioUrl);
    if (!r.ok) throw new Error(`MP3 download failed: ${r.status}`);
    await writeFile(mp3Path, Buffer.from(await r.arrayBuffer()));
  }
  const wavPath = path.join(outDir, `clip-${clipSeconds}s.wav`);
  if (!existsSync(wavPath)) {
    execFileSync(
      'ffmpeg',
      [
        '-nostdin',
        '-y',
        '-t',
        String(clipSeconds),
        '-i',
        mp3Path,
        '-vn',
        '-ac',
        '1',
        '-ar',
        '16000',
        '-c:a',
        'pcm_s16le',
        wavPath,
      ],
      { stdio: 'ignore' },
    );
  }
  const wavBytes = new Uint8Array(await readFile(wavPath));

  // 2. Load Sofer.AI reference transcript clipped to `clipSeconds`.
  const soferSaved = JSON.parse(
    await readFile(path.join(dataDir, 'sofer', `${slug}.json`), 'utf8'),
  ) as { transcript: TimedTranscript };
  const soferClipWords = soferSaved.transcript.words.filter((w) => w.start < clipSeconds);
  const soferClip: TimedTranscript = {
    text: soferClipWords.map((w) => w.text).join(' '),
    words: soferClipWords,
    duration: clipSeconds,
    provider: 'sofer',
  };

  // 3. Load Sefaria sources + 1,000 ASR bias terms.
  const docs = await loadSefariaRefs(shiur.knownRefs, {
    includeRashi: Boolean(shiur.includeRashi),
  });
  const index = buildSourceIndex(docs);
  console.log(
    `Clip: ${shiur.title} (first ${clipSeconds}s, ${soferClipWords.length} Sofer words, ${index.segments.length} segs, ${index.biasTerms.length} bias terms)\n`,
  );

  // 4. Run ASR variants.
  const variants: Array<{
    name: string;
    transcript: TimedTranscript;
    asrMs: number;
    inTok: number;
    outTok: number;
  }> = [{ name: 'sofer-ai', transcript: soferClip, asrMs: 0, inTok: 0, outTok: 0 }];

  const asrConfigs: Array<{ name: string; model: string; bias?: string[] }> = [
    { name: 'gemini-transcribe-1 (raw)', model: 'gemini-transcribe-1' },
    { name: 'gemini-transcribe-1 (biased)', model: 'gemini-transcribe-1', bias: index.biasTerms },
    {
      name: 'gemini-3.5-transcribe (biased)',
      model: 'gemini-3.5-transcribe',
      bias: index.biasTerms,
    },
  ];

  for (const cfg of asrConfigs) {
    try {
      const res = await callGeminiAsr(apiKey, cfg.model, wavBytes, cfg.bias);
      res.transcript.duration = clipSeconds;
      variants.push({
        name: cfg.name,
        transcript: res.transcript,
        asrMs: res.elapsedMs,
        inTok: res.inputTokens,
        outTok: res.outputTokens,
      });
      const ov = wordOverlapF1(res.transcript.text, soferClip.text);
      console.log(
        `[ASR] ${cfg.name}: ${res.elapsedMs}ms, in=${res.inputTokens}, out=${res.outputTokens}, overlapF1=${ov.f1} (hebrewWords=${ov.hebrewCount})`,
      );
      console.log(`      preview: ${res.rawPreview.replace(/\n/g, ' ')}\n`);
    } catch (err) {
      console.warn(`[ASR warn] ${cfg.name}: ${(err as Error).message}`);
    }
  }

  // 5. Feed every transcript into `gemini-decision-2` (fast System One, zero cleanup)
  //    to compare end-to-end alignment quality!
  const env = { GEMINI_API_KEY: apiKey };
  const tracks = new Map<string, TrackOutput>();

  for (const v of variants) {
    const out = await runAsyncAlignment(env, {
      documents: docs,
      transcript: v.transcript,
      matcher: 'gemini-decision-2',
    });
    tracks.set(v.name, out);
    const m = scoreTrack(out, index);
    const agree =
      v.name === 'sofer-ai'
        ? null
        : timeSampledAgreement(out, tracks.get('sofer-ai')!, clipSeconds);
    console.log(
      `[ALIGN via gemini-decision-2] ${v.name}: matched=${m.matchedCount}/${m.clauseCount} (${Math.round(m.matchedRate * 100)}%), p50=${m.latencyP50Ms}ms, cost=$${m.estimatedCostUsd.toFixed(4)}${agree ? ` | vs Sofer: segExact=${agree.exactSegmentRate}, active=${agree.activeRate}` : ''}`,
    );
  }

  await writeFile(
    path.join(outDir, `report-${clipSeconds}s.json`),
    JSON.stringify(
      {
        slug,
        clipSeconds,
        variants: variants.map((v) => ({
          name: v.name,
          asrMs: v.asrMs,
          inTok: v.inTok,
          outTok: v.outTok,
          overlapVsSofer: wordOverlapF1(v.transcript.text, soferClip.text),
          preview: v.transcript.text.slice(0, 400),
          metrics: scoreTrack(tracks.get(v.name)!, index),
          vsSoferAlign:
            v.name === 'sofer-ai'
              ? null
              : timeSampledAgreement(tracks.get(v.name)!, tracks.get('sofer-ai')!, clipSeconds),
        })),
      },
      null,
      2,
    ),
  );
  console.log(
    `\nSaved ASR benchmark report to ${path.join(outDir, `report-${clipSeconds}s.json`)}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
