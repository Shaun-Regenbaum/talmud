# The data: what ships, what is cached, and how to fix it

There are three kinds of data. Some ships in the repository. Most of what the reader shows is generated and lives in a cache that is not in the repository. Both can be corrected, by different paths.

## What ships in the repository

| Path | What it is | Where it came from |
| --- | --- | --- |
| `packages/talmud/src/lib/data/rabbi-places.json` (1.2 MB) | The sage registry: 1,334 rabbis, 6,084 name aliases, each with a place and a region | Built by `packages/talmud/scripts/build-rabbi-places.py` from Sefaria's topic API (`type=person`) |
| `rabbi-hierarchy.json`, `rabbi-family.json`, `rabbi-orientation.json` (same directory) | Teacher and student links, family links, and each sage's orientation | Built by the `build-rabbi-*` scripts from the app's own admin endpoints |
| `curated-yerushalmi-parallels.json` | A handful of hand-checked Bavli to Yerushalmi parallels | A Sefaria sheet collection, CC-BY |
| `packages/talmud/static/dafyomi/` | One daf of study material from Kollel Iyun HaDaf, with a NOTICE | dafyomi.co.il; the rest is fetched at runtime and cached |
| `packages/talmud/src/lib/terms/registry.ts` and `hebrewTerms.ts` | The bilingual terms registry: Hebrew identity, transliteration, English, gloss | Hand-written |
| `packages/talmud/src/lib/typing/` | Section typing profiles and the statement spine | Code, hand-written |
| `packages/tanach/src/worker/gazetteer.ts` | Place names with coordinates for the maps | Built by `packages/tanach/scripts/build-gazetteer.mjs` |
| `packages/talmud/tests/fixtures/` | Captured real inputs and outputs: golden anchors, output schemas, one daf of study aids, the rabbi identity benchmark (`rabbi-pin-bench.json`) | Captured from production or from the sources, with provenance in each file |
| `research/pilot-v1/` | 24 pages of Hebrew source text for the accuracy comparison in `docs/research-plan.md`, with hashes | Sefaria, William Davidson Edition, CC-BY-NC, per-record URL and capture time |

Rebuilding: the data scripts are exposed as package scripts, for example `pnpm --filter talmud rebuild-rabbi-places` and `pnpm --filter talmud build-rabbi-hierarchy`. Read the script header before running one; several need a running worker or a scraping cache.

## What lives in the cache

Every generated note (background, argument maps, halacha, sage identities, places, verses, parallels, questions, translations) lives in a Cloudflare KV namespace, one per app. It is not in the repository and is not exported as a dump. It is reachable through the public read API, which is how the reader itself gets it and how the MCP server exposes it.

The key grammar is in `packages/core/src/cache/keys.ts` and is frozen. Each entry carries provenance: the producer, the recipe hash, the input content hashes, the model, and the cost.

## Reading the data as a researcher

All read endpoints are public and need no key.

- One daf, everything cached: `GET https://talmud.dev/api/daf-view/Berakhot/2a`
- The segmented text: `GET /api/daf/Berakhot/2a`
- The daf's links to other dapim: `GET /api/links/Berakhot/2a`
- Coverage across a tractate (which notes exist on which daf): `GET /api/spine-coverage/Berakhot`
- The sage registry: `GET /api/sages-index`, then `GET /api/rabbi/:slug` and `GET /api/rabbi-observations/:slug`
- The producer registry as deployed: `GET /api/marks` and `GET /api/enrichments`
- Freshness: `GET /api/stale/:id/:t/:p` and `GET /api/dependents/:id`

For bulk work, walk `spine-coverage` per tractate and then `daf-view` per daf. Please pace requests; the site runs on a small budget. Notes that do not exist yet are reported as cold, not generated on your behalf, unless you ask with `?generate=1`.

## Correcting data

Human corrections outrank everything the machine produces. Today there are two ways to make one.

**Report it.** Open an issue with the "Wrong or misplaced note" template. Give the tractate and page, which note, what is wrong, and a source that shows the right answer. A report with a checkable source is fixed fastest. Reports without one get the `needs source` label.

**Fix it in the repository.** For the data that ships here, open a pull request that edits the file and cites the source in the description. Good candidates: a sage's place or generation in `rabbi-places.json`, a missing alias, a wrong coordinate in the gazetteer, a term in the terms registry, a curated parallel.

For the generated notes, the fix is usually to a producer's prompt, schema, or placement rule, followed by a regeneration of the affected pages. That is a normal code change; see `docs/framework.md` for how producers are declared and `code-style.md` for the cache-key rule.

What does not exist yet: a way to write a human correction directly into the cache. The store already refuses to overwrite an entry marked as human-authored (`packages/core/src/store/artifact-store.ts`), but nothing writes such entries. Building that path is on the [roadmap](roadmap.md).

## Photos of the finds (tanach)

Each archaeological find in `packages/tanach/src/lib/archaeology.ts` may have a photo. The photos first came from each Wikipedia article's lead image, and some were wrong: a map of Israel for a fort, a modern town for a potsherd, a Greek papyrus for Egyptian love songs.

So a photo is shown only after a model that can see has looked at it. `packages/tanach/scripts/check-find-photos.mjs` sends each photo, with the find's name and description, and asks what the picture actually shows, whether that is the find, and whether it helps. The answers are saved in `packages/tanach/src/lib/findPhotos.ts`:

- `list`: the photo shows the find and still reads as a thumbnail. Shown in the list and in the opened find.
- `detail`: it helps only at full size (a wide scroll, the site an object came from). Shown in the opened find; the list shows an icon.
- `none`: it is not the find, or does not help. The reader shows an icon for the kind of thing it is: something written, a scroll, a dig site or a small object.

When a shown photo is of something near the find (the ruins an object came from, a drawing of it), the opened find captions it with what it shows, not with the find's name. Those captions are written by hand in `packages/tanach/src/lib/findCards.ts`, in English and Hebrew, and a test asks for one for every such photo.

After adding a find or changing a photo, run the script (it needs `OPENROUTER_API_KEY`, and costs under a cent a photo). A test fails while any photo is unchecked. To overrule a verdict, change its `use` in `findPhotos.ts` and say why in `why`.

## Licenses of the sources

- **Sefaria** texts and links: each text carries its own license from Sefaria (public domain, CC-BY, or CC-BY-NC, depending on the edition). The research snapshots are William Davidson Edition, CC-BY-NC.
- **HebrewBooks**: used for the printed-page typography reference.
- **Kollel Iyun HaDaf** (dafyomi.co.il): copyright theirs. The material is used as a study source with attribution and links back, not redistributed as a copy. The NOTICE next to the shipped daf has the terms.
- **daf-renderer**: MIT, by Dan Jutan and Shaun Regenbaum.
- **The code in this repository**: MIT (see `LICENSE`).

## What not to do

- Do not scrape dafyomi.co.il faster than its `robots.txt` allows (`Crawl-delay: 30`), and do not commit the scraped HTML. `scripts/.cache` is gitignored for that reason.
- Do not redistribute Kollel Iyun HaDaf content as a standalone set.
- Do not add generated notes to the repository as fixtures unless they are real captured output with provenance.
- Do not invent a sage, a place, or an alias to make a test pass.

## Rare-word concordance (tanach)

`packages/tanach/static/words/` is built by `packages/tanach/scripts/build-words.mjs` from the Open Scriptures Hebrew Bible (OSHB: every word tagged with its dictionary form and grammar, CC BY 4.0) and the Open Scriptures Hebrew Lexicon (`HebrewStrong.xml` and `LexicalIndex.xml`, CC BY 4.0). The reader underlines the listed words. A tap shows the meaning, the count, and the other places.

From `packages/tanach`, run these steps in order. The first builds the list and replaces the index. The second restores the checked meanings from one approved export. Run just the second step when only the export changes.

```sh
node scripts/build-words.mjs <oshb-dir> <lexicon-dir> [<sefaria-dir>]
node scripts/build-word-entries.mjs <entries.json>
node scripts/check-words.mjs <oshb-dir> <lexicon-dir> <sefaria-dir> <out> <tahot-dir>
```

Pass the Sefaria folder to place marks in the edition the reader shows. It contains
`<Book>.he.json`, with `text[chapter-1][verse-1]`. Without it, the build produces the
original OSHB addresses. Use the same folder for the build and the check. Both commands
need Node 22.18 or newer to load the reader's word splitter.

With that folder, every mark records a zero-based displayed word position, the
printed letters and a 64-bit fingerprint of the verse's letters and word boundaries.
The reader uses the position only when that fingerprint matches. A different verse
or an old cached book file uses the existing letters-and-copy address instead.
A matching fingerprint with invalid position letters leaves the word unmarked.

The automatic alignment needs exact neighbors and agreement between every best
alignment. Different spellings must have the same pointed reading after removing
vowel letters. A consonantal yod, as in בַּיִת, stays. Bare בית and בת never match.
Section markers such as `{ס}` and `{פ}` never count as words.

`scripts/words-reviewed.json` records decisions for individual verses where the
automatic rule cannot decide. Each decision names the source word, the printed
word or words, and the reason. Both complete word lists must still match the saved
letters before a decision can be used. Written/read forms printed once can share
one underline only when they have the same dictionary key and source spot. The
shared underline has no single-form label. Separately printed forms keep their
labels. Split forms underline each printed part. Joined forms underline the whole
printed word. These choices do not move notes.

Isaiah 27:2 remains missing: the source has חמד, while this edition prints the
different dictionary word חמר. Set `WORDS_ALIGNMENT_REPORT=<path>` to save all
changed addresses and missing positions, with their reasons. The build also saves
exact verse HTML in the compressed test fixture `tests/fixtures/words-reader-verses.json.gz`.
It contains the verses with marks and the SHA-256 of each source book file.

The complete source books and dictionaries are not committed. The rules live in `scripts/words-lib.mjs`:

- **Rare** means ten uses or fewer in the whole Tanach (`RARE_MAX`).
- **Aramaic** words are listed only at two uses or fewer (`ARAMAIC_RARE_MAX`). This is a choice. The Tanach has so little Aramaic that almost every Aramaic word has ten uses or fewer, and the plain rule underlined one word in five in Daniel. A word is Aramaic when OSHB tags at least half its uses as Aramaic.
- **A written form (ketiv) and its read form (qere) count once** when they are the same dictionary word, and once each when they are different words. Both are underlined.
- **Names do not count and are not listed.** A use is a name when OSHB tags it as a proper noun or as a people-of-a-place word (Agagite), when its key ends in `+` (OSHB's mark for a first word of a multi-word name), when it is the last word of such a name (the Arba of Kiriath-Arba is tagged as the number four), or when both dictionaries file the word as a name though OSHB tagged it as an ordinary word (Baca, Bether). For a key with a letter only `LexicalIndex.xml` can say, because Strong's has one entry for the whole number. A word that is a name most of the time and has more than ten uses in all is left off too: Sheol is tagged as a proper noun 64 times and as an ordinary noun twice.
- **A number without its letter does not count.** OSHB splits some Strong's numbers into `5869 a` and `5869 b`. One use tagged plain `5869` cannot be told apart, so it is skipped instead of being listed as "eye, once".
- **Verse numbers follow the reader's text.** Sefaria keeps four of the Ten Commandments as one verse where OSHB has four (Exodus 20:13, Deuteronomy 5:17), and has no Numbers 25:19. Marks and places use Sefaria's numbers.

So a word's count always equals the number of places listed under it.

`index.json` maps a key (a Strong's number, with a letter where OSHB splits it: `7363 b`) to:

| Field | What it holds |
|---|---|
| `h` | Hebrew dictionary form: the `LexicalIndex.xml` spelling for the exact key (its stress accent dropped), otherwise Strong's spelling for the number. Where `LexicalIndex.xml` gives bare letters without vowels, Strong's vowelled spelling is kept when it is the same word |
| `g` | dictionary meaning shown when there is no checked entry. Uses `m` when available, otherwise `s` |
| `e` | checked short meaning, shown in place of `g` |
| `k` | checked kind: `rare-root`, `common-root`, `variant`, `name` or `unclear` |
| `rel` | related word named in the entry, when given |
| `u` | `1` when the checked meaning is uncertain |
| `c` | uses in the whole Tanach, counted by the rules above |
| `o` | the place of each use, `c` entries |
| `s` | short meaning from Strong's (1890), looked up by number. Only the first tagged piece of the entry is kept, so "to be (or become) white; to make bricks" is stored as "be" |
| `m` | short meaning from `LexicalIndex.xml`, looked up by the exact key |
| `r` | root letters |
| `rc` | uses of every word of that root together, counted like `c` |
| `a` | `1` when the word is Aramaic |

For words without a checked entry, the popup favors the `LexicalIndex.xml` meaning because Strong's has one entry per number, so `3724 a` (ransom) and `3724 b` (pitch) both showed "cover". The heading `h` comes from the same entry for the same reason: `859 b`, the old feminine "you" (אתי, seven uses), was headed by the masculine אַתָּה of the number. A reader benchmark in December 2026 (303 rare words, three model readers, not finished when this was written) also judged it right about twice as often: on 141 words read by two readers, the Strong's meaning was right for about 32%, close for 45% and wrong for 22%; the `LexicalIndex.xml` meaning right for 62%, close for 35% and wrong for 2 to 3%.

Each `<Book>.json` lists marks per verse. The first six fields keep their old meaning:
`[letters, copy number, key, uses of this spelling, written/read label, source address]`.
The fifth field is `'k'`, `'q'` or `null`. The sixth is `[OSHB letters, OSHB copy number]`.
The fourth still counts the original OSHB spelling. Dictionary keys, counts and
places do not change. Notes continue to use displayed letters and copy numbers.

The optional seventh field is `{p, h, w}`. `p` is the zero-based displayed word
position. `h` is the verse fingerprint. `w` is the list of printed letter strings,
one per word starting at `p`. A split form has several strings. An unresolved mark
has `p: -1` and `w: []`. The first two fields address the displayed word for a
single-word match. For a split form they keep the original spelling, so an old
reader safely drops that underline. The build and reader share `splitVerseHtml`;
the checker also finds words independently and compares the two.

On tapping a word with `e`, the card loads `entries/<bucket>.json`. Divide the dictionary number by 200 and round down to find the bucket. For example, `3724 b` belongs in `18.json`. Look up the full key inside the file. It holds the summary, quoted sources, certainty and checks, plus any dispute or senses in the export. The `checks` object records just two numbers, the reader count (`readers`) and the check strength (`strength`). An existing note on this occurrence comes first. The summary and source explanations use the original English in both interfaces, as word notes do.

The build records the export's SHA-256, the number of listed entries and any skipped keys in `build/entries.json` under `static/words/`. See [how meanings are checked and the results so far](rare-words.md).

### Checking the list

`node scripts/check-words.mjs <oshb-dir> <lexicon-dir> <sefaria-dir> <out> [<tahot-dir>]` measures the files in `static/words/` and writes `<out>.json` and `<out>.md`. It calls no AI and no network. `<sefaria-dir>` holds the Hebrew text the reader shows, one `<Book>.he.json` per book with `text[chapter-1][verse-1]`. It reports:

- **Placement.** It runs the real `markVerseHtml` on every verse and compares the word each underline lands on with the word OSHB meant. Every dropped or misplaced underline is listed with the reason.
- **Counts.** It recounts every dictionary word and lists wrong counts, words that should not be listed, and words that are missing.
- **Count equals places**, for every listed word.
- **Names** still on the list, by several signs.
- **Aramaic** words and underlines, and the share of words underlined in every chapter.
- **Meanings.** Which dictionary each shown meaning comes from, and words that share a meaning with another word of the same number.
- **Checked entries.** How many listed words have one, how many rare-word marks they cover, and which export keys were skipped. The report gives coverage for all marks and for the underlines that land on the intended word. The check lists meanings over twelve whitespace-separated words. It compares each Hebrew quote with its cited passage in `<sefaria-dir>/<commentary title>.he.json`, ignoring vowel marks, spaces and punctuation. A missing quote or a mismatch between the entry files and the index fails the check.
- **Notes** that sit on a word with no underline of its own.
- **A second dictionary.** `<tahot-dir>` is STEPBible's tagged Hebrew Bible (TAHOT, CC BY 4.0, Tyndale House and STEPBible.org, from the `STEPBible/STEPBible-Data` repository). The check lines its words up with OSHB's and lists where the two disagree about what is rare.

The command exits with failure if a stored fingerprint differs, a position's
letters differ, or more than one mark is dropped. It also fails on wrong,
unconfirmed or stale marks and on changed verse text. The committed-data test
checks every mark against the saved verse HTML without needing external folders.
Older files still render, but lack the positions needed to pass the release check.

Use `--words=<dir>` and `--lens=<wordLens.ts>` to measure an older copy. The Vitest suite covers the rules on a few real verses (`tests/check-words.test.ts`) and checks the committed list (`tests/words-index.test.ts`).

### Word notes (tanach)

`static/words/notes/<Book>.json` holds notes about single words, built by `scripts/build-word-notes.mjs`. Each note rests on quoted passages from classical commentary. A note ships only if (1) every quote was found on Sefaria by a checker, and (2) a second model, different from the one that wrote the note, judged that the quote is about the word, supports the note, and is worth showing. Notes are generated and checked outside this repo; the build script takes the working folder as its argument. Shipped so far: 7,056 notes across most of the Hebrew Bible (every book except Malachi, which had none that passed; every chapter with rare words has been written), at audit strength 3.
