import { describe, expect, it } from 'vitest';
import {
  buildPool,
  formatPoolForPrompt,
  groundAnswers,
  quoteInPassage,
} from '../src/lib/questions/pool';

const pool = buildPool({
  tractate: 'Berakhot',
  page: '2a',
  segmentsHe: ['מאימתי קורין את שמע בערבין', 'משעה שהכהנים נכנסים לאכול בתרומתן'],
  segmentsEn: [
    'From when do we recite Shema in the evening',
    'From when the priests enter to eat terumah',
  ],
  commentary: [
    {
      label: 'Ramban',
      ref: 'Ramban on Berakhot 2a:1',
      hebrew: 'דברי הרמב"ן על המשנה',
      english: '',
      segStart: 0,
      segEnd: 0,
    },
    {
      label: 'Rashi',
      ref: 'Rashi on Berakhot 2a:1',
      hebrew: 'תנא היכא קאי ותנא ליה מאימתי',
      english: '',
      segStart: 0,
      segEnd: 0,
    },
  ],
});

describe('buildPool', () => {
  it('numbers Gemara lines and puts Rashi before other commentary', () => {
    expect(pool.map((e) => e.id)).toEqual(['G1', 'G2', 'C1', 'C2']);
    expect(pool[2].label).toBe('Rashi');
  });
  it('shows every passage in the prompt when it fits', () => {
    const { text, shown } = formatPoolForPrompt(pool);
    expect(shown.size).toBe(4);
    expect(text).toContain('[C1] Rashi');
  });
});

describe('groundAnswers', () => {
  const raw = {
    questions: [
      {
        q: 'Why start with when?',
        why: 'x',
        confidence: 'high',
        claims: [
          {
            text: 'The Mishnah starts with a time.',
            cites: [{ id: 'g1', quote: 'מאימתי קורין את שמע' }],
          },
          {
            text: 'Rashi asks what the subject is.',
            cites: [{ id: 'C1', quote: 'invented words here' }],
          },
          { text: 'Nothing backs this.', cites: [{ id: 'G99', quote: 'מאימתי קורין' }] },
        ],
      },
      { q: 'Only guesses?', claims: [{ text: 'a', cites: [] }] },
      { q: '', claims: [] },
    ],
  };
  const { parsed, stats } = groundAnswers(raw, pool);
  it('keeps real cites and verifies quotes', () => {
    const c = parsed.questions[0].claims;
    expect(c[0].cites[0].id).toBe('G1');
    expect(c[0].cites[0].quote).toBe('מאימתי קורין את שמע');
    expect(c[1].cites[0].id).toBe('C1');
    expect(c[1].cites[0].quote).toBeUndefined();
  });
  it('marks uncited claims as inference and drops unsupported questions', () => {
    expect(parsed.questions[0].claims[2].inference).toBe(true);
    expect(parsed.questions).toHaveLength(1);
    expect(stats.droppedCites).toBe(1);
    expect(stats.droppedQuestions).toBe(2);
  });
});

describe('quotes with Hebrew quote marks', () => {
  it('verifies a quote written with gershayim against a passage written with a plain quote', () => {
    expect(quoteInPassage('בן ע״ח שנים', 'הוה כלב בן ע"ח שנים כשנשלח')).toBe(true);
  });
});

describe('quoted claims, levels and scope', () => {
  const raw = {
    scope: 'on-daf',
    refusal: '',
    questions: [
      {
        level: 'beginner',
        q: 'Only one quoted claim?',
        claims: [
          { text: 'Quoted.', cites: [{ id: 'G1', quote: 'מאימתי קורין את שמע' }] },
          { text: 'Cited, not quoted.', cites: [{ id: 'G2', quote: '' }] },
        ],
      },
      {
        level: 'advanced',
        q: 'Two quoted claims?',
        claims: [
          { text: 'One.', cites: [{ id: 'G1', quote: 'מאימתי קורין את שמע' }] },
          {
            text: 'Two, from two passages.',
            cites: [
              { id: 'G2', quote: 'משעה שהכהנים נכנסים' },
              { id: 'C1', quote: 'תנא היכא קאי' },
            ],
          },
        ],
      },
    ],
  };
  it('counts a claim as quoted only when a cite has verified words', () => {
    const { parsed } = groundAnswers(raw, pool);
    expect(parsed.questions[0].claims.map((c) => c.quoted)).toEqual([true, false]);
    expect(parsed.questions[0].claims[1].cites).toHaveLength(1);
  });
  it('drops a question with too few quoted claims and keeps every cite of a multi-source claim', () => {
    const { parsed } = groundAnswers(raw, pool, { minQuotedClaims: 2 });
    expect(parsed.questions.map((q) => q.q)).toEqual(['Two quoted claims?']);
    expect(parsed.questions[0].claims[1].cites.map((c) => c.id)).toEqual(['G2', 'C1']);
    expect(parsed.questions[0].level).toBe('advanced');
  });
  it('keeps the scope and refusal of a typed question', () => {
    const refused = groundAnswers(
      { scope: 'off-topic', refusal: 'Not about the daf.', questions: [] },
      pool,
    );
    expect(refused.parsed).toEqual({
      questions: [],
      scope: 'off-topic',
      refusal: 'Not about the daf.',
    });
  });
});

describe('linked passages', () => {
  const withLinks = buildPool({
    tractate: 'Berakhot',
    page: '2a',
    segmentsHe: ['מאימתי קורין את שמע בערבין'],
    segmentsEn: [''],
    commentary: [],
    linked: [
      {
        kind: 'code',
        label: 'Mishneh Torah',
        ref: 'Mishneh Torah, Shema 1:9',
        hebrew: 'זמן קריאת שמע של ערבית',
        english: '',
        segStart: 0,
        segEnd: 0,
      },
      {
        kind: 'parallel',
        label: 'Tosefta',
        ref: 'Tosefta Berakhot 1:1',
        hebrew: 'מאימתי קורין את שמע בערבית',
        english: '',
        segStart: 0,
        segEnd: 0,
      },
    ],
  });
  it('numbers parallels P and codes H, after the daf and its commentary', () => {
    expect(withLinks.map((e) => e.id)).toEqual(['G1', 'P1', 'H1']);
    expect(withLinks[2].kind).toBe('code');
  });
  it('lets a claim cite a parallel and a code, each with its own verified quote', () => {
    const { parsed } = groundAnswers(
      {
        questions: [
          {
            q: 'Where else is this?',
            claims: [
              { text: 'The Gemara.', cites: [{ id: 'G1', quote: 'מאימתי קורין את שמע' }] },
              {
                text: 'The Tosefta and the Rambam.',
                cites: [
                  { id: 'P1', quote: 'קורין את שמע בערבית' },
                  { id: 'H1', quote: 'זמן קריאת שמע' },
                ],
              },
            ],
          },
        ],
      },
      withLinks,
      { minQuotedClaims: 2 },
    );
    expect(parsed.questions[0].claims[1].cites.map((c) => [c.id, c.kind])).toEqual([
      ['P1', 'parallel'],
      ['H1', 'code'],
    ]);
  });
});
