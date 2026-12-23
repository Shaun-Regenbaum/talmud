// HebrewBooks answers Cloudflare Workers with 403, so the Worker cannot fetch
// a page it has not saved. This fetches pages from a machine HebrewBooks still
// answers, reads them with the Worker's own code, and writes a file for
// `wrangler kv bulk put` under the Worker's own cache keys:
//
//   node scripts/hebrewbooks/to-kv.mjs <out.json> <Tractate> [page ...]
//
// With no pages it takes every page of the tractate. It asks one page at a
// time with a pause between, and stops if a page fails.
import { writeFileSync } from 'node:fs';
import { iterAmudim } from '../../src/lib/sefref/amudim.ts';
import { fetchHebrewBooksDaf } from '../../src/lib/sefref/hebrewbooks/client.ts';
import { keyForHebrewBooks } from '../../src/worker/cache-keys.ts';

const [out, tractate, ...only] = process.argv.slice(2);
if (!out || !tractate) throw new Error('usage: node to-kv.mjs <out.json> <Tractate> [page ...]');
const pages = only.length ? only : [...iterAmudim(tractate)];
const entries = [];
for (const page of pages) {
  const daf = await fetchHebrewBooksDaf(tractate, page);
  if (!daf.main) throw new Error(`${tractate} ${page}: no Gemara in the HebrewBooks page`);
  entries.push({ key: keyForHebrewBooks(tractate, page), value: JSON.stringify(daf) });
  console.log(
    `${page}: Gemara ${daf.main.length}, Rashi ${daf.rashi.length}, Tosafot ${daf.tosafot.length}`,
  );
  await new Promise((r) => setTimeout(r, 400));
}
writeFileSync(out, JSON.stringify(entries));
console.log(`${entries.length} pages written to ${out}`);
