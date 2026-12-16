import { Button } from '@corpus/ui/Button';
import { For, type Resource, Show } from 'solid-js';
import type {
  YerushalmiAidResponse,
  YerushalmiArgumentNote,
  YerushalmiSagesNote,
} from '../lib/yerushalmi-aids';
import {
  colorForGeneration,
  GENERATION_BY_ID,
  type GenerationId,
  generationLabelHe,
} from './generations';
import { t, uiLang } from './i18n';

function generationLabel(id: string): string {
  const info = GENERATION_BY_ID[id as GenerationId];
  if (!info) return '';
  return uiLang() === 'he' ? generationLabelHe(info) : info.label;
}

function NoteState(props: { resource: Resource<unknown>; retry: () => void }) {
  return (
    <>
      <Show when={props.resource.loading}>
        <p class="yerushalmi-notes-muted" role="status">
          {t('yerushalmi.notesWriting')}
        </p>
      </Show>
      <Show when={props.resource.error}>
        <div class="yerushalmi-notes-muted" role="alert">
          <p>{t('yerushalmi.notesFailed')}</p>
          <Button onClick={() => props.retry()}>{t('yerushalmi.retry')}</Button>
        </div>
      </Show>
    </>
  );
}

/** Trial study notes beside a Yerushalmi page: the sages named, then the argument by section. */
export function YerushalmiNotes(props: {
  inTrial: boolean;
  sages: Resource<YerushalmiAidResponse<YerushalmiSagesNote> | undefined>;
  argument: Resource<YerushalmiAidResponse<YerushalmiArgumentNote> | undefined>;
  retrySages: () => void;
  retryArgument: () => void;
  onHighlight: (range: [number, number] | null) => void;
}) {
  const he = () => uiLang() === 'he';
  const passages = (start: number, end: number) =>
    start === end
      ? t('yerushalmi.passage', { number: start + 1 })
      : t('yerushalmi.passages', { from: start + 1, to: end + 1 });
  return (
    <aside class="yerushalmi-notes" dir={he() ? 'rtl' : 'ltr'}>
      <header class="yerushalmi-notes-header">
        <h2>{t('yerushalmi.notes')}</h2>
        <span class="yerushalmi-notes-badge">{t('yerushalmi.notesTrial')}</span>
      </header>
      <Show
        when={props.inTrial}
        fallback={<p class="yerushalmi-notes-muted">{t('yerushalmi.notesOnlyTrial')}</p>}
      >
        <p class="yerushalmi-notes-muted">{t('yerushalmi.notesIntro')}</p>

        <section>
          <h3>{t('yerushalmi.sagesHeading')}</h3>
          <NoteState resource={props.sages} retry={props.retrySages} />
          <Show when={!props.sages.loading && !props.sages.error ? props.sages() : undefined}>
            {(response) => (
              <Show
                when={response().note.sages.length}
                fallback={<p class="yerushalmi-notes-muted">{t('yerushalmi.noSages')}</p>}
              >
                <ul class="yerushalmi-sage-list">
                  <For each={response().note.sages}>
                    {(sage) => (
                      <li>
                        <span
                          class="yerushalmi-sage-swatch"
                          style={{ background: colorForGeneration(sage.generation) }}
                          aria-hidden="true"
                        />
                        <span class="yerushalmi-sage-name">{he() ? sage.nameHe : sage.name}</span>
                        <Show when={!he()}>
                          <span class="yerushalmi-sage-he" dir="rtl" lang="he">
                            {sage.nameHe}
                          </span>
                        </Show>
                        <span class="yerushalmi-notes-muted">
                          {generationLabel(sage.generation)}
                          <Show when={sage.basis === 'model' && sage.generation !== 'unknown'}>
                            {' '}
                            · {t('yerushalmi.estimate')}
                          </Show>
                        </span>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            )}
          </Show>
        </section>

        <section>
          <h3>{t('yerushalmi.argumentHeading')}</h3>
          <NoteState resource={props.argument} retry={props.retryArgument} />
          <Show
            when={!props.argument.loading && !props.argument.error ? props.argument() : undefined}
          >
            {(response) => (
              <>
                <p>{he() ? response().note.summaryHe : response().note.summary}</p>
                <ol class="yerushalmi-section-list">
                  <For each={response().note.sections}>
                    {(section) => (
                      <li
                        onMouseEnter={() => props.onHighlight([section.start, section.end])}
                        onMouseLeave={() => props.onHighlight(null)}
                      >
                        <button
                          type="button"
                          class="yerushalmi-section-title"
                          onFocus={() => props.onHighlight([section.start, section.end])}
                          onBlur={() => props.onHighlight(null)}
                          onClick={() => props.onHighlight([section.start, section.end])}
                        >
                          <strong>{he() ? section.titleHe : section.title}</strong>
                          <span class="yerushalmi-notes-muted">
                            {passages(section.start, section.end)}
                          </span>
                        </button>
                        <p>{he() ? section.summaryHe : section.summary}</p>
                        <Show when={section.voices.length}>
                          <p class="yerushalmi-section-voices" dir="ltr">
                            {section.voices.join(' · ')}
                          </p>
                        </Show>
                      </li>
                    )}
                  </For>
                </ol>
              </>
            )}
          </Show>
        </section>
      </Show>
    </aside>
  );
}
