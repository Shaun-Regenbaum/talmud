/**
 * Yerushalmi study notes, staging-only trial. Two notes per page, written on
 * first view and only for the trial pages: the sages named in the main text,
 * and the sections of the argument. Each has its own Yerushalmi prompt and
 * its own storage keys, so nothing here touches a Bavli note or key.
 *
 * Checks before anything is stored (a wrong note is worse than none):
 *  - a sage is kept only if the model's spelling is in the main text word for word;
 *  - argument sections must cover every passage once, in order.
 * A note that fails a check is not stored, and the reader sees an error.
 */
import { recipeHash } from '@corpus/core/cache/keys';
import { BudgetPausedError } from '@corpus/core/llm/budget';
import { type LLMEnv, type LLMModelId, type LLMUsage, runLLM } from '@corpus/core/llm/llm';
import { costSplitUsd, normalizeUsage, costUsd as priceCostUsd } from '@corpus/core/llm/pricing';
import type { CostStamp } from '@corpus/core/model/provenance';
import { ArtifactStore, type KVStore } from '@corpus/core/store/artifact-store';
import type { StoredArtifact } from '@corpus/core/store/envelope';
import { templateKeyScheme } from '@corpus/core/store/key-schemes';
import { Hono } from 'hono';
import { parse } from 'node-html-parser';
import { z } from 'zod';
import {
  GENERATION_ID_SET,
  GENERATION_IDS,
  GENERATIONS_PROMPT_REFERENCE,
} from '../client/generations';
import hierarchyData from '../lib/data/rabbi-hierarchy.json';
import {
  findPhrase,
  isYerushalmiAidTrialPage,
  normalizeHebrewWords,
  YERUSHALMI_AID_IDS,
  type YerushalmiAidId,
  type YerushalmiAidResponse,
  type YerushalmiArgumentNote,
  type YerushalmiSage,
  type YerushalmiSagesNote,
} from '../lib/yerushalmi-aids';
import { vilnaPageNumber, type YerushalmiDafPage } from '../lib/yerushalmi-daf';
import { FLASH_LATEST_MODEL } from './code-marks';
import { responseFormat } from './schema-util';
import type { Bindings } from './types';
import { YerushalmiSourceError } from './yerushalmi';
import {
  fetchDafSource,
  loadYerushalmiDaf,
  parseVilnaCatalog,
  VILNA_INDEX_URL,
} from './yerushalmi-daf';

interface RegistrySage {
  canonical: string;
  canonicalHe?: string;
  generation: string;
}
const REGISTRY = Object.values(
  (hierarchyData as unknown as { nodes: Record<string, RegistrySage> }).nodes,
).filter((n) => n.canonicalHe && n.generation !== 'unknown');
const REGISTRY_BY_HEBREW = new Map<string, RegistrySage[]>();
for (const sage of REGISTRY) {
  const key = normalizeHebrewWords(sage.canonicalHe ?? '').join(' ');
  REGISTRY_BY_HEBREW.set(key, [...(REGISTRY_BY_HEBREW.get(key) ?? []), sage]);
}
/** Our registry's Land of Israel amoraim, for the model to choose generations from. */
const EY_AMORAIM_REFERENCE = REGISTRY.filter((n) => n.generation.startsWith('amora-ey-'))
  .map((n) => `${n.canonicalHe} (${n.canonical}): ${n.generation}`)
  .join('\n');

/**
 * The registry's generation for a full name that carries a father's name and
 * matches exactly one registry sage. Bare names are left alone: the registry
 * follows Bavli usage, where a bare name like רבי יוסי is the tanna, while in
 * the Yerushalmi it is often a later amora.
 */
export function registryMatch(form: string): RegistrySage | null {
  const words = normalizeHebrewWords(form);
  if (!words.some((w) => ['בר', 'בן', 'ברבי', 'בירבי', 'בי'].includes(w))) return null;
  const hits = REGISTRY_BY_HEBREW.get(words.join(' ')) ?? [];
  return hits.length === 1 ? hits[0] : null;
}

/** Bump to retire every stored trial note (new keys; old ones are never read). */
const CACHE_VERSION = '1';

const GEN = [...GENERATION_IDS] as [string, ...string[]];

const SAGES_SCHEMA = responseFormat(
  'yerushalmi_sages',
  z.object({
    instances: z.array(
      z.object({
        excerpt: z.string(),
        fields: z.object({ name: z.string(), nameHe: z.string(), generation: z.enum(GEN) }),
      }),
    ),
  }),
);

const ARGUMENT_SCHEMA = responseFormat(
  'yerushalmi_argument',
  z.object({
    summary: z.string(),
    summaryHe: z.string(),
    sections: z.array(
      z.object({
        startPassage: z.number().int().min(0),
        endPassage: z.number().int().min(0),
        title: z.string(),
        titleHe: z.string(),
        summary: z.string(),
        summaryHe: z.string(),
        voices: z.array(z.string()),
      }),
    ),
  }),
);

export const SAGES_SYSTEM = `You are a scholar of the Jerusalem Talmud (Yerushalmi) and its sages. You are given one printed page of the Yerushalmi. List every distinct sage named in the MAIN TEXT and give each a generation ID.

${GENERATIONS_PROMPT_REFERENCE}

Output STRICT JSON only (no markdown, no prose):

{
  "instances": [
    {
      "excerpt": "The sage's name copied word for word from the main text, with its title (רבי, רב, רבן, בר, בן) as printed. Vowels may be left out.",
      "fields": {
        "name": "Conventional English name (e.g. 'Rabbi Yose', 'Rabbi Yochanan')",
        "nameHe": "The Hebrew name, without vowels",
        "generation": "one of the IDs above"
      }
    }
  ]
}

Rules:
- List only sages named in the main text. The commentaries are given to help you tell who is meant. Never list a sage who appears only in a commentary.
- Copy "excerpt" from the main text without adding, dropping or changing words. Leave out a one-letter prefix attached to the name (ו, ד, ל, ב, ה, כ, ש).
- The Yerushalmi often gives chains: "רבי X בשם רבי Y" (X in the name of Y). List every named sage in a chain, each as its own instance.
- Yerushalmi spellings differ from the Bavli: רבי יוסה (Rabbi Yose), רבי יונה, רבי חגי, רבי מנא, רבי זעירא (Rabbi Zeira), רבי בא, רבי חייה, רבי הילא. Use the usual English for the Yerushalmi sage.
- Many names were shared, for example Rabbi Yose the tanna and Rabbi Yose the amora. Decide from the language (Hebrew in a Mishnah or baraita, Aramaic in an amoraic exchange), from the people he speaks with or quotes, and from Penei Moshe. A bare name in an Aramaic amoraic exchange is usually the amora of that name, not the tanna. If you cannot tell, use "unknown".
- The list at the end gives the Land of Israel amoraim in our sage list with their generations. Prefer it when a name matches.
- Most sages here are tannaim or Land of Israel amoraim (amora-ey-*). Babylonian amoraim also appear (Rav, Shmuel, Rav Huna); use amora-bavel-* for them.
- Skip anonymous voices: תנא, תני, חכמים, רבנן, תנא קמא, the Mishnah.
- If the same sage appears under different spellings, give one instance per spelling with the same English name.
- No duplicate excerpts.

Land of Israel amoraim in our sage list (Hebrew name (English): generation):
${EY_AMORAIM_REFERENCE}`;

export const ARGUMENT_SYSTEM = `You are a scholar of the Jerusalem Talmud (Yerushalmi). You are given one printed page of the Yerushalmi, split into NUMBERED passages. Explain how the argument on this page goes, as sections.

Output STRICT JSON only (no markdown, no prose):

{
  "summary": "One or two sentences: what this page discusses.",
  "summaryHe": "The same in Hebrew.",
  "sections": [
    {
      "startPassage": 0,
      "endPassage": 1,
      "title": "Short plain title",
      "titleHe": "The title in Hebrew",
      "summary": "One to three sentences: what this section says and how it moves the discussion.",
      "summaryHe": "The same in Hebrew",
      "voices": ["Mishnah", "Rabbi Yochanan", "Question"]
    }
  ]
}

Rules:
- Split the page into 1 to 6 sections by the turns of the argument. A section covers whole passages.
- Sections cover every passage exactly once, in order: the first starts at passage 0, each next section starts right after the previous one ends, and the last ends at the final passage.
- A page often starts or ends in the middle of a discussion. Say so in that section instead of guessing what came before or after.
- Write for a learner who knows some Talmud. Plain words. Write the Hebrew as natural Hebrew, not a word-for-word translation.
- "voices": every voice in the section, in order. Named sages in their usual English ("Rabbi Yose"). Anonymous moves as "Mishnah", "Baraita", "Question", "Answer", "Objection". A chain is one entry: "Rabbi X in the name of Rabbi Y".
- Describe only what the MAIN TEXT on this page says. Penei Moshe and the second commentary explain hard lines: use them to understand the text, not to add claims the page does not make. Never invent a source or a sage.
- A passage marked as cut is only partly printed on this page. Describe only the printed part; its commentary notes may discuss lines that are not printed here, so ignore those. If the page ends mid-passage, end that section's summary with "It continues on the next page." If the page starts mid-passage, begin with "This continues from the previous page." Never mention the marking itself.
- Keep fixed halachic terms in Hebrew script or their usual English (e.g. "תרומה", "Shema"). No word-for-word calques.`;

export const USER_TEMPLATE = `Tractate: {{tractate}} (Jerusalem Talmud), Vilna page {{page}}.

MAIN TEXT, numbered passages. The English, where present, is Guggenheimer's translation of a whole passage:
{{passages}}

{{commentaries}}

Return JSON per the schema.`;

interface AidDef {
  id: YerushalmiAidId;
  system: string;
  schema: ReturnType<typeof responseFormat>;
  maxTokens: number;
}
const AIDS: Record<YerushalmiAidId, AidDef> = {
  sages: { id: 'sages', system: SAGES_SYSTEM, schema: SAGES_SCHEMA, maxTokens: 2000 },
  argument: { id: 'argument', system: ARGUMENT_SYSTEM, schema: ARGUMENT_SCHEMA, maxTokens: 3000 },
};
const MODEL: LLMModelId = FLASH_LATEST_MODEL;

const producerId = (aid: YerushalmiAidId) => `yerushalmi.${aid}`;
const keyScheme = templateKeyScheme(
  Object.fromEntries(
    YERUSHALMI_AID_IDS.map((aid) => [
      producerId(aid),
      {
        key: (addr: { unit?: { work: string; unit?: string } }) =>
          `yer-aid:v${CACHE_VERSION}:${aid}:${addr.unit?.work}:${addr.unit?.unit}`,
      },
    ]),
  ),
);
const keyInfo = (aid: YerushalmiAidId) => ({
  id: producerId(aid),
  key_shape: 'enrich' as const,
  scope: 'local' as const,
  cacheVersion: CACHE_VERSION,
});

/** Visible text only. Footnotes are the translator's notes, not the page, so they go. */
export function plain(html: string): string {
  const root = parse(`<div>${html}</div>`);
  for (const note of root.querySelectorAll('sup, .footnote, .footnote-marker, script, style'))
    note.remove();
  for (const element of root.querySelectorAll('*')) element.insertAdjacentHTML('beforebegin', ' ');
  return root.textContent.replace(/\s+/g, ' ').trim();
}

/**
 * A commentary note opens by quoting the words it explains, in bold. On a
 * passage split between two pages, keep a note only when those words are
 * printed on this page; otherwise it explains lines the reader cannot see.
 */
export function quotesPrintedText(noteHtml: string, printedWords: readonly string[]): boolean {
  const lead = /^\s*<b>([\s\S]*?)<\/b>/.exec(noteHtml)?.[1];
  if (!lead) return false;
  const words = normalizeHebrewWords(lead).filter((w) => !/^ו?(כו|גו)'$/.test(w));
  if (!words.length) return false;
  return findPhrase(printedWords, words.slice(0, 3).join(' '), { prefix: true }).length > 0;
}

/** The model's view of the page: numbered main passages, then each commentary keyed to them. */
export function promptPassages(page: YerushalmiDafPage): {
  passages: string;
  commentaries: string;
} {
  const indexOf = new Map(page.fragments.map((f, i) => [f.ref, i]));
  const passages = page.fragments
    .map((f, i) => {
      const en = f.en ? plain(f.en) : '';
      const cut = f.partial
        ? " (part of this passage is on a neighboring page; only this page's part is shown)"
        : '';
      return `[${i}]${cut} ${plain(f.he)}${en ? `\n    English: ${en}` : ''}`;
    })
    .join('\n');
  const printed = page.fragments.map((f) => normalizeHebrewWords(plain(f.he)));
  const commentaries = page.commentaries
    .filter((c) => c.fragments.length)
    .map((c) => {
      const lines = c.fragments
        .map((f) => {
          const at = indexOf.get(f.sourceRef);
          if (at === undefined) return null;
          if (page.fragments[at].partial && !quotesPrintedText(f.he, printed[at])) return null;
          return `[${at}] ${plain(f.he)}`;
        })
        .filter(Boolean);
      return `${c.title.toUpperCase()} on these passages (numbers match the main text):\n${lines.join('\n')}`;
    })
    .join('\n\n');
  return { passages, commentaries };
}

/** Main-text words, normalized, for word-for-word checks. */
export function mainWords(page: YerushalmiDafPage): string[] {
  return page.fragments.flatMap((f) => normalizeHebrewWords(plain(f.he)));
}

const sagesOutput = z.object({
  instances: z.array(
    z.object({
      excerpt: z.string(),
      fields: z.object({ name: z.string(), nameHe: z.string(), generation: z.string() }),
    }),
  ),
});
const argumentOutput = z.object({
  summary: z.string(),
  summaryHe: z.string(),
  sections: z.array(
    z.object({
      startPassage: z.number().int(),
      endPassage: z.number().int(),
      title: z.string(),
      titleHe: z.string(),
      summary: z.string(),
      summaryHe: z.string(),
      voices: z.array(z.string()),
    }),
  ),
});

export class InvalidAidOutput extends Error {}

/** Keep only names found word for word in the main text; group spellings by sage. */
/** Words that join a name to a father's name: what follows them is not a sage of its own. */
const JOINS_FATHER = new Set(['בר', 'בן', 'ברבי', 'בירבי', 'בריבי', 'בריה']);

/**
 * Places where `excerpt` names a sage of its own: whole words, an attached
 * prefix allowed, but not when the first word is itself part of a father's
 * name ("ברבי" read as ב + "רבי"), follows "בר"/"בן", or is followed by one.
 */
export function standaloneHits(words: readonly string[], excerpt: string): number[] {
  const length = normalizeHebrewWords(excerpt).length;
  return findPhrase(words, excerpt, { prefix: true }).filter(
    (i) =>
      !JOINS_FATHER.has(words[i]) &&
      !JOINS_FATHER.has(words[i - 1] ?? '') &&
      // "רבי יוסי" at the start of "רבי יוסי בר בון" is that longer name, not a second sage.
      !JOINS_FATHER.has(words[i + length] ?? ''),
  );
}

export function checkSages(raw: unknown, words: readonly string[]): YerushalmiSagesNote {
  const parsed = sagesOutput.safeParse(raw);
  if (!parsed.success) throw new InvalidAidOutput('sages: wrong shape');
  const bySage = new Map<string, YerushalmiSage>();
  let dropped = 0;
  for (const { excerpt, fields } of parsed.data.instances) {
    const form = normalizeHebrewWords(excerpt).join(' ');
    const name = fields.name.trim();
    if (!form || !name || !standaloneHits(words, excerpt).length) {
      dropped++;
      continue;
    }
    const registered = registryMatch(excerpt);
    const generation = registered
      ? registered.generation
      : GENERATION_ID_SET.has(fields.generation)
        ? fields.generation
        : 'unknown';
    const basis = registered ? ('registry' as const) : ('model' as const);
    const id = `${name}\u0000${generation}`;
    // The Hebrew shown is the spelling printed on the page, never the model's own.
    const sage = bySage.get(id) ?? { name, nameHe: form, generation, basis, forms: [] };
    if (basis === 'registry') sage.basis = 'registry';
    if (!sage.forms.includes(form)) sage.forms.push(form);
    bySage.set(id, sage);
  }
  // Every name failed the check: something went wrong, so store nothing and try again later.
  if (dropped && !bySage.size) throw new InvalidAidOutput('sages: no name is on the page');
  return { sages: [...bySage.values()], dropped };
}

/** Sections must cover passages 0..count-1 exactly once, in order. */
export function checkArgument(raw: unknown, passageCount: number): YerushalmiArgumentNote {
  const parsed = argumentOutput.safeParse(raw);
  if (!parsed.success) throw new InvalidAidOutput('argument: wrong shape');
  const { sections } = parsed.data;
  if (!sections.length || sections.length > 8)
    throw new InvalidAidOutput('argument: section count');
  let next = 0;
  for (const s of sections) {
    if (s.startPassage !== next || s.endPassage < s.startPassage)
      throw new InvalidAidOutput('argument: sections do not follow each other');
    if (![s.title, s.titleHe, s.summary, s.summaryHe].every((text) => text.trim()))
      throw new InvalidAidOutput('argument: empty text');
    next = s.endPassage + 1;
  }
  if (next !== passageCount) throw new InvalidAidOutput('argument: sections do not cover the page');
  if (!parsed.data.summary.trim() || !parsed.data.summaryHe.trim())
    throw new InvalidAidOutput('argument: empty summary');
  return {
    summary: parsed.data.summary.trim(),
    summaryHe: parsed.data.summaryHe.trim(),
    sections: sections.map((s) => ({
      start: s.startPassage,
      end: s.endPassage,
      title: s.title.trim(),
      titleHe: s.titleHe.trim(),
      summary: s.summary.trim(),
      summaryHe: s.summaryHe.trim(),
      voices: s.voices.map((v) => v.trim()).filter(Boolean),
    })),
  };
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function costStamp(model: string, usage: LLMUsage | null): CostStamp {
  const { input, output } = normalizeUsage(usage as Parameters<typeof normalizeUsage>[0]);
  const { costInUsd, costOutUsd } = costSplitUsd(
    model,
    usage as Parameters<typeof costSplitUsd>[1],
  );
  return {
    billedUsd: usage && typeof usage.cost === 'number' ? usage.cost : null,
    estimatedUsd: priceCostUsd(model, usage as Parameters<typeof priceCostUsd>[1]),
    costInUsd,
    costOutUsd,
    tokensIn: input,
    tokensOut: output,
    lang: 'en',
    cacheVersion: CACHE_VERSION,
    computedAt: Date.now(),
  };
}

export async function generateAid(
  env: LLMEnv,
  aid: YerushalmiAidId,
  page: YerushalmiDafPage,
): Promise<StoredArtifact> {
  const def = AIDS[aid];
  const { passages, commentaries } = promptPassages(page);
  const user = USER_TEMPLATE.replace('{{tractate}}', page.tractate)
    .replace('{{page}}', page.page)
    .replace('{{passages}}', () => passages)
    .replace('{{commentaries}}', () => commentaries);
  const result = await runLLM(env, {
    model: MODEL,
    messages: [
      { role: 'system', content: def.system },
      { role: 'user', content: user },
    ],
    max_tokens: def.maxTokens,
    temperature: 0.2,
    response_format: { type: 'json_schema', json_schema: def.schema },
    thinking: false,
    tag: `yerushalmi:${aid}`,
    attribution: {
      kind: 'enrichment',
      producerId: producerId(aid),
      tractate: `Jerusalem Talmud ${page.tractate}`,
      page: page.page,
      lang: 'en',
      cache_version: CACHE_VERSION,
    },
  });
  let raw: unknown;
  try {
    raw = JSON.parse(result.content);
  } catch {
    throw new InvalidAidOutput(`${aid}: not JSON`);
  }
  const note =
    aid === 'sages' ? checkSages(raw, mainWords(page)) : checkArgument(raw, page.fragments.length);
  const recipe = await recipeHash({
    extractor: {
      kind: 'llm',
      model: MODEL,
      system: def.system,
      user: USER_TEMPLATE,
      schema: def.schema,
    },
  });
  const cost = costStamp(result.model, result.usage);
  const inputs = [
    {
      sourceKey: `${page.source.title} ${page.refs.join(' ')}`,
      contentHash: await sha256(passages),
    },
    ...(await Promise.all(
      page.commentaries.map(async (c) => ({
        sourceKey: `${c.title} · ${c.source?.title ?? 'unavailable'}`,
        contentHash: await sha256(c.fragments.map((f) => f.he).join('\n')),
      })),
    )),
  ];
  return {
    content: result.content,
    parsed: note,
    parse_error: null,
    model: result.model,
    transport: result.transport,
    attempts: result.attempts,
    usage: result.usage,
    elapsed_ms: result.elapsed_ms,
    prompt_chars: result.prompt_chars,
    resolved: { system_prompt: def.system, user_prompt: user },
    cache_hit: false,
    recipe_hash: recipe,
    cost,
    provenance: {
      authority: 'ai',
      producerId: producerId(aid),
      recipeHash: recipe,
      inputs,
      model: result.model,
      transport: result.transport,
      usage: result.usage,
      cost,
      createdAt: new Date().toISOString(),
    },
  };
}

const inFlight = new Map<string, Promise<StoredArtifact>>();

export const yerushalmiAidRoutes = new Hono<{ Bindings: Bindings }>();
yerushalmiAidRoutes.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  if (c.env.APP_ENV !== 'staging' && c.env.APP_ENV !== 'local')
    return c.json({ error: 'not_found' }, 404);
  await next();
});
yerushalmiAidRoutes.get('/:tractate/:page/:aid', async (c) => {
  const { tractate, page, aid } = c.req.param();
  if (tractate !== 'Berakhot' || vilnaPageNumber(page) === null)
    return c.json({ error: 'not_found' }, 404);
  if (!YERUSHALMI_AID_IDS.includes(aid as YerushalmiAidId))
    return c.json({ error: 'not_found' }, 404);
  const id = aid as YerushalmiAidId;
  if (!c.env.CACHE) return c.json({ error: 'storage_unavailable' }, 503);
  const store = new ArtifactStore(c.env.CACHE as KVStore, keyScheme);
  const key = store.keyFor(keyInfo(id), { unit: { work: tractate, unit: page } });
  const respond = (stored: StoredArtifact) =>
    c.json({
      tractate,
      page,
      aid: id,
      note: stored.parsed,
      model: stored.model,
      createdAt: stored.provenance?.createdAt ?? '',
    } satisfies YerushalmiAidResponse<YerushalmiSagesNote | YerushalmiArgumentNote | unknown>);
  const hit = await store.get(key);
  if (hit) return respond(hit);
  // Only the trial pages may spend on generation.
  if (!isYerushalmiAidTrialPage(tractate, page)) return c.json({ error: 'not_in_trial' }, 404);
  let pending = inFlight.get(key);
  if (!pending) {
    // Another worker may already be writing this note. The marker is best effort
    // (storage can lag between locations), but it stops a reader's retries from
    // paying for the same note twice.
    const marker = `${key}:writing`;
    const cache = c.env.CACHE;
    if (await cache.get(marker)) return c.json({ status: 'writing' }, 202);
    await cache.put(marker, '1', { expirationTtl: 180 });
    pending = (async () => {
      const catalog = parseVilnaCatalog(await fetchDafSource(VILNA_INDEX_URL));
      if (!catalog.refs[page]) throw new YerushalmiSourceError('invalid_source');
      const daf = await loadYerushalmiDaf(catalog, page);
      const stored = await generateAid(c.env, id, daf);
      const written = await store.put(key, stored);
      // A human correction saved meanwhile wins over the generated note.
      if (!written.ok) return (await store.get(key)) ?? stored;
      return stored;
    })().finally(async () => {
      inFlight.delete(key);
      await cache.delete(marker).catch(() => undefined);
    });
    inFlight.set(key, pending);
    // Finish and store even if the reader leaves before the note is written.
    try {
      c.executionCtx.waitUntil(pending.catch(() => undefined));
    } catch {
      // No execution context outside the Workers runtime (unit tests).
    }
  }
  try {
    return respond(await pending);
  } catch (error) {
    if (error instanceof InvalidAidOutput) {
      console.warn('yerushalmi aid rejected', id, tractate, page, error.message);
      return c.json({ error: 'invalid_output' }, 502);
    }
    if (error instanceof YerushalmiSourceError) return c.json({ error: error.code }, 502);
    if (error instanceof BudgetPausedError) return c.json({ error: 'generation_paused' }, 503);
    console.error('yerushalmi aid failed', id, tractate, page, String(error));
    return c.json({ error: 'generation_unavailable' }, 503);
  }
});
