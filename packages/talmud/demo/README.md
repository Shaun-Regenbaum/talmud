# Single-shiur reader demo

The demo mounts the actual `DafViewer`: its production default text edition, typography, marks, source controls, maps and enrichment sidebar. The player uses shared reader Button/Pill components and tokens. Speech highlights are a separate class; they do not replace normal marks or underline layers. No parallel reconstructed daf or captured page snapshots remain.

Build: `pnpm --filter talmud exec vite build --config vite.demo.config.ts`.
Deploy: the dedicated staging workflow builds and deploys only `talmud-shiur-demo` at demo.talmud.dev. Main production releases still require their existing approval.

## Saved-content boundary

The demo has no database, secrets, generation queue or model binding. The gateway forwards only allowlisted reader GETs for Berakhot 32a–34a, dropping client credentials and arbitrary query parameters. Saved mark and enrichment results come from the existing private `corpus-staging-source` service, which exposes only KV reads/listing. Canonical keys are derived internally from registered producer definitions; callers cannot submit raw cache keys. Only local-scope enrichment reads are allowed. No upstream POST is forwarded. Telemetry is acknowledged locally without storage.

The production `daf-view` route is deliberately NOT used: it can repair/evict section content and enqueue work. The demo assembles its own saved-only response from the read-only service. It preserves `complete:false`; the reader's explicit saved-only mode skips generation and background warming, and shows a calm missing-note message for cold content. Some features that require generation, global entity cards, or translation remain unavailable in the demo. No missing content is fabricated.

## Audio, highlights and chapters

Rabbi Shmuel Silber’s **Amud Yomi: Berachos 33a-part1**, February 2, 2025, streams from the original publisher: https://media.rabbisilber.com/audio/16235.mp3. Source page: https://rabbisilber.com/content/amud-yomi-berachos-33a-part1. No recording is committed.

The 17m07.62s recording has 279 precomputed clauses. Timing is approximate. English paraphrases move the highlight. Unsupported speech and gaps clear it. The source candidate is matched against complete words in the real printed daf; only a unique exact normalized match is highlighted. No cross-edition segment index is guessed. A Rashi-reading cue near 8:58 is withheld because the source tracking incorrectly pointed to Gemara.

The six generated chapters reflect actual topic transitions. The seek slider supports pointer/touch, arrows, Home and End. Source markers and chapters seek immediately. Normal reader navigation pauses following; seeking in audio resumes it. The transcript and source matches remain unreviewed.

Research provenance: https://library.prophex.net/analyses/reactions/full-shiur-clause-tracking?revision=1. Public payload excludes account metadata, request logs, credentials and local paths. Text and audio retain their publishers’ rights.
