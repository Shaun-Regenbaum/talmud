import { describe, expect, it } from 'vitest';
import {
  consonants,
  disputeToShow,
  markVerseHtml,
  pairForm,
  rarityLabel,
  type WordMark,
} from '../src/lib/wordLens';

describe('word lens', () => {
  it('reduces a pointed word to its letters', () => {
    expect(consonants('וַֽיַּעְקְבֵ֣נִי')).toBe('ויעקבני');
  });

  it('says how rare in plain words', () => {
    expect(rarityLabel(1)).toBe('once');
    expect(rarityLabel(2)).toBe('twice');
    expect(rarityLabel(5)).toBe('5 times');
  });

  it('underlines only the marked word and leaves tags alone', () => {
    const marks: WordMark[] = [['ויעקבני', 1, '6117', 1]];
    const html = 'הֲכִי קָרָא <b>שְׁמוֹ</b> וַֽיַּעְקְבֵ֣נִי זֶה';
    const out = markVerseHtml(html, marks);
    expect(out).toContain('<span class="rw" data-lemma="6117"');
    expect(out).toContain('<b>שְׁמוֹ</b>');
    expect(out.match(/class="rw"/g)?.length).toBe(1);
  });

  it('picks the right copy of a repeated word', () => {
    const marks: WordMark[] = [['אבר', 2, '1', 1]];
    const out = markVerseHtml('אבר אבר אבר', marks);
    expect(out).toBe('אבר <span class="rw" data-lemma="1" data-w="אבר" data-k="2">אבר</span> אבר');
  });

  it('finds a word joined by a maqaf', () => {
    const marks: WordMark[] = [['עקב', 1, '9', 1]];
    expect(markVerseHtml('על־עקב', marks)).toContain('class="rw"');
  });

  it('drops the underline when the word is not in the verse', () => {
    const marks: WordMark[] = [['שלום', 1, '9', 1]];
    expect(markVerseHtml('אבר', marks)).toBe('אבר');
  });
});

describe('word lens: written and read forms', () => {
  it('carries the form of a marked word to the span', () => {
    const marks: WordMark[] = [
      ['הוצא', 1, '3318', 1, 'k'],
      ['היצא', 1, '3318', 1, 'q'],
    ];
    const html =
      '<span class="mam-kq"><span class="mam-kq-k">(הוצא)</span> <span class="mam-kq-q">[הַיְצֵ֣א]</span></span> אִתָּ֑ךְ';
    const out = markVerseHtml(html, marks);
    expect(out).toContain('data-w="הוצא" data-k="1" data-kq="k">(הוצא)</span>');
    expect(out).toContain('data-w="היצא" data-k="1" data-kq="q">[הַיְצֵ֣א]</span>');
  });

  it('leaves the attribute off an ordinary word', () => {
    expect(markVerseHtml('אבר', [['אבר', 1, '1', 1]])).not.toContain('data-kq');
  });

  it('lets the page decide which form a tapped word is', () => {
    expect(pairForm('k', undefined)).toBe('k');
    expect(pairForm('q', 'k')).toBe('q');
    // A pair the page prints as one pointed word: the mark says which form the letters are.
    expect(pairForm('joined', 'k')).toBe('k');
    expect(pairForm('joined', undefined)).toBeNull();
    // The page prints an ordinary word, so the popup says nothing, whatever the mark says.
    expect(pairForm(null, 'q')).toBeNull();
  });
});

describe('word lens: where a word starts and ends', () => {
  it('treats a run of &nbsp; as a gap, as in the songs', () => {
    const marks: WordMark[] = [['סוס', 1, '5483 b', 1]];
    const out = markVerseHtml('גָּאָ֔ה&nbsp;&nbsp;&nbsp;ס֥וּס וְרֹכְב֖וֹ', marks);
    expect(out).toBe(
      'גָּאָ֔ה&nbsp;&nbsp;&nbsp;<span class="rw" data-lemma="5483 b" data-w="סוס" data-k="1">ס֥וּס</span> וְרֹכְב֖וֹ',
    );
  });

  it('keeps the thin space around a paseq outside the underline', () => {
    const marks: WordMark[] = [['אלהים', 1, '430', 1]];
    const out = markVerseHtml('אֱלֹהִ֤ים&thinsp;<small>׀</small>&thinsp;לָאוֹר֙', marks);
    expect(out).toContain('>אֱלֹהִ֤ים</span>&thinsp;<small>׀</small>&thinsp;לָאוֹר֙');
  });

  it('reads through a small letter at the start of a word', () => {
    const marks: WordMark[] = [['קצתי', 1, '6973', 1]];
    const out = markVerseHtml('אֶל־יִצְחָ֔ק <small>קַ֣</small>צְתִּי בְחַיַּ֔י', marks);
    expect(out).toBe(
      'אֶל־יִצְחָ֔ק <span class="rw" data-lemma="6973" data-w="קצתי" data-k="1"><small>קַ֣</small>צְתִּי</span> בְחַיַּ֔י',
    );
  });

  it('reads through a letter tag in the middle and at the end of a word', () => {
    const middle = markVerseHtml('(ו<small>ג</small>יש)', [['וגיש', 1, '1487', 1, 'k']]);
    expect(middle).toBe(
      '<span class="rw" data-lemma="1487" data-w="וגיש" data-k="1" data-kq="k">(ו<small>ג</small>יש)</span>',
    );
    const note = { letters: 'שמע', k: 1, kind: 'other', headline: 'h', body: 'b', sources: [] };
    const end = markVerseHtml('שְׁמַ֖<big>ע</big> יִשְׂרָאֵ֑ל', [], [note]);
    expect(end).toBe(
      '<span class="rw rw-n" data-lemma="" data-w="שמע" data-k="1">שְׁמַ֖<big>ע</big></span> יִשְׂרָאֵ֑ל',
    );
  });

  it('counts a word with a letter tag once when picking a later copy', () => {
    const marks: WordMark[] = [['אחד', 2, '259', 1]];
    const out = markVerseHtml('אֶחָֽ<big>ד</big> וְאֶחָד אֶחָד', marks);
    expect(out).toBe(
      'אֶחָֽ<big>ד</big> וְאֶחָד <span class="rw" data-lemma="259" data-w="אחד" data-k="2">אֶחָד</span>',
    );
  });

  it('does not join two words across a tag that is not a letter tag', () => {
    const marks: WordMark[] = [['האיש', 1, '376', 1]];
    const out = markVerseHtml('אַ֥שְֽׁרֵי<span class="mam-implicit-maqaf">־</span>הָאִ֗ישׁ', marks);
    expect(out).toContain(
      '</span><span class="rw" data-lemma="376" data-w="האיש" data-k="1">הָאִ֗ישׁ</span>',
    );
  });
});

describe('word lens notes', () => {
  it('underlines a note word that is not rare and marks it as noted', () => {
    const out = markVerseHtml(
      'אבר בדק',
      [],
      [{ letters: 'בדק', k: 1, kind: 'other', headline: 'h', body: 'b', sources: [] }],
    );
    expect(out).toContain('class="rw rw-n" data-lemma="" data-w="בדק"');
  });
});

// Each pair is the summary and the dispute paragraph of a live entry, copied
// from static/words/entries. The key is in the test name.
describe('the dispute paragraph on a word card', () => {
  it.each([
    // 18
    [
      "The dictionary and Malbim describe an animal's feeding trough. In Proverbs 14:4 the meaning is disputed: Metzudat Zion reads a grain store, while Malbim reads a place where animals are fattened.",
      'In Proverbs 14:4, Metzudat Zion reads a grain store, while Malbim reads a place where animals are fattened.',
    ],
    // 55
    [
      "The meaning is uncertain: Ibn Ezra reads 'rise,' while Rashi describes people confused and trapped in thick smoke. Malbim describes smoke swirling up and down, close to the dictionary's 'roll up.'",
      "Ibn Ezra reads 'rise,' Rashi describes people confused and trapped in smoke, and Malbim describes smoke swirling up and down.",
    ],
  ])('is left out when the summary already says it', (summary, dispute) => {
    expect(disputeToShow(summary, dispute)).toBeUndefined();
  });

  it.each([
    // 4618: names Radak and Malbim, whom the summary does not
    [
      'A furrow, the line a plow cuts along a field before turning back to cut the next. Rashi and Metzudat Zion say so, while Ralbag reads the phrase in 1 Samuel as half the land a pair of oxen plows in a day.',
      'Rashi, Radak, Metzudat Zion and Malbim explain a furrow, the line a plow cuts, while Ralbag reads the phrase in 1 Samuel as half the land a pair of oxen plows in a day.',
    ],
    // 7818: names Rashbam and Isaiah 57:5
    [
      "It most likely means 'I squeezed' the grapes: Onkelos translates 'I pressed', and Rashi and Radak tie it to the Mishnah's word for squeezing fruit. It is not fully settled, because Ibn Ezra compares it instead to the verb 'slaughter' and does not explain further.",
      "Rashi, Radak and Rashbam follow Onkelos, 'I pressed', and Rashi and Radak tie it to the Mishnah's word for squeezing fruit. Ibn Ezra instead compares it to the verb 'slaughter' in Isaiah 57:5 and rejects the Gaon's explanation, which is not given here.",
    ],
    // 1975: gives the Hebrew word הזה
    [
      "A word that points at a person or thing. Rashi says it never means 'this' but 'that one there', pointed at with a finger, and Ibn Ezra reads 'that one standing there'; Metzudat Zion simply glosses it 'this'.",
      "Rashi says it never means 'this' but 'that one there', something pointed at, and Ibn Ezra reads 'that one standing there'; Metzudat Zion glosses it as plain 'this' (הזה).",
    ],
    // 106: adds a fourth reading, a clod of earth
    [
      'The meaning is not settled. The dictionary and Metzudat Zion say a fist, the hand with its fingers bent in; Rashbam says a kind of stone or brick, and Ibn Ezra a hard thing used for hitting.',
      'Metzudat Zion and the dictionary read a clenched fist. Rashbam reads a kind of stone or brick, and Ibn Ezra a hard object used for hitting; he adds that some say a hard clod of earth.',
    ],
    // 5327 a: about one verse the summary does not discuss
    [
      "To fight, usually two people coming to blows, as when Moses sees two Hebrews fighting. Rashi glosses it 'quarreling', Malbim says it is a quarrel that turns into blows, and Radak reads Psalms 60:2 as 'when he fought'.",
      "Almost every commentator reads 'fight', but at Psalms 60:2 Ibn Ezra reports some who read 'when he laid waste', linking it to the phrase ערים נצים.",
    ],
  ])('stays when it tells the reader something new', (summary, dispute) => {
    expect(disputeToShow(summary, dispute)).toBe(dispute);
  });

  it('is absent when the entry has none', () => {
    expect(disputeToShow('To feel or touch with the hands.', undefined)).toBeUndefined();
  });
});
