/**
 * Curated OpenAPI 3.1 description of the Talmud app's HTTP API, consumed by the
 * code-mode MCP server (src/worker/mcp.ts). The MCP `search` tool queries this
 * spec to discover endpoints; the `execute` tool calls them through a host-side
 * `request({ method, path, query, body })` bridge.
 *
 * Scope is the routes that go into building a daf page — text, context, the
 * marks/enrichments that produce anchors, plus rabbi data and debug telemetry.
 * The `execute` bridge can reach ANY `/api/*` route even if it isn't documented
 * here; this spec just drives discovery.
 *
 * Keep descriptions tight: every byte is read by the model. When you add or
 * rename an `/api/*` route worth surfacing, add it here too.
 */

import { MCP_EXECUTE_TIMEOUT_MS } from './mcp-limits';

const tractate = {
  name: 'tractate',
  in: 'path',
  required: true,
  schema: { type: 'string' },
  description: 'Tractate name, capitalized (e.g. "Berakhot", "Pesachim").',
} as const;

const page = {
  name: 'page',
  in: 'path',
  required: true,
  schema: { type: 'string' },
  description: 'Daf + amud, e.g. "2a", "2b", "14a".',
} as const;

const refresh = {
  name: 'refresh',
  in: 'query',
  required: false,
  schema: { type: 'string', enum: ['1'] },
  description: 'Pass "1" to bypass the KV cache and refetch from source.',
} as const;

const slug = {
  name: 'slug',
  in: 'path',
  required: true,
  schema: { type: 'string' },
  description:
    'Rabbi slug (kebab-case canonical id, e.g. "rabbi-akiva"). Use /api/sages-index to discover slugs.',
} as const;

export const TALMUD_OPENAPI: Record<string, unknown> = {
  openapi: '3.1.0',
  info: {
    title: 'Talmud Study App API',
    version: '1.0.0',
    description: [
      'Read + debug the data behind talmud.dev.',
      '',
      'HOW A DAF PAGE IS BUILT (so you can reproduce/debug it):',
      '1. GET /api/daf/{tractate}/{page} returns the segmented text:',
      '   mainText {hebrew,english}, rashi, tosafot, and parallel',
      '   mainSegmentsHe[] / mainSegmentsEn[] arrays (segment index = anchor coord).',
      '2. MARKS are structural extractors that run over that text and return',
      '   anchored instances: { instances: [{ excerpt, fields, ... }] }. The',
      '   `excerpt` strings ARE the anchors highlighted on the page. There is no',
      '   separate anchors endpoint. Mark ids include: rabbi, argument,',
      '   argument-move, halacha, aggadata, yerushalmi, pesukim, places,',
      '   rishonim, rabbi.observations. List them with GET /api/marks.',
      '3. ENRICHMENTS are LLM passes that run ON a mark instance to produce the',
      '   synthesized cards (e.g. explain an argument-move). List them with',
      '   GET /api/enrichments.',
      '',
      'READING A DAF — START HERE: GET /api/daf-view/{t}/{p}?generate=1 returns',
      'EVERY cached piece in one response. `complete: true` means you have it',
      'all. `complete: false` means the daf is COLD (not generated yet): the',
      'response still holds whatever exists, `cold` lists the missing producers,',
      'and generate=1 has already STARTED generation (single-flighted;',
      '`generating` says whether a run is in flight). A whole daf takes about',
      '`etaMinutes` (~8 min); pieces land progressively.',
      '',
      'PESUKIM SHORTCUT: for "what is this pasuk doing here" questions use',
      'GET /api/pesukim/{t}/{p}?generate=1 — every verse the daf quotes with',
      'Hebrew + English, how the gemara cites it, why it is brought, its Tanach',
      'context, the exegetical move, and a synthesis, in one call. Same honesty',
      'envelope as daf-view.',
      '',
      'COLD DAF RULE — BE HONEST, DO NOT WAIT: return what you have NOW and tell',
      'the user plainly that the rest is being generated and to ask again in a',
      'few minutes. Give them `readerUrl` (the human page, fills in live) and',
      're-read `checkUrl` (the same daf-view URL) on their next request. Never',
      'busy-poll a whole daf inside one execute call: the sandbox stops your code',
      `after ${Math.round(MCP_EXECUTE_TIMEOUT_MS / 1000)} s and the user gets a timeout instead of an answer. If the`,
      'response says `paused: true` / `aiUnavailable: true`, generation is refused',
      'right now (`reason`: out of credits, budget cap, provider down) — say so;',
      'cached pieces still serve.',
      '',
      'RUNNING ONE PIECE (the engine): POST /api/run is the per-piece entry',
      'point. It is ASYNCHRONOUS:',
      '  - On a cache hit it returns 200 { status: "ok", result }.',
      '  - Otherwise it returns 202 { status: "pending", runId, cacheKey,',
      '    checkUrl, retryAfterSeconds, etaSeconds }; poll',
      '    GET /api/run-status/{runId}?k={cacheKey} (= checkUrl) until you get',
      '    200 { status: "ok", result }. One cold piece takes ~20-120 s, so',
      '    polling ONE piece inside execute is fine: sleep retryAfterSeconds',
      '    between polls, stop well before the sandbox limit, and if it is still',
      '    pending hand back checkUrl and say so — the result is cached once it',
      '    lands, so the next call is instant.',
      'In code mode you can chain: run a mark, take an instance from',
      'result.parsed.instances, then run an enrichment with enrichment_id +',
      'mark_input = that instance, polling each time.',
      '',
      'AI-PAUSED: when generation is paused (out of credits, budget cap, provider',
      'down), /api/run, /api/run-status and /api/daf-generate answer',
      '{ paused: true, aiUnavailable: true, reason } instead of generating.',
      'Cached reads always still serve.',
      '',
      'ACCESS: open and read-focused. You can read page data and run the',
      'registered marks/enrichments shown here. A few advanced run options are',
      'reserved and return an authorization error; stick to the documented fields.',
    ].join('\n'),
  },
  servers: [
    { url: 'https://talmud.dev', description: 'Production' },
    {
      url: 'https://talmud.shaunregenbaum.com',
      description:
        'Legacy hostname; still served (no redirect on /api or /mcp) for existing clients.',
    },
  ],
  paths: {
    '/api/health': {
      get: { summary: 'Liveness check.', responses: { '200': { description: '{ ok: true }' } } },
    },

    '/api/daf-layout/{tractate}/{page}': {
      get: {
        summary: "A daf's layout from the printed Vilna page, when one is saved.",
        description:
          'Returns { tractate, page, fingerprint, printed }: the print plan the reader draws the daf from ' +
          '(line breaks by word, spacer heights, type sizes) and the fingerprint of the daf ' +
          'text it was fitted to. Line layout made by TorahApp (credit and link in printed.credit). ' +
          '404 when the page has no printed layout.',
        parameters: [tractate, page],
        responses: {
          '200': { description: '{ tractate, page, fingerprint, printed }' },
          '404': { description: 'No printed layout for this page.' },
        },
      },
    },

    '/api/daf/{tractate}/{page}': {
      get: {
        summary: 'Full daf text: Gemara + Rashi + Tosafot, segmented (he/en).',
        description:
          'Returns mainText {hebrew,english}, rashi/tosafot {hebrew,english,pieces?}, ' +
          'parallel mainSegmentsHe[]/mainSegmentsEn[] (index = segment/anchor coord), ' +
          '_source ("hebrewbooks"|"sefaria"), _cache.',
        parameters: [
          tractate,
          page,
          {
            name: 'source',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['sefaria'] },
            description: 'Force Sefaria as the base text instead of the default HebrewBooks.',
          },
        ],
        responses: { '200': { description: 'TalmudPageData' } },
      },
    },

    '/api/daf-view/{tractate}/{page}': {
      get: {
        summary:
          'ONE-SHOT READ: every cached piece for a daf in a single response (+ honest progress when cold).',
        description:
          'The materialized daf view (edge-cached when complete). Returns { complete, status, generating, ' +
          'cached, total, cold, checkUrl, readerUrl, retryAfterSeconds?, etaMinutes?, hint?, pieces } — ' +
          'pieces keyed by producer id (whole-daf) or "producerId::instanceId" (per-instance), each ' +
          '{ producerId, kind, label, parsed, content?, deps_resolved? }. Prefer this over N /api/run ' +
          'calls. When complete is false: `cold` lists the missing producers, `generating` says whether a ' +
          'generation run is in flight, `hint` says what to do next, `checkUrl` is this same URL to re-read ' +
          'later, `readerUrl` is the human page (fills in live). Pass generate=1 to also START generation ' +
          'when pieces are missing (single-flighted; response then carries the /api/daf-generate envelope ' +
          'too: instanceId | paused + reason). Use lang to select the output language.',
        parameters: [
          tractate,
          page,
          {
            name: 'lang',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['he', 'fr', 'es', 'ru', 'it'] },
            description: 'Language of the notes. Defaults to English.',
          },
          {
            name: 'generate',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['1'] },
            description:
              'Start generation if pieces are missing (same single-flight + refusal rules as POST /api/daf-generate). Spends LLM budget on a cold daf.',
          },
        ],
        responses: {
          '200': {
            description:
              '{ complete, status: "complete"|"partial", generating, cached, total, cold, checkUrl, readerUrl, retryAfterSeconds?, etaMinutes?, hint?, pieces, paused?, aiUnavailable?, reason? }',
          },
          '404': { description: 'generate=1 on a daf that does not exist.' },
        },
      },
    },

    '/api/daf-generate/{tractate}/{page}': {
      post: {
        summary: 'Trigger cold-daf generation (single-flighted parallel Workflow).',
        description:
          'Starts ONE per-daf generation Workflow (concurrent callers coalesce via a 15-min sentinel); ' +
          're-read /api/daf-view (= checkUrl) to watch pieces land. Returns { generating: true, instanceId, ' +
          'checkUrl, readerUrl, retryAfterSeconds, etaMinutes } (already: true when joining an in-flight ' +
          'run) — or, when generation is refused, { generating: false, paused: true, aiUnavailable: true, ' +
          'reason } (budget cap, out of credits, provider down). Spends real LLM budget on a cold daf. ' +
          'GET /api/daf-view?generate=1 does this AND returns the current pieces in one call.',
        parameters: [tractate, page],
        responses: {
          '200': {
            description:
              '{ generating, instanceId?, already?, checkUrl?, readerUrl?, retryAfterSeconds?, etaMinutes? } | paused envelope',
          },
          '404': { description: 'Unknown daf (outside the tractate extent).' },
        },
      },
    },

    '/api/dafyomi/{tractate}/{page}': {
      get: {
        summary: 'Structured dafyomi.co.il (Kollel Iyun HaDaf) study content for the daf.',
        description:
          'Returns a DafyomiDaf: { tractate, daf, source{urls,fetchedAt}, amudim{a,b}, absent[] }. ' +
          'amudim hold per-amud, per-type blocks across nine content types: insights, background, ' +
          "halacha, tosfos, review, points, hebcharts, yerushalmi, and revach (Revach l'Daf — brief " +
          'SUMMARY + "A BIT MORE" highlights). Daf 76 of Chullin is committed; every other daf is ' +
          'fetched live then cached. Pass refresh=1 to bypass the cache and re-fetch.',
        parameters: [tractate, page, refresh],
        responses: { '200': { description: 'DafyomiDaf' } },
      },
    },

    '/api/context/{tractate}/{page}': {
      get: {
        summary:
          'Unified alignment/context pool: every external source normalized to anchored ContextItems.',
        description:
          'Returns { tractate, page, items: ContextItem[], fetchedAt }. items pools ALL external sources for the daf: ' +
          'Sefaria Rashi/Tosafot piece text, Mishnayot, Rishonim, Shulchan Aruch/halacha, topics, AND the nine ' +
          'dafyomi.co.il study types (source="dafyomi:<type>", including "dafyomi:revach" = Revach l\'Daf). ' +
          'This is the same pool the alignment workbench renders. Each ContextItem carries: source, sourceLabel, ' +
          'kind, key, title{he,en}, body{he,en}, url, and its PLACEMENT onto the daf — segs (0-based main-text ' +
          'segment indices; [] = not yet localized / whole-daf), amud (coarse a/b when known), via ' +
          '("pieceKeys"|"mishnah"|"tosfos-dh"|"ai"|…), and confidence (0..1 for AI matches). To judge alignment ' +
          'quality: inspect how many items have non-empty segs vs segs:[] (unplaced), and their via/confidence. ' +
          'Whole-daf items can be anchored by POSTing them to /api/context/match.',
        parameters: [tractate, page],
        responses: { '200': { description: 'Context/alignment pool (ContextItem[])' } },
      },
    },

    '/api/context/match': {
      post: {
        summary: 'AI-match context items to the daf segments they belong to.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['tractate', 'page', 'items'],
                properties: {
                  tractate: { type: 'string' },
                  page: { type: 'string' },
                  items: {
                    type: 'array',
                    description: 'Context items (from /api/context) to anchor to segments.',
                    items: {
                      type: 'object',
                      properties: { key: { type: 'string' }, type: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
        },
        responses: { '200': { description: '{ matches: SegMatch[], warning? }' } },
      },
    },

    '/api/references/{tractate}/{page}': {
      get: {
        summary: 'Sefaria cross-references (links to/from other texts) grouped by work.',
        parameters: [tractate, page, refresh],
        responses: { '200': { description: '{ byWork: [...] }' } },
      },
    },

    '/api/commentaries/{tractate}/{page}': {
      get: {
        summary: 'List Sefaria commentaries available for the daf.',
        parameters: [tractate, page, refresh],
        responses: { '200': { description: '{ works: [...] }' } },
      },
    },

    '/api/marks': {
      get: {
        summary: 'List all mark definitions (the structural extractors that produce anchors).',
        responses: { '200': { description: '{ marks: MarkDefinition[] }' } },
      },
    },
    '/api/marks/{id}': {
      get: {
        summary: 'Get one mark definition by id.',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'Mark id, e.g. "argument-move".',
          },
        ],
        responses: {
          '200': { description: '{ mark: MarkDefinition }' },
          '404': { description: 'unknown mark' },
        },
      },
    },
    '/api/marks/{tractate}/{page}': {
      get: {
        summary:
          "What the alignment workbench shows: every cached mark on this daf + where it anchors. Each entry is { id, kind, label, anchorBy: 'segment'|'name'|'whole-daf', cached, instances, meta }. Whole-daf computed marks (geography, daf-background, tidbit, biyun, argument-overview) appear with anchorBy 'whole-daf' and no instances. The fastest way to see which pieces exist on a daf without running anything.",
        parameters: [
          tractate,
          page,
          {
            name: 'lang',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['en', 'he', 'fr', 'es', 'ru', 'it'] },
            description: 'Language of the cached marks to read (default en).',
          },
        ],
        responses: { '200': { description: '{ tractate, page, lang, marks: [...] }' } },
      },
    },

    '/api/enrichments': {
      get: {
        summary: 'List all enrichment definitions (LLM passes that run on a mark instance).',
        responses: { '200': { description: '{ enrichments: EnrichmentDefinition[] }' } },
      },
    },
    '/api/enrichments/{id}': {
      get: {
        summary: 'Get one enrichment definition by id.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: '{ enrichment: EnrichmentDefinition }' },
          '404': { description: 'unknown enrichment' },
        },
      },
    },

    '/api/run': {
      post: {
        summary:
          'Run a mark or enrichment for a daf. Async: cache hit => 200 result; else 202 { runId, cacheKey, checkUrl, retryAfterSeconds } to poll.',
        description:
          'Provide mark_id OR enrichment_id. For an enrichment, pass mark_input = ' +
          'the specific mark instance to run it on. ad_hoc / model_override / ' +
          'bypass_cache are privileged and need the x-studio-secret header.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['tractate', 'page'],
                properties: {
                  tractate: { type: 'string' },
                  page: { type: 'string' },
                  mark_id: { type: 'string', description: 'Run a mark, e.g. "argument-move".' },
                  enrichment_id: {
                    type: 'string',
                    description: 'Run an enrichment (usually with mark_input).',
                  },
                  mark_input: {
                    type: 'object',
                    description: 'The mark instance to enrich (from a prior mark run).',
                  },
                  user_question: {
                    type: 'string',
                    description: 'Free-text question for Q&A-style enrichments.',
                  },
                  lang: {
                    type: 'string',
                    enum: ['en', 'he', 'fr', 'es', 'ru', 'it'],
                    description: 'Output language (default en).',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: '{ status: "ok", result: RunResult }' },
          '202': {
            description:
              '{ status: "pending", runId, cacheKey, checkUrl, retryAfterSeconds, etaSeconds, hint } — poll checkUrl; if you run out of time, return it and say the piece is still generating.',
          },
        },
      },
    },
    '/api/run-status/{runId}': {
      get: {
        summary:
          'Poll a queued run. 202 { status: "pending" } while running; 200 { status: "ok", result } when done.',
        parameters: [
          {
            name: 'runId',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'runId from POST /api/run.',
          },
          {
            name: 'k',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'cacheKey fallback returned by POST /api/run.',
          },
        ],
        responses: {
          '200': { description: '{ status: "ok", result }' },
          '202': { description: '{ status: "pending", retryAfterSeconds }' },
        },
      },
    },

    '/api/sages-index': {
      get: {
        summary: 'Index of all sages: { sages: [{ slug, name, nameHe, aliases }] }.',
        responses: { '200': { description: 'sages index' } },
      },
    },
    '/api/rabbi/{slug}': {
      get: {
        summary: 'Static rabbi record: name, generation, region, places, bio.',
        parameters: [slug],
        responses: {
          '200': {
            description:
              '{ rabbi: {...}, connections: { status: "ready" | "in-progress", url } }. Follow connections.url for who ' +
              'he is linked to in the text.',
          },
        },
      },
    },
    '/api/rabbi-interactions/{slug}': {
      get: {
        summary:
          "A sage's connections as the text records them: the names most often linked to him, and what the passages " +
          "say between them (they argue, one speaks to or asks the other, one passes on the other's teaching, family).",
        description:
          'Built from the text, not by a model: every count is a passage where the two names stand together, with up ' +
          'to three example references per kind and direction where a reader recorded it. Only for sages the study is ' +
          'sure are one man behind one name. For everyone else status is "in-progress": say plainly that his ' +
          'connections are still being worked out. Do not use the rabbi.relationships enrichment for this: it was built from model guesses and the app no longer shows it.',
        parameters: [slug],
        responses: {
          '200': {
            description:
              '{ status: "ready", slug, note, interactions: { nameHe, name, partners: [{ nameHe, name?, slug?, total, ' +
              'kinds, out, in, refs }], partnersInAll } } or { status: "in-progress", slug, note }',
          },
        },
      },
    },
    '/api/rabbi-observations/{slug}': {
      get: {
        summary: 'Reverse index of every daf where this rabbi appears, by observation type.',
        parameters: [
          slug,
          {
            name: 'type',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description:
              'Filter to one observation type (place, opinion, story, exegesis, lineage).',
          },
          {
            name: 'min',
            in: 'query',
            required: false,
            schema: { type: 'integer' },
            description: 'Minimum daf count to include an aggregated observation.',
          },
          {
            name: 'summary',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['1'] },
            description:
              'summary=1 drops the (large) flat observation list, returning only dafCount + byType + aggregated. Cached server-side (~10 min).',
          },
        ],
        responses: { '200': { description: '{ dafCount, byType, aggregated, observations }' } },
      },
    },

    '/api/mesorah/{tractate}/{page}': {
      get: {
        summary: 'Teacher -> student lineage chains for the sages on this daf.',
        parameters: [
          tractate,
          page,
          refresh,
          {
            name: 'depth',
            in: 'query',
            required: false,
            schema: { type: 'integer', minimum: 1, maximum: 10 },
            description: 'Walk depth (default 3).',
          },
        ],
        responses: { '200': { description: '{ chains: {...} }' } },
      },
    },
    '/api/region/{tractate}/{page}': {
      get: {
        summary: 'Geographic distribution (Israel vs Babylon) of the sages on this daf.',
        parameters: [tractate, page, refresh],
        responses: { '200': { description: '{ distribution, migrated, sections }' } },
      },
    },

    '/api/translate': {
      post: {
        summary: 'Context-aware translation of a Talmudic Hebrew/Aramaic word or phrase.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['word', 'tractate', 'page'],
                properties: {
                  word: { type: 'string' },
                  tractate: { type: 'string' },
                  page: { type: 'string' },
                  hebrewBefore: {
                    type: 'string',
                    description: 'Preceding context for disambiguation.',
                  },
                  hebrewAfter: { type: 'string', description: 'Following context.' },
                  segIdx: { type: 'integer' },
                },
              },
            },
          },
        },
        responses: { '200': { description: '{ translation, cached }' } },
      },
    },
    '/api/word-info': {
      post: {
        summary:
          'The language, borrowed-from language and shoresh of one Hebrew or Aramaic word in its sentence. `info` is null for a phrase, an abbreviation, or when nothing is safe to say.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['word', 'tractate', 'page'],
                properties: {
                  word: { type: 'string', description: 'One word, as printed on the daf.' },
                  tractate: { type: 'string' },
                  page: { type: 'string' },
                  hebrewBefore: {
                    type: 'string',
                    description: 'The words before it, to tell apart two words spelled alike.',
                  },
                  hebrewAfter: { type: 'string', description: 'The words after it.' },
                  segIdx: { type: 'integer' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description:
              '{ info: { language: "hebrew" | "aramaic" | null, origin: { language, word, meaning } | null, root: string | null } | null, cached }',
          },
        },
      },
    },
    '/api/pasuk': {
      get: {
        summary:
          'Fetch a single Tanakh verse (Hebrew + English), optionally with classical commentaries and Torah Temimah.',
        parameters: [
          {
            name: 'ref',
            in: 'query',
            required: true,
            schema: { type: 'string' },
            description: 'Sefaria-style ref, e.g. "Genesis 1:1".',
          },
          {
            name: 'commentaries',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['1'] },
            description:
              'Include cached classical Tanach commentaries (Rashi, Ramban, Ibn Ezra, Rashbam, Radak, Sforno, Metzudat David, Malbim, Or HaChaim, Haamek Davar, Kli Yakar, etc.) and Torah Temimah.',
          },
        ],
        responses: {
          '200': {
            description:
              '{ ref, he, en, ..., commentaries?: Record<string, { ref, hebrew, english }>, torahTemimah?: { ref, hebrew, english } }',
          },
        },
      },
    },

    '/api/pesukim/{tractate}/{page}': {
      get: {
        summary:
          'STUDY SHORTCUT: every verse the daf quotes — text, how the gemara cites it, why it is brought, Tanach context — in one call.',
        description:
          'Joins the pesukim mark with its pasuk-card enrichments and the verse text. Returns ' +
          '{ complete, cold, status, generating, checkUrl, readerUrl, retryAfterSeconds?, etaMinutes?, hint?, ' +
          'count, verses: [{ ref, heRef, hebrew, english, tanachUrl, citation { style, excerpt, endExcerpt, ' +
          'summary, startSegIdx, endSegIdx }, synthesis, tanachContext, whyHere, mechanism, landing, ' +
          'missing[], malformed[], commentaries?, torahTemimah? }] }. Pass commentaries=1 to attach cached ' +
          'classical Tanach commentaries (Rashi, Ramban, Ibn Ezra, Rashbam, Radak, Sforno, Metzudat David, ' +
          'Malbim, Or HaChaim, Haamek Davar, etc.) and Torah Temimah to each verse (up to 15 verses). ' +
          'A null section is either not generated yet (in missing) or cached ' +
          'but unusable (in malformed — needs a re-warm, not a wait; use the other sections). generate=1 starts ' +
          'generation of the whole daf when anything is missing (same rules as daf-view). Answer the ' +
          'user from `synthesis` / `whyHere` / `tanachContext`; tanachUrl is the chapter on tanach.dev ' +
          'for the meforshim and the wider context.',
        parameters: [
          tractate,
          page,
          {
            name: 'lang',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['he', 'fr', 'es', 'ru', 'it'] },
            description: 'Language of the card text. Defaults to English.',
          },
          {
            name: 'generate',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['1'] },
            description:
              'Start generation if anything is missing (spends LLM budget on a cold daf).',
          },
          {
            name: 'commentaries',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['1'] },
            description:
              'Attach cached classical Tanach commentaries and Torah Temimah on each verse (up to 15 verses). Read-only, no LLM.',
          },
        ],
        responses: {
          '200': {
            description: '{ complete, cold, generating, checkUrl, hint?, count, verses[] }',
          },
          '404': { description: 'Unknown daf.' },
        },
      },
    },

    '/api/links/{tractate}/{page}': {
      get: {
        summary: "The daf's whole link graph in the shared Link vocabulary.",
        description:
          'Every edge the system knows for this daf — relations: cites | continues | resolves | ' +
          'depends-on | parallels | contrasts | generalizes — with source coordinates. Read-only.',
        parameters: [tractate, page],
        responses: {
          '200': { description: '{ count, links: [{ source, link }], sectionExits }' },
        },
      },
    },

    '/api/bridge/{tractate}/{page}': {
      get: {
        summary: 'Cross-daf continuity: does the discussion continue from/onto the adjacent daf?',
        parameters: [tractate, page],
        responses: { '200': { description: 'Bridge verdict + `link` (a continues Link)' } },
      },
    },

    '/api/derived-flow/{tractate}/{page}': {
      get: {
        summary: 'Deterministic cross-section flow edges derived from the statement dialectic.',
        description:
          'Section→section connections (responds-to/resolves/…) computed in-process from cached ' +
          'argument-move + argument.voices — no LLM, no writes. The client merges these UNDER the AI ' +
          'flow graph (AI keeps final say on pairs it covers).',
        parameters: [tractate, page],
        responses: {
          '200': { description: '{ derived: [{ fromSection, toSection, relation }] }' },
        },
      },
    },

    '/api/statement-spine/{tractate}/{page}': {
      get: {
        summary: 'Per-section statement spine: statements as nodes, dialectic roles as links.',
        description:
          "Folds each argument section's moves + voices into one graph (`dispute` = a real machloket). " +
          'Cached reads only — never computes.',
        parameters: [tractate, page],
        responses: { '200': { description: 'Statement spine graph per section' } },
      },
    },

    '/api/spine-view/{tractate}': {
      get: {
        summary: 'Whole-tractate flow-graph snapshot (the #spine page data).',
        parameters: [
          tractate,
          {
            name: 'cached',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['1'] },
            description: 'Serve the last materialized snapshot (one KV read, no sweep).',
          },
        ],
        responses: { '200': { description: 'Tractate spine view' } },
      },
    },

    '/api/spine-coverage/{tractate}': {
      get: {
        summary: 'Which producers already have a cached piece, per daf, across a tractate.',
        description: 'Read-only KV enumeration — computes nothing. The coverage punchcard.',
        parameters: [tractate],
        responses: { '200': { description: 'Per-daf producer coverage' } },
      },
    },

    '/api/stale/{id}/{tractate}/{page}': {
      get: {
        summary: 'Freshness verdict for a producer on a daf: fresh | stale | unknown | miss.',
        description:
          'Compares the stored recipe_hash against the current producer recipe. `unknown` = cached ' +
          'before hashes existed; `miss` = nothing cached. Whole-daf instance scope. Use lang for localized output.',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'Producer id (e.g. "argument-overview.synthesis").',
          },
          tractate,
          page,
        ],
        responses: { '200': { description: '{ status, cached_recipe, current_recipe }' } },
      },
    },

    '/api/dependents/{id}': {
      get: {
        summary: 'Reverse-dependency cascade: if this producer changes, what must re-warm?',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'Producer id or source id (e.g. "gemara").',
          },
        ],
        responses: { '200': { description: '{ dependents: [...] } (transitive, live registry)' } },
      },
    },

    '/api/daf-runs/{tractate}/{page}': {
      get: {
        summary: 'Inspector waterfall: per-piece cached/cost/model status for a daf.',
        parameters: [tractate, page],
        responses: { '200': { description: 'Per-producer run/cache records' } },
      },
    },

    '/api/run-tree/{tractate}/{page}/{id}': {
      get: {
        summary:
          "A piece's dependency tree (the DAG the run resolved), with cache status per node.",
        parameters: [
          tractate,
          page,
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'Producer id. Whole-daf instances only.',
          },
        ],
        responses: { '200': { description: 'Dependency tree with per-node cached/telemetry' } },
      },
    },

    '/api/entity/rabbi/{slug}': {
      get: {
        summary:
          'The entity piece for a rabbi (global enrichments lifted onto the entity spine). pieces.connections is the ' +
          'same as /api/rabbi-interactions/{slug}; the old guessed teacher/student tree is no longer served.',
        parameters: [slug],
        responses: { '200': { description: 'Rabbi entity piece' } },
      },
    },

    '/api/entity/place/{name}': {
      get: {
        summary: 'The entity piece for a place.',
        parameters: [
          {
            name: 'name',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'Place name as it appears in the places mark.',
          },
        ],
        responses: { '200': { description: 'Place entity piece' } },
      },
    },

    '/api/halacha-text/{tractate}/{page}': {
      get: {
        summary:
          'Full Hebrew/English codifier texts (Rambam/Tur/SA) cited from this daf, plus optional Shulchan Aruch commentaries.',
        description:
          'Served from the cached halacha-refs bundle. Read-only, no LLM. Pass start/end ' +
          "(a halacha topic's 0-indexed daf segments) to also get `codes`: only the refs " +
          "Sefaria links to those lines, with the Shulchan Aruch split into the Mechaber's " +
          "words and the Rema's glosses. Pass commentaries=1 to also attach `saCommentaries` " +
          '(Mishnah Berurah, Biur Halacha, Beur HaGra, Magen Avraham, Taz, Shach, Kaf HaChayim, ' +
          'Pitchei Teshuva, Beit Shmuel, Chelkat Mechokek, Sema, Ketzot HaChoshen, Netivot HaMishpat, ' +
          'Eliyah Rabbah, Rabbi Akiva Eiger, etc.) for up to 4 linked Shulchan Aruch refs.',
        parameters: [
          tractate,
          page,
          { name: 'start', in: 'query', required: false, schema: { type: 'integer' } },
          { name: 'end', in: 'query', required: false, schema: { type: 'integer' } },
          {
            name: 'commentaries',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['1'] },
            description:
              'Include cached Shulchan Aruch commentaries for up to 4 linked Shulchan Aruch refs.',
          },
        ],
        responses: {
          '200': {
            description:
              '{ nodes: [{ label, tier, refs: [{ ref, hebrew, english }] }], codes?: [{ id, label, ' +
              "refs: [{ ref, match: 'on-lines'|'near', einMishpat, hebrew, english, rema? }] }], " +
              'saCommentaries?: [{ saRef, commentaries: Record<string, { ref, hebrew, english }> }] }',
          },
        },
      },
    },

    '/api/sa-commentary': {
      get: {
        summary:
          'Classical commentaries on a single Shulchan Aruch ref (Mishnah Berurah, Taz, Shach, etc.).',
        description:
          'Read-only, KV-cached per Shulchan Aruch ref, no LLM. Returns Mishnah Berurah, Biur Halacha, ' +
          'Beur HaGra, Magen Avraham, Taz, Shach, Kaf HaChayim, Pitchei Teshuva, Beit Shmuel, Chelkat ' +
          'Mechokek, Sema, Ketzot HaChoshen, Netivot HaMishpat, Eliyah Rabbah, Rabbi Akiva Eiger, ' +
          "Kereti, Peleti, Urim VeTumim, Be'er HaGolah, and other linked classical glosses.",
        parameters: [
          {
            name: 'ref',
            in: 'query',
            required: true,
            schema: { type: 'string' },
            description:
              'Sefaria-style Shulchan Aruch ref, e.g. "Shulchan Arukh, Orach Chayim 671:1".',
          },
        ],
        responses: {
          '200': {
            description: '{ ref, commentaries: Record<string, { ref, hebrew, english }> }',
          },
          '400': { description: 'Missing or invalid ref.' },
        },
      },
    },

    '/api/yerushalmi/{tractate}/{page}': {
      get: {
        summary: 'Bavli↔Yerushalmi parallel for the daf (grounded via the shared mishnah).',
        parameters: [tractate, page],
        responses: { '200': { description: 'Yerushalmi parallel text + grounding' } },
      },
    },

    '/api/shas-cost': {
      get: {
        summary: 'Live estimate of the remaining cost to generate all of Shas at full depth.',
        responses: { '200': { description: '{ available, remainingUsd, ... } (SWR-cached 6h)' } },
      },
    },

    '/api/worker-health': {
      get: {
        summary: 'Recent Worker invocation outcomes (exceededMemory etc.) for both scripts.',
        responses: { '200': { description: 'Outcome counts from CF analytics' } },
      },
    },

    '/api/usage/tanach-cost': {
      get: {
        summary:
          'Recorded Tanach generation costs by chapter, producer and model, including recent calls.',
        responses: { '200': { description: 'Tanach usage ledger with summary and recent calls.' } },
      },
    },
    '/api/usage/study': {
      get: {
        summary:
          'Study activity on Talmud and Tanach for the current UTC day and six preceding days.',
        responses: {
          '200': {
            description:
              'Aggregate counts by reader, layout, previous action, feature and outcome. Each row includes count and slow (three seconds or more).',
          },
        },
      },
    },
    '/api/usage/study-langs': {
      get: {
        summary:
          'Reader page opens and study actions grouped by language for the current UTC day and six preceding days.',
        responses: {
          '200': {
            description:
              'Aggregate counts by reader app, language, and layout (opens and actions).',
          },
        },
      },
    },
    '/api/usage': {
      get: {
        summary:
          'Full usage dashboard payload (telemetry + cost + activity + backlog + health). Section endpoints below load the same data piecemeal. Reader bug reports are not included; see /api/admin/reports.',
        responses: {
          '200': {
            description: '{ telemetry, cost, activity, unknowns, jobErrors, lintFailures }',
          },
        },
      },
    },
    '/api/usage/cost': {
      get: {
        summary:
          'Cost section: OpenRouter billed spend (authoritative, from /activity + lifetime /credits), self-tracked spend (per model/mark/enrichment, input-vs-output split), AI Gateway estimate (under-prices routed models), and recent cost-avoided-by-cache.',
        responses: {
          '200': { description: '{ selfTracked, aiGateway, openRouter, costAvoided }' },
        },
      },
    },
    '/api/usage/telemetry': {
      get: {
        summary:
          'Latency + cache-hit + error rollups per endpoint / mark / enrichment. For talmud.dev these come from its request log. With site=tanach they come from tanach.dev’s 500 newest calls to the model in the billing database, so there is no cache rate.',
        parameters: [
          {
            name: 'site',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['talmud', 'tanach'] },
            description: 'Which site to report on. Defaults to talmud.',
          },
        ],
        responses: {
          '200': { description: '{ perEndpoint, perMark, perEnrichment, recentErrors }' },
        },
      },
    },
    '/api/usage/activity': {
      get: {
        summary:
          'Cloudflare zone traffic (requests/visits by day + country) for talmud.dev, or for tanach.dev with site=tanach.',
        parameters: [
          {
            name: 'site',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['talmud', 'tanach'] },
            description: 'Which site to report on. Defaults to talmud.',
          },
        ],
        responses: { '200': { description: 'zone activity' } },
      },
    },
    '/api/usage/backlog': {
      get: {
        summary:
          'Needs-enrichment backlog: unknown rabbis / observed places / observed concepts. Reader bug reports are not included; see /api/admin/reports.',
        responses: { '200': { description: '{ rabbis, places, concepts }' } },
      },
    },
    '/api/usage/health': {
      get: {
        summary: 'Operational health: queue-job errors and enrichment lint failures.',
        responses: { '200': { description: '{ jobErrors, lintFailures }' } },
      },
    },
    '/api/usage/surfaces': {
      get: {
        summary:
          'Requests by surface (app / mcp / api) per day + MCP calls, distinct callers, connects, per-tool outcomes, top routes, recent failures — for talmud.dev and tanach.dev.',
        responses: {
          '200': { description: '{ configured, ok, windowDays, apps: { talmud, tanach } }' },
        },
      },
    },
    '/api/usage/daf/{tractate}/{page}': {
      get: {
        summary:
          "Per-daf cost trace: each mark's current-version vs superseded-version generation cost, from the permanent cache-entry cost stamps.",
        parameters: [
          { name: 'tractate', in: 'path', required: true, schema: { type: 'string' } },
          {
            name: 'page',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'e.g. "5a".',
          },
        ],
        responses: {
          '200': {
            description:
              '{ tractate, page, marks: [...], totals: { currentUsd, supersededUsd, totalUsd } }',
          },
        },
      },
    },
    '/api/admin/recent-errors': {
      get: {
        summary: 'Recent queue-job failures (marks/enrichments that errored). Read-only, public.',
        parameters: [
          {
            name: 'id',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'Filter by mark/enrichment id.',
          },
          { name: 'tractate', in: 'query', required: false, schema: { type: 'string' } },
          { name: 'limit', in: 'query', required: false, schema: { type: 'integer' } },
        ],
        responses: { '200': { description: '{ count, errors: [...] }' } },
      },
    },
    '/api/admin/cache-stats': {
      get: {
        summary: 'KV cache hit/miss rates across buckets.',
        responses: { '200': { description: 'cache stats' } },
      },
    },
    '/api/admin/reports': {
      get: {
        summary:
          'Reader bug reports ("report a problem"), newest first, split into active and done: what the reader wrote, the page, their country and browser. Owner only, and only through this MCP: the MCP connection must send the x-studio-secret header. Answers 403 otherwise, including to a direct request that has the secret.',
        responses: {
          '200': {
            description:
              '{ active: [...], done: [...] }; each report { ts, tractate, page, description, ua, country }. ts is its id.',
          },
          '403': { description: 'Not the owner through this MCP.' },
        },
      },
    },
    '/api/admin/report-dismiss': {
      post: {
        summary:
          'Check a reader bug report off (done: true, the default) or put it back (done: false), by its ts. Same access rule as /api/admin/reports.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['ts'],
                properties: {
                  ts: { type: 'number', description: 'The report id, from /api/admin/reports.' },
                  done: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: '{ ok: true }' },
          '403': { description: 'Not the owner through this MCP.' },
          '404': { description: 'No report with that ts.' },
        },
      },
    },
    '/api/log/recent': {
      get: {
        summary:
          'Recent client-side log records (last ~500). Needs the x-studio-secret header; answers 403 without it.',
        responses: { '200': { description: '{ logs: [...] }' } },
      },
    },
  },
};
