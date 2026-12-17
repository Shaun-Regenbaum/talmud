/**
 * @fileoverview Amud (Talmud page-side) adjacency and iteration.
 *
 * A masechet (tractate) runs over consecutive amudim, starting at 2a (no 1a/1b
 * exists in the printed Vilna edition). Each daf has two sides: 'a' (amud
 * aleph, recto) and 'b' (amud beth, verso). The last daf may end on 'a' only
 * (e.g. Berakhot ends at 64a).
 *
 * We number amudim to match Sefaria's 1-indexed Talmud address system
 * (Daf N amud a = 2N-1, amud b = 2N), so Berakhot 64a = 127, matching
 * Sefaria's reported `schema.lengths[0] = 127` for that tractate.
 */

const START_AMUD = '2a' as const;

/**
 * End amud per tractate (lowercased tractate key). Values sourced from
 * Sefaria's `/api/v2/index/{Tractate}` `schema.lengths[0]` converted back to
 * daf-side notation. To add a new tractate, run:
 *   curl -s "https://www.sefaria.org/api/v2/index/{Tractate}" | jq '.schema.lengths[0]'
 * then convert: last_amud = numberToAmud(<that number>).
 */
export const TRACTATE_END_AMUD: Record<string, string> = {
  berakhot: '64a',
  shabbat: '157b',
  eruvin: '105a',
  pesachim: '121b',
  shekalim: '22b',
  yoma: '88a',
  sukkah: '56b',
  beitzah: '40b',
  'rosh hashanah': '35a',
  taanit: '31a',
  megillah: '32a',
  'moed katan': '29a',
  chagigah: '27a',
  yevamot: '122b',
  ketubot: '112b',
  nedarim: '91b',
  nazir: '66b',
  sotah: '49b',
  gittin: '90b',
  kiddushin: '82b',
  'bava kamma': '119b',
  'bava metzia': '119a',
  'bava batra': '176b',
  sanhedrin: '113b',
  makkot: '24b',
  shevuot: '49b',
  'avodah zarah': '76b',
  horayot: '14a',
  zevachim: '120b',
  menachot: '110a',
  chullin: '142a',
  bekhorot: '61a',
  arakhin: '34a',
  temurah: '34a',
  keritot: '28b',
  meilah: '22a',
  niddah: '73a',
};

/**
 * Last Vilna page per Yerushalmi tractate. The Vilna Yerushalmi starts at 1a.
 * The full "Jerusalem Talmud ..." name keeps these apart from the Bavli
 * tractate of the same name. Unlike TRACTATE_END_AMUD this is keyed by the
 * exact name: every other Yerushalmi check (isYerushalmiTractate, the
 * production block) is exact, so a lowercase lookalike must not pass here and
 * then be treated as a Bavli tractate everywhere else. Berakhot checked against
 * Sefaria's Vilna page index on 2026-12-17.
 */
export const YERUSHALMI_END_PAGE: Readonly<Record<string, string>> = {
  'Jerusalem Talmud Berakhot': '68a',
};

/** Page number counting from 1a = 1, or null for a malformed page. */
function vilnaNumber(page: string): number | null {
  const m = page.match(/^(\d+)([ab])$/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  if (n < 1) return null;
  return n * 2 + (m[2] === 'a' ? -1 : 0);
}

function vilnaPage(n: number): string {
  return `${Math.ceil(n / 2)}${n % 2 === 1 ? 'a' : 'b'}`;
}

/** The Yerushalmi page range as numbers, or null when `tractate` is not a Yerushalmi tractate. */
function yerushalmiExtent(tractate: string): { start: number; end: number } | null {
  const end = Object.hasOwn(YERUSHALMI_END_PAGE, tractate) ? YERUSHALMI_END_PAGE[tractate] : null;
  const endNum = end ? vilnaNumber(end) : null;
  return endNum ? { start: 1, end: endNum } : null;
}

export function amudToNumber(amud: string): number | null {
  const m = amud.match(/^(\d+)([ab])$/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  if (n < 2) return null;
  return n * 2 + (m[2] === 'a' ? -1 : 0);
}

export function numberToAmud(n: number): string | null {
  if (n < 3) return null;
  const daf = Math.ceil(n / 2);
  const side = n % 2 === 1 ? 'a' : 'b';
  return `${daf}${side}`;
}

/**
 * Amud immediately before or after `daf` within the same tractate, or null if
 * outside bounds (before start / past end) or if the tractate bounds are
 * unknown.
 */
export function adjacentAmud(tractate: string, daf: string, delta: -1 | 1): string | null {
  const yer = yerushalmiExtent(tractate);
  if (yer) {
    const cur = vilnaNumber(daf);
    if (cur == null) return null;
    const next = cur + delta;
    return next < yer.start || next > yer.end ? null : vilnaPage(next);
  }
  const end = TRACTATE_END_AMUD[tractate.toLowerCase()];
  if (!end) return null;
  const cur = amudToNumber(daf);
  const endNum = amudToNumber(end);
  const startNum = amudToNumber(START_AMUD);
  if (cur == null || endNum == null || startNum == null) return null;
  const next = cur + delta;
  if (next < startNum || next > endNum) return null;
  return numberToAmud(next);
}

/**
 * Iterate every amud of a tractate from 2a to its end, in order.
 * Yields nothing if the tractate bounds are not registered.
 */
export function* iterAmudim(tractate: string): Generator<string> {
  const yer = yerushalmiExtent(tractate);
  if (yer) {
    for (let n = yer.start; n <= yer.end; n++) yield vilnaPage(n);
    return;
  }
  const end = TRACTATE_END_AMUD[tractate.toLowerCase()];
  if (!end) return;
  const endNum = amudToNumber(end);
  const startNum = amudToNumber(START_AMUD);
  if (endNum == null || startNum == null) return;
  for (let n = startNum; n <= endNum; n++) {
    const a = numberToAmud(n);
    if (a) yield a;
  }
}

/**
 * Whether `page` names a real amud of `tractate`: known tractate, well-formed
 * 'Na'/'Nb' page, and within [2a, end amud]. Note the end amud matters, not
 * just the daf number — Megillah ends at 32a, so "Megillah 32b" is invalid.
 * The gate for the generation entrances (/api/daf-generate, /api/run): an
 * out-of-range page must never spawn a Workflow or a queue job — Sefaria
 * answers such refs with a permanent error object, so every enqueued producer
 * hard-fails on every retry, and the LLM steps bill for a page that doesn't
 * exist.
 */
export function isValidAmud(tractate: string, page: string): boolean {
  const yer = yerushalmiExtent(tractate);
  if (yer) {
    const cur = vilnaNumber(page.trim());
    return cur != null && cur >= yer.start && cur <= yer.end;
  }
  const end = TRACTATE_END_AMUD[tractate.toLowerCase()];
  if (!end) return false;
  const cur = amudToNumber(page.trim());
  const endNum = amudToNumber(end);
  const startNum = amudToNumber(START_AMUD);
  if (cur == null || endNum == null || startNum == null) return false;
  return cur >= startNum && cur <= endNum;
}

/**
 * Clamp a candidate page into the tractate's real range: past the end -> the
 * end amud, before 2a / malformed / unknown tractate -> unchanged (the
 * caller's existing fallback applies). Reader nav uses this so "next" from
 * the last amud stays put instead of walking onto a page that doesn't exist.
 */
export function clampAmud(tractate: string, page: string): string {
  const yer = yerushalmiExtent(tractate);
  if (yer) {
    const cur = vilnaNumber(page.trim());
    if (cur == null) return page;
    return cur > yer.end ? vilnaPage(yer.end) : page.trim();
  }
  const end = TRACTATE_END_AMUD[tractate.toLowerCase()];
  if (!end) return page;
  const cur = amudToNumber(page.trim());
  const endNum = amudToNumber(end);
  if (cur == null || endNum == null) return page;
  return cur > endNum ? end : page.trim();
}
