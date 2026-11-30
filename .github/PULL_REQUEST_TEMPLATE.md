## What changed and why

<!-- One or two paragraphs. Say what a reader or an API caller will notice. Link the issue if there is one. -->

## How you checked it

<!-- Tick what you ran. Paste output only when something is surprising. -->

- [ ] `pnpm lint`
- [ ] `pnpm typecheck`
- [ ] `pnpm test`
- [ ] `pnpm build`
- [ ] Added an entry to `packages/talmud/src/lib/changelog.ts` (CI refuses changes to app code without one)
- [ ] Looked at it in the browser (attach a screenshot for anything visible)

## Things a reviewer should know

<!-- Delete the lines that do not apply. -->

- Cache keys or producer recipes touched: <!-- none, or which ones. A changed key or recipe cold-misses every cached page, so say why it is worth it. -->
- Generated content or data files touched: <!-- none, or what was regenerated and from which source. -->
- Written with AI help: <!-- no, or which tool did what, and what you checked yourself. See docs/contributing-with-ai.md. -->
