# How notes are formatted for the reader

Saved notes mix languages. A model may write `Rabbi Yochanan (רבי יוחנן)` in one paragraph, `רבי יוחנן (Rabbi Yoḥanan)` in the next, and only `Rabbi Yochanan` in a third. Readers should see one style, in both apps and in every language.

One function does this: `formatProse` in `packages/core/src/text/prose.ts`. Saved text goes in and the text on screen comes out. Nothing else rewrites a note after it is saved. One step before saving can turn a backwards Hebrew mention round (see below).

## What the reader sees

- The first time a paragraph names a sage, a work or a term, it shows the Hebrew, then the reader's language: `רבי יוחנן (Rabbi Yochanan)`.
- After that it shows the Hebrew alone. A one-word term that is an ordinary word, like "halachic", stays in the reader's language.
- A quotation has its Hebrew inside the quote marks and its meaning after: `'מאותו היום' (from that day)`.
- A term's meaning is given in parentheses once per paragraph.
- Each name has one spelling in each language. French always writes Yohanan and Rachi. Spanish always writes Rabí and Guemará.
- Hebrew notes are shown exactly as saved.

When no rule is sure which words a Hebrew parenthesis belongs to, the text stays as the model wrote it.

## Getting the order right before a note is saved

The rules above cannot always tell where a phrase starts. In "ate the unleavened bread (מצה)", is it "bread" or "unleavened bread"? That takes a judgment, so it is made once, on the server, before a new note is saved (`packages/talmud/src/worker/word-order.ts`). A small model picks the phrase from a list, or says the Hebrew is not a translation. It never writes text. When it is not sure, or cannot be reached, the note is saved as it was written.

Only sentences are changed. Titles, suggested questions and other short labels are left out, because the site finds other notes by their exact words.

`packages/talmud/scripts/word-order` runs the same step over notes saved before it existed.

## Why text never changes after it is drawn

Earlier versions drew a paragraph, then asked the server about it, then drew it again. A third of the paragraphs on a page changed wording while people were reading them.

Now everything the function needs is there before the first draw:

- the text itself;
- the lists built into the app (`hebraize.ts`, `hebrewTerms.ts`, `knownPairs.ts`);
- the page's own names and terms. The Talmud reader builds this list from the same `/api/daf-view` response that carries the notes (`pageProse` in `dafViewStore.ts`). Tanach uses its own list of people, places and standing words, the same for every chapter (`packages/tanach/src/lib/tanachNames.ts`), and the terms that come with the weekly portion.

While a new page is still being written, its list grows. A paragraph already drawn keeps its wording (`packages/talmud/src/client/prose.ts`), and new paragraphs use the longer list.

Do not add a request, an effect or a model call to this path. If the formatter needs to know something new, put it in a list that arrives with the text.

## Where things are

All in `packages/core/src/text/`:

| File | What it holds |
|---|---|
| `prose.ts` | The order of the steps. Start here. |
| `languages.ts` | Everything that differs between English, French and Spanish. A new language is one new entry. |
| `phrases.ts` | What counts as the same word: `Yoḥanan` and `Yochanan`, `רש"י` and `רש״י`, `ר׳` and `רבי`. Links to sages use it too. |
| `mentions.ts` | The rule for first and later mentions. |
| `pairs.ts` | Which words a Hebrew parenthesis belongs to, and what one paragraph teaches the rest of the page. |
| `glosses.ts` | Dropping a meaning that was already given. |
| `wordOrder.ts` | Finding a mention that is still backwards, and turning it round. Used when a note is saved. |
| `hebraize.ts` | Known spellings of terms, works and commentators, and small repairs. |
| `knownPairs.ts` | Phrases and their Hebrew, collected from our own saved notes. |

Each app has one small file that calls it: `packages/talmud/src/client/prose.ts` and `packages/tanach/src/lib/prose.ts`. In Talmud, components use `proseText` for a paragraph. In Tanach they use `noteText` or `noteIn` for a paragraph, and `proseText` or `proseIn` for a title, a button or a map label, where "משה (Moses)" would not fit. For a name standing alone as a label, the Talmud reader has `nameText`, which fixes the spelling and adds no Hebrew.

## Tanach's names

Tanach's list works in one direction. "Moses" in a note gets משה, but משה standing in a note is not taken for Moses, because the letters of a name are often an ordinary word: אדם is Adam, and אָדֹם is "red". These entries carry `localOnly`. They also need their exact letters, so Авраам is never taken for Аврам, and they skip references ("Isaiah 6:1") and joined words ("Nile-fed").

Leave a name off the list if it has two Hebrew forms, like Haran (חרן the city, הרן the brother), or if it is usually an ordinary word.

## Common changes

- **A person, place or word in Tanach has no Hebrew.** Add a line to `packages/tanach/src/lib/tanachNames.ts`, with its spelling in all five languages.
- **A commentator or work is missing.** Add it to `COMMENTATORS` in `hebraize.ts`.
- **A term's Hebrew lands on the wrong words.** Add the right words to its line in `knownPairs.ts`.
- **A name is spelled two ways in French or Spanish.** Add a line to `spellings` in `languages.ts`.
- **A Hebrew spelling collides with an ordinary word.** Add it to `ordinary` for that language. Spanish "halla" means "finds" and is not challah.

Saved notes, prompts and cache keys do not change when these rules change. The new rules apply to every saved page at once. `/api/daf-view` and the MCP server return notes as saved.

## Where the known pairs came from

Until December 2026 a small model (Jev) was asked about each paragraph when a reader opened it. It had labelled 46,476 paragraphs. `knownPairs.ts` keeps the terms it gave the same answer for in at least four paragraphs, and one-word names on the same rule.

Checked against 2,000 of those answers, the rules pick the same words for 574 of 620 names, leave 45 as written and differ on one. For terms they pick the same words 702 times in 1,421, leave 690 as written and differ on 29. So about half of older terms still read "unleavened bread (מצה)" in the order the model chose. The known list was built from the same answers, so the term figure describes what readers see and is not a held-out test.

## Tests

- `packages/core/tests/prose.test.ts` covers the rules in all three languages, and odd inputs that once made a pattern run for 12 seconds.
- `packages/talmud/tests/client/prose-stable.test.tsx` checks that a drawn paragraph never changes and that formatting sends no request.
- `packages/talmud/tests/one-prose-formatter.test.ts` fails if any other file in either app starts formatting notes.
