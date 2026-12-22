/**
 * Browser PCM16 audio capture at 16 kHz mono for live streaming.
 *
 * Uses an inline `AudioWorklet` (off the main thread, ~40 ms chunks, better mobile
 * Safari reliability) and falls back cleanly to `ScriptProcessorNode` if Worklets
 * are unavailable (e.g. non-secure HTTP origins or older environments).
 */

/** Downsample a Float32 mono buffer to 16 kHz signed little-endian PCM16 bytes. */
export function float32ToPcm16(input: Float32Array, fromRate: number, toRate = 16000): Uint8Array {
  if (fromRate === toRate) {
    const buf = new ArrayBuffer(input.length * 2);
    const view = new DataView(buf);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buf);
  }
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const buf = new ArrayBuffer(outLen * 2);
  const view = new DataView(buf);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    const avg = end > start ? sum / (end - start) : (input[start] ?? 0);
    const s = Math.max(-1, Math.min(1, avg));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

const WORKLET_PROCESSOR_NAME = 'follow-along-pcm16-processor';

// Runs inside AudioWorkletGlobalScope: downsamples input channel 0 to 16kHz and
// posts ~40ms (640-sample) Int16 PCM chunks with zero-copy ArrayBuffer transfer.
const WORKLET_SOURCE = `
class FollowAlongPcm16Processor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.carry = [];
    this.outChunk = 640; // 40ms @ 16kHz
    this.pcmBuf = new Int16Array(this.outChunk);
    this.pcmPos = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch || !ch.length) return true;
    for (let i = 0; i < ch.length; i++) this.carry.push(ch[i]);
    const avail = Math.floor(this.carry.length / this.ratio);
    if (avail <= 0) return true;
    for (let i = 0; i < avail; i++) {
      const start = Math.floor(i * this.ratio);
      const end = Math.min(this.carry.length, Math.floor((i + 1) * this.ratio));
      let sum = 0;
      for (let j = start; j < end; j++) sum += this.carry[j];
      const avg = end > start ? sum / (end - start) : (this.carry[start] || 0);
      const s = Math.max(-1, Math.min(1, avg));
      this.pcmBuf[this.pcmPos++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.pcmPos >= this.outChunk) {
        const copy = new Int16Array(this.pcmBuf);
        this.port.postMessage(copy.buffer, [copy.buffer]);
        this.pcmPos = 0;
      }
    }
    const consumed = Math.floor(avail * this.ratio);
    this.carry = this.carry.slice(consumed);
    return true;
  }
}
registerProcessor('${WORKLET_PROCESSOR_NAME}', FollowAlongPcm16Processor);
`;

export interface CaptureHandle {
  mode: 'worklet' | 'script-processor';
  stop: () => void;
}

/**
 * Attach 16 kHz mono PCM16 capture to any Web Audio `AudioNode` (microphone or media element).
 * Prefers `AudioWorkletNode` (~40 ms chunks off the main thread); falls back to `ScriptProcessorNode`.
 */
export async function attachPcm16Capture(
  ctx: AudioContext,
  source: AudioNode,
  onPcm: (bytes: Uint8Array) => void,
  options?: { shouldEmit?: () => boolean; connectToDestination?: boolean },
): Promise<CaptureHandle> {
  const shouldEmit = options?.shouldEmit ?? (() => true);
  const connectToDestination = options?.connectToDestination ?? false;

  if (connectToDestination) {
    source.connect(ctx.destination);
  }

  // Try modern AudioWorklet first (off-thread, ~40 ms frames)
  if (typeof AudioWorkletNode !== 'undefined' && ctx.audioWorklet) {
    let blobUrl: string | null = null;
    try {
      const blob = new Blob([WORKLET_SOURCE], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(blobUrl);
      const worklet = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
      });
      // Route through a muted GainNode so Safari/Chrome keep the audio graph pulling frames
      // without ever echoing microphone input to speakers.
      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;

      worklet.port.onmessage = (ev) => {
        if (!shouldEmit()) return;
        if (ev.data instanceof ArrayBuffer) {
          onPcm(new Uint8Array(ev.data));
        }
      };

      source.connect(worklet);
      worklet.connect(silentSink);
      silentSink.connect(ctx.destination);

      return {
        mode: 'worklet',
        stop: () => {
          try {
            worklet.port.onmessage = null;
            worklet.disconnect();
            silentSink.disconnect();
            source.disconnect();
            if (blobUrl) URL.revokeObjectURL(blobUrl);
          } catch {
            // ignore cleanup error
          }
        },
      };
    } catch {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      // Fall through cleanly to ScriptProcessorNode
    }
  }

  // Fallback for non-Worklet contexts
  const proc = ctx.createScriptProcessor(2048, 1, 1);
  const silentSink = ctx.createGain();
  silentSink.gain.value = 0;
  source.connect(proc);
  proc.connect(silentSink);
  silentSink.connect(ctx.destination);

  proc.onaudioprocess = (ev) => {
    if (!shouldEmit()) return;
    const ch = ev.inputBuffer.getChannelData(0);
    onPcm(float32ToPcm16(ch, ctx.sampleRate, 16000));
  };

  return {
    mode: 'script-processor',
    stop: () => {
      try {
        proc.onaudioprocess = null;
        proc.disconnect();
        silentSink.disconnect();
        source.disconnect();
      } catch {
        // ignore cleanup error
      }
    },
  };
}
