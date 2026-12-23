// Put the Hebrew first in notes that are already saved. See README.md.
//
//   bun fix.ts --keys notes.txt --out DIR                 look only
//   bun fix.ts --keys notes.txt --out DIR --write TARGET  change them
//
// It runs the same fixNote a new note goes through before it is saved. Every note
// it would change goes to OUT/before.jsonl first, exactly as stored, so undo.ts
// can put it back. A note written by a person is never touched.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import type { ContentLang } from '@corpus/core/cache/lang';
import { type AskOrder, fixNote } from '../../src/worker/word-order';
import { getRaw, pool, putRaw, type Target } from './kv';

const { values: opt } = parseArgs({
  options: {
    keys: { type: 'string' },
    out: { type: 'string' },
    write: { type: 'string' },
    limit: { type: 'string', default: '0' },
    usd: { type: 'string', default: '1' },
  },
});
if (!opt.keys || !opt.out) throw new Error('--keys and --out are required');
if (opt.write && opt.write !== 'production' && opt.write !== 'staging')
  throw new Error('--write takes production or staging');
const out = opt.out;
const MAX_USD = Number(opt.usd);
mkdirSync(out, { recursive: true });
const file = (name: string) => join(out, name);

// ── Asking ──────────────────────────────────────────────────────────────────
const KEY = readFileSync(process.env.TYPESAFE_KEY_FILE ?? '', 'utf8').trim();
const USD_PER_TOKEN = 0.042 / 1e6;
const spent = { asked: 0, reused: 0, failed: 0, usd: 0 };
/** One paragraph is often stored in several notes: ask about it once. */
const answers = new Map<string, Promise<Awaited<ReturnType<AskOrder>>>>();
if (existsSync(file('answers.jsonl')))
  for (const line of readFileSync(file('answers.jsonl'), 'utf8').split('\n').filter(Boolean)) {
    const [id, a] = JSON.parse(line);
    answers.set(id, Promise.resolve(a));
  }

/** Ends the run. What is not finished stays off the done list. */
class Stop extends Error {}

/** At most this many questions in flight at once. */
const AT_ONCE = 40;
let running = 0;
const waiting: (() => void)[] = [];
async function turn<T>(run: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await run();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

const ask: AskOrder = (paragraph, questions) => {
  const id = JSON.stringify([paragraph, Object.values(questions).map((q) => q.criteria)]);
  const known = answers.get(id);
  if (known) {
    spent.reused++;
    return known;
  }
  const asked = turn(async () => {
    for (let i = 0; i < 5; i++) {
      if (spent.usd >= MAX_USD) throw new Stop(`reached the $${MAX_USD} limit`);
      const r = await fetch('https://api.typesafe.ai/v1/systemone', {
        method: 'POST',
        headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: { paragraph }, model: 'jev-latest', questions }),
      }).catch(() => null);
      if (r?.ok) {
        const body = (await r.json()) as {
          usage: { input_tokens: number };
          answers: Awaited<ReturnType<AskOrder>>;
        };
        spent.asked++;
        spent.usd += body.usage.input_tokens * USD_PER_TOKEN;
        appendFileSync(file('answers.jsonl'), `${JSON.stringify([id, body.answers])}\n`);
        return body.answers;
      }
      await new Promise((done) => setTimeout(done, 700 * 2 ** i));
    }
    spent.failed++;
    answers.delete(id);
    throw new Error('no answer after five tries');
  });
  answers.set(id, asked);
  return asked;
};

// ── One note ────────────────────────────────────────────────────────────────
type Note = Record<string, unknown> & { content?: unknown; provenance?: { authority?: string } };
const BODIES = ['parsed', 'deps_resolved', 'anchors_resolved'] as const;

/** Every string that differs, and a failure if anything but wording changed. */
function changes(before: unknown, after: unknown, found: [string, string][] = []) {
  if (typeof before === 'string' && typeof after === 'string') {
    if (before !== after) {
      const words = (s: string) => new Set(s.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
      const was = words(before);
      const is = words(after);
      const lost = [...was].filter((w) => !is.has(w));
      const added = [...is].filter((w) => !was.has(w));
      if (lost.length || added.length)
        throw new Error(
          `words changed: lost [${lost}] added [${added}] in ${before.slice(0, 120)}`,
        );
      found.push([before, after]);
    }
  } else if (Array.isArray(before) && Array.isArray(after) && before.length === after.length)
    before.forEach((x, i) => {
      changes(x, after[i], found);
    });
  else if (before && after && typeof before === 'object' && typeof after === 'object') {
    const a = before as Record<string, unknown>;
    const b = after as Record<string, unknown>;
    if (!isDeepStrictEqual(Object.keys(a), Object.keys(b))) throw new Error('fields changed');
    for (const k of Object.keys(a)) changes(a[k], b[k], found);
  } else if (!isDeepStrictEqual(before, after)) throw new Error('a value changed');
  return found;
}

const langOf = (key: string): ContentLang => {
  const l = key.split(':')[3];
  return l === 'fr' || l === 'es' || l === 'he' ? l : 'en';
};

async function fixed(
  key: string,
  raw: string,
): Promise<{ raw: string; diff: [string, string][] } | null> {
  const note = JSON.parse(raw) as Note;
  if (note?.provenance?.authority === 'human' || langOf(key) === 'he') return null;
  const bodies = Object.fromEntries(BODIES.filter((b) => note[b]).map((b) => [b, note[b]]));
  const after = await fixNote(bodies, langOf(key), ask);
  if (after === bodies) return null;
  const next: Note = { ...note, ...after };
  // `content` is the same note as text. Keep the two in step when they were.
  if (typeof note.content === 'string') {
    try {
      if (isDeepStrictEqual(JSON.parse(note.content), note.parsed))
        next.content = JSON.stringify(next.parsed);
    } catch {
      // Not the JSON of `parsed`: leave it.
    }
  }
  return { raw: JSON.stringify(next), diff: changes(bodies, after) };
}

// ── All of them ─────────────────────────────────────────────────────────────
const target = opt.write as Target | undefined;
const wanted = readFileSync(opt.keys, 'utf8').split('\n').filter(Boolean);
const done = new Set(
  target && existsSync(file('done.txt')) ? readFileSync(file('done.txt'), 'utf8').split('\n') : [],
);
let keys = wanted.filter((k) => !done.has(k));
if (Number(opt.limit)) keys = keys.slice(0, Number(opt.limit));
const batches: string[][] = [];
for (let i = 0; i < keys.length; i += 100) batches.push(keys.slice(i, i + 100));
const tally = { read: 0, changed: 0, paragraphs: 0, refused: 0, moved: 0 };
const started = Date.now();
let stop: Error | null = null;
if (!target) writeFileSync(file('examples.jsonl'), '');
const report = () =>
  JSON.stringify({ ...tally, ...spent, usd: spent.usd.toFixed(3) }) +
  ` ${Math.round((Date.now() - started) / 1000)}s`;

/** Save the changes of one batch. KV cannot write "only if unchanged", so each
 *  attempt looks again first and drops a note that has moved on. The gap left is
 *  the length of one write. */
async function save(changed: Map<string, { before: string; after: string }>): Promise<void> {
  let left = [...changed.keys()];
  appendFileSync(
    file('before.jsonl'),
    left.map((key) => `${JSON.stringify({ key, ...changed.get(key) })}\n`).join(''),
  );
  for (let attempt = 0; left.length; attempt++) {
    const now = await getRaw(left, target as Target);
    const same = left.filter((key) => {
      // Staging shows production's note until it has one of its own.
      const own = now.get(key);
      return target === 'staging' ? own === undefined : own === changed.get(key)?.before;
    });
    tally.moved += left.length - same.length;
    if (!same.length) return;
    try {
      await putRaw(
        same.map((key) => ({ key, value: changed.get(key)?.after ?? '' })),
        target as Target,
      );
      return;
    } catch (err) {
      if (attempt === 3) throw err;
      left = same;
    }
  }
}

await pool(batches, 8, async (batch, n) => {
  if (stop) return;
  const rows = await getRaw(batch, 'production');
  const changed = new Map<string, { before: string; after: string }>();
  const unfinished = new Set<string>();
  await pool([...rows], 15, async ([key, raw]) => {
    if (stop) {
      unfinished.add(key);
      return;
    }
    tally.read++;
    try {
      const f = await fixed(key, raw);
      if (!f) return;
      tally.changed++;
      tally.paragraphs += f.diff.length;
      changed.set(key, { before: raw, after: f.raw });
      if (!target)
        appendFileSync(file('examples.jsonl'), `${JSON.stringify({ key, diff: f.diff })}\n`);
    } catch (err) {
      unfinished.add(key);
      if (err instanceof Stop) stop = err;
      else {
        tally.refused++;
        appendFileSync(file('refused.txt'), `${key}\t${(err as Error).message}\n`);
      }
    }
  });
  if (target) {
    if (changed.size) await save(changed);
    const finished = batch.filter((k) => !unfinished.has(k));
    appendFileSync(file('done.txt'), finished.map((k) => `${k}\n`).join(''));
  }
  if (n % 50 === 0) console.log(`${n + 1}/${batches.length} batches`, report());
});
console.log(stop ? `STOPPED: ${(stop as Error).message}` : 'finished', report());
if (stop) process.exitCode = 1;
