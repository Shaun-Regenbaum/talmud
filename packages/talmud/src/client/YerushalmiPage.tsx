import { Button } from '@corpus/ui/Button';
import { PageNavigation } from '@corpus/ui/PageNavigation';
import { Select } from '@corpus/ui/Select';
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  onCleanup,
  Show,
} from 'solid-js';
import type { YerushalmiCatalog, YerushalmiPassage } from '../lib/yerushalmi';
import { t, uiLang } from './i18n';
import { yerushalmiHtml } from './yerushalmiHtml';
import { parseYerushalmiHash, type YerushalmiLocation, yerushalmiHash } from './yerushalmiRoute';
import './yerushalmi.css';

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(35_000) });
  if (!response.ok) throw new Error(String(response.status));
  return response.json() as Promise<T>;
}

/** Only source text: this reader never starts a producer or writes the Bavli caches. */
export function YerushalmiPage() {
  const [hash, setHash] = createSignal(window.location.hash);
  const updateHash = () => setHash(window.location.hash);
  window.addEventListener('hashchange', updateHash);
  onCleanup(() => window.removeEventListener('hashchange', updateHash));
  const location = createMemo(() => parseYerushalmiHash(hash()));
  const [catalog, { refetch: retryCatalog }] = createResource(() =>
    readJson<YerushalmiCatalog>('/api/yerushalmi/catalog'),
  );
  const loadedCatalog = createMemo(() => (catalog.error ? undefined : catalog()));
  const validLocation = createMemo(() => {
    const place = location();
    const counts = loadedCatalog()?.chapters;
    return place &&
      counts &&
      place.chapter <= counts.length &&
      place.halakhah <= counts[place.chapter - 1]
      ? place
      : null;
  });
  const passageKey = createMemo(() => {
    const place = validLocation();
    return place ? `${place.chapter}/${place.halakhah}` : false;
  });
  const [passage, { refetch: retryPassage }] = createResource(passageKey, (key) =>
    readJson<YerushalmiPassage>(`/api/yerushalmi/Berakhot/${key}`),
  );
  const [display, setDisplay] = createSignal('both');
  const visible = createMemo(() => {
    if (!validLocation() || passage.loading || passage.error) return undefined;
    return passage();
  });
  const navigate = (place: YerushalmiLocation | null) => {
    if (place) window.location.hash = yerushalmiHash(place);
  };
  createEffect(() => {
    const segment = location()?.segment;
    if (!visible() || !segment) return;
    requestAnimationFrame(() =>
      document.getElementById(`yerushalmi-segment-${segment}`)?.scrollIntoView({ block: 'start' }),
    );
  });
  const retry = () => {
    if (catalog.error) void retryCatalog();
    else void retryPassage();
  };

  return (
    <main class="page-shell yerushalmi-reader">
      <header>
        <div class="responsive-row yerushalmi-heading">
          <h1>{t('yerushalmi.title')}</h1>
          <a class="ui-button" href="#daf">
            {t('yerushalmi.bavli')}
          </a>
        </div>
        <p class="yerushalmi-muted">{t('yerushalmi.pilot')}</p>
        <div class="responsive-row">
          <strong>{t('yerushalmi.berakhot')}</strong>
          <label for="yerushalmi-chapter">
            {t('yerushalmi.chapter')}
            <Select
              id="yerushalmi-chapter"
              aria-label={t('yerushalmi.chapter')}
              value={String(location()?.chapter ?? 1)}
              disabled={!loadedCatalog()}
              onChange={(event) =>
                navigate({ chapter: Number(event.currentTarget.value), halakhah: 1 })
              }
            >
              <For each={loadedCatalog()?.chapters}>
                {(_, index) => (
                  <option value={index() + 1} selected={location()?.chapter === index() + 1}>
                    {index() + 1}
                  </option>
                )}
              </For>
            </Select>
          </label>
          <label for="yerushalmi-halakhah">
            {t('yerushalmi.halakhah')}
            <Select
              id="yerushalmi-halakhah"
              aria-label={t('yerushalmi.halakhah')}
              value={String(location()?.halakhah ?? 1)}
              disabled={!validLocation()}
              onChange={(event) =>
                navigate({
                  chapter: location()?.chapter ?? 1,
                  halakhah: Number(event.currentTarget.value),
                })
              }
            >
              <For
                each={Array.from(
                  { length: loadedCatalog()?.chapters[(location()?.chapter ?? 1) - 1] ?? 0 },
                  (_, index) => index + 1,
                )}
              >
                {(number) => (
                  <option value={number} selected={location()?.halakhah === number}>
                    {number}
                  </option>
                )}
              </For>
            </Select>
          </label>
          <label for="yerushalmi-display">
            {t('yerushalmi.display')}
            <Select
              id="yerushalmi-display"
              aria-label={t('yerushalmi.display')}
              value={display()}
              onChange={(event) => setDisplay(event.currentTarget.value)}
            >
              <option value="both">{t('yerushalmi.both')}</option>
              <option value="he">{t('yerushalmi.hebrew')}</option>
              <option value="en">{t('yerushalmi.english')}</option>
            </Select>
          </label>
          <PageNavigation
            label={t('yerushalmi.navigation')}
            previousLabel={t('yerushalmi.previous')}
            nextLabel={t('yerushalmi.next')}
            previousDisabled={!visible()?.previous}
            nextDisabled={!visible()?.next}
            onPrevious={() => navigate(visible()?.previous ?? null)}
            onNext={() => navigate(visible()?.next ?? null)}
          >
            <span>
              {location()?.chapter ?? '–'}:{location()?.halakhah ?? '–'}
            </span>
          </PageNavigation>
        </div>
      </header>
      <Show when={catalog.loading || passage.loading}>
        <p role="status">{t('yerushalmi.loading')}</p>
      </Show>
      <Show when={catalog.error || passage.error}>
        <div role="alert">
          <p>{t('yerushalmi.failed')}</p>
          <Button onClick={retry}>{t('yerushalmi.retry')}</Button>
        </div>
      </Show>
      <Show when={!location() || (loadedCatalog() && !validLocation())}>
        <p role="alert">
          {t('yerushalmi.invalid')} <a href="#yerushalmi">{t('yerushalmi.start')}</a>
        </p>
      </Show>
      <Show when={visible()}>
        {(text) => (
          <>
            <h2 class="yerushalmi-ref">{uiLang() === 'he' ? text().heRef : text().ref}</h2>
            <Show when={location()?.segment && (location()?.segment ?? 0) > text().segments.length}>
              <p role="alert">{t('yerushalmi.missingSegment')}</p>
            </Show>
            <For each={text().segments}>
              {(segment, index) => (
                <article
                  id={`yerushalmi-segment-${index() + 1}`}
                  class="yerushalmi-segment"
                  classList={{ 'is-selected': location()?.segment === index() + 1 }}
                >
                  <a
                    class="yerushalmi-segment-link"
                    href={yerushalmiHash({
                      chapter: text().chapter,
                      halakhah: text().halakhah,
                      segment: index() + 1,
                    })}
                    aria-label={t('yerushalmi.segmentLink', { number: index() + 1 })}
                  >
                    {index() + 1}
                  </a>
                  <div
                    class="yerushalmi-texts"
                    classList={{ 'is-bilingual': display() === 'both' }}
                  >
                    <Show when={display() !== 'en'}>
                      <div
                        lang="he"
                        dir="rtl"
                        class="yerushalmi-he"
                        innerHTML={yerushalmiHtml(segment.he || t('yerushalmi.missingHebrew'))}
                      />
                    </Show>
                    <Show when={display() !== 'he'}>
                      <div
                        lang="en"
                        dir="ltr"
                        class="yerushalmi-en"
                        innerHTML={yerushalmiHtml(segment.en || t('yerushalmi.missingEnglish'))}
                      />
                    </Show>
                  </div>
                </article>
              )}
            </For>
            <footer class="yerushalmi-sources">
              <h2>{t('yerushalmi.sources')}</h2>
              <a
                href={`https://www.sefaria.org/${encodeURIComponent(text().ref)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('yerushalmi.openSource')}
              </a>
              <For each={['he', 'en'] as const}>
                {(language) => (
                  <p dir="ltr">
                    {text().versions[language].title} · {text().versions[language].license}
                  </p>
                )}
              </For>
              <p>{t('yerushalmi.sourceNote')}</p>
            </footer>
          </>
        )}
      </Show>
    </main>
  );
}
