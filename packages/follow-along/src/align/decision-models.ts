/**
 * Unified System One (non-autoregressive decision model) adapters.
 *
 * All three providers share the exact same closed-space typed-question paradigm
 * (`choice`, `noul`, `score`) with calibrated probabilities and zero output tokens:
 *
 *   1. TypeSafe Jev          (`jev-latest`)             — via @corpus/core/llm/jev
 *   2. Cloudflare Workers AI (`@cf/cloudflare/clef-2`,
 *                             `@cf/cloudflare/clef-flash`,
 *                             `@cf/cloudflare/clef-omni`,
 *                             `@cf/cloudflare/clef`)     — via env.AI or CF REST API
 *   3. Google Decisions API  (`gemini-decision-2`,
 *                             `gemini-decision-1`)       — via Vertex / AI Studio Decisions API
 */

import {
  type JevAnswer,
  type JevAnswers,
  type JevCallOptions,
  type JevQuestion,
  type JevResult,
  runJev,
} from '@corpus/core/llm/jev';
import type { LLMEnv } from '@corpus/core/llm/llm';

export type DecisionRunner = <Q extends Record<string, JevQuestion>>(
  env: DecisionEnv,
  opts: JevCallOptions<Q>,
) => Promise<JevResult<Q>>;

export interface DecisionEnv extends LLMEnv {
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_EDGE_URL?: string;
  CLOUDFLARE_EDGE_KEY?: string;
  GEMINI_API_KEY?: string;
  GOOGLE_CLOUD_PROJECT?: string;
  GOOGLE_ACCESS_TOKEN?: string;
}

export type CloudflareClefModel =
  | '@cf/cloudflare/clef-2'
  | '@cf/cloudflare/clef-flash'
  | '@cf/cloudflare/clef-omni'
  | '@cf/cloudflare/clef';

export type GeminiDecisionModel = 'gemini-decision-2' | 'gemini-decision-1';

/** Approximate USD per 1M input tokens (output tokens are $0 for all System One models). */
export function decisionInputUsdPer1M(
  provider: 'jev' | 'clef-2' | 'clef-flash' | 'gemini-decision-2',
): number {
  switch (provider) {
    case 'jev':
      return 0.042;
    case 'clef-flash':
      return 0.03;
    case 'clef-2':
      return 0.08;
    case 'gemini-decision-2':
      return 0.1;
  }
}

function normalizeAnswers<Q extends Record<string, JevQuestion>>(
  rawAnswers: Record<string, unknown>,
  questions: Q,
): JevAnswers<Q> {
  const out: Record<string, JevAnswer> = {};
  for (const [id, q] of Object.entries(questions)) {
    const a = rawAnswers[id] as Record<string, unknown> | undefined;
    if (!a || typeof a !== 'object') {
      throw new Error(`Decision model missing answer for question "${id}"`);
    }
    if (q.type === 'choice') {
      const probs = (a.probabilities ?? {}) as Record<string, number>;
      const choiceVal = String(a.choice ?? '');
      out[id] = {
        type: 'choice',
        choice: choiceVal,
        probabilities: probs,
        confidence: typeof a.confidence === 'number' ? a.confidence : (probs[choiceVal] ?? 0),
      };
    } else if (q.type === 'noul') {
      out[id] = {
        type: 'noul',
        noul: typeof a.noul === 'number' ? a.noul : 0,
      };
    } else {
      out[id] = {
        type: 'score',
        score: typeof a.score === 'number' ? a.score : 0,
        legend: (a.legend ?? {}) as Record<string, string>,
        probabilities: (a.probabilities ?? {}) as Record<string, number>,
        confidence: typeof a.confidence === 'number' ? a.confidence : 0,
      };
    }
  }
  return out as JevAnswers<Q>;
}

/**
 * Call Cloudflare Workers AI Clef (`@cf/cloudflare/clef-2`, `clef-flash`, `clef-omni`, `clef`).
 * Uses the Workers `env.AI` binding when available, or falls back to the Cloudflare REST API
 * using `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN`.
 */
export function createCloudflareClefRunner(
  model: CloudflareClefModel = '@cf/cloudflare/clef-2',
  fetchImpl: typeof fetch = fetch,
): DecisionRunner {
  return async <Q extends Record<string, JevQuestion>>(
    env: DecisionEnv,
    opts: JevCallOptions<Q>,
  ): Promise<JevResult<Q>> => {
    const t0 = Date.now();
    // Cloudflare Clef accepts the exact `state` + `questions` (`choice`/`noul`/`score`) body.
    const payload = {
      state: typeof opts.state === 'string' ? opts.state : JSON.stringify(opts.state),
      questions: opts.questions,
    };

    let resultObj: {
      model?: string;
      answers?: Record<string, unknown>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };

    if (env.AI && typeof env.AI.run === 'function') {
      const raw = (await (env.AI.run as (m: string, input: unknown) => Promise<unknown>)(
        model,
        payload,
      )) as typeof resultObj;
      resultObj = raw;
    } else {
      const accountId = env.CLOUDFLARE_ACCOUNT_ID;
      const token = env.CLOUDFLARE_API_TOKEN;
      if (!accountId || !token) {
        throw new Error(
          'Cloudflare Clef requires either an env.AI binding or CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN',
        );
      }
      const res = await fetchImpl(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Cloudflare ${model} HTTP ${res.status}: ${text.slice(0, 400)}`);
      }
      const envelope = (await res.json()) as {
        success?: boolean;
        result?: typeof resultObj;
        errors?: unknown[];
      };
      if (!envelope.success || !envelope.result) {
        throw new Error(
          `Cloudflare ${model} error: ${JSON.stringify(envelope.errors ?? envelope).slice(0, 400)}`,
        );
      }
      resultObj = envelope.result;
    }

    const elapsed_ms = Date.now() - t0;
    return {
      answers: normalizeAnswers(resultObj.answers ?? {}, opts.questions),
      model: resultObj.model ?? model,
      usage: {
        input_tokens: resultObj.usage?.input_tokens ?? 0,
        output_tokens: resultObj.usage?.output_tokens ?? 0,
      },
      elapsed_ms,
      transport: 'typesafe',
    };
  };
}

/**
 * Call Google's Gemini Decisions API (`gemini-decision-2` / `gemini-decision-1`).
 * Supports either Vertex AI (`GOOGLE_CLOUD_PROJECT` + `GOOGLE_ACCESS_TOKEN`) or
 * Google AI Studio (`GEMINI_API_KEY`).
 */
export function createGeminiDecisionRunner(
  model: GeminiDecisionModel = 'gemini-decision-2',
  fetchImpl: typeof fetch = fetch,
): DecisionRunner {
  return async <Q extends Record<string, JevQuestion>>(
    env: DecisionEnv,
    opts: JevCallOptions<Q>,
  ): Promise<JevResult<Q>> => {
    const t0 = Date.now();
    const input = typeof opts.state === 'string' ? opts.state : JSON.stringify(opts.state);
    // Gemini Decisions API noul questions do not accept a `criteria` object; fold into instructions.
    const geminiQuestions: Record<string, unknown> = {};
    for (const [k, q] of Object.entries(opts.questions)) {
      if (q.type === 'noul') {
        const extra = q.criteria
          ? ` (true: ${String(q.criteria.true ?? '')}; false: ${String(q.criteria.false ?? '')})`
          : '';
        geminiQuestions[k] = {
          type: 'noul',
          instructions:
            (typeof q.instructions === 'string' ? q.instructions : JSON.stringify(q.instructions)) +
            extra,
        };
      } else {
        geminiQuestions[k] = q;
      }
    }
    const body = JSON.stringify({
      model,
      input,
      questions: geminiQuestions,
    });

    let url: string;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (env.GOOGLE_CLOUD_PROJECT && env.GOOGLE_ACCESS_TOKEN) {
      url = `https://aiplatform.googleapis.com/v1beta1/projects/${encodeURIComponent(env.GOOGLE_CLOUD_PROJECT)}/locations/global/decisions`;
      headers.Authorization = `Bearer ${env.GOOGLE_ACCESS_TOKEN}`;
    } else if (env.GEMINI_API_KEY) {
      url = `https://generativelanguage.googleapis.com/v1beta/decisions?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
    } else {
      throw new Error(
        'Gemini Decisions API requires GEMINI_API_KEY or GOOGLE_CLOUD_PROJECT + GOOGLE_ACCESS_TOKEN',
      );
    }

    const res = await fetchImpl(url, { method: 'POST', headers, body });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Gemini Decisions (${model}) HTTP ${res.status}: ${text.slice(0, 400)}`);
    }

    const data = (await res.json()) as {
      model?: string;
      answers?: Record<string, unknown>;
      usage?: { total_input_tokens?: number; input_tokens?: number; inputTokens?: number };
    };
    const elapsed_ms = Date.now() - t0;
    return {
      answers: normalizeAnswers(data.answers ?? {}, opts.questions),
      model: data.model ?? model,
      usage: {
        input_tokens:
          data.usage?.total_input_tokens ??
          data.usage?.input_tokens ??
          data.usage?.inputTokens ??
          0,
        output_tokens: 0,
      },
      elapsed_ms,
      transport: 'typesafe',
    };
  };
}

/**
 * Call Cloudflare Clef through our deployed Edge Worker (`env.AI` binding),
 * avoiding the public REST API hop (~200ms total from Tel Aviv POP).
 */
export function createEdgeClefRunner(
  model: CloudflareClefModel = '@cf/cloudflare/clef-2',
  fetchImpl: typeof fetch = fetch,
): DecisionRunner {
  return async <Q extends Record<string, JevQuestion>>(
    env: DecisionEnv,
    opts: JevCallOptions<Q>,
  ): Promise<JevResult<Q>> => {
    const edgeUrl = env.CLOUDFLARE_EDGE_URL?.replace(/\/$/, '');
    if (!edgeUrl) {
      throw new Error('CLOUDFLARE_EDGE_URL is required for edge Clef runner');
    }
    const t0 = Date.now();
    const res = await fetchImpl(`${edgeUrl}/api/clef`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.CLOUDFLARE_EDGE_KEY ? { 'x-edge-key': env.CLOUDFLARE_EDGE_KEY } : {}),
      },
      body: JSON.stringify({
        model,
        state: typeof opts.state === 'string' ? opts.state : JSON.stringify(opts.state),
        questions: opts.questions,
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Edge ${model} HTTP ${res.status}: ${text.slice(0, 300)}`);
    }
    const data = (await res.json()) as {
      aiMs?: number;
      result?: {
        model?: string;
        answers?: Record<string, unknown>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
    };
    const resultObj = data.result ?? {};
    const elapsed_ms = Date.now() - t0;
    return {
      answers: normalizeAnswers(resultObj.answers ?? {}, opts.questions),
      model: resultObj.model ?? model,
      usage: {
        input_tokens: resultObj.usage?.input_tokens ?? 0,
        output_tokens: resultObj.usage?.output_tokens ?? 0,
      },
      elapsed_ms,
      transport: 'typesafe',
    };
  };
}

/** Resolve the System One runner for a named decision backend. */
export function resolveDecisionRunner(
  backend:
    | 'jev'
    | 'clef-2'
    | 'clef-flash'
    | 'edge-clef-2'
    | 'edge-clef-flash'
    | 'gemini-decision-2',
  fetchImpl: typeof fetch = fetch,
): DecisionRunner {
  switch (backend) {
    case 'jev':
      return runJev;
    case 'clef-2':
      return createCloudflareClefRunner('@cf/cloudflare/clef-2', fetchImpl);
    case 'clef-flash':
      return createCloudflareClefRunner('@cf/cloudflare/clef-flash', fetchImpl);
    case 'edge-clef-2':
      return createEdgeClefRunner('@cf/cloudflare/clef-2', fetchImpl);
    case 'edge-clef-flash':
      return createEdgeClefRunner('@cf/cloudflare/clef-flash', fetchImpl);
    case 'gemini-decision-2':
      return createGeminiDecisionRunner('gemini-decision-2', fetchImpl);
  }
}
