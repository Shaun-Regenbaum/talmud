// Draws the saved print-based pages in a browser and reports lines that wrap
// and columns that run over each other. Run it in each browser the reader
// supports, with the shape page built and served as for measure.mjs:
//
//   browse run check.mjs --browser=firefox -- <shapes.ndjson> <report.ndjson> [width=520] [dpr=1] [every=1]
//
// every=20 checks one page in twenty. Tractate openings are always checked.
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';

import { regressions } from './regressions.ts';

export default async ({ context, page: sessionPage, driver, args, log }) => {
  const [shapes, report] = args.filter((a) => !a.includes('=') && a.endsWith('.ndjson'));
  const opt = (name, fallback) =>
    args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1) ?? fallback;
  const smoke = args.includes('smoke');
  if (!smoke && (!shapes || !report))
    throw new Error('Provide shapes and report paths or use smoke');
  const width = Number(opt('width', 520));
  const every = Number(opt('every', 1));
  const reference = opt('baseline');
  if (reference === '') throw new Error('Provide a baseline report path');
  if (smoke && (reference || opt('width') !== undefined || opt('every') !== undefined))
    throw new Error('Smoke checks use the saved width and no baseline or sampling');
  if (!Number.isFinite(width) || width <= 0 || !Number.isInteger(every) || every <= 0)
    throw new Error('Use a positive width and a positive integer sampling interval');
  if (!smoke && [shapes, reference].some((path) => path && resolve(path) === resolve(report)))
    throw new Error('Choose a separate output file');
  if (reference && every !== 1) throw new Error('Compare full runs only');
  const baseline =
    reference &&
    readFileSync(reference, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  // Native Safari gives us one automation window. The daf itself has a fixed
  // CSS width, independent of the window, but the display controls its density.
  if (driver && opt('dpr') !== undefined)
    throw new Error('Native Safari uses the display pixel density. Omit dpr.');
  const ctx = driver
    ? null
    : await context.browser().newContext({
        viewport: { width: 1200, height: 900 },
        deviceScaleFactor: Number(opt('dpr', 1)),
      });
  const page = ctx ? await ctx.newPage() : sessionPage;
  await page.goto(opt('origin', 'http://localhost:5396'), { waitUntil: 'load' });
  if (driver)
    log(await page.evaluate(() => ({ browser: navigator.userAgent, dpr: devicePixelRatio })));
  if (smoke) {
    const fixture = (name) =>
      JSON.parse(
        readFileSync(
          new URL(`../../tests/fixtures/berakhot-2a-${name}.json`, import.meta.url),
          'utf8',
        ),
      );
    const result = await page.evaluate(
      ([reader, plan]) => window.checkBerakhot(reader, plan),
      [fixture('reader'), fixture('plan')],
    );
    await ctx?.close();
    log(JSON.stringify(result));
    if (result.before || result.overlaps || result.openings !== 1)
      throw new Error('Berakhot 2a has overlapping columns or a broken opening');
    return;
  }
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
  await ctx?.close();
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
  if (baseline) {
    const failures = regressions(baseline, results);
    if (failures.length)
      throw new Error(`${failures.length} layout regressions\n${failures.slice(0, 20).join('\n')}`);
  }
};
