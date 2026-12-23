// Turns measure.mjs output into files for `wrangler kv bulk put`, each under
// the bulk request limit:  node to-kv.mjs <in.ndjson> <out-prefix>
import { createReadStream, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { dafShapeKey } from '../../src/lib/daf-shape.ts';

const [input, prefix] = process.argv.slice(2);
const LIMIT = 50 * 1024 * 1024;
let file = 0;
let size = 0;
let batch = [];
const flush = () => {
  if (!batch.length) return;
  writeFileSync(`${prefix}-${String(file).padStart(2, '0')}.json`, JSON.stringify(batch));
  file += 1;
  batch = [];
  size = 0;
};
let skipped = 0;
// Read line by line: a whole Shas of shapes is larger than one string can be.
for await (const line of createInterface({ input: createReadStream(input) })) {
  if (!line) continue;
  const r = JSON.parse(line);
  if (r.error) {
    skipped += 1;
    continue;
  }
  const value = JSON.stringify(r);
  if (size + value.length > LIMIT) flush();
  batch.push({ key: dafShapeKey(r.tractate, r.page), value });
  size += value.length;
}
flush();
console.log(`${file} file(s) written, ${skipped} page(s) skipped for errors`);
