/**
 * Follow-Along Cloudflare Edge Worker (Workers AI binding).
 *
 * Exposes low-latency edge endpoints directly on Cloudflare's nearest POP (e.g. TLV):
 *   GET  /health       — confirms POP (`colo`) and health
 *   GET  /ws/nova3     — real-time WebSocket stream to `@cf/deepgram/nova-3`
 *   GET  /ws/flux      — real-time WebSocket stream to `@cf/deepgram/flux`
 *   POST /api/clef     — single-pass `@cf/cloudflare/clef-flash`, `clef-2`, or `clef-omni` (audio/text)
 */

interface Env {
  AI: {
    run: (
      model: string,
      input: Record<string, unknown>,
      options?: { websocket?: boolean },
    ) => Promise<unknown>;
  };
  EDGE_KEY?: string;
}

const ALLOWED_CLEF_MODELS = new Set([
  '@cf/cloudflare/clef-flash',
  '@cf/cloudflare/clef-2',
  '@cf/cloudflare/clef-omni',
  '@cf/cloudflare/clef',
]);

function checkAuth(request: Request, env: Env, url: URL): boolean {
  if (!env.EDGE_KEY) return true;
  const headerKey = request.headers.get('x-edge-key') ?? '';
  const queryKey = url.searchParams.get('key') ?? '';
  return headerKey === env.EDGE_KEY || queryKey === env.EDGE_KEY;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type, x-edge-key',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': 'content-type, x-edge-key',
          'access-control-allow-methods': 'GET, POST, OPTIONS',
        },
      });
    }

    const url = new URL(request.url);
    const cf = (request as Request & { cf?: { colo?: string; country?: string } }).cf;
    const colo = cf?.colo ?? 'unknown';

    if (url.pathname === '/health') {
      return json({ ok: true, colo, country: cf?.country ?? 'unknown' });
    }

    if (!checkAuth(request, env, url)) {
      return json({ error: 'Unauthorized' }, 401);
    }

    // 1. Live WebSocket proxy to @cf/deepgram/nova-3
    if (url.pathname === '/ws/nova3') {
      try {
        const sampleRate = url.searchParams.get('sample_rate') ?? '16000';
        const language = url.searchParams.get('language') ?? '';
        const encoding = url.searchParams.get('encoding') ?? 'linear16';
        const keyterm = url.searchParams.get('keyterm') ?? '';
        const params: Record<string, unknown> = {
          encoding,
          sample_rate: sampleRate,
        };
        if (url.searchParams.get('interim') !== '0') params.interim_results = 'true';
        if (language && language !== 'auto') params.language = language;
        if (keyterm) params.keyterm = keyterm;
        const resp = (await env.AI.run('@cf/deepgram/nova-3', params, {
          websocket: true,
        })) as Response;
        return resp;
      } catch (err) {
        return json({ error: err instanceof Error ? err.message : String(err), colo }, 500);
      }
    }

    // 2. Live WebSocket proxy to @cf/deepgram/flux
    if (url.pathname === '/ws/flux') {
      try {
        const sampleRate = url.searchParams.get('sample_rate') ?? '16000';
        const resp = (await env.AI.run(
          '@cf/deepgram/flux',
          { encoding: 'linear16', sample_rate: sampleRate },
          { websocket: true },
        )) as Response;
        return resp;
      } catch (err) {
        return json({ error: err instanceof Error ? err.message : String(err), colo }, 500);
      }
    }

    // 3. Direct Workers AI binding call to Clef-flash / Clef-2 / Clef-omni
    if (request.method === 'POST' && url.pathname === '/api/clef') {
      const body = (await request.json()) as {
        model?: string;
        state?: unknown;
        audio?: string[];
        questions?: Record<string, unknown>;
      };
      const model = body.model ?? '@cf/cloudflare/clef-flash';
      if (!ALLOWED_CLEF_MODELS.has(model)) {
        return json({ error: `Unsupported model: ${model}` }, 400);
      }
      const payload: Record<string, unknown> = {
        state: typeof body.state === 'string' ? body.state : JSON.stringify(body.state ?? {}),
        questions: body.questions ?? {},
      };
      if (body.audio?.length) payload.audio = body.audio;

      const t0 = Date.now();
      const result = await env.AI.run(model, payload);
      const aiMs = Date.now() - t0;
      return json({ ok: true, colo, model, aiMs, result });
    }

    return json({ error: 'Not found' }, 404);
  },
};
