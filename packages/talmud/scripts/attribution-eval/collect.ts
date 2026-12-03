/**
 * Pull cached Rishonim summaries from a live site and pair each with the exact
 * source text it was built from.
 *
 *   bun scripts/attribution-eval/collect.ts out.json Kiddushin:2a Berakhot:5b ...
 *
 * Read-only: GET /api/daf-view + the public Sefaria text API. No model calls.
 */
import { instanceIdOf } from '../../../core/src/cache/keys';

const BASE = process.env.SITE ?? 'https://talmud.dev';
const [out, ...dapim] = process.argv.slice(2);

async function gemara(tractate: string, page: string) {
  const r = await fetch(
    `https://www.sefaria.org/api/texts/${tractate}.${page}?context=0&commentary=0&pad=0`,
  );
  const j: any = await r.json();
  const flat = (x: any): string[] => (Array.isArray(x) ? x.flat(3).map(String) : []);
  return { he: flat(j.he), en: flat(j.text) };
}

const rows: any[] = [];
for (const d of dapim) {
  const [tractate, page] = d.split(':');
  const res = await fetch(`${BASE}/api/daf-view/${tractate}/${page}`);
  if (!res.ok) {
    console.error('skip', d, res.status);
    continue;
  }
  const view: any = await res.json();
  const pieces = view.pieces ?? {};
  const marks = pieces.rishonim?.parsed?.instances ?? [];
  let n = 0;
  // fetch the daf's own text only once a summary turns up (most pages have none cached)
  let g: Awaited<ReturnType<typeof gemara>> | null = null;
  for (const inst of marks) {
    const iid = await instanceIdOf(inst);
    const syn = pieces[`rishonim.synthesis::${iid}`]?.parsed?.synthesis;
    if (!syn) continue;
    g ??= await gemara(tractate, page);
    rows.push({
      id: `${tractate}.${page}.seg${inst.segIdx}`,
      tractate,
      page,
      segIdx: inst.segIdx,
      instance: inst,
      summary: syn,
      gemaraHe: g.he,
      gemaraEn: g.en,
    });
    n++;
  }
  console.error(d, 'marks', marks.length, 'paired', n);
}
await Bun.write(out, JSON.stringify(rows, null, 1));
console.error('wrote', rows.length, 'rows to', out);
