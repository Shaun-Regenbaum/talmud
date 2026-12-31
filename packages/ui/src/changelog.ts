/**
 * What changed in both readers, newest first. This is the single source for the
 * changelog pages, and CI will not let a change reach production without a new
 * entry here (scripts/check-changelog.mjs).
 *
 * Write for a reader of the app, not for a developer: say what they will
 * notice, in plain words. One entry per release-sized change.
 */

export interface ChangelogEntry {
  /** Day it reached readers, YYYY-MM-DD. */
  date: string;
  /** Short headline in plain words. */
  title: string;
  /** One or two sentences on what a reader will notice. */
  body: string;
  /** Pull request number, when there is one. */
  pr?: number;
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-12-31',
    title: 'A Nach Yomi button on Tanach',
    body: 'On tanach.dev, there is now a Nach Yomi button at the top of the page, next to the button for the week’s portion. It opens today’s chapter, the way Today’s Daf does on talmud.dev. Nach Yomi is one chapter of the Prophets and Writings a day, on the Orthodox Union’s schedule.',
  },
  {
    date: '2026-12-29',
    title:
      'Photos of finds on Tanach are checked, and an icon stands in where a photo does not help',
    body: 'On tanach.dev, every photo in Places & Finds has now been looked at to see whether it really shows the find. Eight did not: a map of Israel stood for a fort, a modern town for a potsherd. Those, and finds with no photo, now show a small icon for the kind of thing it is: a quill for an inscription, a scroll, a city wall for a dig, a lamp for a small object. Nine more photos only make sense at full size, so they appear when you open the find.',
  },
  {
    date: '2026-12-29',
    title: 'The Chapter button on Tanach is now a timeline',
    body: 'On tanach.dev, the Chapter button used to open with two long pieces of writing. It now opens a line you can move along: every chapter of the portion, and the story points in the one you are reading. The point you have reached is marked as you scroll. Tap any point, even in another chapter, and the text goes there and a short note opens under it. The overview, "Did you notice?" and "Who is king right now?" are links under the chapter’s title.',
  },
  {
    date: '2026-12-29',
    title: 'A simpler Places & Finds panel, with a photo and a plain title for each find',
    body: 'On tanach.dev, the Places & Finds panel is simpler. The row of map buttons is gone (they are still in the full-screen map). Each find in the list now has a small photo, a short plain title such as "Hezekiah\'s seal", and one line saying what it is. An opened find shows its photo and what it means for the chapter, without the labels and boxes that were there before.',
  },
  {
    date: '2026-12-29',
    title: 'Dvar Torah on Tanach is now a list you open',
    body: 'On tanach.dev, the Dvar Torah button used to show the start of one essay and two more pieces under it. It now shows three titles and who each one is from. Tap a title to read it there, and tap again to close it. Rabbi Sacks’s essay opens whole.',
  },
  {
    date: '2026-12-29',
    title: 'Tanach "why this verse" notes open with the answer, and are ready before you ask',
    body: 'On tanach.dev, the note that explains why the Gemara or a Midrash brings a verse now opens with one sentence that answers the question, then explains. It is written with a translation beside the Aramaic, so hard lines are no longer misread, and a saying that was split across two pages is given whole. A note is only written from a source that really quotes the verse. And the notes are now prepared ahead of time for all of Tanach, starting with the Torah, so they open at once.',
  },
  {
    date: '2026-12-29',
    title: 'Places & Finds maps are the right size on Tanach',
    body: 'On tanach.dev, some Places & Finds maps were stretched very tall, with huge names and dots, such as the one for Exodus 1. Every map now keeps a steady shape and size, in the side panel, in the larger pop-up and on the Archaeology page. The list of finds is short rows, and the map filters are smaller.',
  },
  {
    date: '2026-12-29',
    title: 'A quieter side panel on Tanach',
    body: 'On tanach.dev, the side panel no longer has big buttons and boxes in it. The haftarah is one line for each custom, and buttons like Copy and Read the whole essay are small links. Lists of passages are plain rows, so more fits on the screen.',
  },
  {
    date: '2026-12-29',
    title: 'Rabbi Sacks’s essays in full, the parsha map first, and cleaner translations on Tanach',
    body: 'On tanach.dev, the Dvar Torah button now opens with Rabbi Jonathan Sacks’s essay on the parsha, and you can read all of it there. The Parsha drawer starts with the map of the whole portion, and the notes on the haftarah stay closed until you open them. The English translation of 455 verses had part of a footnote mixed into the sentence, and that is fixed.',
  },
  {
    date: '2026-12-29',
    title: 'Tanach notes always come in the language you chose',
    body: 'On tanach.dev, some "Did you notice?" notes appeared in English for people reading in Russian or Italian. Every note is now checked before it is saved, and one in the wrong language is written again. Notes that were already wrong fix themselves the next time someone opens them.',
  },
  {
    date: '2026-12-29',
    title: 'Tanach notes now give names and key words in Hebrew',
    body: 'On tanach.dev, notes used to say Moses, Pharaoh or covenant with no Hebrew. Now the first mention in a paragraph reads משה (Moses), and after that a name appears in Hebrew, the way talmud.dev already does it. It covers about 200 people, places and words, in English, French, Spanish, Russian and Italian.',
  },
  {
    date: '2026-12-29',
    title:
      'Places & Finds: the Name written as on the rest of the site, and scrolls shown for what they are',
    body: 'On tanach.dev, quotes from ancient inscriptions now write "the LORD" in English, as the rest of the site does. The Dead Sea Scroll entries now say how old each scroll is, how it is written and how closely it matches the text we read. And the "In the Talmud" tab no longer lists a modern academic introduction as if it were a page of Gemara.',
  },
  {
    date: '2026-12-29',
    title:
      'Tanach "why this verse" notes now explain the right verse, and only say what the sources say',
    body: 'On tanach.dev, the note that explains why the Gemara or a Midrash brings a verse was often written about the wrong verse: it was handed the first verse of the chapter instead of the one you opened. Many notes then said things like "the supplied sources do not cite this verse". That is fixed. The notes are rewritten to say what each source does with the verse, by name, and nothing about what is missing. Where the sources say nothing about a verse, no explanation box is shown.',
  },
  {
    date: '2026-12-29',
    title: 'A Dvar Torah button, the haftarah, and a translation beside every verse on Tanach',
    body: 'On tanach.dev, every parsha now has a Dvar Torah button with three choices: one on the plain meaning, one Chassidic, and a modern essay by Rabbi Jonathan Sacks. The first two come from a real teaching you can open and read, with a one-minute version and a full one. The Parsha drawer shows the haftarah and why it goes with the parsha. The translation now sits beside the Hebrew in your language, and one tap hides it. Tapping a word offers the commentary, Talmud and Midrash on its verse, which phones had no clear way to reach, and most words in the weekly parsha now open right away.',
  },
  {
    date: '2026-12-29',
    title: 'Places & Finds notes now simply show what each find adds to the chapter',
    body: 'On tanach.dev, the notes under the Places & Finds map were written like a history paper. Each one ended with a paragraph on what the evidence does not prove and where scholars disagree. That is not what this site is for. The notes are rewritten to do one thing: show you the city, the seal or the inscription, and what it helps you see in the verse. The "What remains open or debated" box is gone.',
  },
  {
    date: '2026-12-28',
    title: 'Geography and Archaeology combined on one Tanach map',
    body: 'On tanach.dev, Geography and Archaeology now open in one Places & Finds drawer. Biblical places appear as crimson dots and real archaeological finds appear as ochre diamonds at the sites where they were dug up, with dashed lines linking distant finds (such as Sennacherib’s prism in Nineveh) to the cities they describe in the chapter, plus a Full map / Land of Israel switch and click-to-highlight verses.',
  },
  {
    date: '2026-12-28',
    title:
      'Read Talmud and Tanach in Russian and Italian, with a cleaner language picker and language analytics',
    body: 'Both talmud.dev and tanach.dev now support Russian and Italian alongside English, Hebrew, French, and Spanish, with Sefaria chapter translations loaded when available on Tanach. The language switch keeps English and Hebrew one click away and tucks additional languages into a compact menu that shows your active language when selected. Analytics now breaks down AI spend, cache coverage, and reader usage by language.',
  },
  {
    date: '2026-12-27',
    title: 'More classical commentaries across Halacha, verses, and the API',
    body: 'Added classical Acharonim (Tzelach, Chokhmat Shlomo, Maharam Schiff, Haggahot Ya’avetz, Petach Einayim, Marit HaAyin, Yam shel Shelomoh, Chiddushei HaRim), more Shulchan Aruch commentaries (fixing Pitchei Teshuva and Sema spellings and adding Eliyah Rabbah, Rabbi Akiva Eiger, Kereti, Peleti, Urim VeTumim, and Be’er HaGolah), and more Tanach verse commentaries (including Rashbam, Malbim, Haamek Davar, Kli Yakar, and Torah Temimah across Psalms and Megillot). API and MCP callers can now read these raw commentaries via GET /api/sa-commentary and ?commentaries=1 on /api/halacha-text, /api/pasuk, and /api/pesukim.',
  },
  {
    date: '2026-12-27',
    title: 'Tanach search box, side-by-side parallel chapters, and a "Who is king?" card',
    body: 'Press / or click Search on tanach.dev to jump straight to any chapter, verse, or Torah portion by name, or search Hebrew and English phrases across Tanach. Chapters with a twin passage elsewhere (such as Exodus 20 and Deuteronomy 5, or II Kings 18 and Isaiah 36) now show a Parallels button comparing the verses side by side, and Prophets and Chronicles chapters show which kings, prophets, and empires were active at the top of the Chapter guide.',
  },
  {
    date: '2026-12-27',
    title: 'Museum photos, ancient quotes, verse highlights, and an Archaeology map on Tanach',
    body: 'The Archaeology drawer on tanach.dev now covers 76 verified finds across 191 chapters, shows real museum photos and quoted ancient lines, and lets you click a find to highlight the matching verses in the chapter. A new Archaeology page under More lays out every find on a map and chronological timeline with links straight into each chapter.',
  },
  {
    date: '2026-12-27',
    title: 'Tap any word in Tanach for its shoresh, parts, grammar, and verse translation',
    body: 'Tapping any word in Tanach now highlights its shoresh letters, breaks prefixes and suffixes apart, shows its grammar form, and lets you switch to the half-verse or full verse with a clickable word-by-word breakdown. Dragging across longer phrases and full verses works in English, Hebrew, French and Spanish.',
  },
  {
    date: '2026-12-27',
    title: 'Archaeology and ancient history notes on Tanach chapters',
    body: 'Chapters with verified inscriptions, excavations, manuscripts, or Ancient Near Eastern parallels now show an Archaeology button beside Geography. Opening it lists the real finds with museum links and explains how they connect to the chapter.',
    pr: 1058,
  },
  {
    date: '2026-12-27',
    title: 'Read Tanach and its study notes in French and Spanish',
    body: 'Tanach now has French and Spanish in the language switcher, translates menus, book names, parsha notes, verse summaries and word glosses, follows your browser language on a first visit, and redirects francais.tanach.dev and espanol.tanach.dev straight into those languages.',
  },
  {
    date: '2026-12-27',
    title: 'Richer sources for Halacha, Rishonim, Aggadata, and verse notes',
    body: 'New and re-warmed notes on talmud.dev now read Rashi, Tosafot, and more classical Rishonim (including Meiri and Ohr Zarua). Halacha notes check Mishnah Berurah, Biur Halacha, Beur HaGra, Taz, Shach, Kaf HaChayim, and Arukh HaShulchan and skip aggadic pages; verse notes read neighboring verses, Tanach commentaries, and Torah Temimah to catch peshat-vs-drash shifts; aggadah background reads our sage records; and Rishonim summaries scale to dense multi-comment lines.',
  },
  {
    date: '2026-12-27',
    title:
      'A calmer Tanach page, a Chapter guide with Overview and Did you notice?, and steadier prewarming',
    body: 'tanach.dev now flags only the standout verses in the margin instead of stamping icons on every line, softens rare-word underlines (with a toggle under More), and links Bavli citations straight to talmud.dev. Every book now has a Chapter button with the chapter overview, a Did you notice? note, and its passage list, while Parsha only shows on Torah books. Weekly prewarming also stops giving up during temporary AI pauses and now warms chapter notes across the rest of Tanach once this week’s parsha is done.',
    pr: 1057,
  },
  {
    date: '2026-12-27',
    title: 'Generating notes for a new daf uses fewer AI calls',
    body: 'Opening or preparing a fresh daf now builds its shared term list once instead of repeating it for each card, and reuses the shared page text across sections and verses on the same page.',
  },
  {
    date: '2026-12-27',
    title: 'Cost charts and per-page estimates now use real billed spend',
    body: 'The daily spend chart, the cost-per-page chart and the estimate to finish Shas on the Usage page now read recorded provider charges instead of an older counter that dropped updates under heavy warming.',
  },
  {
    date: '2026-12-27',
    title: 'Sage and place underlines sit closer to their words',
    body: 'Underlines under sage and place names on the daf used to sit too low and run into the line below, especially tall letters like lamed. They now sit right under the letters they mark in both the Gemara and Rashi.',
  },
  {
    date: '2026-12-27',
    title: 'New notes and word translations use a lower-cost AI model',
    body: 'New page notes, word translations, background terms, verse notes, aggadata notes, and place notes in both readers now run on a newer, lower-cost model so the sites can prepare more pages for less. Notes that are already saved stay as they are.',
  },
  {
    date: '2026-12-27',
    title:
      'Type any chapter on Tanach, cross book boundaries, and open the weekly parsha straight away',
    body: 'On tanach.dev you can now type a chapter number directly into the top bar instead of clicking through one chapter at a time, and clicking Next at the end of a book moves to chapter 1 of the next book instead of showing an error. Visiting tanach.dev also redirects straight to this week’s parsha on the server, and chapter text is now cached so repeat visits load faster.',
  },
  {
    date: '2026-12-27',
    title:
      'Tanach keeps the chapter visible beside open notes and lets phones switch verse sources',
    body: 'Opening Parsha, Geography, or Commentary on tanach.dev now shifts the chapter to the left instead of covering the right column of Hebrew text. The verse panel now has tabs to switch between Commentary, In the Talmud, and Midrash on any screen size, Inspect moved into More, and margin icons for verses that wrap across columns no longer float below the text.',
    pr: 1047,
  },
  {
    date: '2026-12-25',
    title: 'The columns of the daf no longer run over each other',
    body: 'Since the daf took its lines from the printed page, the Gemara on Berakhot 2a and other pages could start too low and run over Tosafot, most often in Firefox. The reader now checks for this before it shows a page. A page that cannot follow the printed lines uses the earlier layout.',
    pr: 1044,
  },
  {
    date: '2026-12-25',
    title: 'A simpler bar at the top of the page',
    body: 'On talmud.dev the top bar no longer repeats the page you are on, and the keyboard tips and Inspect are now under More. Click the text size percentage to reset it. On a phone the menu takes two rows instead of four, and the language buttons are under More. On tanach.dev the bar no longer repeats the book and chapter.',
  },
  {
    date: '2026-12-23',
    title: 'New notes put the Hebrew first more often',
    body: 'Some notes on talmud.dev still read "permanent knots (קשר של קיימא)" instead of "קשר של קיימא (permanent knots)". New notes are now checked for this once, before they are saved, in English, French and Spanish.',
    pr: 1034,
  },
  {
    date: '2026-12-23',
    title: 'Sage cards look up their saved decisions once',
    body: 'Opening a sage card from a checked reading looked up the same saved decisions up to three times. Each look-up opened every saved record in the graph. On staging this once ran the database out of time and reset it. A card now looks them up once, and opens only the records that can change what it shows.',
    pr: 812,
  },
  {
    date: '2026-12-23',
    title: 'Sources on the About page',
    body: 'The About page now lists the sources the app is built on: Sefaria for the texts and the English, HebrewBooks for each daf as printed, and TorahApp for where each printed line ends. The line under the daf crediting TorahApp is gone.',
    pr: 1042,
  },
  {
    date: '2026-12-23',
    title: 'Halacha map distinguishes modern-day law from Temple and Sanhedrin eras',
    body: 'On the Argument Map Halacha tab, rulings codified in Tur, Shulchan Aruch, or Rema now appear in blue as law that applies today, while Rambam-only rulings appear in distinct muted shades for Temple-era, Sanhedrin-era, and Land-of-Israel laws. The left margin bar matches the same split.',
  },
  {
    date: '2026-12-23',
    title: 'Argument Map opens with its connections already in place',
    body: 'Opening Argument Map used to show every section in its own box for a moment before the arrows and topic groupings snapped in. It now waits until all connections are ready and reuses the saved page data right away so the map appears once, already connected.',
  },
  {
    date: '2026-12-23',
    title: 'A calmer Background tab with key concepts first',
    body: 'On busy pages, the Background tab used to open with twenty or more definitions all expanded at once. It now puts the key concepts for the daf at the top and keeps the remaining legal terms, everyday details, and cited verses collapsed until you click to open them.',
  },
  {
    date: '2026-12-23',
    title: 'The daf follows the printed page, line by line',
    body: 'On most pages each line of the Gemara, Rashi and Tosafot now ends on the same word as in the printed Vilna Shas, and the columns step in and out where the print does. A short line at a chapter’s end is centered, and the next page’s first word sits at the end of the last line, as in print. Rashi and Tosafot are a little smaller next to the Gemara, as in print. The line layout comes from TorahApp and is credited under the daf. Shekalim shows its two commentaries again.',
    pr: 1038,
  },
  {
    date: '2026-12-22',
    title: 'A clearer Daf Overview and a dedicated Argument Map',
    body: 'Overview and Argument Map are now two separate buttons above the daf. Overview pairs the short summary with one collapsed list of context for the page, and Argument Map opens straight to a visual shape of the daf where you can switch between structure, Rishonim, Halacha, and Aggadah weight. A thin bar along the left of the Gemara follows each part while all note icons sit cleanly on the right.',
  },
  {
    date: '2026-12-22',
    title: 'Tanach opens where this week’s parsha starts',
    body: 'tanach.dev used to open at the top of the chapter, even when the parsha starts partway through it. It now scrolls to the first verse of the parsha and highlights it for a few seconds. The new parsha also appears as soon as it is Sunday where you are. Before, it could be hours late.',
    pr: 1033,
  },
  {
    date: '2026-12-22',
    title: 'A simpler API tab on the Analytics page',
    body: '"Who calls the API" is now one line a caller: its name, what kind of caller it is in two or three words, and whose network it came from. Everything about the MCP is in one box, with a switch between what assistants asked for, their latest runs, and failures. On the Study journeys tab the steps of a journey are named like the features: "Daf shown", "Next pressed".',
    pr: 1032,
  },
  {
    date: '2026-12-22',
    title: 'Notes no longer change wording while you read',
    body: 'About a third of the paragraphs in a page’s notes used to be reworded a moment after they appeared, as Hebrew names were swapped in. Every note is now final when it appears. talmud.dev and tanach.dev follow one style in English, French and Spanish: the Hebrew first with your language in parentheses, then the Hebrew alone. Names keep one spelling, and Tanach’s word cards and commentators follow the same style.',
    pr: 1031,
  },
  {
    date: '2026-12-22',
    title: 'Analytics says what readers and assistants actually did',
    body: 'On the Study journeys tab each row is now named for what happened, in the words on the page: "Daf opened", "Tidbit opened", "Word tapped for its translation". On the API tab, the MCP section lists what assistants asked for in plain words, such as "Every daf where a sage appears", and shows the latest runs one by one. It keeps the kind of request only, never the code or which daf or verse was asked about.',
    pr: 1030,
  },
  {
    date: '2026-12-22',
    title: 'Fewer notes that never appear',
    body: 'Some notes, mostly on verses, stayed missing for days: the answer was written but had a small punctuation slip, so it was thrown away, and the same bad copy came back on every visit. Those are now read correctly, and an answer that is really broken is asked for again. A job that made the sites stall for about two seconds every five minutes is now quick.',
    pr: 1029,
  },
  {
    date: '2026-12-21',
    title: 'A quieter offer of the guided tour',
    body: 'New visitors to talmud.dev and tanach.dev used to see a tinted bar with a filled red button offering the tour. It is now one small line of grey text with a plain link, "New here? Take the one-minute tour", and an × that hides it for good. Nothing pops up and nothing covers the text.',
    pr: 1027,
  },
  {
    date: '2026-12-21',
    title: 'Tanach’s spend charts match its spend card',
    body: 'On tanach.dev’s Cost tab the two charts now draw the same 30 days as the "Spent on AI" card above them, from the same record. On staging they show the live site’s numbers like the rest of the page. Counting a month of spend for the first time is also gentler on the sites.',
    pr: 1026,
  },
  {
    date: '2026-12-21',
    title: 'See the daf right away on a phone',
    body: 'A daf page now arrives with the daf already drawn, in its printed shape, so a phone shows it in about a second instead of two and a half. The page becomes tappable when the rest of the site has loaded, at the same moment as before, and the daf stays exactly where it was.',
    pr: 1023,
  },
  {
    date: '2026-12-21',
    title: 'MCP moves into the API tab, and callers get plain names',
    body: 'On the Analytics page the MCP tab is now part of the API tab. Each caller has a plain name, one line saying what kind of caller it is, and a logo when it has one. The long day-by-day list of requests is now three small charts. The table can also start saying where calls come from: from today a call made by another website’s page records that site’s public name, and a call made by a script or server records who owns its network. Nothing new is recorded about readers.',
    pr: 1024,
  },
  {
    date: '2026-12-21',
    title: 'One clear paragraph on each rare-word card',
    body: 'On tanach.dev, 1,700 word cards had two paragraphs that said much the same thing. Each now has one paragraph that says it once. The short meaning at the top of 324 cards no longer carries a verse or a commentator’s name. The paragraph below says where and who.',
  },
  {
    date: '2026-12-21',
    title: 'One plain spend number on the Cost tab',
    body: 'The Cost tab on both sites now opens with one card: what the AI calls cost over the last 30 days. One line under it says how many calls that covers and which are left out. It replaces the "current key" card and the large "Recorded charges" box. Opening the tab no longer slows the sites down either: the old count of charges blocked other work for about seven seconds each time. The Traffic tab can now show tanach.dev’s visits.',
    pr: 1021,
  },
  {
    date: '2026-12-21',
    title: 'A light card for rare words on tanach.dev',
    body: 'The card that opens when you tap a rare word used to be dark brown on a light page. It is now a white card with the same border and shadow as the passage notes, and the Hebrew word is in the site’s maroon. The small translation that appears when you double-click a word changed the same way.',
    pr: 1022,
  },
  {
    date: '2026-12-21',
    title: 'A guided tour for tanach.dev',
    body: 'tanach.dev now has a one-minute tour, on Genesis 12. You tap a rare word, tap a verse number to read its commentators, and open the map of the chapter’s places, and the card reacts each time. On a computer it also shows the short notes on each passage. Find it in the "New here?" bar, or under More, then Help. It runs on the same code as Talmud’s tour.',
    pr: 1020,
  },
  {
    date: '2026-12-21',
    title: 'Compare a rare word with its shoresh at a glance',
    body: 'On tanach.dev the rare-word card now gives two counts in the same words, one under the other: how often this word appears in Tanach, and how often its whole shoresh does. A word that appears twice from a shoresh that appears 269 times now shows both numbers. The related word has a line of its own.',
  },
  {
    date: '2026-12-21',
    title: 'Keep working when a new version arrives while the site is open',
    body: 'Pages other than the reader now load when you first open them. If a new version of the site went out after you opened it, that load used to fail. Now the site loads the new version and takes you to the page you clicked. The project guides also link to the new addresses, like talmud.dev/about.',
    pr: 1018,
  },
  {
    date: '2026-12-21',
    title: 'Say plainly why a site’s traffic cannot be shown',
    body: 'When Cloudflare refuses to hand over a site’s visit counts, the Traffic tab now says why in plain words. It used to print Cloudflare’s own message, which named internal ids.',
    pr: 1019,
  },
  {
    date: '2026-12-21',
    title: 'Let you try each step of the guided tour',
    body: 'The tour now asks you to do four things on a real page: tap a word, open a note, open the Overview, and tap a rabbi’s name. It reacts when you do, and "Show me" does a step for you. It is seven cards instead of thirteen. On a phone the card stays at the bottom and takes about a quarter of the screen, where it used to take up to half. The "New here?" bar on a phone is also one line instead of two.',
    pr: 1012,
  },
  {
    date: '2026-12-21',
    title: 'Tanach’s Cost and Health tabs use the same screens as Talmud’s',
    body: 'On the Analytics page, tanach.dev’s Cost tab now has the same cards, spend charts and tables as talmud.dev’s. Its Health tab now shows speed and errors for its 500 most recent paid AI calls. When a tab cannot show Tanach’s numbers yet, it says so in plain words in place of an error.',
    pr: 1014,
  },
  {
    date: '2026-12-21',
    title: 'Open the daf sooner on phones',
    body: 'The reader now downloads only its own code. Other pages, and the French and Spanish menus, load when someone opens them. A daf page also starts fetching its text and fonts right away, and browsers keep the app’s files between visits instead of checking them each time.',
    pr: 1013,
  },
  {
    date: '2026-12-21',
    title: 'Give every page a normal web address',
    body: 'A daf now has its own address, like talmud.dev/daf/Berakhot/2a, and a Tanach chapter is tanach.dev/chapter/Genesis/1. The Back button now steps through the pages you read instead of leaving the site. Old links still open the same page.',
    pr: 1008,
  },
  {
    date: '2026-12-21',
    title: 'See what kind of rare a Tanach word is',
    body: 'On tanach.dev the card for a rare word now lines its facts up in one small table: how often the word appears, whether its shoresh is rare or common, and where. A word from a rare shoresh says so, with the count when the whole shoresh appears 20 times or fewer. The quotes from the commentators are folded into one line and open with a tap.',
  },
  {
    date: '2026-12-21',
    title: 'See a word’s language and root when you tap it',
    body: 'Tap one word on talmud.dev and you now see its language and root beside it, with the root letters coloured inside the word. For a borrowed word it names the source instead: tap פרדס and you see it comes from Persian. When we are not sure, nothing is added.',
    pr: 1010,
  },
  {
    date: '2026-12-21',
    title: 'One site switch for the whole Analytics page',
    body: 'The Analytics page now has a talmud.dev / tanach.dev switch in its header, and every tab follows it. Traffic, MCP, API and Study journeys show the same screen for either site. Tanach’s Cost tab now also lists its recorded charges. Tanach has no Health numbers yet, and the tab says so.',
    pr: 1009,
  },
  {
    date: '2026-12-21',
    title: 'Hebrew moves to the end of the language switch',
    body: 'On talmud.dev the language switch now reads EN, FR, ES, then Hebrew. The three languages written left to right sit together, and Hebrew, the one written right to left, comes last.',
    pr: 1007,
  },
  {
    date: '2026-12-20',
    title: 'Name the right Rabbi Yose in the Yerushalmi',
    body: 'In the Yerushalmi’s own discussion, a plain "Rabbi Yose" now points to Rabbi Yose bar Zevida, the colleague of Rabbi Yonah, not the earlier Rabbi Yose ben Chalafta. Sefaria notes he is likely who the Yerushalmi means. Sages that only appear inside a longer name, like "Rabbi Yose" inside "Rabbi Yose bar Bun", are no longer listed on their own, on Yerushalmi or Bavli pages.',
  },
  {
    date: '2026-12-20',
    title: 'Fit the Yerushalmi commentaries to the page',
    body: 'On Yerushalmi pages, a long commentary now runs over onto the next pages the way a printed page does. Berakhot 1a used to show 1,461 words of Sirilio beside 127 words of text. It now shows about 370, and the rest continues on 1b and 2a.',
    pr: 1004,
  },
  {
    date: '2026-12-20',
    title: 'Remove the Reports tab from Analytics',
    body: 'The Analytics page no longer has a Reports tab. Messages sent with "report a problem" still reach the site owner, who now reads them through the site’s assistant connection instead of a web page.',
    pr: 997,
  },
  {
    date: '2026-12-20',
    title: 'One changelog for Talmud and Tanach',
    body: 'Both sites now show the same release history. Open Changelog on either reader to see what changed across both.',
  },
  {
    date: '2026-12-19',
    title: 'Read corrected notes on 37 more Tanach words',
    body: 'A second, slower re-read of every word note found 37 more that misstated a source. Each was confirmed by another reader before it was changed, and each now says what its sources say.',
  },
  {
    date: '2026-12-18',
    title: 'Show available notes without waiting for the rest',
    body: 'Opened study cards now load independently. Relationship lists and argument diagrams show saved information before extra links arrive. Tanach keeps matching saved drawer content visible and shows biblical text before commentary finishes loading.',
  },
  {
    date: '2026-12-18',
    title: 'Finish loading new pages on talmud.dev',
    body: 'New pages sometimes stopped partway through writing their notes and kept showing that more was on the way. They now finish, and no longer wait for notes that are only made on the test site.',
  },
  {
    date: '2026-12-18',
    title: 'Read the daf without waiting for commentary links',
    body: 'The daf can now appear before missing commentary links finish loading. Rabbi details start loading when you open them instead of waiting for the rest of the page’s notes.',
  },
  {
    date: '2026-12-18',
    title: 'Read corrected notes on 9 more Tanach words',
    body: 'Nine more word notes misstated a source and now say what their sources say. They were found when the last reader finished the re-read of every note.',
  },
  {
    date: '2026-12-17',
    title: 'Keep "report a problem" messages private',
    body: 'Messages sent with "report a problem" are now seen only by the site owner. The Analytics page no longer lists them, or the country and browser they came from, for other visitors.',
    pr: 990,
  },
  {
    date: '2026-12-17',
    title: 'Fix a typo in the English of Tosafot on Rosh Hashanah 2a',
    body: 'The first Tosafot on Rosh Hashanah 2a quotes Chullin 17b as "three types of nicks". The English we show from Sefaria spelled it "knicks". It now reads "nicks".',
    pr: 991,
  },
  {
    date: '2026-12-17',
    title: 'Read checked meanings for five more Tanach words',
    body: 'Five more rare words now have checked meanings and quotes from the commentators. That brings the total to 4,116 words.',
  },
  {
    date: '2026-12-17',
    title: 'Read corrected notes on 287 Tanach words',
    body: 'A re-read of every word note found 288 that misstated a source: a view credited to the wrong commentator, a claim the source does not make, or a wrong verse number. 287 now say what their sources say, and one was removed.',
  },
  {
    date: '2026-12-17',
    title: 'Read checked meanings for 143 more Tanach words',
    body: 'Another 143 rare words now have checked meanings and quotes from the commentators. That brings the total to 4,111 words.',
  },
  {
    date: '2026-12-17',
    title: 'Read checked meanings for 59 more Tanach words',
    body: 'Another 59 rare words now have checked meanings and quotes from the commentators. That brings the total to 3,968 words.',
  },
  {
    date: '2026-12-17',
    title: 'Read the Yerushalmi in the same reader as the Bavli',
    body: 'Yerushalmi Berakhot now opens in the normal reader, with Penei Moshe and Sirilio beside the text. Pages 1a to 2b get the same notes as a Bavli page: the overview, the argument map, sages with their cards, verses, places, background and the rest. Abbreviations in the commentaries use Hebrew marks (ס״ל, not ס"ל). The notes for these pages are kept for good, so they open at once instead of being written again each day. The separate Yerushalmi page is gone. It opens on talmud.dev from its link, and is not in the menu yet.',
  },
  {
    date: '2026-12-17',
    title: 'Read checked meanings for 35 more Tanach words',
    body: 'Another 35 rare words now have checked meanings and quotes from the commentators. That brings the total to 3,909 words.',
  },
  {
    date: '2026-12-17',
    title: 'Read checked meanings for 27 more Tanach words',
    body: 'Another 27 rare words now have checked meanings and quotes from the commentators. That brings the total to 3,874 words.',
  },
  {
    date: '2026-12-17',
    title: 'Read checked meanings for 382 more Tanach words',
    body: 'Another 382 rare words now have checked meanings and quotes from the commentators. That brings the total to 3,847 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 105 more Tanach words',
    body: 'Another 105 rare words now have checked meanings and quotes from the commentators. That brings the total to 3,465 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 221 more Tanach words',
    body: 'Another 221 rare words now have checked meanings and quotes from the commentators. That brings the total to 3,360 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 64 more Tanach words',
    body: 'Another 64 rare words now have checked meanings and quotes from the commentators. That brings the total to 3,139 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 92 more Tanach words',
    body: 'Another 92 rare words now have checked meanings and quotes from the commentators. That brings the total to 3,075 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 91 more Tanach words',
    body: 'Another 91 rare words now have checked meanings and quotes from the commentators. That brings the total to 2,983 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 119 more Tanach words',
    body: 'Another 119 rare words now have checked meanings and quotes from the commentators. That brings the total to 2,892 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 70 more Tanach words',
    body: 'Another 70 rare words now have checked meanings and quotes from the commentators. That brings the total to 2,773 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 51 more Tanach words',
    body: 'Another 51 rare words now have checked meanings and quotes from the commentators. That brings the total to 2,703 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 129 more Tanach words',
    body: 'Another 129 rare words now have checked meanings and quotes from the commentators. That brings the total to 2,652 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 131 more Tanach words',
    body: 'Another 131 rare words now have checked meanings and quotes from the commentators. That brings the total to 2,523 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 42 more Tanach words',
    body: 'Another 42 rare words now have checked meanings and quotes from the commentators. That brings the total to 2,392 words.',
  },
  {
    date: '2026-12-16',
    title: 'Try study notes on four Yerushalmi pages',
    body: 'Yerushalmi Berakhot 1a to 2b now show a trial notes panel: the sages named on the page, underlined in the text by generation, and how the argument goes, section by section. Hover a section to see its passages. The preview remains staging-only.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 141 more Tanach words',
    body: 'Another 141 rare words now have checked meanings and quotes from the commentators. That brings the total to 2,350 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 87 more Tanach words',
    body: 'Another 87 rare words now have checked meanings and quotes from the commentators. That brings the total to 2,209 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read corrected notes on 20 Tanach words',
    body: 'Twenty word notes misstated a source: a view credited to the wrong commentator, a claim the source does not make, or a wrong verse number. Each note now says what its source says.',
  },
  {
    date: '2026-12-16',
    title: 'Read Sirilio beside Yerushalmi Berakhot',
    body: 'The outer column of the Yerushalmi preview now shows Sirilio, a line-by-line commentary with far more notes than Mareh HaPanim. Penei Moshe stays in the inner column. The preview remains staging-only.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 77 more Tanach words',
    body: 'Another 77 rare words now have checked meanings and quotes from the commentators. That brings the total to 2,122 words.',
  },
  {
    date: '2026-12-16',
    title: 'Read checked meanings for 1,154 more Tanach words',
    body: 'Another 1,154 rare words now have checked meanings and quotes from the commentators. That brings the total to 2,045 words.',
  },
  {
    date: '2026-12-15',
    title: 'Read checked meanings for 183 more Tanach words',
    body: 'Another 183 rare words now have checked meanings and quotes from the commentators. That brings the total to 891 words.',
  },
  {
    date: '2026-12-15',
    title: 'Read uncertain sage names at their exact source',
    body: 'Repeated saved answers now appear together under one name case. Open the case to compare the answers, including disagreements, and follow links to the segments containing the name. Missing locations and partial lists are marked.',
  },
  {
    date: '2026-12-15',
    title: 'Read checked meanings for 221 more Tanach words',
    body: 'Another 221 rare words now have checked meanings and quotes from the commentators. That brings the total to 708 words.',
  },
  {
    date: '2026-12-15',
    title: 'Read Yerushalmi in the familiar daf layout on staging',
    body: 'Yerushalmi Berakhot now uses the same page layout, zoom, and translation popup as Bavli, with Vilna page navigation and Penei Moshe and Mareh HaPanim around the main text. The preview remains staging-only.',
  },
  {
    date: '2026-12-15',
    title: 'Keep the two Assi sages distinct',
    body: 'Two entries for Rabbi Assi, the student of Rabbi Yochanan, now lead to one person with the same generation. The earlier Rav Assi stays separate. A shared name no longer chooses him just because his ID matches, and the Ami–Asi pair is no longer offered as one person.',
  },
  {
    date: '2026-12-15',
    title: 'Keep rare-word underlines on the printed words',
    body: 'Tanach rare words now use their place in the displayed verse. Words split by a dash and written/read forms printed together keep their underlines. Existing notes stay on the same words.',
  },
  {
    date: '2026-12-15',
    title: 'Read checked meanings for 73 more Tanach words',
    body: 'Another 73 rare words now have checked meanings and quotes from the commentators. That brings the total to 480 words.',
  },
  {
    date: '2026-12-15',
    title: 'Try reading Yerushalmi Berakhot on staging',
    body: 'The staging site has a source-text preview of Yerushalmi Berakhot in Hebrew and English, with chapter and halakhah navigation, translation notes, and links to individual segments. The production reader is unchanged.',
  },
  {
    date: '2026-12-15',
    title: 'Find more rare words underlined in Tanach',
    body: 'Rare words now keep their underlines when the displayed text adds or drops a vav or yod. A repeated word in Ezekiel now points to the right copy. Existing word notes stay in place.',
  },
  {
    date: '2026-12-15',
    title: 'Read more checked meanings for rare Tanach words',
    body: 'Another 208 rare words now have checked meanings and quotes from the commentators. That brings the total to 320 words.',
  },
  {
    date: '2026-12-15',
    title: 'Read Hebrew words beside their English meanings',
    body: 'Tanach word cards keep a Hebrew word and its English explanation in reading order, even when the explanation wraps onto a second line.',
  },
  {
    date: '2026-12-15',
    title: 'Read checked meanings for rare words in Tanach',
    body: 'Some underlined words now open with a checked meaning and quotes from the commentators. The card tells you when a rare word comes from a common root or when its meaning is uncertain.',
  },
  {
    date: '2026-12-15',
    title: 'A more careful list of rare words in Tanach',
    body: 'Names and common Aramaic words are no longer underlined as rare, so Daniel is far less marked up. A word written one way and read another is counted once, and each count now matches the places listed. Meanings come from a newer dictionary, and the card says when a word is Aramaic or is the written or the read form.',
  },
  {
    date: '2026-12-14',
    title: 'Safer commentary text and a tighter site',
    body: 'Commentaries and their translations are now cleaned before they are shown, so they can carry formatting and nothing else. Tools meant for the site owner now ask for the owner’s key, and the site keeps less about each visitor’s browser.',
    pr: 948,
  },
  {
    date: '2026-12-07',
    title: 'A sage’s full name opens the right sage',
    body: 'On Kiddushin 13b the name רב אסי opened Rav, because only the word רב was linked. A name of two words or more now links as a whole, also where the printed page and Sefaria spell it differently. When the page’s list does not have the full name, the words stay unlinked.',
  },
  {
    date: '2026-12-03',
    title: 'A quieter shiur player with study notes',
    body: 'The demo player now keeps chapters and settings in a compact menu. The daf holds your place through explanations, and a few relevant story cards can open alongside the audio without replacing a card you chose.',
  },
  {
    date: '2026-12-03',
    title: 'Keep the shiur player below the daf',
    body: 'The demo player stays at the bottom while the reader reveals the first spoken passage and each new daf. Printed abbreviations now keep the highlights moving through the King of Kings passage.',
  },
  {
    date: '2026-12-03',
    title: 'Listen inside the full Talmud reader',
    body: 'The shiur demo now uses the real reader, with its printed daf, source marks and study sidebar. The compact player uses the reader’s controls. Saved notes remain available; new generation is disabled in the demo.',
  },
  {
    date: '2026-12-03',
    title: 'Follow a recorded shiur on the daf',
    body: 'A separate demo follows Rabbi Shmuel Silber’s Berakhot 33a shiur with highlights on the daf, a seekable timeline, and chapter shortcuts. Matches and timings are experimental; the main reader is unchanged.',
  },
  {
    date: '2026-12-03',
    title: 'Study notes come from the newest model everywhere',
    body: 'Tanach notes and any fallback now use the same newest model as the Talmud notes. Notes already written do not change.',
  },
  {
    date: '2026-12-03',
    title: 'Share Tanach with clearer study features',
    body: 'The Tanach.dev preview now highlights classic commentaries by verse and the weekly parsha with summaries and maps.',
  },
  {
    date: '2026-12-03',
    title: 'A clearer introduction when you share Tanach',
    body: 'The Tanach.dev preview now introduces an interactive online Tanach. It shows Genesis with its section labels and highlights English and Hebrew study, classic commentaries, Midrash, Talmud links, maps, and explanations beside the verses.',
  },
  {
    date: '2026-12-03',
    title: 'A clearer introduction when you share a link',
    body: 'The Talmud.dev preview now introduces an interactive online Talmud. It highlights the traditional page layout, four or more languages, argument maps, background context, and explanations pinned to the text.',
  },
  {
    date: '2026-12-02',
    title: 'Read the Talmud in Spanish',
    body: 'Choose ES to read the menus, study notes and answers in Spanish. Tap a word or phrase for its Spanish translation. On a first visit, the reader follows your browser’s language.',
  },
  {
    date: '2026-12-02',
    title: 'Translate the sentence around a word',
    body: 'Tap Sentence to translate the full sentence in English, Hebrew or French. When the reader finds a shorter expression, tap Phrase to translate it. Word returns to the word you tapped.',
  },
  {
    date: '2026-12-02',
    title: 'See study paths in charts and compare reader costs',
    body: 'Choose a feature to see how often it returned a result. Follow the bars to see how far readers got. The Cost tab includes Tanach generation costs on both sites, with your current reader first.',
  },
  {
    date: '2026-12-02',
    title: 'Translate a phrase from any word',
    body: 'Tap either word of מאי דכתיב to see what the expression means. For other words, choose Phrase and tap the other end of the passage you want to translate.',
  },
  {
    date: '2026-12-02',
    title: 'Open the same analytics dashboard on either reader',
    body: 'Analytics opens on Traffic on both sites. Study journeys is the last tab. On Tanach, the Cost tab also links to the chapter cost report.',
  },
  {
    date: '2026-12-02',
    title: 'Keep reading while notes load',
    body: 'The daf stays in place as notes arrive, so you can tap a word or open a section more quickly.',
  },
  {
    date: '2026-12-02',
    title: 'See study activity from both readers in one report',
    body: 'Open Analytics on either site to compare feature use on Talmud and Tanach. The report shows which tools people opened and what happened. Expand a reading path to see how far readers got.',
  },
  {
    date: '2026-12-02',
    title: 'Choose a word or its phrase',
    body: 'When you tap a word in a familiar phrase, two small buttons let you switch between the word you tapped and the whole phrase.',
  },
  {
    date: '2026-12-02',
    title: 'Keep the selected words highlighted as notes load',
    body: 'When more notes arrive on the daf, the highlight and the translation popup stay on the words you selected.',
  },
  {
    date: '2026-12-02',
    title: 'See where study tools work and where readers get stuck',
    body: 'The Usage page shows which study tools people open on small and large screens, how often they get a result, and how MCP calls finish. Readers can turn off study counts in the More menu.',
  },
  {
    date: '2026-12-02',
    title: 'Tap a word to read a familiar phrase',
    body: 'Tap either word of מאי טעמא to see what the phrase means in English, Hebrew or French. Choose Word only to go back. On a phone, tap the last word to translate a longer selection. Word translations can also use a backup when the main service reaches its spending limit.',
  },
  {
    date: '2026-12-02',
    title: 'The translation status page shows what the job really did',
    body: 'The admin status for the overnight translation now shows when the job last ran, what it did and its running totals. Before, it said the job was off even when it was on.',
  },
  {
    date: '2026-12-02',
    title: 'More pages in French and Hebrew',
    body: 'Overnight, pages that have English notes but no French or Hebrew ones get a translation of the English. In French these are the notes. In Hebrew they show while a note is written from the daf in Hebrew, which then replaces them. Notes already written in French or Hebrew are never changed. Verse references and names stay exactly as in the English.',
  },
  {
    date: '2026-12-01',
    title: 'Links shared on X show a picture again',
    body: 'A talmud.dev or tanach.dev link posted on X (Twitter) now shows the site picture under it. Before, X skipped the picture and showed a bare link.',
  },
  {
    date: '2026-12-01',
    title: 'French is now a language of the site',
    body: 'Switch to FR at the top right and the whole page, with its cards and questions, is in French. The site now opens in French or Hebrew by itself if your browser is set to one of them. The daily daf is prepared in English, Hebrew and French. francais.talmud.dev now takes you to talmud.dev in French.',
  },
  {
    date: '2026-12-01',
    title: 'Page costs are now tracked in every language',
    body: 'The usage tools now show exactly what each daf cost to build, split by language and by card. Before, only some cards were counted and recent work did not show.',
  },
  {
    date: '2026-12-01',
    title: 'Every Flash note now uses the newest Flash model',
    body: 'Argument, pesukim, background and the other notes that used DeepSeek V4 Flash now use V4.1 Flash, the October version. It is newer and costs less per word at the cheapest hosts. Notes already written stay as they are.',
  },
  {
    date: '2026-12-01',
    title: 'Rabbi, halacha and story notes now use a cheaper model',
    body: 'New rabbi notes, halacha notes and story interpretations are written by DeepSeek V4.1 Flash instead of V4 Pro. It costs about a tenth as much. Notes already written stay as they are.',
  },
  {
    date: '2026-12-01',
    title: 'Bold opening words on the daf, as in print',
    body: 'Each Mishnah and Gemara now opens in bold: the מתני׳ or גמ׳ label and the word after it. In Rashi and Tosafot, the words each comment quotes from the daf (the dibbur hamatchil) are bold too, so you can see where each comment starts.',
  },
  {
    date: '2026-12-01',
    title: 'The Data page uses the full screen, and shows what we read for each page',
    body: 'The Data page now fills the screen. On the printed daf, each note sits in the margin nearer its words, so both sides fill evenly, and each note says how it was placed. A new view lists every text we gathered for the page, grouped by kind. Point at one to see which lines of the Gemara it belongs to and how it was tied there. Arrows step to the next or previous side of the daf.',
  },
  {
    date: '2026-12-01',
    title: 'A clearer How it is made, and a sage explorer you can search',
    body: 'On the Data page, How it is made is now cards for every text we read and every note we write, joined by lines. Click a card to see its parts and how much of the Talmud has it. The sages tab now shows one sage at a time: everyone we found them talking with, by generation and by Land of Israel or Babylonia, coloured by whether they disagree, agree, discuss or quote each other. A search box finds any sage in English or Hebrew.',
  },
  {
    date: '2026-12-01',
    title: 'Tidbit essays and Rishonim summaries are back on every page',
    body: 'These two notes were switched off on pages nobody had opened yet, so some pages had them and some did not. They now load on every page, like the other notes.',
  },
  {
    date: '2026-12-01',
    title: 'Question boxes, Bi’yun, charts and Yerushalmi parallels are off talmud.dev for now',
    body: 'The "ask a question" box under each card, its suggested questions, the Questions chip, Bi’yun, comparison charts and Yerushalmi parallels now appear only on staging.talmud.dev while they are being reworked. Nothing else on talmud.dev changes.',
  },
  {
    date: '2026-12-01',
    title: 'Tidier lines on the Data page, and one tab for how it is made',
    body: 'On the printed daf, each note now has a straight line that runs out under its words and turns once in the margin, and no two lines cross. The lists of what we read and what we write now sit under the map that joins them; click either side of the map to jump to its row. The map of the sages opens much faster.',
  },
  {
    date: '2026-11-30',
    title: 'The Data page shows the printed daf with our notes in its margins',
    body: 'The Data page now opens on the real printed page of the daf you were reading, with each of our notes in the margin and a line to the words it is about. Two new tabs show which texts each kind of note is written from, and a map of every sage by era and place.',
  },
  {
    date: '2026-11-30',
    title: 'Long names no longer get cut off in the Data page graph',
    body: 'On the Data page, the sage link graph now has room for long names such as Rabbi Yehudah b. Ilai.',
  },
  {
    date: '2026-11-30',
    title: 'Pre-built dafim now include the argument summary',
    body: 'When a daf is built ahead of time (in any language), the short summary of each argument section is now built too. Before, the first reader had to wait for it.',
  },
  {
    date: '2026-11-30',
    title: 'The Data page builds up one line of the daf, layer by layer',
    body: 'Pick a line and watch what we add to it: where it sits in the argument, who speaks, the verse it quotes, the law, a story, a parallel, what the Rishonim say. Below, search for any sage and see who they are linked to.',
  },
  {
    date: '2026-11-30',
    title: 'The Questions chip is back on the test site only',
    body: 'The Questions chip is still being worked on, so it is hidden on talmud.dev again and stays on staging.talmud.dev. Nothing else changes.',
  },
  {
    date: '2026-11-30',
    title: 'Analytics can name callers once they are confirmed',
    body: 'The API tab on Analytics now shows callers I have confirmed as my own jobs, instead of lumping them in with unknown callers. The speed limit also never applies to a real browser, such as a link opened inside a phone app.',
  },
  {
    date: '2026-11-30',
    title: 'Analytics has an API tab',
    body: 'A new API tab on Analytics shows who calls the API directly: apps that name themselves, apps that report their own use, and who went over the speed limit. Older calls from AI assistants and named apps are labeled too, without changing any stored numbers.',
  },
  {
    date: '2026-11-30',
    title: 'Apps can name themselves and report their own use',
    body: 'Anyone calling the API can now send an X-App header, so their calls are counted under their app. An app that keeps its own copy of the data can report how much it used it. Direct API callers also have a speed limit, which for now is only logged. The Connect page explains all of it.',
  },
  {
    date: '2026-11-30',
    title: 'Questions: ask your own, and every answer quotes its sources',
    body: 'The Questions chip now has two questions for newcomers and two harder ones, and a box to ask your own (10 new questions a day). Each claim in an answer shows the exact words it rests on: the Gemara itself, Rashi, Tosafot and the other rishonim, and passages Sefaria links from the daf (other Gemara, Mishnah, Tosefta, Yerushalmi, Tanakh, and the Rambam and Shulchan Arukh). Each comes with links to the full passage, the line on the daf and Sefaria. A question that is off-topic, or that the daf does not answer, gets a plain "no" instead of a guess.',
  },
  {
    date: '2026-11-30',
    title: 'The Data page shows the daf with its notes on it',
    body: 'On the Data page, one real daf is shown with each note marked where it sits: underlined words, coloured bars beside the lines, and a panel that shows the note when you point at it.',
  },
  {
    date: '2026-11-30',
    title: '15 more sages, written from the text',
    body: 'Sages the Talmud names but Sefaria does not list now have a short entry, drafted from the passages that mention them, such as Rav Kahana (I), Ulla bar Rav and Rav Chaviva. They are marked as not yet reviewed.',
  },
  {
    date: '2026-11-30',
    title: 'The Connect page is now in my own words',
    body: 'The Connect page is written in the first person. It says plainly that I pay for the servers and the AI myself, and asks people to read from here instead of keeping a copy.',
    pr: 895,
  },
  {
    date: '2026-11-30',
    title: 'The Data page starts with one real daf',
    body: 'The Data page now opens by following one daf: the notes we wrote for it, how each is tied to the text, and the sages and links it connects to.',
  },
  {
    date: '2026-11-30',
    title: '23 more sages in our list',
    body: 'We added sages that Sefaria lists and we were missing, such as Rav Kahana (IV), Rabbi Shimon b. Menasya, Rabbi Pappeyas and Rabbi Levitas of Yavneh. Each can now be named in the text.',
  },
  {
    date: '2026-11-30',
    title: 'The test site shows the real Analytics numbers',
    body: 'On staging.talmud.dev, the Analytics page now reads the live site’s numbers instead of an empty page, and staging visits are counted in them.',
  },
  {
    date: '2026-11-30',
    title: 'The Data page has tabs',
    body: 'The Data page is split into Overview, What we read, What we make and Not matched yet, so each one gets its own page instead of one long scroll.',
  },
  {
    date: '2026-11-30',
    title: 'Changelog link in the footer',
    body: 'The footer at the bottom of the reader now links to this changelog.',
  },
  {
    date: '2026-11-30',
    title: 'The loading bar no longer gets in the way',
    body: 'While a daf loads, the progress bar now floats at the bottom of the screen (just above the Read and Translate buttons on a phone). It no longer pushes the page around or covers the header, and you can click or tap straight through it.',
    pr: 886,
  },
  {
    date: '2026-11-30',
    title: 'Connect is now a guide for assistants and for your own apps',
    body: 'The MCP page is now the Connect page. It shows how to add talmud.dev to an AI assistant, and how to call the data from your own app or agent, with working examples. It also asks people to name their app in the User-Agent and to read from us instead of keeping a copy. Old #mcp links still work.',
    pr: 885,
  },
  {
    date: '2026-11-30',
    title: 'Early preview: a Questions chip with cited answers',
    body: "A new Questions chip lists about six questions for the daf, each answered in short claims. Every claim points to the Gemara line or the Rashi, Tosafot or rishonim passage it comes from. Click a source to read it, mark the line on the daf, or open it in Sefaria. The first time you open it on a daf it takes a minute or two to write the questions; after that it is instant. The chip is on by default. Charts, Yerushalmi parallels and Bi'yun are put away for now, and the per-mark on/off switches are gone. Fixed the Questions panel coming up empty when the answer had Hebrew abbreviations in it.",
    pr: 891,
  },
  {
    date: '2026-11-30',
    title: 'French: names and terms are spelled one way',
    body: 'In French, each sage is now spelled the same way all through a daf (Méïr, Yohanan, Shmouel, Rachi, Tossafot), the page text is called the Guemara, and the Hebrew comes first with the French in parentheses. The Geography card no longer shows English lines in French.',
    pr: 882,
  },
  {
    date: '2026-11-30',
    title: 'A Data page, and a shorter footer',
    body: 'The footer now has six links: About, Analytics, Data, Connect, GitHub and Tanach. The new Data page shows what we read, what we make from it, and the names we have not matched yet, and links to People, the passage map, text alignment and How it works. Usage is now called Analytics and always opens on Traffic.',
    pr: 880,
  },
  {
    date: '2026-11-30',
    title: 'The Geography chip is now Bavel & Israel, with a map for each land',
    body: 'The panel opens with a bar showing how many of the daf’s sages come from Eretz Yisrael and how many from Bavel, and how many lived in both. Below it are two maps side by side, one for each land. If every sage on the daf is from one land, you get a single larger map.',
  },
  {
    date: '2026-11-30',
    title: 'Sage lookup failures show up and can be retried',
    body: 'When looking up a sage fails, the reader now says so and lets you try again, instead of showing nothing.',
    pr: 877,
  },
  {
    date: '2026-11-29',
    title: 'French interface',
    body: 'The reader, the About page and the loading text can now be read in French, with Hebrew names first as in English.',
    pr: 869,
  },
  {
    date: '2026-11-29',
    title: 'Share previews for talmud.dev and tanach.dev',
    body: 'Links to either site now show a preview card when pasted into a chat or a post.',
    pr: 868,
  },
];
