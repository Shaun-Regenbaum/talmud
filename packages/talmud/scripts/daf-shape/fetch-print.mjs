// Downloads TorahLM's printed-page layout for every daf they publish
// (https://torahlm.org/daf/api), for the shape tool to fit pages to:
//
//   node scripts/daf-shape/fetch-print.mjs <dir> [--reverse]
//
// --reverse walks the tractates from the end, and --start=<id> begins at
// that tractate, so more copies can run alongside the first.
// Writes <dir>/<tractate id>/<amud>.json, the API's answer as it came. Pages
// already saved are skipped, so it can be re-run after a stop. It asks one
// page at a time with a pause between, to be gentle with their server.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv.slice(2).find((a) => !a.startsWith('--'));
const reverse = process.argv.includes('--reverse');
if (!dir) throw new Error('usage: node fetch-print.mjs <dir>');
const API = 'https://torahlm.org/json/daf';
const PAUSE_MS = 150;
const headers = { 'user-agent': 'talmud-daf-shape-tool' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Every amud from first to last, e.g. 2a, 2b, 3a ... 64a. */
function amudim(first, last) {
  const out = [];
  let n = Number.parseInt(first, 10);
  let side = first.endsWith('b') ? 'b' : 'a';
  for (;;) {
    const amud = `${n}${side}`;
    out.push(amud);
    if (amud === last || n > 200) return out;
    if (side === 'a') side = 'b';
    else {
      side = 'a';
      n += 1;
    }
  }
}

const list = await fetch(`${API}/tractates`, { headers }).then((r) => r.json());
let saved = 0;
let missing = 0;
const startAt = process.argv.find((a) => a.startsWith('--start='))?.slice(8);
let tractates = reverse ? [...list.data.tractates].reverse() : list.data.tractates;
if (startAt)
  tractates = tractates.slice(
    Math.max(
      0,
      tractates.findIndex((t) => t.id === startAt),
    ),
  );
for (const { id, first, last } of tractates) {
  mkdirSync(join(dir, id), { recursive: true });
  for (const amud of amudim(first, last)) {
    const file = join(dir, id, `${amud}.json`);
    if (existsSync(file)) continue;
    // A slow answer can fail mid-read as well as before it starts: retry both.
    let body = null;
    let published = true;
    for (let attempt = 0; attempt < 4 && body === null; attempt++) {
      try {
        const res = await fetch(`${API}/${id}/${amud}`, { headers });
        if (res.ok) body = await res.text();
        else if (res.status === 404) {
          published = false;
          break;
        } else await sleep(2000 * (attempt + 1));
      } catch {
        await sleep(2000 * (attempt + 1));
      }
    }
    if (body !== null) {
      writeFileSync(file, body);
      saved += 1;
    } else if (!published) missing += 1;
    else console.log(`${id} ${amud}: gave up after retries`);
    await sleep(PAUSE_MS);
  }
  console.log(`${id}: done (${saved} saved so far, ${missing} not published)`);
}
console.log(`finished: ${saved} saved, ${missing} not published`);
