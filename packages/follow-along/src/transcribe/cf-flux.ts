/**
 * Cloudflare Workers AI Deepgram Flux WebSocket client (`@cf/deepgram/flux`).
 *
 * Streams 16kHz mono PCM16 frames (100ms = 3,200 bytes) directly to our
 * Cloudflare Edge Worker (`wss://<worker>/ws/flux?sample_rate=16000`),
 * receiving rolling word updates every ~200ms with ~200-350ms total lag from
 * the nearest Cloudflare POP (e.g. TLV).
 */

export interface CloudflareFluxOptions {
  /** Base HTTP(S) or WS(S) URL of the deployed follow-along-edge Worker. */
  edgeUrl: string;
  edgeKey?: string;
  sampleRate?: 16000 | 24000;
  onReady?: () => void;
  /** Called with newly appended text whenever Flux advances its rolling transcript. */
  onDelta?: (delta: string, fullTurnText: string) => void;
  /** Called with the clean full rolling turn transcript (avoids interim revision stutter). */
  onTurn?: (turnIndex: number, fullTurnText: string) => void;
  onError?: (err: Error) => void;
  onClose?: (code: number, reason: string) => void;
}

export class CloudflareFluxTranscriber {
  private ws: WebSocket | null = null;
  private readonly opts: CloudflareFluxOptions;
  private closed = false;
  private lastTurnIndex = -1;
  private lastTurnTranscript = '';

  constructor(options: CloudflareFluxOptions) {
    this.opts = options;
  }

  connect(timeoutMs = 10_000): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.closed) {
        reject(new Error('Flux transcriber already closed'));
        return;
      }
      const wsBase = this.opts.edgeUrl.replace(/\/$/, '').replace(/^http/, 'ws');
      const sr = this.opts.sampleRate ?? 16000;
      const keyPart = this.opts.edgeKey ? `&key=${encodeURIComponent(this.opts.edgeKey)}` : '';
      const wsUrl = `${wsBase}/ws/flux?sample_rate=${sr}${keyPart}`;

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.close();
          reject(new Error(`Cloudflare Flux WS timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      const ws = new WebSocket(wsUrl);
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
            turn_index?: number;
            transcript?: string;
            error?: string;
          };
          if (msg.error) {
            this.opts.onError?.(new Error(msg.error));
            return;
          }
          const full = (msg.transcript ?? '').trim();
          if (!full) return;
          const turnIdx = typeof msg.turn_index === 'number' ? msg.turn_index : this.lastTurnIndex;

          if (turnIdx !== this.lastTurnIndex) {
            this.lastTurnIndex = turnIdx;
            this.lastTurnTranscript = full;
            this.opts.onTurn?.(turnIdx, full);
            this.opts.onDelta?.(` ${full}`, full);
            return;
          }

          if (full !== this.lastTurnTranscript) {
            const prev = this.lastTurnTranscript;
            this.lastTurnTranscript = full;
            this.opts.onTurn?.(turnIdx, full);
            if (full.startsWith(prev)) {
              const added = full.slice(prev.length);
              if (added) this.opts.onDelta?.(added, full);
            }
          }
        } catch (err) {
          this.opts.onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      });

      ws.addEventListener('error', () => {
        const err = new Error('Cloudflare Flux WebSocket error');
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
          reject(new Error(`Cloudflare Flux WS closed before open (${ce.code} ${ce.reason})`));
        }
        this.opts.onClose?.(ce.code ?? 1000, ce.reason ?? '');
      });
    });
  }

  /** Send raw 16kHz mono PCM16 bytes (binary WebSocket frame — zero base64 overhead!). */
  appendPcm16(pcmBytes: Uint8Array | Buffer): void {
    if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(pcmBytes);
  }

  close(): void {
    this.closed = true;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
