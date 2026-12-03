/**
 * Regenerate Rishonim summaries under several fixes and write them for judging.
 *
 *   bun scripts/attribution-eval/run-eval.ts pool.json ids.json out.json
 *
 * Modes:
 *   baseline     today's prompt, regenerated now (the control: model output varies run to run)
 *   prompt-only  today's prompt + strict rules, same {synthesis} output, no code check
 *   quotes       claims + copied quotes, checked by the attribution-ground pass (no extra model call)
 *   verify       quotes, then a second cheap model call that checks each surviving claim
 *
 * Needs OPENROUTER_API_KEY (reads packages/talmud/.dev.vars if unset). Costs a few cents
 * per row. Prints the dollar total from OpenRouter's own usage.cost.
 */
import { existsSync, readFileSync } from 'node:fs';
import {
  attributionSourcesFor,
  composeSynthesis,
  groundClaims,
} from '../../src/lib/check/attribution';
import { findCodeEnrichment, RISHONIM_SYNTHESIS_GROUNDED } from '../../src/worker/code-marks';

const MODEL = process.env.EVAL_MODEL ?? 'deepseek/deepseek-v4-flash';
const [poolPath, idsPath, outPath] = process.argv.slice(2);
// Reasoning setting per model. Default turns it off; some models need e.g. {"effort":"minimal"}.
const REASONING = JSON.parse(process.env.EVAL_REASONING ?? '{"enabled":false}');
// EVAL_QUOTES_ONLY=1 skips the baseline, prompt-only and verify calls (model comparison runs).
const QUOTES_ONLY = process.env.EVAL_QUOTES_ONLY === '1';

function key(): string {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  for (const p of ['.dev.vars', '/Users/shaunie/Documents/Code/talmud/packages/talmud/.dev.vars']) {
    if (!existsSync(p)) continue;
    const m = readFileSync(p, 'utf8').match(/^OPENROUTER_API_KEY=(.+)$/m);
    if (m) return m[1].trim();
  }
  throw new Error('no OPENROUTER_API_KEY');
}
const KEY = key();
let spend = 0;
const providers: Record<string, number> = {};

async function chat(
  system: string,
  user: string,
  maxTokens = Number(process.env.EVAL_MAX_TOKENS ?? 1800),
): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.3,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        reasoning: REASONING,
        // EVAL_PROVIDER is the gateway's provider routing block, as the worker sends it
        ...(process.env.EVAL_PROVIDER ? { provider: JSON.parse(process.env.EVAL_PROVIDER) } : {}),
        usage: { include: true },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
    if (!r.ok) {
      if (attempt < 3) {
        await new Promise((res) => setTimeout(res, 2000 * (attempt + 1)));
        continue;
      }
      throw new Error(`openrouter ${r.status} ${(await r.text()).slice(0, 200)}`);
    }
    const j: any = await r.json();
    spend += j.usage?.cost ?? 0;
    providers[j.provider ?? '?'] = (providers[j.provider ?? '?'] ?? 0) + 1;
    return j.choices?.[0]?.message?.content ?? '';
  }
}

const parse = (s: string): any => {
  try {
    return JSON.parse(s.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return null;
  }
};

const fill = (tpl: string, v: Record<string, string>): string =>
  tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? '');

const plain = findCodeEnrichment('rishonim.synthesis')!.extractor as any;
const grounded = RISHONIM_SYNTHESIS_GROUNDED.extractor as any;

const STRICT_ADDENDUM = `

ADDITIONAL HARD RULES (attribution):
- Say only what the supplied commentary text of the named commentator says. If a point is in the Gemara, a later daf, or another commentator, do not credit it to the one you are naming; say "the Gemara" or name the right commentator.
- Never name a kind of derivation (gezera shava, hekesh, kal vachomer, binyan av) or a level of law (d'oraita, d'rabbanan) unless that commentator's own words use it. If a commentator only says it is learned from a verse, say exactly that.
- Do not swap whose view is whose, turn a question into an answer, or turn a leniency into a stringency.`;

const numbered = (a: string[]) => a.map((s, i) => `[${i}] ${s}`).join('\n');

function vars(row: any): Record<string, string> {
  return {
    tractate: row.tractate.replace(/_/g, ' '),
    page: row.page,
    mark_input: JSON.stringify(row.instance),
    gemara_he: numbered(row.gemaraHe),
    gemara_en: numbered(row.gemaraEn),
  };
}

async function genPlain(row: any, strict: boolean) {
  const sys = plain.system_prompt + (strict ? STRICT_ADDENDUM : '');
  const out = parse(await chat(sys, fill(plain.user_prompt_template, vars(row))));
  return { synthesis: String(out?.synthesis ?? '') };
}

async function genGrounded(row: any) {
  const out = parse(
    await chat(grounded.system_prompt, fill(grounded.user_prompt_template, vars(row))),
  );
  const sources = attributionSourcesFor(row.instance, row.gemaraHe);
  const g = groundClaims(out?.claims ?? [], sources);
  return { grounded: g, synthesis: composeSynthesis(g), sources };
}

const VERIFY_SYSTEM = `You check claims about Talmud commentary against the commentator's own text. For each numbered claim you get the source's full text (Hebrew, and English where available) and ONE sentence. Decide if the text says what the sentence says.
Answer "ok": false when the sentence reverses the source, swaps whose view it is, turns a question into an answer, turns a leniency into a stringency, states as the source's own something the source only reports and then rejects, or adds a point the text does not make. Minor compression or paraphrase is fine: "ok": true.
Output STRICT JSON: {"verdicts":[{"i":0,"ok":true,"why":"<short reason>"}]}`;

async function verify(row: any, g: ReturnType<typeof groundClaims>) {
  const kept = g.filter((c) => c.ok);
  if (kept.length === 0) return g;
  const comments: any[] = row.instance.fields.comments;
  const textOf = (name: string): string => {
    const n = name.toLowerCase();
    if (n === 'gemara' || n === 'talmud' || n === 'bavli') {
      return `${row.gemaraHe.join(' ')}\n${row.gemaraEn.join(' ')}`;
    }
    const tail = n.split(' ').pop() ?? n;
    return comments
      .filter((c) => c.work.toLowerCase().includes(tail) || n.includes(c.work.toLowerCase()))
      .map((c) => `${c.textHe}\n${c.textEn ?? ''}`)
      .join('\n');
  };
  const body = kept
    .map(
      (c, i) =>
        `### Claim ${i}\nSOURCE: ${c.source}\nSOURCE TEXT:\n${textOf(c.source).slice(0, 14000)}\nSENTENCE: ${c.sentence}`,
    )
    .join('\n\n');
  const out = parse(await chat(VERIFY_SYSTEM, body, 1200));
  const bad = new Set<number>(
    (out?.verdicts ?? []).filter((v: any) => v?.ok === false).map((v: any) => v.i),
  );
  let k = 0;
  return g.map((c) => {
    if (!c.ok) return c;
    const i = k++;
    return bad.has(i)
      ? { ...c, ok: false, reason: 'term-not-in-source' as const, detail: 'verifier' }
      : c;
  });
}

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

const rows: any[] = JSON.parse(readFileSync(poolPath, 'utf8'));
const ids: string[] = JSON.parse(readFileSync(idsPath, 'utf8'));
const want = ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean);

const results = await pool(want, 5, async (row) => {
  const [baseline, promptOnly, g] = await Promise.all([
    QUOTES_ONLY ? { synthesis: '' } : genPlain(row, false),
    QUOTES_ONLY ? { synthesis: '' } : genPlain(row, true),
    genGrounded(row),
  ]);
  const verified = QUOTES_ONLY ? g.grounded : await verify(row, g.grounded);
  console.error('done', row.id);
  return {
    id: row.id,
    cached: row.summary,
    baseline: baseline.synthesis,
    promptOnly: promptOnly.synthesis,
    quotes: g.synthesis,
    verify: composeSynthesis(verified),
    quoteClaims: g.grounded.map(({ source, quote, sentence, ok, reason }) => ({
      source,
      quote,
      sentence,
      ok,
      reason,
    })),
    verifyClaims: verified.map(({ sentence, ok, reason, detail }) => ({
      sentence,
      ok,
      reason,
      detail,
    })),
  };
});
await Bun.write(outPath, JSON.stringify(results, null, 1));
console.error('hosts that answered:', JSON.stringify(providers));
console.error(`wrote ${results.length} rows; OpenRouter spend $${spend.toFixed(4)}`);
