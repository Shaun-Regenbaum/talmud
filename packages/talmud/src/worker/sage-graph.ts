import { Hono } from 'hono';
import hierarchyData from '../lib/data/rabbi-hierarchy.json';
import { canonicalSlug, DUPLICATE_SLUGS } from '../lib/rabbi/identity';
import {
  CHECKED_KINDS,
  type CheckedPassage,
  checkedPerson,
  checkedPlacement,
  decodeCheckedPassage,
  supersededReadings,
} from '../lib/sage-graph/checked-readings';
import { identityCards } from '../lib/sage-graph/identity-readings';
import { initialPlacement } from '../lib/sage-graph/initial-placement';
import {
  type InitialOccurrence,
  type InitialReading,
  initialPerson,
  type ReadingClaim,
  type ReadingPerson,
  readingOccurrences,
} from '../lib/sage-graph/initial-readings';
import { type LegacyPayload, type LegacyRow, legacyCards } from '../lib/sage-graph/legacy-readings';
import { type MachineRows, summarizeMachine } from '../lib/sage-graph/machine-summary';
import { checkedNameSuggestion } from '../lib/sage-graph/name-candidates';
import { buildSageNetwork, type HierarchyNode } from '../lib/sage-graph/network';
import { buildSageOverview } from '../lib/sage-graph/overview';
import {
  POSSIBLE_ERA_SCOPE_SQL,
  type PossibleEra,
  possibleEra,
} from '../lib/sage-graph/possible-era';
import { shareReviewedRelationships } from '../lib/sage-graph/reviewed-relationships';
import { type SageLinkRow, summarizeSageLinks } from '../lib/sage-graph/sage-links';
import {
  MAX_MAYBE,
  type SageMaybeRow,
  sageMaybeNameRefs,
  sageMaybePlacementRow,
  summarizeSageMaybe,
} from '../lib/sage-graph/sage-maybe';
import {
  applyReadingCoverage,
  type OwnedReadingUnit,
  type ReadingCoverage,
} from '../lib/sage-graph/source-reading-coverage';
import { decodeStoredPassage, type StoredRow } from '../lib/sage-graph/source-reading-store';
import type {
  CheckedConnection,
  CheckedGraph,
  CheckedNode,
  CheckedOccurrence,
} from '../lib/sage-graph/types';
import { keyForRabbiVoiceGraph } from './cache-keys';
import { loadConditionalProfile } from './conditional-person-profile';
import { type DecisionGuard, decisionGuard } from './decision-guard';
import { readIndexIdentityCandidate } from './index-identity-link';
import { kvGetJSONAs } from './kv-json';
import { voiceGraphBlobShape } from './kv-shapes';
import { isRabbinicHebrewName } from './rabbi-graph';
import {
  NOT_A_STORE_REVISION,
  resolveSourceStores,
  type SourceStoreName,
} from './source-reading-stores';
import { isKnownTractate } from './spine-coverage';
import type { Bindings } from './types';

export const sageGraph = new Hono<{ Bindings: Bindings }>();

const NOTE =
  'These records preserve accepted, rejected and unresolved readings. Storage does not confirm an identity. ' +
  'User corrections are separate from the original claims and take precedence over them. ' +
  'Name positions are not ready for the reader until page placement is checked.';

async function revision(db: D1Database, requested?: string) {
  // A named revision is served exactly. An empty name is not a request for the newest.
  const query =
    requested !== undefined
      ? db
          .prepare(
            `SELECT id, manifest_json, created_at FROM sage_graph_revisions WHERE state='verified' AND ${NOT_A_STORE_REVISION} AND id=?`,
          )
          .bind(requested)
      : db.prepare(
          `SELECT id, manifest_json, created_at FROM sage_graph_revisions WHERE state='verified' AND ${NOT_A_STORE_REVISION} ORDER BY created_at DESC, id DESC LIMIT 1`,
        );
  return query.first<{ id: string; manifest_json: string; created_at: string }>();
}

type SourceStoreList = Extract<
  Awaited<ReturnType<typeof resolveSourceStores>>,
  { stores: unknown }
>['stores'];

// Confirmed edges, one entry per pair and relation, with how many passages say it.
// A failed read must not let either route cache a partial graph as complete.
async function readConfirmedEdges(stores: SourceStoreList) {
  const found = new Map<string, { a: string; b: string; kind: string; weight: number }>();
  for (const store of stores) {
    try {
      const rows = await store.db
        .prepare(
          `SELECT subject_id AS a, object_id AS b, json_extract(payload_json,'$.relation') AS relation, COUNT(*) AS weight FROM sage_graph_all_records WHERE revision_id=? AND kind='machine_verified_edge' GROUP BY a, b, relation`,
        )
        .bind(store.revision)
        .all<{ a: string; b: string; relation: string; weight: number }>();
      for (const e of rows.results) {
        const symmetric = e.relation === 'spouse_of' || e.relation === 'sibling_of';
        const [a, b] = symmetric && e.b < e.a ? [e.b, e.a] : [e.a, e.b];
        const id = JSON.stringify([a, b, e.relation]);
        const old = found.get(id);
        if (old) old.weight += e.weight;
        else found.set(id, { a, b, kind: e.relation, weight: e.weight });
      }
    } catch {
      return null;
    }
  }
  return [...found.values()];
}

sageGraph.get('/', async (c) => {
  const db = c.env.SAGE_GRAPH_DB;
  if (!db) return c.json({ error: 'Graph database is unavailable' }, 503);
  const saved = await revision(db, c.req.query('revision'));
  if (!saved) return c.json({ error: 'No verified graph import was found' }, 404);
  return c.json({ revision: saved.id, note: NOTE, ...JSON.parse(saved.manifest_json) });
});

// The whole network and what is still open, for the top of the sages page. A named
// revision never changes, so the answer for one is safe to keep.
sageGraph.get('/overview', async (c) => {
  const db = c.env.SAGE_GRAPH_DB;
  if (!db) return c.json({ error: 'Graph database is unavailable' }, 503);
  const requested = c.req.query('revision');
  const saved = await revision(db, requested);
  if (!saved) return c.json({ error: 'No verified graph import was found' }, 404);
  // The newest snapshot is found with one cheap lookup. Building its overview reads about
  // 200,000 records, so the answer is kept per snapshot. A saved snapshot never changes.
  const cache =
    typeof caches === 'undefined' ? null : (caches as unknown as { default: Cache }).default;
  const stores = await resolveSourceStores(c.env, (name) => c.req.query(name));
  const sourceStores = 'error' in stores ? [] : stores.stores;
  const key = new Request(
    `https://cache.invalid/sage-overview-v2/${saved.id}/${sourceStores.map((s) => s.revision).join(',')}`,
  );
  const kept = await cache?.match(key);
  if (kept) {
    return new Response(kept.body, {
      headers: {
        'content-type': 'application/json',
        'cache-control': 'public, max-age=300',
        'x-overview-cache': 'hit',
      },
    });
  }
  const [counts, nodes, edges] = await db.batch<{
    kind: string;
    decision: string | null;
    n: number;
    payload_json: string;
  }>([
    db
      .prepare(
        `SELECT kind, decision, COUNT(*) AS n FROM sage_graph_all_records
       WHERE revision_id=? GROUP BY kind, decision`,
      )
      .bind(saved.id),
    db
      .prepare(
        `SELECT payload_json FROM sage_graph_all_records WHERE revision_id=? AND kind='graph_node'`,
      )
      .bind(saved.id),
    db
      .prepare(
        `SELECT payload_json FROM sage_graph_all_records WHERE revision_id=? AND kind='connection'`,
      )
      .bind(saved.id),
  ]);
  const parse = (rows: { payload_json: string }[]) => rows.map((r) => JSON.parse(r.payload_json));
  const manifest = JSON.parse(saved.manifest_json) as { change?: string };
  const hierarchy = (hierarchyData as unknown as { nodes: Record<string, HierarchyNode> }).nodes;
  const registry: Record<
    string,
    { label: string; labelHe: string | null; generation: string | null }
  > = {};
  const confirmedEdges = await readConfirmedEdges(sourceStores);
  if (!confirmedEdges) {
    c.header('cache-control', 'no-store');
    return c.json({ error: 'Source reading store is unavailable' }, 503);
  }
  const confirmed = confirmedEdges.map((e) => ({
    a: canonicalSlug(e.a),
    b: canonicalSlug(e.b),
    weight: e.weight,
  }));
  for (const e of confirmed) {
    for (const id of [e.a, e.b]) {
      const h = hierarchy[id];
      if (h && !registry[id]) {
        registry[id] = {
          label: h.canonical ?? id,
          labelHe: h.canonicalHe ?? null,
          generation: h.generation ?? null,
        };
      }
    }
  }
  const body = JSON.stringify(
    buildSageOverview({
      confirmed,
      registry,
      revision: saved.id,
      createdAt: saved.created_at,
      change: manifest.change ?? '',
      counts: counts.results as { kind: string; decision: string | null; n: number }[],
      nodePayloads: parse(nodes.results),
      edgePayloads: parse(edges.results),
    }),
  );
  if (cache) {
    try {
      c.executionCtx.waitUntil(
        cache.put(
          key,
          new Response(body, {
            headers: {
              'content-type': 'application/json',
              'cache-control': 'public, max-age=86400',
            },
          }),
        ),
      );
    } catch {
      // No request context to extend. The answer is still returned, only not kept.
    }
  }
  return new Response(body, {
    headers: {
      'content-type': 'application/json',
      'cache-control': 'public, max-age=300',
      'x-overview-cache': 'miss',
    },
  });
});

// What the unreviewed machine readings hold, for the sages overview. Read from the source reading
// stores, never from the reviewed graph, so its counts stay apart from the reviewed ones.
sageGraph.get('/machine', async (c) => {
  const stores = await resolveSourceStores(c.env, (name) => c.req.query(name));
  if ('error' in stores) return c.json({ error: stores.error }, stores.status);
  const cache =
    typeof caches === 'undefined' ? null : (caches as unknown as { default: Cache }).default;
  const key = new Request(
    `https://cache.invalid/sage-machine/${stores.revisions.bavli}/${stores.revisions.other}`,
  );
  const kept = await cache?.match(key);
  if (kept) {
    return new Response(kept.body, {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
    });
  }
  const machine = "json_extract(payload_json,'$.decision.action')='accept_unreviewed'";
  const parts = [];
  for (const store of stores.stores) {
    try {
      const [readings, people, kinds, pairs, held] = await store.db.batch<Record<string, string>>([
        store.db
          .prepare(
            `SELECT ref FROM sage_graph_all_records WHERE revision_id=? AND kind='checked_reading' AND json_extract(payload_json,'$.origin')='machine_unreviewed'`,
          )
          .bind(store.revision),
        store.db
          .prepare(
            `SELECT json_extract(payload_json,'$.form') AS form, COUNT(*) AS n FROM sage_graph_all_records WHERE revision_id=? AND kind='checked_person' AND ${machine} GROUP BY form`,
          )
          .bind(store.revision),
        store.db
          .prepare(
            `SELECT json_extract(payload_json,'$.predicate.value') AS relation, json_extract(payload_json,'$.broadType') AS broadType, COUNT(*) AS n FROM sage_graph_all_records WHERE revision_id=? AND kind='checked_connection' AND ${machine} GROUP BY relation, broadType`,
          )
          .bind(store.revision),
        // Joined on the record tables, not the all-records view: the view's join runs out of memory.
        store.db
          .prepare(
            `SELECT json_extract(a.payload_json,'$.label') AS a, json_extract(b.payload_json,'$.label') AS b, json_extract(c.payload_json,'$.predicate.value') AS relation, COUNT(*) AS n
             FROM sage_graph_revision_members m
             JOIN sage_graph_record_versions c ON c.id=m.version_id
             JOIN sage_graph_record_versions a ON a.kind='checked_person' AND a.record_id='checked_person:'||c.subject_id
             JOIN sage_graph_record_versions b ON b.kind='checked_person' AND b.record_id='checked_person:'||c.object_id
             WHERE m.revision_id=? AND c.kind='checked_connection' AND json_extract(c.payload_json,'$.decision.action')='accept_unreviewed'
             GROUP BY a, b, relation ORDER BY n DESC LIMIT 200`,
          )
          .bind(store.revision),
        store.db
          .prepare(
            `SELECT json_extract(payload_json,'$.reason') AS reason, COUNT(*) AS n FROM sage_graph_all_records WHERE revision_id=? AND kind='checked_decision' AND json_extract(payload_json,'$.id') LIKE 'hold:%' GROUP BY reason`,
          )
          .bind(store.revision),
      ]);
      parts.push({
        name: store.name,
        revision: store.revision,
        rows: {
          readings: readings.results.map((r) => r.ref),
          peopleByForm: people.results as unknown as MachineRows['peopleByForm'],
          connectionsByKind: kinds.results as unknown as MachineRows['connectionsByKind'],
          pairs: pairs.results as unknown as MachineRows['pairs'],
          held: held.results as unknown as MachineRows['held'],
        },
      });
    } catch {
      return c.json({ error: 'Source reading store is unavailable' }, 503);
    }
  }
  const body = JSON.stringify(summarizeMachine(parts));
  if (cache) {
    try {
      c.executionCtx.waitUntil(
        cache.put(
          key,
          new Response(body, {
            headers: {
              'content-type': 'application/json',
              'cache-control': 'public, max-age=86400',
            },
          }),
        ),
      );
    } catch {
      // No request context to extend. The answer is still returned, only not kept.
    }
  }
  return new Response(body, {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
  });
});

// What the text says about one sage: the confirmed links that touch them, with the quoted words.
// Two light lookups: the links first, then the stored wording of each.
sageGraph.get('/sage-links/:slug', async (c) => {
  const slug = canonicalSlug(c.req.param('slug'));
  if (!slug || slug.length > 120) return c.json({ error: 'Unknown sage' }, 400);
  const stores = await resolveSourceStores(c.env, (name) => c.req.query(name));
  if ('error' in stores) {
    c.header('Cache-Control', 'no-store');
    return c.json({ error: stores.error }, stores.status);
  }
  if (stores.unavailable.length) {
    c.header('Cache-Control', 'no-store');
    return c.json({ error: 'Source reading store is unavailable' }, 503);
  }
  const cache =
    typeof caches === 'undefined' ? null : (caches as unknown as { default: Cache }).default;
  const key = new Request(
    `https://cache.invalid/sage-links-v1/${encodeURIComponent(slug)}/${stores.stores.map((s) => s.revision).join(',')}`,
  );
  const kept = await cache?.match(key);
  if (kept) {
    return new Response(kept.body, {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
    });
  }
  const rows: SageLinkRow[] = [];
  for (const store of stores.stores) {
    try {
      const edges = await store.db
        .prepare(
          `SELECT ref, subject_id AS s, object_id AS o, json_extract(payload_json,'$.relation') AS relation, json_extract(payload_json,'$.readingPassageId') AS passage, json_extract(payload_json,'$.edgeId') AS edge FROM sage_graph_all_records WHERE revision_id=? AND kind='machine_verified_edge' AND (subject_id=? OR object_id=?) LIMIT 2000`,
        )
        .bind(store.revision, slug, slug)
        .all<{
          ref: string;
          s: string;
          o: string;
          relation: string;
          passage: string;
          edge: string;
        }>();
      const wording = new Map<string, { quote: string | null; reason: string | null }>();
      for (let i = 0; i < edges.results.length; i += 90) {
        const part = edges.results.slice(i, i + 90);
        const found = await store.db
          .prepare(
            `SELECT record_id, json_extract(payload_json,'$.evidence[0].quote') AS quote, json_extract(payload_json,'$.reason') AS reason FROM sage_graph_all_records WHERE revision_id=? AND kind='checked_connection' AND record_id IN (${part.map(() => '?').join(',')})`,
          )
          .bind(store.revision, ...part.map((e) => `checked_connection:${e.passage}/${e.edge}`))
          .all<{ record_id: string; quote: string | null; reason: string | null }>();
        for (const f of found.results) wording.set(f.record_id, f);
      }
      for (const e of edges.results) {
        const w = wording.get(`checked_connection:${e.passage}/${e.edge}`);
        rows.push({
          ref: e.ref,
          s: e.s,
          o: e.o,
          relation: e.relation,
          quote: w?.quote ?? null,
          reason: w?.reason ?? null,
        });
      }
    } catch {
      return c.json({ error: 'Source reading store is unavailable' }, 503);
    }
  }
  const body = JSON.stringify({ slug, links: summarizeSageLinks(slug, rows) });
  if (cache) {
    try {
      c.executionCtx.waitUntil(
        cache.put(
          key,
          new Response(body, {
            headers: {
              'content-type': 'application/json',
              'cache-control': 'public, max-age=86400',
            },
          }),
        ),
      );
    } catch {
      // No request context to extend. The answer is still returned, only not kept.
    }
  }
  return new Response(body, {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
  });
});

// Names the text writes that might be this sage but were placed on someone else, or left open between two.
// A father named only inside a son's name is never listed: there is nothing to choose between.
sageGraph.get('/sage-maybe/:slug', async (c) => {
  const slug = canonicalSlug(c.req.param('slug'));
  if (!slug || slug.length > 120) return c.json({ error: 'Unknown sage' }, 400);
  const stores = await resolveSourceStores(c.env, (name) => c.req.query(name));
  if ('error' in stores) {
    c.header('Cache-Control', 'no-store');
    return c.json({ error: stores.error }, stores.status);
  }
  if (stores.unavailable.length) {
    c.header('Cache-Control', 'no-store');
    return c.json({ error: 'Source reading store is unavailable' }, 503);
  }
  const cache =
    typeof caches === 'undefined' ? null : (caches as unknown as { default: Cache }).default;
  const key = new Request(
    `https://cache.invalid/sage-maybe-v2/${encodeURIComponent(slug)}/${stores.stores.map((s) => s.revision).join(',')}`,
  );
  const kept = await cache?.match(key);
  if (kept) {
    return new Response(kept.body, {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
    });
  }
  const rows: SageMaybeRow[] = [];
  let truncated = false;
  const aliases = [slug, ...Object.keys(DUPLICATE_SLUGS).filter((s) => canonicalSlug(s) === slug)];
  const placementLimit = 1000;
  const historyLimit = 4000;
  for (const store of stores.stores) {
    try {
      type RecordRow = { record_id: string; payload_json: string };
      // Include assignments to this sage: another release may have rejected the same identity.
      const found = await store.db
        .prepare(
          `SELECT record_id, payload_json FROM sage_graph_all_records
         WHERE revision_id=?1 AND kind='machine_name_placement'
         AND json_extract(payload_json,'$.form')='named'
         AND (subject_id IN (SELECT value FROM json_each(?2)) OR EXISTS
           (SELECT 1 FROM json_each(payload_json,'$.others')
            WHERE json_extract(value,'$.sage') IN (SELECT value FROM json_each(?2))))
         ORDER BY record_id LIMIT ${placementLimit + 1}`,
        )
        .bind(store.revision, JSON.stringify(aliases))
        .all<RecordRow>();
      truncated ||= found.results.length > placementLimit;
      const seeds = found.results
        .slice(0, placementLimit)
        .map((r) => sageMaybePlacementRow(slug, store.name, r));
      const readingIds = [...new Set(seeds.map((r) => r.readingPassageId).filter(Boolean))];
      const records = new Map(found.results.slice(0, placementLimit).map((r) => [r.record_id, r]));
      if (readingIds.length) {
        // One bounded scan, not a correlated JSON join per placement. A JSON ID list uses one bind.
        const history = await store.db
          .prepare(
            `SELECT record_id, payload_json FROM sage_graph_all_records
           WHERE revision_id=?1 AND kind='machine_name_placement'
           AND json_extract(payload_json,'$.form')='named'
           AND json_array(json_extract(payload_json,'$.readingPassageId'), json_extract(payload_json,'$.person')) IN (SELECT value FROM json_each(?2))
           ORDER BY record_id LIMIT ${historyLimit + 1}`,
          )
          .bind(store.revision, JSON.stringify(seeds.map((r) => [r.readingPassageId, r.person])))
          .all<RecordRow>();
        truncated ||= history.results.length > historyLimit;
        for (const row of history.results.slice(0, historyLimit)) records.set(row.record_id, row);
      }
      const seedPeople = new Set(seeds.map((r) => JSON.stringify([r.readingPassageId, r.person])));
      const placements = [...records.values()]
        .map((r) => sageMaybePlacementRow(slug, store.name, r))
        .filter((r) => seedPeople.has(JSON.stringify([r.readingPassageId, r.person])));
      const ids = [
        ...new Set(
          placements.flatMap((r) => [
            `checked_person:${r.readingPassageId}/${r.person}`,
            `checked_reading:${r.readingPassageId}`,
          ]),
        ),
      ].sort();
      const anchors = new Map<string, unknown>();
      // Indexed record-ID lookups, below D1's 100-bind limit, with no large person/reading join.
      for (let i = 0; i < ids.length; i += 80) {
        const batch = ids.slice(i, i + 80);
        const result = await store.db
          .prepare(
            `SELECT record_id, payload_json FROM sage_graph_all_records
           WHERE revision_id=? AND record_id IN (${batch.map(() => '?').join(',')})
           ORDER BY record_id LIMIT 81`,
          )
          .bind(store.revision, ...batch)
          .all<RecordRow>();
        truncated ||= result.results.length > 80;
        for (const row of result.results.slice(0, 80))
          anchors.set(row.record_id, JSON.parse(row.payload_json));
      }
      for (const row of placements) {
        row.refs = sageMaybeNameRefs(
          anchors.get(`checked_person:${row.readingPassageId}/${row.person}`),
          anchors.get(`checked_reading:${row.readingPassageId}`),
        );
        rows.push(row);
      }
    } catch {
      c.header('Cache-Control', 'no-store');
      return c.json({ error: 'Source reading store is unavailable' }, 503);
    }
  }
  const cases = summarizeSageMaybe(slug, rows, MAX_MAYBE + 1);
  const body = JSON.stringify({
    slug,
    maybe: cases.slice(0, MAX_MAYBE),
    truncated: truncated || cases.length > MAX_MAYBE,
  });
  if (cache) {
    try {
      c.executionCtx.waitUntil(
        cache.put(
          key,
          new Response(body, {
            headers: {
              'content-type': 'application/json',
              'cache-control': 'public, max-age=86400',
            },
          }),
        ),
      );
    } catch {
      // No request context to extend. The answer is still returned, only not kept.
    }
  }
  return new Response(body, {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
  });
});

// Every sage link in one answer: checked connections, Sefaria's teacher and student links,
// and the links learned from reading many dapim. Kept per snapshot and per voice-graph build.
sageGraph.get('/network', async (c) => {
  const db = c.env.SAGE_GRAPH_DB;
  if (!db) return c.json({ error: 'Graph database is unavailable' }, 503);
  const cache =
    typeof caches === 'undefined' ? null : (caches as unknown as { default: Cache }).default;
  // The plain request (no pinned revision or store) is answered from the last build kept
  // under one fixed key, so a reader skips the revision lookup and the voice-graph read
  // (about half a second) on every hit. A fresh build replaces it; it ages out after an hour.
  const plain = new URL(c.req.url).search === '';
  const latestKey = new Request('https://cache.invalid/sage-network-latest-v1');
  if (plain) {
    const latest = await cache?.match(latestKey);
    if (latest) {
      return new Response(latest.body, {
        headers: {
          'content-type': 'application/json',
          'cache-control': 'public, max-age=600, stale-while-revalidate=86400',
          'x-network-cache': 'latest',
        },
      });
    }
  }
  const saved = await revision(db, c.req.query('revision'));
  if (!saved) return c.json({ error: 'No verified graph import was found' }, 404);
  const voice = c.env.CACHE
    ? await kvGetJSONAs<{
        builtAt: number;
        nodes: Record<string, { name?: string; generation?: string | null }>;
        edges: Record<string, { from?: string; to?: string; kind?: string; weight?: number }>;
      }>(c.env.CACHE, keyForRabbiVoiceGraph(), voiceGraphBlobShape)
    : null;
  // Confirmed edges live in the source reading stores.
  const stores = await resolveSourceStores(c.env, (name) => c.req.query(name));
  const sourceStores = 'error' in stores ? [] : stores.stores;
  const key = new Request(
    `https://cache.invalid/sage-network-v3/${saved.id}/${voice?.builtAt ?? 0}/${sourceStores.map((s) => s.revision).join(',')}`,
  );
  const kept = await cache?.match(key);
  const headers = (state: string) => ({
    'content-type': 'application/json',
    'cache-control': 'public, max-age=300',
    'x-network-cache': state,
  });
  const keepLatest = (body: string) => {
    if (!cache || !plain) return;
    try {
      c.executionCtx.waitUntil(
        cache.put(
          latestKey,
          new Response(body, {
            headers: {
              'content-type': 'application/json',
              'cache-control': 'public, max-age=3600',
            },
          }),
        ),
      );
    } catch {
      // No request context to extend.
    }
  };
  if (kept) {
    const body = await kept.text();
    keepLatest(body);
    return new Response(body, { headers: headers('hit') });
  }
  const [nodes, edges] = await db.batch<{ payload_json: string }>([
    db
      .prepare(
        `SELECT payload_json FROM sage_graph_all_records WHERE revision_id=? AND kind='graph_node'`,
      )
      .bind(saved.id),
    db
      .prepare(
        `SELECT payload_json FROM sage_graph_all_records WHERE revision_id=? AND kind='connection'`,
      )
      .bind(saved.id),
  ]);
  const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const crosschecked = await readConfirmedEdges(sourceStores);
  if (!crosschecked) {
    c.header('cache-control', 'no-store');
    return c.json({ error: 'Source reading store is unavailable' }, 503);
  }
  const body = JSON.stringify(
    buildSageNetwork({
      crosscheckedEdges: crosschecked,
      revision: saved.id,
      hierarchy: (hierarchyData as unknown as { nodes: Record<string, HierarchyNode> }).nodes,
      isPerson: (_id, node) => isRabbinicHebrewName(node.canonicalHe),
      voice: voice ?? null,
      checkedNodes: nodes.results.flatMap((r) => {
        const p = JSON.parse(r.payload_json) as Record<string, unknown>;
        const id = text(p.id);
        const label = text(p.label);
        return id && label
          ? [{ id, label, labelHe: text(p.labelHe), generation: text(p.generation) }]
          : [];
      }),
      checkedEdges: edges.results.flatMap((r) => {
        const p = JSON.parse(r.payload_json) as Record<string, unknown>;
        const a = text(p.a);
        const b = text(p.b);
        return a && b ? [{ a, b, mode: text(p.mode) ?? 'stated' }] : [];
      }),
    }),
  );
  if (cache) {
    try {
      c.executionCtx.waitUntil(
        cache.put(
          key,
          new Response(body, {
            headers: {
              'content-type': 'application/json',
              'cache-control': 'public, max-age=86400',
            },
          }),
        ),
      );
    } catch {
      // No request context to extend. The answer is still returned, only not kept.
    }
  }
  keepLatest(body);
  return new Response(body, { headers: headers('miss') });
});

sageGraph.get('/records', async (c) => {
  const db = c.env.SAGE_GRAPH_DB;
  if (!db) return c.json({ error: 'Graph database is unavailable' }, 503);
  const limit = Number(c.req.query('limit') ?? '20');
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    return c.json({ error: 'limit must be an integer from 1 to 50' }, 400);
  }
  const saved = await revision(db, c.req.query('revision'));
  if (!saved) return c.json({ error: 'No verified graph import was found' }, 404);
  const where = ['revision_id=?'];
  const values: (string | number)[] = [saved.id];
  for (const [parameter, column] of [
    ['kind', 'kind'],
    ['passage', 'passage_id'],
    ['ref', 'ref'],
    ['id', 'record_id'],
    ['decision', 'decision'],
  ]) {
    const value = c.req.query(parameter);
    if (value) {
      where.push(`${column}=?`);
      values.push(value);
    }
  }
  const person = c.req.query('person');
  if (person) {
    where.push('(subject_id=? OR object_id=?)');
    values.push(person, person);
  }
  const cursor = c.req.query('after');
  if (cursor) {
    where.push('record_id>?');
    values.push(cursor);
  }
  values.push(limit + 1);
  const result = await db
    .prepare(
      `SELECT record_id, kind, passage_id, ref, authority, decision, payload_sha256, payload_json
     FROM sage_graph_all_records WHERE ${where.join(' AND ')} ORDER BY record_id LIMIT ?`,
    )
    .bind(...values)
    .all<{
      record_id: string;
      kind: string;
      passage_id: string | null;
      ref: string | null;
      authority: string;
      decision: string | null;
      payload_sha256: string;
      payload_json: string;
    }>();
  const rows = result.results;
  return c.json({
    revision: saved.id,
    note: NOTE,
    nextCursor: rows.length > limit ? rows[limit - 1].record_id : null,
    records: rows.slice(0, limit).map(({ payload_json, ...row }) => ({
      ...row,
      data: JSON.parse(payload_json),
    })),
  });
});

sageGraph.get('/checked', async (c) => {
  const db = c.env.SAGE_GRAPH_DB;
  if (!db) return c.json({ error: 'Graph database is unavailable' }, 503);
  const rawPerson = c.req.query('person');
  const person = rawPerson ? canonicalSlug(rawPerson) : undefined;
  const tractate = c.req.query('tractate');
  const page = c.req.query('page');
  if ((!person && (!tractate || !page)) || (person && (tractate || page))) {
    return c.json({ error: 'Choose a person or a tractate and page' }, 400);
  }
  if (!person && (!isKnownTractate(tractate!) || !/^\d+[ab]$/.test(page!))) {
    return c.json({ error: 'Unknown page' }, 400);
  }
  const saved = await revision(db, c.req.query('revision'));
  if (!saved) return c.json({ error: 'No verified graph import was found' }, 404);
  const prefix = `${tractate} ${page}:`;
  const where = person ? '(subject_id=? OR object_id=?)' : '(ref>=? AND ref<?)';
  const filter = person ? [person, person] : [prefix, `${prefix}\uffff`];
  const result = await db
    .prepare(
      `SELECT record_id,payload_json FROM sage_graph_all_records WHERE revision_id=? AND kind='connection'
     AND authority IN ('user_correction','source_review') AND decision='supported' AND ${where} AND record_id>? ORDER BY record_id LIMIT 21`,
    )
    .bind(saved.id, ...filter, c.req.query('after') ?? '')
    .all<{ record_id: string; payload_json: string }>();
  const main = result.results.slice(0, 20);
  const connections = main.map((r) => JSON.parse(r.payload_json) as CheckedConnection);
  const read = async (ids: string[]) => {
    const rows: { record_id: string; payload_json: string }[] = [];
    const unique = [...new Set(ids)];
    for (let start = 0; start < unique.length; start += 50) {
      const chunk = unique.slice(start, start + 50);
      const data = await db
        .prepare(
          `SELECT record_id,payload_json FROM sage_graph_all_records WHERE revision_id=? AND record_id IN (${chunk.map(() => '?').join(',')})`,
        )
        .bind(saved.id, ...chunk)
        .all<{ record_id: string; payload_json: string }>();
      rows.push(...data.results);
    }
    return new Map(rows.map((r) => [r.record_id, JSON.parse(r.payload_json)]));
  };
  const premiseIds = connections
    .flatMap((r) => r.premiseConnectionIds ?? [])
    .filter((id) => !connections.some((r) => r.id === id));
  const premises = await read(premiseIds.map((id) => `connection:${id}`));
  if (premises.size !== new Set(premiseIds).size)
    return c.json({ error: 'Missing supporting connection' }, 503);
  const supporting = [...premises.values()] as CheckedConnection[];
  const all = [...connections, ...supporting];
  const nodeIds = [...new Set(all.flatMap((r) => [r.a, r.b]))];
  const nodeRows = await read(nodeIds.map((id) => `graph_node:${id}`));
  if (nodeRows.size !== nodeIds.length) return c.json({ error: 'Missing person record' }, 503);
  const occurrenceRows = person
    ? []
    : (
        await db
          .prepare(
            "SELECT payload_json FROM sage_graph_all_records WHERE revision_id=? AND kind='name_occurrence' AND ref>=? AND ref<? ORDER BY record_id LIMIT 101",
          )
          .bind(saved.id, prefix, `${prefix}\uffff`)
          .all<{ payload_json: string }>()
      ).results;
  const occurrences =
    occurrenceRows.length > 100
      ? []
      : occurrenceRows.map((r) => JSON.parse(r.payload_json) as CheckedOccurrence);
  const passageIds = [
    ...new Set([...all.map((r) => r.passageId), ...occurrences.map((r) => r.passageId)]),
  ];
  const passages = await read(passageIds.map((id) => `passage:${id}`));
  const registryIds = [
    ...nodeIds.filter((id) => nodeRows.get(`graph_node:${id}`).identityResolved),
    ...occurrences.map((r) => r.personId),
  ];
  const registry = await read(registryIds.map((id) => `registry_person:${id}`));
  const nodes: CheckedNode[] = nodeIds.map((id) => {
    const node = nodeRows.get(`graph_node:${id}`);
    const personRecord = registry.get(`registry_person:${id}`);
    const key = node.personKeys?.[0] as string | undefined;
    const [pid, local] = key?.split('/') ?? [];
    const sourcePerson = passages
      .get(`passage:${pid}`)
      ?.people?.find((p: { id: string }) => p.id === local);
    return {
      id,
      name: personRecord?.canonical ?? node.label,
      nameHe:
        node.labelHe ??
        personRecord?.canonicalHe ??
        (/[א-ת]/.test(node.label) ? node.label : (sourcePerson?.quote ?? node.label)),
      identityResolved: node.identityResolved,
      hasSourceProfile:
        !!node.sourceProfile ||
        (id === `local:${key}` &&
          sourcePerson?.quoteLocation === 'passage' &&
          !!sourcePerson.quote &&
          !!passages.get(`passage:${pid}`)?.source?.passage?.includes(sourcePerson.quote)),
      generation: node.generation,
    };
  });
  const occurrenceNodes = await read(
    occurrences
      .filter((r) => r.personId.startsWith('local:'))
      .map((r) => `graph_node:${r.personId}`),
  );
  const safeOccurrences = occurrences.flatMap((row) => {
    const source = passages.get(`passage:${row.passageId}`)?.source?.passage;
    const entry = registry.get(`registry_person:${row.personId}`);
    const local = occurrenceNodes.get(`graph_node:${row.personId}`);
    const sourceProfile =
      local?.sourceProfile && local.personKeys?.includes(row.personKey)
        ? local.sourceProfile
        : undefined;
    if (
      typeof source !== 'string' ||
      (!entry && !sourceProfile) ||
      source.slice(row.characterStart, row.characterEnd) !== row.quote
    )
      return [];
    return [{ ...row, source, name: entry?.canonical ?? sourceProfile.name }];
  });
  const body: CheckedGraph = {
    revision: saved.id,
    connections,
    supporting,
    nodes,
    occurrences: safeOccurrences,
    occurrencesTruncated: occurrenceRows.length > 100,
    nextCursor: result.results.length > 20 ? main[main.length - 1].record_id : null,
  };
  return c.json(body);
});

/** Where a passage's initial reading is read from: the graph, or one source-reading store. */
interface ReadingSource {
  db: D1Database;
  revision: string;
  store?: SourceStoreName;
}

async function readInitialPassage(source: ReadingSource, passageId: string) {
  if (passageId.startsWith('cs1-')) {
    if (!source.store) return null;
    const result = await source.db
      .prepare(
        `SELECT record_id,kind,passage_id,ref,subject_id,object_id,authority,decision,payload_sha256,payload_json FROM sage_graph_all_records WHERE revision_id=? AND passage_id=? AND kind IN (${CHECKED_KINDS.map(() => '?').join(',')}) ORDER BY record_id LIMIT 801`,
      )
      .bind(source.revision, passageId, ...CHECKED_KINDS)
      .all<StoredRow>();
    if (!result.results.length) return null;
    if (result.results.length > 800) throw Error('Too many checked records');
    const checked = await decodeCheckedPassage(passageId, result.results);
    return {
      people: checked.people,
      claims: [] as ReadingClaim[],
      neededContext: [] as string[],
      stored: checked.stored,
      checked,
      rawResultHash: checked.envelope.supersedes.rawResultHash,
      jobHash: checked.envelope.binding.jobHash,
    };
  }
  let stored: StoredRow[] = [];
  let found: { kind: string; payload_json: string }[];
  if (source.store) {
    const result = await source.db
      .prepare(
        "SELECT record_id,kind,passage_id,ref,subject_id,object_id,authority,decision,payload_sha256,payload_json FROM sage_graph_all_records WHERE revision_id=? AND passage_id=? AND authority='screening' AND decision='needs_review' AND kind IN ('person','claim','source_reading','source_reading_coverage','source_reading_unit','passage') ORDER BY record_id LIMIT 801",
      )
      .bind(source.revision, passageId)
      .all<StoredRow>();
    // The graph query does not count ownership units, so neither does this limit.
    const readingRows = result.results.filter((r) => r.kind !== 'source_reading_unit');
    if (readingRows.length > 400 || result.results.length > 800)
      throw Error('Too many source reading records');
    if (!result.results.length) return null;
    stored = await decodeStoredPassage(passageId, result.results);
    found = stored;
  } else {
    const result = await source.db
      .prepare(
        "SELECT kind,payload_json FROM sage_graph_all_records WHERE revision_id=? AND passage_id=? AND authority='screening' AND decision='needs_review' AND kind IN ('person','claim','source_reading','source_reading_coverage','passage') ORDER BY record_id LIMIT 401",
      )
      .bind(source.revision, passageId)
      .all<{ kind: string; payload_json: string }>();
    if (result.results.length > 400) throw Error('Too many source reading records');
    found = result.results;
  }
  const rows = found.map((r) => ({ kind: r.kind, data: JSON.parse(r.payload_json) }));
  const provenance = rows.filter((r) => r.kind === 'source_reading');
  if (provenance.length !== 1 || provenance[0].data.version !== 'source-reading-import-v1')
    return null;
  let people = rows.filter((r) => r.kind === 'person').map((r) => r.data as ReadingPerson);
  let claims = rows.filter((r) => r.kind === 'claim').map((r) => r.data as ReadingClaim);
  const coverage = rows.filter((r) => r.kind === 'source_reading_coverage');
  if (coverage.length > 1) throw Error('Conflicting source ownership');
  if (coverage.length) {
    const passage = rows.find((r) => r.kind === 'passage');
    if (!passage) throw Error('Source ownership has no passage');
    ({ people, claims } = applyReadingCoverage(
      passageId,
      provenance[0].data.provenance.jobSha256,
      passage.data.sourceSegments,
      coverage[0].data as ReadingCoverage,
      people,
      claims,
    ));
  }
  return {
    people,
    claims,
    neededContext: provenance[0].data.episode.needed_context as string[],
    stored,
    checked: undefined as CheckedPassage | undefined,
    rawResultHash: provenance[0].data.provenance.resultSha256 as string | undefined,
    jobHash: provenance[0].data.provenance.jobSha256 as string | undefined,
  };
}

/** Which of these record IDs the graph revision holds. */
async function recordsPresent(db: D1Database, revisionId: string, ids: string[]) {
  const present = new Set<string>();
  for (let start = 0; start < ids.length; start += 50) {
    const batch = ids.slice(start, start + 50);
    const rows = await db
      .prepare(
        `SELECT record_id FROM sage_graph_all_records WHERE revision_id=? AND record_id IN (${batch.map(() => '?').join(',')})`,
      )
      .bind(revisionId, ...batch)
      .all<{ record_id: string }>();
    for (const row of rows.results) present.add(row.record_id);
  }
  return present;
}

async function reviewedPeopleAtSameWords(
  db: D1Database,
  revisionId: string,
  person: ReadingPerson,
) {
  const links = new Map<string, { id: string; name: string }>();
  for (const anchor of person.mentions.filter((m) => m.published ?? m.primary).slice(0, 20)) {
    const candidates = await db
      .prepare(
        "SELECT payload_json FROM sage_graph_all_records WHERE revision_id=? AND kind='name_occurrence' AND authority IN ('source_review','user_correction') AND ref=? LIMIT 101",
      )
      .bind(revisionId, anchor.ref)
      .all<{ payload_json: string }>();
    if (candidates.results.length > 100) continue;
    for (const candidate of candidates.results) {
      const occurrence = JSON.parse(candidate.payload_json);
      if (
        occurrence.quote !== anchor.quote ||
        occurrence.characterStart !== anchor.start ||
        occurrence.characterEnd !== anchor.end
      )
        continue;
      const source = await db
        .prepare(
          "SELECT payload_json FROM sage_graph_all_records WHERE revision_id=? AND record_id=? AND kind='passage'",
        )
        .bind(revisionId, `passage:${occurrence.passageId}`)
        .first<{ payload_json: string }>();
      if (!source) continue;
      const passage = JSON.parse(source.payload_json);
      // Older records without a known edition cannot establish this crosslink.
      const segment = passage.sourceSegments?.find(
        (s: { ref: string; edition: string; sha256: string; text: string }) =>
          s.ref === anchor.ref &&
          s.edition === anchor.edition &&
          s.sha256 === anchor.source_sha256 &&
          s.text === passage.source?.passage,
      );
      if (
        !segment ||
        Array.from(segment.text).slice(anchor.start, anchor.end).join('') !== anchor.quote
      )
        continue;
      const nodeRow = await db
        .prepare(
          "SELECT payload_json FROM sage_graph_all_records WHERE revision_id=? AND record_id=? AND kind='graph_node'",
        )
        .bind(revisionId, `graph_node:${occurrence.personId}`)
        .first<{ payload_json: string }>();
      if (!nodeRow) continue;
      const node = JSON.parse(nodeRow.payload_json);
      if (!node.personKeys?.includes(occurrence.personKey)) continue;
      links.set(occurrence.personId, { id: occurrence.personId, name: node.label });
    }
  }
  return [...links.values()];
}

async function readLegacyPassage(db: D1Database, revisionId: string, passageId: string) {
  const rows = await db
    .prepare(
      "SELECT record_id,kind,passage_id,ref,authority,decision,payload_sha256,payload_json FROM sage_graph_all_records WHERE revision_id=? AND passage_id=? AND kind IN ('passage','person','claim','name_reading','identity_proposal','identity_assessment','source_identity','graph_node','connection','exclusion') ORDER BY record_id LIMIT 801",
    )
    .bind(revisionId, passageId)
    .all<LegacyRow>();
  if (rows.results.length > 800) throw Error('Too many passage records');
  const ids = new Set<string>();
  for (const row of rows.results) {
    const data = JSON.parse(row.payload_json) as LegacyPayload;
    for (const id of Object.keys(data.registryRecords ?? {})) ids.add(id);
    if (row.kind === 'source_identity' && data.personId) ids.add(data.personId);
  }
  if (ids.size > 150) throw Error('Too many possible identities');
  const registry: LegacyRow[] = [];
  const keys = [...ids].map((id) => `registry_person:${id}`);
  for (let start = 0; start < keys.length; start += 50) {
    const batch = keys.slice(start, start + 50);
    const result = await db
      .prepare(
        `SELECT record_id,kind,passage_id,ref,authority,decision,payload_sha256,payload_json FROM sage_graph_all_records WHERE revision_id=? AND record_id IN (${batch.map(() => '?').join(',')}) AND kind='registry_person'`,
      )
      .bind(revisionId, ...batch)
      .all<LegacyRow>();
    registry.push(...result.results);
  }
  const predecessors: LegacyRow[] = [];
  for (const row of rows.results.filter((r) => r.kind === 'identity_proposal')) {
    const block = (
      JSON.parse(row.payload_json) as { referenceCorrection?: { replacesPayloadSha256: string } }
    ).referenceCorrection;
    if (!block) continue;
    const previous = await db
      .prepare(
        'SELECT record_id,kind,passage_id,ref,authority,decision,payload_sha256,payload_json FROM sage_graph_record_versions WHERE record_id=? AND payload_sha256=? LIMIT 2',
      )
      .bind(row.record_id, block.replacesPayloadSha256)
      .all<LegacyRow>();
    predecessors.push(...previous.results);
  }
  const legacy = await legacyCards(revisionId, rows.results, registry);
  const identities = await identityCards(revisionId, [...rows.results, ...registry], predecessors);
  for (const card of identities.cards) {
    const existing = legacy.cards.find((p) => p.id === card.id);
    if (existing?.initialReading && card.initialReading)
      existing.initialReading.proposals?.push(...(card.initialReading.proposals ?? []));
    else legacy.cards.push(card);
  }
  shareReviewedRelationships(legacy.cards, rows.results);
  for (const occurrence of identities.occurrences) {
    const existing = legacy.occurrences.find((o) => o.key === occurrence.key);
    if (existing)
      existing.people.push(
        ...occurrence.people.filter((p) => !existing.people.some((old) => old.id === p.id)),
      );
    else legacy.occurrences.push(occurrence);
  }
  return legacy;
}

sageGraph.get('/initial', async (c) => {
  const db = c.env.SAGE_GRAPH_DB;
  if (!db) return c.json({ error: 'Graph database is unavailable' }, 503);
  const ref = c.req.query('ref')?.trim();
  if (!ref || ref.length > 160 || Array.from(ref).some((character) => character.charCodeAt(0) < 32))
    return c.json({ error: 'Choose a page or passage' }, 400);
  const saved = await revision(db, c.req.query('revision'));
  if (!saved) return c.json({ error: 'No verified graph import was found' }, 404);
  const stores = await resolveSourceStores(c.env, (name) => c.req.query(name));
  if ('error' in stores) return c.json({ error: stores.error }, stores.status);
  const prefix = ref.includes(':') ? ref : `${ref}:`;
  const where = ref.includes(':') ? 'ref=?' : '(ref>=? AND ref<?)';
  const bounds = ref.includes(':') ? [ref] : [prefix, `${prefix}\uffff`];
  const onPage = (value: string) => (ref.includes(':') ? value === ref : value.startsWith(prefix));
  const readingsSql = `SELECT passage_id,kind,payload_json FROM sage_graph_all_records AS r WHERE revision_id=? AND (kind IN ('source_reading_unit','checked_unit') OR (kind='source_reading' AND NOT EXISTS (SELECT 1 FROM sage_graph_all_records AS coverage WHERE coverage.revision_id=r.revision_id AND coverage.record_id='source_reading_coverage:' || r.passage_id))) AND authority='screening' AND decision='needs_review' AND ${where} ORDER BY record_id LIMIT 501`;
  const result = await db
    .prepare(readingsSql)
    .bind(saved.id, ...bounds)
    .all<{ passage_id: string; kind: string; payload_json: string }>();
  const sources = new Map<string, OwnedReadingUnit & { readingPassageIds: string[] }>();
  const addSource = (unit: OwnedReadingUnit, passageId: string) => {
    const previous = sources.get(unit.unitKey);
    if (previous) {
      if (!previous.readingPassageIds.includes(passageId))
        previous.readingPassageIds.push(passageId);
    } else sources.set(unit.unitKey, { ...unit, readingPassageIds: [passageId] });
  };
  for (const row of result.results.filter((r) => r.kind === 'source_reading_unit'))
    addSource(JSON.parse(row.payload_json) as OwnedReadingUnit, row.passage_id);
  const graphSource: ReadingSource = { db, revision: saved.id };
  const readingSources = new Map<string, ReadingSource>(
    result.results.map((row) => [row.passage_id, graphSource]),
  );
  let matched = result.results.length;
  const unavailable = (name: SourceStoreName) => {
    if (!stores.unavailable.includes(name)) stores.unavailable.push(name);
  };
  for (const store of stores.stores) {
    let found: D1Result<{ passage_id: string }>;
    try {
      found = await store.db
        .prepare(readingsSql)
        .bind(store.revision, ...bounds)
        .all<{ passage_id: string }>();
    } catch {
      // A store that cannot be read leaves the graph readings on the page.
      if (store.requested) return c.json({ error: 'Source reading store is unavailable' }, 503);
      unavailable(store.name);
      continue;
    }
    matched += found.results.length;
    if (matched > 500) return c.json({ error: 'Choose one passage to see its readings' }, 422);
    const ids = [...new Set(found.results.map((row) => row.passage_id))].filter(
      (id) => readingSources.get(id) !== graphSource,
    );
    // The graph keeps the older copy of a reading and every human correction, so its copy wins.
    const inGraph = await recordsPresent(
      db,
      saved.id,
      ids.map((id) => `source_reading:${id}`),
    );
    for (const id of ids) {
      if (inGraph.has(`source_reading:${id}`)) readingSources.set(id, graphSource);
      else if (readingSources.has(id))
        return c.json({ error: 'Source reading is stored twice' }, 503);
      else readingSources.set(id, { db: store.db, revision: store.revision, store: store.name });
    }
  }
  const passageIds = [...readingSources.keys()];
  if (matched > 500 || passageIds.length > 50)
    return c.json({ error: 'Choose one passage to see its readings' }, 422);
  type Reading = NonNullable<Awaited<ReturnType<typeof readInitialPassage>>>;
  const readings = new Map<string, Reading>();
  for (const [passageId, source] of readingSources) {
    if (source.store) continue;
    const passage = await readInitialPassage(source, passageId);
    if (!passage) return c.json({ error: 'Source reading is incomplete' }, 503);
    readings.set(passageId, passage);
  }
  // Each store's passages are read together, so a failure drops that whole store, never half of it.
  for (const store of stores.stores) {
    const ids = passageIds.filter((id) => readingSources.get(id)?.store === store.name);
    try {
      const found: [string, Reading][] = [];
      for (const id of ids) {
        const passage = await readInitialPassage(
          { db: store.db, revision: store.revision, store: store.name },
          id,
        );
        if (!passage) throw Error('Source reading is incomplete');
        found.push([id, passage]);
      }
      for (const [id, passage] of found) readings.set(id, passage);
    } catch {
      if (store.requested) return c.json({ error: 'Source reading store is unavailable' }, 503);
      unavailable(store.name);
      for (const id of ids) readingSources.delete(id);
    }
  }
  try {
    const checkedHashes = [
      ...new Set([...readings.values()].filter((p) => p.checked).map((p) => p.rawResultHash!)),
    ];
    const legacyHashes = new Set<string>();
    if (checkedHashes.length) {
      const overlap = await db
        .prepare(
          `SELECT DISTINCT json_extract(payload_json,'$.provenance.resultSha256') AS raw_hash FROM sage_graph_all_records WHERE revision_id=? AND kind='source_reading' AND json_extract(payload_json,'$.provenance.resultSha256') IN (${checkedHashes.map(() => '?').join(',')})`,
        )
        .bind(saved.id, ...checkedHashes)
        .all<{ raw_hash: string }>();
      for (const row of overlap.results) legacyHashes.add(row.raw_hash);
    }
    for (const [id, passage] of readings) {
      if (passage.checked && legacyHashes.has(passage.rawResultHash!)) {
        readings.delete(id);
        readingSources.delete(id);
      }
    }
    const hidden = supersededReadings(
      [...readings].map(([id, p]) => ({
        id,
        checked: !!p.checked,
        rawResultHash: p.rawResultHash,
        jobHash: p.jobHash,
        legacy: !readingSources.get(id)?.store,
      })),
    );
    for (const id of hidden) {
      readings.delete(id);
      readingSources.delete(id);
    }
  } catch {
    return c.json({ error: 'Conflicting checked source readings' }, 503);
  }
  const occurrences = new Map<string, InitialOccurrence>();
  const pageReadings: { passageId: string; people: ReadingPerson[] }[] = [];
  const storedRows: LegacyRow[] = [];
  for (const passageId of readingSources.keys()) {
    const passage = readings.get(passageId)!;
    storedRows.push(...passage.stored);
    for (const row of passage.stored.filter((r) =>
      ['source_reading_unit', 'checked_unit'].includes(r.kind),
    )) {
      const unit = JSON.parse(row.payload_json) as OwnedReadingUnit;
      if (onPage(unit.ref)) addSource(unit, passageId);
    }
    pageReadings.push({ passageId, people: passage.people });
  }
  // Several readings of the same words are shown once, and keep every reading's proposal.
  for (const occurrence of readingOccurrences(pageReadings, onPage))
    occurrences.set(occurrence.key, occurrence);
  const older = await db
    .prepare(
      `SELECT DISTINCT passage_id FROM sage_graph_all_records WHERE revision_id=? AND ((kind IN ('name_reading','identity_proposal') AND authority='screening' AND decision='needs_review') OR (kind='source_identity' AND authority IN ('source_review','user_correction') AND decision IN ('accepted_local','accepted_registry_identity'))) AND ${where} ORDER BY passage_id LIMIT 101`,
    )
    .bind(saved.id, ...bounds)
    .all<{ passage_id: string }>();
  if (older.results.length > 100)
    return c.json({ error: 'Choose one passage to see its readings' }, 422);
  for (const row of older.results) {
    const result = await readLegacyPassage(db, saved.id, row.passage_id);
    for (const occurrence of result.occurrences) {
      const previous = occurrences.get(occurrence.key);
      if (previous)
        previous.people.push(
          ...occurrence.people.filter((p) => !previous.people.some((old) => old.id === p.id)),
        );
      else occurrences.set(occurrence.key, occurrence);
    }
  }
  const placementRows: LegacyRow[] = [];
  if (c.req.query('placement') === 'v1') {
    const graphPassages = [...readingSources.keys()].filter(
      (id) => readingSources.get(id) === graphSource,
    );
    for (const pid of new Set([...graphPassages, ...older.results.map((r) => r.passage_id)])) {
      const bound = await db
        .prepare(
          "SELECT record_id,kind,passage_id,ref,authority,decision,payload_sha256,payload_json FROM sage_graph_all_records WHERE revision_id=? AND passage_id=? AND kind IN ('passage','person','source_binding','source_reading_unit','graph_node') ORDER BY record_id LIMIT 401",
        )
        .bind(saved.id, pid)
        .all<LegacyRow>();
      if (bound.results.length > 400)
        return c.json({ error: 'Choose one passage to see its readings' }, 422);
      placementRows.push(...bound.results);
    }
    // Some existing local nodes deliberately have no passage index.
    const nodeKeys = [
      ...new Set(
        [...occurrences.values()]
          .flatMap((o) => o.people)
          .filter((p) => p.id.startsWith('proposal:'))
          .map((p) => `graph_node:local:${p.id.slice('proposal:'.length)}`),
      ),
    ].filter((key) => !placementRows.some((r) => r.record_id === key));
    for (let start = 0; start < nodeKeys.length; start += 50) {
      const batch = nodeKeys.slice(start, start + 50);
      const nodes = await db
        .prepare(
          `SELECT record_id,kind,passage_id,ref,authority,decision,payload_sha256,payload_json FROM sage_graph_all_records WHERE revision_id=? AND kind='graph_node' AND record_id IN (${batch.map(() => '?').join(',')})`,
        )
        .bind(saved.id, ...batch)
        .all<LegacyRow>();
      placementRows.push(...nodes.results);
    }
    // Store passages were decoded once above, from the same store revision.
    placementRows.push(
      ...storedRows.filter((r) => ['passage', 'person', 'source_reading_unit'].includes(r.kind)),
    );
  }
  let placement: Awaited<ReturnType<typeof initialPlacement>> | undefined;
  if (c.req.query('placement') === 'v1') {
    const base = await initialPlacement(
      [...occurrences.values()].filter(
        (o) => !o.people.some((p) => p.id.startsWith('reading:cs1-')),
      ),
      placementRows,
    );
    const checked = await checkedPlacement(
      [...occurrences.values()],
      [...readings.values()].flatMap((r) => (r.checked ? [r.checked] : [])),
    );
    placement = {
      version: base.version,
      sources: [...base.sources, ...checked.sources],
      occurrences: [...base.occurrences, ...checked.occurrences],
    };
  }
  return c.json({
    ...(placement ? { placement } : {}),
    revision: saved.id,
    sourceRevisions: stores.revisions,
    ...(stores.unavailable.length ? { unavailableSourceStores: stores.unavailable } : {}),
    occurrences: [...occurrences.values()],
    status: 'initial_proposal',
    sources: [...sources.values()],
  });
});

/** The graph's first registry suggestion for one checked person, if it cites the exact stored rows on the card. */
async function readCheckedName(
  db: D1Database,
  revisionId: string,
  passage: CheckedPassage,
  localId: string,
  store: SourceStoreName,
  guard: DecisionGuard,
) {
  try {
    const row = await db
      .prepare(
        'SELECT record_id,kind,passage_id,ref,subject_id,object_id,authority,decision,payload_sha256,payload_json FROM sage_graph_all_records WHERE revision_id=? AND record_id=?',
      )
      .bind(revisionId, `name_candidates:v1/${passage.id}/${localId}`)
      .first<StoredRow>();
    if (!row) return undefined;
    // A reviewed or human decision about this person in this revision outranks the suggestion, even a later one.
    const key = `${passage.id}/${localId}`;
    if (guard.revision !== revisionId || guard.personKey !== key)
      throw Error('Decisions read for another person');
    const scope = await guard.read();
    if (scope.success !== true) throw Error('Could not read current identity decisions');
    return await checkedNameSuggestion(row, passage, localId, store, scope.results);
  } catch {
    // A missing or unreadable suggestion must not replace the checked person card.
    return undefined;
  }
}

async function readPossibleEra(db: D1Database, revisionId: string, personKey: string) {
  try {
    const columns =
      'record_id,kind,passage_id,ref,subject_id,object_id,authority,decision,payload_sha256,payload_json';
    const row = await db
      .prepare(`SELECT ${columns} FROM sage_graph_all_records WHERE revision_id=? AND record_id=?`)
      .bind(revisionId, `possible_era:v1/${personKey}`)
      .first<LegacyRow>();
    if (!row) return undefined;
    const saved = JSON.parse(row.payload_json) as PossibleEra;
    if (
      !Array.isArray(saved.dependencies) ||
      saved.dependencies.length > 64 ||
      !saved.dependencies.length
    )
      return undefined;
    const ids = saved.dependencies.map((d) => d.recordId);
    const dependencies = await db
      .prepare(
        `SELECT ${columns} FROM sage_graph_all_records WHERE revision_id=? AND record_id IN (${ids.map(() => '?').join(',')})`,
      )
      .bind(revisionId, ...ids)
      .all<LegacyRow>();
    const scope = await db
      .prepare(POSSIBLE_ERA_SCOPE_SQL)
      .bind(
        revisionId,
        personKey.split('/')[0],
        personKey,
        personKey,
        personKey,
        personKey,
        personKey,
        personKey,
      )
      .all<LegacyRow>();
    if (scope.results.length > 2000) return undefined;
    const byId = new Map([...dependencies.results, ...scope.results].map((r) => [r.record_id, r]));
    return await possibleEra(personKey, row, [...byId.values()]);
  } catch {
    // Missing or stale optional dating hints must not replace the checked person card.
    return undefined;
  }
}

sageGraph.get('/person', async (c) => {
  const db = c.env.SAGE_GRAPH_DB;
  if (!db) return c.json({ error: 'Graph database is unavailable' }, 503);
  const saved = await revision(db, c.req.query('revision'));
  if (!saved) return c.json({ error: 'No verified graph import was found' }, 404);
  const id = c.req.query('id');
  if (id?.startsWith('proposal:')) {
    const match = /^proposal:([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)$/.exec(id);
    if (!match) return c.json({ error: 'Unknown person' }, 404);
    const result = await readLegacyPassage(db, saved.id, match[1]);
    const person = result.cards.find((person) => person.id === id);
    if (person) person.possibleEra = await readPossibleEra(db, saved.id, `${match[1]}/${match[2]}`);
    return person ? c.json(person) : c.json({ error: 'Unknown person' }, 404);
  }
  if (id?.startsWith('reading:')) {
    const match =
      /^reading:((?:sr1|cs1)-[a-f0-9]{64})\/((?:p[1-9][0-9]*|add:[a-zA-Z0-9_-]+))$/.exec(id);
    if (!match) return c.json({ error: 'Unknown person' }, 404);
    const stores = await resolveSourceStores(c.env, (name) => c.req.query(name));
    if ('error' in stores) return c.json({ error: stores.error }, stores.status);
    // The graph copy wins: it holds older readings, and human corrections apply there.
    let reading = await readInitialPassage({ db, revision: saved.id }, match[1]);
    let sourceStore: SourceStoreName | undefined;
    // As on the page: if the graph holds this reading at all, the stores are never read for it.
    const inGraph = await recordsPresent(db, saved.id, [`source_reading:${match[1]}`]);
    if (!reading && !inGraph.size) {
      for (const store of stores.stores) {
        let found: Awaited<ReturnType<typeof readInitialPassage>>;
        try {
          found = await readInitialPassage(
            { db: store.db, revision: store.revision, store: store.name },
            match[1],
          );
        } catch {
          return c.json({ error: 'Source reading store is unavailable' }, 503);
        }
        if (found && reading) return c.json({ error: 'Source reading is stored twice' }, 503);
        if (found) [reading, sourceStore] = [found, store.name];
      }
      if (!reading && stores.unavailable.length)
        return c.json({ error: 'Source reading store is unavailable' }, 503);
    }
    if (reading?.checked) {
      const legacyRaw = await db
        .prepare(
          "SELECT record_id FROM sage_graph_all_records WHERE revision_id=? AND kind='source_reading' AND json_extract(payload_json,'$.provenance.resultSha256')=? LIMIT 1",
        )
        .bind(saved.id, reading.checked.envelope.supersedes.rawResultHash)
        .first();
      if (legacyRaw) return c.json({ error: 'The graph holds this source reading' }, 503);
    }
    const person =
      reading &&
      (reading.checked
        ? checkedPerson(saved.id, reading.checked, match[2])
        : initialPerson(
            saved.id,
            match[1],
            match[2],
            reading.people,
            reading.claims,
            reading.neededContext,
          ));
    if (person?.initialReading && reading?.checked && sourceStore) {
      // Every guard below reads this person's current decisions from this one shared, request-local read.
      const guard = decisionGuard(db, saved.id, `${match[1]}/${match[2]}`);
      const suggestion = await readCheckedName(
        db,
        saved.id,
        reading.checked,
        match[2],
        sourceStore,
        guard,
      );
      if (suggestion) {
        person.initialReading.nameSuggestion = suggestion;
        if (suggestion.candidate && suggestion.registrySha256)
          person.conditionalProfile = await loadConditionalProfile(
            db,
            saved.id,
            {
              id: suggestion.candidate.id,
              registrySha256: suggestion.registrySha256,
              proof: {
                recordId: suggestion.id,
                payloadSha256: suggestion.payloadSha256,
                personKey: suggestion.personKey,
              },
            },
            guard,
          );
      }
      if (!suggestion?.candidate) {
        const linked = await readIndexIdentityCandidate(
          db,
          saved.id,
          reading.checked,
          match[2],
          sourceStore,
          guard,
        );
        if (linked)
          person.conditionalProfile = await loadConditionalProfile(db, saved.id, linked, guard);
      }
    }
    if (person?.initialReading && reading && !reading.checked)
      person.initialReading.reviewedPeople = await reviewedPeopleAtSameWords(
        db,
        saved.id,
        reading.people.find((p) => p.id === match[2])!,
      );
    return person
      ? c.json({ ...person, sourceRevisions: stores.revisions, sourceStore })
      : c.json({ error: 'Unknown person' }, 404);
  }
  if (!id?.startsWith('local:')) return c.json({ error: 'Unknown person' }, 404);
  const row = await db
    .prepare(
      "SELECT payload_json FROM sage_graph_all_records WHERE revision_id=? AND record_id=? AND kind='graph_node'",
    )
    .bind(saved.id, `graph_node:${id}`)
    .first<{ payload_json: string }>();
  const node = row ? JSON.parse(row.payload_json) : null;
  let profile = node?.sourceProfile;
  const personKey = profile?.personKey ?? id.slice('local:'.length);
  if (!node?.personKeys?.includes(personKey)) return c.json({ error: 'Unknown person' }, 404);
  const [passageId, localId] = personKey.split('/');
  const sourceRow = await db
    .prepare(
      "SELECT payload_json FROM sage_graph_all_records WHERE revision_id=? AND record_id=? AND kind='passage'",
    )
    .bind(saved.id, `passage:${passageId}`)
    .first<{ payload_json: string }>();
  const passage = sourceRow ? JSON.parse(sourceRow.payload_json) : null;
  if (!profile) {
    const person = passage?.people?.find((p: { id: string }) => p.id === localId);
    if (!person?.quote || person.quoteLocation !== 'passage')
      return c.json({ error: 'Source could not be checked' }, 503);
    // A passage-local card needs no historical biography or proposed identity.
    // Keep the saved label and exact name quote; leave unsourced fields empty.
    profile = {
      personKey,
      name: node.label,
      nameHe: /[א-ת]/.test(node.label) ? node.label : person.quote,
      quote: person.quote,
      summary: '',
      summaryHe: '',
      places: [],
    };
  }
  if (!passage?.source?.passage?.includes(profile.quote))
    return c.json({ error: 'Source could not be checked' }, 503);
  const places = [];
  if ((profile.places ?? []).length > 50)
    return c.json({ error: 'Too many place sources for one profile' }, 503);
  for (const place of profile.places ?? []) {
    const row = await db
      .prepare(
        "SELECT payload_json FROM sage_graph_all_records WHERE revision_id=? AND record_id=? AND kind='passage'",
      )
      .bind(saved.id, `passage:${place.passageId}`)
      .first<{ payload_json: string }>();
    const source = row ? JSON.parse(row.payload_json) : null;
    if (
      !place.quote ||
      source?.ref !== place.ref ||
      !source?.source?.passage?.includes(place.quote)
    )
      return c.json({ error: 'Place source could not be checked' }, 503);
    places.push(place);
  }
  const era = profile.era;
  if (
    era &&
    (!Number.isInteger(era.start) ||
      !Number.isInteger(era.end) ||
      era.end <= era.start ||
      !era.label ||
      !era.labelHe ||
      !/^https:\/\//.test(era.source?.url ?? ''))
  )
    return c.json({ error: 'Era source could not be checked' }, 503);
  let readingBasis: InitialReading | undefined;
  let readingBasisUnavailable = false;
  try {
    const readings = await readLegacyPassage(db, saved.id, passageId);
    readingBasis = readings.cards.find((p) => p.id === `proposal:${personKey}`)?.initialReading;
  } catch {
    readingBasisUnavailable = true;
  }
  return c.json({
    readingBasis,
    readingBasisUnavailable,
    possibleEra: await readPossibleEra(db, saved.id, personKey),
    revision: saved.id,
    id,
    era,
    generation: profile.generation,
    resolvedTo: profile.resolvedTo,
    places,
    name: profile.name,
    nameHe: profile.nameHe,
    summary: profile.summary,
    summaryHe: profile.summaryHe,
    ref: passage.ref,
    quote: profile.quote,
  });
});
