import { describe, expect, it } from 'vitest';
import { loadPlainText, loadStructuredDocument } from '../src/loaders/plain.ts';
import { loadSefariaRef, loadSefariaSheet } from '../src/loaders/sefaria.ts';
import { extractSearchQueries, sectionRefOf } from '../src/loaders/sefaria-search.ts';
import { parseSoferTranscription } from '../src/loaders/sofer.ts';

describe('loaders', () => {
  it('loads plain English markdown into ordered segments with headings marked', () => {
    const doc = loadPlainText({
      title: 'Constitutional Law Lecture',
      text: '# First Amendment\n\nCongress shall make no law abridging freedom of speech.\n\nLater courts applied strict scrutiny.',
    });
    expect(doc.language).toBe('en');
    expect(doc.segments.length).toBe(3);
    expect(doc.segments[0].role).toBe('heading');
    expect(doc.segments[0].text).toBe('First Amendment');
    expect(doc.segments[1].role).toBe('main');
  });

  it('loads structured segments cleanly', () => {
    const doc = loadStructuredDocument({
      title: 'Custom Sheet',
      segments: [
        {
          ref: 'Source 1',
          text: 'יהושע בן פרחיה אומר עשה לך רב',
          altText: 'Make for yourself a teacher',
        },
      ],
    });
    expect(doc.language).toBe('he');
    expect(doc.segments[0].altText).toBe('Make for yourself a teacher');
  });

  it('loads Sefaria v3 refs (with optional Rashi) and Sefaria sheets via mock fetch', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/v3/texts/Rashi')) {
        return new Response(
          JSON.stringify({
            ref: 'Rashi on Pirkei Avot 1:6',
            versions: [
              { language: 'he', text: ['עשה לך רב - ללמוד ממנו תורה'] },
              { language: 'en', text: ['Make a teacher to learn Torah from him'] },
            ],
          }),
        );
      }
      if (url.includes('/v3/texts/')) {
        return new Response(
          JSON.stringify({
            ref: 'Pirkei Avot 1:6-7',
            versions: [
              {
                language: 'he',
                text: ['יְהוֹשֻׁעַ בֶּן פְּרַחְיָה אוֹמֵר עֲשֵׂה לְךָ רַב', 'נִתַּאי הָאַרְבֵּלִי אוֹמֵר הַרְחֵק מִשָּׁכֵן רָע'],
              },
              {
                language: 'en',
                text: [
                  'Yehoshua ben Perachyah says make yourself a teacher',
                  'Nitai haArbeli says distance yourself from a bad neighbor',
                ],
              },
            ],
          }),
        );
      }
      if (url.includes('/sheets/42')) {
        return new Response(
          JSON.stringify({
            id: 42,
            title: '<b>Chanukah Sheet</b>',
            sources: [
              { ref: 'Shabbat 21b:1', text: { he: 'מאי חנוכה', en: 'What is Chanukah?' } },
              { outsideText: 'Opening discussion note' },
            ],
          }),
        );
      }
      return new Response('not found', { status: 404 });
    };

    const docs = await loadSefariaRef('Pirkei Avot 1:6-7', {
      includeRashi: true,
      fetchImpl: mockFetch,
    });
    expect(docs.length).toBe(2);
    expect(docs[0].segments.map((s) => s.ref)).toEqual(['Pirkei Avot 1:6', 'Pirkei Avot 1:7']);
    expect(docs[1].sourceKind).toBe('commentary');

    const sheet = await loadSefariaSheet('https://www.sefaria.org/sheets/42', {
      fetchImpl: mockFetch,
    });
    expect(sheet.title).toBe('Chanukah Sheet');
    expect(sheet.segments.length).toBe(2);
    expect(sheet.segments[0].ref).toBe('Shabbat 21b:1');
  });

  it('extracts Hebrew phrases and explicit book refs for Sefaria search-first discovery', () => {
    const queries = extractSearchQueries(
      'In Berakhot 33a the Gemara quotes מעשה בחסיד אחד שהיה מתפלל בדרך and discusses Shulchan Aruch Orach Chaim 52.',
    );
    expect(queries.some((q) => q.includes('מעשה בחסיד אחד'))).toBe(true);
    expect(queries.some((q) => /Berakhot 33a/i.test(q))).toBe(true);
    expect(sectionRefOf('Berakhot 33a:12')).toBe('Berakhot 33a');
    expect(sectionRefOf('Orach Chaim 52:1')).toBe('Orach Chaim 52');
  });

  it('parses Sofer.AI transcription payloads with timestamps and null speakers', () => {
    const t = parseSoferTranscription({
      text: "Today's שיעור is Avos",
      timestamps: [
        { word: "Today's", start: 1.0, end: 1.5, speaker: null },
        { word: 'שיעור', start: 1.5, end: 1.9, speaker: null },
        { word: 'is', start: 1.9, end: 2.1, speaker: null },
        { word: 'Avos', start: 2.1, end: 2.5, speaker: null },
      ],
    });
    expect(t.provider).toBe('sofer');
    expect(t.words.length).toBe(4);
    expect(t.words[0].speaker).toBeUndefined();
    expect(t.duration).toBe(2.5);
  });
});
