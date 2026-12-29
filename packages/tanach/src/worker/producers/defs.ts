/**
 * The tanach producers, expressed as core Producer objects (the four-primitive
 * model: Spine / Anchor / Artifact / Producer) — the corpus-agnosticism proof
 * that a queue-less, registry-less app's producers fit the SAME shape the
 * talmud registry projects into.
 *
 * Producer recipes for chapter, verse, and weekly-parsha study surfaces:
 *   events            — mark; discovers verse anchors on the tanach spine
 *   note              — enrichment; inherits its anchor from an events section
 *   synthesis         — enrichment; per-verse (commentary overview)
 *   midrash-synthesis — enrichment; per-verse (midrash overview; key prefix
 *                       midrash-synth:v1 — the id routes, the template owns
 *                       the bytes)
 *   translate         — enrichment; global (selection-keyed) — DECLARED here
 *                       but NOT run through runProducer/ArtifactStore: its
 *                       cache is a raw string with a 30-day TTL (see
 *                       producers/translate.ts for the rationale)
 *
 * key_shape note: these producers are TEMPLATE-keyed, not mark:/enrich:-keyed.
 * templateKeyScheme routes purely by producer id and ignores key_shape, so the
 * values here ('mark' for events, 'enrich' for the rest) are NOMINAL — the
 * literal templates in run-ports.ts own the key bytes, copied byte-exactly
 * from the legacy hand-built keys (locked by tests/producer-keys.test.ts and
 * core's key-schemes tests).
 */

import type { Producer } from '@corpus/core/model/producer';
import type { EnrichmentRunDef, MarkRunDef } from '@corpus/core/run/run-producer';
import type { ProducerDef } from '@corpus/core/telemetry/runtree';
import {
  ARCHAEOLOGY_SCHEMA,
  ARCHAEOLOGY_SYSTEM,
  ARCHAEOLOGY_USER_TEMPLATE,
} from './archaeology.ts';
import {
  DVAR_SCHEMA,
  DVAR_SYSTEM,
  DVAR_USER_TEMPLATE,
  HAFTARAH_SCHEMA,
  HAFTARAH_SYSTEM,
  HAFTARAH_USER_TEMPLATE,
} from './dvar.ts';
import { EVENTS_SCHEMA, EVENTS_SYSTEM, EVENTS_USER_TEMPLATE } from './events.ts';
import { GEOGRAPHY_SCHEMA, GEOGRAPHY_SYSTEM, GEOGRAPHY_USER_TEMPLATE } from './geography.ts';
import {
  MIDRASH_SYNTH_SCHEMA,
  MIDRASH_SYNTH_SYSTEM,
  MIDRASH_SYNTH_USER_TEMPLATE,
} from './midrash.ts';
import { NOTE_SCHEMA, NOTE_SYSTEM, NOTE_USER_TEMPLATE } from './note.ts';
import { OVERVIEW_SCHEMA, OVERVIEW_SYSTEM, OVERVIEW_USER_TEMPLATE } from './overview.ts';
import {
  PARSHA_OVERVIEW_SCHEMA,
  PARSHA_OVERVIEW_SYSTEM,
  PARSHA_OVERVIEW_USER_TEMPLATE,
  PARSHA_SECTION_SCHEMA,
  PARSHA_SECTION_SYSTEM,
  PARSHA_SECTION_USER_TEMPLATE,
  PARSHA_THREAD_SCHEMA,
  PARSHA_THREAD_SYSTEM,
  PARSHA_THREAD_USER_TEMPLATE,
} from './parsha.ts';
import {
  SOURCE_QUESTION_SCHEMA,
  SOURCE_QUESTION_USER,
  sourceQuestionSystem,
} from './source-question.ts';
import { SYNTHESIS_SCHEMA, SYNTHESIS_SYSTEM, SYNTHESIS_USER_TEMPLATE } from './synthesis.ts';
import { TIDBIT_SCHEMA, TIDBIT_SYSTEM, TIDBIT_USER_TEMPLATE } from './tidbit.ts';
import { TRANSLATE_SCHEMA, TRANSLATE_SYSTEM, TRANSLATE_USER_TEMPLATE } from './translate.ts';

export type TanachProducerId =
  | 'events'
  | 'note'
  | 'overview'
  | 'parsha-overview'
  | 'parsha-section'
  | 'parsha-thread'
  | 'parsha-dvar'
  | 'haftarah-note'
  | 'geography'
  | 'tidbit'
  | 'archaeology'
  | 'synthesis'
  | 'gemara-question'
  | 'midrash-question'
  | 'midrash-synthesis'
  | 'translate';

/** The recipe extractor every tanach producer carries: an LLM call with fixed
 *  prompts + a strict JSON schema + the exact call knobs the legacy producer
 *  functions passed to runLLM (max_tokens / temperature / tag preserved
 *  byte-for-byte so generation behavior is unchanged). */
export interface TanachLLMExtractor {
  kind: 'llm';
  system_prompt: string;
  user_prompt_template: string;
  output_schema: unknown;
  max_tokens: number;
  temperature: number;
  tag: string;
}

const eventsExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: EVENTS_SYSTEM,
  user_prompt_template: EVENTS_USER_TEMPLATE,
  output_schema: EVENTS_SCHEMA,
  max_tokens: 900,
  temperature: 0.2,
  tag: 'tanach:events',
};

const noteExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: NOTE_SYSTEM,
  user_prompt_template: NOTE_USER_TEMPLATE,
  output_schema: NOTE_SCHEMA,
  max_tokens: 700,
  temperature: 0.3,
  tag: 'tanach:note',
};

const overviewExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: OVERVIEW_SYSTEM,
  user_prompt_template: OVERVIEW_USER_TEMPLATE,
  output_schema: OVERVIEW_SCHEMA,
  // Headroom for a BILINGUAL title + summary: the note producer's 700 is for a
  // single-language note, but EN + HE together (Hebrew is token-dense) on a
  // long chapter overran it and truncated the JSON mid-string -> parse failure
  // -> empty card. 1400 comfortably fits both halves.
  max_tokens: 1400,
  temperature: 0.3,
  tag: 'tanach:overview',
};

const parshaOverviewExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: PARSHA_OVERVIEW_SYSTEM,
  user_prompt_template: PARSHA_OVERVIEW_USER_TEMPLATE,
  output_schema: PARSHA_OVERVIEW_SCHEMA,
  // v2 adds the terms array on top of the bilingual map — a little more headroom.
  max_tokens: 5600,
  temperature: 0.25,
  tag: 'tanach:parsha-overview',
};

const parshaSectionExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: PARSHA_SECTION_SYSTEM,
  user_prompt_template: PARSHA_SECTION_USER_TEMPLATE,
  output_schema: PARSHA_SECTION_SCHEMA,
  // Bilingual 2-3 paragraph close reading + the terms array — roomier than the
  // chapter overview (1400) but well under the whole-parsha map (5600).
  max_tokens: 2800,
  temperature: 0.3,
  tag: 'tanach:parsha-section',
};

const parshaThreadExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: PARSHA_THREAD_SYSTEM,
  user_prompt_template: PARSHA_THREAD_USER_TEMPLATE,
  output_schema: PARSHA_THREAD_SCHEMA,
  max_tokens: 4200,
  temperature: 0.35,
  tag: 'tanach:parsha-thread',
};

const parshaDvarExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: DVAR_SYSTEM,
  user_prompt_template: DVAR_USER_TEMPLATE,
  output_schema: DVAR_SCHEMA,
  // A one-minute and a four-minute version, each in two languages.
  max_tokens: 5200,
  temperature: 0.5,
  tag: 'tanach:parsha-dvar',
};

const haftarahNoteExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: HAFTARAH_SYSTEM,
  user_prompt_template: HAFTARAH_USER_TEMPLATE,
  output_schema: HAFTARAH_SCHEMA,
  max_tokens: 1200,
  temperature: 0.3,
  tag: 'tanach:haftarah-note',
};

const geographyExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: GEOGRAPHY_SYSTEM,
  user_prompt_template: GEOGRAPHY_USER_TEMPLATE,
  output_schema: GEOGRAPHY_SCHEMA,
  // 900 was enough for ~21 places, which quietly broke exactly the chapters a
  // map is for: Numbers 33's forty-two encampments overran it, the JSON came
  // back truncated, the parse failed, and the reader was told the chapter has
  // no places.
  //
  // A place costs ~50 tokens (nikud is expensive), so the 40-place cap needs
  // ~2000. The ceiling is set far above that because the cap is NOT enforced
  // by the provider on the deployed path — first-party DeepSeek can't honour
  // json_schema, so the schema rides in the prompt as text (core llm.ts
  // `inlineSchemaForFirstParty`) and a chapter like Joshua 15, which names
  // over a hundred towns, can still be answered in full. Truncation is the one
  // failure that loses EVERYTHING (the JSON is unparseable), so the budget
  // buys room for the model to finish; `locatePlaces` then caps what is drawn.
  // max_tokens is a ceiling, not a charge — ordinary chapters still cost what
  // they generate.
  max_tokens: 8000,
  temperature: 0.2,
  tag: 'tanach:geography',
};

const tidbitExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: TIDBIT_SYSTEM,
  user_prompt_template: TIDBIT_USER_TEMPLATE,
  output_schema: TIDBIT_SCHEMA,
  // Bilingual prose, richer than the overview (2-3 short paragraphs each lang),
  // so a touch more headroom than overview's 1400 to avoid mid-string truncation.
  max_tokens: 1800,
  // A shade warmer than the plain overview (0.3): the tidbit wants a genuinely
  // non-obvious reading, not a safe restatement — but still grounded.
  temperature: 0.45,
  tag: 'tanach:tidbit',
};

const archaeologyExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: ARCHAEOLOGY_SYSTEM,
  user_prompt_template: ARCHAEOLOGY_USER_TEMPLATE,
  output_schema: ARCHAEOLOGY_SCHEMA,
  // II Kings 18 carries six finds; at up to four sentences each, in two
  // languages, that came within a few hundred tokens of the old 2400 cap.
  max_tokens: 3200,
  temperature: 0.25,
  tag: 'tanach:archaeology',
};

const synthesisExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: SYNTHESIS_SYSTEM,
  user_prompt_template: SYNTHESIS_USER_TEMPLATE,
  output_schema: SYNTHESIS_SCHEMA,
  max_tokens: 800,
  temperature: 0.3,
  tag: 'tanach:synthesis',
};

const midrashSynthExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: MIDRASH_SYNTH_SYSTEM,
  user_prompt_template: MIDRASH_SYNTH_USER_TEMPLATE,
  output_schema: MIDRASH_SYNTH_SCHEMA,
  max_tokens: 800,
  temperature: 0.35,
  tag: 'tanach:midrash-synthesis',
};

const translateExtractor: TanachLLMExtractor = {
  kind: 'llm',
  system_prompt: TRANSLATE_SYSTEM,
  user_prompt_template: TRANSLATE_USER_TEMPLATE,
  output_schema: TRANSLATE_SCHEMA,
  max_tokens: 120,
  temperature: 0.2,
  tag: 'tanach:translate',
};

export const TANACH_PRODUCERS: Record<TanachProducerId, Producer> = {
  events: {
    id: 'events',
    label: 'Narrative events',
    description: "A chapter's natural narrative units, each labelled and pinned to its first verse",
    kind: 'mark-instance',
    inputs: [{ source: 'chapter-verses' }],
    recipe: { extractor: eventsExtractor },
    // discovers: the extractor finds WHERE the units begin (verse anchors on
    // the tanach spine; 'segment' = verse, the spine's finest level).
    anchoring: { behavior: 'discovers', precision: 'segment', spine: 'tanach' },
    cardinality: 'many',
    scope: 'local',
    key_shape: 'mark', // nominal — templateKeyScheme owns the bytes (events:v2:{book}:{chapter})
    cacheVersion: '2',
    source: 'code',
  },
  note: {
    id: 'note',
    label: 'Section note',
    description: "A short bilingual p'shat note for one events section (a verse range)",
    kind: 'enrichment',
    inputs: [{ source: 'section-verses' }],
    recipe: { extractor: noteExtractor },
    // inherits: the note sits where its events section sits.
    anchoring: { behavior: 'inherits', precision: 'segment', spine: 'tanach', target: 'events' },
    cardinality: 'per-input',
    scope: 'local',
    key_shape: 'enrich', // nominal — template owns note:v1:{book}:{chapter}:{start}-{end}
    cacheVersion: '1',
    source: 'code',
  },
  overview: {
    id: 'overview',
    label: 'Perek overview',
    description: 'A short bilingual orienting overview of a whole chapter (title + summary)',
    kind: 'enrichment',
    inputs: [{ source: 'chapter-verses' }],
    recipe: { extractor: overviewExtractor },
    // inherits: the overview sits at the chapter the reader is on. Chapter-
    // scoped — one per chapter, no per-instance variation (the key template
    // ignores the instance; see run-ports.ts overview:v1:{book}:{chapter}).
    // 'unit' = the whole-chapter level (the analogue of a daf's whole-page).
    anchoring: { behavior: 'inherits', precision: 'unit', spine: 'tanach' },
    cardinality: 'one',
    scope: 'local',
    key_shape: 'enrich', // nominal — template owns overview:v1:{book}:{chapter}
    cacheVersion: '1',
    source: 'code',
  },
  'parsha-overview': {
    id: 'parsha-overview',
    label: 'Parsha overview',
    description: 'A bilingual whole-parsha synopsis, flow map, and landmarks',
    kind: 'enrichment',
    inputs: [{ source: 'parsha-verses' }],
    recipe: { extractor: parshaOverviewExtractor },
    anchoring: { behavior: 'aggregates', precision: 'division', spine: 'tanach' },
    cardinality: 'one',
    scope: 'local',
    key_shape: 'enrich',
    // v3: PARSHA_HEBREW_STYLE tightened to the talmud reader's literal
    //     convention (dense Hebrew-first Form A; Hebrew inside quote marks).
    // v4: the composition estimate is gone (the route now COUNTS the split off
    //     the anchored units), `kind` gains poetry + records, and unit titles
    //     are capped at 2-5 words so they fit the map's bands.
    cacheVersion: '4',
    passes: ['parsha-overview-shape'],
    source: 'code',
  },
  'parsha-section': {
    id: 'parsha-section',
    label: 'Parsha close reading',
    description: 'An in-depth bilingual close reading of one parsha flow unit',
    kind: 'enrichment',
    inputs: [{ source: 'parsha-section-verses' }],
    recipe: { extractor: parshaSectionExtractor },
    anchoring: { behavior: 'inherits', precision: 'segment', spine: 'tanach' },
    cardinality: 'per-input',
    scope: 'local',
    key_shape: 'enrich',
    // v2: the tightened PARSHA_HEBREW_STYLE (dense Hebrew-first prose).
    // v3: the model is given the Hebrew verses (it had only the English, and
    //     quoted the Hebrew from memory), and its quotations are checked.
    cacheVersion: '3',
    passes: ['parsha-section-shape', 'hebrew-quotes'],
    source: 'code',
  },
  'parsha-thread': {
    id: 'parsha-thread',
    label: 'Parsha study thread',
    description: 'A grounded deeper insight and ready-to-share dvar Torah for one parsha unit',
    kind: 'enrichment',
    inputs: [{ source: 'parsha-thread-material' }],
    recipe: { extractor: parshaThreadExtractor },
    anchoring: { behavior: 'inherits', precision: 'segment', spine: 'tanach' },
    cardinality: 'per-input',
    scope: 'local',
    key_shape: 'enrich',
    // v3: the tightened PARSHA_HEBREW_STYLE, so the whole drawer reads in
    // one voice.
    // v4: given the Hebrew verses, and its quotations are checked. v3 told
    //     readers of Exodus 1:14 "בחומר ובבנים" (with sons) for ובלבנים (bricks).
    cacheVersion: '4',
    passes: ['parsha-thread-sources', 'hebrew-quotes'],
    source: 'code',
  },
  'parsha-dvar': {
    id: 'parsha-dvar',
    label: 'Dvar Torah',
    description:
      'A one-minute and a full dvar Torah on a parsha, built on one real teaching from a named teacher',
    kind: 'enrichment',
    inputs: [{ source: 'parsha-dvar-material' }],
    recipe: { extractor: parshaDvarExtractor },
    anchoring: { behavior: 'aggregates', precision: 'division', spine: 'tanach' },
    cardinality: 'per-input',
    scope: 'local',
    key_shape: 'enrich', // nominal — template owns parsha-dvar:v1:{parsha}_{kind}
    cacheVersion: '1',
    passes: ['dvar-source', 'hebrew-quotes'],
    source: 'code',
  },
  'haftarah-note': {
    id: 'haftarah-note',
    label: 'Haftarah note',
    description: 'What happens in the haftarah and why it is read with this parsha',
    kind: 'enrichment',
    inputs: [{ source: 'haftarah-material' }],
    recipe: { extractor: haftarahNoteExtractor },
    anchoring: { behavior: 'aggregates', precision: 'division', spine: 'tanach' },
    cardinality: 'per-input',
    scope: 'local',
    key_shape: 'enrich', // nominal — template owns haftarah-note:v1:{parsha}_{haftarah}
    cacheVersion: '1',
    passes: ['hebrew-quotes'],
    source: 'code',
  },
  geography: {
    id: 'geography',
    label: 'Perek geography',
    description:
      'The places a whole chapter names or is set in (the LLM names them; coords from the gazetteer)',
    kind: 'enrichment',
    inputs: [{ source: 'chapter-verses' }],
    recipe: { extractor: geographyExtractor },
    // Chapter-scoped like overview — one per chapter; the key template ignores
    // the instance (geography:v3:{book}:{chapter}).
    anchoring: { behavior: 'inherits', precision: 'unit', spine: 'tanach' },
    cardinality: 'one',
    scope: 'local',
    key_shape: 'enrich', // nominal — template owns geography:v3:{book}:{chapter}
    // v2: the prompt now spells out that a gentilic (Jebusites) and a personal
    // name spelled like a place (Havilah in Genesis 10) are NOT places. The
    // already-cached chapters carry those mistakes, and there are only a few
    // dozen of them, so they are worth regenerating.
    cacheVersion: '2',
    source: 'code',
  },
  tidbit: {
    id: 'tidbit',
    label: 'Perek tidbit',
    description: 'ONE curated "did you notice…" for a whole chapter (the against-the-grain read)',
    kind: 'enrichment',
    inputs: [{ source: 'chapter-verses' }],
    recipe: { extractor: tidbitExtractor },
    // Chapter-scoped like overview/geography — one per chapter; the key template
    // ignores the instance (tidbit:v2:{book}:{chapter}).
    anchoring: { behavior: 'inherits', precision: 'unit', spine: 'tanach' },
    cardinality: 'one',
    scope: 'local',
    key_shape: 'enrich', // nominal — template owns tidbit:v2:{book}:{chapter}
    cacheVersion: '2',
    source: 'code',
  },
  archaeology: {
    id: 'archaeology',
    label: 'Archaeology & history',
    description:
      'How the real finds linked to a chapter help a reader picture it, grounded in the curated catalog',
    kind: 'enrichment',
    inputs: [{ source: 'chapter-verses' }, { source: 'archaeology-catalog' }],
    recipe: { extractor: archaeologyExtractor },
    anchoring: { behavior: 'inherits', precision: 'unit', spine: 'tanach' },
    cardinality: 'one',
    scope: 'local',
    key_shape: 'enrich', // nominal — template owns archaeology:v3:{book}:{chapter}
    cacheVersion: '3',
    passes: ['archaeology-grounding'],
    source: 'code',
  },
  synthesis: {
    id: 'synthesis',
    label: 'Commentary synthesis',
    description: 'A balanced overview of how the classic commentators read one verse',
    kind: 'enrichment',
    inputs: [{ source: 'verse-text' }, { source: 'commentaries' }],
    recipe: { extractor: synthesisExtractor },
    // inherits: per-verse — the verse IS the input instance (no parent mark;
    // the tanach spine addresses verses directly).
    anchoring: { behavior: 'inherits', precision: 'segment', spine: 'tanach' },
    cardinality: 'per-input',
    scope: 'local',
    key_shape: 'enrich', // nominal — template owns synthesis:v1:{book}:{chapter}:{verse}
    cacheVersion: '1',
    source: 'code',
  },
  'midrash-synthesis': {
    id: 'midrash-synthesis',
    label: 'Midrash synthesis',
    description: 'A thematic overview of the midrashim on one verse',
    kind: 'enrichment',
    inputs: [{ source: 'verse-text' }, { source: 'midrash-passages' }],
    recipe: { extractor: midrashSynthExtractor },
    anchoring: { behavior: 'inherits', precision: 'segment', spine: 'tanach' },
    cardinality: 'per-input',
    scope: 'local',
    key_shape: 'enrich', // nominal — template owns midrash-synth:v1:{book}:{chapter}:{verse}
    cacheVersion: '1',
    source: 'code',
  },
  'gemara-question': {
    id: 'gemara-question',
    label: 'Talmud: why this verse',
    description: 'The question a source addresses and how it uses the verse',
    kind: 'enrichment',
    inputs: [
      { source: 'verse-text' },
      { source: 'gemara-question-sources' },
      { source: 'talmud-verse-context' },
    ],
    recipe: {
      extractor: {
        kind: 'llm',
        system_prompt: sourceQuestionSystem('Talmud'),
        user_prompt_template: SOURCE_QUESTION_USER,
        output_schema: SOURCE_QUESTION_SCHEMA,
        max_tokens: 2400,
        temperature: 0.2,
        tag: 'tanach:gemara-question',
      },
    },
    anchoring: { behavior: 'inherits', precision: 'segment', spine: 'tanach' },
    cardinality: 'per-input',
    scope: 'local',
    key_shape: 'enrich',
    cacheVersion: '4',
    passes: ['reader-facing'],
    source: 'code',
  },
  'midrash-question': {
    id: 'midrash-question',
    label: 'Midrash: why this verse',
    description: 'The question a source addresses and how it uses the verse',
    kind: 'enrichment',
    inputs: [
      { source: 'verse-text' },
      { source: 'midrash-question-sources' },
      { source: 'talmud-verse-context' },
    ],
    recipe: {
      extractor: {
        kind: 'llm',
        system_prompt: sourceQuestionSystem('Midrash'),
        user_prompt_template: SOURCE_QUESTION_USER,
        output_schema: SOURCE_QUESTION_SCHEMA,
        max_tokens: 2400,
        temperature: 0.2,
        tag: 'tanach:midrash-question',
      },
    },
    anchoring: { behavior: 'inherits', precision: 'segment', spine: 'tanach' },
    cardinality: 'per-input',
    scope: 'local',
    key_shape: 'enrich',
    cacheVersion: '4',
    passes: ['reader-facing'],
    source: 'code',
  },
  translate: {
    id: 'translate',
    label: 'Selection translation',
    description: 'An in-context English gloss for a selected Hebrew word or phrase',
    kind: 'enrichment',
    inputs: [{ source: 'selection' }],
    recipe: { extractor: translateExtractor },
    // The gloss isn't pinned to a spine position — it's keyed by the
    // normalized selection text, shared across every place it appears.
    anchoring: { behavior: 'inherits' },
    cardinality: 'per-input',
    scope: 'global',
    key_shape: 'enrich', // nominal — and NOT template-keyed at all: the live
    // cache is translate:v1:{norm}, a raw string with a 30-day TTL, kept on
    // bespoke plumbing (see producers/translate.ts).
    cacheVersion: '1',
    source: 'code',
  },
};

// ---------------------------------------------------------------------------
// Run-def projections — the minimal structural views runProducer consumes
// (MarkRunDef / EnrichmentRunDef), extended with the tanach call knobs the
// LLM ports read. Projected from the Producer objects above so the registry
// shape stays the single source of truth.
// ---------------------------------------------------------------------------

export interface TanachMarkDef extends MarkRunDef {
  extractor: TanachLLMExtractor;
}

export interface TanachEnrichmentDef extends EnrichmentRunDef {
  output_schema: unknown;
  max_tokens: number;
  temperature: number;
  tag: string;
}

function sourceDeps(p: Producer): string[] {
  return p.inputs.flatMap((i) => ('source' in i ? [i.source] : []));
}

/** EVERY input that is a build dependency, as a dependency id: a source name, or
 *  the producer it consumes. Unlike sourceDeps this keeps `{ producer }` inputs,
 *  so a producer→producer dependency becomes a real DAG edge (and flips
 *  isExpandable) instead of being silently dropped — the id resolves to a
 *  producer node when it matches a registry id, else a source leaf. `{ spine }`
 *  inputs are the addressing space, not a built input, so they are not edges. */
export function inputDeps(p: Pick<Producer, 'inputs'>): string[] {
  return p.inputs.flatMap((i) =>
    'source' in i ? [i.source] : 'producer' in i ? [i.producer] : [],
  );
}

/**
 * Project the registry into the minimal `ProducerDef[]` the core run-tree
 * derivation (`@corpus/core/telemetry/runtree` buildRunTree / isExpandable)
 * consumes: id + label + producerKind + the dependency ids (ALL inputs, via
 * inputDeps). Every tanach producer's inputs are SOURCES today (none consumes
 * another producer), so `isExpandable` derives `false` for all of them — the
 * inspector's lack of a DAG drill-down is a property of THIS registry, not a
 * hard-coded flag. The day a tanach producer takes another producer as input,
 * inputDeps surfaces that edge and it flips on its own.
 */
export function tanachProducerDefs(): ProducerDef[] {
  return Object.values(TANACH_PRODUCERS).map((p) => ({
    id: p.id,
    label: p.label,
    dependencies: inputDeps(p),
    producerKind: p.kind.startsWith('mark') ? 'mark' : 'enrichment',
  }));
}

export function markRunDefOf(id: 'events'): TanachMarkDef {
  const p = TANACH_PRODUCERS[id];
  return {
    id: p.id,
    cache_version: p.cacheVersion,
    dependencies: sourceDeps(p),
    extractor: p.recipe.extractor as TanachLLMExtractor,
  };
}

export function enrichRunDefOf(
  id:
    | 'note'
    | 'overview'
    | 'parsha-overview'
    | 'parsha-section'
    | 'parsha-thread'
    | 'parsha-dvar'
    | 'haftarah-note'
    | 'geography'
    | 'tidbit'
    | 'archaeology'
    | 'synthesis'
    | 'gemara-question'
    | 'midrash-question'
    | 'midrash-synthesis',
): TanachEnrichmentDef {
  const p = TANACH_PRODUCERS[id];
  const ext = p.recipe.extractor as TanachLLMExtractor;
  return {
    id: p.id,
    cache_version: p.cacheVersion,
    // EnrichmentRunDef requires the feeding mark's id. note genuinely targets
    // the events mark; the per-verse producers have no parent mark (the spine
    // addresses verses directly), so 'verse' is a nominal stand-in — nothing
    // resolves it (no {mark:...} deps, and sectionRange is null for tanach).
    mark: p.anchoring.target ?? 'verse',
    dependencies: sourceDeps(p),
    system_prompt: ext.system_prompt,
    user_prompt_template: ext.user_prompt_template,
    output_schema: ext.output_schema,
    max_tokens: ext.max_tokens,
    temperature: ext.temperature,
    tag: ext.tag,
    passes: p.passes,
  };
}
