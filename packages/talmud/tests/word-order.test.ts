import { instanceIdOf } from '@corpus/core/cache/keys';
import { describe, expect, it, vi } from 'vitest';
import { type AskOrder, fixNote, fixText, readPicks } from '../src/worker/word-order';

/** Answers every question with the offered phrase in `words`, else "none". */
const answering = (words: string, p = 0.9) =>
  vi.fn<AskOrder>(async (_text, questions) =>
    Object.fromEntries(
      Object.entries(questions).map(([k, q]) => {
        const hit = Object.entries(q.criteria).find(([, v]) => v === `"${words}"`)?.[0] ?? 'none';
        return [k, { choice: hit, probabilities: { [hit]: p } }];
      }),
    ),
  );

describe('fixText', () => {
  const text = 'He eats flat unleavened loaf (מצה) at night.';

  it('acts on a sure answer only', async () => {
    expect(await fixText(text, 'en', answering('unleavened loaf'))).toBe(
      'He eats flat מצה (unleavened loaf) at night.',
    );
    expect(await fixText(text, 'en', answering('loaf', 0.4))).toBe(text);
    expect(await fixText(text, 'en', answering('something else'))).toBe(text);
    expect(await fixText(text, 'en', async () => null)).toBe(text);
  });

  it('does not ask about a paragraph with nothing to turn', async () => {
    const ask = answering('loaf');
    await fixText('He eats מצה (unleavened loaf).', 'en', ask);
    expect(ask).not.toHaveBeenCalled();
  });

  it('ignores an answer that was not offered', () => {
    const found = [{ end: 1, he: 'מצה', before: '', options: [] }];
    expect(readPicks(found, { m0: { choice: 'w7', probabilities: { w7: 1 } } })).toEqual([null]);
  });
});

describe('fixNote', () => {
  const ask = answering('loaf');
  const loaf = 'He may eat only a flat loaf (מצה) on that night.';
  const right = 'He may eat only a flat מצה (loaf) on that night.';

  it('fixes sentences anywhere, and nothing other notes are looked up by', async () => {
    const note = {
      instances: [{ fields: { title: loaf, theme: loaf, summary: loaf, excerpt: loaf } }],
      questions: [{ q: loaf, why_useful: loaf }],
      voices: [{ name: loaf, role: 'The flat loaf (מצה)' }],
      edges: [{ from: loaf, to: loaf, note: loaf }],
    };
    expect(await fixNote(note, 'en', ask)).toEqual({
      instances: [{ fields: { title: loaf, theme: loaf, summary: right, excerpt: loaf } }],
      questions: [{ q: loaf, why_useful: right }],
      voices: [{ name: loaf, role: 'The flat loaf (מצה)' }],
      edges: [{ from: loaf, to: loaf, note: right }],
    });
  });

  it('never changes which card an instance belongs to', async () => {
    const story = {
      startSegIdx: 0,
      endSegIdx: 1,
      fields: { title: 'מצה', excerpt: 'מצה', theme: loaf, summary: loaf },
    };
    const after = await fixNote({ instances: [story] }, 'en', ask);
    expect(after.instances[0].fields.summary).toBe(right);
    expect(await instanceIdOf(after.instances[0])).toBe(await instanceIdOf(story));
  });

  it('returns the very same note when there is nothing to do, and in Hebrew', async () => {
    const clean = { summary: right };
    expect(await fixNote(clean, 'en', ask)).toBe(clean);
    const he = { summary: loaf };
    expect(await fixNote(he, 'he', ask)).toBe(he);
  });
});
