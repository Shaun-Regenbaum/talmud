/** Keys never served to staging (see the value read below). */
const PRIVATE_KEY_PREFIXES = ['reports:', 'usage-backlog:', 'usage-payload:'];

/** Private service: reads saved content without exposing a write operation. */
export default {
  async fetch(request: Request, env: { TALMUD: KVNamespace; TANACH: KVNamespace }) {
    if (request.method !== 'GET') return new Response('Read only', { status: 405 });
    const url = new URL(request.url);
    const [, corpus, operation] = url.pathname.split('/');
    const cache = corpus === 'talmud' ? env.TALMUD : corpus === 'tanach' ? env.TANACH : null;
    if (!cache) return new Response('Not found', { status: 404 });
    if (operation === 'keys') {
      return Response.json(
        await cache.list({
          prefix: url.searchParams.get('prefix') ?? undefined,
          cursor: url.searchParams.get('cursor') ?? undefined,
          limit: Math.min(1000, Math.max(1, Number(url.searchParams.get('limit')) || 100)),
        }),
      );
    }
    const key = url.searchParams.get('key');
    if (operation !== 'value' || !key) return new Response('Not found', { status: 404 });
    // Reader bug reports (`reports:v1:recent`, `reports:v1:dismissed`) hold what
    // readers wrote, their country and browser. Production's are read only
    // through talmud.dev's MCP, so staging never gets them: answered as
    // missing, staging starts its own empty list instead. The two dashboard
    // caches older builds filled with reports are held back too; staging reads
    // the dashboard from production over HTTP, never from here.
    if (PRIVATE_KEY_PREFIXES.some((p) => key.startsWith(p))) {
      return new Response(null, { status: 404 });
    }
    const result = await cache.getWithMetadata(key, 'stream');
    if (result.value === null) return new Response(null, { status: 404 });
    return new Response(result.value, {
      headers: {
        'x-kv-metadata': encodeURIComponent(JSON.stringify(result.metadata)),
        'cache-control': 'no-store',
      },
    });
  },
};
