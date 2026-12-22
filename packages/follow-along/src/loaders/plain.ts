/**
 * Load plain text, Markdown, or pre-structured segments into a generic SourceDocument.
 * Works for any language (English articles, lecture notes, papers, books, transcripts).
 */

import type { SourceDocument, SourceSegment } from '../types.ts';

export interface PlainTextInput {
  id?: string;
  title: string;
  language?: string;
  text: string;
  /** Optional aligned translation paragraphs (matched by paragraph index if same length). */
  altText?: string;
  sourceRef?: string;
}

export interface StructuredSegmentInput {
  id?: string;
  ref?: string;
  text: string;
  altText?: string;
  role?: SourceSegment['role'];
}

function splitParagraphs(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // Prefer blank-line paragraph splits; fall back to single newlines if long.
  const byBlank = normalized
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (byBlank.length > 1) return byBlank;

  const byLine = normalized
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (byLine.length > 1) return byLine;

  // Single dense block: split into ~60-word chunks at sentence boundaries.
  const sentences = normalized.split(/(?<=[.!?׃])\s+/).filter(Boolean);
  if (sentences.length <= 1) return [normalized];

  const chunks: string[] = [];
  let buf: string[] = [];
  let words = 0;
  for (const s of sentences) {
    const wc = s.split(/\s+/).length;
    if (words > 0 && words + wc > 70) {
      chunks.push(buf.join(' '));
      buf = [s];
      words = wc;
    } else {
      buf.push(s);
      words += wc;
    }
  }
  if (buf.length > 0) chunks.push(buf.join(' '));
  return chunks;
}

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9\u05D0-\u05EA]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'doc'
  );
}

/** Convert plain text or Markdown into a SourceDocument split into ordered segments. */
export function loadPlainText(input: PlainTextInput): SourceDocument {
  const id = input.id ?? slugify(input.title);
  const paragraphs = splitParagraphs(input.text);
  const altParagraphs = input.altText ? splitParagraphs(input.altText) : [];

  const segments: SourceSegment[] = paragraphs.map((raw, index) => {
    const isHeading = /^#{1,6}\s+/.test(raw);
    const text = isHeading ? raw.replace(/^#{1,6}\s+/, '').trim() : raw;
    const altText = altParagraphs.length === paragraphs.length ? altParagraphs[index] : undefined;
    return {
      id: `${id}:${index + 1}`,
      ref: `${input.title} §${index + 1}`,
      text,
      altText,
      role: isHeading ? 'heading' : 'main',
      order: index,
    };
  });

  return {
    id,
    title: input.title,
    language: input.language ?? detectLanguage(input.text),
    sourceKind: 'plain',
    sourceRef: input.sourceRef,
    segments,
  };
}

/** Wrap pre-segmented items directly into a SourceDocument. */
export function loadStructuredDocument(input: {
  id?: string;
  title: string;
  language?: string;
  sourceRef?: string;
  segments: StructuredSegmentInput[];
}): SourceDocument {
  const id = input.id ?? slugify(input.title);
  const segments: SourceSegment[] = input.segments
    .filter((s) => s.text.trim().length > 0)
    .map((s, index) => ({
      id: s.id ?? `${id}:${index + 1}`,
      ref: s.ref ?? s.id ?? `${input.title}:${index + 1}`,
      text: s.text.trim(),
      altText: s.altText?.trim() || undefined,
      role: s.role ?? 'main',
      order: index,
    }));

  const sampleText = segments.map((s) => s.text).join(' ');
  return {
    id,
    title: input.title,
    language: input.language ?? detectLanguage(sampleText),
    sourceKind: 'custom',
    sourceRef: input.sourceRef,
    segments,
  };
}

function detectLanguage(text: string): string {
  const hebrewChars = (text.match(/[\u05D0-\u05EA]/g) ?? []).length;
  const latinChars = (text.match(/[a-zA-Z]/g) ?? []).length;
  if (hebrewChars > latinChars) return 'he';
  return 'en';
}
