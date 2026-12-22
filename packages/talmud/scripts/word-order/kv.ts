// Reading and writing the notes cache through wrangler's own login.
import { spawn } from 'node:child_process';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export type Target = 'production' | 'staging';

function namespace(target: Target): string {
  const toml = readFileSync(join(ROOT, 'wrangler.toml'), 'utf8');
  const table = target === 'staging' ? 'env\\.staging\\.kv_namespaces' : 'kv_namespaces';
  const id = new RegExp(
    `\\[\\[${table}\\]\\]\\nbinding = "CACHE"[\\s\\S]*?\\nid = "([0-9a-f]{32})"`,
  ).exec(toml)?.[1];
  if (!id) throw new Error(`no CACHE namespace for ${target} in wrangler.toml`);
  return id;
}

function wrangler(args: string[], target: Target): Promise<string> {
  return new Promise((ok, fail) => {
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    const p = spawn(
      join(ROOT, 'node_modules/.bin/wrangler'),
      [...args, '--namespace-id', namespace(target), '--remote'],
      { cwd: tmpdir(), env: process.env },
    );
    p.stdin.end();
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => err.push(d));
    p.on('close', (code) =>
      code === 0
        ? ok(Buffer.concat(out).toString('utf8'))
        : fail(new Error(Buffer.concat(err).toString('utf8').slice(0, 300) || `exit ${code}`)),
    );
  });
}

let files = 0;
async function withFile<T>(data: unknown, run: (path: string) => Promise<T>): Promise<T> {
  const path = join(tmpdir(), `word-order-${process.pid}-${files++}.json`);
  writeFileSync(path, JSON.stringify(data));
  try {
    return await run(path);
  } finally {
    unlinkSync(path);
  }
}

/** The JSON object wrangler prints, without the notice it adds after it. */
function firstObject(text: string): Record<string, unknown> {
  const start = text.indexOf('{');
  let depth = 0;
  let quoted = false;
  for (let i = start; i >= 0 && i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '\\') i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  throw new Error('wrangler printed no JSON object');
}

async function retry<T>(run: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await run();
    } catch (err) {
      if (i === 3) throw err;
      await new Promise((r) => setTimeout(r, 1500 * 2 ** i));
    }
  }
}

/** Raw values, exactly as stored. At most 100 keys. Missing keys are left out. */
export async function getRaw(keys: string[], target: Target): Promise<Map<string, string>> {
  const printed = await retry(() =>
    withFile(keys, (path) => wrangler(['kv', 'bulk', 'get', path], target)),
  );
  const out = new Map<string, string>();
  for (const [key, v] of Object.entries(firstObject(printed))) {
    const value = v && typeof v === 'object' && 'value' in v ? (v as { value: unknown }).value : v;
    if (typeof value === 'string') out.set(key, value);
  }
  return out;
}

export interface Put {
  key: string;
  value: string;
}

/** One attempt: the caller must look again before it retries. What staging saves
 *  lasts a day, like everything staging writes for itself. */
export const putRaw = (puts: Put[], target: Target): Promise<string> =>
  withFile(
    target === 'staging' ? puts.map((p) => ({ ...p, expiration_ttl: 86400 })) : puts,
    (path) => wrangler(['kv', 'bulk', 'put', path], target),
  );

export async function pool<T>(
  items: readonly T[],
  n: number,
  run: (item: T, i: number) => Promise<void>,
) {
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++;
        await run(items[i], i);
      }
    }),
  );
}
