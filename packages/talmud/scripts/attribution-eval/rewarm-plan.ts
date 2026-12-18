/**
 * Plan (and, only when told to, run) regeneration of cached Rishonim summaries
 * under the grounded recipe.
 *
 *   bun scripts/attribution-eval/rewarm-plan.ts Kiddushin:2a Berakhot:5b ...
 *   bun scripts/attribution-eval/rewarm-plan.ts --file dapim.txt
 *
 * Default is a DRY RUN: it reads the live site, counts how many summaries each
 * daf has, prints an estimated dollar cost, and writes nothing.
 *
 * To actually regenerate, ALL of these are required:
 *   --execute                 turn on writes
 *   --approved-spend <usd>    a ceiling you have approved; the run stops before
 *                             it would pass this estimate
 *   STUDIO_SECRET in the env  the site's admin secret
 * and the site must already run with RISHONIM_GROUNDING=quotes, or the rewarm
 * would just regenerate today's output.
 *
 * What a rewarm does: POST /api/admin/rewarm/rishonim.synthesis/:t/:p evicts
 * rishonim.synthesis AND every producer that depends on it, then regenerates the
 * deep-warm surface. The dependents are listed by this script. Their cost is not
 * in the per-summary estimate, so the plan prints them and --execute needs
 * --include-dependents to proceed.
 */
import { readFileSync } from 'node:fs';

const BASE = process.env.SITE ?? 'https://talmud.dev';
// Measured in the 2026 eval: one grounded generation on DeepSeek V4 Flash cost
// about $0.0006 (plus about $0.0003 for the optional verifier). Override to
// re-price.
const COST_PER_SUMMARY = Number(process.env.COST_PER_SUMMARY ?? '0.0006');

const args = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(name);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const fileArg = opt('--file');
const dapim = [
  ...args.filter((a) => /^[A-Za-z_]+:\d+[ab]$/.test(a)),
  ...(fileArg
    ? readFileSync(fileArg, 'utf8')
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => /^[A-Za-z_]+:\d+[ab]$/.test(l))
    : []),
];
if (dapim.length === 0) {
  console.error('give dapim like Kiddushin:2a, or --file list.txt');
  process.exit(1);
}

const dependents: any = await (await fetch(`${BASE}/api/dependents/rishonim.synthesis`)).json();
const depIds: string[] = dependents?.transitive ?? [];

let total = 0;
const plan: Array<{ daf: string; summaries: number }> = [];
for (const d of dapim) {
  const [t, p] = d.split(':');
  const res = await fetch(`${BASE}/api/daf-view/${t}/${p}`);
  if (!res.ok) {
    console.error('skip', d, res.status);
    continue;
  }
  const view: any = await res.json();
  const n = Object.keys(view.pieces ?? {}).filter((k) =>
    k.startsWith('rishonim.synthesis::'),
  ).length;
  plan.push({ daf: d, summaries: n });
  total += n;
}

const estimate = total * COST_PER_SUMMARY;
console.log(`dapim: ${plan.length}   cached summaries to replace: ${total}`);
console.log(
  `estimated cost of the summaries alone: $${estimate.toFixed(2)} at $${COST_PER_SUMMARY}/summary`,
);
console.log(
  `rewarm also evicts and rebuilds these dependents (not in the estimate): ${depIds.join(', ') || '(none listed)'}`,
);
for (const p of plan.slice(0, 15)) console.log(`  ${p.daf}: ${p.summaries}`);
if (plan.length > 15) console.log(`  ... and ${plan.length - 15} more`);

if (!flag('--execute')) {
  console.log('\nDRY RUN. Nothing was changed.');
  process.exit(0);
}

const ceiling = Number(opt('--approved-spend'));
const secret = process.env.STUDIO_SECRET;
if (!Number.isFinite(ceiling) || ceiling <= 0)
  throw new Error('--execute needs --approved-spend <usd>');
if (!secret) throw new Error('--execute needs STUDIO_SECRET in the environment');
if (!flag('--include-dependents'))
  throw new Error('--execute needs --include-dependents (see above)');
if (estimate > ceiling)
  throw new Error(`estimate $${estimate.toFixed(2)} is over the approved $${ceiling}`);

let spent = 0;
for (const p of plan) {
  if (p.summaries === 0) continue;
  const projected = spent + p.summaries * COST_PER_SUMMARY;
  if (projected > ceiling) {
    console.log(`stopping before ${p.daf}: would pass the approved $${ceiling}`);
    break;
  }
  const [t, pg] = p.daf.split(':');
  const r = await fetch(`${BASE}/api/admin/rewarm/rishonim.synthesis/${t}/${pg}`, {
    method: 'POST',
    headers: { 'x-studio-secret': secret },
  });
  console.log(p.daf, r.status, (await r.text()).slice(0, 120));
  if (r.status === 429 || r.status === 503) break; // paused or out of credit: stop, do not retry
  spent = projected;
  await new Promise((res) => setTimeout(res, 3000)); // one daf at a time
}
console.log(`queued; projected spend $${spent.toFixed(2)} of approved $${ceiling}`);
