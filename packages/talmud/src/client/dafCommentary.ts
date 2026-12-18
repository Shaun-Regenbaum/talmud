import type { TalmudPageData } from '../lib/sefref';

export type ReaderDaf = TalmudPageData & {
  commentaryPending?: boolean;
  mainSegmentsHe?: string[];
  mainSegmentsEn?: string[];
};

/** Keep the text and segment coordinates the reader has already opened. */
export function withCommentaryLinks(initial: ReaderDaf, complete: ReaderDaf): ReaderDaf {
  const merge = (side: 'rashi' | 'tosafot') => {
    const original = initial[side];
    const incoming = complete[side];
    if (!original || !incoming) return original;
    // Do not attach links from a fallback source to a different printed column.
    if (original.hebrew !== incoming.hebrew) return original;
    return { ...original, pieces: incoming.pieces, pieceKeys: incoming.pieceKeys };
  };
  const recoverSegments =
    !initial.mainSegmentsHe?.length && initial.mainText.hebrew === complete.mainText.hebrew;
  return {
    ...initial,
    commentaryPending: false,
    ...(recoverSegments
      ? {
          mainSegmentsHe: complete.mainSegmentsHe,
          mainSegmentsEn: complete.mainSegmentsEn,
        }
      : {}),
    rashi: merge('rashi'),
    tosafot: merge('tosafot'),
  };
}
