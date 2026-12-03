import {
  type EnrichmentKeyDef,
  instanceIdOf,
  keyForEnrichment,
  keyForMark,
  type MarkKeyDef,
} from '@corpus/core/cache/keys';
import type { ContentLang } from '@corpus/core/cache/lang';
import { reviewDemoResult } from './shiur-demo-exclusions';

type Mark = MarkKeyDef & { anchor?: string; label?: string };
type Enrichment = EnrichmentKeyDef & { target_mark?: string; mark?: string; label?: string };
type Result = {
  parsed: unknown;
  content?: string;
  deps_resolved?: Record<string, unknown>;
  [key: string]: unknown;
};
export async function definitions(reader: Fetcher) {
  const [m, e] = await Promise.all([
    reader.fetch(new Request('https://talmud.dev/api/marks')),
    reader.fetch(new Request('https://talmud.dev/api/enrichments')),
  ]);
  if (!m.ok || !e.ok) throw Error('Definitions unavailable');
  return {
    marks: ((await m.json()) as { marks: Mark[] }).marks,
    enrichments: ((await e.json()) as { enrichments: Enrichment[] }).enrichments.map((def) => ({
      ...def,
      target_mark: def.target_mark || def.mark,
    })),
  };
}
export async function readSaved(source: Fetcher, key: string): Promise<Result | null> {
  const response = await source.fetch(
    new Request(`https://saved/talmud/value?key=${encodeURIComponent(key)}`),
  );
  if (response.status === 404) return null;
  if (!response.ok) throw Error('Saved content unavailable');
  const value = (await response.json()) as Result;
  return value && typeof value === 'object' && 'parsed' in value ? value : null;
}
export async function savedView(reader: Fetcher, source: Fetcher, page: string, lang: ContentLang) {
  const defs = await definitions(reader);
  const pieces: Record<string, unknown> = {};
  const marks = new Map<string, Result | null>();
  await Promise.all(
    defs.marks.map(async (def) => {
      const result = await readSaved(source, keyForMark(def, 'Berakhot', page, lang));
      marks.set(def.id, result);
      if (result)
        pieces[def.id] = {
          producerId: def.id,
          kind: 'mark',
          label: def.label || def.id,
          ...result,
        };
    }),
  );
  const jobs: Promise<void>[] = [];
  for (const def of defs.enrichments) {
    if (def.scope !== 'local') continue;
    const mark = defs.marks.find((m) => m.id === def.target_mark);
    const instances = mark?.anchor === 'whole-daf' ? [{ fields: {} }] : [];
    for (const input of instances) {
      jobs.push(
        (async () => {
          const iid = await instanceIdOf(input);
          const result = await readSaved(
            source,
            keyForEnrichment(def, iid, { tractate: 'Berakhot', page }, undefined, lang),
          );
          if (result)
            pieces[mark?.anchor === 'whole-daf' ? def.id : `${def.id}::${iid}`] = {
              producerId: def.id,
              kind: 'enrichment',
              label: def.label || def.id,
              instanceId: iid,
              ...reviewDemoResult(def.id, result),
            };
        })(),
      );
    }
  }
  await Promise.all(jobs);
  return {
    tractate: 'Berakhot',
    page,
    lang,
    pieces,
    complete: false,
    demoReadOnly: true,
    cached: Object.keys(pieces).length,
  };
}
export async function savedRun(
  reader: Fetcher,
  source: Fetcher,
  body: {
    mark_id?: string;
    enrichment_id?: string;
    mark_input?: unknown;
    page: string;
    lang: ContentLang;
  },
) {
  const defs = await definitions(reader);
  if (body.mark_id) {
    const def = defs.marks.find((d) => d.id === body.mark_id);
    return def ? readSaved(source, keyForMark(def, 'Berakhot', body.page, body.lang)) : null;
  }
  const def = defs.enrichments.find((d) => d.id === body.enrichment_id);
  if (!def || def.scope === 'spine') return null;
  const mark = defs.marks.find((d) => d.id === def.target_mark);
  const input = mark?.anchor === 'whole-daf' ? { fields: {} } : body.mark_input;
  if (def.scope === 'global') {
    if (!mark) return null;
    const saved = await readSaved(source, keyForMark(mark, 'Berakhot', body.page, body.lang));
    const instances = (saved?.parsed as { instances?: unknown[] } | undefined)?.instances || [];
    const requested = await instanceIdOf(input);
    const ids = await Promise.all(instances.map(instanceIdOf));
    if (!ids.includes(requested)) return null;
  }
  const result = await readSaved(
    source,
    keyForEnrichment(
      def,
      await instanceIdOf(input),
      { tractate: 'Berakhot', page: body.page },
      undefined,
      body.lang,
    ),
  );
  return result ? (reviewDemoResult(def.id, result) as Result) : null;
}
