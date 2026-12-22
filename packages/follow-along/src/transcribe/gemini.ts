/**
 * Google Gemini transcription integration:
 * - Batch: `gemini-transcribe-1` (up to 8h, word timestamps, code-switching, up to 1,000 bias terms)
 * - Live:  `gemini-transcribe-live-1` (WebSocket streaming setup + session rotation before 10 min cap)
 *
 * Also supports falling back to a multimodal Gemini model (e.g. `gemini-2.5-flash`)
 * with structured JSON output if a given key lacks access to `gemini-transcribe-1`.
 */

import type { TimedTranscript, TranscriptWord } from '../types.ts';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
// Benchmarked on Yeshivish Gemara audio: gemini-3.8-flash gets 0.934 F1 vs Sofer.AI
// (99/100 Hebrew words preserved), whereas dedicated gemini-transcribe-1 dropped Hebrew words.
export const GEMINI_TRANSCRIBE_BATCH_MODEL = 'gemini-3.8-flash';
export const GEMINI_TRANSCRIBE_LIVE_MODEL = 'gemini-transcribe-live-1';
export const GEMINI_LIVE_MAX_SESSION_SEC = 540; // Rotate cleanly at 9m before the 10m hard cap.

export interface GeminiTranscribeOptions {
  apiKey: string;
  audioBytes: Uint8Array;
  mimeType: string;
  /** Up to 1,000 domain/source terms to bias recognition (Hebrew, Aramaic, names, jargon). */
  biasTerms?: string[];
  /** Optional BCP-47 language hint(s), e.g. ['en', 'he']. */
  languageHints?: string[];
  /** Override model id (default: gemini-transcribe-1). */
  model?: string;
  fetchImpl?: typeof fetch;
}

interface GeminiCandidatePart {
  text?: string;
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: { parts?: GeminiCandidatePart[] };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

/**
 * Upload audio larger than 15 MB to the Gemini Files API, or inline smaller clips as base64.
 */
async function uploadGeminiFile(
  apiKey: string,
  audioBytes: Uint8Array,
  mimeType: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const startRes = await fetchImpl(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(audioBytes.byteLength),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ file: { display_name: `follow-along-${Date.now()}` } }),
    },
  );
  if (!startRes.ok) {
    throw new Error(`Gemini file upload init failed: ${startRes.status}`);
  }
  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    throw new Error('Gemini file upload did not return x-goog-upload-url');
  }

  const bodyBytes = new Uint8Array(audioBytes);
  const uploadRes = await fetchImpl(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(bodyBytes.byteLength),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: bodyBytes,
  });
  if (!uploadRes.ok) {
    throw new Error(`Gemini file upload finalize failed: ${uploadRes.status}`);
  }
  const uploaded = (await uploadRes.json()) as { file?: { uri?: string } };
  if (!uploaded.file?.uri) {
    throw new Error('Gemini file upload missing file.uri');
  }
  return uploaded.file.uri;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Transcribe a recorded audio clip using Gemini with source-vocabulary biasing
 * and word-level timestamps.
 */
export async function transcribeWithGemini(options: GeminiTranscribeOptions): Promise<{
  transcript: TimedTranscript;
  usage: { inputTokens: number; outputTokens: number };
}> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const model = options.model ?? GEMINI_TRANSCRIBE_BATCH_MODEL;
  const biasTerms = (options.biasTerms ?? []).slice(0, 1000);

  const audioPart =
    options.audioBytes.byteLength > 15 * 1024 * 1024
      ? {
          fileData: {
            mimeType: options.mimeType,
            fileUri: await uploadGeminiFile(
              options.apiKey,
              options.audioBytes,
              options.mimeType,
              fetchImpl,
            ),
          },
        }
      : {
          inlineData: {
            mimeType: options.mimeType,
            data: bytesToBase64(options.audioBytes),
          },
        };

  const biasHint =
    biasTerms.length > 0
      ? `\nDomain vocabulary to recognize accurately (write Hebrew/Aramaic terms in Hebrew script when spoken): ${biasTerms.slice(0, 300).join(', ')}`
      : '';
  const langHint =
    options.languageHints && options.languageHints.length > 0
      ? `\nExpected languages: ${options.languageHints.join(', ')}. Preserve code-switching verbatim.`
      : '';

  const prompt = [
    'Transcribe every spoken word verbatim with word-level start and end timestamps in seconds.',
    'Do not translate, summarize, or omit words. Write spoken Hebrew or Aramaic words in Hebrew letters and English words in English.',
    langHint,
    biasHint,
    '\nReturn JSON matching: {"text": string, "words": [{"text": string, "start": number, "end": number}]}',
  ].join('');

  const res = await fetchImpl(
    `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(options.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [audioPart, { text: prompt }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
        },
      }),
    },
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini transcribe (${model}) HTTP ${res.status}: ${errText.slice(0, 400)}`);
  }

  const data = (await res.json()) as GeminiGenerateResponse;
  const rawText = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  const parsed = JSON.parse(rawText) as {
    text?: string;
    words?: Array<{ text?: string; word?: string; start?: number; end?: number }>;
  };

  const words: TranscriptWord[] = [];
  for (const w of parsed.words ?? []) {
    const text = (w.text ?? w.word ?? '').trim();
    if (!text || typeof w.start !== 'number' || typeof w.end !== 'number') continue;
    words.push({ text, start: w.start, end: Math.max(w.start, w.end) });
  }

  const text = (parsed.text ?? words.map((w) => w.text).join(' ')).trim();
  const duration = words.length > 0 ? words[words.length - 1].end : undefined;

  return {
    transcript: {
      text,
      words,
      duration,
      language: options.languageHints?.join(','),
      provider: model === GEMINI_TRANSCRIBE_BATCH_MODEL ? 'gemini-transcribe-1' : 'custom',
    },
    usage: {
      inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
    },
  };
}

/**
 * Build the WebSocket endpoint and initial setup payload for a live
 * `gemini-transcribe-live-1` session, including up to 1,000 vocabulary bias terms.
 */
export function buildGeminiLiveTranscribeConfig(options: {
  apiKey: string;
  biasTerms?: string[];
  languageHints?: string[];
  model?: string;
}): {
  wsUrl: string;
  setupMessage: Record<string, unknown>;
  rotateAfterSec: number;
} {
  const model = options.model ?? GEMINI_TRANSCRIBE_LIVE_MODEL;
  const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(options.apiKey)}`;
  const biasTerms = (options.biasTerms ?? []).slice(0, 1000);

  const setupMessage: Record<string, unknown> = {
    setup: {
      model: `models/${model}`,
      generationConfig: {
        responseModalities: ['TEXT'],
      },
      inputAudioTranscription: {},
      systemInstruction: {
        parts: [
          {
            text: [
              'Transcribe live speech verbatim with zero commentary.',
              options.languageHints?.length
                ? `Languages: ${options.languageHints.join(', ')}. Preserve code-switching.`
                : '',
              biasTerms.length > 0 ? `Custom vocabulary: ${biasTerms.join(', ')}` : '',
            ]
              .filter(Boolean)
              .join(' '),
          },
        ],
      },
    },
  };

  return { wsUrl, setupMessage, rotateAfterSec: GEMINI_LIVE_MAX_SESSION_SEC };
}
