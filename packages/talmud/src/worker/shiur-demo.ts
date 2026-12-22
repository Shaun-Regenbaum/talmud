/// <reference path="./shiur-demo-env.d.ts" />
import type { ContentLang } from '@corpus/core/cache/lang';
import { keyForTranslate } from './cache-keys';
import { savedRun, savedView } from './shiur-demo-cache';
import { lookupGloss } from './word-glosses';

const ALLOWED_DAF_PAGES: Record<string, Set<string>> = {
  Berakhot: new Set(['2a', '2b', '32a', '32b', '33a', '33b', '34a']),
  'Bava Batra': new Set(['173b', '174a', '174b']),
  Chagigah: new Set(['15b', '16a', '16b']),
  Kiddushin: new Set(['4a', '4b', '5a', '10b', '11a', '11b']),
  Makkot: new Set(['2a', '2b']),
  Pesachim: new Set(['9b', '10a', '10b']),
  Shabbat: new Set(['2a', '2b']),
  Yoma: new Set(['75b', '76a', '76b']),
};

const pages = ALLOWED_DAF_PAGES.Berakhot;

export function allowedDemoRead(path: string) {
  if (['/api/marks', '/api/enrichments', '/api/tractates'].includes(path)) return true;
  const match =
    /^\/api\/(daf|marks|context|commentaries|links|checks|type-profiles)\/([^/]+)\/(\d+[ab])$/.exec(
      path,
    );
  if (!match) return false;
  const tractate = decodeURIComponent(match[2]);
  const allowed = ALLOWED_DAF_PAGES[tractate];
  return Boolean(allowed?.has(match[3]));
}
function language(value: string | null | undefined): ContentLang {
  return ['en', 'he', 'fr', 'es'].includes(value || '') ? (value as ContentLang) : 'en';
}
async function limitedBody(request: Request, limit: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder().decode(all);
}
const SAMPLE_META_TAGS = [
  '<title>Follow-Along · Live Audio-to-Text for Talmud &amp; Torah</title>',
  '<meta name="description" content="Press play and watch the exact Hebrew words light up on the Vilna Talmud page, Chumash with Rashi, or auto-found source sheet — under 1 second live or 99% accurate offline.">',
  '<meta property="og:type" content="website">',
  '<meta property="og:url" content="https://sample.talmud.dev/">',
  '<meta property="og:title" content="Follow-Along — Live Audio-to-Text for Talmud &amp; Torah">',
  '<meta property="og:description" content="Press play. The exact words light up on the Vilna page as the speaker talks — 99% accurate offline with plain-English notes, or under 1 second live.">',
  '<meta property="og:image" content="https://sample.talmud.dev/og-card.png">',
  '<meta name="twitter:card" content="summary_large_image">',
  '<meta name="twitter:title" content="Follow-Along — Live Audio-to-Text for Talmud &amp; Torah">',
  '<meta name="twitter:description" content="Press play. The exact words light up on the Vilna page as the speaker talks — 99% accurate offline or under 1 second live.">',
  '<meta name="twitter:image" content="https://sample.talmud.dev/og-card.png">',
].join('');

export default {
  async fetch(request: Request, env: ShiurDemoEnv): Promise<Response> {
    const url = new URL(request.url);
    if (
      url.hostname === 'sample.talmud.dev' &&
      (url.pathname === '/' || url.pathname === '/index.html')
    ) {
      const asset = await env.ASSETS.fetch(request);
      const html = await asset.text();
      const rewritten = html
        .replace('<meta name="robots" content="noindex">', '')
        .replace(/<title>.*?<\/title>/, SAMPLE_META_TAGS);
      return new Response(rewritten, {
        status: asset.status,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        },
      });
    }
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
      if (request.method === 'POST' && url.pathname === '/api/translate') {
        const raw = await limitedBody(request, 12000);
        if (raw === null) return new Response('Too large', { status: 413 });
        let body: {
          word?: string;
          tractate?: string;
          page?: string;
          hebrewBefore?: string;
          hebrewAfter?: string;
          lang?: string;
        };
        try {
          body = JSON.parse(raw);
        } catch {
          return Response.json({ error: 'Invalid JSON' }, { status: 400 });
        }
        if (
          body.tractate !== 'Berakhot' ||
          !pages.has(body.page || '') ||
          typeof body.word !== 'string'
        )
          return Response.json({ error: 'Outside demo' }, { status: 403 });
        const word = body.word.trim(),
          lang = language(body.lang),
          before = (body.hebrewBefore || '').trim(),
          after = (body.hebrewAfter || '').trim();
        const gloss = lookupGloss(word, lang);
        if (gloss) return Response.json({ translation: gloss, cached: true });
        let hash = 5381;
        for (const ch of `${before}\u0001${after}`)
          hash = ((hash << 5) + hash + ch.charCodeAt(0)) >>> 0;
        let key = keyForTranslate(
          'Berakhot',
          body.page!,
          word,
          before || after ? `:${hash.toString(36)}` : '',
          lang,
        );
        const bytes = new TextEncoder().encode(key);
        if (bytes.length > 512) {
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          key = `translate-long:v1:${Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')}`;
        }
        const response = await env.SAVED.fetch(
          new Request(`https://saved/talmud/value?key=${encodeURIComponent(key)}`),
        );
        if (response.ok) return Response.json({ translation: await response.text(), cached: true });
        if (response.status !== 404)
          return Response.json(
            { error: 'Saved translation service unavailable.' },
            { status: 502 },
          );
        return Response.json(
          { error: 'Translation is not saved yet. New generation is disabled in this demo.' },
          { status: 404 },
        );
      }
      if (request.method === 'POST' && url.pathname === '/api/run') {
        if (Number(request.headers.get('content-length') || 0) > 32768)
          return new Response('Too large', { status: 413 });
        const raw = await limitedBody(request, 32768);
        if (raw === null) return new Response('Too large', { status: 413 });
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
