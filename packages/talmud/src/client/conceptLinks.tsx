/**
 * Concept-link utilities: wrap mentions of glossary terms in prose with a hover
 * tooltip showing the term's gloss — the reader-facing half of "if there's
 * Hebrew, the translation is one hover away".
 *
 * The pool is the unified term registry for the daf (src/lib/terms/registry):
 * the always-known globals (CANONICAL_HEBREW_TERMS) ∪ THIS daf's curated
 * background concepts, the daf's term winning on a Hebrew-key collision. A term
 * is matched by every surface a reader might see it as — its Hebrew script (the
 * dominant form after hebraization) AND its English label — so a Hebrew
 * technical term in prose links to its gloss just as an English one does.
 *
 * Layering: rabbi mentions take priority (RabbiText tokenizes first, then hands
 * its plain-text parts to ConceptAwareText), so a rabbi name is never also
 * tagged as a concept. This module imports only Hebraized — RabbiText imports
 * ConceptAwareText, not the reverse, so there's no cycle.
 *
 * The context value uses ACCESSORS (functions) so Solid tracks reads and
 * consumers re-tokenize when the daf's background terms load async.
 */

import { BidiText } from '@corpus/ui/BidiText';
import { type JSX, Portal } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createMemo,
  createSignal,
  For,
  Show,
  useContext,
} from 'solid-js';
import type { Term } from '../lib/terms/registry';
import { lang } from './i18n';

/** The surfaces a reader might actually SEE for a term in prose: the Hebrew
 *  script (the dominant form after hebraization) and the English label, if any.
 *  Deliberately NOT the romanization/variants — "get", "rov", "siman" etc. are
 *  common English words and matching them would mis-fire. Hebrew script can't
 *  collide with English, so it's the safe, high-precision surface. */
export function surfacesOf(t: Term): string[] {
  const out: string[] = [];
  for (const s of [t.hebrew, t.en]) {
    const v = (s || '').trim();
    if (v.length >= 2) out.push(v);
  }
  return out;
}

/** The bold label shown atop the tooltip — the English reading when we have one,
 *  else the romanization, else the Hebrew itself. */
export function termLabel(t: Term): string {
  return t.en || t.translit || t.hebrew;
}

/** The gloss/meaning shown in the active language: the authored Hebrew gloss in
 *  Hebrew mode (falling back to the English gloss for per-daf concepts, whose
 *  single gloss is already in the daf-enrichment's language), the English gloss
 *  otherwise. */
export function termGloss(t: Term): string {
  return lang() === 'he' ? (t.glossHe ?? t.gloss) : t.gloss;
}

/** A compiled term matcher: a regex over the term surfaces + a lowercased
 *  surface -> term map for gloss lookup. Built once per terms array (hoisted to
 *  the provider) rather than per prose fragment. */
export interface ConceptMatcher {
  re: RegExp;
  bySurface: Map<string, Term>;
}

export interface ConceptLinkContextValue {
  /** Pre-compiled matcher for this daf's terms. Null when there's nothing to
   *  match. Memoized at the provider so prose fragments don't recompile it. */
  matcher: Accessor<ConceptMatcher | null>;
}

const ConceptLinkContext = createContext<ConceptLinkContextValue | null>(null);

export function ConceptLinkProvider(props: {
  value: ConceptLinkContextValue;
  children: JSX.Element;
}): JSX.Element {
  return <ConceptLinkContext value={props.value}>{props.children}</ConceptLinkContext>;
}

export function useConceptLinks(): ConceptLinkContextValue | null {
  return useContext(ConceptLinkContext);
}

/** Render prepared text with background-term links. Text changes happen before
 *  names and concepts are split into fragments. */
export function ConceptAwareText(props: { text: string | undefined | null }): JSX.Element {
  const ctx = useConceptLinks();
  if (!ctx) return <BidiText text={props.text ?? ''} />;
  return <ConceptText text={props.text} matcher={ctx.matcher()} />;
}

export interface ConceptTextPart {
  kind: 'text' | 'concept';
  value: string;
  term?: Term;
}

/** Compile a whole-word, case-insensitive matcher over the English term labels,
 *  longest-first so "oral law" beats "law". Word boundaries are Unicode-aware
 *  (a term may carry transliteration diacritics, e.g. "ḥerem", that ASCII `\b`
 *  splits wrongly). Null when there's nothing to match. */
export function buildConceptMatcher(terms: readonly Term[]): ConceptMatcher | null {
  const bySurface = new Map<string, Term>();
  for (const t of terms) {
    // A term contributes every surface it can appear as in prose (Hebrew +
    // English label), so a mention in either script links to the same gloss.
    for (const surface of surfacesOf(t)) {
      const key = surface.toLowerCase();
      // First term to claim a surface wins (deterministic; dedupes repeats).
      if (!bySurface.has(key)) bySurface.set(key, t);
    }
  }
  if (bySurface.size === 0) return null;
  const surfaces = [...bySurface.keys()]
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // Unicode letter/number/underscore lookarounds instead of \b: a "word" edge
  // is "not adjacent to another letter/digit", which holds for diacritics and
  // (later) Hebrew script too. `u` makes \p{...} valid; `i` for case-insensitive.
  return {
    re: new RegExp(`(?<![\\p{L}\\p{N}_])(${surfaces.join('|')})(?![\\p{L}\\p{N}_])`, 'giu'),
    bySurface,
  };
}

/** Split prose into plain-text and concept parts using a pre-compiled matcher.
 *  Each matched term yields a 'concept' part whose `value` is the matched text
 *  verbatim (so a linkified term is never rendered empty) and whose `term`
 *  carries the gloss. Pure. */
export function tokenizeWithMatcher(
  text: string,
  matcher: ConceptMatcher | null,
): ConceptTextPart[] {
  if (!text) return [];
  if (!matcher) return [{ kind: 'text', value: text }];
  const { re, bySurface } = matcher;
  const out: ConceptTextPart[] = [];
  let lastIdx = 0;
  re.lastIndex = 0;
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    const term = bySurface.get(m[1].toLowerCase());
    if (!term) continue;
    if (m.index > lastIdx) out.push({ kind: 'text', value: text.slice(lastIdx, m.index) });
    out.push({ kind: 'concept', value: m[1], term });
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < text.length) out.push({ kind: 'text', value: text.slice(lastIdx) });
  return out;
}

/** Convenience for callers that have terms but no compiled matcher (tests).
 *  Whole-word, case-insensitive, longest-first. Pure + exported for tests. */
export function tokenizeConceptMentions(text: string, terms: readonly Term[]): ConceptTextPart[] {
  return tokenizeWithMatcher(text, buildConceptMatcher(terms));
}

const termStyle: JSX.CSSProperties = {
  'text-decoration': 'underline',
  'text-decoration-style': 'dotted',
  'text-decoration-color': '#9ca3af',
  'text-underline-offset': '2px',
  cursor: 'help',
  position: 'relative',
};

const tooltipStyle: JSX.CSSProperties = {
  // Fixed + portaled to <body> so the sidebar's `overflow: auto` (.daf-aside)
  // can't clip it; left/top are set dynamically and clamped to the viewport.
  position: 'fixed',
  'z-index': 1000,
  'max-width': '20rem',
  'min-width': '12rem',
  width: 'max-content',
  background: '#1f2937',
  color: '#f9fafb',
  padding: '0.5rem 0.6rem',
  'border-radius': '5px',
  'box-shadow': '0 4px 12px rgba(0,0,0,0.18)',
  'font-size': '0.78rem',
  'line-height': 1.45,
  'text-align': 'left',
  'white-space': 'normal',
  cursor: 'default',
};

/** A single background-term mention: dotted-underlined, with a gloss tooltip on
 *  hover/focus. The matched text stays in the document flow (copyable).
 *
 *  The tooltip is rendered through a Portal (to <body>) and positioned `fixed`
 *  against the term's live bounding rect. That escapes the sidebar's scroll
 *  clip (`.daf-aside { overflow: auto }`) which was cutting it off; once its
 *  size is known (ref callback at mount) we clamp it inside the viewport and
 *  flip above the term when there isn't room below. */
function ConceptMention(props: { value: string; term: Term }): JSX.Element {
  const [open, setOpen] = createSignal(false);
  const [pos, setPos] = createSignal<{ left: number; top: number }>({ left: 0, top: 0 });
  let termRef: HTMLSpanElement | undefined;

  const openTip = (): void => {
    if (termRef) {
      const a = termRef.getBoundingClientRect();
      setPos({ left: a.left, top: a.bottom + 6 }); // initial; place() refines on mount
    }
    setOpen(true);
  };

  // Clamp the tooltip inside the viewport once its size is known. Re-reads the
  // term rect so the vertical flip uses live geometry.
  const place = (el: HTMLSpanElement): void => {
    if (!termRef) return;
    const margin = 8;
    const gap = 6;
    const a = termRef.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    let left = a.left;
    if (left + r.width > window.innerWidth - margin) left = window.innerWidth - margin - r.width;
    if (left < margin) left = margin;
    const below = a.bottom + gap;
    const flipUp =
      below + r.height > window.innerHeight - margin && a.top - gap - r.height > margin;
    setPos({ left, top: flipUp ? a.top - gap - r.height : below });
  };

  // The tooltip reads in the active language's direction: in Hebrew mode the
  // Hebrew term is the heading and the romanization a muted aside (the reverse
  // of English mode), and the meaning is the authored Hebrew gloss.
  const heMode = (): boolean => lang() === 'he';
  const heading = (): string => (heMode() ? props.term.hebrew : termLabel(props.term));
  const subheading = (): string => (heMode() ? (props.term.translit ?? '') : props.term.hebrew);

  return (
    // biome-ignore lint/a11y/useSemanticElements: inline span inside flowing prose; a button element would break text layout and selection/copy
    <span
      ref={termRef}
      style={termStyle}
      tabindex={0}
      role="button"
      aria-label={`${heading()}: ${termGloss(props.term)}`}
      onMouseEnter={openTip}
      onMouseLeave={() => setOpen(false)}
      onFocus={openTip}
      onBlur={() => setOpen(false)}
    >
      {props.value}
      <Show when={open()}>
        <Portal>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: tooltip body; onClick only stops propagation so a click on the tooltip doesn't trigger the surrounding card's click action */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: tooltip body; onClick only stops propagation — there is no activation behavior to mirror on the keyboard */}
          <span
            ref={place}
            style={{
              ...tooltipStyle,
              'text-align': heMode() ? 'right' : 'left',
              left: `${pos().left}px`,
              top: `${pos().top}px`,
            }}
            dir={heMode() ? 'rtl' : 'ltr'}
            onClick={(e) => e.stopPropagation()}
          >
            <span style={{ 'font-weight': 600 }} dir={heMode() ? 'rtl' : 'ltr'}>
              {heading()}
            </span>
            <Show when={subheading() && subheading() !== heading()}>
              <span
                dir={heMode() ? 'ltr' : 'rtl'}
                style={{ 'margin-inline-start': '0.35rem', color: '#cbd5e1' }}
              >
                {subheading()}
              </span>
            </Show>
            <span style={{ display: 'block', 'margin-top': '0.25rem', color: '#e5e7eb' }}>
              {termGloss(props.term)}
            </span>
          </span>
        </Portal>
      </Show>
    </span>
  );
}

/** Link known background terms in text that has already been prepared. */
export function ConceptText(props: {
  text: string | undefined | null;
  matcher: ConceptMatcher | null;
}): JSX.Element {
  const parts = createMemo(() => tokenizeWithMatcher(props.text ?? '', props.matcher));
  return (
    <For each={parts()}>
      {(p) => {
        if (p.kind === 'text' || !p.term) return <BidiText text={p.value} />;
        return <ConceptMention value={p.value} term={p.term} />;
      }}
    </For>
  );
}
