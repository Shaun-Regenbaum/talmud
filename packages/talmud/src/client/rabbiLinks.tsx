/**
 * Rabbi-link utilities: resolve a display name against the daf's rabbi list,
 * and render English prose with rabbi mentions wrapped as clickable links.
 *
 * The matcher pool combines two sources:
 *   1. `rabbis` — IdentifiedRabbi entries from dafContext. Used for name
 *      normalization and slug-keyed routing.
 *   2. `extraNames` — bare display names from structured fields (move.rabbiNames,
 *      section.rabbiNames, voices[].name) that may not be present in
 *      dafContext (the rabbi-places dataset has gaps; the LLM-extracted
 *      names are more complete). These match in the prose; routing falls
 *      through pushRabbi's name-lookup fallback chain in DafViewer.
 *
 * The context value uses ACCESSORS (functions), not plain values, so Solid
 * tracks reads inside JSX/memos and consumers re-evaluate when daf-level
 * state changes (e.g. dafContext loads async after the sidebar mounts).
 */

import { PROSE_LANGUAGES } from '@corpus/core/text/languages';
import { heKey, indexPhrases, splitPhrases } from '@corpus/core/text/phrases';
import type { JSX } from '@solidjs/web';
import { createMemo, For } from 'solid-js';
import { ConceptAwareText } from './conceptLinks';
import type { IdentifiedRabbi } from './dafContext';
import { lang } from './i18n';
import { proseText } from './prose';
import { useRabbiLinks } from './rabbiLinkContext';

export { RabbiLinkProvider, useRabbiLinks } from './rabbiLinkContext';

/** Drop-in replacement for `<Hebraized text=...>` that, when a RabbiLink
 *  context is in scope, wraps rabbi mentions as clickable links. When no
 *  context is present (e.g. outside the sidebar), behaves like Hebraized. */
export function HebraizedWithRabbis(props: { text: string | undefined | null }): JSX.Element {
  const ctx = useRabbiLinks();
  const text = createMemo(() => proseText(props.text));
  // No rabbi pool here: concept links can still use the prepared paragraph.
  if (!ctx) return <ConceptAwareText text={text()} />;
  return (
    <RabbiText
      text={text()}
      rabbis={ctx.rabbis()}
      extraNames={ctx.extraNames()}
      onPushRabbi={ctx.onPushRabbi}
    />
  );
}

/** Normalize a rabbi name for fuzzy English match: drop honorific prefixes,
 *  lowercase, collapse whitespace. "Rabbi Yochanan" → "yochanan",
 *  "R. Acha" → "acha", "Rav Ashi" → "ashi". */
function normalizeRabbiName(s: string): string {
  return s
    .replace(/\b(Rabbi|Rabban|Rav|Rabbah|R\.)\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Return the rabbi from `rabbis` whose name matches `query`, or null.
 *  Tries direct equality first, then normalized form. */
export function resolveRabbi(query: string, rabbis: IdentifiedRabbi[]): IdentifiedRabbi | null {
  if (!query || rabbis.length === 0) return null;
  const direct = rabbis.find((r) => r.name === query);
  if (direct) return direct;
  // Names now appear in Hebrew (the house rule puts Hebrew first).
  if (/[\u05D0-\u05EA]/.test(query)) {
    const k = heKey(query);
    return rabbis.find((r) => r.nameHe && heKey(r.nameHe) === k) ?? null;
  }
  const norm = normalizeRabbiName(query);
  if (!norm) return null;
  return rabbis.find((r) => normalizeRabbiName(r.name) === norm) ?? null;
}

export interface RabbiTextPart {
  kind: 'text' | 'link';
  value: string;
  /** The listed name this text matched, whatever spelling is written. */
  name?: string;
}

/** Split prose into plain-text and rabbi-link parts. A name is found the way the
 *  formatter finds it, so a link never depends on which spelling was written
 *  (Rabbi Yochanan, Rabbi Yoḥanan, רבי יוחנן). Whole words, longest first. A
 *  link's `value` is the text verbatim, so a linked name is never empty. */
export function tokenizeRabbiMentions(text: string, names: string[]): RabbiTextPart[] {
  const language = lang();
  const rules = PROSE_LANGUAGES[language === 'he' ? 'en' : language];
  const index = indexPhrases(
    names.filter((n) => n?.trim()).map((n) => [n, n] as const),
    rules,
  );
  return splitPhrases(text, index, rules).flatMap((p): RabbiTextPart[] =>
    // A name in Latin letters has a capital: "rav" alone is a word.
    p.match && !/^\p{Ll}/u.test(p.text)
      ? [{ kind: 'link', value: p.text, name: p.match }]
      : [{ kind: 'text', value: p.text }],
  );
}

const linkStyle: JSX.CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  color: '#2f4f74',
  cursor: 'pointer',
  'text-decoration': 'underline',
  'text-decoration-style': 'dotted',
  'text-underline-offset': '2px',
  font: 'inherit',
};

/** Render `text`, wrapping every occurrence of a known rabbi name as a
 *  clickable inline button. Names not in either pool pass through as plain
 *  text. Matching is whole-word; routing goes through `onPushRabbi`,
 *  which falls back to a stub IdentifiedRabbi when the name isn't in
 *  dafContext. */
export function RabbiText(props: {
  text: string | undefined | null;
  rabbis: IdentifiedRabbi[];
  onPushRabbi: (name: string) => void;
  extraNames?: string[];
}): JSX.Element {
  // All reactive reads happen inside this memo so prop changes (e.g.
  // dafContext loading after mount, a new sidebar entry pushing) trigger
  // re-tokenization.
  const parts = createMemo(() => {
    return tokenizeRabbiMentions(props.text ?? '', [
      ...props.rabbis.map((r) => r.name),
      ...props.rabbis.map((r) => (r.nameHe ?? '').replace(/[\u0591-\u05C7]/g, '')),
      ...(props.extraNames ?? []),
    ]);
  });

  return (
    <For each={parts()}>
      {(p) => {
        // Concept tooltips layer UNDER rabbi links: a name matched as a rabbi is
        // already a 'link' part, so only the non-rabbi text is scanned for terms.
        if (p.kind === 'text') return <ConceptAwareText text={p.value} />;
        // For routing: try slug resolution against rabbis; if missing,
        // still emit a link button — pushRabbi handles unresolved names by
        // building a stub from the rabbi mark or just highlighting on the
        // daf.
        const listed = p.name ?? p.value;
        const targetName = resolveRabbi(listed, props.rabbis)?.name ?? listed;
        // Inline <span role="link">, NOT <button> — a <button>'s text is atomic
        // and gets dropped when the user selects/copies the surrounding prose, so
        // copying a paragraph silently lost every rabbi name. A span keeps the
        // name in the document text flow (copyable) while staying clickable +
        // keyboard-accessible.
        return (
          // biome-ignore lint/a11y/useSemanticElements: inline span inside flowing prose; <a>/<button> drop the name from text selection/copy (see comment above)
          <span
            role="link"
            tabindex={0}
            onClick={(e) => {
              e.stopPropagation();
              props.onPushRabbi(targetName);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                props.onPushRabbi(targetName);
              }
            }}
            style={linkStyle}
            title={`Open ${targetName}`}
          >
            {p.value}
          </span>
        );
      }}
    </For>
  );
}
