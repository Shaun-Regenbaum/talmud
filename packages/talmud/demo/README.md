# Single-shiur demo

This separate static site serves demo.talmud.dev. It imports the production Solid DafRenderer directly. It has no database, secrets, model calls, or production Worker bindings. The main readers are unchanged.

Build: `pnpm --filter talmud exec vite build --config vite.demo.config.ts`.
Preview: `pnpm --filter talmud exec vite preview --config vite.demo.config.ts`.
The dedicated workflow deploys staging changes to the demo Worker only.

## Data and attribution

The recording is Rabbi Shmuel Silber’s **Amud Yomi: Berachos 33a-part1**, dated February 2, 2025. The audio streams from its original publisher at https://media.rabbisilber.com/audio/16235.mp3. Original page: https://rabbisilber.com/content/amud-yomi-berachos-33a-part1. No recording is stored in this repository.

The 17m07.62s recording was transcribed and split into 279 source-tracking clauses. Timing is approximate cross-transcript alignment, not manually checked. English paraphrases can move the Hebrew highlight. Unsupported speech and timing gaps clear it. One known Rashi-reading cue at approximately 8:58 is withheld because the original tracking incorrectly pointed to Gemara rather than the commentary.

The three daf captures came from `https://talmud.dev/api/daf/Berakhot/{32b,33a,33b}?source=sefaria` on December 3, 2026. They use Sefaria edition segment indices, not HebrewBooks coordinates. Text edition licenses remain in force: the William Davidson main text is CC-BY-NC; commentary editions retain their respective licenses. The six chapters were selected from actual topic/source transitions in the transcript; their times are approximate. Caption text is the uncorrected transcript, not an authoritative edition.

Exact transcription and tracking provenance: https://library.prophex.net/analyses/reactions/full-shiur-clause-tracking?revision=1 (private research archive). The public payload deliberately omits request logs, credentials, local paths and account metadata.
