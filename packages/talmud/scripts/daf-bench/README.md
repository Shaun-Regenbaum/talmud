# Daf layout benchmark

Work in progress. Measures how closely the reader's daf matches the printed
Vilna page: which word ends each line, which line each word is on, and how
many lines each column has. The answer key is TorahLM's Daf Layout API
(https://torahlm.org/daf/api), checked against HebrewBooks' page scans.

- `pages.json`: 128 test dafim across every layout type and edge case.
- `fetch-truth.py`: fetches TorahLM's layout and the HebrewBooks scan for each page.
- `main.ts` + `index.html`: a page that lays out a daf with the reader's code and
  reports its lines. `flow.ts` is the print-driven mode: our own float/spacer
  engine with printed line breaks and spacer heights read from the print.
  `printed.ts` holds the word alignment (and an absolute-positioning test
  that is not used).
- `run.mjs`: `browse run` driver; `metrics.py`: scores a run.

Paths in the scripts point at a scratch folder; adjust before reuse.
