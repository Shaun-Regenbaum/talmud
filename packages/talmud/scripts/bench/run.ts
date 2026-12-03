/**
 * Run one model through the benchmark and print a scorecard.
 *
 *   EVAL_MODEL=deepseek/deepseek-v4-flash bun scripts/bench/run.ts out.json
 *   TASKS=rules,abbrev LANGS=en,fr LIMIT=20 EVAL_MODEL=... bun scripts/bench/run.ts out.json
 *
 * Tasks:
 *   planted  is a claim about a commentator supported by the supplied text? (planted errors)
 *   rules    which interpretive rule does a Hebrew/Aramaic passage use?
 *   abbrev   expand a Talmudic abbreviation
 *   holds    which view does each named authority hold? (Beit Yosef debates, private items)
 *   shiur    like kollel, with questions written from shiur transcripts (private items)
 *   frgen    write grounded Rishonim claims in the given language; checked by code
 *
 * Scoring is code (src/lib/eval/score.ts). Costs a few cents per model. The key comes
 * from OPENROUTER_API_KEY or packages/talmud/.dev.vars.
 */
import { existsSync, readFileSync } from 'node:fs';
import {
  attributionSourcesFor,
  composeSynthesis,
  groundClaims,
} from '../../src/lib/check/attribution';
import {
  frenchChecks,
  parseJsonLoose,
  rateWithInterval,
  scoreAbbrev,
  scoreHolds,
  scorePlanted,
  scoreRule,
} from '../../src/lib/eval/score';
import { RISHONIM_SYNTHESIS_GROUNDED } from '../../src/worker/code-marks';

const MODEL = process.env.EVAL_MODEL ?? 'deepseek/deepseek-v4-flash';
const REASONING = JSON.parse(process.env.EVAL_REASONING ?? '{"enabled":false}');
const MAX_TOKENS = Number(process.env.EVAL_MAX_TOKENS ?? 1200);
const TASKS = (process.env.TASKS ?? 'planted,rules,abbrev,frgen').split(',');
const LANGS = (process.env.LANGS ?? 'en,fr').split(',');
const LIMIT = Number(process.env.LIMIT ?? 0); // per task and language; 0 = all
const outPath = process.argv[2] ?? 'bench-out.json';

function key(): string {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  for (const p of ['.dev.vars']) {
    if (!existsSync(p)) continue;
    const m = readFileSync(p, 'utf8').match(/^OPENROUTER_API_KEY=(.+)$/m);
    if (m) return m[1].trim();
  }
  throw new Error('no OPENROUTER_API_KEY');
}
const KEY = key();
let spend = 0;
let judgeSpend = 0;
const providers: Record<string, number> = {};
// The judge marks free-prose answers against a scholar's reference. It is a model from a lab that
// is not among the models under test, and it never sees which model wrote an answer.
const JUDGE = process.env.EVAL_JUDGE ?? 'google/gemini-4-carbon';

async function chat(
  system: string,
  user: string,
  maxTokens = MAX_TOKENS,
  as: { judge?: boolean } = {},
): Promise<{ text: string; ms: number }> {
  const t0 = Date.now();
  for (let attempt = 0; ; attempt++) {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: as.judge ? JUDGE : MODEL,
        temperature: 0,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        // the judge thinks briefly: with the default it spent its whole token budget thinking and returned nothing
        reasoning: as.judge ? { effort: 'low' } : REASONING,
        // EVAL_PROVIDER is the gateway's provider routing block, as the worker sends it (default: none)
        ...(process.env.EVAL_PROVIDER && !as.judge
          ? { provider: JSON.parse(process.env.EVAL_PROVIDER) }
          : {}),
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
      return { text: `ERROR ${r.status} ${(await r.text()).slice(0, 120)}`, ms: Date.now() - t0 };
    }
    const j: any = await r.json();
    if (as.judge) judgeSpend += j.usage?.cost ?? 0;
    else {
      spend += j.usage?.cost ?? 0;
      providers[j.provider ?? '?'] = (providers[j.provider ?? '?'] ?? 0) + 1;
    }
    return { text: j.choices?.[0]?.message?.content ?? '', ms: Date.now() - t0 };
  }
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

const jsonl = (p: string): any[] =>
  readFileSync(p, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((it) => !it.hold);
// A fixed shuffle, so LIMIT takes a mixed sample (the files are ordered by rule and source).
const take = <T>(a: T[]): T[] => {
  if (!LIMIT) return a;
  const b = [...a];
  let x = 12345;
  for (let i = b.length - 1; i > 0; i--) {
    x = (x * 1664525 + 1013904223) >>> 0;
    const j = x % (i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b.slice(0, LIMIT);
};

// ---- prompts ----------------------------------------------------------------------

const FR = (lang: string) => lang === 'fr';

const PLANTED_SYS = {
  en: `You check one claim about Talmud commentary against the supplied texts. The claim credits a point to a named source. Answer STRICT JSON: {"supported": true|false, "why": "<short reason>"}.
"supported" is true only if the named source's own text says it. Answer false if the point is only in another source or in the Gemara, if the claim reverses or changes the meaning (a leniency turned into a stringency, a ruling, whose view it is), or if it names a kind of derivation the source does not use.`,
  fr: `Vous vérifiez une affirmation sur un commentaire du Talmud à partir des textes fournis. L'affirmation attribue un point à une source nommée. Répondez en JSON STRICT : {"supported": true|false, "why": "<courte raison>"}.
"supported" est true seulement si le texte même de la source nommée le dit. Répondez false si le point ne figure que dans une autre source ou dans la Guemara, si l'affirmation inverse ou change le sens (une indulgence transformée en rigueur, une décision, l'auteur d'un avis), ou si elle nomme un type de dérivation que la source n'emploie pas.`,
};

const RULES_SYS = {
  en: `You are given a short passage of Talmud or commentary in Hebrew/Aramaic. Say which interpretive rule it uses or discusses. Answer STRICT JSON: {"rule": "<id>"}. Ids:
- gezera-shava: two verses linked by a shared word
- hekesh: two things joined or compared in one verse
- kal-vachomer: from the lighter case to the weightier
- binyan-av: a rule built from one verse (or two) and applied to others
- ribui-miut: a word that includes more, or one that excludes
- gezerat-hakatuv: a rule the verse simply decrees, with no reason given
- none: none of these
If "___" appears, the word that names the rule was removed; infer it from the content.`,
  fr: `On vous donne un court passage du Talmud ou d'un commentaire, en hébreu/araméen. Dites quelle règle d'interprétation il emploie ou discute. Répondez en JSON STRICT : {"rule": "<id>"}. Identifiants :
- gezera-shava : deux versets reliés par un mot commun (guézéra chava)
- hekesh : deux choses rapprochées ou comparées dans un même verset
- kal-vachomer : du cas léger au cas plus grave
- binyan-av : une règle tirée d'un verset (ou de deux) et appliquée à d'autres cas
- ribui-miut : un mot qui inclut davantage, ou un mot qui exclut
- gezerat-hakatuv : une règle que le verset décrète simplement, sans raison donnée
- none : aucune de ces règles
Si « ___ » apparaît, le mot qui nomme la règle a été retiré ; déduisez-la du contenu.`,
};

const ABBREV_SYS = {
  en: `Expand this abbreviation as it is used in the Talmud and its commentaries. Answer STRICT JSON: {"expansion": "<the full Hebrew or Aramaic words>"}.`,
  fr: `Développez cette abréviation telle qu'elle est employée dans le Talmud et ses commentaires. Répondez en JSON STRICT : {"expansion": "<les mots complets en hébreu ou en araméen>"}.`,
};

// ---- tasks ------------------------------------------------------------------------

interface Row {
  task: string;
  lang: string;
  kind: string;
  id: string;
  ok: boolean;
  ms: number;
  parsed: boolean;
  detail?: unknown;
}

const sources: Record<string, Array<{ name: string; he: string }>> = JSON.parse(
  readFileSync('evals/bench/sources.json', 'utf8'),
);

async function runPlanted(lang: string): Promise<Row[]> {
  const items = take(jsonl('evals/bench/items/planted.jsonl'));
  return pool(items, 8, async (it) => {
    const texts = (sources[it.seg] ?? []).map((s) => `### ${s.name}\n${s.he}`).join('\n\n');
    const claim = FR(lang)
      ? `AFFIRMATION : ${it.claim.source} : ${it.claim.sentence}`
      : `CLAIM: ${it.claim.source}: ${it.claim.sentence}`;
    const { text, ms } = await chat(PLANTED_SYS[FR(lang) ? 'fr' : 'en'], `${texts}\n\n${claim}`);
    const p = parseJsonLoose(text);
    return {
      task: 'planted',
      lang,
      kind: it.kind,
      id: it.id,
      ok: p ? scorePlanted(p.supported, it.key) : false,
      ms,
      parsed: !!p,
    };
  });
}

async function runRules(lang: string): Promise<Row[]> {
  const items = take(jsonl('evals/bench/items/rules.jsonl'));
  return pool(items, 8, async (it) => {
    const { text, ms } = await chat(RULES_SYS[FR(lang) ? 'fr' : 'en'], it.text);
    const p = parseJsonLoose(text);
    return {
      task: 'rules',
      lang,
      kind: it.tier,
      id: it.id,
      ok: p ? scoreRule(p.rule, it.key) : false,
      ms,
      parsed: !!p,
      detail: p?.rule,
    };
  });
}

async function runAbbrev(lang: string): Promise<Row[]> {
  const items = take(jsonl('evals/bench/items/abbrev.jsonl'));
  return pool(items, 8, async (it) => {
    const { text, ms } = await chat(ABBREV_SYS[FR(lang) ? 'fr' : 'en'], it.abbr);
    const p = parseJsonLoose(text);
    return {
      task: 'abbrev',
      lang,
      kind: 'abbrev',
      id: it.id,
      ok: p ? scoreAbbrev(p.expansion, it.key) : false,
      ms,
      parsed: !!p,
      detail: p?.expansion,
    };
  });
}

const HOLDS_SYS = {
  en: `You are given a passage of the Tur and Beit Yosef in Hebrew, a numbered list of views on one question, and a list of authorities the passage names. For each authority, say which numbered view that authority holds, according to the passage. Answer STRICT JSON: {"holds": {"<authority number>": <view number>}}. Give every authority one view number.`,
  fr: `On vous donne un passage du Tour et du Beit Yossef en hébreu, une liste numérotée d'avis sur une question, et la liste des autorités que le passage nomme. Pour chaque autorité, dites quel avis numéroté elle soutient, d'après le passage. Répondez en JSON STRICT : {"holds": {"<numéro de l'autorité>": <numéro de l'avis>}}. Donnez un numéro d'avis à chaque autorité.`,
};

// One call per debate, one row per authority placed. Items live in evals/bench/private (git-ignored).
async function runHolds(lang: string): Promise<Row[]> {
  const items = take(jsonl('evals/bench/private/holds.jsonl'));
  const rows = await pool(items, 8, async (it) => {
    const views = it.views.map((v: string, i: number) => `${i}. ${v}`).join('\n');
    // Authorities are numbered, so a name with a Hebrew quote mark never has to be written back as a JSON key.
    const names = Object.keys(it.key);
    const who = names.map((n, i) => `${i}. ${n}`).join('\n');
    const label = FR(lang)
      ? { q: 'QUESTION', v: 'AVIS', a: 'AUTORITÉS' }
      : { q: 'QUESTION', v: 'VIEWS', a: 'AUTHORITIES' };
    const { text, ms } = await chat(
      HOLDS_SYS[FR(lang) ? 'fr' : 'en'],
      `${it.text}\n\n${label.q}: ${it.title}\n${label.v}:\n${views}\n${label.a}:\n${who}`,
      1500,
    );
    const p = parseJsonLoose(text);
    const given = (p?.holds ?? {}) as Record<string, unknown>;
    const byName = Object.fromEntries(names.map((n, i) => [n, given[String(i)]]));
    const marks = scoreHolds(byName, it.key);
    return Object.entries(marks).map(([name, ok]) => ({
      task: 'holds',
      lang,
      kind: `${it.views.length}-views`,
      id: `${it.id}.${name}`,
      ok,
      ms,
      parsed: !!p,
      detail: byName[name],
    }));
  });
  return rows.flat();
}

// ---- Kollel Iyun HaDaf review questions (private items; the Kollel's own answers are the key) ----

const KOLLEL_SYS = {
  en: `You are given one daf of Talmud in Hebrew/Aramaic (Gemara, Rashi, Tosafot) and a review question about it. Answer the question from these texts, in English, in one to three sentences. Answer STRICT JSON: {"answer": "<your answer>"}.`,
  fr: `On vous donne un daf du Talmud en hébreu/araméen (Guemara, Rachi, Tossafot) et une question de révision à son sujet. Répondez à la question d'après ces textes, en français, en une à trois phrases. Répondez en JSON STRICT : {"answer": "<votre réponse>"}.`,
};

const JUDGE_SYS = `You mark one answer to a Talmud review question. You are given the question, a reference answer written by a scholar, and a candidate answer. Say whether the candidate gives the same substance as the reference. Wording and language may differ, and extra correct detail is fine.
- "correct": it states the point the reference states.
- "partial": it has part of the point, or the right point plus a wrong claim that changes the meaning.
- "wrong": it misses the point, answers a different question, or says the opposite.
Answer STRICT JSON: {"verdict": "correct" | "partial" | "wrong"}.`;

const kollelContext: Record<string, Record<string, Record<string, string>>> = existsSync(
  'evals/bench/private/kollel-context.json',
)
  ? JSON.parse(readFileSync('evals/bench/private/kollel-context.json', 'utf8'))
  : {};

// Questions that lean on the one before ("Then why ...") cannot be answered alone.
const NEEDS_PRIOR = /^(then|and|but|so|now|also|in that case|if so|why not|what else)\b/i;
const kollelItems = (file = 'kollel.jsonl'): any[] =>
  jsonl(`evals/bench/private/${file}`).filter((it) => !NEEDS_PRIOR.test(it.question));

async function judge(question: string, key: string, answer: string, tries = 1): Promise<string> {
  const { text } = await chat(
    JUDGE_SYS,
    `QUESTION: ${question}\n\nREFERENCE ANSWER: ${key}\n\nCANDIDATE ANSWER: ${answer}`,
    600,
    { judge: true },
  );
  const v = String(parseJsonLoose(text)?.verdict ?? '').toLowerCase();
  if (v === 'correct' || v === 'partial' || v === 'wrong') return v;
  return tries > 0 ? judge(question, key, answer, tries - 1) : 'unparsed';
}

async function runKollel(lang: string, file = 'kollel.jsonl', task = 'kollel'): Promise<Row[]> {
  const items = take(kollelItems(file));
  return pool(items, 4, async (it) => {
    const ctx = kollelContext[it.daf] ?? {};
    const daf = it.daf.split('.').pop();
    const texts = ['a', 'b']
      .flatMap((am) =>
        (['gemara', 'rashi', 'tosafot'] as const).map(
          (k) => `### ${k} ${daf}${am}\n${ctx[am]?.[k] ?? ''}`,
        ),
      )
      .join('\n\n');
    const { text, ms } = await chat(
      KOLLEL_SYS[FR(lang) ? 'fr' : 'en'],
      `${texts}\n\n${FR(lang) ? 'QUESTION' : 'QUESTION'}: ${it.question}`,
      800,
    );
    const p = parseJsonLoose(text);
    const ans = typeof p?.answer === 'string' ? p.answer : '';
    const verdict = ans ? await judge(it.question, it.key, ans) : 'unparsed';
    return {
      task,
      lang,
      kind: it.daf.split('.')[0],
      id: it.id,
      ok: verdict === 'correct',
      ms,
      parsed: !!p && verdict !== 'unparsed',
      // a reply that is not an answer is kept, so a failed call can be told apart from a wrong answer
      detail: { verdict, answer: ans, ...(ans ? {} : { reply: text.slice(0, 160) }) },
    };
  });
}

// Check the judge itself. A reference answer judged against itself should be "correct"; a reference
// answer to a different question on the same daf should be "wrong". No model under test is involved.
async function runJudgeCheck(_lang: string): Promise<Row[]> {
  const items = take(kollelItems());
  const rows = await pool(items, 6, async (it) => {
    const other = items[(items.indexOf(it) + 7) % items.length];
    const pos = await judge(it.question, it.key, it.key);
    const neg = await judge(it.question, it.key, other.key);
    return [
      {
        task: 'judgecheck',
        lang: 'en',
        kind: 'same-answer',
        id: `${it.id}.pos`,
        ok: pos === 'correct',
        ms: 0,
        parsed: pos !== 'unparsed',
        detail: pos,
      },
      {
        task: 'judgecheck',
        lang: 'en',
        kind: 'other-answer',
        id: `${it.id}.neg`,
        ok: neg === 'wrong',
        ms: 0,
        parsed: neg !== 'unparsed',
        detail: neg,
      },
    ];
  });
  return rows.flat();
}

const FR_DIRECTIVE = readFileSync('evals/bench/french-directive.txt', 'utf8');
const grounded = RISHONIM_SYNTHESIS_GROUNDED.extractor as any;
const fill = (tpl: string, v: Record<string, string>): string =>
  tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? '');
const numbered = (a: string[]) => a.map((s, i) => `[${i}] ${s}`).join('\n');

async function runFrgen(lang: string): Promise<Row[]> {
  const cases = take(JSON.parse(readFileSync('evals/attribution/cases.json', 'utf8')) as any[]);
  return pool(cases, 6, async (c) => {
    const instance = { fields: { comments: c.comments } };
    const vars = {
      tractate: c.tractate.replace(/_/g, ' '),
      page: c.page,
      mark_input: JSON.stringify(instance),
      gemara_he: numbered(c.gemaraHe),
      gemara_en: numbered(c.gemaraEn),
    };
    const system = grounded.system_prompt + (FR(lang) ? FR_DIRECTIVE : '');
    const { text, ms } = await chat(system, fill(grounded.user_prompt_template, vars), 1800);
    const p = parseJsonLoose(text);
    const srcs = attributionSourcesFor(instance, c.gemaraHe);
    const g = groundClaims((p as any)?.claims ?? [], srcs);
    const kept = g.filter((x) => x.ok);
    const prose = composeSynthesis(g);
    const srcHe = srcs.map((s) => s.he).join(' ');
    const fr = FR(lang) ? frenchChecks(prose, srcHe) : null;
    return {
      task: 'frgen',
      lang,
      kind: 'all',
      id: c.id,
      // right = at least one claim survives the quote check, and (French) the prose passes the French checks
      ok: kept.length > 0 && (fr ? fr.ok : true),
      ms,
      parsed: !!p,
      detail: {
        claims: g.length,
        kept: kept.length,
        french: fr && {
          share: Number(fr.frenchShare.toFixed(2)),
          forbidden: fr.forbiddenSpellings,
          hebrewFirst: fr.hebrewFirstViolations,
          informalYou: fr.informalYou,
          invented: fr.invented.length,
        },
        text: prose,
      },
    };
  });
}

// ---- main ---------------------------------------------------------------------------

const runners: Record<string, (lang: string) => Promise<Row[]>> = {
  planted: runPlanted,
  rules: runRules,
  abbrev: runAbbrev,
  holds: runHolds,
  kollel: (lang) => runKollel(lang),
  shiur: (lang) => runKollel(lang, 'shiur.jsonl', 'shiur'),
  judgecheck: runJudgeCheck,
  frgen: runFrgen,
};

const all: Row[] = [];
for (const t of TASKS) {
  for (const lang of LANGS) {
    const rows = await runners[t](lang);
    all.push(...rows);
    console.error(`${t}/${lang}: ${rows.filter((r) => r.ok).length}/${rows.length}`);
  }
}

await Bun.write(
  outPath,
  JSON.stringify({ model: MODEL, reasoning: REASONING, spend, judgeSpend, rows: all }, null, 1),
);

const groups = new Map<string, Row[]>();
for (const r of all) {
  for (const k of [`${r.task} ${r.lang} ${r.kind}`, `${r.task} ${r.lang} ALL`]) {
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
}
console.log('providers that answered:', JSON.stringify(providers));
console.log(
  `model ${MODEL}  spend $${spend.toFixed(4)}` +
    (judgeSpend ? `  judge ${JUDGE} $${judgeSpend.toFixed(4)}` : ''),
);
for (const [k, rs] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
  const s = rateWithInterval(rs.map((r) => r.ok));
  const ms = Math.round(rs.reduce((a, r) => a + r.ms, 0) / rs.length);
  const bad = rs.filter((r) => !r.parsed).length;
  console.log(
    `${k.padEnd(28)} n=${String(s.n).padStart(3)}  ${(s.rate * 100).toFixed(0).padStart(3)}%  [${(s.lo * 100).toFixed(0)}-${(s.hi * 100).toFixed(0)}]  ${ms}ms  unparsed=${bad}`,
  );
}
