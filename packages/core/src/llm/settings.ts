/**
 * LLM model catalog + the explicit default model chain.
 *
 * There is NO runtime KV settings layer — the default model + fallback are the
 * CODE constants below (DEFAULT_MODEL / DEFAULT_FALLBACK_CHAIN), so what runs is
 * what the repo says. (We removed the old `llm-settings:v1` KV override: it
 * could silently diverge from the code — prod had Kimi pinned in its fallback
 * long after the code dropped it — which was confusing and a footgun.)
 *
 * Per-task model choices are PINNED at each mark/enrichment (see
 * ARGUMENT_FLASH_MODEL / ARGUMENT_PRO_MODEL in code-marks.ts); this default only
 * governs LLM calls that pass no explicit model. wrangler.toml's
 * DEFAULT_LLM_MODEL env var can still override the default per-deploy without a
 * code change (explicit + in-repo), falling back to DEFAULT_MODEL here.
 */

import type { LLMModelId } from './llm';

/**
 * Curated list shown in the settings dropdown. Add an entry here to make a
 * model selectable from the UI without code changes elsewhere.
 */
export interface ModelPreset {
  id: LLMModelId;
  label: string;
  vendor: string;
  notes?: string;
  /**
   * List price in USD per 1M tokens. Used by pricing.ts for self-tracked cost
   * estimation. Only set where we have an authoritative published/promo rate —
   * leave undefined when unknown so cost surfaces as "unpriced" rather than a
   * fabricated number. The AI Gateway analytics figure is authoritative for
   * every model regardless of whether it's priced here.
   */
  inputPer1M?: number;
  outputPer1M?: number;
}

export const MODEL_PRESETS: ModelPreset[] = [
  // Workers AI (@cf/*) bills in neurons; the values below are Cloudflare's
  // published per-1M-token list rates for each model, recorded so @cf spend is
  // NOT invisible: pricing.ts reads them, so these calls show up on /usage and
  // count against the budget guard (instead of recording as $0). The AI Gateway
  // analytics figure stays authoritative; this is the self-tracked estimate.
  {
    id: '@cf/moonshotai/kimi-k2.5',
    vendor: 'Cloudflare/Moonshot',
    label: 'Kimi K2.5 (Workers AI)',
    notes:
      '$0.60/$3.00 per 1M (neuron-billed). Dropped from prod over Workers AI concurrency limits — selectable, not the default/fallback',
    inputPer1M: 0.6,
    outputPer1M: 3.0,
  },
  {
    id: '@cf/google/gemma-4-26b-a4b-it',
    vendor: 'Cloudflare/Google',
    label: 'Gemma 4 26B (Workers AI)',
    notes: '$0.10/$0.30 per 1M (neuron-billed). Fast, no thinking; used for translate + era',
    inputPer1M: 0.1,
    outputPer1M: 0.3,
  },
  {
    id: 'openrouter/deepseek/deepseek-v4-flash',
    vendor: 'DeepSeek',
    label: 'DeepSeek V4 Flash (older)',
    notes:
      'Replaced by V4.1 Flash everywhere in the app. Kept so older notes and cost records still show a price.',
    inputPer1M: 0.14,
    outputPer1M: 0.28,
  },
  {
    id: 'openrouter/deepseek/deepseek-v4.1-flash-1017',
    vendor: 'DeepSeek',
    label: 'DeepSeek V4.1 Flash (Oct 17)',
    notes:
      'Replaced by V4.1 Flash (Dec 14) everywhere in the app. Kept so older notes and cost records still show a price.',
    inputPer1M: 0.04,
    outputPer1M: 0.3,
  },
  {
    id: 'openrouter/deepseek/deepseek-v4.1-flash-1214',
    vendor: 'DeepSeek',
    label: 'DeepSeek V4.1 Flash (Dec 14)',
    notes:
      'Newest Flash. OpenRouter catalog rate $0.02 in / $0.10 out per 1M ($0.018 cached read, Dec 2026)',
    inputPer1M: 0.02,
    outputPer1M: 0.1,
  },
  {
    id: 'openrouter/deepseek/deepseek-v4-pro',
    vendor: 'DeepSeek',
    label: 'DeepSeek V4 Pro',
    notes: 'OpenRouter catalog rate $0.89 in / $1.51 out per 1M ($0.20 cached read, Dec 2026)',
    inputPer1M: 0.89,
    outputPer1M: 1.5069,
  },
  {
    id: 'openrouter/deepseek/deepseek-v3.2-exp',
    vendor: 'DeepSeek',
    label: 'DeepSeek V3.2 Sparse',
    notes: 'Sparse attention, long context',
  },
  {
    id: 'openrouter/z-ai/glm-4.6',
    vendor: 'Zhipu',
    label: 'GLM-4.6',
    notes: '$0.60/$2.20 per 1M — frontier-ish reasoning',
    inputPer1M: 0.6,
    outputPer1M: 2.2,
  },
  {
    id: 'openrouter/anthropic/claude-sonnet-4.5',
    vendor: 'Anthropic',
    label: 'Claude Sonnet 4.5',
    notes: 'Frontier; expensive',
  },
  {
    id: 'openrouter/google/gemini-2.5-flash',
    vendor: 'Google',
    label: 'Gemini 2.5 Flash',
    notes: 'Fast, multimodal',
  },
];

// The default model + fallback for any LLM call that passes no explicit model.
// This is THE source of truth (no KV override). Marks/enrichments mostly pin
// their own model per task (ARGUMENT_FLASH_MODEL / ARGUMENT_PRO_MODEL in
// code-marks.ts), so this governs only un-pinned calls. DeepSeek because that's
// what actually runs in prod; never Kimi (dropped over Workers AI limits).
export const DEFAULT_MODEL: LLMModelId = 'openrouter/deepseek/deepseek-v4-pro';
export const DEFAULT_FALLBACK_CHAIN: LLMModelId[] = [
  'openrouter/deepseek/deepseek-v4.1-flash-1214',
];

/** Validate a string is one of the model-id shapes runLLM accepts. */
export function isLLMModelId(s: unknown): s is LLMModelId {
  if (typeof s !== 'string') return false;
  return s.startsWith('@cf/') || s.startsWith('openrouter/');
}
