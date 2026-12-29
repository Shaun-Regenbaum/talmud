# How the sites talk about the text

talmud.dev and tanach.dev are Torah study sites. The people using them are learning Torah. Everything a reader sees is written for that person.

## The rule

History, maps and archaeological finds are shown for one reason: they make the learning richer. A reader can see the city, read the seal, hear where an idiom comes from.

They are never shown to test the text. So reader-facing text never:

- says what a find or the historical record does not show, name, prove or confirm;
- says something "cannot be confirmed", "is debated", "is uncertain" or "remains open";
- reports that scholars disagree;
- weighs whether an event happened;
- discusses who wrote a book of Tanach, when it was written or how it was edited;
- says Tanach borrowed from, drew on or answers another people's text.

It also does not swing the other way and announce that a find "proves the Torah". The text does not need proving. Show the find and say what it helps the reader see.

If a find has nothing interesting to add on a point, say nothing about that point.

Use the tradition's words in text a reader sees: Tanach, the Torah, the Prophets. Not "the Hebrew Bible", "the Old Testament" or "the biblical author".

## Right and wrong

For the seal of King Hezekiah, on II Kings 18:

Right: "Verse 1 names Hezekiah son of Ahaz, king of Judah. A clay seal impression the size of a fingernail, found just south of the Temple Mount, carries those same words in the Hebrew script of his day."

Wrong: "The seal confirms that Hezekiah existed, but it does not mention his reforms, and the events of the chapter cannot be verified."

For the Babylonian creation story, on Genesis 1:

Right: "In Babylon the world begins with a war among gods. Here one God speaks, and light is."

Wrong: "Scholars debate whether Genesis responds directly to this epic or simply shares a wider vocabulary of creation."

## What happened

The first archaeology notes on tanach.dev shipped on 27 December 2026. Their prompt told the model to write as "a careful historian" and to state "what archaeology does NOT prove or where scholars debate". The output had a required field for it, shown in a card titled "What remains open or debated".

Two days later all 103 chapter notes ended with a paragraph like this one, from Deuteronomy 1:

> No inscription or excavation names Moses, the wilderness itinerary, or the events at Kadesh-barnea, so the chapter's narrative cannot be confirmed or dated by external finds.

About three sentences in ten across those notes were in that voice. Half the notes had it in the body too, above the closing paragraph. About twenty discussed who wrote a book or when. Shaun caught it on 29 December and it was replaced the same day.

## What stops it from coming back

All of it is in `packages/tanach/src/lib/voice.ts`.

1. **The rule as prompt text.** `TANACH_VOICE` is a block of instructions. Any producer that writes about history, places or finds puts it in its system prompt. The archaeology producer does.
2. **A test over everything a person writes.** `packages/tanach/tests/voice.test.ts` checks every producer prompt, every catalog entry in `archaeology.ts` and every label in all six languages. A prompt that asks for doubt, a find described as "debated" or a heading like "What remains open" fails the build. The test also proves it would have caught the original prompt.
3. **A filter on what the model writes.** `keepInVoice` removes any sentence that breaks the rule before a note is saved, and again when it is served. Each removal is recorded on the saved note under `check_issues`, so a prompt that drifts shows up in the data.

The filter is a backstop, not the fix. On 29 December the new prompt was run on all 103 chapters three times. The model wrote no doubting sentences and the filter removed one sentence in about 4,400. The prompt does the work.

## The same mistake in another form: notes that describe their inputs

The same day, a scan of the other saved notes found a second case. The notes that explain why the Gemara or a Midrash brings a verse had this in their prompt:

> If the excerpt does not show why the verse is cited, say that the available text does not establish the connection.

Three notes in four then told the reader about "the supplied excerpt", "the saved verse card" or "the focal verse". A reader has never seen a prompt, so those words mean nothing to them. From Exodus 2:25:

> Because the bounded excerpt contains no reference to Exodus 2:25 and no saved verse card supplies a connection, the available text does not establish why that verse would be attached to this passage.

It was also false. A bug gave every per-verse note the first verse of its chapter in place of the verse the reader opened (Sefaria answers a request for one verse with the whole chapter unless asked for `context=0`, and the code took the first line). The model was comparing the sources with the wrong verse.

The rule for any note built from sources:

- Say what the sources do say. Leave out a source that turns out not to discuss the verse, and say nothing about it.
- Never mention how the material arrived: no "supplied", "provided", "available text", "excerpt", "focal verse", "verse card", "saved notes". Name the source: "Sotah 11a".
- If nothing bears on the verse, return an empty note. The reader then sees no card, which is better than a card about what is missing.
- Watch the labels in the request too. The model repeats the words it is shown. The old request said "bounded excerpts" and "verse cards", and told the model which dafs had "no saved context".

One trap on the other side. Told firmly to "answer the question" and never to say what is missing, a small model invents. For Exodus 3:18 it was handed a passage about vows that does not bring the verse. It wrote that the verse was the passage's source, and misquoted the verse to fit. So a passage must show the verse's own words before it reaches the model (`src/lib/verseQuote.ts`), and a verse with no such passage gets no note and no card. Whenever a prompt forbids saying "this is not here", give the model nothing that is not there.

`NO_INPUT_TALK`, `findInputTalk` and `dropInputTalk` in `voice.ts` are the prompt text, the check and the filter for this. The test also fails any prompt that tells the model to "say that" something "does not" or "cannot".

## When you add a producer or a catalog entry

- Writing about a place, a find, a date or the world around the text? Put `TANACH_VOICE` in the system prompt.
- Do not add an output field whose job is to hold caveats, limits or open questions. A field asks to be filled.
- Describe a find by what it is and what it shows. If its identification is disputed among archaeologists, give the excavator's identification and name the excavator.
- Run the prompt on real chapters and read the output before you ship. The archaeology notes cost under two cents for the whole set, so run all of them.
- Writing a note from sources (commentaries, Gemara, Midrash)? Put `NO_INPUT_TALK` in the system prompt, and let an empty answer mean "show nothing".
- Check what the model was actually given, not only what it wrote. Saved notes keep their prompt under `resolved.user_prompt`. That is how the wrong-verse bug was found.
- If the test flags a sentence that is fine, fix the rule in `voice.ts` and add the sentence to the `IN_VOICE` list in the test. Do not delete the check.

## Two more rules, added the same day

- **The Name is not spelled out in English.** Inscriptions from Arad, Ketef Hinnom, Kuntillet Ajrud and Moab have the four-letter Name, and the catalog quoted them as "YHWH". The Hebrew side of the catalog always wrote ה׳. English now writes "the LORD". `writeTheName` in `voice.ts` does the same to any generated note before it is saved or served.
- **A scroll is not set against the text we read.** Five Dead Sea Scroll entries spoke of "variants", "scribal expansions" and a "missing" verse. The notes written from them told readers that a scroll "supplies the missing nun verse, which is the line our printed Hebrew text leaves out". A scroll is shown for how old it is, how it is written and how closely it matches. The rules `differs-from-our-text` and `he-differs-from-our-text` enforce this in the catalog and in generated notes.

These were made as the cautious default while Shaun had not answered. If he wants either back, change the catalog wording and the rule together.

## Pagan texts beside the Torah stay, in the right tone

The Babylonian creation and flood stories are listed for Genesis 1 and 6 to 9. Shaun decided on 2026-12-29 that they stay, as long as the tone is right. The right tone is a contrast that serves the Torah: "In Babylon the world begins with a war among gods. Here one God speaks." Never write that the Torah drew on them, and never weigh one account against the other.
