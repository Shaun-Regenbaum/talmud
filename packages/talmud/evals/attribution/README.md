# Attribution eval set

`cases.json`: 61 Rishonim summaries (22 dapim, 22 tractates), each with the exact source text the model saw, the summary that was cached on talmud.dev, and a claim-by-claim judgment. 51 were also regenerated under four variants and judged blind (labels shuffled, judge not told which fix made which). Includes the reported Kiddushin 2a case (`Kiddushin.2a.seg0`).

Judgments were made by a model reading the Hebrew source (Opus), not by a person. I checked two flagged claims by hand against the source; both held. Treat the numbers as a good estimate, not a ruling. A rabbi's pass over the 17 "major" cases would firm them up.

Re-run: `scripts/attribution-eval/` (`collect.ts`, `run-eval.ts`, `make-blind-files.py`, `score.py`). `run-eval.ts` costs about $0.002 per row on DeepSeek V4 Flash.
