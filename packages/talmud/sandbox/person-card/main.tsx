import { Button } from '@corpus/ui/Button';
import { Select } from '@corpus/ui/Select';
import { SectionHeading, SourceCard, StatusMessage } from '@corpus/ui/Study';
import { createMemo, createSignal, For, type JSX, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { lang, setLang } from '../../src/client/i18n';
import type { GeographyData } from '../../src/client/RabbiGeographyCard';
import RabbiInteractions from '../../src/client/RabbiInteractions';
import RabbiTrajectoryMap from '../../src/client/RabbiTrajectoryMap';
import type { SageInteractions } from '../../src/client/sageInteractions';
import type { CheckedConnection, CheckedGraph } from '../../src/lib/sage-graph/types';
import '@corpus/ui/tokens.css';
import '@corpus/ui/components.css';
import '@corpus/ui/geomap.css';
import '@corpus/ui/themes/talmud.css';
import './style.css';

const text = {
  orderKnown: ['Journey order known', 'סדר המסע ידוע'],
  identityOpen: ['Historical identity is still under review.', 'הזהות ההיסטורית עדיין בבדיקה.'],
  credits: ['No credits left', 'אין יתרת קרדיטים'],
  creditMessage: [
    'No biography yet. There are no credits left to create it.',
    'הביוגרפיה עדיין אינה זמינה. היצירה מושהית כי אין יתרת קרדיטים.',
  ],
  checkedEvidence: ['Checked passages', 'קטעים שנבדקו'],
  summaryNote: [
    'Demo passage counts. Expand a person to see relationship types and checked evidence.',
    'ספירת קטעים לדוגמה. פתחו אדם להצגת סוגי הקשרים והראיות שנבדקו.',
  ],
  title: ['Person card sandbox', 'סביבת בדיקה לכרטיס אדם'],
  demo: [
    'Demo data — invented people, relationships and travel. Not historical evidence.',
    'נתוני הדגמה — אנשים, קשרים ומסעות מומצאים. אין כאן ראיות היסטוריות.',
  ],
  description: [
    'Uses the real connection and map components. Change each field independently.',
    'משתמש ברכיבי הקשרים והמפה של האתר. אפשר לשנות כל שדה בנפרד.',
  ],
  era: ['Era', 'תקופה'],
  bio: ['Biography', 'ביוגרפיה'],
  connections: ['Connections', 'קשרים'],
  places: ['Places', 'מקומות'],
  known: ['Known', 'ידועה'],
  uncertain: ['Uncertain range', 'טווח לא ודאי'],
  unknown: ['Unknown', 'לא ידועה'],
  loading: ['Loading', 'בטעינה'],
  error: ['Error', 'שגיאה'],
  short: ['Short biography', 'ביוגרפיה קצרה'],
  long: ['Long biography', 'ביוגרפיה ארוכה'],
  missing: ['Missing', 'חסר'],
  ready: ['Available', 'זמין'],
  unreviewed: ['Not reviewed', 'טרם נבדק'],
  noBio: ['No biography is currently available.', 'אין כרגע ביוגרפיה זמינה.'],
  noEra: ['The era has not been established.', 'התקופה טרם נקבעה.'],
  eraUncertain: [
    'Babylonian Amoraim · generations 2–3?',
    'טווח אפשרי: הדור השני עד השלישי של אמוראי בבל.',
  ],
  eraKnown: ['Babylonian Amoraim · generation 2', 'אמוראי בבל · דור שני'],
  rangeNote: ['Approximate generation range, not a lifespan.', 'טווח משוער של הדור, לא שנות חיים.'],
  emptyConnections: ['No connections are currently recorded.', 'לא נרשמו כרגע קשרים.'],
  notReviewed: ['Connections have not been reviewed yet.', 'הקשרים טרם נבדקו.'],
  noPlaces: ['No places are currently recorded.', 'לא נרשמו כרגע מקומות.'],
  loadingText: ['Loading…', 'טוען…'],
  errorText: ['Could not load this field.', 'לא ניתן לטעון את השדה.'],
  retry: ['Try again', 'נסו שוב'],
  count: ['Connected people', 'מספר אנשים קשורים'],
  rows: ['Relationships per person', 'קשרים לכל אדם'],
  kind: ['Relationship types', 'סוגי קשרים'],
  mixed: ['Mixed', 'מעורבים'],
  family: ['Family', 'משפחה'],
  intellectual: ['Responses to teachings', 'תגובות לדברי תורה'],
  encounter: ['Direct interactions', 'מפגשים ושיחות'],
  view: ['Connection component', 'רכיב הקשרים'],
  checked: ['Checked connections', 'קשרים שנבדקו'],
  summary: ['Interaction summary', 'סיכום קשרים'],
  mapCount: ['Places on map', 'מספר מקומות במפה'],
  width: ['Card width', 'רוחב הכרטיס'],
  names: ['Long partner names', 'שמות ארוכים'],
  resolved: ['Resolved identities', 'זהויות שנקבעו'],
  presets: ['Presets', 'מצבים מוכנים'],
  full: ['Full card', 'כרטיס מלא'],
  sparse: ['Missing information', 'מידע חסר'],
  crowded: ['Many connections', 'קשרים רבים'],
  failed: ['Loading and errors', 'טעינה ושגיאות'],
  state: ['Current field state', 'מצב השדות'],
  components: ['Components used', 'רכיבים בשימוש'],
  timeline: ['Era timeline (new, using reader tokens)', 'ציר תקופות חדש בעיצוב הקורא'],
  name: ['Demo person', 'אדם לדוגמה'],
  partner: ['Demo person', 'אדם לדוגמה'],
  biographyText: [
    'This is an invented biography for layout testing. The person studies in one city, teaches in another, and has several recorded connections. None of these details describe a historical person.',
    'זוהי ביוגרפיה מומצאת לבדיקת העיצוב. האדם לומד בעיר אחת, מלמד בעיר אחרת ויש לו כמה קשרים רשומים. הפרטים אינם מתארים אדם היסטורי.',
  ],
  demoMap: [
    'Real map; invented visits to these places.',
    'מפה אמיתית; ביקורים מומצאים במקומות האלה.',
  ],
  demoCard: ['Demo card', 'כרטיס הדגמה'],
  theme: ['Toggle theme', 'שינוי ערכת צבעים'],
  relationEvidence: ['Invented evidence for this demo connection.', 'ראיה מומצאת לקשר בהדגמה.'],
  selected: ['Selected demo person', 'האדם שנבחר בהדגמה'],
  settings: ['Card controls', 'בקרי הכרטיס'],
};
function t(key: keyof typeof text) {
  return text[key][lang() === 'he' ? 1 : 0];
}
type LoadState = 'ready' | 'loading' | 'error' | 'missing' | 'unreviewed';
function State(props: { state: string; empty: string; retry: () => void; children: JSX.Element }) {
  return (
    <Show
      when={props.state === 'ready'}
      fallback={
        <StatusMessage
          tone={props.state === 'error' ? 'error' : props.state === 'loading' ? 'loading' : 'empty'}
        >
          {props.state === 'loading'
            ? t('loadingText')
            : props.state === 'error'
              ? t('errorText')
              : props.state === 'credits'
                ? t('creditMessage')
                : props.empty}
          <Show when={props.state === 'error'}>
            <Button
              class="inline-retry"
              onClick={props.retry}
              aria-label={t('retry')}
              title={t('retry')}
            >
              <span aria-hidden="true">↻</span>
            </Button>
          </Show>
        </StatusMessage>
      }
    >
      {props.children}
    </Show>
  );
}
function EraTimeline(props: { state: string; retry: () => void }) {
  const known = () => props.state === 'known' || props.state === 'uncertain';
  return (
    <section class="era-section" data-section="era">
      <div class="era-heading">
        <strong>{t('era')}</strong>
        <Show when={known()}>
          <span>{props.state === 'known' ? 'c. 250–290 CE' : 'c. 250–320 CE · ?'}</span>
        </Show>
      </div>
      <div
        class="era-ruler"
        dir="ltr"
        role="img"
        aria-label={
          props.state === 'known'
            ? '250–290 CE'
            : props.state === 'uncertain'
              ? 'Possible range 250–320 CE'
              : t('noEra')
        }
      >
        <div class="era-line" />
        <Show when={known()}>
          <div
            class="era-range"
            classList={{ uncertain: props.state === 'uncertain' }}
            style={{ left: '16.67%', width: props.state === 'uncertain' ? '23.33%' : '13.33%' }}
          />
        </Show>
        <For each={[200, 250, 300, 350, 400, 450, 500]}>
          {(year) => (
            <div class="era-tick" style={{ left: `${(year - 200) / 3}%` }}>
              <span>{year}</span>
            </div>
          )}
        </For>
      </div>
      <Show
        when={known()}
        fallback={
          <State state={props.state} empty={t('noEra')} retry={props.retry}>
            {null}
          </State>
        }
      >
        <p class="era-caption">{t(props.state === 'known' ? 'eraKnown' : 'eraUncertain')}</p>
      </Show>
    </section>
  );
}
function App() {
  const [era, setEra] = createSignal('known'),
    [bio, setBio] = createSignal('short'),
    [connections, setConnections] = createSignal<LoadState>('ready'),
    [places, setPlaces] = createSignal<LoadState>('ready');
  const [count, setCount] = createSignal(3),
    [rows, setRows] = createSignal(2),
    [kind, setKind] = createSignal('mixed'),
    [mapCount, setMapCount] = createSignal(3),
    [orderKnown, setOrderKnown] = createSignal(true),
    [width, setWidth] = createSignal(460),
    [longNames, setLongNames] = createSignal(false),
    [resolved, setResolved] = createSignal(true),
    [dark, setDark] = createSignal(false),
    [picked, setPicked] = createSignal('');
  const graph = createMemo<CheckedGraph>(() => {
    const nodes = [
      {
        id: 'demo-subject',
        name: 'Demo person',
        nameHe: 'אדם לדוגמה',
        identityResolved: true,
        generation: null,
      },
      ...Array.from({ length: count() }, (_, i) => ({
        id: `demo-${i}`,
        name: `Demo person ${i + 1}${longNames() ? ' with a deliberately long family name' : ''}`,
        nameHe: `אדם לדוגמה ${i + 1}${longNames() ? ' בעל שם משפחה ארוך במיוחד' : ''}`,
        identityResolved: resolved(),
        generation: null,
      })),
    ];
    const data: CheckedConnection[] = [];
    for (let i = 0; i < count(); i++)
      for (let j = 0; j < rows(); j++) {
        const type =
          kind() === 'mixed' ? ['encounter', 'family', 'intellectual'][(i + j) % 3] : kind();
        data.push({
          id: `demo-${i}-${j}`,
          passageId: 'demo-only',
          ref: `demo-only ${i + 1}:${j + 1}`,
          a: 'demo-subject',
          b: `demo-${i}`,
          type,
          relation:
            type === 'family' ? ['child_of', 'grandchild_of', 'married_to'][j % 3] : undefined,
          mode: 'stated',
          outcome: 'established',
          decision: 'supported',
          reason: 'Invented demonstration. This is not a source passage or a historical claim.',
          historicalIdentityResolved: resolved(),
          evidence: [{ quote: 'טקסט מומצא לצורך הדגמה בלבד', location: 'demo-only' }],
        });
      }
    return {
      revision: 'demo-only',
      connections: data,
      supporting: [],
      nodes,
      occurrences: [],
      nextCursor: null,
      occurrencesTruncated: false,
    };
  });
  const summary = createMemo<SageInteractions>(() => ({
    slug: 'demo-subject',
    name: 'Demo person',
    nameHe: 'אדם לדוגמה',
    generated: 'demo-only',
    partnersInAll: count(),
    partners: graph()
      .nodes.slice(1)
      .map((n, i) => ({
        slug: n.id,
        name: n.name,
        nameHe: n.nameHe,
        total: (i + 1) * rows(),
        kinds: graph()
          .connections.filter((c) => c.b === n.id)
          .reduce(
            (counts, c) => {
              const key =
                c.type === 'family' ? 'kin' : c.type === 'intellectual' ? 'cites' : 'addresses';
              counts[key] = (counts[key] ?? 0) + (i + 1);
              return counts;
            },
            {} as Partial<Record<'kin' | 'cites' | 'addresses', number>>,
          ),
        out: {},
        in: {},
        refs: {},
      })),
  }));
  const geography = createMemo<GeographyData>(() => ({
    primaryStudyPlaces: ['Sura', 'Naresh', 'Pumbedita', 'Tiberias', 'Jerusalem']
      .slice(0, mapCount())
      .map((place, i) => ({
        place,
        seq: orderKnown() ? i + 1 : undefined,
        period: lang() === 'he' ? 'ביקור מומצא להדגמה' : 'Invented demo visit',
      })),
    notablePlaces: [],
    movements: [],
  }));
  function preset(which: string) {
    setEra('known');
    setBio('short');
    setConnections('ready');
    setPlaces('ready');
    setCount(3);
    setRows(2);
    setMapCount(3);
    setOrderKnown(true);
    setLongNames(false);
    setResolved(true);
    if (which === 'sparse') {
      setEra('unknown');
      setBio('missing');
      setCount(0);
      setMapCount(0);
    }
    if (which === 'crowded') {
      setCount(20);
      setRows(3);
      setMapCount(5);
      setLongNames(true);
    }
    if (which === 'failed') {
      setEra('loading');
      setBio('error');
      setConnections('error');
      setPlaces('loading');
    }
  }
  const choose = (
    label: keyof typeof text,
    value: () => string,
    change: (v: string) => void,
    options: string[],
  ) => (
    <label>
      {t(label)}
      <Select aria-label={t(label)} value={value()} onChange={(e) => change(e.currentTarget.value)}>
        <For each={options}>{(v) => <option value={v}>{t(v as keyof typeof text)}</option>}</For>
      </Select>
    </label>
  );
  return (
    <div class="sandbox" classList={{ dark: dark() }} dir={lang() === 'he' ? 'rtl' : 'ltr'}>
      <header class="sandbox-header">
        <div>
          <strong>Talmud</strong>
          <span>{t('title')}</span>
        </div>
        <div>
          <Button onClick={() => setLang(lang() === 'en' ? 'he' : 'en')}>
            {lang() === 'en' ? 'עברית' : 'English'}
          </Button>
          <Button onClick={() => setDark(!dark())}>{t('theme')}</Button>
        </div>
      </header>
      <main>
        <h1>{t('title')}</h1>
        <p>{t('description')}</p>
        <div class="demo-banner" role="note">
          {t('demo')}
        </div>
        <div class="sandbox-grid">
          <aside class="controls">
            <SectionHeading title={t('settings')} />
            <div class="presets">
              <For each={['full', 'sparse', 'crowded', 'failed']}>
                {(v) => <Button onClick={() => preset(v)}>{t(v as keyof typeof text)}</Button>}
              </For>
            </div>
            {choose('era', era, setEra, ['known', 'uncertain', 'unknown', 'loading', 'error'])}
            {choose('bio', bio, setBio, [
              'short',
              'long',
              'missing',
              'credits',
              'loading',
              'error',
            ])}
            {choose('connections', connections, (v) => setConnections(v as LoadState), [
              'ready',
              'unreviewed',
              'loading',
              'error',
            ])}

            <label>
              {t('count')} <output>{count()}</output>
              <input
                aria-label={t('count')}
                type="range"
                min="0"
                max="30"
                value={count()}
                onInput={(e) => setCount(+e.currentTarget.value)}
              />
            </label>
            <label>
              {t('rows')}
              <Select
                aria-label={t('rows')}
                value={rows()}
                onChange={(e) => setRows(+e.currentTarget.value)}
              >
                <For each={[1, 2, 3]}>{(n) => <option value={n}>{n}</option>}</For>
              </Select>
            </label>
            {choose('kind', kind, setKind, ['mixed', 'encounter', 'family', 'intellectual'])}
            <label class="checkbox">
              <input
                type="checkbox"
                checked={longNames()}
                onChange={(e) => setLongNames(e.currentTarget.checked)}
              />
              {t('names')}
            </label>
            <label class="checkbox">
              <input
                type="checkbox"
                checked={resolved()}
                onChange={(e) => setResolved(e.currentTarget.checked)}
              />
              {t('resolved')}
            </label>
            {choose('places', places, (v) => setPlaces(v as LoadState), [
              'ready',
              'missing',
              'loading',
              'error',
            ])}
            <label class="checkbox">
              <input
                type="checkbox"
                checked={orderKnown()}
                onChange={(e) => setOrderKnown(e.currentTarget.checked)}
              />
              {t('orderKnown')}
            </label>
            <label>
              {t('mapCount')} <output>{mapCount()}</output>
              <input
                aria-label={t('mapCount')}
                type="range"
                min="0"
                max="5"
                value={mapCount()}
                onInput={(e) => setMapCount(+e.currentTarget.value)}
              />
            </label>
            <label>
              {t('width')}
              <Select
                aria-label={t('width')}
                value={width()}
                onChange={(e) => setWidth(+e.currentTarget.value)}
              >
                <For each={[320, 390, 460, 640]}>{(n) => <option value={n}>{n} px</option>}</For>
              </Select>
            </label>
            <details>
              <summary>{t('state')}</summary>
              <pre>
                {JSON.stringify(
                  {
                    era: era(),
                    biography: bio(),
                    connections: connections(),
                    people: count(),
                    relationshipsPerPerson: rows(),
                    places: places(),
                    mapPoints: mapCount(),
                    journeyOrderKnown: orderKnown(),
                    component: 'RabbiInteractions',
                  },
                  null,
                  2,
                )}
              </pre>
            </details>
            <details>
              <summary>{t('components')}</summary>
              <p>SourceCard · SectionHeading · StatusMessage · Button · Select</p>
              <p>RabbiInteractions → checked evidence · RabbiTrajectoryMap → GeoMap</p>
              <p>{t('timeline')}</p>
            </details>
          </aside>
          <section
            class="preview"
            aria-label="Card preview"
            onClick={(event) => {
              const anchor = (event.target as HTMLElement).closest('a');
              if (anchor) {
                event.preventDefault();
                if (!anchor.hash) setPicked('demo-only source');
              }
            }}
          >
            <div class="card-width" style={{ width: `${width()}px` }}>
              <div class="card-demo">{t('demoCard')}</div>
              <SourceCard title={t('name')} reference={<span lang="he">אדם לדוגמה</span>}>
                <EraTimeline state={era()} retry={() => setEra('known')} />
                <section data-section="biography">
                  <SectionHeading title={t('bio')} />
                  <State
                    state={bio() === 'short' || bio() === 'long' ? 'ready' : bio()}
                    empty={t('noBio')}
                    retry={() => setBio('short')}
                  >
                    <p class="biography">
                      {Array.from({ length: bio() === 'long' ? 5 : 1 }, () =>
                        t('biographyText'),
                      ).join(' ')}
                    </p>
                  </State>
                </section>
                <section data-section="connections">
                  <Show when={connections() !== 'ready' || count() === 0}>
                    <SectionHeading title={t('connections')} />
                  </Show>
                  <State
                    state={connections() === 'ready' && count() === 0 ? 'missing' : connections()}
                    empty={t(connections() === 'unreviewed' ? 'notReviewed' : 'emptyConnections')}
                    retry={() => setConnections('ready')}
                  >
                    <RabbiInteractions
                      data={summary()}
                      subjectName={t('name')}
                      footer={t('summaryNote')}
                      renderEvidence={(partner) => {
                        const matches = () =>
                          graph().connections.filter((c) => c.b === partner.slug);
                        return (
                          <details class="partner-evidence">
                            <summary>
                              {t('checkedEvidence')} · {matches().length}
                            </summary>
                            <For each={matches()}>
                              {(row) => (
                                <SourceCard
                                  title={
                                    row.type === 'family'
                                      ? t('family')
                                      : row.type === 'intellectual'
                                        ? t('intellectual')
                                        : t('encounter')
                                  }
                                  reference={row.ref}
                                >
                                  <p>{t('relationEvidence')}</p>
                                  <Show when={!row.historicalIdentityResolved}>
                                    <p>{t('identityOpen')}</p>
                                  </Show>
                                  <For each={row.evidence}>
                                    {(item) => (
                                      <blockquote dir="rtl" lang="he">
                                        {item.quote}
                                      </blockquote>
                                    )}
                                  </For>
                                </SourceCard>
                              )}
                            </For>
                          </details>
                        );
                      }}
                    />
                  </State>
                  <Show when={picked()}>
                    <StatusMessage>
                      {t('selected')}: {picked()}
                    </StatusMessage>
                  </Show>
                </section>
                <section data-section="places">
                  <SectionHeading title={t('places')} />
                  <State
                    state={places() === 'ready' && mapCount() === 0 ? 'missing' : places()}
                    empty={t('noPlaces')}
                    retry={() => setPlaces('ready')}
                  >
                    <p class="muted">{t('demoMap')}</p>
                    <RabbiTrajectoryMap data={geography()} evidence={[]} journeyControls />
                  </State>
                </section>
              </SourceCard>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
render(() => <App />, document.getElementById('root')!);
