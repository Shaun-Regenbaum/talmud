import { boldDibburHamatchil, boldSectionOpeners } from './boldOpeners';
import type { ReaderDaf } from './dafCommentary';
import { ensureMasechetIncipit } from './ensureMasechetIncipit';
import { injectHadran } from './injectHadran';
import { injectSegmentMarkers } from './injectSegmentMarkers';
import { tokenizeHebrewHtml } from './tokenize';

export interface PreparedDafTexts {
  main: string;
  inner: string;
  outer: string;
  mainSegs: string[];
  /** How the Sefaria segments lined up with the printed words, when there were any. */
  align?: { ms: number; stats: ReturnType<typeof injectSegmentMarkers>['stats'] };
}

/**
 * The daf's three columns as the reader draws them before any notes are
 * added: words split into tappable spans, section openers and the first words
 * of each Rashi and Tosafot in bold, Sefaria's segments marked on the words.
 * The reader and the tool that measures each page's shape both use this, so
 * the shape saved for a page fits the text the reader shows.
 */
export function prepareDafTexts(d: ReaderDaf, firstPageOfTractate: boolean): PreparedDafTexts {
  let main = tokenizeHebrewHtml(boldSectionOpeners(d.mainText.hebrew));
  // When Sefaria provided per-piece arrays, wrap each piece with a
  // .daf-comm-piece[data-piece-key][data-comm="rashi|tosafot"] span so the
  // commentary↔daf anchor click handler can highlight specific Rashi /
  // Tosafot pieces (rather than the whole column). Falls back to the
  // joined hebrew string when pieces aren't available. The key is
  // Sefaria's 1-based "S:P" ref position ("segment 11, piece 1" →
  // "11:1") so it maps directly to the related-links ref shape. When
  // pieceKeys is missing (pre-v5 cache), we omit the attribute — the
  // click handler treats that as "no anchor data".
  const wrapPieces = (
    pieces: string[] | undefined,
    pieceKeys: string[] | undefined,
    joined: string,
    comm: 'rashi' | 'tosafot',
  ): string => {
    if (!pieces || pieces.length === 0) return tokenizeHebrewHtml(joined);
    return tokenizeHebrewHtml(
      pieces
        .map((p, i) => {
          const key = pieceKeys?.[i];
          const keyAttr = key ? ` data-piece-key="${key}"` : '';
          return `<span class="daf-comm-piece" data-comm="${comm}"${keyAttr}>${boldDibburHamatchil(p)}</span>`;
        })
        .join(' '),
    );
  };
  let inner = d.rashi ? wrapPieces(d.rashi.pieces, d.rashi.pieceKeys, d.rashi.hebrew, 'rashi') : '';
  let outer = d.tosafot
    ? wrapPieces(d.tosafot.pieces, d.tosafot.pieceKeys, d.tosafot.hebrew, 'tosafot')
    : '';

  // First word of the masechet (Bavli 2a, Yerushalmi 1a) renders as a
  // centered block incipit. Source HTML from HebrewBooks inconsistently marks
  // this word with `.gdropcap` — the helper adds it when missing.
  if (firstPageOfTractate) {
    main = ensureMasechetIncipit(main);
  }

  // Sefaria segment alignment — tag each .daf-word in the main column with
  // `data-seg="<idx>"` so commentary anchors (Rashi/Tosafot/others) can be
  // resolved into concrete span ranges for highlighting.
  const mainSegs = (d as unknown as { mainSegmentsHe?: string[] }).mainSegmentsHe ?? [];
  let align: PreparedDafTexts['align'];
  if (mainSegs.length > 0) {
    const t0 = performance.now();
    const { html, stats } = injectSegmentMarkers(main, mainSegs);
    main = html;
    align = { ms: Math.round(performance.now() - t0), stats };
  }

  // Chapter-closing formula "הדרן עלך ..." renders as its own centered
  // line at a larger size. Applied to the main column AND the commentaries
  // (Rashi/Tosafot can carry their own chapter boundary when a commentary
  // run wraps from one chapter into the next). Runs before section /
  // rabbi injection so the hadran wrapper is stable.
  main = injectHadran(main);
  if (inner) inner = injectHadran(inner);
  if (outer) outer = injectHadran(outer);

  return { main, inner, outer, mainSegs, align };
}
