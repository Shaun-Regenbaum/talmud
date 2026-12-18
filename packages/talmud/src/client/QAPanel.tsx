/**
 * QAPanel — "Questions" expander attached to a mark instance card. Used on
 * argument-move and pesukim today; any mark that registers
 * `<mark>.suggested-questions` + `<mark>.qa` enrichments can mount this.
 *
 * What it does
 * ------------
 * 1. Renders a collapsed "Questions" button. The first time the user
 *    expands it, fetches the curated suggested-questions list (via
 *    /api/run for `<mark>.suggested-questions`) AND the
 *    community-asked registry (via /api/qa/registry).
 * 2. Shows the top 1-2 questions by default; "show more" reveals the rest
 *    (curated first, then community, ranked by clickCount).
 * 3. Clicking a question lazy-loads its answer via /api/run for
 *    `<mark>.qa` with `user_question` set. The answer caches in shared
 *    KV so the second person to ask the same question gets it instantly.
 * 4. "+ Ask your own question" opens a textarea + submit. Submit POSTs to
 *    /api/qa/ask which validates, rate-limits, appends to the registry, and
 *    kicks the LLM job. The submitted question then renders inline with a
 *    loading state until the answer arrives.
 *
 * Why a new component (not MarkEnrichmentCards)
 * ---------------------------------------------
 * MarkEnrichmentCards auto-fires every aggregate on mount. We need parameterized,
 * on-demand fetches keyed by question text; the existing card has no slot for
 * user-supplied `qualifier` strings. We POST to /api/run directly with
 * `user_question` in the body.
 */

import { Button } from '@corpus/ui/Button';
import { StatusMessage } from '@corpus/ui/Study';
import { startStudy } from '@corpus/ui/studyMetrics';
import './reader-controls.css';
import { createEffect, createSignal, For, onCleanup, onSettled, Show } from 'solid-js';
import { createResource } from '@corpus/ui/resource';
import type { JSX } from '@solidjs/web';
import { trackAI } from './aiActivity';
import { finishDisplayText } from './displayText';
import { isPausedError, isServiceUnavailableError, type RunResult } from './enrichmentQueue';
import { Hebraized } from './Hebraized';
import { lang, t } from './i18n';
import { runProducer } from './runProducer';
import { tutorialPrefetch } from './tutorial';

export interface QAPanelProps {
  /** Mark id — drives which `<mark>.suggested-questions` + `<mark>.qa`
   *  enrichments are invoked, and which registry partition the community
   *  questions live in. */
  mark: 'argument-move' | 'pesukim' | 'aggadata';
  /** Stable id for the instance — argument-move's fields.id, pesukim's
   *  verseRef, etc. Used as the registry partition. */
  instanceId: string;
  /** The mark instance that the worker needs to recreate the run. */
  instance: unknown;
  tractate: string;
  page: string;
}

interface SuggestedQuestion {
  q: string;
  why_useful: string;
}
interface SuggestedQuestionsPayload {
  questions: SuggestedQuestion[];
}

interface CommunityQuestion {
  q: string;
  qHash: string;
  askedAt: number;
  clickCount: number;
}
interface RegistryPayload {
  community: CommunityQuestion[];
}

interface QAAnswer {
  answer: string;
  confidence: 'high' | 'medium' | 'low';
}

async function runEnrichmentDirect(
  enrichmentId: string,
  tractate: string,
  page: string,
  markInput: unknown,
  userQuestion?: string,
): Promise<RunResult> {
  const body: Record<string, unknown> = {
    enrichment_id: enrichmentId,
    tractate,
    page,
    mark_input: markInput,
    lang: lang(),
  };
  if (userQuestion) body.user_question = userQuestion;
  return runProducer(body, { pollTimeoutMs: 300_000 });
}

async function fetchSuggested(
  mark: string,
  tractate: string,
  page: string,
  instanceId: string,
  instance: unknown,
): Promise<SuggestedQuestion[]> {
  const enrichmentId = `${mark}.suggested-questions`;
  const result = await trackAI(
    `${enrichmentId}:${tractate}:${page}:${instanceId}`,
    `Questions · ${instanceId}`,
    () => runEnrichmentDirect(enrichmentId, tractate, page, instance),
  );
  const parsed = result.parsed as SuggestedQuestionsPayload | null;
  return Array.isArray(parsed?.questions) ? parsed!.questions : [];
}

async function fetchRegistry(
  mark: string,
  tractate: string,
  page: string,
  instanceId: string,
): Promise<CommunityQuestion[]> {
  const q = new URLSearchParams({ tractate, page, mark, instance_id: instanceId });
  const r = await fetch(`/api/qa/registry?${q.toString()}`);
  if (!r.ok) return [];
  const j = (await r.json()) as RegistryPayload;
  return Array.isArray(j.community) ? j.community : [];
}

async function fetchAnswer(
  mark: string,
  tractate: string,
  page: string,
  instanceId: string,
  instance: unknown,
  question: string,
): Promise<QAAnswer | null> {
  const enrichmentId = `${mark}.qa`;
  const result = await trackAI(
    `${enrichmentId}:${tractate}:${page}:${instanceId}:${question.slice(0, 40)}`,
    `Answering · ${question.slice(0, 80)}`,
    () => runEnrichmentDirect(enrichmentId, tractate, page, instance, question),
  );
  const parsed = result.parsed as QAAnswer | null;
  if (parsed && typeof parsed.answer === 'string') return parsed;
  return null;
}

async function postAsk(
  mark: string,
  tractate: string,
  page: string,
  instanceId: string,
  instance: unknown,
  question: string,
): Promise<{
  qHash: string;
  alreadyAsked: boolean;
  rateLimited?: boolean;
  paused?: boolean;
  error?: string;
}> {
  const r = await fetch('/api/qa/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tractate,
      page,
      mark,
      instance_id: instanceId,
      mark_input: instance,
      question,
      lang: lang(),
    }),
  });
  const j = (await r.json()) as {
    qHash?: string;
    alreadyAsked?: boolean;
    rateLimited?: boolean;
    paused?: boolean;
    error?: string;
  };
  if (!r.ok) {
    return {
      qHash: '',
      alreadyAsked: false,
      rateLimited: r.status === 429 && !j.paused,
      paused: j.paused === true,
      error: j.error ?? `HTTP ${r.status}`,
    };
  }
  return {
    qHash: j.qHash ?? '',
    alreadyAsked: j.alreadyAsked === true,
    rateLimited: j.rateLimited === true,
  };
}

const DEFAULT_VISIBLE = 2;

// Flavor copy for the per-question loading state. Picked once when the run
// kicks off and stored alongside the loading state so it doesn't re-roll on
// every Solid re-render. Same playful voice as MarkEnrichmentCards'
// loadingCopy() so the panel feels consistent with the rest of the daf.
const QA_LOADING_OPTIONS = [
  'Asking the Rabbis…',
  'Checking a Sefer…',
  'Asking my Chavruta…',
  'Double-Checking the Sugya…',
  'Checking Rashi…',
  'Asking the Maggid Shiur…',
];
function pickQALoadingCopy(): string {
  return QA_LOADING_OPTIONS[Math.floor(Math.random() * QA_LOADING_OPTIONS.length)];
}

// Bounds the tutorial's background answer pre-warm: only the first couple of
// panels, only their first few questions, deduped, so we don't fan out the
// whole open note into a burst of LLM calls.
const qaPrefetched = new Set<string>();
let qaPrefetchPanels = 0;
const MAX_QA_PREFETCH_PANELS = 2;
const MAX_QA_PREFETCH_QUESTIONS = 3;

export default function QAPanel(props: QAPanelProps): JSX.Element {
  // During the tutorial, quietly warm a few suggested-question answers so the
  // Q&A step's questions click through instantly instead of generating live.
  onSettled(() => {
    if (!tutorialPrefetch()) return;
    const key = `${props.mark}:${props.instanceId}`;
    if (qaPrefetched.has(key) || qaPrefetchPanels >= MAX_QA_PREFETCH_PANELS) return;
    qaPrefetched.add(key);
    qaPrefetchPanels++;
    void (async () => {
      try {
        const qs = await fetchSuggested(
          props.mark,
          props.tractate,
          props.page,
          props.instanceId,
          props.instance,
        );
        for (const q of qs.slice(0, MAX_QA_PREFETCH_QUESTIONS)) {
          await runEnrichmentDirect(
            `${props.mark}.qa`,
            props.tractate,
            props.page,
            props.instance,
            q.q,
          ).catch(() => {});
        }
      } catch {
        /* best-effort cache warm */
      }
    })();
  });

  const mark = (): 'argument-move' | 'pesukim' | 'aggadata' => props.mark;
  const instanceId = (): string => props.instanceId;
  const instance = (): unknown => props.instance;

  const [expanded, setExpanded] = createSignal(false);
  const [showAll, setShowAll] = createSignal(false);
  const [askingOpen, setAskingOpen] = createSignal(false);
  const [askText, setAskText] = createSignal('');
  const [askError, setAskError] = createSignal<string | null>(null);
  const [openAnswers, setOpenAnswers] = createSignal<
    Record<
      string,
      {
        state: 'loading' | 'ok' | 'error';
        data?: QAAnswer;
        error?: string;
        /** Loading flavor copy. Picked once at the loading-state transition so
         *  it doesn't shuffle on every re-render. */
        loadingCopy?: string;
      }
    >
  >({});

  // This panel is reused across instances when the parent card is kept mounted
  // and only its instance prop changes (e.g. switching between two aggadata
  // stories / pesukim in the sidebar — the card is keyed on kind, not instance).
  // The resources below re-key on instanceId(), but these fold/draft signals do
  // not, so reset them on instance change — otherwise the previous instance's
  // expanded state and opened answers bleed into the next one.
  createEffect(() => {
    void props.instanceId;
    setExpanded(false);
    setShowAll(false);
    setAskingOpen(false);
    setAskText('');
    setAskError(null);
    setOpenAnswers({});
  });

  // Two parallel resources, both gated on `expanded` so we don't pay
  // anything until the user opens the panel for the first time.
  // lang() is in the resource source (`l`) so switching language re-fetches the
  // suggested questions under the new lang (they're LLM-generated, so they
  // differ EN↔HE) instead of leaving the old language's list shown until reload.
  const [suggested] = createResource(
    () =>
      expanded()
        ? {
            mk: mark(),
            t: props.tractate,
            p: props.page,
            m: instanceId(),
            i: instance(),
            l: lang(),
          }
        : null,
    (k) => fetchSuggested(k.mk, k.t, k.p, k.m, k.i),
  );
  const [registry, { refetch: refetchRegistry, mutate: setRegistry }] = createResource(
    () =>
      expanded()
        ? { mk: mark(), t: props.tractate, p: props.page, m: instanceId(), l: lang() }
        : null,
    (k) => fetchRegistry(k.mk, k.t, k.p, k.m),
  );

  // Combined, ordered list of questions. Curated first (in their generated
  // order), then community sorted by clickCount desc. Each entry knows its
  // origin so we can render a small badge.
  type CombinedQuestion = {
    q: string;
    why?: string;
    origin: 'curated' | 'community';
    clickCount?: number;
    qHash?: string;
  };
  const combined = (): CombinedQuestion[] => {
    const out: CombinedQuestion[] = [];
    const sList = suggested() ?? [];
    for (const s of sList) out.push({ q: s.q, why: s.why_useful, origin: 'curated' });
    const cList = (registry() ?? []).slice().sort((a, b) => b.clickCount - a.clickCount);
    for (const c of cList) {
      // Dedupe: if a curated and a community question normalize identical,
      // keep the curated one (it has the why-useful copy).
      const dup = out.some((x) => normalizeQ(x.q) === normalizeQ(c.q));
      if (dup) continue;
      out.push({ q: c.q, origin: 'community', clickCount: c.clickCount, qHash: c.qHash });
    }
    return out;
  };

  const visibleList = () => {
    const all = combined();
    if (showAll()) return all;
    const top = all.slice(0, DEFAULT_VISIBLE);
    // Pin any below-the-fold item with an open answer panel so a just-asked
    // (or just-clicked) question stays visible without forcing "show more".
    const opened = openAnswers();
    const extras = all.slice(DEFAULT_VISIBLE).filter((it) => opened[normalizeQ(it.q)]);
    return [...top, ...extras];
  };
  const hiddenCount = () => {
    const all = combined();
    if (showAll()) return 0;
    const opened = openAnswers();
    const belowFold = all.slice(DEFAULT_VISIBLE);
    const shown = belowFold.filter((it) => opened[normalizeQ(it.q)]).length;
    return Math.max(0, belowFold.length - shown);
  };

  const activeAttempts = new Map<string, ReturnType<typeof startStudy>>();
  createEffect(() => {
    void props.instanceId;
    void expanded();
    onCleanup(() => {
      for (const finish of activeAttempts.values()) finish('left');
      activeAttempts.clear();
    });
  });
  const handleQuestionClick = async (q: string) => {
    const key = normalizeQ(q);
    const cur = openAnswers()[key];
    if (cur) {
      activeAttempts.get(key)?.('left');
      activeAttempts.delete(key);
      // Toggle closed if already shown.
      setOpenAnswers((m) => {
        const next = { ...m };
        delete next[key];
        return next;
      });
      return;
    }
    const finish = startStudy('answer');
    activeAttempts.set(key, finish);
    setOpenAnswers((m) => ({
      ...m,
      [key]: { state: 'loading', loadingCopy: pickQALoadingCopy() },
    }));
    try {
      const ans = await fetchAnswer(
        mark(),
        props.tractate,
        props.page,
        instanceId(),
        instance(),
        q,
      );
      if (!ans) throw new Error('empty answer');
      setOpenAnswers((m) => ({ ...m, [key]: { state: 'ok', data: ans } }));
      finish(ans.answer.trim() ? 'ready' : 'empty');
      // Best-effort click bump for community questions.
      const ce = combined().find((x) => normalizeQ(x.q) === key);
      if (ce?.origin === 'community' && ce.qHash) {
        void fetch('/api/qa/click', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tractate: props.tractate,
            page: props.page,
            mark: mark(),
            instance_id: instanceId(),
            qHash: ce.qHash,
          }),
        }).catch(() => {
          /* swallow */
        });
      }
    } catch (err) {
      finish('failed');
      const msg = isPausedError(err)
        ? t('qa.error.paused')
        : isServiceUnavailableError(err)
          ? t('enrich.error.unavailable')
          : String((err as Error)?.message ?? err);
      setOpenAnswers((m) => ({ ...m, [key]: { state: 'error', error: msg } }));
    }
  };

  const submitAsk = async () => {
    const q = askText().trim();
    if (q.length === 0) return;
    if (q.length > 280) {
      setAskError(t('qa.error.tooLong'));
      return;
    }
    setAskError(null);
    const reply = await postAsk(mark(), props.tractate, props.page, instanceId(), instance(), q);
    if (reply.error) {
      setAskError(
        reply.paused
          ? t('qa.error.paused')
          : reply.rateLimited
            ? t('qa.error.rateLimit')
            : isServiceUnavailableError(reply.error)
              ? t('enrich.error.unavailable')
              : reply.error,
      );
      return;
    }
    // Optimistically prepend to registry so it appears immediately, then
    // open the answer panel (which will hit cache if reply.alreadyAsked or
    // wait for the LLM if novel).
    setRegistry((cur) => {
      const list = Array.isArray(cur) ? cur.slice() : [];
      // Avoid double-push if it was already there.
      if (!list.some((e) => e.qHash === reply.qHash)) {
        list.unshift({ q, qHash: reply.qHash, askedAt: Date.now(), clickCount: 1 });
      }
      return list;
    });
    setAskText('');
    setAskingOpen(false);
    void handleQuestionClick(q);
    // Refresh registry in the background so the canonical view shows up
    // on next open.
    void refetchRegistry();
  };

  return (
    <div
      class="reader-qa"
      data-tour="argument-qa"
      style={{
        'margin-top': '0.6rem',
        'border-top': '1px solid var(--line)',
        'padding-top': '0.5rem',
      }}
    >
      <Button type="button" onClick={() => setExpanded(!expanded())} aria-expanded={expanded()}>
        <span>{expanded() ? '−' : '+'}</span>
        <span>{t('qa.questions')}</span>
      </Button>

      <Show when={expanded()}>
        <div style={{ 'margin-top': '0.55rem' }}>
          <Show when={suggested.loading || registry.loading}>
            <StatusMessage tone="loading">{t('qa.loadingQuestions')}</StatusMessage>
          </Show>

          <For each={visibleList()}>
            {(item) => {
              const key = normalizeQ(item.q);
              const ans = () => openAnswers()[key];
              return (
                <div style={{ 'margin-bottom': '0.4rem' }}>
                  <Button
                    type="button"
                    onClick={() => handleQuestionClick(item.q)}
                    // Title is an HTML attribute — can't host a JSX component,
                    // so the tooltip uses the synchronous paragraph formatter.
                    title={
                      item.why ? finishDisplayText(item.why, { english: lang() === 'en' }) : ''
                    }
                    class="reader-qa-question"
                    active={!!ans()}
                    aria-expanded={!!ans()}
                  >
                    <span aria-hidden="true">›</span>
                    <span style={{ 'min-width': 0 }}>
                      <Hebraized text={item.q} />
                    </span>
                    <Show when={item.origin === 'community'}>
                      <span
                        style={{
                          'margin-left': '0.4rem',
                          'font-size': '0.62rem',
                          color: 'inherit',
                          'text-transform': 'uppercase',
                          'letter-spacing': '0.05em',
                        }}
                      >
                        {t('qa.community')}
                        <Show when={typeof item.clickCount === 'number' && item.clickCount! > 1}>
                          {' '}
                          · {t('qa.askedCount', { count: item.clickCount! })}
                        </Show>
                      </span>
                    </Show>
                  </Button>
                  <Show when={ans()}>
                    {(state) => (
                      <div
                        style={{
                          'margin-top': '0.3rem',
                          padding: '0.5rem 0.65rem',
                          background: 'var(--surface)',
                          border: '1px solid var(--line)',
                          'border-radius': '4px',
                          'font-size': '0.85rem',
                          color: 'var(--fg)',
                          'line-height': 1.55,
                        }}
                      >
                        <Show when={state().state === 'loading'}>
                          <span style={{ color: 'var(--muted)', 'font-style': 'italic' }}>
                            {state().loadingCopy ?? 'Asking the Rabbis…'}
                          </span>
                        </Show>
                        <Show when={state().state === 'error'}>
                          <span
                            style={{
                              color: 'var(--accent-strong)',
                              'font-family': 'monospace',
                              'font-size': '0.78rem',
                            }}
                          >
                            {state().error}
                          </span>
                        </Show>
                        <Show when={state().state === 'ok' && state().data}>
                          <p style={{ margin: 0 }}>
                            <Hebraized text={state().data!.answer} />
                          </p>
                          <Show when={state().data!.confidence === 'low'}>
                            <div
                              style={{
                                'margin-top': '0.35rem',
                                'font-size': '0.7rem',
                                color: '#a16207',
                              }}
                            >
                              {t('qa.lowConfidence')}
                            </div>
                          </Show>
                        </Show>
                      </div>
                    )}
                  </Show>
                </div>
              );
            }}
          </For>

          <Show when={!suggested.loading && !registry.loading && combined().length === 0}>
            <StatusMessage tone="empty">{t('qa.empty')}</StatusMessage>
          </Show>

          <Show when={hiddenCount() > 0 && !showAll()}>
            <Button type="button" onClick={() => setShowAll(true)}>
              ⌄ {t('qa.showMore', { count: hiddenCount() })}
            </Button>
          </Show>
          <Show when={showAll() && combined().length > DEFAULT_VISIBLE}>
            <Button type="button" onClick={() => setShowAll(false)}>
              ⌃ {t('qa.showLess')}
            </Button>
          </Show>

          {/* Custom-question affordance */}
          <div style={{ 'margin-top': '0.55rem' }}>
            <Show
              when={!askingOpen()}
              fallback={
                <div>
                  <textarea
                    aria-label={t('qa.askYourOwn')}
                    value={askText()}
                    onInput={(e) => setAskText((e.currentTarget as HTMLTextAreaElement).value)}
                    placeholder={t('qa.placeholder')}
                    rows={3}
                    style={{
                      width: '100%',
                      'box-sizing': 'border-box',
                      padding: '0.45rem 0.55rem',
                      border: '1px solid var(--line)',
                      'border-radius': '4px',
                      'font-family': 'inherit',
                      'font-size': '0.85rem',
                      'line-height': 1.45,
                      color: 'var(--fg)',
                      resize: 'vertical',
                    }}
                  />
                  <Show when={askError()}>
                    <div
                      style={{
                        'margin-top': '0.3rem',
                        'font-size': '0.75rem',
                        color: 'var(--accent-strong)',
                      }}
                    >
                      {askError()}
                    </div>
                  </Show>
                  <div
                    style={{
                      display: 'flex',
                      gap: '0.4rem',
                      'margin-top': '0.4rem',
                    }}
                  >
                    <Button
                      type="button"
                      onClick={() => {
                        void submitAsk();
                      }}
                      disabled={askText().trim().length === 0}
                      variant="primary"
                    >
                      {t('qa.submit')}
                    </Button>
                    <Button
                      type="button"
                      onClick={() => {
                        setAskingOpen(false);
                        setAskText('');
                        setAskError(null);
                      }}
                    >
                      {t('qa.cancel')}
                    </Button>
                  </div>
                  <Show when={suggested() || registry()}>
                    <div
                      style={{
                        'margin-top': '0.4rem',
                        'font-size': '0.7rem',
                        color: 'var(--muted)',
                      }}
                    >
                      {t('qa.privacy')}
                    </div>
                  </Show>
                </div>
              }
            >
              <Button type="button" onClick={() => setAskingOpen(true)}>
                <span style={{ 'font-size': '0.9rem', color: 'var(--muted)' }}>+</span>
                <span>{t('qa.askYourOwn')}</span>
              </Button>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}

function normalizeQ(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}
