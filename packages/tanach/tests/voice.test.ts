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
  findDoubtInstructions,
  findDoubtTopics,
  findVoiceBreaches,
  keepInVoice,
  splitSentences,
  TANACH_VOICE,
} from '../src/lib/voice';
import { ARCHAEOLOGY_SCHEMA, ARCHAEOLOGY_SYSTEM } from '../src/worker/producers/archaeology';
import { TANACH_PRODUCERS } from '../src/worker/producers/defs';
import { groundArchaeologyNote } from '../src/worker/run-ports';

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

/** A prompt may quote the banned wording in two places only: the voice rule
 *  itself, and an example that is labelled WRONG. Everything else is checked. */
function instructionsOf(systemPrompt: string): string {
  return systemPrompt
    .replace(TANACH_VOICE, '')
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
