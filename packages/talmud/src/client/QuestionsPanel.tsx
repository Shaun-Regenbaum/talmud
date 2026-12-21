/**
 * QuestionsPanel — the body of the whole-daf Questions chip.
 *
 * Two beginner questions, two harder ones, and a box to ask your own. Every
 * answer is a few short claims. Under each claim the panel prints the words it
 * rests on, quoted from the Gemara or the commentary and tagged with where they
 * come from, so a reader can check the claim without clicking. A claim with
 * several sources shows every one. The server already checked each quote
 * against the real text (the `questions-ground` passes), so what is shown here
 * is our own copy of the passage.
 *
 * A typed question that is off-topic, or that the daf's sources do not answer,
 * comes back as a short refusal, never an invented answer.
 */

import { createResource } from '@corpus/ui/resource';
import { startStudy, watchStudy } from '@corpus/ui/studyMetrics';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Match, Show, Switch } from 'solid-js';
import { trackAI } from './aiActivity';
import { finishDisplayText } from './displayText';
import { isPausedError, isServiceUnavailableError } from './enrichmentQueue';
import { lang, t } from './i18n';
import { runProducer } from './runProducer';
import type { SpecialBlockProps } from './sidebar/primitives';
import './questions.css';

export interface QuestionCite {
  id: string;
  kind: 'gemara' | 'commentary' | 'parallel' | 'code';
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
  quoted?: boolean;
}
export interface AnsweredQuestion {
  q: string;
  why: string;
  claims: QuestionClaim[];
  confidence: 'high' | 'medium' | 'low';
  level?: 'beginner' | 'advanced';
}
interface AskResult {
  scope?: 'on-daf' | 'general' | 'off-topic';
  refusal?: string;
  questions: AnsweredQuestion[];
}

const MAX_CHARS = 280;

async function loadStarters(tractate: string, page: string): Promise<AnsweredQuestion[]> {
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
  const parsed = result.parsed as { questions?: AnsweredQuestion[] } | null;
  // A null result means the answer could not be read. That is an error, not
  // "no questions", so the panel can say so instead of looking empty.
  if (!parsed) throw new Error('questions: unreadable answer');
  return Array.isArray(parsed.questions) ? parsed.questions : [];
}

async function askQuestion(tractate: string, page: string, question: string): Promise<AskResult> {
  const result = await trackAI(`questions.ask:${tractate}:${page}`, 'Question', () =>
    runProducer(
      {
        enrichment_id: 'questions.ask',
        tractate,
        page,
        mark_input: { fields: {} },
        user_question: question,
        lang: lang(),
      },
      { pollTimeoutMs: 180_000 },
    ),
  );
  const parsed = result.parsed as AskResult | null;
  if (!parsed) throw new Error('questions: unreadable answer');
  return { ...parsed, questions: Array.isArray(parsed.questions) ? parsed.questions : [] };
}

async function loadQuota(): Promise<{ left: number; limit: number } | null> {
  try {
    const r = await fetch('/api/questions/quota', { credentials: 'same-origin' });
    if (!r.ok) return null;
    return (await r.json()) as { left: number; limit: number };
  } catch {
    return null;
  }
}

function sefariaUrl(ref: string): string {
  return `https://www.sefaria.org/${encodeURIComponent(ref.replace(/ /g, '_'))}`;
}

function citeTitle(c: QuestionCite): string {
  return c.kind === 'gemara' ? `${c.label} ${c.seg + 1}` : c.label;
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

/** One source under a claim: where it comes from, the quoted words, and ways to
 *  check it (the whole passage, the line on the daf, Sefaria). */
function Source(props: {
  cite: QuestionCite;
  onShowOnDaf: (c: QuestionCite) => void;
}): JSX.Element {
  const [open, setOpen] = createSignal(false);
  return (
    <div class="q-source">
      <div class="q-source-head">
        <span class="q-source-label">{citeTitle(props.cite)}</span>
        <span class="q-source-ref">{props.cite.ref}</span>
      </div>
      <Show when={props.cite.quote} fallback={<p class="q-unquoted">{t('questions.unquoted')}</p>}>
        <p dir="rtl" class="q-quote">
          {props.cite.quote}
        </p>
      </Show>
      <Show when={open()}>
        <PassageText cite={props.cite} />
        <Show when={lang() !== 'he' && props.cite.en}>
          <p class="q-passage-en">{props.cite.en}</p>
        </Show>
      </Show>
      <div class="q-source-actions">
        <button type="button" class="q-link" onClick={() => setOpen(!open())}>
          {open() ? t('questions.hidePassage') : t('questions.showPassage')}
        </button>
        <button type="button" class="q-link" onClick={() => props.onShowOnDaf(props.cite)}>
          {t('questions.showOnDaf')}
        </button>
        <a
          class="q-link"
          href={sefariaUrl(props.cite.ref)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('questions.openSefaria')}
        </a>
      </div>
    </div>
  );
}

function Claim(props: {
  claim: QuestionClaim;
  onShowOnDaf: (c: QuestionCite) => void;
}): JSX.Element {
  return (
    <li class={['q-claim', { 'q-claim-inference': props.claim.inference }]}>
      <span dir="auto">{finishDisplayText(props.claim.text)}</span>
      <Show when={props.claim.inference}>
        <span class="q-inference-tag">{t('questions.inference')}</span>
      </Show>
      <For each={props.claim.cites}>
        {(c) => <Source cite={c} onShowOnDaf={props.onShowOnDaf} />}
      </For>
    </li>
  );
}

function Answer(props: {
  item: AnsweredQuestion;
  onShowOnDaf: (c: QuestionCite) => void;
}): JSX.Element {
  return (
    <>
      <Show when={props.item.why}>
        <p class="q-why" dir="auto">
          {finishDisplayText(props.item.why)}
        </p>
      </Show>
      <ul class="q-claims">
        <For each={props.item.claims}>
          {(cl) => <Claim claim={cl} onShowOnDaf={props.onShowOnDaf} />}
        </For>
      </ul>
      <Show when={props.item.confidence === 'low'}>
        <p class="q-why">{t('questions.lowConfidence')}</p>
      </Show>
    </>
  );
}

function QuestionRow(props: {
  item: AnsweredQuestion;
  open: boolean;
  onToggle: () => void;
  onShowOnDaf: (c: QuestionCite) => void;
}): JSX.Element {
  return (
    <li class={['q-item', { 'q-item-open': props.open }]}>
      <button
        type="button"
        class="q-question"
        aria-expanded={props.open ? 'true' : 'false'}
        onClick={props.onToggle}
      >
        <span dir="auto">{finishDisplayText(props.item.q)}</span>
      </button>
      <Show when={props.open}>
        <Answer item={props.item} onShowOnDaf={props.onShowOnDaf} />
      </Show>
    </li>
  );
}

interface Asked {
  id: number;
  q: string;
  state: 'loading' | 'done' | 'error';
  result?: AskResult;
  error?: string;
}

export function QuestionsPanel(props: SpecialBlockProps): JSX.Element {
  const [starters] = createResource(
    () => ({ tractate: props.tractate, page: props.page }),
    (k) => loadStarters(k.tractate, k.page),
  );
  const [quota, { refetch: refetchQuota }] = createResource(loadQuota);
  const [openKey, setOpenKey] = createSignal<string | null>('s:0');
  const [draft, setDraft] = createSignal('');
  const [asked, setAsked] = createSignal<Asked[]>([]);
  let nextId = 1;
  watchStudy(
    () => openKey()?.startsWith('a:') && openKey(),
    () => 'typed-answer',
    () => {
      const row = asked().find((a) => `a:${a.id}` === openKey());
      if (!row || row.state === 'loading') return;
      if (row.state === 'error') return 'failed';
      return row.result?.questions.length ? 'ready' : 'empty';
    },
  );
  const toggleStarter = (key: string) => {
    if (openKey() === key) setOpenKey(null);
    else {
      setOpenKey(key);
      startStudy('starter-answer')('ready');
    }
  };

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

  const beginner = () => (starters() ?? []).filter((q) => q.level !== 'advanced');
  const advanced = () => (starters() ?? []).filter((q) => q.level === 'advanced');
  const busy = () => asked().some((a) => a.state === 'loading');
  const noneLeft = () => (quota()?.left ?? 1) <= 0;

  const patch = (id: number, next: Partial<Asked>) =>
    setAsked((list) => list.map((a) => (a.id === id ? { ...a, ...next } : a)));

  const submit = async (e: Event) => {
    e.preventDefault();
    const q = draft().trim();
    if (q.length < 3 || busy()) return;
    const id = nextId++;
    setAsked((list) => [{ id, q, state: 'loading' }, ...list]);
    setDraft('');
    setOpenKey(`a:${id}`);
    try {
      const result = await askQuestion(props.tractate, props.page, q);
      patch(id, { state: 'done', result });
    } catch (err) {
      const msg = isPausedError(err)
        ? t('qa.error.paused')
        : isServiceUnavailableError(err)
          ? t('enrich.error.unavailable')
          : (err as Error)?.message || t('questions.error');
      patch(id, { state: 'error', error: msg });
    } finally {
      refetchQuota();
    }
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

      <Show when={beginner().length > 0}>
        <h3 class="q-group">{t('questions.beginner')}</h3>
        <ol class="q-list">
          <For each={beginner()}>
            {(item, i) => (
              <QuestionRow
                item={item}
                open={openKey() === `s:${i()}`}
                onToggle={() => toggleStarter(`s:${i()}`)}
                onShowOnDaf={showOnDaf}
              />
            )}
          </For>
        </ol>
      </Show>
      <Show when={advanced().length > 0}>
        <h3 class="q-group">{t('questions.advanced')}</h3>
        <ol class="q-list">
          <For each={advanced()}>
            {(item, i) => (
              <QuestionRow
                item={item}
                open={openKey() === `s:b${i()}`}
                onToggle={() => toggleStarter(`s:b${i()}`)}
                onShowOnDaf={showOnDaf}
              />
            )}
          </For>
        </ol>
      </Show>

      <h3 class="q-group">{t('questions.askLabel')}</h3>
      <form class="q-ask" onSubmit={submit}>
        <textarea
          class="q-ask-input"
          dir="auto"
          rows="2"
          maxlength={MAX_CHARS}
          placeholder={t('questions.askPlaceholder')}
          value={draft()}
          disabled={noneLeft()}
          onInput={(e) => setDraft(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) submit(e);
          }}
        />
        <div class="q-ask-row">
          <span class="q-ask-quota">
            <Show when={quota()}>
              {(qt) => (
                <>
                  {qt().left} {t('questions.of')} {qt().limit} {t('questions.quotaLeft')}
                </>
              )}
            </Show>
          </span>
          <button
            type="submit"
            class="q-ask-button"
            disabled={busy() || noneLeft() || draft().trim().length < 3}
          >
            {t('questions.askButton')}
          </button>
        </div>
      </form>

      <Show when={asked().length > 0}>
        <h3 class="q-group">{t('questions.yourQuestions')}</h3>
        <ol class="q-list">
          <For each={asked()}>
            {(a) => (
              <li class={['q-item', { 'q-item-open': openKey() === `a:${a.id}` }]}>
                <button
                  type="button"
                  class="q-question"
                  aria-expanded={openKey() === `a:${a.id}` ? 'true' : 'false'}
                  onClick={() => setOpenKey(openKey() === `a:${a.id}` ? null : `a:${a.id}`)}
                >
                  <span dir="auto">{a.q}</span>
                </button>
                <Show when={openKey() === `a:${a.id}`}>
                  <Switch>
                    <Match when={a.state === 'loading'}>
                      <p class="q-status q-pad">{t('questions.asking')}</p>
                    </Match>
                    <Match when={a.state === 'error'}>
                      <p class="q-status q-status-error q-pad">{a.error}</p>
                    </Match>
                    <Match when={a.state === 'done' && (a.result?.questions.length ?? 0) > 0}>
                      <Answer item={(a.result as AskResult).questions[0]} onShowOnDaf={showOnDaf} />
                    </Match>
                    <Match when={a.state === 'done'}>
                      <div class="q-pad">
                        <p class="q-refusal" dir="auto">
                          {a.result?.refusal || t('questions.noAnswer')}
                        </p>
                        <Show when={a.result?.scope !== 'off-topic'}>
                          <a
                            class="q-link"
                            href={`https://www.sefaria.org/search?q=${encodeURIComponent(a.q)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {t('questions.searchSefaria')}
                          </a>
                        </Show>
                      </div>
                    </Match>
                  </Switch>
                </Show>
              </li>
            )}
          </For>
        </ol>
      </Show>
    </div>
  );
}

export const QUESTIONS_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'questions-panel': QuestionsPanel,
};
