/**
 * Hono HTTP API for Follow-Along.
 *
 * Exposes:
 * - GET  /api/health            — service status + configured backends
 * - GET  /api/corpus            — list the 21 benchmark shiurim metadata
 * - POST /api/sources/load      — load plain text, Sefaria refs, or Sefaria sheet into indexed documents
 * - POST /api/sources/discover  — search-first source discovery over Sefaria from a transcript
 * - POST /api/async/align       — run the async alignment pipeline (given sources OR search-first)
 */

import { Hono } from 'hono';
import { z } from 'zod';
import { type AsyncPipelineEnv, runAsyncAlignment } from '../align/pipeline.ts';
import { BENCHMARK_CORPUS } from '../bench/corpus.ts';
import { loadPlainText } from '../loaders/plain.ts';
import { loadSefariaRefs, loadSefariaSheet } from '../loaders/sefaria.ts';
import { discoverSefariaSources } from '../loaders/sefaria-search.ts';
import { buildSourceIndex } from '../text/chunk.ts';
import type { SourceDocument } from '../types.ts';

const plainTextSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(1),
  language: z.string().optional(),
  text: z.string().min(1),
  altText: z.string().optional(),
  sourceRef: z.string().optional(),
});

const loadSourcesSchema = z.object({
  plainTexts: z.array(plainTextSchema).optional(),
  sefariaRefs: z.array(z.string().min(1)).optional(),
  sefariaSheetId: z.union([z.string(), z.number()]).optional(),
  includeRashi: z.boolean().optional(),
  includeTosafot: z.boolean().optional(),
});

const discoverSchema = z.object({
  transcriptText: z.string().min(1),
  maxQueries: z.number().int().min(1).max(20).optional(),
  maxDocs: z.number().int().min(1).max(10).optional(),
  includeRashi: z.boolean().optional(),
});

const transcriptWordSchema = z.object({
  text: z.string(),
  start: z.number(),
  end: z.number(),
  speaker: z.string().optional(),
  confidence: z.number().optional(),
});

const alignRequestSchema = z.object({
  plainTexts: z.array(plainTextSchema).optional(),
  sefariaRefs: z.array(z.string().min(1)).optional(),
  sefariaSheetId: z.union([z.string(), z.number()]).optional(),
  includeRashi: z.boolean().optional(),
  includeTosafot: z.boolean().optional(),
  discoverFromSefaria: z.boolean().optional(),
  maxDiscoveredDocs: z.number().int().min(1).max(8).optional(),
  soferId: z.string().optional(),
  audioUrl: z.string().optional(),
  transcript: z
    .object({
      text: z.string(),
      words: z.array(transcriptWordSchema),
      duration: z.number().optional(),
      language: z.string().optional(),
      provider: z
        .enum(['sofer', 'gemini-transcribe-1', 'gemini-transcribe-live-1', 'custom'])
        .default('custom'),
    })
    .optional(),
  matcher: z
    .enum(['jev', 'clef-2', 'clef-flash', 'gemini-decision-2', 'gemini-flash-lite', 'frontier'])
    .default('jev'),
  cleanTranscript: z.boolean().optional(),
  smartNotes: z.boolean().optional(),
  geminiMode: z.enum(['batch', 'per-clause']).optional(),
  batchSize: z.number().int().min(1).max(60).optional(),
  maxClauses: z.number().int().min(1).max(1000).optional(),
});

export function createFollowAlongApp(options?: { fetchImpl?: typeof fetch }) {
  const app = new Hono<{ Bindings: AsyncPipelineEnv }>();
  const fetchImpl = options?.fetchImpl ?? fetch;

  app.get('/api/health', (c) => {
    const env = c.env ?? {};
    return c.json({
      ok: true,
      service: 'follow-along',
      backends: {
        jev: Boolean(env.TYPESAFE_API_KEY),
        gemini: Boolean(env.GEMINI_API_KEY),
        frontier: Boolean(env.OPENROUTER_API_KEY),
        sofer: Boolean(env.SOFER_API_KEY),
      },
    });
  });

  app.get('/api/corpus', (c) => {
    return c.json({ count: BENCHMARK_CORPUS.length, items: BENCHMARK_CORPUS });
  });

  app.post('/api/sources/load', async (c) => {
    const parsed = loadSourcesSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid source load request', issues: parsed.error.issues }, 400);
    }
    const body = parsed.data;
    const docs: SourceDocument[] = [];
    for (const pt of body.plainTexts ?? []) docs.push(loadPlainText(pt));
    if (body.sefariaRefs?.length) {
      docs.push(
        ...(await loadSefariaRefs(body.sefariaRefs, {
          includeRashi: body.includeRashi,
          includeTosafot: body.includeTosafot,
          fetchImpl,
        })),
      );
    }
    if (body.sefariaSheetId !== undefined) {
      docs.push(await loadSefariaSheet(body.sefariaSheetId, { fetchImpl }));
    }
    if (docs.length === 0) {
      return c.json({ error: 'No sources specified' }, 400);
    }
    const index = buildSourceIndex(docs);
    return c.json({
      documents: docs,
      segmentCount: index.segments.length,
      phraseCount: index.phraseById.size,
      biasTermCount: index.biasTerms.length,
      biasTermsPreview: index.biasTerms.slice(0, 40),
    });
  });

  app.post('/api/sources/discover', async (c) => {
    const parsed = discoverSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid discovery request', issues: parsed.error.issues }, 400);
    }
    const result = await discoverSefariaSources(parsed.data.transcriptText, {
      maxQueries: parsed.data.maxQueries,
      maxDocs: parsed.data.maxDocs,
      includeRashi: parsed.data.includeRashi,
      fetchImpl,
    });
    return c.json(result);
  });

  app.post('/api/async/align', async (c) => {
    const parsed = alignRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid alignment request', issues: parsed.error.issues }, 400);
    }
    try {
      const output = await runAsyncAlignment(c.env ?? {}, {
        ...parsed.data,
        fetchImpl,
      });
      return c.json(output);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return c.json({ error: message }, 400);
    }
  });

  return app;
}

export default createFollowAlongApp();
