export interface Candidate {
  ref: string;
  source_quote: string;
  reason: string;
}
export interface Clause {
  id: number;
  raw: string;
  kind: string;
  audio_start: number;
  audio_end: number;
  candidate: Candidate | null;
  printed_quote?: string;
  printed_quote_note?: string;
  title: string | null;
  note: string | null;
}
export interface Chapter {
  start: number;
  title: string;
  he: string;
}
export interface Shiur {
  duration: number;
  audio: string;
  source: string;
  chapters: Chapter[];
  clauses: Clause[];
}
export interface DafData {
  _source: string;
  mainSegmentsHe: string[];
  rashi?: { hebrew: string };
  tosafot?: { hebrew: string };
}
export const normalize = (s: string) => s.normalize('NFD').replace(/[֑-ֽֿ-ׇ]/g, '');
export const stamp = (n: number) =>
  `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
export function currentClause(clauses: Clause[], time: number): Clause | undefined {
  let low = 0,
    high = clauses.length - 1,
    found: Clause | undefined;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (clauses[mid].audio_start <= time) {
      found = clauses[mid];
      low = mid + 1;
    } else high = mid - 1;
  }
  return found && time <= found.audio_end ? found : undefined;
}
export function readingPosition(
  clauses: Clause[],
  time: number,
): { clause: Clause | undefined; held: boolean } {
  const active = currentClause(clauses, time);
  if (active?.candidate) return { clause: active, held: false };
  const previous = clauses.filter((c) => c.audio_start <= time && c.candidate).at(-1);
  return { clause: previous || clauses.find((c) => c.candidate), held: true };
}
export function sourcePage(candidate: Candidate | null | undefined) {
  return /^Berakhot (32b|33a|33b):\d+$/.exec(candidate?.ref || '')?.[1];
}
export function exactQuoteRange(text: string, quote: string): [number, number] | null {
  const normal = normalize(text),
    wanted = normalize(quote),
    start = wanted ? normal.indexOf(wanted) : -1;
  return start >= 0 && normal.indexOf(wanted, start + 1) < 0
    ? [start, start + wanted.length]
    : null;
}

// The captured text is external. Preserve formatting, never executable HTML or attributes.
export function safeHtml(html: string, segment?: number): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html'),
    out = document.createElement('div');
  const allowed = new Set([
    'B',
    'STRONG',
    'I',
    'EM',
    'BIG',
    'SMALL',
    'SPAN',
    'BR',
    'P',
    'DIV',
    'SUP',
    'SUB',
  ]);
  function copy(node: Node, target: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      for (const part of (node.textContent || '').split(/(\s+)/)) {
        if (segment && part.trim()) {
          const word = document.createElement('span');
          word.className = 'shiur-word';
          word.dataset.segment = String(segment);
          word.textContent = part;
          target.appendChild(word);
        } else target.appendChild(document.createTextNode(part));
      }
    } else if (
      node instanceof Element &&
      !['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'SVG', 'MATH'].includes(node.tagName)
    ) {
      const child = allowed.has(node.tagName)
        ? document.createElement(node.tagName)
        : document.createDocumentFragment();
      for (const n of node.childNodes) copy(n, child);
      target.appendChild(child);
    }
  }
  for (const n of parsed.body.childNodes) copy(n, out);
  return out.innerHTML;
}
