/**
 * `@corpus/follow-along/browser` — Zero-dependency browser live follow-along SDK.
 *
 * Hides AudioWorklet 16 kHz PCM capture, auto language-based engine selection
 * (Soniox v4 for Hebrew/mixed, Cloudflare Edge Flux for English-only), geo-routed
 * edge WebSockets, instant Tier 0 matching, single-pass Clef-2 page flipping,
 * and background contextual anchor detection behind one clean session object.
 */

export { attachPcm16Capture, type CaptureHandle, float32ToPcm16 } from './audio-capture.ts';
export {
  BrowserLiveEngine,
  createLiveFollowAlong,
  edgeAudioProxyUrl,
  resolveLiveEngine,
} from './live-engine.ts';
export {
  type AnchorSensitivity,
  anchorKindLabel,
  anchorThreshold,
  type LiveAnchorEvent,
  type LiveAnchorKind,
  type LiveDocument,
  type LiveEngineId,
  type LiveHighlightSpan,
  type LiveHighlightState,
  type LiveMatchEvent,
  type LiveSegment,
  type LiveSessionOptions,
} from './types.ts';
