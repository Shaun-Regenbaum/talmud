import { describe, expect, it } from 'vitest';
import {
  consonants,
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
