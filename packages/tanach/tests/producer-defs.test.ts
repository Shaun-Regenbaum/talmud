import { describe, expect, it } from 'vitest';
import { enrichRunDefOf, markRunDefOf, TANACH_PRODUCERS } from '../src/worker/producers/defs';
import { tanachSpines } from '../src/worker/spines';

describe('tanach spine registry', () => {
  it('declares the tanach text spine with book/chapter/verse levels', () => {
    const spine = tanachSpines.get('tanach');
    expect(spine?.kind).toBe('text');
    expect(spine?.levels).toEqual(['book', 'chapter', 'verse']);
  });

  it('accepts truncated paths (division refs) down to verse depth', () => {
    expect(tanachSpines.ref('tanach', ['Genesis'])).toEqual(['Genesis']);
    expect(tanachSpines.ref('tanach', ['Genesis', 1])).toEqual(['Genesis', 1]);
    expect(tanachSpines.ref('tanach', ['I Samuel', 3, 4])).toEqual(['I Samuel', 3, 4]);
  });

  it('rejects bad depth and validates the book against the BOOKS registry', () => {
    expect(() => tanachSpines.ref('tanach', [])).toThrow(/depth/);
    expect(() => tanachSpines.ref('tanach', ['Genesis', 1, 1, 1])).toThrow(/depth/);
    expect(() => tanachSpines.ref('tanach', ['Bereshit', 1])).toThrow(/unknown Tanach book/);
  });
});

describe('the sixteen producers as core Producer objects', () => {
  it('declares all sixteen with their model shapes', () => {
    expect(Object.keys(TANACH_PRODUCERS).sort()).toEqual([
      'archaeology',
      'events',
      'gemara-question',
      'geography',
      'haftarah-note',
      'midrash-question',
      'midrash-synthesis',
      'note',
      'overview',
      'parsha-dvar',
      'parsha-overview',
      'parsha-section',
      'parsha-thread',
      'synthesis',
      'tidbit',
      'translate',
    ]);

    const events = TANACH_PRODUCERS.events;
    expect(events.kind).toBe('mark-instance');
    expect(events.anchoring).toEqual({
      behavior: 'discovers',
      precision: 'segment',
      spine: 'tanach',
    });
    expect(events.cardinality).toBe('many');
    expect(events.key_shape).toBe('mark');
    expect(events.cacheVersion).toBe('2'); // events:v2:*

    const note = TANACH_PRODUCERS.note;
    expect(note.anchoring.behavior).toBe('inherits');
    expect(note.anchoring.target).toBe('events');
    expect(note.cardinality).toBe('per-input');

    for (const id of ['synthesis', 'midrash-synthesis'] as const) {
      expect(TANACH_PRODUCERS[id].anchoring).toEqual({
        behavior: 'inherits',
        precision: 'segment',
        spine: 'tanach',
      });
      expect(TANACH_PRODUCERS[id].scope).toBe('local');
    }

    const overview = TANACH_PRODUCERS.overview;
    expect(overview.kind).toBe('enrichment');
    expect(overview.anchoring).toEqual({
      behavior: 'inherits',
      precision: 'unit', // whole-chapter scoped
      spine: 'tanach',
    });
    expect(overview.cardinality).toBe('one');
    expect(overview.scope).toBe('local');
    expect(overview.cacheVersion).toBe('1'); // overview:v1:*

    expect(TANACH_PRODUCERS['parsha-overview'].anchoring).toEqual({
      behavior: 'aggregates',
      precision: 'division',
      spine: 'tanach',
    });
    expect(TANACH_PRODUCERS['parsha-overview'].inputs).toEqual([{ source: 'parsha-verses' }]);
    expect(TANACH_PRODUCERS['parsha-overview'].cacheVersion).toBe('4'); // parsha-overview:v4:*
    expect(TANACH_PRODUCERS['parsha-section'].anchoring).toEqual({
      behavior: 'inherits',
      precision: 'segment',
      spine: 'tanach',
    });
    expect(TANACH_PRODUCERS['parsha-section'].inputs).toEqual([
      { source: 'parsha-section-verses' },
    ]);
    expect(TANACH_PRODUCERS['parsha-section'].cardinality).toBe('per-input');
    expect(TANACH_PRODUCERS['parsha-thread'].anchoring).toEqual({
      behavior: 'inherits',
      precision: 'segment',
      spine: 'tanach',
    });
    expect(TANACH_PRODUCERS['parsha-thread'].cacheVersion).toBe('4'); // parsha-thread:v4:*

    const tidbit = TANACH_PRODUCERS.tidbit;
    expect(tidbit.kind).toBe('enrichment');
    expect(tidbit.anchoring).toEqual({
      behavior: 'inherits',
      precision: 'unit', // whole-chapter scoped
      spine: 'tanach',
    });
    expect(tidbit.cardinality).toBe('one');
    expect(tidbit.scope).toBe('local');

    const archaeology = TANACH_PRODUCERS.archaeology;
    expect(archaeology.kind).toBe('enrichment');
    expect(archaeology.anchoring).toEqual({
      behavior: 'inherits',
      precision: 'unit', // whole-chapter scoped
      spine: 'tanach',
    });
    expect(archaeology.cardinality).toBe('one');
    expect(archaeology.scope).toBe('local');
    expect(archaeology.cacheVersion).toBe('3');

    const translate = TANACH_PRODUCERS.translate;
    expect(translate.anchoring.behavior).toBe('inherits');
    expect(translate.scope).toBe('global');
  });

  it('every recipe carries real prompts, a strict schema, and the legacy call knobs', () => {
    const knobs: Record<string, { max_tokens: number; temperature: number; tag: string }> = {
      events: { max_tokens: 900, temperature: 0.2, tag: 'tanach:events' },
      note: { max_tokens: 700, temperature: 0.3, tag: 'tanach:note' },
      overview: { max_tokens: 1400, temperature: 0.3, tag: 'tanach:overview' },
      'parsha-overview': {
        max_tokens: 5600,
        temperature: 0.25,
        tag: 'tanach:parsha-overview',
      },
      'parsha-section': { max_tokens: 2800, temperature: 0.3, tag: 'tanach:parsha-section' },
      'parsha-thread': { max_tokens: 4200, temperature: 0.35, tag: 'tanach:parsha-thread' },
      'parsha-dvar': { max_tokens: 5200, temperature: 0.5, tag: 'tanach:parsha-dvar' },
      'haftarah-note': { max_tokens: 1200, temperature: 0.3, tag: 'tanach:haftarah-note' },
      // Roomy, not 900: the old budget truncated the JSON on a place-dense
      // chapter, and a truncated response is no map at all rather than a
      // shorter one. The reader-facing cap lives in locatePlaces.
      geography: { max_tokens: 8000, temperature: 0.2, tag: 'tanach:geography' },
      tidbit: { max_tokens: 1800, temperature: 0.45, tag: 'tanach:tidbit' },
      archaeology: { max_tokens: 3200, temperature: 0.25, tag: 'tanach:archaeology' },
      synthesis: { max_tokens: 800, temperature: 0.3, tag: 'tanach:synthesis' },
      'gemara-question': { max_tokens: 2400, temperature: 0.2, tag: 'tanach:gemara-question' },
      'midrash-question': { max_tokens: 2400, temperature: 0.2, tag: 'tanach:midrash-question' },
      'midrash-synthesis': { max_tokens: 800, temperature: 0.35, tag: 'tanach:midrash-synthesis' },
      translate: { max_tokens: 120, temperature: 0.2, tag: 'tanach:translate' },
    };
    for (const [id, p] of Object.entries(TANACH_PRODUCERS)) {
      const ext = p.recipe.extractor as {
        kind: string;
        system_prompt: string;
        user_prompt_template: string;
        output_schema: { strict?: boolean };
        max_tokens: number;
        temperature: number;
        tag: string;
      };
      expect(ext.kind).toBe('llm');
      expect(ext.system_prompt.length).toBeGreaterThan(50);
      expect(ext.user_prompt_template).toContain('{{');
      expect(ext.output_schema.strict).toBe(true);
      expect({ max_tokens: ext.max_tokens, temperature: ext.temperature, tag: ext.tag }).toEqual(
        knobs[id],
      );
    }
  });

  it('projects run defs runProducer consumes', () => {
    const events = markRunDefOf('events');
    expect(events.id).toBe('events');
    expect(events.cache_version).toBe('2');
    expect(events.dependencies).toEqual(['chapter-verses']);
    expect(events.extractor.kind).toBe('llm');

    const note = enrichRunDefOf('note');
    expect(note.mark).toBe('events');
    expect(note.dependencies).toEqual(['section-verses']);
    expect(note.system_prompt.length).toBeGreaterThan(50);

    const overview = enrichRunDefOf('overview');
    expect(overview.dependencies).toEqual(['chapter-verses']);
    expect(overview.system_prompt.length).toBeGreaterThan(50);

    expect(enrichRunDefOf('parsha-overview').dependencies).toEqual(['parsha-verses']);
    expect(enrichRunDefOf('parsha-section').dependencies).toEqual(['parsha-section-verses']);
    expect(enrichRunDefOf('parsha-thread').dependencies).toEqual(['parsha-thread-material']);

    const geography = enrichRunDefOf('geography');
    expect(geography.dependencies).toEqual(['chapter-verses']);
    expect(geography.system_prompt.length).toBeGreaterThan(50);

    const tidbit = enrichRunDefOf('tidbit');
    expect(tidbit.dependencies).toEqual(['chapter-verses']);
    expect(tidbit.system_prompt.length).toBeGreaterThan(50);

    const archaeology = enrichRunDefOf('archaeology');
    expect(archaeology.dependencies).toEqual(['chapter-verses', 'archaeology-catalog']);
    expect(archaeology.system_prompt.length).toBeGreaterThan(50);

    const synth = enrichRunDefOf('synthesis');
    expect(synth.dependencies).toEqual(['verse-text', 'commentaries']);
    const midrash = enrichRunDefOf('midrash-synthesis');
    expect(midrash.dependencies).toEqual(['verse-text', 'midrash-passages']);
  });
});
