/**
 * Sidebar card RECIPES — the declarative shape of each recipe-driven card,
 * shared between the worker (attached to its mark definition, exposed via
 * /api/marks) and the client (rendered by SidebarCardFromHint via CARD_DEFS).
 *
 * This module is PURE DATA + types — no client (Solid/i18n) or worker imports —
 * so it can live in src/lib and be the single source of a card's structure. The
 * non-serializable parts (special-block components, instance adapters) stay in
 * the client; the recipe references blocks by name and labels by catalog key
 * string. `kind` and `labelKey` are plain strings here (the client narrows them
 * to its SidebarKind / CatalogKey on use; a client test guards that labelKeys
 * resolve).
 */

/** One section of a card, top → bottom. */
export type SectionSpec =
  /** Small chips from instance fields (e.g. an aggadata theme). `drop` hides
   *  specific values (e.g. a retired 'biography' theme that may linger in old
   *  cached extractions). */
  | { type: 'tags'; fields: string[]; drop?: string[] }
  /** A paragraph of an instance field, rabbi-linked + Hebraized (e.g. a summary).
   *  `untilSynthesis` makes it a placeholder: shown only until the synthesis
   *  section resolves, then replaced by it (the instant field fills the slot
   *  while the richer paragraph computes). */
  | { type: 'prose'; field: string; untilSynthesis?: boolean }
  /** The synthesis card for the recipe's mark; feeds the shared `deps`. */
  | { type: 'synthesis' }
  /** A labeled prose box rendering one dependent enrichment's `textField`.
   *  Collapsed by default (the "dig deeper" layer under the synthesis); set
   *  `defaultOpen` to lead with it expanded. `labelKey` is a client catalog key. */
  | { type: 'explainer'; dep: string; textField: string; labelKey: string; defaultOpen?: boolean }
  /** The follow-up Q&A affordance. */
  | { type: 'qa' }
  /** A genuinely-custom block, looked up by name in the card's `specialBlocks`.
   *  `deps` declares the dependent leaf ids it reads from the shared deps bag —
   *  so even a custom block has *declared inputs* (shown in the Recipe panel,
   *  and the first is what its inspect 'i' opens). */
  | { type: 'special'; block: string; deps?: string[] };

export interface SidebarRecipe {
  /** The sidebar card kind (a client SidebarKind value as a string). */
  kind: string;
  markId: string;
  /** Instance field for the card heading. Omit to suppress the Panel heading
   *  entirely — a card whose header is genuinely custom (e.g. pasuk's fetched
   *  Hebrew verse ref) renders it from a `special` section instead. */
  titleField?: string;
  titleHeField?: string;
  titleLang?: 'en' | 'he';
  flip?: 'name' | 'rabbi';
  sections: SectionSpec[];
}

export const AGGADATA_RECIPE: SidebarRecipe = {
  kind: 'aggadata',
  markId: 'aggadata',
  titleField: 'title',
  titleHeField: 'titleHe',
  sections: [
    // Theme tag retired for now — the taxonomy isn't comprehensive enough to be
    // worth showing. `theme` is still extracted (latent); restore a
    // `{ type: 'tags', fields: ['theme'] }` section here to bring it back.
    { type: 'prose', field: 'summary', untilSynthesis: true },
    { type: 'synthesis' },
    {
      type: 'explainer',
      dep: 'aggadata.background',
      textField: 'background',
      labelKey: 'aggadata.background',
    },
    {
      type: 'explainer',
      dep: 'aggadata.interpretation',
      textField: 'interpretation',
      labelKey: 'aggadata.interpretation',
    },
    { type: 'special', block: 'aggadata-parallels', deps: ['aggadata.parallels'] },
    { type: 'qa' },
  ],
};

export const YERUSHALMI_RECIPE: SidebarRecipe = {
  kind: 'yerushalmi',
  markId: 'yerushalmi',
  // Title is the parallel's ref (English / Hebrew "תלמוד ירושלמי …"). The diff
  // block leads with the substantive Bavli↔Yerushalmi differences (the card's
  // whole reason to exist); the parallel block then shows the actual Jerusalem
  // Talmud passage, collapsed. No synthesis — for this mark the `differences`
  // field IS the prose, so a synthesis paragraph only restated it.
  titleField: 'yerushalmiRef',
  titleHeField: 'yerushalmiRefHe',
  sections: [
    { type: 'special', block: 'yerushalmi-diff' },
    { type: 'special', block: 'yerushalmi-parallel' },
  ],
};

export const PASUK_RECIPE: SidebarRecipe = {
  kind: 'pesuk',
  markId: 'pesukim',
  // No titleField — the verse special block renders the fetched Hebrew ref.
  sections: [
    { type: 'special', block: 'pasuk-verse' },
    { type: 'synthesis' },
    {
      type: 'explainer',
      dep: 'pesukim.tanach-context',
      textField: 'context',
      labelKey: 'pasuk.tanachContext',
    },
    {
      type: 'explainer',
      dep: 'pesukim.why-here',
      textField: 'why_here',
      labelKey: 'pasuk.whyHere',
    },
    {
      type: 'explainer',
      dep: 'pesukim.mechanism',
      textField: 'mechanism',
      labelKey: 'pasuk.mechanism',
    },
    { type: 'explainer', dep: 'pesukim.landing', textField: 'landing', labelKey: 'pasuk.landing' },
    { type: 'qa' },
  ],
};

export const HALACHA_RECIPE: SidebarRecipe = {
  kind: 'halacha',
  markId: 'halacha',
  titleField: 'topic',
  titleHeField: 'topicHe',
  sections: [
    { type: 'synthesis' },
    // Codification renders as a plain list of the codes Sefaria links to this
    // topic's daf lines, each with its own text (the Rema's printed gloss split
    // out under the Shulchan Aruch). The AI summary attaches to a row whose ref it
    // names; synthesis still weaves the rest.
    { type: 'special', block: 'halacha-codification', deps: ['halacha.codification'] },
    // One grounded dispute object (Mechaber/Rema, Sefarad/Ashkenaz, poskim),
    // shown only when present; the practical consequence + positions.
    { type: 'special', block: 'halacha-dispute', deps: ['halacha.dispute'] },
    { type: 'special', block: 'halacha-practical', deps: ['halacha.practical'] },
  ],
};

export const CHART_RECIPE: SidebarRecipe = {
  kind: 'chart',
  markId: 'chart',
  titleField: 'caption',
  titleHeField: 'captionHe',
  sections: [
    // The whole card IS the table — a custom block that renders the instance's
    // own {headers, rows, notes} as an RTL Hebrew comparison grid (reusing the
    // dafyomi ChartTable renderer). No enrichment deps.
    { type: 'special', block: 'chart-table' },
  ],
};

export const RISHONIM_RECIPE: SidebarRecipe = {
  kind: 'rishonim',
  markId: 'rishonim',
  // No titleField — the header block renders the computed "on segment N" title.
  sections: [
    { type: 'special', block: 'rishonim-header' },
    { type: 'synthesis' },
    { type: 'special', block: 'rishonim-sources' },
  ],
};

export const ARGUMENT_RECIPE: SidebarRecipe = {
  kind: 'argument',
  markId: 'argument',
  // Title is the section's English heading (the display instance supplies it).
  titleField: 'title',
  sections: [
    // The Hebrew section excerpt (RTL) — its own block, not the English `prose`
    // type, since it leads with the source text before the synthesis paragraph.
    { type: 'special', block: 'argument-excerpt' },
    { type: 'synthesis' },
    // Everything below the synthesis: the voice-dispute map, the dialectic /
    // narrative fallback, and the per-move cards. One block because they share
    // local state (the highlighted move, the section-typing gate) and read both
    // the `argument.voices` leaf and the `argument-move` anchors.
    { type: 'special', block: 'argument-detail', deps: ['argument.voices'] },
  ],
};

export const ARGUMENT_OVERVIEW_RECIPE: SidebarRecipe = {
  kind: 'argument-overview',
  markId: 'argument-overview',
  // The display instance supplies the localized "Overview" heading as `title`.
  titleField: 'title',
  sections: [
    { type: 'synthesis' },
    // The whole-daf maps region: one flow-graph per sugya (from the flow leaf's
    // connections), cross-page continuation captions, drill-into per-section
    // voices, the unified cross-reference links, and the hand-off button.
    { type: 'special', block: 'argument-overview-maps', deps: ['argument-overview.flow'] },
  ],
};

/** The same overview opened from a section's Argument icon in the margin: the
 *  map comes first, with the focused section's summary right under it. The
 *  whole-daf summary stays behind the Overview button. */
export const ARGUMENT_OVERVIEW_MAP_FIRST_RECIPE: SidebarRecipe = {
  ...ARGUMENT_OVERVIEW_RECIPE,
  sections: ARGUMENT_OVERVIEW_RECIPE.sections.filter((s) => s.type !== 'synthesis'),
};

// Whole-daf essay cards (the chip-in-header pieces). Each is just a header +
// the synthesis — the essay body renders through the per-mark renderer seam
// (registerMarkRenderer), not deps — so the recipe is a single synthesis
// section. The display instance supplies the localized heading; the synthesis
// mark_input stays the old empty `{fields:{}}` (an explicit synthInstance in
// CARD_DEFS) so the warmed whole-daf caches still hit.
export const TIDBIT_RECIPE: SidebarRecipe = {
  kind: 'tidbit',
  markId: 'tidbit',
  titleField: 'title',
  sections: [{ type: 'synthesis' }],
};

// Whole-daf Questions: a header, then one special block that lists the ready
// questions (answers carry their own cited sources) and the ask-your-own box.
export const QUESTIONS_RECIPE: SidebarRecipe = {
  kind: 'questions',
  markId: 'questions',
  titleField: 'title',
  sections: [{ type: 'special', block: 'questions-panel' }],
};

export const BIYUN_RECIPE: SidebarRecipe = {
  kind: 'biyun',
  markId: 'biyun',
  titleField: 'title',
  sections: [{ type: 'synthesis' }],
};

// Whole-daf background: the synthesis, then the grouped key-terms/concepts
// (legal concepts / realia / persons / assumed-prior) from the
// daf-background.concepts leaf — a single special block, plus an empty state.
export const DAF_BACKGROUND_RECIPE: SidebarRecipe = {
  kind: 'daf-background',
  markId: 'daf-background',
  titleField: 'title',
  sections: [
    { type: 'synthesis' },
    { type: 'special', block: 'daf-background-groups', deps: ['daf-background.concepts'] },
  ],
};

// Whole-daf geography: the two region cards (Eretz Yisrael + Bavel) drawn from
// the computed `geography` mark's own instance body (the DafGeoModel assembled
// server-side from the rabbi + places marks and cached rabbi.geography). No
// synthesis, no enrichment deps — like the chart card, the whole card IS the
// custom block rendering the mark instance.
export const GEOGRAPHY_RECIPE: SidebarRecipe = {
  kind: 'geography',
  markId: 'geography',
  titleField: 'title',
  sections: [{ type: 'special', block: 'geography-map' }],
};

export const RABBI_RECIPE: SidebarRecipe = {
  kind: 'rabbi',
  markId: 'rabbi',
  titleField: 'name',
  titleHeField: 'nameHe',
  flip: 'rabbi',
  sections: [
    { type: 'special', block: 'rabbi-meta', deps: ['rabbi.identity'] },
    { type: 'synthesis' },
    {
      type: 'special',
      block: 'rabbi-lineage',
      // rabbi.identity carries the slug: the block shows the text-built Interactions list when the study has one for
      // this sage, and a "still being worked out" note otherwise. The old relationships tree is no longer fetched.
      deps: ['rabbi.identity'],
    },
    {
      type: 'special',
      block: 'rabbi-geography',
      deps: ['rabbi.geography', 'rabbi.geography.evidence', 'rabbi.location'],
    },
    // "Across the Talmud" — accumulated reverse-index. Lazily fetched by slug
    // (rabbi.identity), so it only needs that dep; nothing per-daf to resolve.
    { type: 'special', block: 'rabbi-observations', deps: ['rabbi.identity'] },
  ],
};
