/**
 * OpenAI GA Realtime Transcription WebSocket client (`gpt-live-transcribe`).
 *
 * Streams 24kHz mono PCM16 audio frames (typically 100ms = 4,800 bytes) over a
 * single persistent WebSocket and receives incremental word/subword deltas
 * (`conversation.item.input_audio_transcription.delta`) in ~200-350ms,
 * preserving Hebrew, Aramaic, and English code-switching when primed with a
 * source-text vocabulary prompt.
 */

export interface OpenAIRealtimeOptions {
  apiKey: string;
  model?: 'gpt-live-transcribe' | 'gpt-4o-mini-transcribe' | 'gpt-4o-transcribe';
  sampleRate?: 24000 | 16000;
  prompt?: string;
  onReady?: () => void;
  onDelta?: (delta: string) => void;
  onCompleted?: (transcript: string) => void;
  onError?: (err: Error) => void;
  onClose?: (code: number, reason: string) => void;
}

const OPENAI_REALTIME_URL = 'wss://api.openai.com/v1/realtime?intent=transcription';

export class OpenAIRealtimeTranscriber {
  private ws: WebSocket | null = null;
  private readonly opts: Required<
    Pick<OpenAIRealtimeOptions, 'apiKey' | 'model' | 'sampleRate' | 'prompt'>
  > &
    OpenAIRealtimeOptions;
  private closed = false;
  private readyResolve: (() => void) | null = null;
  private readyReject: ((err: Error) => void) | null = null;

  constructor(options: OpenAIRealtimeOptions) {
    this.opts = {
      ...options,
      model: options.model ?? 'gpt-live-transcribe',
      sampleRate: options.sampleRate ?? 24000,
      prompt: options.prompt ?? '',
    };
  }

  /** Connect to OpenAI Realtime GA WebSocket and wait until `session.updated` acknowledges config. */
  connect(timeoutMs = 12_000): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.closed) {
        reject(new Error('Transcriber already closed'));
        return;
      }
      this.readyResolve = resolve;
      this.readyReject = reject;

      const timer = setTimeout(() => {
        if (this.readyReject) {
          const r = this.readyReject;
          this.readyReject = null;
          this.readyResolve = null;
          this.close();
          r(new Error(`OpenAI Realtime WS connect timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      const finishReady = () => {
        clearTimeout(timer);
        if (this.readyResolve) {
          const r = this.readyResolve;
          this.readyResolve = null;
          this.readyReject = null;
          r();
        }
        this.opts.onReady?.();
      };

      const failReady = (err: Error) => {
        clearTimeout(timer);
        if (this.readyReject) {
          const r = this.readyReject;
          this.readyReject = null;
          this.readyResolve = null;
          r(err);
        } else {
          this.opts.onError?.(err);
        }
      };

      // Bun and Node 22+ WebSocket accept `headers` in the 2nd init arg.
      const ws = new WebSocket(OPENAI_REALTIME_URL, {
        headers: {
          Authorization: `Bearer ${this.opts.apiKey}`,
        },
      } as unknown as string[]);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.sendSessionUpdate(this.opts.prompt);
      });

      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            delta?: string;
            transcript?: string;
            error?: { message?: string; code?: string };
          };
          if (msg.type === 'session.updated') {
            finishReady();
          } else if (msg.type === 'conversation.item.input_audio_transcription.delta') {
            if (msg.delta) this.opts.onDelta?.(msg.delta);
          } else if (msg.type === 'conversation.item.input_audio_transcription.completed') {
            if (msg.transcript) this.opts.onCompleted?.(msg.transcript);
          } else if (msg.type === 'error') {
            const errMsg = msg.error?.message ?? 'Unknown OpenAI Realtime error';
            failReady(new Error(`OpenAI Realtime error: ${errMsg}`));
          }
        } catch (err) {
          this.opts.onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      });

      ws.addEventListener('error', () => {
        failReady(new Error('OpenAI Realtime WebSocket connection error'));
      });

      ws.addEventListener('close', (ev) => {
        const closeEvent = ev as CloseEvent;
        if (this.readyReject) {
          failReady(
            new Error(
              `OpenAI Realtime WebSocket closed before ready (${closeEvent.code} ${closeEvent.reason})`,
            ),
          );
        }
        this.opts.onClose?.(closeEvent.code ?? 1000, closeEvent.reason ?? '');
      });
    });
  }

  /** Update the transcription prompt (e.g. when moving to a new page/amud). */
  sendSessionUpdate(prompt: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const isLiveModel = this.opts.model === 'gpt-live-transcribe';
    this.ws.send(
      JSON.stringify({
        type: 'session.update',
        session: {
          type: 'transcription',
          audio: {
            input: {
              format: { type: 'audio/pcm', rate: this.opts.sampleRate },
              transcription: {
                model: this.opts.model,
                ...(prompt ? { prompt: prompt.slice(0, 1000) } : {}),
              },
              turn_detection: isLiveModel
                ? null
                : {
                    type: 'server_vad',
                    threshold: 0.4,
                    prefix_padding_ms: 200,
                    silence_duration_ms: 250,
                  },
            },
          },
        },
      }),
    );
  }

  /** Stream a raw PCM16 mono audio frame (typically 100ms). */
  appendPcm16(pcmBytes: Uint8Array | Buffer): void {
    if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const b64 = Buffer.isBuffer(pcmBytes)
      ? pcmBytes.toString('base64')
      : Buffer.from(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength).toString('base64');
    this.ws.send(
      JSON.stringify({
        type: 'input_audio_buffer.append',
        audio: b64,
      }),
    );
  }

  close(): void {
    this.closed = true;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
  }
}
