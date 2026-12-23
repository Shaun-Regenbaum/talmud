import { describe, expect, it } from 'vitest';
import { boldDibburHamatchil, boldSectionOpeners } from '../src/client/boldOpeners';

describe('boldSectionOpeners', () => {
  it('bolds the word after a HebrewBooks מתני׳ label', () => {
    const html = `לבם אחורנית: <span class="shastitle4">מתני'</span> מאימתי קורין את\r\nשמע`;
    expect(boldSectionOpeners(html)).toBe(
      `לבם אחורנית: <span class="shastitle4">מתני'</span> <span class="daf-opener">מאימתי</span> קורין את\r\nשמע`,
    );
  });

  it('bolds the word after a HebrewBooks גמ׳ label, across a line break', () => {
    const html = `פטורין:\r\n<span class="shastitle4">גמ'</span>\r\nתנן התם`;
    expect(boldSectionOpeners(html)).toBe(
      `פטורין:\r\n<span class="shastitle4">גמ'</span>\r\n<span class="daf-opener">תנן</span> התם`,
    );
  });

  it('leaves other shastitle4 text alone', () => {
    const html = `<span class="shastitle4">הדרן</span> עלך`;
    expect(boldSectionOpeners(html)).toBe(html);
  });

  it('bolds the word after a pointed Sefaria גְּמָ׳ in either nesting order', () => {
    expect(boldSectionOpeners('חוֹטֵא. <strong><big>גְּמָ׳</big></strong> לְמָה לִי')).toBe(
      'חוֹטֵא. <strong><big>גְּמָ׳</big></strong> <span class="daf-opener">לְמָה</span> לִי',
    );
    expect(boldSectionOpeners('הַיָּבָם. <big><strong>גְּמָ׳</strong></big> הָאִשָּׁה')).toBe(
      'הַיָּבָם. <big><strong>גְּמָ׳</strong></big> <span class="daf-opener">הָאִשָּׁה</span>',
    );
  });

  it('bolds a bare Sefaria מַתְנִי׳ only when Sefaria bolds the next word', () => {
    expect(boldSectionOpeners('</strong> מַתְנִי׳ <strong><big>אֵלּוּ</big></strong> מְצִיאוֹת')).toBe(
      '</strong> <span class="daf-opener">מַתְנִי׳</span> <strong><big>אֵלּוּ</big></strong> מְצִיאוֹת',
    );
    // The Gemara quoting the Mishnah is not a section start.
    const quote = 'לֵימָא מַתְנִי׳ דְּלָא כְּרַבִּי';
    expect(boldSectionOpeners(quote)).toBe(quote);
  });

  it('does not bold a Gemara reference to the Mishnah in HebrewBooks text', () => {
    const html = `לימא מתני'\r\nדלא כרבי`;
    expect(boldSectionOpeners(html)).toBe(html);
  });
});

describe('boldDibburHamatchil', () => {
  it('cuts at " - " (Sefaria Rashi)', () => {
    expect(boldDibburHamatchil('האשה נקנית - לבעלה:')).toBe(
      '<span class="daf-dh">האשה נקנית</span> - לבעלה:',
    );
  });

  it('cuts at an en dash', () => {
    expect(boldDibburHamatchil('מאי קראה – דמצוה להתפלל')).toBe(
      '<span class="daf-dh">מאי קראה</span> – דמצוה להתפלל',
    );
  });

  it('cuts at a dash glued to the next word, keeping word boundaries', () => {
    expect(boldDibburHamatchil("אחרים אומרים עד שיראה חברו וכו' -בירושלמי במה")).toBe(
      `<span class="daf-dh">אחרים אומרים עד שיראה חברו וכו'</span> -בירושלמי במה`,
    );
  });

  it('cuts after a period when there is no dash (Tosafot)', () => {
    expect(boldDibburHamatchil('ותניא תיובתא. בחדא לאו תיובתא גמורה היא')).toBe(
      '<span class="daf-dh">ותניא תיובתא.</span> בחדא לאו תיובתא גמורה היא',
    );
  });

  it('finds the lemma in a piece that has an image later on', () => {
    expect(boldDibburHamatchil('שעטנז גץ. יש מפרשים כזה <img src="data:x">')).toBe(
      '<span class="daf-dh">שעטנז גץ.</span> יש מפרשים כזה <img src="data:x">',
    );
  });

  it('leaves pieces with no lemma alone', () => {
    for (const p of [
      'סייג הוא גדר:',
      "וקונה את עצמה בשתי דרכים גרסי':",
      // the period sits inside a citation, not after a lemma
      'טעמא דב"ש מפרש בגמ\' (דף יא.):',
      '',
    ]) {
      expect(boldDibburHamatchil(p)).toBe(p);
    }
  });

  it('leaves a piece alone when the first dash comes too late to end a lemma', () => {
    const long = `${'מילה '.repeat(20)}- סוף`;
    expect(boldDibburHamatchil(long)).toBe(long);
  });
});
