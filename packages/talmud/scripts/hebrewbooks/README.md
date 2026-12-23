# Saving HebrewBooks pages from outside Cloudflare

HebrewBooks answers Cloudflare Workers with 403 Forbidden, so the Worker can
only serve HebrewBooks pages it already has in KV. When a page has to be read
again (a new cache key after a fix to how pages are read, as for Shekalim's
commentaries), fetch it from a machine HebrewBooks still answers:

1. `node scripts/hebrewbooks/to-kv.mjs <out.json> <Tractate> [page ...]`
   (run from `packages/talmud`). It reads each page with the Worker's own code
   and writes it under the Worker's own cache key.
2. Upload the file to the CACHE namespace of staging and of production:
   `npx wrangler kv bulk put <out.json> --namespace-id <CACHE id from wrangler.toml> --remote`,
   with `CLOUDFLARE_ACCOUNT_ID` set to the PropheX account.

A saved page replaces any failure the Worker had saved for it.
