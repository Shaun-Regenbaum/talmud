import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import {
  parseYerushalmiAddress,
  YERUSHALMI_BOOK,
  YERUSHALMI_VERSIONS,
  type YerushalmiAddress,
  type YerushalmiCatalog,
  type YerushalmiPage,
  yerushalmiInRange,
  yerushalmiNeighbors,
  yerushalmiRef,
} from '../lib/yerushalmi';
import type { Bindings } from './types';

const SHAPE_URL = 'https://www.sefaria.org/api/shape/Jerusalem_Talmud_Berakhot';
const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 12_000;
const positive = z.number().int().positive().max(10_000);
const shapeSchema = z
  .array(
    z.object({
      title: z.literal(YERUSHALMI_BOOK),
      book: z.literal(YERUSHALMI_BOOK),
      heTitle: z.string().min(1),
      length: positive,
      chapters: z.array(z.array(positive).min(1).max(200)).min(1).max(100),
    }),
  )
  .length(1);
const versionSchema = z.object({
  versionTitle: z.string(),
  versionSource: z.string().url(),
  license: z.string().min(1),
  language: z.string(),
  actualLanguage: z.string(),
});
const textSchema = z.object({
  ref: z.string(),
  heRef: z.string().min(1),
  book: z.literal(YERUSHALMI_BOOK),
  textDepth: z.literal(3),
  sectionNames: z.tuple([z.literal('Chapter'), z.literal('Halakhah'), z.literal('Segment')]),
  sections: z.tuple([positive, positive]),
  toSections: z.tuple([positive, positive]),
  isSpanning: z.literal(false),
  he: z.array(z.string()).max(10_000),
  text: z.array(z.string()).max(10_000),
  heVersionTitle: z.literal(YERUSHALMI_VERSIONS.he),
  versionTitle: z.literal(YERUSHALMI_VERSIONS.en),
  heVersionSource: z.string().url(),
  versionSource: z.string().url(),
  heLicense: z.string().min(1),
  license: z.string().min(1),
  versions: z.array(versionSchema),
});

export class YerushalmiSourceError extends Error {
  constructor(public readonly code: 'source_unavailable' | 'invalid_source' | 'source_timeout') {
    super(code);
  }
}

export function parseYerushalmiCatalog(raw: unknown): YerushalmiCatalog {
  const parsed = shapeSchema.safeParse(raw);
  if (!parsed.success) throw new YerushalmiSourceError('invalid_source');
  const shape = parsed.data[0];
  if (shape.length !== shape.chapters.length) throw new YerushalmiSourceError('invalid_source');
  return {
    tractate: 'Berakhot',
    heTitle: shape.heTitle,
    chapters: shape.chapters.map((c) => c.length),
    segmentCounts: shape.chapters,
  };
}

export function parseYerushalmiPage(
  raw: unknown,
  catalog: YerushalmiCatalog,
  address: YerushalmiAddress,
): YerushalmiPage {
  const parsed = textSchema.safeParse(raw);
  if (!parsed.success) throw new YerushalmiSourceError('invalid_source');
  const data = parsed.data;
  if (
    data.ref !== yerushalmiRef(address) ||
    data.sections[0] !== address.chapter ||
    data.sections[1] !== address.halakhah ||
    data.toSections[0] !== address.chapter ||
    data.toSections[1] !== address.halakhah
  ) {
    throw new YerushalmiSourceError('invalid_source');
  }
  for (const lang of ['he', 'en'] as const) {
    const version = data.versions.find((v) => v.versionTitle === YERUSHALMI_VERSIONS[lang]);
    if (
      !version ||
      version.language !== lang ||
      version.actualLanguage !== lang ||
      version.versionSource !== (lang === 'he' ? data.heVersionSource : data.versionSource) ||
      version.license !== (lang === 'he' ? data.heLicense : data.license)
    ) {
      throw new YerushalmiSourceError('invalid_source');
    }
  }
  // Reject absent or mismatched editions rather than shifting segment numbers or substituting text.
  if (!data.he.some((s) => s.trim()) || !data.text.some((s) => s.trim())) {
    throw new YerushalmiSourceError('source_unavailable');
  }
  const expectedSegments = catalog.segmentCounts[address.chapter - 1]?.[address.halakhah - 1];
  if (data.he.length !== expectedSegments || data.text.length !== expectedSegments) {
    throw new YerushalmiSourceError('invalid_source');
  }
  return {
    ref: data.ref,
    heRef: data.heRef,
    ...address,
    segments: data.he.map((he, i) => ({
      ref: yerushalmiRef(address, i + 1),
      he,
      en: data.text[i],
    })),
    ...yerushalmiNeighbors(catalog, address),
    versions: {
      he: { title: data.heVersionTitle, license: data.heLicense, source: data.heVersionSource },
      en: { title: data.versionTitle, license: data.license, source: data.versionSource },
    },
  };
}

/** Legacy vhe/ven parameters verified against Sefaria; v3's version syntax differs. */
export function yerushalmiSourceUrl(address: YerushalmiAddress): string {
  const url = new URL(
    `https://www.sefaria.org/api/texts/${encodeURIComponent(yerushalmiRef(address))}`,
  );
  url.search = new URLSearchParams({
    context: '0',
    commentary: '0',
    vhe: YERUSHALMI_VERSIONS.he,
    ven: YERUSHALMI_VERSIONS.en,
  }).toString();
  return url.toString();
}

async function fetchSource(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: 'manual' });
    if (!response.ok || !response.body) {
      console.warn(
        JSON.stringify({ event: 'yerushalmi_source_http_error', status: response.status }),
      );
      await response.body?.cancel();
      throw new YerushalmiSourceError('source_unavailable');
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let bytes = 0;
    let text = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_BYTES) {
          await reader.cancel();
          throw new YerushalmiSourceError('invalid_source');
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new YerushalmiSourceError('invalid_source');
    }
  } catch (error) {
    if (controller.signal.aborted) throw new YerushalmiSourceError('source_timeout');
    if (error instanceof YerushalmiSourceError) throw error;
    console.warn(
      JSON.stringify({
        event: 'yerushalmi_source_fetch_error',
        name: error instanceof Error ? error.name : 'unknown',
        message: error instanceof Error ? error.message.slice(0, 300) : 'Unknown fetch error',
      }),
    );
    throw new YerushalmiSourceError('source_unavailable');
  } finally {
    clearTimeout(timer);
  }
}

/** Mount at /api/yerushalmi. No KV, producer, queue, or generation dependencies. */
export const yerushalmiRoutes = new Hono<{ Bindings: Pick<Bindings, 'APP_ENV'> }>();
const requirePilotEnvironment: MiddlewareHandler<{ Bindings: Pick<Bindings, 'APP_ENV'> }> = async (
  c,
  next,
) => {
  c.header('Cache-Control', 'no-store');
  // Internal MCP requests can use localhost even on production. Trust only the binding.
  if (c.env.APP_ENV !== 'staging' && c.env.APP_ENV !== 'local') {
    return c.json({ error: 'not_found' }, 404);
  }
  await next();
};
yerushalmiRoutes.onError((error, c) => {
  const code = error instanceof YerushalmiSourceError ? error.code : 'source_unavailable';
  return c.json(
    { error: code },
    code === 'source_timeout' ? 504 : code === 'invalid_source' ? 502 : 503,
  );
});
yerushalmiRoutes.use('/catalog', requirePilotEnvironment);
yerushalmiRoutes.use('/:tractate/:chapter/:halakhah', requirePilotEnvironment);
yerushalmiRoutes.get('/catalog', async (c) => {
  const catalog = parseYerushalmiCatalog(await fetchSource(SHAPE_URL));
  c.header('Cache-Control', 'private, max-age=300');
  return c.json(catalog);
});
yerushalmiRoutes.get('/:tractate/:chapter/:halakhah', async (c) => {
  if (c.req.param('tractate') !== 'Berakhot') return c.json({ error: 'not_found' }, 404);
  const address = parseYerushalmiAddress(c.req.param('chapter'), c.req.param('halakhah'));
  if (!address) return c.json({ error: 'invalid_address' }, 400);
  const catalog = parseYerushalmiCatalog(await fetchSource(SHAPE_URL));
  if (!yerushalmiInRange(catalog, address)) return c.json({ error: 'out_of_range' }, 404);
  const page = parseYerushalmiPage(
    await fetchSource(yerushalmiSourceUrl(address)),
    catalog,
    address,
  );
  c.header('Cache-Control', 'private, max-age=300');
  return c.json(page);
});
