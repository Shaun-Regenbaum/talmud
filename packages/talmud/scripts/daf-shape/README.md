# Daf shapes

The server sends a daf page with the daf already drawn, so a phone shows it
before the app's code arrives. To draw it, the server needs each page's shape:
the spacer heights that give the columns their steps, and the text as drawn.
Only a browser can measure those. This folder measures every page once with
the reader's own code, styles and fonts, and saves the shapes to KV.

The measuring page only reads `/api/daf` (the daf text), so it cannot start
note writing or spend on AI.

Where TorahLM publishes the printed page's layout (https://torahlm.org/daf/api),
the page is fitted to it instead: the saved shape then carries a print plan
(the printed line breaks, spacer heights and type sizes), and the reader draws
the daf from that plan (`src/lib/daf-render/core/printed.ts`). Pages whose text
differs from the print, pages with diagrams, and pages TorahLM does not
publish keep the measured shape. TorahApp is credited on the About page; the
plan also carries the page's own TorahApp link.

1. Fetch the printed layouts (once; about 5,400 pages, an hour at a gentle
   pace): `node scripts/daf-shape/fetch-print.mjs ~/data/talmud/torahlm-daf`.
   It skips pages already saved. A second copy with `--reverse` can run alongside.
2. Build the page: `DAF_SHAPE_OUT=/tmp/daf-shape npx vite build --config scripts/daf-shape/vite.config.ts`
   (run from `packages/talmud`).
3. Serve it, passing `/api/daf` to production and the printed layouts:
   `node scripts/daf-shape/serve.mjs /tmp/daf-shape 5396 https://talmud.dev ~/data/talmud/torahlm-daf`.
4. Measure: `browse run scripts/daf-shape/measure.mjs -- shapes.ndjson [Tractate ...] [--tabs=4]`.
   It skips pages already in the file, so it can be re-run after a stop.
5. Make upload files: `node scripts/daf-shape/to-kv.mjs shapes.ndjson /tmp/daf-shape-kv`.
6. Upload each file to the talmud CACHE namespace (the KV lives in the PropheX
   account, so set `CLOUDFLARE_ACCOUNT_ID` to it):
   `npx wrangler kv bulk put /tmp/daf-shape-kv-00.json --namespace-id <CACHE id from wrangler.toml> --remote`.

Before uploading, check the shapes in each browser (they are fitted in one, and
each sets type a little differently):
`browse run scripts/daf-shape/check.mjs --browser=firefox -- shapes.ndjson report.ndjson`.
It counts wrapped lines and pages whose columns run over each other. The reader
makes the same check (`core/printed-settle.ts`) and measures such a page
instead, but the server's first drawing does not.

A page whose text is not yet on production (a source fix waiting for release)
is measured against staging: pass staging as the server's upstream in step 3
and its port as `origin=http://localhost:<port>` in step 4.

When the reader's text preparation (`src/client/prepareDaf.ts`), the daf's
CSS or its fonts change, bump `DAF_SHAPE_VERSION` in `src/lib/daf-shape.ts`
and measure again. Until then the server keeps drawing the old shapes, and
the reader swaps in its own drawing about a second later.

## Check for overlapping columns before replacing saved pages

After steps 2 and 3, run these from packages/talmud. The quick check uses
the saved December 25 plan and the real Berakhot 2a text in tests/fixtures.
It needs no downloads. It fails if the opening is missing or doubled, if
columns overlap, or if the reader abandons the printed layout.

```sh
for browser in chromium firefox; do
  browse run scripts/daf-shape/check.mjs --as=none --browser="$browser" -- smoke || exit 1
done
```

For a full comparison, point candidate at the new shapes or use the same
shapes to test a change to the reader. Use a previous full report from the
same browser, width and pixel density. Keep the original reports separate.

```sh
base="$HOME/data/talmud/daf-shapes-2026-12-25"
candidate="$base/shapes.ndjson"
for browser in chromium firefox; do
  browse run scripts/daf-shape/check.mjs --as=none --browser="$browser" -- \
    "$candidate" "/tmp/check-$browser.ndjson" "baseline=$base/check-$browser.ndjson" || exit 1
done
```

The comparison fails if a page gains overlaps on the first drawing or after
the reader shrinks tight lines. It also flags missing printed pages, duplicate
pages and broken opening boxes. Read the named pages before replacing anything.
Pages already using the measured layout are outside this check. A wrapped line
alone is reported but does not fail the comparison.

The regular test suite checks the saved text, opening and line counts, and
replays the Firefox failure counts. Run the browser checks separately to
measure where the letters actually land.

## Check the installed Safari on a Mac

Use a version of `browse` with native Safari support. With permission to open
a visible window, run the same Berakhot check after steps 2 and 3.

```sh
browse run scripts/daf-shape/check.mjs --browser=safari --headed --as=none -- smoke
```

Safari needs Allow Remote Automation in its developer settings. It uses the
Mac display's pixel density. For a full run, replace `smoke` with the shapes
and report paths and allow extra time with `--max-seconds=900` before `--`.
Keep a separate reference report for that Safari version and display.
This checks desktop Safari. An iPhone still needs its own check.
