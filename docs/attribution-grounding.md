# Rishonim summaries that credit the wrong source

## What was reported

On Kiddushin 2a the "Rishonim on segment 1" summary said Rashi derives all three ways of betrothal from verses: money by a gezera shava, the document by a gezera shava between "going out" and "being", intercourse from "be'alah".

Two things are wrong.

1. The document derivation (ויצאה והיתה) is a hekesh, not a gezera shava. The Gemara says so on 5a.
2. Rashi on the mishnah says only וכולהו יליף מקראי, "all of this is learned from verses". He gives no verses and no method.

## Why it happened

The producer is `rishonim.synthesis` (`packages/talmud/src/worker/code-marks.ts`). It runs DeepSeek V4 Flash. For one segment it is given: that segment's commentary text (Rashi, Tosafot, Ramban and the rest, Hebrew and English), and the whole daf's Gemara text. It is told to "ground every claim in the supplied commentary text". Nothing checks that it did.

Reproduced on the live page text:

- The money gezera shava (גמר "קיחה" "קיחה") is in the Gemara on 2a, and in Tosafot. It is not in Rashi.
- "ויצאה והיתה" is in no text the model saw. It came from the model's memory.
- So the model took a Gemara point, added a remembered verse, mixed up the method, and wrote all of it as Rashi.

The output is stored in KV under `enrich:rishonim.synthesis:4:<instance>:<tractate>:<page>`, with a `recipe_hash` of the prompt.

## How common is it

I pulled 238 cached summaries from 22 dapim in 22 tractates, drew 60 spread across them, and had a model read the Hebrew source and judge every claim. I checked two of the judge's major findings by hand against the source (Gittin 2a and Bava Kamma 2a). Both held.

| | share of summaries |
|---|---|
| Clean | 35% (21 of 60) |
| Minor problem | 37% (22 of 60) |
| Major problem a learned reader would object to | 28% (17 of 60) |

Of the 275 claims, 22% had a problem. By type: wrong attribution 21 (a point credited to the wrong commentator, or to one who is not in the supplied text), other 34 (reversed or overstated meaning), wrong technical term 5.

So the reported case is not the main failure. The main failures are:

- crediting a point to the wrong commentator (Meiri's height rule given to the Yad Ramah, a Rosh who was never supplied);
- reversing a meaning (Tosafot say "leniency", summary says "stringency"; Ritva's vow takes effect, summary says it does not);
- turning a commentator who reports an answer and rejects it into one who holds it.

Naming the wrong derivation type was rare (5 claims in 60 summaries). Cross-daf leakage was not separately common in this sample; it showed up as claims with no source text.

Examples with the source text side by side are in `packages/talmud/evals/attribution/cases.json`.

## Options and results

Each option was run on the same 30 summaries that had problems plus 19 that were clean, regenerated now, and judged blind (labels shuffled). The last column weights those back to the random 60.

| Option | Extra cost per summary | Major errors | Any error | Reported case |
|---|---|---|---|---|
| Today (regenerated) | none | 28% | 68% | still wrong |
| Stricter prompt, same output | none | 22% | 66% | still wrong (names the verses) |
| Claims with copied quotes, quote checked by code | about 0 | 3% | 20% | clean |
| The same, plus a second model call to check each claim | about +$0.0003 | 3% | 15% | clean |

Cost: one summary costs about $0.0006 to generate. The checker adds about half that. This whole study, including four variants over 51 rows, cost about $0.10 in model calls.

What this says:

- A stricter prompt alone does not work. The model reads the rule and still does it. Regenerating today's prompt also changes results from run to run, so some of the 28% would move on their own.
- Making the model copy the exact words it relies on, and checking that those words are in the named commentator's text, removes almost all the major errors. It costs nothing extra, because the check is plain code.
- The second model call removes a few more. Its main value is catching a reversed meaning where the quote is real but the sentence is wrong.

What it costs in quality:

- Summaries get shorter (about 100 words, down from 155) and plainer. The judge scored usefulness 3.1 out of 5, down from 3.8.
- About 6% of claims are dropped for failing the check. Two of 51 summaries came out empty. An empty summary is better than a wrong one, but the reader sees less.

Not tried: a stronger model for the check only on flagged claims, a glossary-only check (it is already inside the grounded check, see below), and the user "report an error" button. The button is worth building next because it finds what no check finds, but it does not prevent anything.

## What I built

Behind `RISHONIM_GROUNDING=quotes` (unset by default, nothing changes):

1. `rishonim.synthesis` returns claims. Each has the source it is credited to, 3 to 12 words copied from that source's Hebrew, and one English sentence.
2. A check, `src/lib/check/attribution.ts`, runs after the model, with no model call. It drops a claim if the named source was not supplied, if the copied words are not in that source's text, or if the sentence names a derivation type or a d'oraita/d'rabbanan label the source does not use. The reader sees the sentences that passed. The dropped ones are stored with the reason.
3. A point from the Gemara must be labelled "Gemara", and its quote must be in the daf text. A point from a later daf cannot be quoted, so it is dropped.

Same cache key as today's producer, so turning the flag on changes nothing already cached. The recipe hash differs, so old entries show as stale.

The second-model check is only in the eval script (`run-eval.ts`), not yet in the worker. Adding it is a second call inside the same check step.

## Turning it on

1. Set `RISHONIM_GROUNDING=quotes` on the generator worker only.
2. Run `bun scripts/attribution-eval/rewarm-plan.ts Kiddushin:2a ...`. It prints how many summaries would be replaced and what that costs. Dry run by default.
3. Regenerate only after approval. It needs `--execute --approved-spend <usd> --include-dependents` and `STUDIO_SECRET`. A rewarm also rebuilds `biyun.essay`, which depends on this producer, and that cost is not in the estimate.

Rough size: about 10 summaries per daf, about 5,400 dafim, so about 54,000 summaries, about $30 for the summaries alone. Not verified against how many dafim are actually warmed.

## Other producers

- Talmud: `argument-move.commentaries`, `argument.synthesis`, and the tidbit and bi'yun essays also summarise commentary. Not measured. The same check can be added to each once it is shown to hold here.
- Tanach: Rishonim synthesis, midrash synthesis, the two source-question producers and section notes were mapped. None forbids naming a derivation type. The Rishonim synthesis passes only 600 characters of each commentator's Hebrew, and the two source-question prompts already say to attribute only to the supplied reference. `RUN_PORTS.runChecks` in `packages/tanach/src/worker/run-ports.ts` is where the same check would go.

## Limits of this study

- The judge is a model reading Hebrew, not a person. A rabbi should look at the 17 major cases.
- Judged on one model (DeepSeek V4 Flash) and one producer.
- One Hebrew text per commentator as Sefaria serves it. A commentator whose text Sefaria lacks cannot be checked.
- A real quote can still support a wrong sentence. The second call exists for that. 3% major errors remained after both.
