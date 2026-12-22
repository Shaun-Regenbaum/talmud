/**
 * Sofer.AI transcript loader (GET /v1/transcriptions/{id}).
 *
 * Returns word-level start/end timestamps in seconds with Hebrew words in
 * Hebrew letters (as configured in the 20-shiur benchmark folder).
 */

import type { TimedTranscript, TranscriptWord } from '../types.ts';

export const SOFER_API_BASE = 'https://api.sofer.ai';

interface SoferWordLike {
  word?: string;
  text?: string;
  start?: number;
  end?: number;
  start_time?: number;
  end_time?: number;
  speaker?: string;
  confidence?: number;
}

interface SoferResponse {
  id?: string;
  status?: string;
  text?: string;
  transcript?: string;
  duration?: number;
  language?: string;
  timestamps?: SoferWordLike[];
  words?: SoferWordLike[];
  segments?: Array<{
    text?: string;
    start?: number;
    end?: number;
    speaker?: string;
    words?: SoferWordLike[];
  }>;
}

/** Parse a raw Sofer.AI GET /v1/transcriptions/{id} payload into a TimedTranscript. */
export function parseSoferTranscription(raw: unknown): TimedTranscript {
  const data = (raw && typeof raw === 'object' ? raw : {}) as SoferResponse;

  const rawWords: SoferWordLike[] = [];
  if (Array.isArray(data.timestamps) && data.timestamps.length > 0) {
    rawWords.push(...data.timestamps);
  } else if (Array.isArray(data.words) && data.words.length > 0) {
    rawWords.push(...data.words);
  } else if (Array.isArray(data.segments)) {
    for (const seg of data.segments) {
      if (Array.isArray(seg.words)) {
        for (const w of seg.words) {
          rawWords.push({ ...w, speaker: w.speaker ?? seg.speaker });
        }
      }
    }
  }

  const words: TranscriptWord[] = [];
  for (const w of rawWords) {
    const text = (w.word ?? w.text ?? '').trim();
    const start = w.start ?? w.start_time;
    const end = w.end ?? w.end_time;
    if (!text || typeof start !== 'number' || typeof end !== 'number') continue;
    words.push({
      text,
      start,
      end: Math.max(start, end),
      speaker: w.speaker ?? undefined,
      confidence: w.confidence ?? undefined,
    });
  }

  const text = (data.text ?? data.transcript ?? words.map((w) => w.text).join(' ')).trim();
  const duration =
    typeof data.duration === 'number'
      ? data.duration
      : words.length > 0
        ? words[words.length - 1].end
        : undefined;

  return {
    text,
    words,
    duration,
    language: data.language,
    provider: 'sofer',
  };
}

/** Fetch one transcription by ID from Sofer.AI using a Bearer API key. */
export async function fetchSoferTranscription(
  id: string,
  apiKey: string,
  options?: { fetchImpl?: typeof fetch; baseUrl?: string },
): Promise<{ raw: unknown; transcript: TimedTranscript }> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const baseUrl = options?.baseUrl ?? SOFER_API_BASE;
  const res = await fetchImpl(`${baseUrl}/v1/transcriptions/${encodeURIComponent(id)}`, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Sofer.AI HTTP ${res.status} for ${id}: ${body.slice(0, 300)}`);
  }
  const raw = (await res.json()) as unknown;
  return { raw, transcript: parseSoferTranscription(raw) };
}
