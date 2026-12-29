/**
 * tanach.dev is a Torah study site. It shows history, places and finds to make
 * the learning richer. It never tells a reader what the evidence fails to
 * prove, never reports scholarly debates and never weighs whether events
 * happened. That went wrong once in production (see src/lib/voice.ts). These
 * tests fail the build if any prompt, catalog entry or label goes back there.
 */
import { describe, expect, it } from 'vitest';
import { MESSAGE_KEYS, t } from '../src/client/i18n';
import { ES } from '../src/client/i18n-es';
import { FR } from '../src/client/i18n-fr';
import { IT } from '../src/client/i18n-it';
import { RU } from '../src/client/i18n-ru';
import { ARCHAEOLOGY_CATALOG } from '../src/lib/archaeology';
import {
  dropInputTalk,
  findDoubtInstructions,
  findDoubtTopics,
  findInputTalk,
  findVoiceBreaches,
  keepInVoice,
  NO_INPUT_TALK,
  splitSentences,
  TANACH_VOICE,
  writeTheName,
} from '../src/lib/voice';
import { ARCHAEOLOGY_SCHEMA, ARCHAEOLOGY_SYSTEM } from '../src/worker/producers/archaeology';
import { TANACH_PRODUCERS } from '../src/worker/producers/defs';
import {
  SOURCE_QUESTION_USER,
  sourceQuestionSystem,
} from '../src/worker/producers/source-question';
import {
  endsMidStatement,
  explanationToSave,
  groundArchaeologyNote,
  nextSegmentRefs,
  readerFacingExplanation,
  sourceForWriting,
  verseFromSefariaText,
  wholeExplanation,
} from '../src/worker/run-ports';
import { isPrimarySource, primaryPassages } from '../src/worker/sefaria-sources';

/** Real sentences that were live on tanach.dev on 2026-12-29. */
const WAS_LIVE = [
  "No inscription or excavation names Moses, the wilderness itinerary, or the events at Kadesh-barnea, so the chapter's narrative cannot be confirmed or dated by external finds.",
  'The treaty parallels are formal and literary, and scholars debate how directly they shaped Deuteronomy and when the book took its present form.',
  'Whether Deuteronomy was composed in the late monarchy or later, and how directly it depends on Assyrian treaty texts, remains debated among scholars.',
  "The stele does not describe Joshua, Gibeon, or the southern campaign, and it does not prove the chapter's events; it simply shows that Israel as a people existed in the region at that time.",
  'These are parallels of custom, not proof that the biblical narrative happened as told.',
  "The chapter's world is the Persian-period or later Jewish diaspora setting in which the book was composed and copied.",
  'The chapter is best read as a theological geography rather than a chronicle of events.',
  "It is a witness to the text's transmission, not to the events narrated in chapter 1, and it does not by itself confirm or deny the historicity of Jonah's voyage.",
  'The identification is debated: some archaeologists read it as an early Israelite altar, others as a watchtower or feasting platform.',
  'Archaeology also says nothing directly about the battle in the Valley of Siddim.',
  'The cylinder itself never names Judah or Jerusalem, so it corroborates the general policy rather than the specific prophecy.',
  'The Egyptian poems are secular love lyrics, while this chapter is preserved in the Hebrew Bible.',
  'The contrast is real, but it is not proof that Genesis borrowed from or directly answered this poem.',
  'הארכאולוגיה אינה יכולה לאשר את מאורעות הפרק.',
  'הזיהוי שנוי במחלוקת: יש ארכאולוגים הרואים בו מזבח ישראלי קדום.',
  'המכתבים אינם מזכירים את יהושע או את מאורעות הפרק.',
  'שום מקור מצרי או עתיק אחר אינו מתעד את חציית הים.',
  'ההקבלה קרובה בנושא; חוקרים חלוקים אם משלי שאל ישירות מאמנ־אם־אופה.',
];

/** The voice we want. None of these may be flagged. */
const IN_VOICE = [
  'Verse 1 names Hezekiah son of Ahaz, king of Judah. A clay seal impression found just south of the Temple Mount carries those same words in the Hebrew script of his day.',
  'The Lament for Ur, composed around 2000 BCE, mourns a fallen city in the pictures Lamentations uses for Jerusalem.',
  'The laws treat a goring ox, a deposit left for safekeeping, and borrowed animals that die or are injured.',
  'Where Hammurabi sets a different penalty for a noble and a commoner, the Torah sets one law for everyone.',
  'In Babylon the world begins with a battle among gods. In Genesis one Creator speaks and the world comes into being.',
  'The altar on Mount Ebal held the bones of sheep, goats and cattle, and not one pig bone.',
  'Sennacherib boasts of shutting Hezekiah in Jerusalem "like a bird in a cage", just as the chapter tells: the city was surrounded and did not fall.',
  'A previously unknown inscription from Ekron names the city and its king Achish.',
  'Centuries later, tax receipts from Samaria still list the clan names of Joshua 17.',
  'The scroll credits David with 4,050 songs.',
  'בפסוק א נזכר חזקיהו בן אחז מלך יהודה, וטביעת חותם שנמצאה מדרום להר הבית נושאת את אותן מילים בכתב העברי של ימיו.',
  'במזבח שבהר עיבל נמצאו עצמות צאן ובקר, ואף לא עצם אחת של חזיר.',
  'אף על פי שסנחריב כבש ארבעים ושש ערים, ירושלים לא נפלה, כמסופר בפרק.',
  // Good sentences the first draft of the rules removed by mistake.
  'Its pictures are drawn from the ordinary world of the ancient Near East: grain baskets, kneading bowls, vineyards and walled towns.',
  'Looking at these little tablets, the reader can picture the machinery behind the verse: a court that kept scribes and translators on its payroll.',
  // "ל–לא" is the numeral 31 here, not the word "not".
  'פסוקים ל–לא מתארים את יהושע בונה מזבח בהר עיבל, מאבנים שלמות אשר לא הניף עליהן ברזל.',
  // "רק" sits inside "והפרק".
  'סביב ישראל עמדו באותה תקופה מצרים וערי־המדינה של כנען, והפרק מראה את יהושע עובר מעיר לעיר.',
  'הכתובת איננה סיפור אלא מעידה על שם העיר ועל מלכה.',
  // "פסוק לא" is "verse 31".
  'פסוק לא מתאר את יהושע בונה מזבח בהר עיבל.',
  // A note on spelling, not on when the text was written.
  'The text is written אזכיר but read אזכור.',
  // The opening of the Babylonian creation story, quoted in the catalog.
  'It begins: "When on high heaven was not named, and earth beneath did not yet bear a name."',
];

describe('the tanach.dev voice check', () => {
  it('flags the doubting sentences that were live', () => {
    for (const sentence of WAS_LIVE) {
      expect(findVoiceBreaches(sentence), sentence).not.toEqual([]);
    }
  });

  it('leaves sentences in the right voice alone', () => {
    for (const sentence of IN_VOICE) {
      expect(findVoiceBreaches(sentence), sentence).toEqual([]);
    }
  });

  it('removes only the offending sentence and reports it', () => {
    const kept = keepInVoice(
      'The prism lists the tribute Hezekiah paid, the silver and gold of verses 14 to 16. ' +
        'It does not prove the events of the chapter. ' +
        'The reliefs from Nineveh show the siege of Lachish, c. 701 BCE, stone by stone.',
    );
    expect(kept.text).toBe(
      'The prism lists the tribute Hezekiah paid, the silver and gold of verses 14 to 16. ' +
        'The reliefs from Nineveh show the siege of Lachish, c. 701 BCE, stone by stone.',
    );
    expect(kept.dropped).toHaveLength(1);
    expect(kept.dropped[0].rules).toContain('does-not-prove');
  });

  it('does not split a sentence at an abbreviation or an initial', () => {
    expect(splitSentences('Built c. 701 BCE by King Hezekiah. It still carries water.')).toEqual([
      'Built c. 701 BCE by King Hezekiah. ',
      'It still carries water.',
    ]);
    expect(splitSentences('See I Kings 9:15 and II Chronicles 32. Both name it.')).toHaveLength(2);
  });
});

/** A prompt may quote the banned wording in two places only: the voice rules
 *  themselves, and an example that is labelled WRONG. Everything else is
 *  checked. */
function instructionsOf(systemPrompt: string): string {
  return systemPrompt
    .replace(TANACH_VOICE, '')
    .replace(NO_INPUT_TALK, '')
    .split('\n')
    .reduce<{ lines: string[]; inWrong: boolean }>(
      (acc, line) => {
        if (/^\s*-?\s*WRONG\b/.test(line)) return { lines: acc.lines, inWrong: true };
        if (acc.inWrong && /^\s{2,}\S/.test(line)) return acc;
        return { lines: [...acc.lines, line], inWrong: false };
      },
      { lines: [], inWrong: false },
    )
    .lines.join('\n');
}

describe('prompts never ask for doubt about the text', () => {
  it('no tanach producer prompt tells the model to hedge, debate or date the text', () => {
    for (const [id, producer] of Object.entries(TANACH_PRODUCERS)) {
      const extractor = (producer.recipe as { extractor?: { system_prompt?: unknown } }).extractor;
      const system = extractor?.system_prompt;
      if (typeof system !== 'string') continue;
      expect(findDoubtInstructions(instructionsOf(system)), `producer "${id}" prompt`).toEqual([]);
    }
  });

  it('would have caught the prompt that caused this', () => {
    // The lines from the first archaeology prompt (2026-12-27) that put a
    // paragraph of doubt under every chapter.
    const firstVersion = [
      '- Separate three things honestly: (1) direct epigraphic or archaeological',
      '  matches, (2) broader Ancient Near Eastern cultural/legal background, and',
      '  (3) what archaeology does NOT prove or where scholars debate.',
      '- "limitsEn"/"limitsHe": 1 to 2 honest sentences naming what external history',
      '  leaves silent, uncertain, or debated for this chapter.',
    ].join('\n');
    const rules = findDoubtInstructions(firstVersion).map((b) => b.rule);
    expect(rules).toContain('asks-what-is-not-proven');
    expect(rules).toContain('debated');
  });

  it('the archaeology prompt carries the voice rule and has no "limits" field', () => {
    expect(ARCHAEOLOGY_SYSTEM).toContain(TANACH_VOICE);
    const fields = Object.keys(ARCHAEOLOGY_SCHEMA.schema.properties);
    expect(fields).toEqual(['summaryEn', 'summaryHe', 'connections']);
    expect(JSON.stringify(ARCHAEOLOGY_SCHEMA)).not.toMatch(/limit|debate|caveat|uncertain/i);
  });
});

describe('what the reader is shown stays in voice', () => {
  it('every catalog find is described without doubt or debate', () => {
    for (const find of ARCHAEOLOGY_CATALOG) {
      const texts = [
        find.nameEn,
        find.nameHe,
        find.factEn,
        find.factHe,
        find.quote?.sourceEn ?? '',
        find.quote?.sourceHe ?? '',
      ];
      for (const text of texts) {
        expect(findVoiceBreaches(text), `${find.id}: ${text}`).toEqual([]);
      }
    }
  });

  it('the label this replaced would be caught', () => {
    expect(findDoubtTopics('What remains open or debated')).not.toEqual([]);
    expect(findDoubtTopics('מה נשאר פתוח או במחלוקת')).not.toEqual([]);
    expect(findDoubtTopics('Ce qui reste ouvert ou débattu')).not.toEqual([]);
  });

  it('no label in any language announces doubt or debate', () => {
    // Labels that use one of the watched words about something other than the
    // text's history. Add a key here only with the reason beside it.
    const unrelated = new Set<string>([
      'lensRootUnclear', // "unclear how rare": how common a Hebrew root is
      'lensTagUncertain', // "meaning uncertain": a rare word the commentators also call obscure
    ]);
    for (const key of MESSAGE_KEYS) {
      if (unrelated.has(key)) continue;
      const texts = [t(key, 'en'), t(key, 'he'), FR[key], ES[key], IT[key], RU[key]];
      for (const text of texts) {
        expect(findDoubtTopics(text), `${key}: ${text}`).toEqual([]);
      }
    }
  });

  it('a saved note never serves a "limits" paragraph or a doubting sentence', () => {
    const dropped: { sentence: string; rules: string[] }[] = [];
    const note = groundArchaeologyNote(
      {
        summaryEn:
          'Hezekiah rules Judah as Assyria closes in. No inscription names the bronze serpent, so that detail cannot be confirmed.',
        summaryHe:
          'חזקיהו מולך ביהודה בשעה שאשור מתקרבת. הארכאולוגיה אינה יכולה לאשר את מאורעות הפרק.',
        connections: [
          {
            findId: 'sennacherib-prism',
            en: 'The prism boasts of shutting Hezekiah in Jerusalem. It does not mention the temple doors.',
            he: 'המנסרה מתפארת בכליאת חזקיהו בירושלים.',
          },
        ],
        limitsEn: 'Scholars debate how the siege ended.',
        limitsHe: 'החוקרים חלוקים כיצד הסתיים המצור.',
      },
      ['sennacherib-prism'],
      dropped,
    );
    expect(note).toEqual({
      summaryEn: 'Hezekiah rules Judah as Assyria closes in.',
      summaryHe: 'חזקיהו מולך ביהודה בשעה שאשור מתקרבת.',
      connections: [
        {
          findId: 'sennacherib-prism',
          en: 'The prism boasts of shutting Hezekiah in Jerusalem.',
          he: 'המנסרה מתפארת בכליאת חזקיהו בירושלים.',
        },
      ],
    });
    expect(dropped).toHaveLength(3);
  });
});

/** Real sentences from "why this verse" notes live on 2026-12-29. */
const INPUT_TALK_WAS_LIVE = [
  'The supplied excerpt from Sotah 11b:1 does not cite Exodus 1:13 at all.',
  'Because the bounded excerpt contains no reference to Exodus 2:25 and no saved verse card supplies a connection, the available text does not establish why that verse would be attached to this passage.',
  'The available text therefore does not establish a connection between that midrash and the famine verse.',
  'The focal verse Genesis 42:3 is not directly cited in the excerpt.',
  'The Sefer HaYashar excerpt and the Megillah card do not establish a reading of this verse.',
  'No saved Talmud verse-card notes were supplied for this verse.',
  'המקורות שסופקו אינם מצטטים את הפסוק.',
  'הטקסט הזמין אינו מבסס קשר בין המדרש לפסוק.',
  'כרטיס הפסוק השמור אינו מוסיף על כך.',
  'אך הקטע המצורף אינו מראה זאת.',
  // Live on 2026-12-29, after the first fix (Exodus 2:3).
  'On "she placed it among the reeds," Rabbi Elazar says this means the Red Sea; Rabbi Shmuel bar Nachmani\'s statement is cut off.',
  'The passage breaks off here, before the answer.',
  'דברי רבי שמואל בר נחמני נקטעים.',
];

const SOURCE_NOTE_IN_VOICE = [
  'In Sotah 11a the Gemara asks why the verse says "the more they were oppressed, the more they increased" in the future tense, for something that had already happened.',
  'Reish Lakish answers that the Holy Spirit is announcing it: the verse is a promise, not only a report.',
  'Rabbi Elazar does not accept this reading and takes the word as "with a soft mouth".',
  'בסוטה יא ע״א שואלת הגמרא מדוע נאמר "כן ירבה וכן יפרוץ" בלשון עתיד.',
  'הגמרא אינה מקבלת את הפירוש הזה ומציעה קריאה אחרת.',
  // Ordinary uses of words the rule watches.
  'The land is bounded by the sea on the west, and the Midrash reads the border as a promise.',
  'Rashi brings an excerpt from the Sifrei that reads the verse as a command.',
  // "Cut off" is the Torah's own phrase for karet, and for a punishment.
  'The Gemara reads "that soul shall be cut off" as a penalty at the hands of Heaven.',
  "Adoni-bezek's thumbs were cut off, and the Midrash reads it as measure for measure.",
  // "מסופק" here is "in doubt", the way the commentators use it.
  'רד״ק כותב שהיה מסופק אם ימלוך שלמה, ולכן נשבע לו.',
];

describe('notes never describe their own inputs', () => {
  it('flags the sentences that were live', () => {
    for (const sentence of INPUT_TALK_WAS_LIVE) {
      expect(findInputTalk(sentence), sentence).not.toEqual([]);
    }
  });

  it('leaves real explanations alone, including a source that rejects a reading', () => {
    for (const sentence of SOURCE_NOTE_IN_VOICE) {
      expect(findInputTalk(sentence), sentence).toEqual([]);
    }
  });

  it('removes only the sentence about the inputs', () => {
    const kept = dropInputTalk(
      'In Sotah 11a Reish Lakish reads the verse as a promise. ' +
        'The other supplied excerpts do not address this verse.',
    );
    expect(kept.text).toBe('In Sotah 11a Reish Lakish reads the verse as a promise.');
    expect(kept.dropped).toHaveLength(1);
  });

  it('a note left with one language has nothing to say and shows no card', () => {
    const nothing = { answerEn: '', answerHe: '', en: '', he: '' };
    expect(
      readerFacingExplanation({
        answerEn: '',
        answerHe: 'הגמרא דורשת את הפסוק.',
        en: 'The supplied excerpt does not cite this verse.',
        he: 'בסוטה יא ע״א הגמרא דורשת את הפסוק.',
      }),
    ).toEqual(nothing);
    expect(
      readerFacingExplanation({
        answerEn: 'Reish Lakish reads the verse as a promise.',
        answerHe: 'ריש לקיש דורש את הפסוק כהבטחה.',
        en: 'The verse speaks in the future tense.',
        he: 'הפסוק מדבר בלשון עתיד.',
      }),
    ).toEqual({
      answerEn: 'Reish Lakish reads the verse as a promise.',
      answerHe: 'ריש לקיש דורש את הפסוק כהבטחה.',
      en: 'The verse speaks in the future tense.',
      he: 'הפסוק מדבר בלשון עתיד.',
    });
    expect(readerFacingExplanation(null)).toEqual(nothing);
  });

  it('gives the reader the answer first, then the explanation', () => {
    expect(
      wholeExplanation({
        answerEn: 'Reish Lakish reads the verse as a promise.',
        answerHe: 'ריש לקיש דורש את הפסוק כהבטחה.',
        en: 'The verse speaks in the future tense.',
        he: 'הפסוק מדבר בלשון עתיד.',
      }),
    ).toEqual({
      en: 'Reish Lakish reads the verse as a promise.\n\nThe verse speaks in the future tense.',
      he: 'ריש לקיש דורש את הפסוק כהבטחה.\n\nהפסוק מדבר בלשון עתיד.',
    });
  });

  it('an answer that arrives in one language is not saved as "nothing to say"', () => {
    // A broken generation. It is handed on untouched, so the save check
    // rejects it and the verse is asked for again.
    const broken = {
      answerEn: 'Reish Lakish reads it as a promise.',
      answerHe: '',
      en: 'More.',
      he: '',
    };
    expect(explanationToSave(broken)).toBe(broken);
    // An answer with both sides is cleaned as usual.
    expect(
      explanationToSave({
        answerEn: 'Reish Lakish reads it as a promise.',
        answerHe: 'ריש לקיש דורש.',
        en: 'The verse is in the future tense. The supplied excerpt ends there.',
        he: 'הפסוק בלשון עתיד.',
      }),
    ).toEqual({
      answerEn: 'Reish Lakish reads it as a promise.',
      answerHe: 'ריש לקיש דורש.',
      en: 'The verse is in the future tense.',
      he: 'הפסוק בלשון עתיד.',
    });
    // Empty on both sides is a real answer and stays empty.
    expect(explanationToSave({ answerEn: '', answerHe: '', en: '', he: '' })).toEqual({
      answerEn: '',
      answerHe: '',
      en: '',
      he: '',
    });
  });

  it('the "why this verse" prompts carry the rule and no longer ask for what is missing', () => {
    for (const kind of ['Talmud', 'Midrash'] as const) {
      const system = sourceQuestionSystem(kind);
      expect(system).toContain(NO_INPUT_TALK);
      expect(findDoubtInstructions(instructionsOf(system)), kind).toEqual([]);
      expect(findInputTalk(instructionsOf(system)), kind).toEqual([]);
    }
    // The model repeats the labels it is shown, so the request has none of
    // the words either.
    expect(findInputTalk(SOURCE_QUESTION_USER)).toEqual([]);
  });

  it('would have caught the instruction that caused this', () => {
    const secondVersion =
      'Distinguish an explicit question from an inferred concern. If the excerpt does not show why the verse is cited, say that the available text does not establish the connection.';
    expect(findDoubtInstructions(secondVersion).map((b) => b.rule)).toContain(
      'asks-to-report-absence',
    );
    expect(findInputTalk(secondVersion)).not.toEqual([]);
  });
});

describe('the verse a per-verse note is written about', () => {
  // Sefaria answers "Exodus 2:25" with the whole chapter unless asked for
  // context=0. Taking its first element gave every note verse 1's words.
  const chapter = ['A certain member of the house of Levi went…', 'The woman conceived…'];
  chapter[24] = 'God looked upon the Israelites, and God took notice of them.';

  it('takes the verse by number when a whole chapter comes back', () => {
    expect(verseFromSefariaText(chapter, 25)).toBe(
      'God looked upon the Israelites, and God took notice of them.',
    );
    expect(verseFromSefariaText(chapter, '1')).toBe('A certain member of the house of Levi went…');
  });

  it('takes a lone verse as it is, and strips markup', () => {
    expect(verseFromSefariaText('God <b>looked</b> upon the Israelites.', 25)).toBe(
      'God looked upon the Israelites.',
    );
    expect(verseFromSefariaText(['Only this verse.'], 25)).toBe('Only this verse.');
  });

  it('is empty, not wrong, when the verse is not there', () => {
    expect(verseFromSefariaText(['one', 'two'], 9)).toBe('');
    expect(verseFromSefariaText(undefined, 3)).toBe('');
  });
});

describe('the Name, and scrolls beside the text we read', () => {
  it('no catalog entry spells out the four-letter Name in English', () => {
    for (const find of ARCHAEOLOGY_CATALOG) {
      const english = [find.nameEn, find.factEn, find.quote?.en ?? '', find.quote?.sourceEn ?? ''];
      for (const text of english) {
        expect(text, `${find.id}: ${text}`).not.toMatch(/\b(?:YHWH|YHVH|Yahweh|Jehovah)\b/);
      }
    }
  });

  it('writes "the LORD" where a note spells the Name out', () => {
    expect(writeTheName('Letter 18 mentions "the House of YHWH".')).toBe(
      'Letter 18 mentions "the House of the LORD".',
    );
    expect(writeTheName('YHWH is named on the stele. The vessels of Yahweh were taken.')).toBe(
      'The LORD is named on the stele. The vessels of the LORD were taken.',
    );
    expect(writeTheName('It blesses by the YHWH of Samaria.')).toBe(
      'It blesses by the LORD of Samaria.',
    );
    expect(writeTheName('Hezekiah son of Ahaz, king of Judah.')).toBe(
      'Hezekiah son of Ahaz, king of Judah.',
    );
    expect(writeTheName("YHWH's house stood there. It was YHWH's house.")).toBe(
      "The LORD's house stood there. It was the LORD's house.",
    );
    expect(writeTheName('The YHWH of Teman is named too.')).toBe('The LORD of Teman is named too.');
    expect(writeTheName('בית יהוה הא ישב')).toBe('בית יהוה הא ישב');
  });

  it('a note never shows the Name spelled out', () => {
    const note = groundArchaeologyNote(
      {
        summaryEn: 'The fortress at Arad guarded the southern border.',
        summaryHe: '',
        connections: [
          {
            findId: 'arad-sanctuary',
            en: 'A letter found there names "the House of YHWH".',
            he: '',
          },
        ],
      },
      ['arad-sanctuary'],
    );
    expect(note.connections[0].en).toBe('A letter found there names "the House of the LORD".');
  });

  it('flags a scroll set against the text we read, and not a scroll shown for its age', () => {
    const against = [
      'The scroll preserves a handful of illuminating ancient variants.',
      'In Psalm 145 it supplies the famous missing "nun" verse.',
      'It preserves ancient textual readings at verses 8 and 43 that match the Septuagint.',
      'The scroll shows early scribal expansions also found in the Samaritan Pentateuch.',
      'Here the scroll has a longer reading than the Masoretic text.',
      'המגילה משמרת כמה חילופי נוסח מאירים.',
      'בתהלים קמ״ה היא משמרת את פסוק ה"נון" החסר.',
    ];
    for (const sentence of against) {
      expect(findVoiceBreaches(sentence), sentence).not.toEqual([]);
    }
    const fine = [
      'The scroll was copied about a thousand years before the oldest complete codices we have, and its text matches the Isaiah we read today very closely.',
      'The En-Gedi scroll is letter for letter the text of Leviticus in a Torah scroll today.',
      'The Name of God is written each time in the ancient Hebrew script.',
      'The Mari archives are an earlier text from the same world.',
      'The inscription names the king Ikausu, a variant of the name Achish in I Samuel.',
      'The missing words of the seal are restored from a second copy.',
      'A longer version of the town list survives at Karnak.',
      'מגילת ישעיהו קרובה מאוד לספר ישעיהו כפי שאנו קוראים אותו היום.',
    ];
    for (const sentence of fine) {
      expect(findVoiceBreaches(sentence), sentence).toEqual([]);
    }
  });
});

describe('the "In the Talmud" tab lists sources, not books about them', () => {
  it('drops a modern introduction that Sefaria files under Talmud', () => {
    expect(
      isPrimarySource(
        'Introductions to Tanaitic Literature, Introduction to Halakhic Midrashim, Mekhilta of Rabbi Ishmael 334',
      ),
    ).toBe(false);
    expect(isPrimarySource('Introduction to the Babylonian Talmud 12')).toBe(false);
  });

  it('keeps the Bavli, the Yerushalmi and the minor tractates', () => {
    for (const ref of [
      'Sotah 11a:20',
      'Jerusalem Talmud Taanit 1:1:14',
      'Avot DeRabbi Natan 37:13',
      'Tractate Soferim 12:9',
      'Bereshit Rabbah 91:6',
    ]) {
      expect(isPrimarySource(ref), ref).toBe(true);
    }
  });

  it('cleans a saved list', () => {
    expect(
      primaryPassages([
        { ref: 'Introductions to Tanaitic Literature, Introduction to Halakhic Midrashim 334' },
        { ref: 'Sotah 11a:20' },
      ]),
    ).toEqual([{ ref: 'Sotah 11a:20' }]);
  });
});

describe('what the model is given to write a "why this verse" note', () => {
  it('knows when a source stops on a lead-in', () => {
    // Sotah 12a:23 as Sefaria cuts it: the saying itself is over the page.
    expect(endsMidStatement('״וַתָּשֶׂם בַּסּוּף״, רַבִּי אֶלְעָזָר אוֹמֵר: יַם סוּף. רַבִּי שְׁמוּאֵל בַּר נַחְמָנִי אָמַר:')).toBe(
      true,
    );
    expect(endsMidStatement('רבי שמואל בר נחמני אמר')).toBe(true);
    expect(endsMidStatement('כְּדֵי שֶׁלֹּא יָרִיחַ אוֹתוֹ צַדִּיק רֵיחַ רַע.')).toBe(false);
  });

  it('knows where a Talmud segment goes on, over the page too', () => {
    expect(nextSegmentRefs('Sotah 12a:23')).toEqual(['Sotah 12a:24', 'Sotah 12b:1']);
    expect(nextSegmentRefs('Bava Batra 123b:6')).toEqual([
      'Bava Batra 123b:7',
      'Bava Batra 124a:1',
    ]);
    expect(nextSegmentRefs('Jerusalem Talmud Taanit 1:1:14')).toEqual([]);
    expect(nextSegmentRefs('Bereshit Rabbah 91:6')).toEqual([]);
  });

  it('gives the original and, when there is one, a translation to understand it by', () => {
    expect(sourceForWriting('Sotah 12a:19', 'אַמַּאי? תִּצְפְּנֵיהּ', 'Why? Let her hide him.')).toBe(
      'Sotah 12a:19\nOriginal: אַמַּאי? תִּצְפְּנֵיהּ\nEnglish: Why? Let her hide him.',
    );
    expect(sourceForWriting('Midrash Sekhel Tov 46:14', 'ובני זבולון', '')).toBe(
      'Midrash Sekhel Tov 46:14\nOriginal: ובני זבולון',
    );
  });
});
