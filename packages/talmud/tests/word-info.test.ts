import { describe, expect, it } from 'vitest';
import {
  hasWordInfo,
  lexiconNotes,
  markRootLetters,
  NO_WORD_INFO,
  rootFitsWord,
  wordInfoEligible,
  wordInfoFromModel,
} from '../src/lib/word-info';

const reply = (o: Record<string, unknown>) => JSON.stringify({ kind: 'word', origin: null, ...o });

describe('which taps get a language and shoresh line', () => {
  it('one plain word does, with or without points and edge punctuation', () => {
    expect(wordInfoEligible('מסתברא')).toBe(true);
    expect(wordInfoEligible('אָמַר')).toBe(true);
    expect(wordInfoEligible('שמע:')).toBe(true);
  });
  it('a phrase, an abbreviation and a single letter do not', () => {
    expect(wordInfoEligible('אמר ליה')).toBe(false);
    expect(wordInfoEligible('קמ"ל')).toBe(false);
    expect(wordInfoEligible("וכו'")).toBe(false);
    expect(wordInfoEligible('ס״ד')).toBe(false);
    expect(wordInfoEligible('א')).toBe(false);
    // A maqaf joins two words. It is not a vowel point to be dropped.
    expect(wordInfoEligible('אמר־ליה')).toBe(false);
    expect(wordInfoEligible('hello')).toBe(false);
  });
});

describe('a shoresh has to fit the letters of the word', () => {
  it.each([
    ['אמר', 'קאמר'],
    ['תני', 'דתניא'],
    ['נפק', 'אפיק'], // the first נ has dropped out
    ['קום', 'אוקימנא'],
    ['בוא', 'מביאין'],
    ['ידה', 'הודה'],
    ['נתן', 'ליתן'],
    ['קלל', 'להקל'], // a doubled letter written once
    ['עלל', 'עייל'],
    ['הוי', 'הוה'],
    ['הוי', 'ליהוי'],
    ['תרגם', 'מתרגמינן'],
  ])('%s fits %s', (root, word) => {
    expect(rootFitsWord(root, word)).toBe(true);
  });
  it.each([
    ['ישב', 'יתיב'], // the Hebrew sister root, not the Aramaic one
    ['סעד', 'מסתייעא'], // a synonym
    ['למד', 'קאמר'],
    ['שנים', 'ושתים'], // four letters must all be there
    ['הוא', 'בההיא'], // only weak letters and not a known root
    ['היה', 'כתב'], // a known weak root, but none of it is in the word
    ['נהי', 'כתב'], // a first נ and two weak letters: nothing to check
    ['רב', 'דרבן'], // two letters is not a shoresh
  ])('%s does not fit %s', (root, word) => {
    expect(rootFitsWord(root, word)).toBe(false);
  });
});

describe('which letters of a word are its shoresh', () => {
  const lit = (word: string, root: string) =>
    markRootLetters(word, root)
      .map((run) => (run.root ? `[${run.text}]` : run.text))
      .join('');
  it.each([
    ['ואוקמיה', 'קום', 'ואו[קמ]יה'], // the ו of the root has dropped out
    ['הציץ', 'צוץ', 'ה[צ]י[ץ]'],
    ['יהיבנא', 'יהב', '[יה]י[ב]נא'],
    ['קאמר', 'אמר', 'ק[אמר]'],
    ['מוציאין', 'יצא', 'מו[צ]י[א]ין'], // the י is the binyan's, not the root's
    ['ההולך', 'הלך', 'ההו[לך]'], // which ה is the root's is not clear, so neither
    ['יוציא', 'יצא', 'יו[צ]י[א]'], // the first י is the future tense
    ['שישב', 'ישב', 'ש[ישב]'], // the second ש: the first one means "that"
    ['תתרגם', 'תרגם', 'ת[תרגם]'],
    ['ויאמר', 'אמר', 'וי[אמר]'],
    ['שהחיינו', 'חיה', 'שה[חי]ינו'],
    ['אפיק', 'נפק', 'א[פ]י[ק]'],
    ['להקל', 'קלל', 'לה[קל]'],
    ['בתרומתן', 'רום', 'בת[רומ]תן'],
    ['ליהוי', 'הוי', 'לי[הוי]'],
    ['דתניא', 'תני', 'ד[תני]א'],
  ])('%s with %s', (word, root, shown) => {
    expect(lit(word, root)).toBe(shown);
  });
  it('keeps vowel points with their letter and leaves punctuation plain', () => {
    expect(lit('אָמַר:', 'אמר')).toBe('[אָמַר]:');
    expect(lit('אָמַר\u05C3', 'אמר')).toBe('[אָמַר]\u05C3');
  });
  it('reads שׁ written as one sign like ש with its dot', () => {
    expect(lit('\uFB2Aמע', 'שמע')).toBe('[ש\u05C1מע]');
  });
  it('colours nothing when there is no shoresh or it does not fit', () => {
    expect(markRootLetters('מאימתי', null)).toEqual([{ text: 'מאימתי', root: false }]);
    expect(markRootLetters('יתיב', 'ישב')).toEqual([{ text: 'יתיב', root: false }]);
  });
});

describe("what is shown from the model's reply", () => {
  it('a language and a shoresh', () => {
    expect(wordInfoFromModel(reply({ language: 'Aramaic', root: 'סבר' }), 'מסתברא')).toEqual({
      language: 'aramaic',
      origin: null,
      root: 'סבר',
    });
  });
  it('writes the last letter of the shoresh in its final form', () => {
    expect(wordInfoFromModel(reply({ language: 'Hebrew', root: 'קומ' }), 'ממקומו')?.root).toBe(
      'קום',
    );
    expect(wordInfoFromModel(reply({ language: 'Hebrew', root: 'ק.ו.ם' }), 'ממקומו')?.root).toBe(
      'קום',
    );
  });
  it('no language when the word is the same in both', () => {
    const info = wordInfoFromModel(reply({ language: 'Hebrew or Aramaic', root: 'אמר' }), 'אמר');
    expect(info).toEqual({ language: null, origin: null, root: 'אמר' });
  });
  it('drops a shoresh that does not fit the word, and keeps the language', () => {
    expect(wordInfoFromModel(reply({ language: 'Aramaic', root: 'סעד' }), 'מסתייעא')).toEqual({
      language: 'aramaic',
      origin: null,
      root: null,
    });
  });
  it('a borrowed word shows its source and never a shoresh', () => {
    const info = wordInfoFromModel(
      reply({
        language: 'Hebrew',
        origin: 'Greek',
        origin_word: 'synedrion (council)',
        root: 'סנהדר',
      }),
      'סנהדרין',
    );
    expect(info).toEqual({
      language: null,
      origin: { language: 'greek', word: 'synedrion', meaning: 'council' },
      root: null,
    });
  });
  it('reads "Old Persian" and "Latin (via Greek)" as the language named first', () => {
    expect(wordInfoFromModel(reply({ origin: 'Old Persian' }), 'פרדס')?.origin?.language).toBe(
      'persian',
    );
    expect(
      wordInfoFromModel(reply({ origin: 'Latin (via Greek)' }), 'דינר')?.origin?.language,
    ).toBe('latin');
  });
  it('keeps the source language when the source word is not usable', () => {
    const info = wordInfoFromModel(
      reply({ origin: 'Greek', origin_word: '<b>synedrion</b>' }),
      'סנהדרין',
    );
    expect(info?.origin).toEqual({ language: 'greek', word: null, meaning: null });
  });
  it('shows nothing for a source language we have no label for', () => {
    expect(wordInfoFromModel(reply({ origin: 'Hittite', root: 'תרגם' }), 'תרגום')).toEqual(
      NO_WORD_INFO,
    );
  });
  it('shows nothing for a name or an abbreviation', () => {
    expect(
      wordInfoFromModel(reply({ kind: 'name', language: 'Aramaic', root: 'רבב' }), 'רבא'),
    ).toBe(NO_WORD_INFO);
    expect(hasWordInfo(NO_WORD_INFO)).toBe(false);
  });
  it('treats the text "null" as no borrowing', () => {
    expect(
      wordInfoFromModel(reply({ origin: 'null', language: 'Hebrew', root: 'חכם' }), 'חכמים')?.root,
    ).toBe('חכם');
  });
  it('is null, so not saved, when the reply is not the JSON asked for', () => {
    expect(wordInfoFromModel('Aramaic, root סבר', 'מסתברא')).toBeNull();
    expect(wordInfoFromModel('[1, 2]', 'מסתברא')).toBeNull();
    expect(wordInfoFromModel('{"language": ', 'מסתברא')).toBeNull();
  });
});

describe('dictionary lines sent to the model', () => {
  // Klein's entry for סנהדרין as Sefaria served it on 2026-12-21, with the
  // definition and the note cut short, and the empty Ben Yehuda entry beside it.
  it('keep the language tag and the etymology note', () => {
    const notes = lexiconNotes(
      [
        {
          parent_lexicon: 'Klein Dictionary',
          headword: 'סַנְהֶדְרִין',
          language_code: 'PBH',
          content: {
            morphology: 'f.n.',
            senses: [{ definition: '‘Sanhedrin’ — the supreme Jewish court.' }],
          },
          notes: '[Gk. <i>synedrion</i> (= council, council chamber), lit.: ‘sitting together’]',
        },
        { parent_lexicon: 'Ben Yehuda Dictionary', headword: 'סַנְהֶדְרִין' },
      ],
      'סנהדרין',
    );
    expect(notes).toBe(
      '[Klein Dictionary] סַנְהֶדְרִין (lang tag: PBH; form: f.n.; etymology: [Gk. synedrion (= council, council chamber), lit.: ‘sitting together’]): ‘Sanhedrin’ — the supreme Jewish court.',
    );
  });
  it('are empty when the dictionary has nothing', () => {
    expect(lexiconNotes([], 'מילה')).toBe('');
  });
});
