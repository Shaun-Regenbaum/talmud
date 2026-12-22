/**
 * Soniox Real-Time WebSocket client (`stt-rt-v4` / `stt-rt-v6`).
 *
 * Streams 16kHz mono PCM16 frames directly to Soniox (`wss://stt-rt.soniox.com/transcribe-websocket`
 * or EU regional `wss://stt-rt.eu.soniox.com/transcribe-websocket`), receiving mixed
 * English + Hebrew/Aramaic tokens in Hebrew script with custom source-page context biasing.
 *
 * Emits rolling full transcripts (`committedFinal + nonFinal`) so live matchers
 * react on the first non-final token without waiting for multi-second finalization.
 */

export interface SonioxRealtimeOptions {
  apiKey: string;
  /** Default: `wss://stt-rt.eu.soniox.com/transcribe-websocket` (override with US `wss://stt-rt.soniox.com/transcribe-websocket` if needed). */
  wsUrl?: string;
  /** Default: `stt-rt-v4` (measured ~350ms faster than `stt-rt-v6` on mixed English/Aramaic). */
  model?: 'stt-rt-v4' | 'stt-rt-v6' | (string & {});
  sampleRate?: 16000 | 24000;
  languageHints?: string[];
  /** Force non-final tokens to settle sooner (default 400ms). */
  maxNonFinalTokensDurationMs?: number;
  /** Optional source-page context text & key Hebrew/Aramaic terms for recognition biasing. */
  contextText?: string;
  contextTerms?: string[];
  topicLabel?: string;
  onReady?: () => void;
  /** Called with the clean rolling transcript tail whenever new final or non-final tokens arrive. */
  onTranscript?: (rollingText: string, finalAdded: string, nonFinal: string) => void;
  onError?: (err: Error) => void;
  onClose?: (code: number, reason: string) => void;
}

export class SonioxRealtimeTranscriber {
  private ws: WebSocket | null = null;
  private readonly opts: SonioxRealtimeOptions;
  private closed = false;
  private committedText = '';
  private lastRolling = '';

  constructor(options: SonioxRealtimeOptions) {
    this.opts = options;
  }

  connect(timeoutMs = 10_000): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.closed) {
        reject(new Error('Soniox transcriber already closed'));
        return;
      }
      const wsUrl = this.opts.wsUrl?.trim() || 'wss://stt-rt.eu.soniox.com/transcribe-websocket';

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.close();
          reject(new Error(`Soniox WS timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      const ws = new WebSocket(wsUrl, {
        headers: { Authorization: `Bearer ${this.opts.apiKey}` },
      } as unknown as string[]);
      this.ws = ws;

      ws.addEventListener('open', () => {
        const context: Record<string, unknown> = {
          general: [
            { key: 'domain', value: 'Talmud and Torah study session' },
            ...(this.opts.topicLabel ? [{ key: 'topic', value: this.opts.topicLabel }] : []),
          ],
        };
        if (this.opts.contextText) context.text = this.opts.contextText.slice(0, 3000);
        if (this.opts.contextTerms?.length) context.terms = this.opts.contextTerms.slice(0, 200);

        ws.send(
          JSON.stringify({
            model: this.opts.model ?? 'stt-rt-v4',
            audio_format: 'pcm_s16le',
            sample_rate: this.opts.sampleRate ?? 16000,
            num_channels: 1,
            language_hints: this.opts.languageHints ?? ['en', 'he'],
            enable_language_identification: true,
            max_non_final_tokens_duration_ms: this.opts.maxNonFinalTokensDurationMs ?? 400,
            context,
          }),
        );

        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.opts.onReady?.();
          resolve();
        }
      });

      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            error_code?: number;
            error_message?: string;
            tokens?: Array<{ text?: string; is_final?: boolean; end_ms?: number }>;
          };
          if (msg.error_code || msg.error_message) {
            this.opts.onError?.(
              new Error(
                `Soniox error (${msg.error_code ?? 'unknown'}): ${msg.error_message ?? ''}`,
              ),
            );
            return;
          }
          const tokens = msg.tokens ?? [];
          if (tokens.length === 0) return;

          let finalAdded = '';
          let nonFinal = '';
          for (const t of tokens) {
            const text = t.text ?? '';
            if (!text) continue;
            if (t.is_final) finalAdded += text;
            else nonFinal += text;
          }
          if (finalAdded) {
            this.committedText = `${this.committedText}${finalAdded}`.slice(-1200);
          }
          const rolling = `${this.committedText}${nonFinal}`.trim();
          if (rolling && rolling !== this.lastRolling) {
            this.lastRolling = rolling;
            this.opts.onTranscript?.(rolling.slice(-420), finalAdded, nonFinal);
          }
        } catch (err) {
          this.opts.onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      });

      ws.addEventListener('error', () => {
        const err = new Error('Soniox WebSocket error');
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        } else {
          this.opts.onError?.(err);
        }
      });

      ws.addEventListener('close', (ev) => {
        const ce = ev as CloseEvent;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(`Soniox WS closed before open (${ce.code} ${ce.reason})`));
        }
        this.opts.onClose?.(ce.code ?? 1000, ce.reason ?? '');
      });
    });
  }

  /** Send raw mono PCM16 bytes (binary WebSocket frame). */
  appendPcm16(pcmBytes: Uint8Array | Buffer): void {
    if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(pcmBytes);
  }

  close(): void {
    this.closed = true;
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) this.ws.send('');
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
