/**
 * TermedProse — the parsha drawer's reading-prose block: the shared Prose
 * treatment (language preference + fallback, direction, reading fonts via
 * .ui-prose) plus the Talmud reader's term convention — Hebrew script inline
 * in the English prose, dotted-underlined, with the English hint one hover
 * (or focus) away. Hebrew-mode prose renders plain: it has no glosses to
 * surface, matching the talmud convention that Hebrew is the base there.
 *
 * Matching is by the terms' Hebrew surfaces only (see tokenizeTermMentions);
 * Hebrew runs the pool doesn't know (verse quotes) still get bidi-isolated in
 * a <bdi> so surrounding English punctuation keeps its position.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { BidiText } from '@corpus/ui/BidiText';
import { InlineHint } from '@corpus/ui/InlineHint';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { type ParshaTerm, tokenizeTermMentions } from '../lib/parsha.ts';
import { proseText } from '../lib/prose';

export interface TermedProseProps {
  en?: string;
  he?: string;
  /** Preferred language; falls back to the other when the preferred is empty. */
  lang: ContentLang;
  /** The hover-hint pool (Hebrew surface -> short meaning). */
  terms?: readonly ParshaTerm[];
  class?: string;
}

export function TermedProse(props: TermedProseProps): JSX.Element {
  const shown = (): ContentLang => {
    if (props.lang === 'he') return props.he ? 'he' : 'en';
    return props.en ? props.lang : 'he';
  };
  const text = (): string => (shown() === 'he' ? props.he : props.en) ?? '';
  // Blank-line paragraphs (the deep-reading producer separates them with one).
  const paragraphs = (): string[] =>
    text()
      .split(/\n\s*\n/)
      .map((p) => proseText(p.trim(), shown(), props.terms ?? []))
      .filter(Boolean);

  return (
    <For each={paragraphs()}>
      {(para) => (
        <p
          class={['ui-prose', props.class ? { [props.class]: true } : undefined]}
          dir={shown() === 'he' ? 'rtl' : 'ltr'}
        >
          <Show when={shown() !== 'he'} fallback={para}>
            <For each={tokenizeTermMentions(para, props.terms ?? [])}>
              {(part) =>
                part.kind === 'term' && part.term ? (
                  <InlineHint
                    label={`${part.term.he}: ${part.term.en}`}
                    content={
                      <>
                        <bdi>{part.term.he}</bdi>
                        <span>{part.term.en}</span>
                      </>
                    }
                  >
                    <BidiText text={part.value} />
                  </InlineHint>
                ) : (
                  <BidiText text={part.value} />
                )
              }
            </For>
          </Show>
        </p>
      )}
    </For>
  );
}
