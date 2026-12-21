/**
 * build-yerushalmi-flow.mjs — builds the commentary flow plan for Yerushalmi
 * Berakhot: which commentary notes each printed page shows in its side columns,
 * with notes that do not fit running over onto the next page, as in print.
 * See src/lib/yerushalmi-flow.ts for the rule.
 *
 * Run from packages/talmud:
 *
 *   node scripts/build-yerushalmi-flow.mjs
 *   node scripts/build-yerushalmi-flow.mjs --pages saved-pages.json   (reuse a fetch)
 *   node scripts/build-yerushalmi-flow.mjs --save-pages saved-pages.json
 *
 * It fetches every Vilna page from Sefaria (about 135 pages, a few minutes,
 * slowly, because Sefaria refuses bursts), then writes
 * src/lib/data/yerushalmi-flow-berakhot.json. Rebuild it when the page loader,
 * the commentaries or the room rule change.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const TRACTATE = 'Jerusalem Talmud Berakhot';
const OUT = 'src/lib/data/yerushalmi-flow-berakhot.json';
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};

const server = await createServer({
  configFile: false,
  root: process.cwd(),
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true },
  // Only modules are loaded here; skip scanning the app's pages for dependencies.
  optimizeDeps: { noDiscovery: true, entries: [] },
});
try {
  const daf = await server.ssrLoadModule('/src/worker/yerushalmi-daf.ts');
  const source = await server.ssrLoadModule('/src/worker/yerushalmi-source.ts');
  const { vilnaPageNumber } = await server.ssrLoadModule('/src/lib/yerushalmi-daf.ts');

  const savedPath = arg('--pages');
  const saved =
    savedPath && existsSync(savedPath) ? JSON.parse(readFileSync(savedPath, 'utf8')) : null;
  const catalog =
    saved?.catalog ?? daf.parseVilnaCatalog(await daf.fetchDafSource(daf.VILNA_INDEX_URL));
  const pages = { ...(saved?.pages ?? {}) };
  const incomplete = (p) =>
    !p || p.error || p.commentaries?.some((c) => c.availability === 'unavailable');

  for (const label of catalog.pages) {
    for (let attempt = 0; incomplete(pages[label]) && attempt < 5; attempt++) {
      try {
        pages[label] = await daf.loadYerushalmiDaf(catalog, label);
      } catch (err) {
        pages[label] = { error: String(err) };
      }
      await new Promise((r) =>
        setTimeout(r, incomplete(pages[label]) ? 4000 * (attempt + 1) : 300),
      );
    }
    if (incomplete(pages[label]))
      throw new Error(`${label}: could not load the page and both commentaries`);
  }
  if (arg('--save-pages')) writeFileSync(arg('--save-pages'), JSON.stringify({ catalog, pages }));

  const labels = [...catalog.pages].sort((a, b) => vilnaPageNumber(a) - vilnaPageNumber(b));
  const plan = source.buildFlowPlan(
    TRACTATE,
    labels,
    labels.map((l) => pages[l]),
  );
  writeFileSync(OUT, `${JSON.stringify(plan, null, 2)}\n`);
  console.log(`wrote ${OUT}: ${labels.length} pages`);
} finally {
  await server.close();
}
