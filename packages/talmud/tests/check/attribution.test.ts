import { describe, expect, it } from 'vitest';
import { composeSynthesis, groundClaims, quoteInText } from '../../src/lib/check/attribution';
import { groundAttribution } from '../../src/lib/check/passes';

// Real text, Kiddushin 2a. Rashi on the mishnah says only "וכולהו יליף מקראי".
// The gezera shava (קיחה קיחה) is the Gemara's own, and the hekesh
// (ויצאה והיתה) is on 5a, not in any text for this segment.
const RASHI =
  'בכסף ובשטר - מפרש בברייתא בגמ\' (לקמן קידושין דף ה ע"ב) נותן לה כסף או שווה כסף ואומר לה הרי את מקודשת לי שטר כותב לה על הנייר ביאה בא עליה ואמר התקדשי לי בביאה זו וכולהו יליף מקראי:';
const GEMARA = 'מִשּׁוּם דְּקָא בָּעֵי לְמִיתְנֵי כֶּסֶף, וְכֶסֶף מְנָא לַן – גָּמַר ״קִיחָה״ ״קִיחָה״ מִשְּׂדֵה עֶפְרוֹן.';
const TOSAFOT = 'כדיליף "קיחה" "קיחה" משדה עפרון דכתיב ביה כסף';
const sources = [
  { name: 'Rashi', he: RASHI },
  { name: 'Tosafot', he: TOSAFOT },
  { name: 'Gemara', he: GEMARA },
];

describe('groundClaims', () => {
  it('drops the reported Kiddushin 2a claim: named rule and verses are not in Rashi', () => {
    const [r] = groundClaims(
      [
        {
          source: 'Rashi',
          quote: 'וכולהו יליף מקראי',
          sentence:
            'Rashi clarifies that the document comes from a gezera shava between yetziah and havayah.',
        },
      ],
      sources,
    );
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('term-not-in-source');
  });

  it('drops a claim whose quote is really the Gemara, credited to Rashi', () => {
    const [r] = groundClaims(
      [
        {
          source: 'Rashi',
          quote: 'גמר קיחה קיחה משדה עפרון',
          sentence: 'Rashi says money comes from kicha kicha.',
        },
      ],
      sources,
    );
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('quote-not-in-source');
  });

  it('keeps what Rashi actually says, saying exactly that', () => {
    const [r] = groundClaims(
      [
        {
          source: 'Rashi',
          quote: 'וכולהו יליף מקראי',
          sentence: 'Rashi says all three are learned from verses, without giving them here.',
        },
      ],
      sources,
    );
    expect(r.ok).toBe(true);
  });

  it('keeps a gezera shava when it is labelled as the Gemara and the Gemara uses גמר', () => {
    const [r] = groundClaims(
      [
        {
          source: 'Gemara',
          quote: 'גמר קיחה קיחה משדה עפרון',
          sentence: 'The Gemara learns money by a gezera shava from the field of Ephron.',
        },
      ],
      sources,
    );
    expect(r.ok).toBe(true);
  });

  it('rejects an unknown source, a missing quote, and an English quote', () => {
    const rs = groundClaims(
      [
        { source: 'Rambam', quote: 'וכולהו יליף מקראי', sentence: 'Rambam agrees.' },
        { source: 'Rashi', quote: '', sentence: 'Rashi says something.' },
        { source: 'Rashi', quote: 'learned from verses', sentence: 'Rashi says verses.' },
      ],
      sources,
    );
    expect(rs.map((r) => r.reason)).toEqual(['unknown-source', 'no-quote', 'no-quote']);
  });

  it('matches whole words only, ignoring vowels and punctuation', () => {
    expect(quoteInText('גמר קיחה', GEMARA)).toBe(true);
    expect(quoteInText('מקרא', RASHI)).toBe(false); // part of מקראי
    expect(quoteInText('קֵיחָה', 'קיחה')).toBe(true);
  });

  it('knows work names: Chiddushei Ramban answers to Ramban', () => {
    const [r] = groundClaims(
      [{ source: 'Ramban', quote: 'כסף השדה', sentence: 'Ramban asks about the field.' }],
      [{ name: 'Chiddushei Ramban', he: 'איכא למידק מדכתיב כסף השדה' }],
    );
    expect(r.ok).toBe(true);
  });

  it('does not let Tosafot HaRosh steal the plain name Tosafot', () => {
    const [r] = groundClaims(
      [{ source: 'Tosafot', quote: 'הכא תני בהא', sentence: 'Tosafot notes the form.' }],
      [
        { name: 'Tosafot', he: 'האשה נקנית הכא תני בה"א' },
        { name: 'Tosafot HaRosh', he: 'במשנה האשה נקנית בשלש דרכים' },
      ],
    );
    expect(r.ok).toBe(true);
  });

  it('refuses a sentence whose subject is a different source than the quote', () => {
    const [r] = groundClaims(
      [
        {
          source: 'Rashi',
          quote: 'וכולהו יליף מקראי',
          sentence: 'Tosafot says all three are learned from verses.',
        },
      ],
      sources,
    );
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('names-other-source');
  });
});

describe('groundAttribution (the post-generation pass)', () => {
  const claims = [
    {
      source: 'Gemara',
      quote: 'גמר קיחה קיחה',
      sentence: 'The Gemara learns money by gezera shava.',
    },
    { source: 'Rashi', quote: 'ויצאה והיתה', sentence: 'Rashi derives the document by hekesh.' },
    {
      source: 'Rashi',
      quote: 'וכולהו יליף מקראי',
      sentence: 'Rashi says all three come from verses.',
    },
  ];

  it('rebuilds the paragraph from surviving claims and records what it dropped', () => {
    const out = groundAttribution({ synthesis: 'old', claims }, sources) as {
      synthesis: string;
      claims: unknown[];
      dropped: Array<{ reason: string }>;
    };
    expect(out.synthesis).toBe(
      'The Gemara learns money by gezera shava. Rashi says all three come from verses.',
    );
    expect(out.claims).toHaveLength(2);
    expect(out.dropped.map((d) => d.reason)).toEqual(['quote-not-in-source']);
  });

  it('passes older output (no claims array) and runs without sources unchanged', () => {
    const old = { synthesis: 'prose' };
    expect(groundAttribution(old, sources)).toBe(old);
    const withClaims = { claims };
    expect(groundAttribution(withClaims, undefined)).toBe(withClaims);
  });

  it('composeSynthesis ignores failed claims', () => {
    expect(composeSynthesis([{ source: 'a', quote: 'b', sentence: 'x', ok: false }])).toBe('');
  });
});
