# Daf shapes

The server sends a daf page with the daf already drawn, so a phone shows it
before the app's code arrives. To draw it, the server needs each page's shape:
the spacer heights that give the columns their steps, and the text as drawn.
Only a browser can measure those. This folder measures every page once with
the reader's own code, styles and fonts, and saves the shapes to KV.

The measuring page only reads `/api/daf` (the daf text), so it cannot start
note writing or spend on AI.

1. Build the page: `DAF_SHAPE_OUT=/tmp/daf-shape npx vite build --config scripts/daf-shape/vite.config.ts`
   (run from `packages/talmud`).
2. Serve it, passing `/api/daf` to production: `node scripts/daf-shape/serve.mjs /tmp/daf-shape 5396`.
3. Measure: `browse run scripts/daf-shape/measure.mjs -- shapes.ndjson [Tractate ...] [--tabs=4]`.
   It skips pages already in the file, so it can be re-run after a stop.
4. Make upload files: `node scripts/daf-shape/to-kv.mjs shapes.ndjson /tmp/daf-shape-kv`.
5. Upload each file to the talmud CACHE namespace:
   `npx wrangler kv bulk put /tmp/daf-shape-kv-00.json --namespace-id <CACHE id from wrangler.toml> --remote`.

When the reader's text preparation (`src/client/prepareDaf.ts`), the daf's
CSS or its fonts change, bump `DAF_SHAPE_VERSION` in `src/lib/daf-shape.ts`
and measure again. Until then the server keeps drawing the old shapes, and
the reader swaps in its own drawing about a second later.
