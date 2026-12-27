/**
 * The halacha reads for a daf: GET /api/derivation/:tractate/:page (which
 * gemara sources a codified ruling derives from),
 * GET /api/halacha-text/:tractate/:page (the codifier texts themselves, in
 * lineage order, plus optional Shulchan Aruch commentaries), and
 * GET /api/sa-commentary?ref=... (cached Shulchan Aruch commentaries for a
 * single siman/seif). All are deterministic reads over cached Sefaria bundles.
 *
 * Moved here from index.ts unchanged. Registration order is preserved, and
 * tests/worker-route-table.test.ts pins it.
 */

import type { Hono } from 'hono';
import {
  buildCodificationChain,
  buildDerivation,
  cleanCodeText,
  codesForLines,
} from '../../lib/halacha/codifiers';
import type { SaCommentaryBundle } from '../../lib/sefref';
import { getCodeSourcesCached, getHalachaRefsCached, getSaCommentaryCached } from '../source-cache';
import type { Bindings } from '../types';

const MAX_SA_COMMENTARY_REFS = 4;

interface CleanSaCommentary {
  ref: string;
  hebrew: string;
  english: string;
}

function cleanSaCommentaryBundle(bundle: SaCommentaryBundle): Record<string, CleanSaCommentary> {
  const out: Record<string, CleanSaCommentary> = {};
  for (const [book, snip] of Object.entries(bundle)) {
    const hebrew = cleanCodeText(snip.hebrew);
    const english = cleanCodeText(snip.english);
    if (!hebrew && !english) continue;
    out[book] = { ref: snip.ref, hebrew, english };
  }
  return out;
}

export function registerHalachaRoutes(app: Hono<{ Bindings: Bindings }>): void {
  // Halacha "where it comes from": the gemara sources a codified ruling derives
  // from. Deterministic — reverse Sefaria /api/related on the code ref, classified
  // + deduped by buildDerivation, with the current daf marked. Read-only, no LLM.
  // Accepts one or more `ref` query params (the codifier refs the card already
  // holds), merges their sources.
  app.get('/api/derivation/:tractate/:page', async (c) => {
    const tractate = c.req.param('tractate');
    const page = c.req.param('page');
    // Cap the ref count: `ref` is an unbounded query param, and a cache MISS turns
    // each into a Sefaria subrequest — an unbounded `Promise.all` over them is a
    // subrequest-exhaustion / DoS vector on this public GET. A daf's halacha card
    // sends only its handful of codifier refs, so 50 is far above real use.
    const refs = (c.req.queries('ref') ?? []).slice(0, 50);
    if (refs.length === 0) return c.json({ sources: [] });
    const linkLists = await Promise.all(refs.map((r) => getCodeSourcesCached(c.env.CACHE, r)));
    const sources = buildDerivation(linkLists.flat(), { tractate, page });
    return c.json({ sources });
  });

  // Halacha codes: the codifier texts behind a halacha card, from the
  // halacha-refs bundle (already cached — it grounds the codification
  // enrichment). Read-only, no LLM.
  //   nodes — every codifier ref Sefaria links to the daf, in lineage order
  //           (Rambam → Tur → Shulchan Aruch + secondary glosses).
  //   codes — with ?start=&end= (a topic's 0-indexed daf lines): only the
  //           Rambam / Tur / Shulchan Aruch refs linked to those lines, with the
  //           Mechaber's words and the Rema's glosses split apart. This is the
  //           list the halacha card shows.
  //   saCommentaries — with ?commentaries=1: cached Shulchan Aruch commentaries
  //           (Mishnah Berurah, Biur Halacha, Taz, Shach, Kaf HaChayim, Beur
  //           HaGra, Pitchei Teshuva, Ketzot, Netivot, etc.) for up to 4 linked
  //           Shulchan Aruch refs.
  app.get('/api/halacha-text/:tractate/:page', async (c) => {
    const tractate = c.req.param('tractate');
    const page = c.req.param('page');
    if (!c.env.CACHE) return c.json({ error: 'CACHE unavailable' }, 503);
    const wantCommentaries = c.req.query('commentaries') === '1';
    const bundle = await getHalachaRefsCached(c.env.CACHE, tractate, page).catch(() => undefined);
    const nodes = buildCodificationChain(bundle, { includeSecondary: true }).map((n) => ({
      id: n.id,
      label: n.label,
      short: n.short,
      tier: n.tier,
      einMishpat: n.einMishpat,
      refs: n.refs.map((r) => ({
        ref: r.ref,
        hebrew: cleanCodeText(r.hebrew),
        english: cleanCodeText(r.english),
        einMishpat: !!r.einMishpat,
      })),
    }));
    const start = Number.parseInt(c.req.query('start') ?? '', 10);
    const endQ = Number.parseInt(c.req.query('end') ?? '', 10);
    const hasRange = Number.isFinite(start) && start >= 0;
    const end = hasRange ? (Number.isFinite(endQ) && endQ >= start ? endQ : start) : 0;
    const codes = hasRange ? codesForLines(bundle, { start, end }) : undefined;

    let saCommentaries:
      | Array<{ saRef: string; commentaries: Record<string, CleanSaCommentary> }>
      | undefined;
    if (wantCommentaries) {
      const saNode = (codes ?? nodes).find((n) => n.id === 'shulchan-aruch');
      const saRefs = (saNode?.refs ?? [])
        .map((r) => r.ref)
        .filter((ref, idx, arr) => ref && arr.indexOf(ref) === idx)
        .slice(0, MAX_SA_COMMENTARY_REFS);
      saCommentaries = await Promise.all(
        saRefs.map(async (saRef) => {
          const raw = await getSaCommentaryCached(c.env.CACHE, saRef).catch(() => ({}));
          return { saRef, commentaries: cleanSaCommentaryBundle(raw) };
        }),
      );
    }

    return c.json({
      tractate,
      page,
      nodes,
      ...(codes !== undefined ? { codes } : {}),
      ...(saCommentaries !== undefined ? { saCommentaries } : {}),
    });
  });

  // Shulchan Aruch commentaries for a single Shulchan Aruch ref (e.g.
  // "Shulchan Arukh, Orach Chayim 671:1"). Cached per ref in KV; read-only,
  // no LLM. Returns Mishnah Berurah, Biur Halacha, Beur HaGra, Magen Avraham,
  // Taz, Shach, Kaf HaChayim, Pitchei Teshuva, Beit Shmuel, Chelkat Mechokek,
  // Sema, Ketzot HaChoshen, Netivot HaMishpat, Eliyah Rabbah, and others.
  app.get('/api/sa-commentary', async (c) => {
    const ref = (c.req.query('ref') ?? '').trim();
    if (!ref || ref.length > 120) {
      return c.json({ error: 'missing or invalid ref' }, 400);
    }
    if (!c.env.CACHE) return c.json({ error: 'CACHE unavailable' }, 503);
    try {
      const raw = await getSaCommentaryCached(c.env.CACHE, ref);
      return c.json({ ref, commentaries: cleanSaCommentaryBundle(raw) });
    } catch (err) {
      return c.json({ error: String(err).slice(0, 200), ref }, 502);
    }
  });
}
