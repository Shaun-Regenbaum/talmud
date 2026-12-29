/**
 * The Dvar Torah pill: three ways into one parsha. Two are written from a real
 * teaching, one on the plain meaning and one Chassidic, each with a one-minute
 * version first. The third is a modern essay, named and linked.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { aiStatus, noteAiResponse, noteAiSuccess } from '@corpus/ui/aiStatus';
import { Button } from '@corpus/ui/Button';
import { createResource } from '@corpus/ui/resource';
import { StatusMessage } from '@corpus/ui/Study';
import type { JSX } from '@solidjs/web';
import { createSignal, For, onCleanup, Show } from 'solid-js';
import { localizeRef } from '../lib/books.ts';
import { DVAR_KINDS, type DvarKind, type DvarResponse } from '../lib/dvar.ts';
import type { Parsha } from '../lib/parshiyot.ts';
import { noteIn, proseIn } from '../lib/prose';
import { sefariaHref } from '../lib/sources.ts';
import { t } from './i18n.ts';
import { TermedProse } from './TermedProse.tsx';

const KIND_LABEL = { plain: 'dvarPlain', chassidic: 'dvarChassidic' } as const;

function DvarCard(props: { parsha: Parsha; kind: DvarKind; lang: ContentLang }): JSX.Element {
  const [full, setFull] = createSignal(false);
  const [sourceOpen, setSourceOpen] = createSignal(false);
  const [copied, setCopied] = createSignal(false);
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(copiedTimer));

  const [dvar, { refetch }] = createResource(
    () => ({ section: props.parsha.section, kind: props.kind, lang: props.lang }),
    async ({ section, kind, lang }) => {
      const qs = lang !== 'en' && lang !== 'he' ? `?lang=${lang}` : '';
      const res = await fetch(`/api/dvar/${encodeURIComponent(section)}/${kind}${qs}`);
      if (res.ok) {
        noteAiSuccess();
        return (await res.json()) as DvarResponse;
      }
      noteAiResponse(await res.json().catch(() => null));
      return null;
    },
  );
  const say = (en: string, he: string) => proseIn(props.lang, en, he);
  const teacher = (d: DvarResponse) => (props.lang === 'he' ? d.teacherHe : d.teacherEn);
  const copy = async (d: DvarResponse) => {
    const body = full()
      ? noteIn(props.lang, d.fullEn, d.fullHe)
      : noteIn(props.lang, d.shortEn, d.shortHe);
    const from = t('dvarBasedOn', props.lang).replace(
      '{teaching}',
      sourceName(d, props.parsha, props.lang),
    );
    await navigator.clipboard.writeText(`${say(d.titleEn, d.titleHe)}\n\n${body}\n\n${from}`);
    setCopied(true);
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => setCopied(false), 1500);
  };

  return (
    <article class="dvar-card" data-kind={props.kind}>
      <p class="dvar-kicker">
        {t(KIND_LABEL[props.kind], props.lang)}
        <Show when={!dvar.error && dvar()}>{(d) => <> · {teacher(d())}</>}</Show>
      </p>
      <Show when={dvar.loading}>
        <StatusMessage>{t('dvarLoading', props.lang)}</StatusMessage>
      </Show>
      <Show when={!dvar.loading && (dvar.error || dvar() === null)}>
        <StatusMessage
          tone="error"
          onRetry={() => void refetch()}
          retryLabel={t('retry', props.lang)}
        >
          {t(aiStatus() ? 'aiPausedShort' : 'dvarUnavailable', props.lang)}
        </StatusMessage>
      </Show>
      <Show when={!dvar.loading && !dvar.error && dvar()}>
        {(d) => (
          <>
            <h4>{say(d().titleEn, d().titleHe)}</h4>
            <div class="dvar-question">
              <TermedProse en={d().questionEn} he={d().questionHe} lang={props.lang} />
            </div>
            <Show
              when={full()}
              fallback={<TermedProse en={d().shortEn} he={d().shortHe} lang={props.lang} />}
            >
              <TermedProse en={d().fullEn} he={d().fullHe} lang={props.lang} />
            </Show>
            <div class="dvar-actions">
              <Button onClick={() => setFull((open) => !open)}>
                {t(full() ? 'dvarShort' : 'dvarFull', props.lang)}
              </Button>
              <Button onClick={() => void copy(d())}>
                {t(copied() ? 'parshaCopied' : 'dvarCopy', props.lang)}
              </Button>
            </div>
            <button
              type="button"
              class="dvar-source-toggle"
              aria-expanded={sourceOpen() ? 'true' : 'false'}
              onClick={() => setSourceOpen((open) => !open)}
            >
              {t('dvarSource', props.lang)}: <bdi>{sourceName(d(), props.parsha, props.lang)}</bdi>
            </button>
            <Show when={sourceOpen()}>
              <div class="dvar-source">
                <p dir="rtl" lang="he">
                  {d().sourceHe}
                </p>
                <a href={sefariaHref(d().sourceRef)} target="_blank" rel="noreferrer">
                  {t('dvarOnSefaria', props.lang)}
                </a>
              </div>
            </Show>
          </>
        )}
      </Show>
    </article>
  );
}

/** Where the teaching is, as a reader would say it: "Kli Yakar · Exodus 1:9" for
 *  a commentary, "Sefat Emet · Shemot" for a book arranged by parsha. */
function sourceName(d: DvarResponse, parsha: Parsha, lang: ContentLang): string {
  const teacher = lang === 'he' ? d.teacherHe : d.teacherEn;
  const verse = / on (.+ \d+:\d+)/.exec(d.sourceRef)?.[1];
  const place = verse ? localizeRef(verse, lang) : lang === 'he' ? parsha.he : parsha.en;
  return `${teacher} · ${place}`;
}

export function DvarDrawer(props: { parsha: Parsha; lang: ContentLang }): JSX.Element {
  return (
    <section class="dvar-drawer" dir={props.lang === 'he' ? 'rtl' : 'ltr'}>
      <For each={DVAR_KINDS}>
        {(kind) => <DvarCard parsha={props.parsha} kind={kind} lang={props.lang} />}
      </For>
      <article class="dvar-card" data-kind="modern">
        <p class="dvar-kicker">
          {t('dvarModern', props.lang)} · {t('dvarSacks', props.lang)}
        </p>
        <h4 dir="ltr" lang="en">
          {props.parsha.essay.title}
        </h4>
        <p class="ui-prose">{t('dvarSacksNote', props.lang)}</p>
        <a
          class="ui-button"
          href={sefariaHref(props.parsha.essay.ref)}
          target="_blank"
          rel="noreferrer"
        >
          {t('dvarOnSefaria', props.lang)}
        </a>
      </article>
    </section>
  );
}
