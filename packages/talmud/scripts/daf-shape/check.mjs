// Draws the saved print-based pages in a browser and reports lines that wrap
// and columns that run over each other. Run it in each browser the reader
// supports, with the shape page built and served as for measure.mjs:
//
//   browse run check.mjs --browser=firefox -- <shapes.ndjson> <report.ndjson> [width=520] [dpr=1] [every=1]
//
// every=20 checks one page in twenty. Tractate openings are always checked.
import { createReadStream, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

export default async ({ context, args, log }) => {
  const [shapes, report] = args.filter((a) => a.endsWith('.ndjson'));
  const opt = (name, fallback) =>
    args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1) ?? fallback;
  const width = Number(opt('width', 520));
  const every = Number(opt('every', 1));
  const ctx = await context.browser().newContext({
    viewport: { width: 1200, height: 900 },
    deviceScaleFactor: Number(opt('dpr', 1)),
  });
  const page = await ctx.newPage();
  await page.goto(opt('origin', 'http://localhost:5396'), { waitUntil: 'load' });
  const results = [];
  const check = async (batch) =>
    results.push(...(await page.evaluate(([b, w]) => window.checkDafShapes(b, w), [batch, width])));
  let batch = [];
  let n = 0;
  for await (const line of createInterface({ input: createReadStream(shapes) })) {
    if (!line) continue;
    const saved = JSON.parse(line);
    if (!saved.printed) continue;
    if (n++ % every !== 0 && !saved.shape.texts.main.includes('gdropcap')) continue;
    batch.push(saved);
    if (batch.length === 20) {
      await check(batch);
      batch = [];
    }
  }
  if (batch.length) await check(batch);
  await ctx.close();
  writeFileSync(report, results.map((r) => `${JSON.stringify(r)}\n`).join(''));
  const wraps = (r) => r.wraps.main.length + r.wraps.inner.length + r.wraps.outer.length;
  const count = (test) => results.filter(test).length;
  log(
    `${results.length} pages: ${count((r) => wraps(r) > 0)} with a wrapped line ` +
      `(${results.reduce((sum, r) => sum + wraps(r), 0)} lines), ` +
      `${count((r) => r.before > 0)} with columns over each other as saved, ` +
      `${count((r) => r.overlaps > 0)} once settled (the reader measures these), ` +
      `${count((r) => r.openings > 1)} with the opening word's box drawn twice`,
  );
};
