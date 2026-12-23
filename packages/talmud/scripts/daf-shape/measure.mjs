// Measures daf shapes in a headless browser and writes one JSON object per
// line. Run with the `browse` CLI after building and serving the shape page
// (see README.md):
//
//   browse run measure.mjs -- <out.ndjson> [Tractate ...] [--tabs=4] [origin=<url>]
//
// With no tractates it measures every Bavli page (about 5,400). origin is the
// shape page's address (default http://localhost:5396). It takes no leading
// dashes: browse keeps an --origin flag for itself.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

export default async ({ context, args, log }) => {
  const out = args.find((a) => a.endsWith('.ndjson'));
  const tabs = Number(args.find((a) => a.startsWith('--tabs='))?.slice(7) ?? 4);
  const origin =
    args.find((a) => a.startsWith('origin='))?.slice('origin='.length) ?? 'http://localhost:5396';
  const only = args.filter(
    (a) => !a.startsWith('--') && !a.startsWith('origin=') && !a.endsWith('.ndjson'),
  );
  const done = new Set(
    existsSync(out)
      ? readFileSync(out, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((l) => {
            const r = JSON.parse(l);
            return r.error ? '' : `${r.tractate}:${r.page}`;
          })
      : [],
  );
  const pages = await context
    .browser()
    .newContext()
    .then(async (ctx) => {
      const p = await ctx.newPage();
      await p.goto(origin, { waitUntil: 'load' });
      const all = await p.evaluate(() => window.dafShapePages());
      await ctx.close();
      return all.filter(
        (x) =>
          (only.length === 0 || only.includes(x.tractate)) && !done.has(`${x.tractate}:${x.page}`),
      );
    });
  log(`${pages.length} pages to measure, ${done.size} already done`);
  const queue = [...pages];
  let finished = 0;
  const worker = async () => {
    const ctx = await context.browser().newContext({ viewport: { width: 1200, height: 900 } });
    const p = await ctx.newPage();
    await p.goto(origin, { waitUntil: 'load' });
    while (queue.length) {
      const batch = queue.splice(0, 10);
      const res = await p.evaluate((b) => window.measureDafShapes(b), batch);
      for (const r of res) appendFileSync(out, `${JSON.stringify(r)}\n`);
      finished += batch.length;
      if (finished % 200 < 10) log(`${finished}/${pages.length}`);
    }
    await ctx.close();
  };
  await Promise.all(Array.from({ length: tabs }, worker));
  log(`done: ${finished}`);
};
