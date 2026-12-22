/**
 * Load Sefaria references (Bavli daf, Mishnah, Tanach, Halacha, commentaries)
 * and Sefaria source sheets into generic SourceDocuments.
 *
 * Uses @corpus/core/sefaria/client's v3 bilingual endpoint so every segment
 * carries original Hebrew/Aramaic (`text`) alongside English (`altText`).
 */

import {
  flattenPieces,
  pickV3Version,
  SEFARIA_API_BASE,
  type SefariaV3Response,
} from '@corpus/core/sefaria/client';
import { stripHtml } from '../text/normalize.ts';
import type { SourceDocument, SourceSegment } from '../types.ts';

export interface SefariaLoadOptions {
  /** Also fetch `Rashi on <ref>` as a commentary document. */
  includeRashi?: boolean;
  /** Also fetch `Tosafot on <ref>` as a commentary document. */
  includeTosafot?: boolean;
  /** Also fetch `Bartenura on <ref>` as a commentary document (for Mishnah). */
  includeBartenura?: boolean;
  /** Optional fetch override for tests. */
  fetchImpl?: typeof fetch;
}

interface SefariaV3Full extends SefariaV3Response {
  heRef?: string;
  sectionRef?: string;
  sections?: number[];
  toSections?: number[];
  error?: string;
}

async function fetchV3(ref: string, fetchImpl: typeof fetch): Promise<SefariaV3Full> {
  const url = `${SEFARIA_API_BASE}/v3/texts/${encodeURIComponent(ref)}?version=hebrew&version=english&return_format=text_only`;
  const res = await fetchImpl(url);
  if (!res.ok) {
    throw new Error(`Sefaria v3 fetch failed for "${ref}": ${res.status} ${res.statusText}`);
  }
  const data = (await res.json()) as SefariaV3Full;
  if (data.error) {
    throw new Error(`Sefaria error for "${ref}": ${data.error}`);
  }
  return data;
}

/**
 * Derive per-segment Sefaria refs when a ref spans a section ("Berakhot 33a")
 * or a range ("Pirkei Avot 1:6-7", "Leviticus 11:1-32").
 */
function buildSegmentRef(
  baseRef: string,
  data: SefariaV3Full,
  index: number,
  total: number,
): string {
  const canonical = data.ref || baseRef;
  // Range like "Pirkei Avot 1:6-7" or "Leviticus 11:1-32" -> "Pirkei Avot 1:6", "Pirkei Avot 1:7".
  const rangeMatch = /^(.*):(\d+)-(\d+)$/.exec(canonical);
  if (rangeMatch) {
    const startNum = Number(rangeMatch[2]);
    return `${rangeMatch[1]}:${startNum + index}`;
  }
  if (total === 1 && /:\d+$/.test(canonical)) {
    return canonical;
  }
  return `${canonical}:${index + 1}`;
}

function buildDocumentFromV3(
  ref: string,
  data: SefariaV3Full,
  role: SourceSegment['role'],
): SourceDocument | null {
  const heRaw = pickV3Version(data.versions ?? [], 'he');
  const enRaw = pickV3Version(data.versions ?? [], 'en');

  const hePieces = flattenPieces(heRaw).map(stripHtml).filter(Boolean);
  const enPieces = flattenPieces(enRaw).map(stripHtml);

  if (hePieces.length === 0 && enPieces.length === 0) return null;

  const primary = hePieces.length > 0 ? hePieces : enPieces;
  const secondary = hePieces.length > 0 ? enPieces : [];
  const language = hePieces.length > 0 ? 'he' : 'en';

  const segments: SourceSegment[] = primary.map((text, idx) => {
    const segRef = buildSegmentRef(ref, data, idx, primary.length);
    return {
      id: segRef,
      ref: segRef,
      text,
      altText: secondary[idx] || undefined,
      role,
      order: idx,
    };
  });

  const canonical = data.ref || ref;
  return {
    id: canonical,
    title: canonical,
    language,
    sourceKind: role === 'commentary' ? 'commentary' : 'sefaria-ref',
    sourceRef: canonical,
    segments,
  };
}

/**
 * Load one Sefaria ref (plus optional Rashi/Tosafot) into SourceDocument[].
 * Missing commentaries are skipped cleanly without failing the main text load.
 */
export async function loadSefariaRef(
  ref: string,
  options?: SefariaLoadOptions,
): Promise<SourceDocument[]> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const docs: SourceDocument[] = [];

  const mainData = await fetchV3(ref, fetchImpl);
  const mainDoc = buildDocumentFromV3(ref, mainData, 'main');
  if (mainDoc) docs.push(mainDoc);

  const commentaries: string[] = [];
  if (options?.includeRashi) commentaries.push(`Rashi on ${ref}`);
  if (options?.includeTosafot) commentaries.push(`Tosafot on ${ref}`);
  if (options?.includeBartenura) commentaries.push(`Bartenura on ${ref}`);

  for (const commRef of commentaries) {
    try {
      const commData = await fetchV3(commRef, fetchImpl);
      const commDoc = buildDocumentFromV3(commRef, commData, 'commentary');
      if (commDoc) docs.push(commDoc);
    } catch {
      // Not every work has Rashi or Tosafot; skip quietly.
    }
  }

  return docs;
}

/** Load multiple Sefaria refs in order (e.g. ['Berakhot 32b', 'Berakhot 33a']). */
export async function loadSefariaRefs(
  refs: readonly string[],
  options?: SefariaLoadOptions,
): Promise<SourceDocument[]> {
  const all: SourceDocument[] = [];
  for (const ref of refs) {
    const loaded = await loadSefariaRef(ref, options);
    all.push(...loaded);
  }
  return all;
}

interface SefariaSheetSource {
  ref?: string;
  heRef?: string;
  text?: { he?: unknown; en?: unknown };
  outsideText?: string;
  outsideBiText?: { he?: string; en?: string };
  comment?: string;
}

interface SefariaSheetResponse {
  id: number;
  title?: string;
  sources?: SefariaSheetSource[];
}

/**
 * Load a public Sefaria source sheet by numeric ID or URL
 * (e.g. `123456` or `https://www.sefaria.org/sheets/123456`).
 */
export async function loadSefariaSheet(
  idOrUrl: string | number,
  options?: { fetchImpl?: typeof fetch },
): Promise<SourceDocument> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const match = /(\d+)/.exec(String(idOrUrl));
  if (!match) {
    throw new Error(`Invalid Sefaria sheet identifier: ${String(idOrUrl)}`);
  }
  const sheetId = match[1];
  const res = await fetchImpl(`${SEFARIA_API_BASE}/sheets/${sheetId}`);
  if (!res.ok) {
    throw new Error(`Sefaria sheet ${sheetId} fetch failed: ${res.status} ${res.statusText}`);
  }
  const sheet = (await res.json()) as SefariaSheetResponse;
  const title = stripHtml(sheet.title || `Sefaria Sheet ${sheetId}`);
  const segments: SourceSegment[] = [];

  for (const [idx, item] of (sheet.sources ?? []).entries()) {
    const heParts = item.text?.he ? flattenPieces(item.text.he).map(stripHtml).filter(Boolean) : [];
    const enParts = item.text?.en ? flattenPieces(item.text.en).map(stripHtml).filter(Boolean) : [];

    if (heParts.length > 0 || enParts.length > 0) {
      const primary = heParts.length > 0 ? heParts : enParts;
      const secondary = heParts.length > 0 ? enParts : [];
      const baseRef = item.ref || `sheet:${sheetId}#${idx + 1}`;
      for (let j = 0; j < primary.length; j++) {
        const segRef = primary.length === 1 ? baseRef : `${baseRef}[${j + 1}]`;
        segments.push({
          id: `sheet:${sheetId}:${segments.length + 1}`,
          ref: segRef,
          text: primary[j],
          altText: secondary[j] || undefined,
          role: 'main',
          order: segments.length,
        });
      }
      continue;
    }

    const biHe = item.outsideBiText?.he ? stripHtml(item.outsideBiText.he) : '';
    const biEn = item.outsideBiText?.en ? stripHtml(item.outsideBiText.en) : '';
    const outside = item.outsideText ? stripHtml(item.outsideText) : '';
    const comment = item.comment ? stripHtml(item.comment) : '';

    const text = biHe || outside || biEn || comment;
    if (text) {
      segments.push({
        id: `sheet:${sheetId}:${segments.length + 1}`,
        ref: item.ref || `${title} #${segments.length + 1}`,
        text,
        altText: biHe && biEn ? biEn : undefined,
        role: comment && !outside && !biHe ? 'commentary' : 'main',
        order: segments.length,
      });
    }
  }

  return {
    id: `sefaria-sheet:${sheetId}`,
    title,
    language: segments.some((s) => /[\u05D0-\u05EA]/.test(s.text)) ? 'he' : 'en',
    sourceKind: 'sefaria-sheet',
    sourceRef: `https://www.sefaria.org/sheets/${sheetId}`,
    segments,
  };
}
