/// <reference path="./shiur-demo-env.d.ts" />
import type { ContentLang } from '@corpus/core/cache/lang';
import { savedRun, savedView } from './shiur-demo-cache';

const pages = new Set(['32a', '32b', '33a', '33b', '34a']);
export function allowedDemoRead(path: string) {
  if (['/api/marks', '/api/enrichments', '/api/tractates'].includes(path)) return true;
  const match =
    /^\/api\/(daf|marks|context|commentaries|links|checks|type-profiles)\/Berakhot\/(\d+[ab])$/.exec(
      path,
    );
  return !!match && pages.has(match[2]);
}
function language(value: string | null | undefined): ContentLang {
  return ['en', 'he', 'fr', 'es'].includes(value || '') ? (value as ContentLang) : 'en';
}
export default {
  async fetch(request: Request, env: ShiurDemoEnv): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      if (request.method === 'POST' && url.pathname === '/api/study-event')
        return new Response(null, { status: 204 });
      const view = /^\/api\/(daf-view|daf-runs)\/Berakhot\/(\d+[ab])$/.exec(url.pathname);
      if (request.method === 'GET' && view && pages.has(view[2])) {
        const result = await savedView(
          env.READER,
          env.SAVED,
          view[2],
          language(url.searchParams.get('lang')),
        );
        return Response.json(
          view[1] === 'daf-view'
            ? result
            : { tractate: 'Berakhot', page: view[2], runs: [], demoReadOnly: true },
        );
      }
      const checked =
        url.pathname === '/api/sage-graph/checked' &&
        url.searchParams.get('tractate') === 'Berakhot' &&
        pages.has(url.searchParams.get('page') || '');
      const initial =
        url.pathname === '/api/sage-graph/initial' &&
        /^Berakhot (32a|32b|33a|33b|34a)$/.test(url.searchParams.get('ref') || '');
      if (request.method === 'GET' && (allowedDemoRead(url.pathname) || checked || initial)) {
        const target = new URL(`https://talmud.dev${url.pathname}`);
        target.searchParams.set('lang', language(url.searchParams.get('lang')));
        target.searchParams.set('cached', '1');
        if (checked) {
          target.searchParams.set('tractate', 'Berakhot');
          target.searchParams.set('page', url.searchParams.get('page')!);
        }
        if (initial)
          for (const key of ['ref', 'revision', 'placement']) {
            const value = url.searchParams.get(key);
            if (value) target.searchParams.set(key, value);
          }
        const response = await env.READER.fetch(new Request(target));
        return new Response(response.body, {
          status: response.status,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }
      if (request.method === 'POST' && url.pathname === '/api/run') {
        if (Number(request.headers.get('content-length') || 0) > 32768)
          return new Response('Too large', { status: 413 });
        const raw = await request.text();
        if (raw.length > 32768) return new Response('Too large', { status: 413 });
        let body: {
          tractate?: string;
          page?: string;
          lang?: string;
          mark_id?: string;
          enrichment_id?: string;
          mark_input?: unknown;
        };
        try {
          body = JSON.parse(raw);
        } catch {
          return Response.json({ error: 'Invalid JSON' }, { status: 400 });
        }
        if (body.tractate !== 'Berakhot' || !pages.has(body.page || ''))
          return Response.json({ error: 'This demo contains one shiur.' }, { status: 403 });
        const result = await savedRun(env.READER, env.SAVED, {
          ...body,
          page: body.page!,
          lang: language(body.lang),
        });
        return result
          ? Response.json({
              status: 'ok',
              result: { ...result, parse_error: null, total_ms: 0, cache_hit: true },
            })
          : Response.json(
              { status: 'error', error: 'SAVED_CONTENT_MISSING: This note is not saved yet.' },
              { status: 404 },
            );
      }
      return Response.json(
        { error: 'Read-only shiur demo: this action is unavailable.' },
        { status: 403 },
      );
    } catch {
      return Response.json(
        { error: 'Saved content could not be read. Try again.' },
        { status: 502 },
      );
    }
  },
};
