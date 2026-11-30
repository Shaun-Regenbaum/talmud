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
