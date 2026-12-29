import { describe, expect, it, vi } from 'vitest';
import { openingCount } from '../src/lib/essay';
import { splitFootnotes, stripFootnotes } from '../src/lib/footnotes';
import { PARSHIYOT } from '../src/lib/parshiyot';
import { translationText } from '../src/lib/translationText';
import { parshaEssay, readEssay } from '../src/worker/essay';

// Exodus 2:10 as Sefaria sends it: a note with its own italics.
const MOSES =
  'She named him Moses,<sup class="footnote-marker">a</sup><i class="footnote"><b>Moses </b>Heb. <i>Mosheh</i> from Egyptian for “born of”; here associated with <i>mashah</i> “draw out.”</i> explaining, “I drew him out of the water.”';
const VERSE = 'She named him Moses, explaining, “I drew him out of the water.”';

describe('footnotes inside a verse', () => {
  it('come out whole, italics and all', () => {
    expect(stripFootnotes(MOSES)).toBe(VERSE);
    expect(translationText(MOSES)).toBe(VERSE);
  });

  it('are kept in order, with their markers left in the text', () => {
    const { text, notes } = splitFootnotes(
      'One<sup class="footnote-marker">1</sup><i class="footnote">See <i>Shemot Raba</i></i> two<sup class="footnote-marker">2</sup><i class="footnote">Plain</i> <i>three</i>',
    );
    expect(text).toBe(
      'One<sup class="footnote-marker">1</sup> two<sup class="footnote-marker">2</sup> <i>three</i>',
    );
    expect(notes).toEqual(['See <i>Shemot Raba</i>', 'Plain']);
  });

  it('do not swallow the text when one is never closed', () => {
    expect(splitFootnotes('Before <i class="footnote">open note').text).toBe('Before ');
    expect(stripFootnotes('no notes <i>here</i>')).toBe('no notes <i>here</i>');
  });
});

describe('the essay on a parsha', () => {
  const shemot = PARSHIYOT.find((p) => p.section === 'Shemot')!;
  const text = [
    '<big><b>The Light at the Heart of Darkness</b></big>',
    'She is one of the most unexpected heroes.<sup class="footnote-marker">1</sup><i class="footnote">See <i>Sota</i> 12b</i>',
    '',
    'Recall the context.',
  ];

  it('is shown word for word, with the repeated title line left out', () => {
    expect(readEssay(shemot, [{ license: 'CC-BY-NC', text }])).toMatchObject({
      title: 'The Light at the Heart of Darkness',
      licence: 'CC-BY-NC',
      paragraphs: [
        'She is one of the most unexpected heroes.<sup class="footnote-marker">1</sup>',
        'Recall the context.',
      ],
      notes: ['See <i>Sota</i> 12b'],
    });
  });

  it('is not shown under a licence that does not allow it', () => {
    expect(readEssay(shemot, [{ license: 'Copyright: Someone', text }])).toBeNull();
    expect(readEssay(shemot, [{ license: 'unknown', text }])).toBeNull();
    expect(readEssay(shemot, [{ text }])).toBeNull();
    expect(readEssay(shemot, undefined)).toBeNull();
  });

  it('asks Sefaria once and saves the answer', async () => {
    const saved = new Map<string, string>();
    const cache = {
      get: async (key: string) => saved.get(key) ?? null,
      put: async (key: string, value: string) => void saved.set(key, value),
    } as unknown as KVNamespace;
    const fetched = vi.fn(async () => Response.json({ versions: [{ license: 'CC-BY-NC', text }] }));
    vi.stubGlobal('fetch', fetched);
    const first = await parshaEssay(cache, shemot, () => {});
    expect(await parshaEssay(cache, shemot, () => {})).toEqual(first);
    expect(fetched).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('opens with enough to be drawn in', () => {
    const long = 'word '.repeat(120);
    const short = 'word '.repeat(30);
    expect(openingCount([long, long, long])).toBe(1);
    expect(openingCount([short, short, short, short, short, short])).toBe(4);
    expect(openingCount([short])).toBe(1);
    // Not on a line that only introduces the next one.
    expect(openingCount([short, `${long.trim()}:`, long])).toBe(1);
  });
});
