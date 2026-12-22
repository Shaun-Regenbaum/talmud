import { describe, expect, it } from 'vitest';
import { buildSourceIndex, extractBiasTerms, splitSegmentIntoPhrases } from '../src/text/chunk.ts';
import { splitTranscriptIntoClauses } from '../src/text/clauses.ts';
import {
  normalizeText,
  stripHebrewMarks,
  stripHtml,
  verifyQuoteInSegment,
} from '../src/text/normalize.ts';

describe('text normalization & quote verification', () => {
  it('strips HTML footnotes and Hebrew nikud cleanly', () => {
    const html =
      '<b>מַעֲשֶׂה</b> בְּחָסִיד<sup class="footnote-marker">*</sup><i class="footnote">note</i> אֶחָד';
    expect(stripHtml(html)).toBe('מַעֲשֶׂה בְּחָסִיד אֶחָד');
    expect(stripHebrewMarks(stripHtml(html))).toBe('מעשה בחסיד אחד');
  });

  it('verifies exact and normalized Hebrew quotes including Talmud abbreviations', () => {
    const seg = 'א"ל הקב"ה למשה רבנו מַעֲשֶׂה בְּחָסִיד אֶחָד שֶׁהָיָה מִתְפַּלֵּל בַּדֶּרֶךְ';

    const exact = verifyQuoteInSegment(seg, 'מַעֲשֶׂה בְּחָסִיד אֶחָד');
    expect(exact?.status).toBe('verified_exact');
    expect(exact?.quote).toBe('מַעֲשֶׂה בְּחָסִיד אֶחָד');
    expect(exact?.wordRange).toEqual([4, 7]);

    const unvocalized = verifyQuoteInSegment(seg, 'אמר לו הקדוש ברוך הוא למשה');
    expect(unvocalized?.status).toBe('verified_normalized');
    expect(unvocalized?.quote).toBe('א"ל הקב"ה למשה');
    expect(unvocalized?.wordRange).toEqual([0, 3]);
  });

  it('works identically on English text and rejects ambiguous or invented quotes', () => {
    const seg =
      'The court held that speech is protected, and the court reaffirmed that rule later.';
    const ok = verifyQuoteInSegment(seg, 'speech is protected');
    expect(ok?.status).toBe('verified_exact');
    expect(ok?.wordRange).toEqual([4, 7]);

    // Ambiguous repeated phrase without preferWordIndex is rejected (precision over recall).
    expect(verifyQuoteInSegment(seg, 'the court')).toBeNull();
    // With preferWordIndex near the second occurrence, it disambiguates cleanly.
    const second = verifyQuoteInSegment(seg, 'the court', { preferWordIndex: 9 });
    expect(second?.wordRange).toEqual([8, 10]);

    // Invented quote is always rejected.
    expect(verifyQuoteInSegment(seg, 'completely fabricated sentence')).toBeNull();
  });

  it('normalizes mixed Hebrew and English consistently', () => {
    expect(normalizeText('הַחָסִיד — "Hello, World!"')).toBe('החסיד hello world');
  });
});

describe('phrase chunking, bias extraction, and clause splitting', () => {
  it('splits segments into contiguous verbatim phrases covering every word', () => {
    const seg = {
      id: 'Berakhot 33a:1',
      ref: 'Berakhot 33a:1',
      text: 'מעשה בחסיד אחד שהיה מתפלל בדרך. בא הגמון אחד ונתן לו שלום ולא החזיר לו שלום. המתין לו עד שסיים תפלתו.',
      order: 0,
    };
    const phrases = splitSegmentIntoPhrases('Berakhot 33a', seg);
    expect(phrases.length).toBeGreaterThanOrEqual(3);
    expect(phrases[0].wordRange[0]).toBe(0);
    expect(phrases[phrases.length - 1].wordRange[1]).toBe(seg.text.split(/\s+/).length);
    for (const p of phrases) {
      expect(seg.text.slice(p.charRange[0], p.charRange[1])).toBe(p.text);
    }
  });

  it('extracts up to 1,000 distinctive Hebrew/English bias terms including sage names', () => {
    const docs = [
      {
        id: 'Berakhot 33a',
        title: 'Berakhot 33a',
        language: 'he',
        sourceKind: 'sefaria-ref' as const,
        segments: [
          {
            id: 'Berakhot 33a:1',
            ref: 'Berakhot 33a:1',
            text: 'אמר רבי חנינא בן דוסא מעשה בחסיד אחד שהיה מתפלל בדרך',
            altText: 'Rabbi Hanina ben Dosa said a story about a pious man praying on the road',
            order: 0,
          },
        ],
      },
    ];
    const terms = extractBiasTerms(docs, 1000);
    expect(terms).toContain('רבי חנינא בן דוסא');
    expect(terms).toContain('רבי חנינא');
    expect(terms).toContain('Hanina');

    const index = buildSourceIndex(docs);
    expect(index.segments.length).toBe(1);
    expect(index.biasTerms.length).toBeGreaterThan(5);
  });

  it('splits word-timed transcripts into natural clauses on punctuation and pauses', () => {
    const words = [
      { text: 'Begins', start: 0.0, end: 0.4 },
      { text: 'the', start: 0.4, end: 0.5 },
      { text: 'Mishnah', start: 0.5, end: 0.9 },
      { text: 'here.', start: 0.9, end: 1.2 },
      { text: 'Now', start: 2.2, end: 2.4 },
      { text: 'let', start: 2.4, end: 2.6 },
      { text: 'us', start: 2.6, end: 2.8 },
      { text: 'read', start: 2.8, end: 3.1 },
      { text: 'further', start: 3.1, end: 3.6 },
    ];
    const clauses = splitTranscriptIntoClauses({
      text: words.map((w) => w.text).join(' '),
      words,
      provider: 'sofer',
    });
    expect(clauses.length).toBe(2);
    expect(clauses[0].text).toBe('Begins the Mishnah here.');
    expect(clauses[1].start).toBe(2.2);
  });
});
