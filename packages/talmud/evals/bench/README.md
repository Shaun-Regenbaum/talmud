# Model benchmark

Tests for choosing and checking models. Code marks every answer, except the Kollel questions, where a judge model compares the answer to the scholar's.

| Task | What the model does | Items | Where the key comes from |
|---|---|---|---|
| `rules` | Name the interpretive rule a Hebrew/Aramaic passage uses (gezera shava, hekesh, kal vachomer, binyan av, ribui/miut, gezerat hakatuv). Two tiers: `marked` (the passage names the rule) and `masked` (the naming word is replaced by `___`). | 242 (22 on hold) | Sefaria search for the rule's name in the Bavli (`seed/rule-candidates.json`). Masked items were checked by three independent reviewers, and the majority view was applied. |
| `planted` | Say whether a commentator's text supports a claim. Claims that passed a quote check, then changed by code: credited to a source whose text lacks the quote (`wrong-source`), or a direction word flipped (`reversed`). | 251 | Built by `scripts/bench/build-items.py`. |
| `abbrev` | Expand a Talmudic abbreviation. | 36 | Hand-written, with every accepted expansion listed. |
| `holds` | Given a Tur and Beit Yosef passage, the views, and the authorities named, say which view each authority holds. | 29 debates, 153 placements | The Beit Yosef benchmark by Vizel and Guez (private, see below). Authorities are numbered so a Hebrew name never has to be written back as a JSON key. |
| `kollel` | Answer a review question about a daf, with the Hebrew daf (Gemara, Rashi, Tosafot) supplied. | 788 questions from 17 dafim | Kollel Iyun HaDaf review answers (private, see below). A judge model from a lab that is not among the models tested marks each answer. |
| `shiur` | Like `kollel`, but the questions are written from a transcript of a shiur on the daf. The key is what the speaker says. | 49 from two shiurim | Made by `extract-shiur.py` (private, see below). Two models write items and check each other; code checks every quote is in the transcript. |
| `judgecheck` | Tests the judge: a reference answer must be marked correct against itself and wrong against another question's answer. | 2 per question | Same as `kollel`. |
| `frgen` | Write grounded Rishonim claims in English or French. French is checked for house spellings, Hebrew-first names, "vous", real French, and Hebrew copied from the source. | 61 segments | `evals/attribution/cases.json` and `french-directive.txt` (copied from `packages/core/src/cache/lang.ts`). Needs the quote check from the Rishonim grounding change. |

Every item has `review`: `code` (the key follows from how it was built), `sample-check`, `needs-review`, `authors` (the source's authors wrote the key) or `kollel`.

## Private items

The `holds` and `kollel` items are built from other people's texts: the Beit Yosef benchmark (no licence file) and Kollel Iyun HaDaf (dafyomi.co.il, all rights reserved). They are written to `evals/bench/private/`, which git ignores. Never commit that folder.

Build them from packages/talmud:

```
# 1. Fetch review pages (one request every 30 seconds, the site's crawl delay), one tractate at a time
bun scripts/scrape-dafyomi.mjs --tractate Chullin --types review --from 76 --to 80
# 2. Get the Gemara, Rashi and Tosafot Hebrew for those tractates from the Sefaria bulk export, saved as
#    <folder>/<Tractate>.{gem,rashi,tos}.json (no spaces in the tractate name), then
python3 -I scripts/bench/build-kollel.py <folder>
# 3. Clone github.com/Avraham2048/NLP_Benchs_for_LLM, then
python3 -I scripts/bench/build-holds.py <clone>
```

### Shiur questions

A shiur gives questions that need real reading of the daf, with a key a person said. Keep the recordings, transcripts and items under `evals/bench/private/`.

```
# 1. Get the audio from a source that allows it (a publisher's podcast feed works; the YUTorah site blocks scripts)
# 2. Transcribe: about 2 cents an hour of audio
python3 -I scripts/bench/transcribe-shiur.py <audio.mp3> evals/bench/private/chullin76.txt
# 3. Write and cross-check questions: about 35 cents a shiur
python3 -I scripts/bench/extract-shiur.py evals/bench/private/chullin76.txt evals/bench/private/items76.json
# 4. Write the kept items (the daf must also be built by build-kollel.py), then run TASKS=shiur
python3 -I scripts/bench/build-shiur.py Chullin.76=evals/bench/private/items76.json
```

The key is what the speaker says, not what is true. A model can answer well and differently, so read this tier as a way to compare models with each other. YUTorah's terms allow personal educational copies and forbid derivative works: keep these items private.

## Run

`LIMIT=60 EVAL_MODEL=<openrouter id> bun scripts/bench/run.ts out.json` from `packages/talmud`. The key comes from `OPENROUTER_API_KEY` or `packages/talmud/.dev.vars`.

- `EVAL_PROVIDER` sets the gateway's provider routing the way the worker sends it, for example `{"sort":"price","allow_fallbacks":true,"require_parameters":true}`. Without it the gateway spreads calls over about 20 hosts at very different prices. My first cost numbers for V4.1 Flash were 10 times too high for this reason. The run prints which hosts answered.
- `EVAL_REASONING` sets the reasoning option (some models refuse `{"enabled":false}`).
- `TASKS` and `LANGS` choose a slice. `EVAL_JUDGE` sets the judge (default `google/gemini-4-carbon`, which is run with low reasoning: at the default setting it spent its whole token budget thinking and returned nothing).
- Rebuild the other items: `python3 -I scripts/bench/build-items.py`. Re-collect rule passages: `python3 -I scripts/bench/collect-rules.py`.
- Scoring code and tests: `src/lib/eval/score.ts`, `tests/eval/score.test.ts`.

## Judging real summaries (the test that decides the writer)

The question tests above ask models about a daf. They do not judge written summaries. To compare models as summary writers, rewrite real segments and have judges from other labs mark them blind:

```
# 1. Read cached summaries for random dapim (read-only, never generates). Only about 1 in 3 random pages has any.
bun scripts/attribution-eval/collect.ts pool.json Berakhot:10a Sukkah:20a ...
# 2. Rewrite each segment on each model (quote check on, no extra calls)
EVAL_QUOTES_ONLY=1 EVAL_MODEL=<id> bun scripts/attribution-eval/run-eval.ts pool.json ids.json gen-<name>.json
# 3. Blind files: the live summary and each model's rewrite, labels shuffled, model names hidden
python3 -I scripts/bench/blind-models.py pool.json ids.json blind mapping.json cached gen-a.json=a gen-b.json=b
# 4. Two judges from labs that are not among the models compared (about $3 and $2.50 for 60 segments)
python3 -I scripts/bench/judge-blind.py blind <judge model> judge-1.json
python3 -I scripts/bench/judge-blind.py blind <other judge model> judge-2.json
# 5. Score: major-error share with an interval, informativeness, and how often the judges agree
python3 -I scripts/bench/score-judged.py mapping.json judge-1.json judge-2.json
```

First result (60 random segments): the live summary had a major error in 31 of 60 by both judges' count; the quote-checked rewrites in 4 to 7 of 60, whichever of three models wrote them. The judges agreed on "major or not" 79% of the time and on the exact verdict 59%, so read the rates as soft and the ranking as firm.

## Lessons from the first runs

- Do not ask a model to write a Hebrew name with a quote mark (רמב"ם) as a JSON key. Two models broke on it and looked far worse than they are. Number the items.
- When a model writes the questions, make it copy a quote for each and check the quote in code. One model's quotes were real 14 times in 30 (it paraphrased); the other's 38 in 39.
- A sample taken from sorted files is biased. `LIMIT` takes a seeded shuffle.
- Spend a few cents checking the judge on known answers before trusting its scores.

## Known gaps

- No `wrong-rule` planted items yet (the in-repo sources rarely name a rule next to a claim). Planted claims are in English only. The `planted` "supported" keys come from summaries a model judged clean and should be spot-checked.
- The `holds` key was written by two students. Both strong models disagree with it on 14 of 153 placements. Review those before treating the key as settled.
- The judge was checked on easy controls only, not on close calls.
- `kollel` covers 17 dafim in four tractates. `shiur` covers two shiurim by one speaker, and nobody has read its keys yet.

