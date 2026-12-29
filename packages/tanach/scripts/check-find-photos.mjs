#!/usr/bin/env bun
/**
 * Look at every find's photo and decide whether it helps.
 *
 * The photos in the finds list came from each Wikipedia article's lead image.
 * Some are the object itself. Some are a map, an aerial view of a modern town,
 * or a different object altogether (the royal steward's tomb once showed a
 * monument from the Louvre). A reader cannot tell which, so a model that can
 * see looks at each one and answers three plain questions:
 *
 *   - what does the picture actually show?
 *   - is that the find, something close to it, or not it at all?
 *   - does it help a reader, and does it still read at thumbnail size?
 *
 * The answers are saved in src/lib/findPhotos.ts and the reader follows them:
 * a photo that helps is shown, one that only reads large is shown in the
 * opened find, and the rest give way to an icon.
 *
 * Run it after adding a find or changing a photo:
 *
 *   OPENROUTER_API_KEY=... bun packages/tanach/scripts/check-find-photos.mjs
 *
 * It only checks photos it has not checked (by address). `--all` rechecks
 * every one, and so drops any verdict changed by hand. `--dry` prints the verdicts without saving. About half a cent a
 * photo. tests/find-photos.test.ts fails while any photo is unchecked.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHAEOLOGY_CATALOG } from '../src/lib/archaeology.ts';
import { findCard, findThumb } from '../src/lib/findCards.ts';
import { FIND_PHOTOS } from '../src/lib/findPhotos.ts';

const MODEL = 'anthropic/claude-opus-5.6';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../src/lib/findPhotos.ts');
const all = process.argv.includes('--all');
const dry = process.argv.includes('--dry');
const key = process.env.OPENROUTER_API_KEY;
if (!key) {
  console.error('OPENROUTER_API_KEY is not set.');
  process.exit(1);
}

const SYSTEM = [
  'You check photographs for a list of archaeological finds on a Torah study site.',
  'For each find you are given its name, a description, and one photograph.',
  'Look at the photograph itself. Do not assume it shows what the name says: these',
  'photographs were picked by a script and some are of the wrong thing.',
  '',
  'Answer in JSON:',
  '- "shows": one plain sentence saying what the photograph actually shows.',
  '- "match": "the-find" if it shows the object, inscription, text or place itself;',
  '  "related" if it shows something close that still pictures the find (the site an',
  '  object came from, a drawing or reconstruction of it, a tablet from the same',
  '  archive); "not-it" if it is a map, a diagram of something else, a modern town,',
  '  a different object, or a generic picture.',
  '- "helps": true if a reader would picture or understand this find better with',
  '  this photograph beside it. A map outline, a blurry scan or a photo of somewhere',
  '  else does not help.',
  '- "readsSmall": true if, cropped to a small square the size of a thumbnail, it',
  '  would still read as something specific. A page of tiny writing or a wide',
  '  landscape with a small subject does not.',
  '- "why": one short sentence giving the reason for "match" and "helps".',
].join('\n');

const SCHEMA = {
  name: 'photo_check',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['shows', 'match', 'helps', 'readsSmall', 'why'],
    properties: {
      shows: { type: 'string' },
      match: { type: 'string', enum: ['the-find', 'related', 'not-it'] },
      helps: { type: 'boolean' },
      readsSmall: { type: 'boolean' },
      why: { type: 'string' },
    },
  },
};

/** Where the reader may show the photo, from the model's answers. */
function useFor(v) {
  if (v.match === 'not-it' || !v.helps) return 'none';
  return v.readsSmall ? 'list' : 'detail';
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Never let the key into a log line, whatever an error message echoes back. */
const safe = (text) => String(text).split(key).join('[key]');

async function photoAsDataUrl(url) {
  // Photos come from Wikimedia and nowhere else. This also keeps a stray
  // file: address in the catalog from sending a local file to the model.
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('wikimedia.org')) {
    throw new Error(`not a Wikimedia photo: ${parsed.protocol}//${parsed.hostname}`);
  }
  // Wikimedia answers 429 when photos are asked for too fast. Wait and ask again.
  let res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (photo check)' } });
  for (let tries = 0; res.status === 429 && tries < 3; tries++) {
    await sleep(20000);
    res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (photo check)' } });
  }
  if (!res.ok) throw new Error(`photo ${res.status}`);
  const type = (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0];
  const bytes = Buffer.from(await res.arrayBuffer());
  return `data:${type};base64,${bytes.toString('base64')}`;
}

async function check(find) {
  const card = findCard(find, 'en');
  const text = [
    `Find: ${card.title}`,
    `Formal name: ${find.nameEn}`,
    `What it is: ${find.factEn}`,
    `Where it was found or is kept: ${find.whereEn}`,
  ].join('\n');
  const image = await photoAsDataUrl(findThumb(find, 500));
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      max_tokens: 500,
      response_format: { type: 'json_schema', json_schema: SCHEMA },
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: [
            { type: 'text', text },
            { type: 'image_url', image_url: { url: image } },
          ],
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`model ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  const raw = String(body.choices?.[0]?.message?.content ?? '');
  const answer = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  // Checked here, before anything is kept: a half answer must not replace a
  // good verdict or reach the saved file.
  const ok =
    answer &&
    typeof answer.shows === 'string' &&
    answer.shows.trim() &&
    typeof answer.why === 'string' &&
    answer.why.trim() &&
    ['the-find', 'related', 'not-it'].includes(answer.match) &&
    typeof answer.helps === 'boolean' &&
    typeof answer.readsSmall === 'boolean';
  if (!ok) throw new Error('the model left out part of its answer');
  return { answer, cost: body.usage?.cost ?? 0 };
}

const verdicts = { ...FIND_PHOTOS };
// A find whose photo was removed, or a find that is gone, has no verdict.
for (const id of Object.keys(verdicts)) {
  const find = ARCHAEOLOGY_CATALOG.find((f) => f.id === id);
  if (!find?.imageUrl) delete verdicts[id];
}
let spent = 0;
for (const find of ARCHAEOLOGY_CATALOG) {
  if (!find.imageUrl) continue;
  const known = verdicts[find.id];
  if (!all && known && known.photo === find.imageUrl) continue;
  try {
    const { answer, cost } = await check(find);
    spent += Number(cost) || 0;
    verdicts[find.id] = {
      photo: find.imageUrl,
      use: useFor(answer),
      match: answer.match,
      shows: answer.shows.trim(),
      why: answer.why.trim(),
    };
    console.log(
      `${useFor(answer).padEnd(6)} ${answer.match.padEnd(8)} ${find.id}: ${answer.shows}`,
    );
  } catch (err) {
    console.error(`FAILED ${find.id}: ${safe(err.message)}`);
  }
  await sleep(6000);
}

const ordered = Object.fromEntries(
  ARCHAEOLOGY_CATALOG.filter((f) => verdicts[f.id]).map((f) => [f.id, verdicts[f.id]]),
);
const source = `/**
 * Whether each find's photo helps, as judged by a model that looked at it.
 *
 * WRITTEN BY scripts/check-find-photos.mjs. Do not edit by hand, with one
 * exception: to overrule a verdict, change its "use" and say why in "why".
 * The script keeps a verdict as long as the photo's address is the same.
 *
 *   use "list"   the photo shows the find and reads at thumbnail size
 *   use "detail" it helps, but only at full size: shown in the opened find
 *   use "none"   it is not the find, or does not help: the reader shows an icon
 */

export type FindPhotoUse = 'list' | 'detail' | 'none';

export interface FindPhotoVerdict {
  /** The photo that was looked at. A different address needs a new look. */
  photo: string;
  use: FindPhotoUse;
  match: 'the-find' | 'related' | 'not-it';
  /** What the photo actually shows. */
  shows: string;
  why: string;
}

export const FIND_PHOTOS: Readonly<Record<string, FindPhotoVerdict>> = ${JSON.stringify(ordered, null, 2)};
`;
console.log(`\n${Object.keys(ordered).length} photos have a verdict. Spent $${spent.toFixed(3)}.`);
if (dry) {
  console.log('(dry run: nothing saved)');
} else {
  writeFileSync(OUT, source);
  // The file is checked by the linter like any other, so leave it formatted.
  try {
    execFileSync('pnpm', ['exec', 'biome', 'format', '--write', OUT], { stdio: 'ignore' });
  } catch {
    // Unformatted, the file fails the lint check. Say so and do not pass.
    console.error(
      'Saved, but could not format the file. Run: pnpm exec biome format --write src/lib/findPhotos.ts',
    );
    process.exitCode = 1;
  }
}
