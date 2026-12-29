import type { ContentLang } from '@corpus/core/cache/lang';
import { aiStatus, noteAiResponse, noteAiSuccess } from '@corpus/ui/aiStatus';
import { Button } from '@corpus/ui/Button';
import { createResource } from '@corpus/ui/resource';
import { revealInPanel } from '@corpus/ui/reveal';
import { ChoiceCard, SectionHeading, SourceCard, StatusMessage } from '@corpus/ui/Study';
import { StudyOverview } from '@corpus/ui/StudyOverview';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, For, Show } from 'solid-js';
import { localizeRef } from '../lib/books.ts';
import {
  type Haftarah,
  type ParshaFlowSection,
  type ParshaRange,
  type ParshaSectionStudy,
  type ParshaStudy,
  type ParshaThread,
  parshaQuery,
  sanitizeParshaTerms,
} from '../lib/parsha.ts';
import { noteIn, proseIn } from '../lib/prose';
import { HaftarahSection } from './HaftarahSection.tsx';
import { t } from './i18n.ts';
import { PARSHA_KIND_LABEL, ParshaMap } from './ParshaMap.tsx';
import { TermedProse } from './TermedProse.tsx';

export interface ParshaDrawerProps {
  study: ParshaStudy;
  lang: ContentLang;
  location: 'israel' | 'diaspora';
  onOpenText: (book: string, chapter: number, verse: number) => void;
  /** This week's haftarah, in each custom that has its own. */
  haftarot: readonly Haftarah[];
  /** Turn to a haftarah and mark its verses. */
  onOpenHaftarah: (range: ParshaRange) => void;
  /** Highlight a flow section's verse range in the reader (null clears it).
   *  Fires on selecting a move — the drawer stays open. */
  onFocusRange: (section: ParshaFlowSection | null) => void;
  /** Preview a move's verse range while the pointer is over it in the map
   *  (null when it leaves). */
  onHoverRange?: (section: ParshaFlowSection | null) => void;
}

function sourceUrl(ref: string): string {
  return `https://www.sefaria.org/${encodeURI(ref.replace(/ /g, '_'))}`;
}

export function ParshaDrawer(props: ParshaDrawerProps): JSX.Element {
  const textFor = (language: ContentLang, en: string, he: string) =>
    proseIn(language, en, he, props.study.terms ?? []);
  const noteFor = (en: string, he: string) => noteIn(props.lang, en, he, props.study.terms ?? []);
  const langSuffix = () =>
    props.lang !== 'en' && props.lang !== 'he' ? `&lang=${props.lang}` : '';
  const [selected, setSelected] = createSignal<number | null>(null);
  const [threadRequest, setThreadRequest] = createSignal<{ index: number } | null>(null);
  const [copied, setCopied] = createSignal(false);
  // Reset any open section/thread when switching into or out of French/Spanish:
  // each language's parsha-overview can split the portion into different moves.
  createEffect(langSuffix, () => {
    setSelected(null);
    setThreadRequest(null);
    props.onFocusRange(null);
  });
  const [thread] = createResource(
    () => {
      const req = threadRequest();
      return req ? { index: req.index, lang: langSuffix() } : null;
    },
    async ({ index, lang }) => {
      const response = await fetch(
        `/api/parsha-thread/${index}?${parshaQuery(props.location, props.study.ref)}${lang}`,
      );
      if (response.ok) {
        noteAiSuccess();
        return (await response.json()) as ParshaThread;
      }
      noteAiResponse(await response.json().catch(() => null));
      return null;
    },
  );
  // The selected move's in-depth close reading (cached server-side; warm-cron
  // pre-warms it, so this is usually instant).
  const [deep] = createResource(
    () => (selected() === null ? null : { index: selected() as number, lang: langSuffix() }),
    async ({ index, lang }) => {
      const response = await fetch(
        `/api/parsha-section/${index}?${parshaQuery(props.location, props.study.ref)}${lang}`,
      );
      if (response.ok) {
        noteAiSuccess();
        return (await response.json()) as ParshaSectionStudy;
      }
      noteAiResponse(await response.json().catch(() => null));
      return null;
    },
  );
  let threadPanel: HTMLElement | undefined;
  createEffect(threadRequest, (request) => {
    if (!request) return;
    requestAnimationFrame(() =>
      threadPanel?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  });

  // The detail opens below the column, which on a tall portion sits under the
  // fold. Center it in the drawer and pulse it once, so the reader sees which
  // text describes the move they picked (the same reveal the Talmud map uses).
  let openMove: HTMLElement | undefined;
  createEffect(selected, (index) => {
    if (index === null) return;
    requestAnimationFrame(() => {
      if (openMove) revealInPanel(openMove);
    });
  });

  // Selecting a move highlights its verse range in the reader and opens its
  // close reading in place; selecting it again collapses and clears both.
  const choose = (index: number) => {
    if (selected() === index) {
      setSelected(null);
      setThreadRequest(null);
      props.onFocusRange(null);
      return;
    }
    setSelected(index);
    if (threadRequest()?.index !== index) setThreadRequest(null);
    props.onFocusRange(props.study.flow[index] ?? null);
  };

  const buildThread = (index: number) => {
    setThreadRequest({ index });
  };

  /** The hover-hint pool for a section's close reading: its own terms first
   *  (they win a surface collision), then the whole-parsha pool. */
  const deepTerms = (value: ParshaSectionStudy) =>
    sanitizeParshaTerms([...(value.terms ?? []), ...(props.study.terms ?? [])]);

  const copyDvar = async () => {
    const value = thread();
    if (!value) return;
    const text = noteFor(value.dvarEn, value.dvarHe);
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const selectedFlow = (): ParshaFlowSection | undefined => {
    const index = selected();
    return index === null ? undefined : props.study.flow[index];
  };

  const verseCount = (index: number): number | undefined =>
    props.study.map?.units.find((span) => span.index === index)?.verses;

  /** Draw the column only when the map accounts for EVERY move. `buildParshaMap`
   *  drops a unit it can't place on the verse axis, and the column has no row
   *  for a move it can't position — so a partial map would make that move
   *  vanish from the drawer entirely. The plain list stands in instead: less
   *  picture, nothing lost. */
  const drawColumn = (): boolean =>
    !!props.study.map && props.study.map.units.length === props.study.flow.length;

  return (
    <section class="parsha-study">
      {/* The map comes first: a reader sees the whole portion before reading
          about any of it. */}
      <section class="parsha-section parsha-map-first">
        <SectionHeading
          title={t('parshaMoveByMove', props.lang)}
          detail={
            <>
              {drawColumn()
                ? `${props.study.map?.totalVerses} ${t('versesLower', props.lang)} · `
                : ''}
              {props.study.flow.length} {t('parshaMoves', props.lang)}
            </>
          }
        />

        {/* The column IS the list: every move's title sits beside its own
            stretch of the portion. Where there is no map to draw, the plain
            list below stands in. */}
        <Show
          when={drawColumn()}
          fallback={
            <ol class="parsha-flow">
              <For each={props.study.flow}>
                {(section, index) => (
                  <li>
                    <ChoiceCard
                      active={selected() === index()}
                      onClick={() => choose(index())}
                      title={textFor(props.lang, section.titleEn, section.titleHe)}
                      detail={section.ref.replace(`${props.study.book} `, '')}
                    />
                  </li>
                )}
              </For>
            </ol>
          }
        >
          <ParshaMap
            study={props.study}
            lang={props.lang}
            selected={selected()}
            onSelect={choose}
            onHover={(index) =>
              props.onHoverRange?.(index === null ? null : (props.study.flow[index] ?? null))
            }
            onOpenVerse={(chapter, verse) => props.onOpenText(props.study.book, chapter, verse)}
          />
        </Show>

        {/* The selected move opens BELOW the column — the titles are placed by
            their verse positions, so nothing can expand in place without
            breaking the map's geometry. */}
        <Show when={selectedFlow()}>
          {(section) => (
            <div class="parsha-flow-deep" ref={(element) => (openMove = element)}>
              <p class="parsha-flow-kicker">
                <span dir="ltr">{section().ref.replace(`${props.study.book} `, '')}</span> ·{' '}
                {PARSHA_KIND_LABEL[section().kind][props.lang]}
                <Show when={verseCount(selected() ?? -1)}>
                  {(count) => (
                    <>
                      {' · '}
                      {count()} {t('versesLower', props.lang)}
                    </>
                  )}
                </Show>
              </p>
              <h5 class="parsha-flow-title">
                {textFor(props.lang, section().titleEn, section().titleHe)}
              </h5>
              <p class="parsha-flow-summary">{noteFor(section().summaryEn, section().summaryHe)}</p>
              <Show when={deep.loading}>
                <StatusMessage>{t('parshaReadingClosely', props.lang)}</StatusMessage>
              </Show>
              {/* deep.error first: reading deep() while the resource is
                  errored (a rejected fetch, not a non-ok status) would
                  rethrow and break the drawer subtree. */}
              <Show when={!deep.loading && (deep.error || deep() === null)}>
                <StatusMessage>
                  {aiStatus() ? t('aiPausedShort', props.lang) : t('parshaCannotRead', props.lang)}
                </StatusMessage>
              </Show>
              <Show when={!deep.loading && !deep.error && deep()}>
                {(value) => (
                  <TermedProse
                    en={value().en}
                    he={value().he}
                    lang={props.lang}
                    terms={deepTerms(value())}
                  />
                )}
              </Show>
              <div class="parsha-flow-actions">
                <Button
                  type="button"
                  onClick={() =>
                    props.onOpenText(props.study.book, section().startChapter, section().startVerse)
                  }
                >
                  {t('parshaOpenInText', props.lang)}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => buildThread(selected() ?? 0)}
                >
                  {t('parshaBuildDvar', props.lang)}
                </Button>
              </div>
            </div>
          )}
        </Show>
      </section>

      <StudyOverview
        reference={localizeRef(props.study.ref, props.lang)}
        title={textFor(props.lang, props.study.titleEn, props.study.titleHe)}
      >
        <TermedProse
          en={props.study.overviewEn}
          he={props.study.overviewHe}
          lang={props.lang}
          terms={props.study.terms ?? []}
        />
      </StudyOverview>

      <HaftarahSection
        haftarot={props.haftarot}
        parshaRef={props.study.ref}
        location={props.location}
        lang={props.lang}
        onOpen={props.onOpenHaftarah}
      />

      <section class="parsha-section">
        <SectionHeading
          title={t('parshaLandmarks', props.lang)}
          detail={t('parshaLandmarksDetail', props.lang)}
        />
        <div class="parsha-landmarks">
          <For each={props.study.landmarks}>
            {(landmark) => (
              <ChoiceCard
                title={textFor(props.lang, landmark.labelEn, landmark.labelHe)}
                detail={landmark.ref.replace(`${props.study.book} `, '')}
                onClick={() => props.onOpenText(props.study.book, landmark.chapter, landmark.verse)}
              />
            )}
          </For>
        </div>
      </section>

      <Show when={threadRequest()}>
        <section class="parsha-thread" ref={(element) => (threadPanel = element)}>
          <p class="parsha-thread-kicker">
            {localizeRef(selectedFlow()?.ref ?? '', props.lang)} ·{' '}
            {t('parshaStudyThread', props.lang)}
          </p>
          <Show when={thread.loading}>
            <StatusMessage>{t('parshaBuildingThread', props.lang)}</StatusMessage>
          </Show>
          <Show when={!thread.loading && (thread.error || thread() === null)}>
            <StatusMessage>
              {aiStatus()
                ? t('aiPausedShort', props.lang)
                : t('parshaCannotBuildThread', props.lang)}
            </StatusMessage>
          </Show>
          <Show when={!thread.error && thread()}>
            {(value) => (
              <>
                <h4>{textFor(props.lang, value().titleEn, value().titleHe)}</h4>
                <div class="parsha-thread-block question">
                  <span>{t('parshaQuestion', props.lang)}</span>
                  <TermedProse
                    en={value().questionEn}
                    he={value().questionHe}
                    lang={props.lang}
                    terms={props.study.terms ?? []}
                  />
                </div>
                <div class="parsha-thread-block">
                  <span>{t('parshaDeeperIdea', props.lang)}</span>
                  <TermedProse
                    en={value().insightEn}
                    he={value().insightHe}
                    lang={props.lang}
                    terms={props.study.terms ?? []}
                  />
                </div>
                <Show when={value().sources.length}>
                  <div class="parsha-thread-sources">
                    <span>{t('parshaSources', props.lang)}</span>
                    <For each={value().sources}>
                      {(source) => (
                        <SourceCard
                          title={
                            <a href={sourceUrl(source.ref)} target="_blank" rel="noreferrer">
                              {textFor(props.lang, source.labelEn, source.labelHe) ||
                                localizeRef(source.ref, props.lang)}
                            </a>
                          }
                          reference={source.ref}
                        >
                          <TermedProse
                            en={source.contributionEn}
                            terms={props.study.terms ?? []}
                            he={source.contributionHe}
                            lang={props.lang}
                          />
                        </SourceCard>
                      )}
                    </For>
                  </div>
                </Show>
                <div class="parsha-thread-block dvar">
                  <span>{t('parshaReadyDvar', props.lang)}</span>
                  <TermedProse
                    en={value().dvarEn}
                    terms={props.study.terms ?? []}
                    he={value().dvarHe}
                    lang={props.lang}
                    class="parsha-dvar-copy"
                  />
                  <Button type="button" onClick={copyDvar}>
                    {copied() ? t('parshaCopied', props.lang) : t('parshaCopyDvar', props.lang)}
                  </Button>
                </div>
              </>
            )}
          </Show>
        </section>
      </Show>
    </section>
  );
}
