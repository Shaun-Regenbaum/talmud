import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SageNetwork } from '../src/lib/sage-graph/network';
import type { SageOverview } from '../src/lib/sage-graph/overview';
import { sageGraph } from '../src/worker/sage-graph';
import fixture from './fixtures/sage-links-abaye-real.json';
import maybeFixture from './fixtures/sage-maybe-assi-real.json';
import storeFixture from './fixtures/source-reading-stores.json';

function database() {
  const db = new DatabaseSync(':memory:');
  const migrations = join(__dirname, '../migrations-sage-graph');
  for (const name of readdirSync(migrations).sort())
    db.exec(readFileSync(join(migrations, name), 'utf8'));
  return db;
}

function publish(db: DatabaseSync, name?: 'bavli' | 'other') {
  const id = name ? `source-readings-${name}-route-test` : 'sage-graph-route-test';
  const manifest = {
    storageFormat: 'shared-v1',
    ...(name ? { sourceReadingStore: { ...storeFixture.storeBlock, name } } : {}),
  };
  db.prepare("INSERT INTO sage_graph_revisions(id,manifest_json,state) VALUES (?,?,'loading')").run(
    id,
    JSON.stringify(manifest),
  );
  // Project the captured Abaye links into the columns this query reads. No invented links.
  if (name === 'bavli') {
    for (const [i, row] of fixture.rows.entries()) {
      const payload = JSON.stringify(row);
      const hash = createHash('sha256').update(payload).digest('hex');
      const record = `machine_verified_edge:${i}`;
      const version = db
        .prepare(
          `INSERT INTO sage_graph_record_versions
           (version_sha256,record_id,kind,ref,subject_id,object_id,authority,payload_sha256,payload_json)
           VALUES (?,?,'machine_verified_edge',?,?,?,'screening',?,?)`,
        )
        .run(`${hash}/${i}`, record, row.ref, row.s, row.o, hash, payload);
      db.prepare(
        'INSERT INTO sage_graph_revision_members(revision_id,record_id,version_id) VALUES (?,?,?)',
      ).run(id, record, version.lastInsertRowid);
    }
  }
  db.prepare("UPDATE sage_graph_revisions SET state='verified' WHERE id=?").run(id);
}

interface Statement {
  bind: (...values: string[]) => Statement;
  first: () => Promise<unknown>;
  all: () => Promise<{ results: unknown[] }>;
}

// Execute the route's SQL in SQLite; only the D1 call interface is adapted.
function binding(db: DatabaseSync) {
  // SQLite treats ?1 and ?2 as named bindings; D1 accepts their values by position.
  const numbered = (values: string[]) =>
    Object.fromEntries(values.map((value, index) => [String(index + 1), value]));
  const statement = (sql: string, values: string[] = []): Statement => ({
    bind: (...v) => statement(sql, v),
    first: async () => {
      const query = db.prepare(sql);
      return (/\?\d+/.test(sql) ? query.get(numbered(values)) : query.get(...values)) ?? null;
    },
    all: async () => {
      const query = db.prepare(sql);
      return { results: /\?\d+/.test(sql) ? query.all(numbered(values)) : query.all(...values) };
    },
  });
  return {
    prepare: (sql: string) => statement(sql),
    batch: (statements: Statement[]) => Promise.all(statements.map((s) => s.all())),
  };
}

let graph: DatabaseSync, bavli: DatabaseSync, other: DatabaseSync;
let env: Record<string, unknown>;
let kept: Map<string, Response>;
beforeEach(() => {
  graph = database();
  bavli = database();
  other = database();
  publish(graph);
  publish(bavli, 'bavli');
  publish(other, 'other');
  env = {
    SAGE_GRAPH_DB: binding(graph),
    SOURCE_READINGS_BAVLI_DB: binding(bavli),
    SOURCE_READINGS_OTHER_DB: binding(other),
  };
  // Keep actual route responses so a bad cache write affects the next request.
  kept = new Map();
  vi.stubGlobal('caches', {
    default: {
      match: async (key: Request) => kept.get(key.url)?.clone(),
      put: async (key: Request, response: Response) => {
        kept.set(key.url, response.clone());
      },
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const db of [graph, bavli, other]) db.close();
});

async function get(path: string) {
  const pending: Promise<unknown>[] = [];
  const response = await sageGraph.request(path, {}, env, {
    waitUntil: (promise) => pending.push(promise),
    passThroughOnException() {},
    props: {},
  });
  await Promise.all(pending);
  return response;
}

it('keeps every Abaye-to-Rava relation and its own passage count', async () => {
  const response = await get('/network');
  expect(response.status).toBe(200);
  const network = (await response.json()) as SageNetwork;
  const relations = Object.fromEntries(
    network.edges
      .filter(
        ([a, b, layer]) =>
          layer === 'crosschecked' &&
          network.nodes[a].id === 'abaye' &&
          network.nodes[b].id === 'rava',
      )
      .map(([, , , kind, weight]) => [kind, weight]),
  );
  expect(relations).toEqual({
    acts_on: 1,
    answers: 5,
    asks: 12,
    opposes: 10,
    responds_to_teaching: 6,
    speaks_to: 1,
    supports: 1,
  });
});

for (const route of ['network', 'overview']) {
  for (const store of ['bavli', 'other'] as const) {
    it(`does not cache /${route} when the ${store} edge read fails, then retries`, async () => {
      const db = store === 'bavli' ? bavli : other;
      const view = db
        .prepare("SELECT sql FROM sqlite_master WHERE name='sage_graph_all_records'")
        .get()!.sql as string;
      // Revision lookups still work. Only the edge read fails, including after another store succeeds.
      db.exec('DROP VIEW sage_graph_all_records');
      const failed = await get(`/${route}`);
      expect(failed.status).toBe(503);
      expect(failed.headers.get('cache-control')).toBe('no-store');
      expect(await failed.json()).toEqual({ error: 'Source reading store is unavailable' });
      expect(kept.size).toBe(0);

      db.exec(view);
      const recovered = await get(`/${route}`);
      expect(recovered.status).toBe(200);
      expect(recovered.headers.get(`x-${route}-cache`)).toBe('miss');
      const body = await recovered.json();
      expect(
        route === 'network'
          ? (body as SageNetwork).stats.edgesByLayer.crosschecked
          : (body as SageOverview).stats.connectionsConfirmed,
      ).toBeGreaterThan(0);
      // /network also keeps its last build under one fixed key, answered before any lookup.
      expect(kept.size).toBe(route === 'network' ? 2 : 1);
      expect([...kept.values()][0].headers.get('cache-control')).toBe('public, max-age=86400');

      const cached = await get(`/${route}`);
      expect(cached.headers.get(`x-${route}-cache`)).toBe(route === 'network' ? 'latest' : 'hit');
      expect(await cached.json()).toEqual(body);
    });
  }
}

for (const [route, field] of [
  ['sage-links', 'links'],
  ['sage-maybe', 'maybe'],
] as const) {
  for (const store of ['bavli', 'other'] as const) {
    for (const requested of ['', 'missing']) {
      it(`preserves the 404 for /${route} with ${store}Revision=${requested}`, async () => {
        const response = await get(`/${route}/abaye?${store}Revision=${requested}`);
        expect(response.status).toBe(404);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.json()).toEqual({
          error: requested
            ? 'No verified source reading revision was found'
            : 'Name a source reading revision',
        });
        expect(kept.size).toBe(0);
      });
    }

    for (const pinned of [false, true]) {
      it(`returns 503 when /${route} cannot resolve ${store}, pinned=${pinned}`, async () => {
        const db = store === 'bavli' ? bavli : other;
        db.exec('ALTER TABLE sage_graph_revisions RENAME TO unavailable_revisions');
        const query = pinned ? `?${store}Revision=source-readings-${store}-route-test` : '';
        const failed = await get(`/${route}/abaye${query}`);
        expect(failed.status).toBe(503);
        expect(failed.headers.get('cache-control')).toBe('no-store');
        expect(await failed.json()).toEqual({ error: 'Source reading store is unavailable' });
        expect(kept.size).toBe(0);

        db.exec('ALTER TABLE unavailable_revisions RENAME TO sage_graph_revisions');
        const recovered = await get(`/${route}/abaye${query}`);
        expect(recovered.status).toBe(200);
        expect(Array.isArray(((await recovered.json()) as Record<string, unknown>)[field])).toBe(
          true,
        );
        expect(kept.size).toBe(1);
      });
    }

    it(`rejects an unusable ${store} revision before reading the /${route} cache`, async () => {
      const db = store === 'bavli' ? bavli : other;
      const path = `/${route}/abaye`;
      // The old route could reuse this answer after silently dropping the unavailable store.
      expect((await get(`${path}?${store}Revision=none`)).status).toBe(200);
      expect(kept.size).toBe(1);
      db.exec(`INSERT INTO sage_graph_revisions(id, manifest_json, state, created_at)
        SELECT id || '-unusable', json_remove(manifest_json, '$.sourceReadingStore.name'),
          'verified', datetime('now', '+1 day') FROM sage_graph_revisions`);
      const response = await get(path);
      expect(response.status).toBe(503);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({ error: 'Source reading store is unavailable' });
      expect(kept.size).toBe(1);
    });
  }

  it(`keeps a successful empty /${route} response when both stores are explicitly skipped`, async () => {
    const response = await get(`/${route}/abaye?bavliRevision=none&otherRevision=none`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      slug: 'abaye',
      [field]: [],
      ...(route === 'sage-maybe' ? { truncated: false } : {}),
    });
  });
}

it('serves the captured ten name cases with all 37 placement records and checked refs', async () => {
  const id = 'source-readings-bavli-assi-capture';
  bavli
    .prepare(
      "INSERT INTO sage_graph_revisions(id,manifest_json,state) SELECT ?,manifest_json,'loading' FROM sage_graph_revisions LIMIT 1",
    )
    .run(id);
  for (const row of [
    ...maybeFixture.placements,
    ...maybeFixture.people,
    ...maybeFixture.readings,
  ]) {
    const payload = JSON.parse(row.payload_json);
    const kind = row.record_id.split(':')[0];
    const version = bavli
      .prepare(`INSERT INTO sage_graph_record_versions
      (version_sha256,record_id,kind,ref,subject_id,authority,payload_sha256,payload_json)
      VALUES (?,?,?,?,?,'screening',?,?)`)
      .run(
        row.payload_sha256,
        row.record_id,
        kind,
        row.ref,
        payload.sage ?? null,
        row.payload_sha256,
        row.payload_json,
      );
    bavli
      .prepare(
        'INSERT INTO sage_graph_revision_members(revision_id,record_id,version_id) VALUES (?,?,?)',
      )
      .run(id, row.record_id, version.lastInsertRowid);
  }
  bavli.prepare("UPDATE sage_graph_revisions SET state='verified' WHERE id=?").run(id);
  const response = await get(`/sage-maybe/rabbi-assi-2?bavliRevision=${id}&otherRevision=none`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    slug: string;
    maybe: import('../src/lib/sage-graph/sage-maybe').SageMaybe[];
    truncated: boolean;
  };
  expect(body.slug).toBe('rabbi-assi');
  expect(body.truncated).toBe(false);
  expect(body.maybe).toHaveLength(10);
  expect(body.maybe.some((c) => c.ref === 'Shabbat 12b:7')).toBe(true);
  expect(
    new Set(body.maybe.flatMap((c) => c.history?.flatMap((h) => h.recordIds) ?? [])).size,
  ).toBe(37);
});
