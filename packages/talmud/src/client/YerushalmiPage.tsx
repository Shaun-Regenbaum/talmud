import { Button } from '@corpus/ui/Button';
import { LangToggle } from '@corpus/ui/LangToggle';
import { PageNavigation } from '@corpus/ui/PageNavigation';
import { ReaderHeader } from '@corpus/ui/ReaderHeader';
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
import {
  isYerushalmiAidTrialPage,
  type YerushalmiAidResponse,
  type YerushalmiArgumentNote,
  type YerushalmiSagesNote,
} from '../lib/yerushalmi-aids';
import {
  pageForYerushalmiRef,
  type YerushalmiDafCatalog,
  type YerushalmiDafPage,
} from '../lib/yerushalmi-daf';
import { setLang, t, UI_LANGS, uiLang } from './i18n';
import { TextZoomControl } from './TextZoomControl';
import { YerushalmiDafSurface } from './YerushalmiDafSurface';
import { YerushalmiNotes } from './YerushalmiNotes';
import { parseYerushalmiHash } from './yerushalmiRoute';
import './yerushalmi.css';
import './reader-controls.css';

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(String(response.status));
  return response.json() as Promise<T>;
}

/**
 * A study note that another request is still writing answers 202; wait and
 * ask again, but stop once the reader has moved to another page.
 */
async function readNote<T>(url: string, stillWanted: () => boolean): Promise<T> {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (!stillWanted()) throw new Error('left_page');
    const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
    if (response.status === 202) {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      continue;
    }
    if (!response.ok) throw new Error(String(response.status));
    return response.json() as Promise<T>;
  }
  throw new Error('timeout');
}

export function YerushalmiPage() {
  const [hash, setHash] = createSignal(window.location.hash);
  const change = () => setHash(window.location.hash);
  window.addEventListener('hashchange', change);
  onCleanup(() => window.removeEventListener('hashchange', change));
  const [catalog, { refetch: retryCatalog }] = createResource(() =>
    readJson<YerushalmiDafCatalog>('/api/yerushalmi-daf/catalog'),
  );
  const loadedCatalog = createMemo(() => (catalog.error ? undefined : catalog()));
  const page = createMemo(() => {
    if (hash() === '#yerushalmi') return '1a';
    return /^#yerushalmi\/Berakhot\/([1-9]\d{0,3}[ab])$/.exec(hash())?.[1] ?? null;
  });
  const navigate = (target: string | null) => {
    if (target) window.location.hash = `#yerushalmi/Berakhot/${target}`;
  };
  // Old pilot links remain readable: map their native source ref to the first containing printed page.
  createEffect(() => {
    const old = parseYerushalmiHash(hash());
    const data = loadedCatalog();
    if (!old || !data || hash() === '#yerushalmi') return;
    const found = pageForYerushalmiRef(data, old);
    if (found) navigate(found);
  });
  const key = createMemo(() => {
    const selected = page();
    return selected && loadedCatalog()?.pages.includes(selected) ? selected : false;
  });
  const [daf, { refetch: retryDaf }] = createResource(key, (selected) =>
    readJson<YerushalmiDafPage>(`/api/yerushalmi-daf/Berakhot/${selected}`),
  );
  const visible = createMemo(() => (!key() || daf.loading || daf.error ? undefined : daf()));
  // Trial study notes: written on first view, only for the trial pages.
  const inTrial = createMemo(() => {
    const selected = key();
    return selected ? isYerushalmiAidTrialPage('Berakhot', selected) : false;
  });
  const aidKey = createMemo(() => (inTrial() ? key() : false));
  const [sagesNote, { refetch: retrySages }] = createResource(aidKey, (selected) =>
    readNote<YerushalmiAidResponse<YerushalmiSagesNote>>(
      `/api/yerushalmi-aids/Berakhot/${selected}/sages`,
      () => aidKey() === selected,
    ),
  );
  const [argumentNote, { refetch: retryArgument }] = createResource(aidKey, (selected) =>
    readNote<YerushalmiAidResponse<YerushalmiArgumentNote>>(
      `/api/yerushalmi-aids/Berakhot/${selected}/argument`,
      () => aidKey() === selected,
    ),
  );
  const [highlight, setHighlight] = createSignal<[number, number] | null>(null);
  createEffect(() => {
    key();
    setHighlight(null);
  });
  const [sources, setSources] = createSignal(false);
  return (
    <main class="yerushalmi-daf-reader">
      <ReaderHeader
        title={t('yerushalmi.title')}
        utilities={
          <>
            <a class="ui-button" href="#daf">
              {t('yerushalmi.bavli')}
            </a>
            <Button onClick={() => setSources(!sources())} active={sources()}>
              {t('yerushalmi.sources')}
            </Button>
            <LangToggle lang={uiLang()} languages={UI_LANGS} onChange={setLang} />
          </>
        }
      >
        <Select aria-label={t('yerushalmi.tractate')} value="Berakhot">
          <option value="Berakhot">{t('yerushalmi.berakhot')}</option>
        </Select>
        <PageNavigation
          label={t('yerushalmi.navigation')}
          previousLabel={t('yerushalmi.previousPage')}
          nextLabel={t('yerushalmi.nextPage')}
          previousDisabled={!visible()?.previous}
          nextDisabled={!visible()?.next}
          onPrevious={() => navigate(visible()?.previous ?? null)}
          onNext={() => navigate(visible()?.next ?? null)}
        >
          <Select
            aria-label={t('yerushalmi.daf')}
            value={page() ?? ''}
            onChange={(event) => navigate(event.currentTarget.value)}
          >
            <For each={loadedCatalog()?.pages}>
              {(label) => (
                <option value={label} selected={page() === label}>
                  {label}
                </option>
              )}
            </For>
          </Select>
        </PageNavigation>
        <TextZoomControl />
      </ReaderHeader>
      <Show when={catalog.loading || daf.loading}>
        <p class="yerushalmi-status" role="status">
          {t('yerushalmi.loading')}
        </p>
      </Show>
      <Show when={catalog.error || daf.error}>
        <div class="yerushalmi-status" role="alert">
          <p>{t('yerushalmi.failed')}</p>
          <Button onClick={() => (catalog.error ? void retryCatalog() : void retryDaf())}>
            {t('yerushalmi.retry')}
          </Button>
        </div>
      </Show>
      <Show when={loadedCatalog() && !key()}>
        <p class="yerushalmi-status" role="alert">
          {t('yerushalmi.invalid')} <a href="#yerushalmi">{t('yerushalmi.start')}</a>
        </p>
      </Show>
      <Show when={visible()} keyed>
        {(data) => (
          <>
            <div class="yerushalmi-reading">
              <div class="yerushalmi-reading-page">
                <div class="yerushalmi-daf-heading" dir="rtl">
                  <span>{t('yerushalmi.berakhot')}</span>
                  <span>{t('yerushalmi.title')}</span>
                  <span dir="ltr">{data.page}</span>
                </div>
                <div
                  class="yerushalmi-commentary-labels"
                  dir={data.page.endsWith('b') ? 'ltr' : 'rtl'}
                >
                  <For each={data.commentaries}>
                    {(commentary) => (
                      <span>{uiLang() === 'he' ? commentary.heTitle : commentary.title}</span>
                    )}
                  </For>
                </div>
                <Show
                  when={data.commentaries.some(
                    (commentary) => commentary.availability === 'unavailable',
                  )}
                >
                  <p class="yerushalmi-status" role="status">
                    {t('yerushalmi.commentaryUnavailable')}
                  </p>
                </Show>
                <YerushalmiDafSurface
                  page={data.page}
                  main={data.fragments}
                  inner={
                    data.commentaries.find((commentary) => commentary.column === 'inner')
                      ?.fragments ?? []
                  }
                  outer={
                    data.commentaries.find((commentary) => commentary.column === 'outer')
                      ?.fragments ?? []
                  }
                  sages={
                    // A resource keeps its last value when its page leaves the trial.
                    inTrial() &&
                    !sagesNote.loading &&
                    !sagesNote.error &&
                    sagesNote()?.page === data.page
                      ? sagesNote()?.note.sages
                      : []
                  }
                  highlight={highlight()}
                />
              </div>
              <YerushalmiNotes
                inTrial={inTrial()}
                sages={sagesNote}
                argument={argumentNote}
                retrySages={() => void retrySages()}
                retryArgument={() => void retryArgument()}
                onHighlight={setHighlight}
              />
            </div>
            <Show when={sources()}>
              <aside class="yerushalmi-source-panel">
                <h2>{t('yerushalmi.sources')}</h2>
                <p>{t('yerushalmi.layoutNote')}</p>
                <p>
                  <a href={data.source.url} target="_blank" rel="noopener noreferrer">
                    {data.source.title}
                  </a>{' '}
                  · {data.source.license}
                </p>
                <For each={data.commentaries}>
                  {(commentary) => (
                    <p>
                      {commentary.title} ·{' '}
                      {commentary.source?.title ?? t('yerushalmi.commentaryUnavailable')} ·{' '}
                      {commentary.source?.license}
                    </p>
                  )}
                </For>
                <Show when={data.warnings.length}>
                  <p>{t('yerushalmi.commentaryBoundary')}</p>
                </Show>
              </aside>
            </Show>
          </>
        )}
      </Show>
    </main>
  );
}
