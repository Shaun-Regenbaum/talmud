/**
 * Follow-Along Cloudflare Edge Worker (Workers AI binding + live ASR WS proxies).
 *
 * Exposes low-latency edge endpoints directly on Cloudflare's nearest POP (e.g. TLV):
 *   GET  /health            — confirms POP (`colo`) and live ASR capabilities
 *   GET  /ws/nova3          — real-time WebSocket stream to `@cf/deepgram/nova-3`
 *   GET  /ws/flux           — real-time WebSocket stream to `@cf/deepgram/flux`
 *   GET  /ws/deepgram       — real-time WebSocket proxy to Deepgram EU (`api.eu.deepgram.com`)
 *   GET  /ws/soniox         — real-time WebSocket proxy to Soniox (`stt-rt.soniox.com` / EU)
 *   GET  /api/audio-proxy   — allowlisted CORS MP3 proxy for browser AudioContext live streaming
 *   POST /api/clef          — single-pass `@cf/cloudflare/clef-flash`, `clef-2`, or `clef-omni`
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
  DEEPGRAM_API_KEY?: string;
  SONIOX_API_KEY?: string;
  SONIOX_EU_API_KEY?: string;
  SONIOX_US_API_KEY?: string;
  SONIOX_WS_URL?: string;
}

const ALLOWED_CLEF_MODELS = new Set([
  '@cf/cloudflare/clef-flash',
  '@cf/cloudflare/clef-2',
  '@cf/cloudflare/clef-omni',
  '@cf/cloudflare/clef',
]);

const ALLOWED_AUDIO_HOSTS = new Set([
  'media.ou.org',
  'download.yutorah.org',
  'media.rabbisilber.com',
  'lakewoodafyomi.appspot.com',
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
          'access-control-allow-headers': 'content-type, x-edge-key, range',
          'access-control-allow-methods': 'GET, POST, OPTIONS',
        },
      });
    }

    const url = new URL(request.url);
    const cf = (
      request as Request & { cf?: { colo?: string; country?: string; continent?: string } }
    ).cf;
    const colo = cf?.colo ?? 'unknown';
    const continent = cf?.continent ?? 'unknown';
    const preferUs = continent === 'NA' || continent === 'SA';

    const pickSoniox = (): { region: 'us' | 'eu'; wsUrl: string; apiKey: string } | null => {
      if (preferUs && env.SONIOX_US_API_KEY) {
        return {
          region: 'us',
          wsUrl: 'https://stt-rt.soniox.com/transcribe-websocket',
          apiKey: env.SONIOX_US_API_KEY,
        };
      }
      if (env.SONIOX_EU_API_KEY) {
        return {
          region: 'eu',
          wsUrl: 'https://stt-rt.eu.soniox.com/transcribe-websocket',
          apiKey: env.SONIOX_EU_API_KEY,
        };
      }
      if (env.SONIOX_US_API_KEY) {
        return {
          region: 'us',
          wsUrl: 'https://stt-rt.soniox.com/transcribe-websocket',
          apiKey: env.SONIOX_US_API_KEY,
        };
      }
      if (env.SONIOX_API_KEY) {
        const wsUrl = (
          env.SONIOX_WS_URL?.trim() || 'https://stt-rt.eu.soniox.com/transcribe-websocket'
        )
          .replace(/^wss:/, 'https:')
          .replace(/^ws:/, 'http:');
        return {
          region: wsUrl.includes('.eu.') ? 'eu' : 'us',
          wsUrl,
          apiKey: env.SONIOX_API_KEY,
        };
      }
      return null;
    };

    if (url.pathname === '/health') {
      const snx = pickSoniox();
      return json({
        ok: true,
        colo,
        country: cf?.country ?? 'unknown',
        continent,
        deepgramReady: Boolean(env.DEEPGRAM_API_KEY),
        sonioxReady: Boolean(snx),
        sonioxRegion: snx?.region ?? null,
      });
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

    // 3. Live WebSocket proxy to Deepgram Europe (`api.eu.deepgram.com`)
    if (url.pathname === '/ws/deepgram') {
      if (!env.DEEPGRAM_API_KEY) {
        return json({ error: 'DEEPGRAM_API_KEY not configured on edge worker' }, 503);
      }
      const upstream = new URL('https://api.eu.deepgram.com/v1/listen');
      upstream.searchParams.set('model', url.searchParams.get('model') ?? 'nova-3');
      upstream.searchParams.set('language', url.searchParams.get('language') ?? 'he');
      upstream.searchParams.set('encoding', 'linear16');
      upstream.searchParams.set('sample_rate', url.searchParams.get('sample_rate') ?? '16000');
      upstream.searchParams.set('channels', '1');
      upstream.searchParams.set('interim_results', 'true');
      upstream.searchParams.set('smart_format', 'true');
      upstream.searchParams.set('endpointing', '200');
      for (const kt of url.searchParams.getAll('keyterm').slice(0, 25)) {
        if (kt.trim()) upstream.searchParams.append('keyterm', kt.trim());
      }
      return fetch(upstream.toString(), {
        headers: {
          Upgrade: 'websocket',
          Authorization: `Token ${env.DEEPGRAM_API_KEY}`,
        },
      });
    }

    // 4. Geo-aware live WebSocket proxy to Soniox (NA/SA -> US endpoint, EU/IL/rest -> EU endpoint)
    if (url.pathname === '/ws/soniox') {
      const snx = pickSoniox();
      if (!snx) {
        return json({ error: 'SONIOX_API_KEY not configured on edge worker' }, 503);
      }
      return fetch(snx.wsUrl, {
        headers: {
          Upgrade: 'websocket',
          Authorization: `Bearer ${snx.apiKey}`,
        },
      });
    }

    // 5. Allowlisted CORS audio proxy for live browser AudioContext streaming
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      url.pathname === '/api/audio-proxy'
    ) {
      const targetRaw = url.searchParams.get('url') ?? '';
      let targetUrl: URL;
      try {
        targetUrl = new URL(targetRaw);
      } catch {
        return json({ error: 'Invalid audio url' }, 400);
      }
      if (targetUrl.protocol !== 'https:' || !ALLOWED_AUDIO_HOSTS.has(targetUrl.hostname)) {
        return json({ error: 'Audio host not allowlisted' }, 403);
      }
      const reqHeaders = new Headers();
      const range = request.headers.get('range');
      if (range) reqHeaders.set('range', range);
      const upstream = await fetch(targetUrl.toString(), { headers: reqHeaders });
      const resHeaders = new Headers();
      for (const h of [
        'content-type',
        'content-length',
        'content-range',
        'accept-ranges',
        'etag',
      ]) {
        const v = upstream.headers.get(h);
        if (v) resHeaders.set(h, v);
      }
      resHeaders.set('access-control-allow-origin', '*');
      resHeaders.set(
        'access-control-expose-headers',
        'content-length, content-range, accept-ranges',
      );
      resHeaders.set('cache-control', 'public, max-age=3600');
      return new Response(upstream.body, { status: upstream.status, headers: resHeaders });
    }

    // 6. Direct Workers AI binding call to Clef-flash / Clef-2 / Clef-omni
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
