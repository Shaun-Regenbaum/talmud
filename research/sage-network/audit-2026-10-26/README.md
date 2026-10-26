# What the sage study had not checked yet, checked by hand (26 October 2026)

This folder holds a hand audit of the checks the study left open. I did every
mark here by reading the Hebrew and Aramaic in the local snapshot
(`research/sage-network/data`). No model API was called, no money was spent, and
no earlier data file was changed. Where an earlier answer existed, I marked
first from a sheet that showed only the passage, saved my marks, and only then
opened the earlier answer.

Each subfolder has the script that built its sheet, the sheet, my marks with a
reason for each one, and a comparison script and its output.

## What I checked, and what I found

| What | How many | Main result |
|---|---|---|
| Names the finder misses (`name-recall/`) | 435 sage-list names counted place by place; 246 misses read | 37 names are never found. Five causes, listed below. |
| The anchor names (`anchors/`, `brackets/`) | 296 anchor mentions read | Several anchors take in other men's mentions. |
| Pairs with no direction or no reading (`pairs/`) | 506 pairs read blind | The cheap tier holds up. The old family directions did not. |
| Disputed lone titles (`bare-titles/`) | 141 places read blind | I settle 88 of the 95 disputes. The doubtful names are real names. |
| Fresh test samples (`typing-heldout/`, `names-heldout/`) | 140 mentions, 56 passages | Close to the development numbers, with two new error types. |
| Follow-up passage challenge-17 (`challenge-17/`) | 20 Talmud quotes, 10 findings | Text-only review. Two corrections, one undercount. |

## 1. Names the finder misses

The study's own check (`18_anchor_recall.py`) counts 36 names and compares
totals. A total cannot see a name the finder cut short, because the short piece
still contains the name. So I checked place by place, over every Hebrew name in
the app's sage list (`count.py`). Of 105,538 places where a listed name is
printed, the finder covers 102,792. It cuts 1,197 short and misses 1,362.

63 names are found less than 90% of the time, and 37 of those are never found
at all. Examples: רמי בר חמא (0 of 230 places), רבי יהושע דסכנין (0 of 161),
אדמון (0 of 107), אבימי (0 of 80), אבטליון (0 of 59).

I read 246 sampled misses (`judgements.jsonl`). 230 are real misses, 15 are
not a person (קרנא is often "the principal sum", איו is often "where is"), and 1
cannot be settled. The real misses have five causes:

- A byname or place is dropped (96). רבי יצחק נפחא becomes רבי יצחק. רבן גמליאל הזקן
  becomes רבן גמליאל, the name of his grandson. רב דימי מנהרדעא becomes רב דימי.
- A name with no title is never started (71): רמי בר חמא, אבטליון, חנן המצרי.
- An unknown given name leaves only the title, which is then read as Rav or Rebbi
  (32). רב מרדכי, רבי טבלא and רב בר שבא all become a bare title.
- A מר name or an untitled name after a prefix letter is missed (23). למר זוטרא and
  דמר עוקבא are missed because the finder never peels a prefix off מר.
  וחייא בר רב is reported as רב alone, so Rav gets Chiya's words.
- "Son of" written as בנו של (8): רבי ישמעאל בנו של רבי יוחנן בן ברוקה becomes the
  famous רבי ישמעאל.

Many of these cuts join two different men under one name. That is the error the
study most needs to avoid.

## 2. The anchor names

ANCHORS.md picks names that "name one man". I read every anchor mention whose
next word could start a longer name, and every bare רבי יוחנן in the early texts
(`anchors/judgements.jsonl`). The 36-name check counts all of these as found.

- שמואל takes in שמואל הקטן, the early sage, 33 times, and the prophet twice.
- אביי takes in אביי בר אבין and אביי קשישא 27 times. Ketubot 94a sets Abaye and
  Abaye the Elder side by side, so the page itself says they are two men.
- רב דימי, which ANCHORS.md uses to tie the two timelines, takes in רב דימי מנהרדעא
  22 times. Avodah Zarah 11b quotes both Rav Dimis in one passage. It also takes in
  "Rav Dimi, brother of Rav Safra".
- עולא, another tie, takes in עולא ביראה 7 times. רב יהודה takes in Rav Yehuda of
  Diskarta and Rav Yehuda brother of Rav Sala.
- Bare רבי יוחנן is one man in the Bavli and the Yerushalmi. In the early texts it
  can point back to another Yochanan named in the same passage (Rabban Yochanan
  ben Zakkai, ben Nuri, ben Dahavai). The earlier identity readers found the same.
- 36 רבי יוחנן mentions sit inside ( ), where the editors delete or replace the
  name. In Mekhilta DeRabbi Shimon, ר' (יוחנן) [נתן] is one passage stored under
  18 page labels.

Across the whole text, 1,551 name mentions (0.9%) sit inside an editor's ( ) or
[ ] (`brackets/counts.json`). The finder treats them as plain mentions. By the
study's own rule, a place where editors changed the name is a disagreement about
who it was. It is not a plain mention.

## 3. Pairs with no direction or no reading

One blind sheet held 506 pairs: the 199 that nobody had read, the 187 family
and teacher pairs whose direction the final table blanks, and 120 random pairs
that rest on the cheap model alone (`pairs/`).

- **The cheap tier.** My kind matches the cheap model on 119 of 120. Only 2 of
  82 directed pairs run from B to A. That fits the earlier reader's count on other
  0.9-sure pairs (52 of 5,117). So reading these pairs as A acting on B is right
  about 97-99% of the time.
- **Family and teacher directions.** I give the same kind as the old reader on
  169 of 187. Where we both give a direction, the old direction breaks the settled
  rule (junior points to senior) on 47 of 160. The breaks are mixed inside the
  same batches, so blanking them was right. My 187 marks fill them.
- **The 199 open pairs.** I agree with the cheap model's top guess on 115 (58%).
  33 of the 199 are "nothing links them", an answer the cheap model never gives.

## 4. Disputed lone titles

The bare-title step left 95 places where the two readers disagreed. I side with
Fable 23 times and with Opus 19 times. Where both said "a name starts here" but
gave different names, I agree it starts a name 43 times. 7 the page cannot
settle (`bare-titles/compare.json`).

One pattern matters. In five places the page itself names the man: "משום דרב ומנו
רב ירמיה בר אבא" (Chullin 93a), "אמרית קדם רבי ומנו רבי חייא" (Shabbat 156a). One
reader marked these as Rav or Rebbi himself. I checked all 5,503 settled cases
for the same wording. Only 3 have it, and all 3 are right.

The "doubtful" recovered names all turn out to be names on the page: רבי כהן 15,
רבי סימן 8, רבי רדיפה 7, and so on. Two cautions remain. "כדברי רבי אימא לך"
(Niddah 14b) is "I will tell you as my teacher holds", not a Rabbi Imma. And
ברבי or בי רבי after a name is usually an honorific, not a second man.

## 5. Fresh test samples

CHECKSETS.md says the finder and typing were only scored on sets they had been
tuned on. I drew fresh samples with a new seed and left out every earlier item.

- **Typing**, 140 mentions. The kind matches the typing step on 124 (dev: 98.4%).
  Sage or not matches on 136 (dev: 99.5%). 9 of the 16 kind differences are one
  pattern: a book citation such as "(ירמיה ו' ד')" typed as the prophet. That does
  not change sage counts. The clear sage-or-not error is אדרבה ("on the contrary")
  typed as Rabbah.
- **Names**, 56 passages and 94 sage names. The finder found 93 (dev: 98 of 99) and
  drew the same edges on 91. It missed untitled יוסי. It reported 17 things that
  are not names (dev: 2), such as לוי for the tribe and רבה in פרה ורבה. Typing
  removes 16 of them. One survives: "רבי פרנסני" ("my master, feed me", Avot
  DeRabbi Natan 3) is stored as a sage.

These references have one marker, me. CHECKSETS.md asks for two.

## 6. Follow-up passage challenge-17

Its review was cut off in September. Its commentary sources are not on this
machine, so I reviewed only what the Talmud text can check
(`challenge-17/review-text-only.json`). 17 of 20 Talmud quotes match, and one
more matches once my checker handles quote marks. Two points need changes:

- F4 says the Davidson edition reads משקי לי and the Vilna line reads משקי ליה.
  Davidson's own unpointed text reads ליה. Only the pointed version reads לי.
- F6 counts one act without speech in 65a:9-10. There are at least four.

## What Shaun has to decide

1. **Fix the finder?** Section 1 lists five kinds of hole, and section 5 adds
   "TITLE + verb". Fixing them means code changes and a rerun of the finder, which
   needs no model. The pairs and typing for changed mentions would need reading
   again.
2. **Change ANCHORS.md?** Either keep שמואל, רבי יוחנן, רב דימי and עולא as anchors
   once the finder keeps their bynames, or limit them (for example, bare רבי יוחנן
   only in the Bavli and the Yerushalmi).
3. **Editor brackets.** Should a name inside ( ) count as a mention? Should both
   readings be stored as a disagreement?
4. **Use my marks?** The 506 pair marks and 88 settled lone titles are ready to
   merge as a new source. I did not write them into `data/`.
5. **A second marker** for the fresh test samples, if those numbers go into the
   paper.
6. **Still not done**, because each needs the network or a paid run: the 14
   follow-up passages never started, the aggadata Background audit, the identity
   join answers left on the Hetzner box, and a full review of challenge-17.
