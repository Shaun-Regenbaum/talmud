# Review on staging before releasing

Open pull requests against `staging`, the default branch. A pull request can merge once its `check` job passes. Each merge runs the Release workflow. It tests the commit and records the result on that commit so production branch protection can read it. When the checks pass, it deploys both readers and the component library to staging:

- https://staging.talmud.dev
- https://staging.tanach.dev
- https://staging.talmud.dev/components/

The workflow then waits for Shaun to approve its **Production** job in GitHub Actions. Approval moves `master` to that exact commit and deploys both production readers. The production branch keeps its existing name, `master`.

## Which run to approve

Approve the newest run. If another merge reaches staging before a run starts deploying, the older run stops and skips its Production job. If staging moves while a run is already waiting for approval, the newer run cancels it once its own staging deploy passes. Until then the older run still asks, but it refuses to promote when approved. Production deployments run one at a time. A failed deployment can be retried from the same run.

## Staging uses real saved content

The staging readers have their own KV namespaces and their own billing database. When staging has no copy of a key, a private service reads the saved production value. That service has no public address and no write route. Staging's edits and deletions stay in staging, and each one expires within a day. After that, staging shows production's value again. Saved content changes as production warms new pages. It is not a frozen snapshot.

The private service is the only staging Worker bound to production storage. Once `master` contains it, a change to it deploys only after Production approval. Until then, staging keeps running the approved version.

Staging generates like production, with lower limits. Word translation, questions, and pages production has not generated yet all work. Talmud staging has its own generator Worker (`talmud-gen-staging`, the `[env.staging]` section of `wrangler.generator.toml`) and its own queue (`enrichment-jobs-staging`). Both staging sites use their own OpenRouter key (vault `legacy/prod/talmud/openrouter-api-key-staging`), which is capped at 10 USD a week. Staging's daily limit is 20 USD and its hourly limit for typed questions is 5 USD. The talmud staging reader and generator hold three secrets: `OPENROUTER_API_KEY`, `TYPESAFE_API_KEY` and `CLOUDFLARE_ACCOUNT_ID`. Tanach staging holds `OPENROUTER_API_KEY` and sets the account ID as a plain setting, like tanach production. Staging has no scheduled warming and no email. What staging generates is saved in staging only, and expires within a day like any other staging write.

Billing starts from a copy of production's billing database taken when staging was created. It does not follow later production charges. The Analytics page on staging does not show that copy: like the rest of that page, its spend figures are read from production. `GET /api/billing?own=1` on staging reads staging's own records. The Study journeys tab works the same way: staging shows the live site's counts, because its own are mostly automated test visits. On staging the tab has a link to switch to staging's own counts, and `GET /api/usage/study?own=1` reads them directly. Use that to check a new counter before release.

Staging tells search engines not to index it (`robots.txt` and `X-Robots-Tag: noindex`).

## What the approval does and does not protect

The Production environment requires Shaun's approval, and administrators cannot skip it. `master` requires the `check` job and a `staging-approved` status, and administrators cannot skip those either. Only the approved Production job writes `staging-approved` and moves `master`. It pushes with a write key for this repository only, stored as a Production environment secret. GitHub does not let a workflow's own token move a branch past a change to workflow files, so the key is needed.

This keeps releases in order. It is not a security wall. The Cloudflare token is a repository secret, a Cloudflare token cannot be limited to one Worker, and anyone with push access or the local Cloudflare login can still deploy directly.

`pnpm ship` still works as a fallback for when the workflow is broken. It deploys only a clean tree whose content matches `origin/master`, so in normal use it ships what was already approved. `SHIP_FORCE=1` overrides that check for a deliberate emergency deploy.

`/api/release` reports the environment and commit. The workflow checks both staging apps before asking for approval and again before promotion.

## Refreshing staging billing

Export `corpus-billing`, import it into a new staging database, then update only the staging bindings. Never import a staging copy into production. Cache keys and producer recipes do not change.
