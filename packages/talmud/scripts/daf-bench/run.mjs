// Lays out a slice of the benchmark pages with our engine and saves each
// page's lines and a picture of the daf.
//   browse run run-ours.mjs -- <variant> <optionsJson> <start> <end>
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
export default async ({ context, args }) => {
  const ctx2 = await context
    .browser()
    .newContext({ viewport: { width: 600, height: 1200 }, deviceScaleFactor: 2 });
  const page = await ctx2.newPage();
  const [variant, optionsJson, start, end] = args;
  const dir = `/private/tmp/claude-501/s/148368194613/scratchpad/bench/${variant}`;
  mkdirSync(`${dir}/img`, { recursive: true });
  const pages = JSON.parse(
    readFileSync('/private/tmp/claude-501/s/148368194613/scratchpad/bench/pages.json', 'utf8'),
  ).slice(Number(start), Number(end));
  const options = JSON.parse(optionsJson);
  await page.goto('http://localhost:5395/', { waitUntil: 'load' });
  for (const p of pages) {
    const [res] = await page.evaluate(([p, o]) => window.layoutLines([p], o), [p, options]);
    const slug = `${p.tractate.replace(/ /g, '_')}-${p.page}`;
    if (!res.error)
      await page
        .locator('#host .daf-root')
        .screenshot({ path: `${dir}/img/${slug}.png` })
        .catch(() => {});
    appendFileSync(`${dir}/lines.ndjson`, `${JSON.stringify({ ...res, why: p.why })}\n`);
  }
  await ctx2.close();
};
