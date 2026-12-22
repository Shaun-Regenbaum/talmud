/**
 * Deepgram Nova-3 Real-Time WebSocket client (defaulting to Europe: `wss://api.eu.deepgram.com`).
 *
 * Streams 16kHz mono PCM16 frames directly to Deepgram EU (`~130ms` RTT from Tel Aviv)
 * with `model=nova-3`, `language=multi` (or `he`), `interim_results=true`, and optional
 * Hebrew/Aramaic keyterm boosting.
 */

export interface DeepgramRealtimeOptions {
  apiKey: string;
  /** Default: `wss://api.eu.deepgram.com/v1/listen` */
  wsUrl?: string;
  model?: 'nova-3' | (string & {});
  /** `multi` for mixed English + Hebrew/Aramaic, or `he` for ultra-low-latency Hebrew-focused stream. */
  language?: 'multi' | 'he' | (string & {});
  sampleRate?: 16000 | 24000;
  keyterms?: string[];
  onReady?: () => void;
  /** Called with the clean rolling transcript (`committed + currentInterim`) on every update. */
  onTranscript?: (rollingText: string, isFinal: boolean) => void;
  onError?: (err: Error) => void;
  onClose?: (code: number, reason: string) => void;
}

export class DeepgramRealtimeTranscriber {
  private ws: WebSocket | null = null;
  private readonly opts: DeepgramRealtimeOptions;
  private closed = false;
  private committed = '';
  private lastRolling = '';

  constructor(options: DeepgramRealtimeOptions) {
    this.opts = options;
  }

  connect(timeoutMs = 10_000): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.closed) {
        reject(new Error('Deepgram transcriber already closed'));
        return;
      }
      const base = this.opts.wsUrl?.trim() || 'wss://api.eu.deepgram.com/v1/listen';
      const qs = new URLSearchParams({
        model: this.opts.model ?? 'nova-3',
        language: this.opts.language ?? 'multi',
        encoding: 'linear16',
        sample_rate: String(this.opts.sampleRate ?? 16000),
        channels: '1',
        interim_results: 'true',
        smart_format: 'true',
        endpointing: '200',
      });
      for (const kt of (this.opts.keyterms ?? []).slice(0, 25)) {
        if (kt.trim()) qs.append('keyterm', kt.trim());
      }
      const wsUrl = `${base}?${qs.toString()}`;

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.close();
          reject(new Error(`Deepgram WS timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      const ws = new WebSocket(wsUrl, {
        headers: { Authorization: `Token ${this.opts.apiKey}` },
      } as unknown as string[]);
      this.ws = ws;

      ws.addEventListener('open', () => {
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
            type?: string;
            err_msg?: string;
            is_final?: boolean;
            channel?: { alternatives?: Array<{ transcript?: string }> };
          };
          if (msg.type === 'Error' || msg.err_msg) {
            this.opts.onError?.(new Error(msg.err_msg ?? 'Deepgram WebSocket error'));
            return;
          }
          const tr = (msg.channel?.alternatives?.[0]?.transcript ?? '').trim();
          if (!tr) return;

          if (msg.is_final) {
            this.committed = `${this.committed} ${tr}`.trim().slice(-1200);
          }
          const rolling = msg.is_final ? this.committed : `${this.committed} ${tr}`.trim();
          if (rolling && rolling !== this.lastRolling) {
            this.lastRolling = rolling;
            this.opts.onTranscript?.(rolling.slice(-420), Boolean(msg.is_final));
          }
        } catch (err) {
          this.opts.onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      });

      ws.addEventListener('error', () => {
        const err = new Error('Deepgram WebSocket error');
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
          reject(new Error(`Deepgram WS closed before open (${ce.code} ${ce.reason})`));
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
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'CloseStream' }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
