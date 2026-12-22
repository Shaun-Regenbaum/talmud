/**
 * Gladia v2 Live (`solaria-1`) WebSocket client with EU region support (`eu-west`).
 *
 * Uses `language_config: { languages: ['he'], code_switching: false }` + custom Hebrew
 * vocabulary so Gladia keeps both English explanations and Hebrew/Aramaic quotes in
 * one low-latency stream (note: `code_switching: true` drops Aramaic phrases).
 */

export interface GladiaRealtimeOptions {
  apiKey: string;
  /** Default: `eu-west` */
  region?: 'eu-west' | 'us-west' | (string & {});
  sampleRate?: 16000 | 24000;
  vocabulary?: string[];
  onReady?: () => void;
  onTranscript?: (rollingText: string, isFinal: boolean) => void;
  onError?: (err: Error) => void;
  onClose?: (code: number, reason: string) => void;
}

export class GladiaRealtimeTranscriber {
  private ws: WebSocket | null = null;
  private readonly opts: GladiaRealtimeOptions;
  private closed = false;
  private committed = '';
  private lastRolling = '';

  constructor(options: GladiaRealtimeOptions) {
    this.opts = options;
  }

  async connect(timeoutMs = 12_000): Promise<void> {
    if (this.closed) throw new Error('Gladia transcriber already closed');
    const region = this.opts.region ?? 'eu-west';
    const vocab = (this.opts.vocabulary ?? []).filter((v) => v.trim()).slice(0, 80);

    const initResp = await fetch(
      `https://api.gladia.io/v2/live?region=${encodeURIComponent(region)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-gladia-key': this.opts.apiKey,
        },
        body: JSON.stringify({
          encoding: 'wav/pcm',
          bit_depth: 16,
          sample_rate: this.opts.sampleRate ?? 16000,
          channels: 1,
          model: 'solaria-1',
          language_config: { languages: ['he'], code_switching: false },
          ...(vocab.length > 0
            ? {
                realtime_processing: {
                  custom_vocabulary: true,
                  custom_vocabulary_config: { vocabulary: vocab },
                },
              }
            : {}),
          messages_config: { receive_partial_transcripts: true },
        }),
      },
    );
    if (!initResp.ok) {
      throw new Error(`Gladia live init failed (${initResp.status}): ${await initResp.text()}`);
    }
    const { url } = (await initResp.json()) as { id: string; url: string };

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.close();
          reject(new Error(`Gladia WS timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      const ws = new WebSocket(url);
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
            data?: { is_final?: boolean; utterance?: { text?: string } };
          };
          if (msg.type === 'error') {
            this.opts.onError?.(new Error(`Gladia error: ${String(ev.data).slice(0, 200)}`));
            return;
          }
          if (msg.type === 'transcript') {
            const text = (msg.data?.utterance?.text ?? '').trim();
            if (!text) return;
            const isFinal = Boolean(msg.data?.is_final);
            if (isFinal) {
              this.committed = `${this.committed} ${text}`.trim().slice(-1200);
            }
            const rolling = isFinal ? this.committed : `${this.committed} ${text}`.trim();
            if (rolling && rolling !== this.lastRolling) {
              this.lastRolling = rolling;
              this.opts.onTranscript?.(rolling.slice(-420), isFinal);
            }
          }
        } catch (err) {
          this.opts.onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      });

      ws.addEventListener('error', () => {
        const err = new Error('Gladia WebSocket error');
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
          reject(new Error(`Gladia WS closed before open (${ce.code} ${ce.reason})`));
        }
        this.opts.onClose?.(ce.code ?? 1000, ce.reason ?? '');
      });
    });
  }

  /** Send raw mono PCM16 bytes. */
  appendPcm16(pcmBytes: Uint8Array | Buffer): void {
    if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(pcmBytes);
  }

  close(): void {
    this.closed = true;
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'stop_recording' }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
