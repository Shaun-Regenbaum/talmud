// Put notes back exactly as they were before fix.ts changed them.
//
//   bun undo.ts --out DIR --write production --keys notes.txt   some of them
//   bun undo.ts --out DIR --write production --all              every one
//
// A note saved again since then is left alone: it is newer than our change.
import { createReadStream, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { getRaw, type Put, putRaw, type Target } from './kv';

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    write: { type: 'string' },
    keys: { type: 'string' },
    all: { type: 'boolean', default: false },
  },
});
if (!values.out || values.write !== 'production')
  throw new Error('--out and --write production are required');
if (values.all === !!values.keys) throw new Error('say either --keys FILE or --all');
const target: Target = values.write;
// A missing file stops here, rather than being read as "all of them".
const only = values.keys
  ? new Set(readFileSync(values.keys, 'utf8').split('\n').filter(Boolean))
  : null;

type Saved = { key: string; before: string; after: string };
let batch: Saved[] = [];
let restored = 0;
let newer = 0;
async function flush() {
  if (!batch.length) return;
  const now = await getRaw(
    batch.map((b) => b.key),
    target,
  );
  const puts: Put[] = batch
    .filter((b) => now.get(b.key) === b.after)
    .map(({ key, before }) => ({ key, value: before }));
  if (puts.length) await putRaw(puts, target);
  restored += puts.length;
  newer += batch.length - puts.length;
  batch = [];
}
for await (const line of createInterface({
  input: createReadStream(join(values.out, 'before.jsonl')),
})) {
  if (!line) continue;
  const saved = JSON.parse(line) as Saved;
  if (only && !only.has(saved.key)) continue;
  batch.push(saved);
  if (batch.length === 100) await flush();
}
await flush();
console.log(`restored ${restored}, left alone because they are newer ${newer}`);
