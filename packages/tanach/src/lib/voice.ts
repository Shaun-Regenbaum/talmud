/**
 * The voice of tanach.dev, in one place.
 *
 * tanach.dev is a Torah study site. Its readers learn Tanach as Torah. History,
 * maps and archaeological finds are shown because they make the learning
 * richer: they let the reader picture the city, hold the seal, hear the idiom.
 * They are never shown to test the text, and the site never tells a reader what
 * the evidence fails to show.
 *
 * This went wrong once. The first archaeology prompt asked for "what archaeology
 * does NOT prove or where scholars debate", and every chapter note ended with a
 * paragraph like "No inscription names Moses, so the narrative cannot be
 * confirmed". Three things here stop that from coming back:
 *
 *   1. TANACH_VOICE — the rule, as prompt text. Any producer that writes about
 *      history, places or finds puts it in its system prompt.
 *   2. findVoiceBreaches — the same rule as patterns. tests/voice.test.ts runs
 *      it over every prompt, every catalog entry and every UI string, so a new
 *      prompt or find written in the wrong voice fails CI.
 *   3. keepInVoice — drops any generated sentence that breaks the rule before a
 *      note is saved or served, so a model that ignores the prompt still cannot
 *      put that sentence in front of a reader.
 */

export const TANACH_VOICE = [
  'VOICE (hard rules). tanach.dev is a Torah study site. Its readers are learning',
  'Tanach as Torah, and you are their teacher, not a critic of the text.',
  '- The chapter is the subject and it is taken as given. A find, a place or a',
  '  piece of history is brought for one reason: it helps the reader picture or',
  '  understand what they are learning. It is never brought to test the chapter.',
  '- Never say what a find or the historical record does NOT show, name, mention,',
  '  prove or confirm. Never write that something "cannot be confirmed", "is',
  '  debated", "is uncertain", "lacks evidence" or "remains open", and never',
  '  report that scholars disagree. If a find has nothing interesting to add on',
  '  a point, say nothing about that point.',
  '- Never weigh whether an event happened. Never discuss who wrote a book of',
  '  Tanach, when it was written or edited, or how it "developed".',
  '- Never say that Tanach borrowed from, drew on, adapted or answers another',
  "  people's text. You may say that the same custom, law, phrase or image is",
  '  found in the world around Israel, and you may say what is different in the',
  '  Torah.',
  '- Do not swing the other way: do not announce that a find "proves" the Torah.',
  '  The text does not need proving. Show the find and what it lights up.',
  '- Use the tradition\'s words: "Tanach", "the Torah", "the Prophets". Never',
  '  "the Hebrew Bible", "the Old Testament" or "the biblical author".',
  '- Write "God" or "the LORD". Never spell out the four-letter Name in English',
  '  letters, even when an inscription has it.',
  '- An old scroll or translation is shown for how old it is, how it is written',
  '  and how closely it matches the text we read. Never say it has a different,',
  '  fuller or better reading, or that our text is missing anything.',
  '- Warm, plain and concrete, like a teacher showing a class a photograph.',
].join('\n');

interface VoiceRule {
  /** Short name, shown in test failures and in a note's recorded issues. */
  id: string;
  re: RegExp;
}

/**
 * Wording that has no place in reader-facing text on tanach.dev. Each pattern
 * is narrow on purpose: it has to catch the doubting sentence without touching
 * a good one. "The Lament for Ur, composed around 2000 BCE" is fine (it dates a
 * find); "when the book was composed" is not (it dates Tanach). "Borrowed
 * animals" is a law in Exodus 22; "borrowed from" is a claim about the text.
 */
const VOICE_RULES: readonly VoiceRule[] = [
  // ── English ──────────────────────────────────────────────────────────────
  {
    id: 'cannot-confirm',
    re: /\b(?:can\s?not|can't|could not|unable to|impossible to|no way to|hard to|difficult to|can neither|could neither)\s+(?:be\s+)?(?:\w+\s+)?(?:confirm|verif|prove|corroborat|establish|dat(?:e|ed)\b|know\b|say\b|tell\b|determine|identif|locat|shown\b|settle)/i,
  },
  {
    id: 'does-not-prove',
    re: /\b(?:does|do|did|would|will|can)\s?(?:not|n't)\s+(?:by itself\s+|itself\s+|directly\s+|actually\s+|independently\s+|in any way\s+)?(?:prove|confirm|corroborat|verif|establish|settle|demonstrate|show that|mean that|name\b|mention|refer to|record\b|attest|describe|identify|date\b|tell us)/i,
  },
  {
    id: 'no-evidence',
    re: /\b(?:no|not any|without|lack(?:s|ing)?|absence of|lack of)\s+(?:[\w-]+\s+){0,5}?(?:evidence|proof|confirmation|corroboration|inscription|excavation|artifact|record|document|source|trace|attestation|parallel|tablet)s?\b|\b(?:little|scant|limited|thin|slender)\s+(?:\w+\s+)?(?:evidence|proof|confirmation|corroboration)\b/i,
  },
  {
    id: 'says-nothing',
    re: /\b(?:says?|said|tells? us|reveals?|records?|offers?|provides?|gives?)\s+(?:us\s+)?(?:nothing|little|no information|no detail)\b/i,
  },
  {
    id: 'never-mentions',
    re: /\b(?:never|nowhere|not once)\s+(?:mention|name|refer|record|describe)(?:s|ed)?\b|\b(?:is|are|was|were|has been|have been)\s+(?:not|never|nowhere)\s+(?:[\w-]+\s+)?(?:named|mentioned|confirmed|corroborated|attested|recorded|identified|verified|supported|documented)\s+(?:in|by|on|at|among|outside|anywhere|elsewhere|there|here)\b/i,
  },
  {
    id: 'not-found',
    re: /\b(?:has|have|had)\s+(?:not|never|yet to)\s+(?:been\s+|be\s+)?(?:identified|found|located|uncovered|recovered|turned up|confirmed|produced|yielded)\b|\bnot\s+(?:securely|firmly|reliably|independently|externally)\s+\w+/i,
  },
  {
    id: 'only-shows',
    re: /\b(?:shows?|confirms?|proves?|attests?|indicates?|establish(?:es)?|tells? us)\s+(?:only|merely|no more than)\b|\b(?:only|merely)\s+(?:shows?|confirms?|proves?|attests?|indicates?)\b/i,
  },
  {
    id: 'not-the-events',
    re: /\bnot\s+(?:to\s+|of\s+|for\s+|about\s+)?(?:the|its|any|this chapter's|the chapter's)\s+(?:specific\s+|particular\s+|historical\s+|actual\s+)?(?:events?|details|story|narrative|episode|contents?|historical practice)\b|\bnot that\b[^.]{0,80}\b(?:occurred|happened|took place)\b/i,
  },
  {
    id: 'rather-than-proof',
    re: /\b(?:rather than|instead of|and not|but not|, not)\s+(?:as\s+)?(?:a\s+|an\s+|any\s+|the\s+)?(?:direct\s+|specific\s+|independent\s+|external\s+)?(?:match|confirmation|proof|evidence|corroboration|record of|source|borrowing|dependence|biblical claim)\b/i,
  },
  {
    id: 'not-proof',
    re: /\b(?:not|no|never|hardly)\s+(?:a\s+|an\s+|any\s+|direct\s+|itself\s+|in itself\s+)*(?:proof|evidence|confirmation|source|borrowing)\s+(?:that|of|for|or)\b/i,
  },
  {
    id: 'claims',
    re: /\b(?:biblical|theological|literary|the text's|the chapter's|the book's|the Bible's)\s+claims?\b|\btheological(?:ly)?\s+(?:shap\w+|construct\w*|agenda|framing|geography|fiction|invention)\b/i,
  },
  {
    id: 'beyond-archaeology',
    re: /\b(?:outside|beyond)\s+(?:what|the reach of|the scope of)\b[^.]{0,40}\b(?:archaeology|history|evidence|historians?)\b|\bmatters? of (?:interpretation|faith|belief|debate|dispute|speculation)\b|\bexternal (?:historical )?verification\b/i,
  },
  {
    id: 'scholars-debate',
    re: /\b(?:scholars?|historians?|archaeologists?|researchers?|experts?|critics?)\s+(?:still\s+|continue to\s+|have long\s+|also\s+|generally\s+|often\s+)?(?:debate|disagree|dispute|differ|question|doubt|are divided|are split|remain divided|argue|caution|are skeptical|are sceptical|reject|dismiss)/i,
  },
  {
    id: 'debated',
    re: /\b(?:debated|disputed|controversial|controversy|uncertain|uncertainty|unclear|unresolved|inconclusive|speculative|tentative|conjectur\w+|open question|open to question|remains? open|still open|matter of debate|subject of debate|scholarly debates?|scholarly dispute|scholarly consensus|no consensus)\b/i,
  },
  {
    id: 'historicity',
    re: /\b(?:historicity|unhistorical|ahistorical|non-?historical|not historically|not (?:a )?histor(?:y|ical) (?:record|report|account|fact|event)|historical reliability|historical accuracy|historically (?:accurate|reliable|doubtful|questionable|plausible))\b/i,
  },
  {
    id: 'unattested',
    re: /\b(?:unattested|not attested|unconfirmed|unproven|unverified|unverifiable|uncorroborated|undocumented)\b/i,
  },
  {
    id: 'record-is-silent',
    re: /\b(?:histor\w+|archaeolog\w+|record|records|evidence|sources?|inscriptions?|texts?|documents?|finds?|artifacts?|tablets?|it|they)\s+(?:is|are|remains?|stays?|falls?)\s+(?:entirely\s+|completely\s+|otherwise\s+|largely\s+)?silent\b|\b(?:leaves?|left)\s+(?:\w+\s+){0,4}(?:silent|unanswered|unsettled|unconfirmed|in doubt)\b/i,
  },
  {
    id: 'dating-the-text',
    // Needs a cue that the sentence is about WHEN or BY WHOM: "was composed in
    // the late monarchy", "when the chapter was composed". A note on spelling
    // ("the text is written אזכיר but read אזכור") has none and passes.
    re: /\b(?:book|chapter|text|passage|story|narrative|account|poem|psalm|Torah|Pentateuch|Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Samuel|Kings|Isaiah|Jeremiah|Ezekiel|Jonah|Psalms?|Proverbs|Job|Ruth|Esther|Daniel|Ezra|Nehemiah|Chronicles|Lamentations|Ecclesiastes|Song of Songs)\s+(?:was|were|is|are|may have been|might have been|must have been|had been)\s+(?:probably\s+|likely\s+|first\s+|later\s+|finally\s+|originally\s+)?(?:composed|written|written down|redacted|edited|compiled|shaped|authored|finali[sz]ed)\s+(?:and \w+\s+)?(?:in|during|by|around|about|after|before|centuries|long|much|late|later|early|earlier|sometime|no earlier|no later|over|across|under)\b|\b(?:when|in which|by the time|after|before|whether)\s+(?:the|this|that)?\s*(?:book|chapter|text|passage|story|poem|psalm|song|Torah|Deuteronomy|Genesis)\s+(?:was|were)\s+(?:composed|written|written down|redacted|edited|compiled|authored)\b|\b(?:Persian|Hellenistic|exilic|post-?exilic|monarchic)[- ](?:period|era)\s+or later\b|\bwho (?:wrote|composed) (?:it|the (?:psalm|book|chapter|song))\b/i,
  },
  {
    id: 'authorship',
    re: /\b(?:(?<!Davidic )(?<!Mosaic )(?<!Solomonic )authorship|redact(?:or|ors|ion|ed)|date of composition|time of (?:its )?composition|compositional|final form|present form|took (?:its )?shape|documentary hypothesis|source criticism|biblical criticism|Deuteronomis(?:t|tic)|Priestly (?:source|writer|author)|biblical (?:author|writer|editor|redactor|scribe|narrator)s?|(?:the )?(?:author|authors|writer|writers|editor|editors) of (?:the |this )?(?:book|chapter|text|passage|story|Torah|Genesis|Exodus|Leviticus|Numbers|Deuteronomy))\b/i,
  },
  {
    id: 'borrowed-from',
    re: /\b(?:borrow(?:ed|s|ing)?|derive[sd]?|deriving|adapt(?:ed|s|ing)?|copied|lifted|dependent|depends?|drawn|draws?|drew|drawing|modell?ed|patterned|based)\s+(?:directly\s+|heavily\s+|consciously\s+|in part\s+)?(?:from|on|upon)\b[^.]{0,90}?\b(?:texts?|traditions?|sources?|myths?|epics?|poems?|hymns?|motifs?|stock|scribal|Amenemope|Gilgamesh)\b|\bdirect(?:ion of)? (?:borrowing|influence|dependence|source)\b/i,
  },
  {
    id: 'myth-of-tanach',
    re: /\b(?:biblical|Israelite|Hebrew|Genesis|Torah)\s+(?:myth|myths|legend|legends|folklore|folk ?tale|saga|fiction)\b|\b(?:legendary|mythical|fictional|folkloric|etiological|aetiological)\s+(?:story|tale|account|narrative|figure|king|character|material|elements?)\b|\bnot (?:a )?(?:literal|factual)\b/i,
  },
  {
    id: 'outsider-name-for-tanach',
    re: /\b(?:Hebrew Bible|Old Testament|Hebrew Scriptures|Yahweh|Jehovah|Yahwis[tm]\w*)\b/i,
  },
  {
    // The four-letter Name spelled in English letters. Case matters: this is
    // the acronym, not a word.
    id: 'the-name-spelled-out',
    re: /\b(?:YHWH|YHVH|JHWH|JHVH)\b/,
  },
  {
    // A scroll or translation set against the text we read.
    id: 'differs-from-our-text',
    // Narrow on purpose. "Ikausu, a variant of the name Achish" and "the
    // missing words of the seal" are about a name and a broken stone, not
    // about the text of Tanach, and must pass.
    re: /\b(?:(?:textual|ancient|scribal|early)\s+(?:\w+\s+)?variants?|variant readings?|variants? (?:from|against|of) the (?:Masoretic|received|traditional)|textual (?:readings?|expansions?|differences?)|scribal (?:expansions?|additions?|errors?|changes?)|(?:missing|lost|omitted) (?:"?nun"?\s+)?(?:verse|paragraph)|(?:differs?|departs?|diverges?) from the (?:Masoretic|received|traditional)|against the Masoretic|(?:longer|shorter|fuller|better|more original) reading|(?:fuller|better|more original) (?:text|version)|original reading)\b/i,
  },
  {
    id: 'he-differs-from-our-text',
    re: /חילופי? נוסח|שינויי נוסח|נוסח (?:אחר|שונה|ארוך|קצר|מקורי)(?![א-ת])|(?:פסוק|שורה|פסקה)\s+(?:ה)?(?:חסר|חסרה)(?![א-ת])|ה"נון" החסר|מסורות עריכה/,
  },
  {
    id: 'prompt-leak',
    re: /\b(?:supplied|provided)\s+(?:catalog|list|items?|finds?)\b/i,
  },
  // ── Hebrew ───────────────────────────────────────────────────────────────
  {
    id: 'he-cannot-confirm',
    re: /(?<![א-ת–־\-׳״'"])(?<!פסוק\s)(?<!פסוקים\s)[ושכ]?(?:לא ניתן|אי[־ -]?אפשר|אין אפשרות|קשה|לא נוכל|אין דרך|אין (?:ל\S+\s+)?יכולת|(?:אינו|אינה|אינם|אינן|לא)\s+(?:יכול|יכולה|יכולים|יכולות))\s+(?:\S+\s+)?(?:לאשר|לאמת|להוכיח|לאשש|לתארך|לקבוע|לדעת|לזהות|להכריע)/,
  },
  {
    id: 'he-does-not-prove',
    re: /(?<![א-ת–־\-׳״'"])(?<!פסוק\s)(?<!פסוקים\s)ו?(?:אינו|אינה|אינם|אינן|איננו|איננה|לא)\s+(?:בהכרח\s+|במישרין\s+|ישירות\s+)?(?:מוכיח|מאשר|מאשש|מאמת|מזכיר|נזכר|מעיד|מתעד|מתאר(?!ך)|מתארכ|מתארך|מזה[הו]|מזהות|מזוה|מאושר|מותיר)\S*/,
  },
  {
    id: 'he-says-nothing',
    re: /(?<![א-ת–־\-׳״'"])(?<!פסוק\s)(?<!פסוקים\s)ו?(?:אינו|אינה|אינם|אינן|לא)\s+(?:אומר|אומרת|אומרים|אומרות|מלמד|מלמדת|מלמדים|מלמדות|מוסר|מוסרת|מוסרים)\s+(?:לנו\s+)?(?:דבר|מאומה|כלום)/,
  },
  {
    id: 'he-none',
    re: /(?:^|[\s"(])ו?(?:שום|אף)\s+(?!על\s|כי\s|ש)(?:\S+\s+){1,5}?(?:לא|אינו|אינה|אינם|אינן)\s+(?:מזכיר|מתעד|מתאר|מאשר|מאשש|מאמת|מוכיח|מעיד|מציין|נוקב|איתר|זיה|מזה|נמצא|נתמך|תומך)/,
  },
  {
    id: 'he-no-evidence',
    re: /(?<![א-ת–־\-׳״'"])(?<!פסוק\s)(?<!פסוקים\s)[ושכ]?(?:אין|ללא|בלי|בהיעדר|חסרה|חסרות)\s+(?:בידינו\s+|לנו\s+|בו\s+|בה\s+|כל\s+|שום\s+)*(?:עדות|עדויות|ראיה|ראיות|הוכחה|הוכחות|אישוש|אישור|כתובת|תיעוד|זכר|מקור|תעודה|מקבילה)/,
  },
  {
    id: 'he-debated',
    re: /(?:שנוי(?:ה|ים|ות)?\s+במחלוקת|במחלוקת\s+(?:בין\s+)?(?:ה?חוקרים|ה?ארכיאולוגים|ה?ארכאולוגים|מחקרית)|נתון(?:ה|ים|ות)?\s+(?:ב)?(?:ויכוח|וויכוח|מחלוקת|דיון)|(?:נותר|נותרת|נותרו|נשאר|נשארת|נשארו|עודנו|עודנה)\s+(?:\S+\s+)?(?:פתוח|פתוחה|פתוחים|פתוחות|בספק|לא ברור|לא ברורה|שנוי|שנויה|במחלוקת|נתון|נתונה|בלתי ודאי|בלתי ודאית)|אינו ודאי|אינה ודאית|לא ודאי|בלתי ודאי|לא ברור|אי[־ -]?ודאות|שאלה פתוחה|(?:ה)?דיון (?:ה)?מחקרי|(?:ה)?מחלוקת (?:ה)?מחקרית|(?<![א-ת–־\-׳״'"])(?<!פסוק\s)(?<!פסוקים\s)ו?(?:אינו|אינה|אינם|אינן|לא)\s+\S+\s+בוודאות)/,
  },
  {
    id: 'he-scholars-debate',
    re: /(?:ה?חוקרים|ה?ארכיאולוגים|ה?ארכאולוגים|ה?היסטוריונים|ה?מבקרים)\s+(?:\S+\s+){0,2}?(?:חלוקים|מתווכחים|נחלקים|נחלקו|חולקים|מטילים ספק|מפקפקים|מתלבטים|דנים בשאלה|מזהירים)/,
  },
  {
    id: 'he-not-the-events',
    re: /(?:ו|,\s*|—\s*|–\s*)לא\s+(?:את|על)\s+(?:ה)?(?:מאורעות|מאורע|אירועים|אירועי|אירוע|פרטי|סיפור|מעשה|מהימנות|נכונות)|ולא\s+(?:אישור|הוכחה|ראיה|עדות|התאמה)\s+(?:ישיר|ישירה)|(?:ידוע|ידועה|ידועים|ידועות)\s+(?:לנו\s+)?רק\s+מ|(?:לאשר|לאשש|לאמת|להוכיח)\s+או\s+(?:להפריך|לשלול|להכחיש)|(?<![א-ת–־\-׳״'"])(?<!פסוק\s)(?<!פסוקים\s)ו?רק\s+(?:מראה|מראים|מעיד|מעידה|מעידים|מאשר|מאשרת)/,
  },
  {
    id: 'he-historicity',
    re: /(?:היסטוריות(?:ו|ה|ם)?\s+של|(?:אמינות|מהימנות)(?:ו|ה|ם)?\s+ה?היסטורית|ה(?:אמינות|מהימנות) ההיסטורית|ניתן לאימות|ביקורת המקרא|מחבר(?:י|ו)?\s+(?:ה)?(?:מקרא|ספר|פרק)|עורך\s+(?:ה)?(?:מקרא|ספר)|(?:ה)?ספר\s+(?:חובר|נכתב|נערך|התגבש|גובש)|מועד חיבור|זמן חיבור|תאריך חיבור|עיצוב תיאולוגי|טענ(?:ה|ות) תיאולוגי(?:ת|ות)|הטענה המקראית|סבירים? היסטורית)/,
  },
  // ── French, Spanish, Italian, Russian (the other reader languages) ───────
  {
    id: 'fr',
    re: /(?:ne (?:prouve|confirme|mentionne|nomme)(?:nt)? pas|ne peu(?:t|vent) (?:pas )?être (?:confirmé|vérifié|prouvé|daté)e?s?|aucune (?:inscription|preuve|trace|fouille|source)|pas de preuve|(?:chercheurs|spécialistes|historiens|archéologues) (?:débattent|sont divisés|contestent|doutent|discutent)|débattue?s?\b|controversée?s?\b|incertaine?s?\b|historicité|Bible hébraïque|Ancien Testament|a été (?:composé|rédigé)e?\b)/i,
  },
  {
    id: 'es',
    re: /(?:no (?:prueba|demuestra|confirma|menciona|nombra)n?\b|no (?:puede|pueden) (?:ser )?(?:confirmar|verificar|probar|datar|confirmad[oa]s?)|ninguna (?:inscripción|prueba|excavación|fuente)|no hay (?:evidencia|pruebas?|inscripción)|(?:estudiosos|investigadores|historiadores|arqueólogos|eruditos) (?:debaten|discuten|están divididos|dudan|cuestionan)|debatid[oa]s?\b|controvertid[oa]s?\b|inciert[oa]s?\b|historicidad|Biblia hebrea|Antiguo Testamento|fue (?:compuest[oa]|redactad[oa])\b)/i,
  },
  {
    id: 'it',
    re: /(?:non (?:prova|dimostra|conferma|menziona|nomina)(?:no)?\b|non (?:può|possono) essere (?:confermat|verificat|provat|datat)\w+|nessuna (?:iscrizione|prova|fonte)|nessuno scavo|non ci sono prove|(?:studiosi|ricercatori|storici|archeologi) (?:dibattono|discutono|sono divisi|dubitano|contestano)|dibattut[oaie]\b|controvers[oaie]\b|incert[oaie]\b|storicità|Bibbia ebraica|Antico Testamento|fu (?:compost[oa]|redatt[oa])\b)/i,
  },
  {
    id: 'ru',
    re: /(?:не (?:доказыва|подтвержда|упомина|называ)(?:ет|ют)|невозможно (?:подтвердить|доказать|проверить|датировать)|нельзя (?:подтвердить|доказать|проверить)|нет (?:никаких )?(?:доказательств|свидетельств|подтверждений|надписей)|ни одна (?:надпись|находка)|(?:уч[её]ные|исследователи|историки|археологи) (?:спорят|расходятся|сомневаются|дискутируют)|спорн(?:ым|ой|ыми|о)(?![а-яё])|историчност|Ветхий Завет|Ветхого Завета|Еврейск(?:ая|ой) Библи|был(?:а|о)? (?:составлен|написан|отредактирован))/i,
  },
];

export interface VoiceBreach {
  rule: string;
  /** The exact words that matched. */
  match: string;
}

/** Every piece of out-of-voice wording in a text. Empty means the text is fine. */
export function findVoiceBreaches(text: string): VoiceBreach[] {
  const found: VoiceBreach[] = [];
  if (!text) return found;
  for (const rule of VOICE_RULES) {
    const hit = rule.re.exec(text);
    if (hit) found.push({ rule: rule.id, match: hit[0] });
  }
  return found;
}

/**
 * Rules about a TOPIC that a prompt or a label has no reason to raise unless it
 * is asking for doubt: scholarly debate, historicity, who wrote a book and
 * when, borrowing. (The other rules catch phrasings like "no source" or "never
 * mention", which are ordinary words inside an instruction or an empty state.)
 */
const DOUBT_TOPICS = new Set([
  'scholars-debate',
  'debated',
  'historicity',
  'unattested',
  'record-is-silent',
  'dating-the-text',
  'authorship',
  'borrowed-from',
  'myth-of-tanach',
  'beyond-archaeology',
  'claims',
  'he-debated',
  'he-scholars-debate',
  'he-historicity',
  'fr',
  'es',
  'it',
  'ru',
]);

/**
 * Does a short piece of text raise one of those topics? This is the check for
 * UI labels and headings, where "No sources yet" is a normal empty state but
 * "What remains open or debated" is not.
 */
export function findDoubtTopics(text: string): VoiceBreach[] {
  return findVoiceBreaches(text).filter((b) => DOUBT_TOPICS.has(b.rule));
}

/**
 * Does a prompt ask the model to hedge, debate or date the text? Run this on a
 * producer's instructions (with TANACH_VOICE and any example labelled WRONG
 * removed, since those quote the banned wording on purpose).
 */
export function findDoubtInstructions(prompt: string): VoiceBreach[] {
  const found = findDoubtTopics(prompt);
  const asksWhatIsNotProven =
    /\b(?:what|where|whether)\b[^.\n]{0,60}\b(?:does|do|can|could)\s?(?:not|n't)\s+(?:prove|settle|confirm|show|establish)\b/i.exec(
      prompt,
    );
  if (asksWhatIsNotProven)
    found.push({ rule: 'asks-what-is-not-proven', match: asksWhatIsNotProven[0] });
  // "…say that the available text does not establish the connection."
  const asksToReportAbsence =
    /\b(?:say|state|note|write|tell the reader|mention|report|acknowledge)\s+(?:so|that|plainly that|honestly that)\b[^.\n]{0,80}\b(?:does not|do not|doesn't|cannot|can't|is not|are not|no)\b/i.exec(
      prompt,
    );
  if (asksToReportAbsence)
    found.push({ rule: 'asks-to-report-absence', match: asksToReportAbsence[0] });
  return found;
}

/**
 * Put "the LORD" where the four-letter Name is spelled out in English letters.
 * An inscription may have the Name, and a model quoting it will copy what it
 * is shown. The reader gets it the way the site writes it everywhere else.
 */
export function writeTheName(text: string): string {
  const name = '(?:YHWH|YHVH|JHWH|JHVH|Yahweh|Jehovah)';
  return (
    text
      // "The YHWH of Samaria" / "the YHWH…": keep the article, and its capital.
      .replace(new RegExp(`\\b([Tt])he\\s+${name}\\b`, 'g'), '$1he LORD')
      // At the start of a sentence.
      .replace(new RegExp(`(^|[.!?]["”’)]*\\s+)${name}\\b`, 'g'), '$1The LORD')
      .replace(new RegExp(`\\b${name}\\b`, 'g'), 'the LORD')
  );
}

/** Short tokens that end in a full stop without ending a sentence. */
const NOT_A_SENTENCE_END =
  /(?:^|[\s(])(?:c|ca|cf|e\.g|i\.e|vs|approx|no|nos|vol|ch|chs|v|vv|col|cols|fig|St|Mt|Dr|Mr|Mrs|Prof|Kh|[A-Z])$/;

/** Split prose into sentences, keeping each sentence's trailing whitespace so
 *  the pieces join back into the original text. Works for English and Hebrew. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  const boundary = /[.!?]["”’')\]]*\s+/g;
  for (let hit = boundary.exec(text); hit; hit = boundary.exec(text)) {
    const end = hit.index + hit[0].length;
    const upTo = text.slice(start, hit.index);
    if (text[hit.index] === '.' && NOT_A_SENTENCE_END.test(upTo)) continue;
    out.push(text.slice(start, end));
    start = end;
  }
  if (start < text.length) out.push(text.slice(start));
  return out;
}

/**
 * A second way a note can talk past the reader: it describes its own inputs.
 *
 * The notes that explain why the Gemara or a Midrash brings a verse were told
 * "if the excerpt does not show why the verse is cited, say that the available
 * text does not establish the connection". Three in four of them then told the
 * reader about "the supplied excerpt", "the saved verse card" or "the focal
 * verse" (and a bug had handed many of them the wrong verse, so "the sources
 * do not cite this verse" was often simply false). A reader sees a study note.
 * They never see a prompt, so none of those words mean anything to them.
 */
export const NO_INPUT_TALK = [
  'WRITE ONLY WHAT THE SOURCES DO SAY (hard rules).',
  '- Some of the sources you are given will turn out not to discuss this verse,',
  '  or will be cut off before the point. Leave those out and say nothing about',
  '  them. Never tell the reader what a source does not say, does not quote or',
  '  does not establish.',
  '- Never mention how the material reached you. The reader sees a study note,',
  '  not a prompt. Do not write "supplied", "provided", "available text",',
  '  "excerpt", "focal verse", "verse card" or "saved notes". Name each source',
  '  by its reference: "Sotah 11a", "Bereishit Rabbah 91:6".',
  '- If nothing you were given says anything about this verse, return an empty',
  '  string for every field. An empty note is better than a note about what is',
  '  missing.',
].join('\n');

const INPUT_TALK_RULES: readonly VoiceRule[] = [
  {
    id: 'input-talk',
    re: /\b(?:supplied|provided|available|attached)\s+(?:\w+\s+)?(?:texts?|sources?|excerpts?|materials?|passages?|notes?|cards?|context)\b|\b(?:texts?|sources?|excerpts?|materials?|passages?)\s+(?:supplied|provided|given here|made available)\b|\b(?:the|this|that|these|those|each|either|neither|other|same|bounded|given)\s+(?:[\w'’-]+\s+){0,3}?excerpts?\b|\bfocal verse\b|\bverse[- ]cards?\b|\b(?:Megillah|Sotah|Talmud|saved)\s+cards?\b|\bsaved\s+(?:\w+\s+)?(?:notes?|context)\b|\bas (?:printed|supplied|given) in the (?:question|prompt)\b|\bthe prompt\b/i,
  },
  {
    // "Rabbi Shmuel bar Nachmani's statement is cut off." The words that say a
    // SOURCE stops short. Bare "cut off" is left alone: it is how the Torah
    // speaks of karet, and of Adoni-bezek's thumbs.
    id: 'source-cut-off',
    re: /\b(?:statement|saying|answer|reply|passage|text|quotation|quote|source|sentence|discussion|line|teaching|opinion|view|reading|explanation)\b[^.]{0,40}\b(?:is|are|was|were|gets?|got)\s+(?:cut (?:off|short)|truncated|incomplete|missing|not (?:given|preserved|included|shown))\b|\b(?:cuts?|breaks?|trails?)\s+off (?:here|there|before|mid|in the middle)\b|\b(?:the rest|the remainder|what follows)\s+(?:is|are)\s+(?:missing|not (?:given|included|shown|preserved))\b|\btruncated\b/i,
  },
  {
    id: 'he-source-cut-off',
    re: /(?:דברי\S*|המאמר|המימרה|המשפט|הציטוט|הדברים|התשובה|ההמשך|המקור|הטקסט)\s+(?:\S+\s+){0,6}?(?:נקטע(?:ים|ת|ו)?|קטוע(?:ה|ים)?|נפסק(?:ים|ת|ו)?|חסר(?:ה|ים)?|אינו מובא|אינם מובאים|לא הובא(?:ו)?)(?![א-ת])/,
  },
  {
    id: 'he-input-talk',
    // "שסופק" is "that was supplied". Bare "מסופק" also means "in doubt", as
    // the commentators use it, so it only counts beside a word for the material.
    re: /(?<![א-ת])שסופק(?:ו|ה)?(?![א-ת])|(?:מקור|מקורות|קטע|קטעים|טקסט|טקסטים|חומר)\s+ה?מסופק(?:ים|ת|ות)?(?![א-ת])|ה?טקסט(?:ים)? ה?זמי(?:ן|נים)(?![א-ת])|ה?חומר ה?זמין|ה?מקורות ה?זמינים|כרטיס(?:י)?\s+ה?(?:פסוק|פסוקים|תלמוד)|פסוק ה?מוקד|הקטע(?:ים)?\s+(?:ה)?(?:מצור(?:ף|פים)|שהובא|שהובאו|שניתן|שניתנו)(?![א-ת])/,
  },
];

/** Wording that describes a note's inputs instead of the text being studied. */
export function findInputTalk(text: string): VoiceBreach[] {
  const found: VoiceBreach[] = [];
  if (!text) return found;
  for (const rule of INPUT_TALK_RULES) {
    const hit = rule.re.exec(text);
    if (hit) found.push({ rule: rule.id, match: hit[0] });
  }
  return found;
}

export interface VoiceKept {
  /** The text with every out-of-voice sentence removed. */
  text: string;
  /** What was removed, and why. Empty when the text was already fine. */
  dropped: { sentence: string; rules: string[] }[];
}

/**
 * Remove any sentence that breaks the site's voice. The last line of defence
 * for generated notes: the prompt asks for the right voice, and this makes
 * sure a model that ignores it still cannot show a reader the sentence.
 */
export function keepInVoice(text: string): VoiceKept {
  return keepSentences(text, findVoiceBreaches);
}

/** Remove any sentence that describes the note's own inputs ("the supplied
 *  excerpt", "the saved verse card"). The backstop for NO_INPUT_TALK. */
export function dropInputTalk(text: string): VoiceKept {
  return keepSentences(text, findInputTalk);
}

function keepSentences(text: string, find: (sentence: string) => VoiceBreach[]): VoiceKept {
  const dropped: VoiceKept['dropped'] = [];
  if (!text) return { text: '', dropped };
  const kept = text
    .split(/(\n+)/)
    .map((block) => {
      if (/^\n+$/.test(block)) return block;
      return splitSentences(block)
        .filter((sentence) => {
          const breaches = find(sentence);
          if (breaches.length === 0) return true;
          dropped.push({ sentence: sentence.trim(), rules: breaches.map((b) => b.rule) });
          return false;
        })
        .join('');
    })
    .join('');
  return {
    text: kept
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    dropped,
  };
}
