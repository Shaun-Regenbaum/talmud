/**
 * QuestionsPanel — the body of the whole-daf Questions chip.
 *
 * Shows the daf's ready-made questions. Opening one shows its answer as short
 * claims; each claim carries numbered source buttons (the Gemara line, Rashi,
 * Tosafot ...). A source button opens the passage under the claim, with the
 * words the claim relies on in bold, a button that marks the line on the daf,
 * and a Sefaria link. The server already checked every source against the real
 * text (the `questions-ground` pass), so what is shown here is our own copy.
 */

import { createMemo, createResource, createSignal, For, type JSX, Show } from 'solid-js';
import { trackAI } from './aiActivity';
import { finishDisplayText } from './displayText';
import { isPausedError, isServiceUnavailableError } from './enrichmentQueue';
import { lang, t } from './i18n';
import { runProducer } from './runProducer';
import type { SpecialBlockProps } from './sidebar/primitives';
import './questions.css';

export interface QuestionCite {
  id: string;
  kind: 'gemara' | 'commentary';
  label: string;
  ref: string;
  seg: number;
  segEnd: number;
  quote?: string;
  he: string;
  en: string;
}
export interface QuestionClaim {
  text: string;
  cites: QuestionCite[];
  inference: boolean;
}
export interface StarterQuestion {
  q: string;
  why: string;
  claims: QuestionClaim[];
  confidence: 'high' | 'medium' | 'low';
}

async function loadStarters(tractate: string, page: string): Promise<StarterQuestion[]> {
  const result = await trackAI(`questions.starter:${tractate}:${page}`, 'Questions', () =>
    runProducer(
      {
        enrichment_id: 'questions.starter',
        tractate,
        page,
        mark_input: { fields: {} },
        lang: lang(),
      },
      { pollTimeoutMs: 300_000 },
    ),
  );
  const parsed = result.parsed as { questions?: StarterQuestion[] } | null;
  // A null result means the answer could not be read. That is an error, not
  // "no questions", so the panel can say so instead of looking empty.
  if (!parsed) throw new Error('questions: unreadable answer');
  return Array.isArray(parsed?.questions) ? parsed.questions : [];
}

function citeLabel(c: QuestionCite): string {
  if (c.kind === 'gemara') return `${c.label} ${c.seg + 1}`;
  return c.label;
}

function sefariaUrl(ref: string): string {
  return `https://www.sefaria.org/${encodeURIComponent(ref.replace(/ /g, '_'))}`;
}

/** The passage with the quoted words in bold. */
function PassageText(props: { cite: QuestionCite }): JSX.Element {
  const parts = createMemo(() => {
    const { he, quote } = props.cite;
    if (!quote) return [{ text: he, bold: false }];
    const at = he.indexOf(quote);
    if (at < 0) return [{ text: he, bold: false }];
    return [
      { text: he.slice(0, at), bold: false },
      { text: quote, bold: true },
      { text: he.slice(at + quote.length), bold: false },
    ];
  });
  return (
    <p dir="rtl" class="q-passage-he">
      <For each={parts()}>
        {(p) => (p.bold ? <strong>{p.text}</strong> : <span>{p.text}</span>)}
      </For>
    </p>
  );
}

function Claim(props: {
  claim: QuestionClaim;
  onShowOnDaf: (c: QuestionCite) => void;
}): JSX.Element {
  const [open, setOpen] = createSignal<string | null>(null);
  const openCite = () => props.claim.cites.find((c) => c.id === open()) ?? null;
  return (
    <li class="q-claim" classList={{ 'q-claim-inference': props.claim.inference }}>
      <span dir="auto">{finishDisplayText(props.claim.text)}</span>
      <Show when={props.claim.inference}>
        <span class="q-inference-tag">{t('questions.inference')}</span>
      </Show>
      <For each={props.claim.cites}>
        {(c) => (
          <button
            type="button"
            class="q-cite"
            classList={{ 'q-cite-open': open() === c.id }}
            aria-expanded={open() === c.id}
            onClick={() => setOpen(open() === c.id ? null : c.id)}
          >
            {citeLabel(c)}
          </button>
        )}
      </For>
      <Show when={openCite()}>
        {(c) => (
          <div class="q-source">
            <div class="q-source-head">
              <span class="q-source-label">{c().label}</span>
              <span class="q-source-ref">{c().ref}</span>
            </div>
            <PassageText cite={c()} />
            <Show when={lang() !== 'he' && c().en}>
              <p class="q-passage-en">{c().en}</p>
            </Show>
            <div class="q-source-actions">
              <button type="button" class="q-link" onClick={() => props.onShowOnDaf(c())}>
                {t('questions.showOnDaf')}
              </button>
              <a
                class="q-link"
                href={sefariaUrl(c().ref)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('questions.openSefaria')}
              </a>
            </div>
          </div>
        )}
      </Show>
    </li>
  );
}

export function QuestionsPanel(props: SpecialBlockProps): JSX.Element {
  const [starters] = createResource(
    () => ({ tractate: props.tractate, page: props.page }),
    (k) => loadStarters(k.tractate, k.page),
  );
  const [openIdx, setOpenIdx] = createSignal<number | null>(null);

  const showOnDaf = (c: QuestionCite) =>
    props.onHighlightRange?.({
      start: c.seg,
      end: c.segEnd,
      key: `questions:${c.id}`,
    });

  const errorText = (): string => {
    const e = starters.error as unknown;
    if (isPausedError(e)) return t('qa.error.paused');
    if (isServiceUnavailableError(e)) return t('enrich.error.unavailable');
    return t('questions.error');
  };

  return (
    <div class="q-panel">
      <Show when={starters.loading}>
        <p class="q-status">{t('questions.loading')}</p>
      </Show>
      <Show when={starters.error}>
        <p class="q-status q-status-error">{errorText()}</p>
      </Show>
      <Show when={!starters.loading && !starters.error && (starters()?.length ?? 0) === 0}>
        <p class="q-status">{t('questions.empty')}</p>
      </Show>
      <ol class="q-list">
        <For each={starters() ?? []}>
          {(item, i) => (
            <li class="q-item" classList={{ 'q-item-open': openIdx() === i() }}>
              <button
                type="button"
                class="q-question"
                aria-expanded={openIdx() === i()}
                onClick={() => setOpenIdx(openIdx() === i() ? null : i())}
              >
                <span dir="auto">{finishDisplayText(item.q)}</span>
              </button>
              <Show when={openIdx() === i()}>
                <Show when={item.why}>
                  <p class="q-why" dir="auto">
                    {finishDisplayText(item.why)}
                  </p>
                </Show>
                <ul class="q-claims">
                  <For each={item.claims}>
                    {(cl) => <Claim claim={cl} onShowOnDaf={showOnDaf} />}
                  </For>
                </ul>
                <Show when={item.confidence === 'low'}>
                  <p class="q-why">{t('questions.lowConfidence')}</p>
                </Show>
              </Show>
            </li>
          )}
        </For>
      </ol>
    </div>
  );
}

export const QUESTIONS_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'questions-panel': QuestionsPanel,
};
