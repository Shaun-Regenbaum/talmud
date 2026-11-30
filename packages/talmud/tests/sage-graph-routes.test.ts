import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SageNetwork } from '../src/lib/sage-graph/network';
import type { SageOverview } from '../src/lib/sage-graph/overview';
import { sageGraph } from '../src/worker/sage-graph';
import fixture from './fixtures/sage-links-abaye-real.json';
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
  const statement = (sql: string, values: string[] = []): Statement => ({
    bind: (...v) => statement(sql, v),
    first: async () => db.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...values) }),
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
      expect(kept.size).toBe(1);
      expect([...kept.values()][0].headers.get('cache-control')).toBe('public, max-age=86400');

      const cached = await get(`/${route}`);
      expect(cached.headers.get(`x-${route}-cache`)).toBe('hit');
      expect(await cached.json()).toEqual(body);
    });
  }
}
