# Turning older notes the right way round

New notes get their Hebrew put first before they are saved (`src/worker/word-order.ts`). These scripts run the same code over notes saved before that existed. They are for a one-time clean-up.

```bash
export CLOUDFLARE_ACCOUNT_ID=...            # the account that holds the CACHE namespace
export TYPESAFE_KEY_FILE=/path/to/key       # a file, so the key is never on a command line

bun fix.ts --keys notes.txt --out DIR                      # look only: writes DIR/examples.jsonl
bun fix.ts --keys notes.txt --out DIR --write production   # change them
bun undo.ts --out DIR --write production --keys some.txt   # put some back, or --all
```

`notes.txt` has one cache key per line. A run that stops can be started again with the same `--out`: it skips what is done and never asks about the same paragraph twice. `--usd` caps what it may spend (1 dollar unless you say otherwise).

What keeps it safe:

- Every note is copied to `DIR/before.jsonl`, exactly as stored, before it is changed. Keep that file.
- Only the order of words may change. If a word would be lost or added, the note is refused and listed in `DIR/refused.txt`.
- Only sentences are touched. Titles, names, themes, verse references, suggested questions and other short labels are not, because the site finds other notes by them.
- A note a person wrote is never touched.
- A note that was saved again while the script was deciding is left alone. KV has no "write only if unchanged", so a gap of a second or two remains during the write itself.

Run it on a machine with a good connection. Reading every note is about 12 GB.
