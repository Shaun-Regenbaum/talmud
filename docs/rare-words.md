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
| 2026-12-15 17:36 UTC (word positions) | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 436 |
| 2026-12-15 18:32 UTC | 4,320 | 99.5% | 97.1% | all right | not regraded | not regraded | 480 |
| 2026-12-15 19:25 UTC (staging sync) | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 487 |
| 2026-12-15 20:24 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 708 |
| 2026-12-15 20:49 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 891 |
| 2026-12-16 07:43 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 2,045 |
| 2026-12-16 08:09 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 2,122 |
| 2026-12-16 08:37 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 2,209 |
| 2026-12-16 09:34 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 2,350 |
| 2026-12-16 13:11 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 2,392 |
| 2026-12-16 13:39 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 2,523 |
| 2026-12-16 14:07 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 2,652 |
| 2026-12-16 14:33 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 2,703 |
| 2026-12-16 18:18 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 2,773 |
| 2026-12-16 18:45 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 2,892 |
| 2026-12-16 19:10 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 2,983 |
| 2026-12-16 19:43 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 3,075 |
| 2026-12-16 21:24 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 3,139 |
| 2026-12-16 23:19 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 3,360 |
| 2026-12-16 23:46 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 3,465 |
| 2026-12-17 02:16 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 3,847 |
| 2026-12-17 02:42 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 3,874 |
| 2026-12-17 07:37 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 3,909 |
| 2026-12-17 09:13 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 3,968 |
| 2026-12-17 09:51 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 4,111 |
| 2026-12-17 14:30 UTC | 4,320 | 99.99% | 97.1% | all right | not regraded | not regraded | 4,116 |

The two scores in column 4 come from the same 179 words, each judged by a referee model. The fixed test set below
replaces it once that set is settled.

The 4,116 checked entries cover 11,175 of 11,856 rare-word marks (94.3%), up from 11,165 marks (94.2%). All of these marks land on the intended word. All 11,455 quotes matched their cited passages. The longest checked meaning has ten words. The export contained 4,365 approved entries. The reader skipped 249 keys outside the rare-word list: eight lack the letter needed to distinguish their dictionary entry, sixteen are names, one is mostly used as a name, and 224 are Aramaic words used more than twice. The fresh export adds five checked meanings. All 4,111 earlier checked entries stayed unchanged. Underlines, counts, notes and agreement with STEPBible stayed the same.

The import restored a longer version of the Shadal quote on Numbers 31:16:1 (key 4560). A Latin phrase in it matched the forbidden-name scan. We kept the already committed shorter quote and explanation. Its citation, checked meaning and summary are unchanged. The final diff passes the scan.

The check still flags 16 meanings as possible names because they start with capital letters. "I am in dread; or, wherever I turn" (6323) is newly flagged, while "Shushan-eduth" (7802) now has a lowercase checked meaning. The name checks based on the source text and dictionaries stayed the same. Ten lettered dictionary entries still share a meaning with another entry under the same number. Two checked meanings still match the wording filed under the whole dictionary number: "vomit" (6892 a) and "how?" (349 c). Their exact dictionary entries say "what is vomited up" and "How?", and their quoted commentators support the checked meanings.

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
   From 2026-12-16 a batch also carries a harder planted meaning: a real word shown with the site's old
   meaning, which the referee and every reader had called wrong. It is measured only and does not void a batch.
4. **A second referee for held words.** When the first referee refuses a word, or the blind check says close,
   another referee model looks at it again with the first decision in front of it. A word the commentators
   disagree about can pass if the entry says who reads it which way. The newer decision replaces the older one,
   and a blind check counts only for the exact meaning it marked.

An entry goes to the site only if the referee passed it, a commentator states or implies the meaning, and the
blind check said right. Everything else is held, with the reason.

## Where the whole list ended

All 4,600 rare words had been read by both readers and judged by a referee by 2026-12-17. 4,116 of the 4,320
listed words show a checked entry, and 1,158 of those entries say the meaning is uncertain. The other 204 listed
words keep the dictionary meaning. Counted over all 4,600 words, 235 are not ready: two referees refused 105, the
blind check said close on 60, 40 rest on the dictionary alone, in 29 the listed uses are not all one word, and
one still waits for its blind check.

A second marker, from a different maker than the first, then repeated all 371 blind-check batches. This was a
measurement only and changed no entry. Both markers caught the planted meaning in every batch. The first caught
the harder planted meaning 228 times in 228 and the second 227 times. Of 3,676 ready words the second marker
called 3,622 right, 54 close and none wrong. The first marker is the stricter of the two: it called 323 words
close that the second called right.

## Tidying the card text

On 2026-12-21 the text on the cards was tidied. Nothing about which meanings are shown changed.

1,762 entries had two paragraphs that overlapped, because they were written at two stages of the checking. One
writer merged each pair into a single paragraph. A script checked that no name, verse or Hebrew word had been lost
or added. A second reader, from another maker, then compared each new paragraph with the two old ones. 1,700
passed and now show one paragraph. The other 62 keep their two paragraphs, because the second reader still
questioned the merge.

335 short meanings carried a verse, a book or a commentator's name, such as "be gathered together; Isaiah 60:9:
hope for, or gather". They were rewritten to give only the senses, with the same writer, script and second reader.
324 were changed. The other 11 keep the old wording.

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

Keep adding checked meanings, starting with the Torah. Position addresses now place
11,855 of 11,856 source marks on the intended word, with none on a wrong word.
The 54 restored marks include written/read forms that share one printed word, so
they do not all add a separate visible underline. All 7,049 reachable notes remain
on exactly the same text. Counts and places are unchanged. The placement change
kept all 407 checked entries. Later exports brought the total to 4,116, with every
earlier checked meaning unchanged. All 11,455 quotes match their passages.

Only Isaiah 27:2 remains missing. Its source word חמד and printed word חמר have
different dictionary meanings. We do not put one word's card on the other.
A changed verse fingerprint, wrong position or a second missing mark now fails
`check-words.mjs`. Tests also check all committed positions against saved verse text.
The two tagged Bibles still disagree about 77 listed words.

The re-read of 600 notes found 20 where two readers, working alone, pointed at the
same words as wrong. Those 20 were corrected on 2026-12-16: a view was credited to
the wrong commentator, a note said more than its source, or a verse number was wrong.
A second reader then checked every corrected note against its passages.

The other 6,457 notes were re-read on 2026-12-17. One reader read them all and
questioned 674. A second reader then read all 674 alone, and a third read most of
them. In 297 notes at least two readers objected, nearly always to the same words.
Those 297 were corrected: 296 were reworded and one was removed, because no source
carried its point. A second reader checked every corrected note against its
passages. Where that reader found something still wrong, the note was corrected
again and checked again.

On 2026-12-18 one reader read every note again, as the notes then stood, with more
time for each. Of the 297 corrected notes it passed all but 14, and two further
readers found nothing wrong in 13 of those. It also questioned 91 notes that had
not been corrected. Two further readers, working alone, then read every questioned
note. Where one of them objected as well, the note was corrected on 2026-12-19:
37 notes in all, 37 reworded and 0 removed. A second reader
checked each of those corrections against its passages.

Screenshots of position placement: [Daniel 1:8](images/rare-word-placement-daniel-1-8.png) and [Ruth 3:14](images/rare-word-placement-ruth-3-14.png).

Screenshots of restored underlines: [Exodus 26:24](images/rare-word-exodus-26-24.png) and [I Kings 6:4](images/rare-word-1-kings-6-4.png).

The readers, the referee and the markers run outside this repository. Their inputs, answers and scores are kept
in the Library; the build script takes their export as an argument.
