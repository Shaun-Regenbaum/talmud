# Sage study: open checks audit (started 2026-10-26)

Branch `research/usage-sage-review-20261026`, from `origin/staging` at 8eb1637.
Outputs go in `research/sage-network/audit-2026-10-26/`. Nothing in `data/` or
any earlier marked file is edited. No model API is called. Every mark below is
my own reading of the Hebrew and Aramaic in the local snapshot
(`research/sage-network/data`, a link to the main checkout's data folder).

Rules I am holding to (from the study's memory notes): the Talmud is a
literary text; a name is not a person; "said to" does not mean they met; a
variant reading at one spot means editors disagreed about who it was; the pair
kinds were written without direction; a random check set misses rare holes;
numbers measured on the set you tuned on look better than fresh ones.

## What is still open, and where I found it

| # | Open item | Where it is recorded | Can I do it from local files, with no paid call? |
|---|---|---|---|
| 1 | **8,762 pairs have no direction.** These are the pairs where the cheap model was at least 0.9 sure. It was never asked which man acts on which. | `23_pairs_final.py` docstring; METHOD.md "Direction" | Yes. Mark a random sample by hand, and count what the stronger reader already said about other 0.9-sure pairs. |
| 2 | **187 family and teacher pairs lost their direction.** They were read before batch 19, when the guide had not yet said what direction means for these two kinds. The final table blanks them. | `23_pairs_final.py` (`DIRECTION_SETTLED_FROM = 19`) | Yes. Mark all 187. |
| 3 | **199 pairs have no reading at all** ("open"). | `plan/relationship-ontology.md` table; `pairs-final.jsonl` | Yes. Mark all 199. |
| 4 | **95 lone titles (רב, רבי, ר', מר) where the two readers disagreed**, plus three names the bare-title step "recovered" that look doubtful: רבי כהן, רבי אביי, רבי רדיפה. | memory note on bare titles (PR #674); `bare-titles.jsonl` source `readers-disagree` | Yes. Be the third reader. |
| 5 | **The name finder and the typing step were only ever scored on sets they were tuned on.** CHECKSETS.md: "The held-out sets are not drawn yet." The pair step got a held-out set and dropped from 82% to 68%. The finder (98 of 99) and typing (98.4%) never had that test. | CHECKSETS.md | Yes. Draw fresh seeded samples that exclude every earlier set, mark them myself, then score. |
| 6 | **The missing-name check covers only 36 names.** It found Resh Lakish at zero before it was fixed. No one has run the same count over every common name. Known misses are listed but not counted: names behind joined prefixes (ולר"ע, אדר' יוסי), ר''ע, untitled patronymics (רמי בר חמא), "the Great" after a name, groups (רבנן). | METHOD.md; `18_anchor_recall.py`; memory note name-coverage-v18 | Yes. Count text against finder output for every frequent name, with no model, then read samples of each hole. |
| 7 | **The anchor list was never rechecked against the identity readings.** ANCHORS.md says a name comes off the list if it turns out to cover more than one man. Both identity readers (2026-09-28) found 4 groups for רבי יוחנן and 2 for רבי יונה. ANCHORS.md still lists both as "one man". | ANCHORS.md; `Sandbox/2026-09-27-identity-top200/back` | Yes. Read the passages behind the extra groups and say whether each is a finder cut or a real second man under the bare name. |
| 8 | **Follow-up passage challenge-17 (Ketubot 65a:9) was never reviewed.** The review was cut off by a session limit. 37 of 38 have reviews. | memory note; `followup-v1/cases/challenge-17` has no `review.json` | Partly. Its saved commentary sources are not in git (they live in the R2 lake). I can check only its quotes from the Talmud text itself. |
| 9 | 14 queued follow-up passages never started (challenge-19 to 29, random-bavli-01, 04, 06). | `followup-v1/queue.json` | No. Each needs commentaries and translations fetched from the web. |
| 10 | Aggadata "Background" text is written from model memory and was never audited. Parallels were fixed in #680, but 18 of 96 were still wrong after the fix. | memory note aggadata-parallels-grounding | No. The text lives in the site's cache, and reading it could start a paid generation. Shaun decides. |
| 11 | Identity "join" readings (45 tasks) and third reads of 18 split names finished on the Hetzner box on 2026-09-28 but were never copied back or compared. | memory note; `Sandbox/2026-09-27-identity-top200/join/*` has no answers | No. Needs the server. |
| 12 | 12 frozen held-out passages (`heldout-v2`). | heldout-v2/README.md | Leave alone. They are kept clean for testing the next reader. |
| 13 | 717 story-passage readings never run; the site's 25,172 name readings waiting for a decision. | memory note; commit 8eb1637 | No. Needs model runs or the live database. |
| 14 | 952 pairs where all three readers differed. | PR #684 | Closed. Shaun accepted them as known mistakes on 2026-09-27. |

## Plan, in order of what each costs and what it can show

1. (6) Count every frequent name in the text against the finder. No reading needed. Read samples of each hole.
2. (7) Anchors: read the passages behind the extra רבי יוחנן and רבי יונה groups.
3. (1) Direction in the 0.9-sure pairs: count the reader's earlier marks; then mark a fresh random 120 blind.
4. (2) The 187 family and teacher directions.
5. (3) The 199 open pairs.
6. (4) The 95 disputed lone titles and the three doubtful recovered names.
7. (5) Held-out typing sample, then held-out name sample.
8. (8) Text-only check of challenge-17, if time allows.

Blind marking: for items where an earlier answer exists, I build a sheet that
shows only the passage, mark it, save my marks, and only then open the earlier
answer to compare.

## Progress log

- 2026-10-26: inventory written (this file).
- Item 6 done (`audit-2026-10-26/name-recall/`). Place-by-place count over 435
  sage-list names printed in the text: 102,792 places found, 1,197 cut short,
  1,362 missed. 63 names are found less than 90% of the time; 37 of them are
  found zero times (רמי בר חמא 0 of 230, אבטליון 0 of 59, רבי יהושע דסכנין 0 of
  161). I read 246 sampled misses: 230 real, 15 not a person, 1 unclear. Five
  causes: byname dropped (96), untitled name (71), given name unknown so only
  the bare title is kept and read as Rav or Rebbi (32), untitled or מר name
  after a prefix letter (23), "son of" written בנו של (8).
- Item 7 done (`audit-2026-10-26/anchors/`). Read 296 anchor mentions picked by
  the word after them, plus every bare רבי יוחנן in the early texts. The
  36-name check counts these as found. Of them, 104 are cut-off names of other
  men (שמואל הקטן 33, אביי בר אבין and אביי קשישא 27, רב דימי מנהרדעא 26),
  41 are editor-deleted or editor-added readings, 2 are the prophet Samuel, and
  9 are bare names that point to a different man (mostly רבי יוחנן in early
  texts). `audit-2026-10-26/brackets/`: 1,551 name mentions (0.9%) sit inside
  an editor's ( ) or [ ]; the finder treats them as plain mentions.
- Items 1-3 done (`audit-2026-10-26/pairs/`). One blind sheet of 506 pairs
  (199 open, 187 family/teacher with blanked direction, 120 random cheap-tier),
  shuffled with neutral numbers; I marked all of them before opening key.json.
  Cheap tier: my kind matches the cheap model on 119 of 120 (the one miss is
  "וכן אמר", same view said twice, which it called cites). Only 2 of 82 directed
  pairs run B-to-A, close to the earlier reader's 52 of 5,117 on other 0.9-sure
  pairs. So reading the cheap tier as A-to-B is right about 97-99% of the time.
  Family/teacher pairs: same kind as the old reader on 169 of 187. Where both say
  kin or teacher and both give a direction, the old direction disagrees with the
  settled rule (junior to senior) on 47 of 160, mixed inside the same batches, so
  blanking them was right; my 187 marks fill them. Open pairs: I agree with the
  cheap model's top guess on 115 of 199 (58%); 33 of the 199 are "nothing links
  them", which the cheap model never says.
- Item 4 done (`audit-2026-10-26/bare-titles/`). Blind sheet of 141 lone
  titles: the 95 the two readers disputed plus all 46 places behind the
  word-like recovered names. Disputed: I side with Fable 23 times and with Opus
  19 times; where both said "cut" but gave different names I agree it is a cut
  43 times; 7 the page cannot settle. Opus marked "alone" (read as Rav or Rebbi)
  where the page itself says who is meant ("ומנו רב ירמיה בר אבא", "ומנו רבי
  חייא", "ומנו לוי"): 5 such cases; only 3 settled "alone" cases have ומנו after them, and
  all 3 are right. Doubtful names: all 46 are used as names on the page (רבי
  כהן 15, רבי סימן 8, רבי רדיפה 7, ...). Two cautions: "רבי אימא" is also "Rebbi:
  I will say" (Niddah 14b), and "ברבי / בי רבי" is often an honorific, not a
  second person; 18 of my marks are that honorific.
- Item 5 done. Typing (`audit-2026-10-26/typing-heldout/`): 140 fresh mentions,
  same strata as typing-dev, new seed, every dev item left out (the first draw
  failed to exclude them because dev items carry no position; fixed and redrawn
  before reading). Same kind as the typing step 124 of 140 (dev said 98.4%);
  sage-or-not 136 of 140 (dev 99.5%). 9 of the 16 kind misses are book
  citations such as "(ירמיה ו' ד')" typed as the prophet instead of a book;
  the clear sage-or-not error is אדרבה typed as Rabbah. Names
  (`audit-2026-10-26/names-heldout/`): 56 fresh passages (seed 20261026, pilot
  and dev2 left out), 94 sage names marked by me alone. The finder found 93
  (dev: 98 of 99), 91 with the same edges; it missed untitled "יוסי". It
  reported 17 non-names (dev after fixes: 2); the typing step removes 16 of
  them; "רבי פרנסני" ("my master, feed me") survives as a fake sage.
  Caution: one marker, not two as CHECKSETS.md requires.
- Item 8 done, text only (`audit-2026-10-26/challenge-17/review-text-only.json`).
  20 Talmud quotes in the dossier: 17 match the local text, 1 more matches once
  my checker handles ״ marks, 2 differ. F4: the dossier says Davidson reads
  משקי לי, but Davidson's unpointed text reads ליה like Wikisource; only the
  pointed version reads לי. F6 counts one act without speech; 65a:9-10 has at
  least four. F8's Yevamot quote prints בְּרַתֵּיה where both local editions read
  ברתא. Commentary-based findings (F3, F11, the Rashi parts) are not reviewed.

## Where things stand (end of 2026-10-26 session)

- Summary for Shaun: `research/sage-network/audit-2026-10-26/README.md`.
- All JSON in the audit folder is formatted with the repo's Biome
  (`biome ci research/sage-network/audit-2026-10-26` is clean). If you rerun a
  compare or count script, run `biome format --write` on the folder again.
- Research tests: `uv run --offline --with jsonschema==4.25.1 python -m unittest
  discover -s research/sage-network/tests` ran 982 tests, OK.
- Nothing was pushed, no PR was opened, no data file, database or lake was
  written, and no model API was called.
- To resume: the open decisions are listed at the end of the audit README. The
  next useful hand work, if wanted: a second marker for `typing-heldout/` and
  `names-heldout/` (blind, from `sheet.txt` and `sample.json` only), and reading
  the 7 lone titles I left as unclear with a wider window.
