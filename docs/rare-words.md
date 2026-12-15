# Rare words in the Tanach reader: how we know they are right

The Tanach reader underlines rare words. Tap one and a card says what the word means, how often it appears, and
where. This page says what "right" means for that card, how we measure it, and what has to be true before a
change goes live.

## What must be true

| | What must be true | How it is measured |
|---|---|---|
| 1 | The underline is on the right word | `scripts/check-words.mjs` runs the real placement code on every verse |
| 2 | The word really is rare | The same script compares our list with a second tagged Bible (STEPBible) |
| 3 | The count and the places are right | The same script recounts from the source |
| 4 | The meaning is right | Model readers judge it against the commentators (see below) |
| 5 | A note says what its source says | Two models re-read a fixed sample of 600 notes |
| 6 | The word has a checked meaning with a commentator behind it | Count of entries under `static/words/entries/` |

## The log

One row per release. Add a row whenever the list, the meanings or the entries change.

| Date | Words listed | 1 Right word | 2 Second Bible agrees | 3 Count right | 4 Meaning right / close / wrong | 5 Notes fine | 6 Checked entries |
|---|---|---|---|---|---|---|---|
| 2026-12-14 | 4,854 | 98.4% | not measured | 134 wrong | 30% / 46% / 24% | not measured | 0 |
| 2026-12-15 | 4,320 | 98.9% | 97.1% | all right | 50% / 47% / 2% | 95% | 0 |
| 2026-12-15 (checked meanings) | 4,320 | 98.9% | 97.1% | all right | not regraded | not regraded | 112 |
| 2026-12-15 16:08 UTC | 4,320 | 98.9% | 97.1% | all right | not regraded | not regraded | 320 |
| 2026-12-15 16:39 UTC (missing underlines) | 4,320 | 99.5% | 97.1% | all right | not regraded | not regraded | 407 |
| 2026-12-15 18:32 UTC | 4,320 | 99.5% | 97.1% | all right | not regraded | not regraded | 480 |

The two scores in column 4 come from the same 179 words, each judged by a referee model. The fixed test set below
replaces it once that set is settled.

The 480 checked entries cover 1,983 of 11,856 rare-word marks (16.7%). Of the 11,801 marks on the intended word, 1,979 have an entry (16.8%). All 1,341 quotes matched their cited passages. The longest checked meaning has ten words. The export contained 482 approved entries, adding 73 checked meanings to the 407 already on staging. The reader skipped two keys outside the rare-word list: 6485 and 7656. The first lacks the letter needed to distinguish its dictionary entry. The second is Shibah, the name of Isaac’s well in Genesis 26:33. All 407 earlier entries stayed unchanged. Underlines, counts, notes and agreement with STEPBible stayed the same.

Of the 4,320 listed words, STEPBible also calls 4,196 rare (97.1%). It counts more than ten uses for 55, calls 22 names and has no match for 47.

## How a checked meaning is made

No single model's word is taken for it.

1. **Two readers, alone.** Two models from different makers each get the word, every verse it appears in, what
   the classical commentators say there, and the Brown-Driver-Briggs entry. Each writes a short meaning and quotes
   the commentator it rests on. A script checks every quote letter for letter against the commentator's text.
2. **A referee.** A third model reads the same evidence and both answers, without knowing which model wrote
   which. It writes the entry it would sign and says whether it would show it to readers.
3. **A blind check with a planted mistake.** A model from yet another maker gets the referee's short meaning with
   no author named and says right, close or wrong. Every batch of twelve hides one meaning that belongs to a
   different word. A marker that passes the planted one has its whole batch thrown away and redone.

An entry goes to the site only if the referee passed it, a commentator states or implies the meaning, and the
blind check said right. Everything else is held, with the reason.

## The fixed test set

303 rare words, picked once at random across the whole Tanach (by how often the word appears, Hebrew or Aramaic,
and whether its root is common). Three models read each one alone and a referee settles it. The words and the
settled answers do not change. A new list, a new dictionary or new instructions for the readers are scored
against this set before anything else.

## Checking the markers

Line 4 is models marking models, so the markers are tested too. 120 meanings are marked blind by five models.
A quarter of them are planted: the meaning of a different word. A marker is trusted only if it catches the
planted ones and does not fail the meanings every reader and the dictionary agree on.

## The rule for going live

1. Run `scripts/check-words.mjs` before and after. Put both sets of numbers in the pull request.
2. No line in the table above may get worse.
3. Look at the card on staging before production.
4. Add a row to the log.

## What to fix next

Keep adding checked meanings, starting with the Torah. The placement check now finds 55 missing underlines across 43 dictionary words, down from 132 across 116. Three words lose every underline, down from thirteen. No underline lands on the wrong word. The build restored 77 missing marks and fixed the repeated word in Ezekiel 43:11. All 7,050 reachable notes stayed on exactly the same text. Of the 55 still missing, 31 forms are not printed, 12 face a word division or an unmatched neighboring word, and 12 need consonant changes beyond adding or dropping vav or yod. These remain unchanged. The two tagged Bibles disagree about 77 listed words. The notes flagged in the re-read also need attention.

Screenshots of restored underlines: [Exodus 26:24](images/rare-word-exodus-26-24.png) and [I Kings 6:4](images/rare-word-1-kings-6-4.png).

The readers, the referee and the markers run outside this repository. Their inputs, answers and scores are kept
in the Library; the build script takes their export as an argument.
