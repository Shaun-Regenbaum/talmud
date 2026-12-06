# Person card component sandbox

Open http://127.0.0.1:50958/?lang=en. Start with `pnpm --filter talmud exec vite --config vite.person-sandbox.config.ts` from the worktree root.

Preview only. The user explicitly approved invented people, relationships and travel for these scenarios. Demo data is labelled and never written to production. Place coordinates are real; visits are fictional.

The card uses the actual RabbiInteractions component with an optional evidence slot. Expanding a person shows relationship types and a nested Checked passages disclosure. There is no separate checked-connections display mode. Shared SourceCard components render the individual evidence records. Optional component props leave existing production callers unchanged.

Era is a compact range above biography. Biography supports missing, credit exhausted, loading and error states. Retry is an inline accessible icon. Controls support 0–30 partners, relationship counts/types, long names, unresolved identities, 0–5 places, and widths/language/theme.

RabbiTrajectoryMap has optional journey controls: whole journey, selected place, and linked stop buttons. Unknown order keeps numbered points but suppresses connecting lines, including in the expanded GeoMap. The journey controls are enabled only in this sandbox. Lines represent saved order, not actual roads. Original generation prompts and cached records were not changed.

Current production geography comes from a global generated biography of places with a generated life-order index. A separate per-page process looks for supporting text and infers the current location. A fixed gazetteer supplies coordinates. Older records fall back to insertion order; mixed-region maps normally frame the busier region. Better source-backed stop records and identity checks are a separate improvement project.

Validation: sandbox typecheck/build, 37 existing interaction/geography tests, and browser checks for nested evidence, tiny retry, credit state, dense era, 20 partners, map selection, unknown order without routes in both map views, and 320px layout.

Latest preview: retry uses the same 13px text size; checked evidence uses compact rows. The journey button rows and below-map detail card are removed. Selecting a numbered map marker updates a neutral annotation inside the map, including in expanded view. Unknown order still suppresses connecting lines. Browser checks cover selection, annotation, retry size and 320px layout.
