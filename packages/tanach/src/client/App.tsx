import { type ContentLang, isContentLang } from '@corpus/core/cache/lang';
import { sanitizeHtml } from '@corpus/core/text/sanitizeHtml';
import { AiStatusBanner } from '@corpus/ui/AiStatusBanner';
import { aiStatus, noteAiResponse, noteAiSuccess } from '@corpus/ui/aiStatus';
import { BidiText } from '@corpus/ui/BidiText';
import { Button } from '@corpus/ui/Button';
import { Drawer } from '@corpus/ui/Drawer';
import { paintRangeOverlay, resetOverlay } from '@corpus/ui/highlightOverlay';
import { LangToggle } from '@corpus/ui/LangToggle';
import { clusterByLine, MarginPod } from '@corpus/ui/MarginPod';
import { PageNavigation } from '@corpus/ui/PageNavigation';
import { Pill, PillRow } from '@corpus/ui/Pill';
import { ReaderHeader } from '@corpus/ui/ReaderHeader';
import { createResource } from '@corpus/ui/resource';
import { SegmentedSwitch } from '@corpus/ui/SegmentedSwitch';
import { Select } from '@corpus/ui/Select';
import { SectionHeading, SourceCard, StatusMessage } from '@corpus/ui/Study';
import {
  countsEnabled,
  resourceOutcome,
  setCountsEnabled,
  startStudy,
  watchStudy,
} from '@corpus/ui/studyMetrics';
import { ToolbarMenu } from '@corpus/ui/ToolbarMenu';
import { TourBanner } from '@corpus/ui/TourBanner';
import type { TourSeen } from '@corpus/ui/TourCoach';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  flush,
  Match,
  onCleanup,
  onSettled,
  Show,
  Switch,
  untrack,
} from 'solid-js';
import { archaeologyForChapter, hasArchaeology } from '../lib/archaeology.ts';
import {
  BOOKS,
  bookByName,
  bookTitle,
  isBook,
  SECTION_LABELS,
  SECTIONS,
  type Section,
} from '../lib/books.ts';
import { detectBrowserLang } from '../lib/browserLang.ts';
import { pointEnd } from '../lib/chapterLine.ts';
import { hebrewNumeral } from '../lib/hebrew.ts';
import { timelineForChapter } from '../lib/kingsTimeline.ts';
import { nachYomi } from '../lib/nachYomi.ts';
import { hasParallels, parallelsForChapter } from '../lib/parallels.ts';
import {
  type ParshaFlowSection,
  type ParshaRange,
  type ParshaStudy,
  parshaQuery,
  type WeeklyParsha,
} from '../lib/parsha.ts';
import { parshaForChapter } from '../lib/parshiyot.ts';
import { groupPassages } from '../lib/passages.ts';
import { noteIn, noteText, proseIn, proseText } from '../lib/prose';
import { alignHref, changelogHref, chapterHref, pageHref } from '../lib/routes.ts';
import {
  availableKinds,
  passageHref,
  type SourceKind,
  type SourceVerse,
  standoutMarginIcons,
} from '../lib/sources.ts';
import { type VerseTranslation, verseTranslation } from '../lib/translationText.ts';
import { extractVerseScopes } from '../lib/verseScope.ts';
import {
  type BookNotes,
  type BookWords,
  entryBucket,
  type Lemma,
  type LemmaIndex,
  markInteractiveVerseHtml,
  marksForVerse,
  noteFor,
  PLACES_SHOWN,
  pairForm,
  type RootFact,
  rootFact,
  shortPlace,
  uniquePlaces,
  type WordEntryDetail,
  type WordSource,
  wordMeaning,
} from '../lib/wordLens.ts';
import { ChapterAbout } from './ChapterAbout.tsx';
import { ChapterLoadProgress } from './ChapterLoadProgress.tsx';
import { ChapterTimeline } from './ChapterTimeline.tsx';
import { reportLoad, resetChapterLoad } from './chapterLoad.ts';
import { currentChapter, currentReference } from './currentContent';
import { DvarDrawer } from './DvarDrawer.tsx';
import { Inspector } from './Inspector.tsx';
import {
  morePlacesLabel,
  rootFactLabel,
  sourceCountLabel,
  sourcesButtonName,
  t,
  UI_LANGS,
  usesInTanach,
} from './i18n';
import { MikraotGedolot } from './MikraotGedolot.tsx';
import { goTo } from './navigate.ts';
import { ParallelsDrawer } from './ParallelsDrawer.tsx';
import { ParshaDrawer } from './ParshaDrawer.tsx';
import { PlacesAndFindsDrawer } from './PlacesAndFindsDrawer.tsx';
import { RelatedWord } from './RelatedWord.tsx';
import { SearchModal } from './SearchModal.tsx';
import { type AnchorRect, TranslationPopup } from './TranslationPopup.tsx';
import { FEATURED_CHAPTER, setTourReader, setTourSeen } from './tutorial.ts';
import { VerseSourceButtons } from './VerseSourceButtons.tsx';
import { verseIconPosition } from './verseIconAnchor.ts';

/**
 * The card's line about a word's root, in the reader's language. A root's
 * count is worded like the word's own count in the row above it, so the reader
 * compares the two at a glance.
 */
function RootFactText(props: { fact: RootFact; lang: ContentLang }) {
  const counted = () => {
    const f = props.fact;
    return (f.kind === 'rare' || f.kind === 'common') && f.root && f.uses !== undefined
      ? { root: f.root, uses: usesInTanach(f.uses, props.lang) }
      : null;
  };
  const related = () => {
    const f = props.fact;
    return f.kind === 'form' && f.related ? f.related : null;
  };
  return (
    <Switch>
      <Match when={props.fact.kind === 'rare' || props.fact.kind === 'common'}>
        <Show when={counted()}>
          {(root) => (
            <>
              <span class="lens-root" dir="rtl" lang="he">
                {root().root}
              </span>
              {' · '}
              {root().uses}
              {' · '}
            </>
          )}
        </Show>
        <Show when={props.fact.kind === 'rare'} fallback={t('lensRootCommon', props.lang)}>
          <b>{t('lensRootRare', props.lang)}</b>
        </Show>
      </Match>
      <Match when={props.fact.kind === 'form'}>
        <Show when={related()} fallback={t('lensFormOfCommon', props.lang)}>
          {(word) => (
            <>
              {t('lensFormOf', props.lang)} <RelatedWord text={word()} />
            </>
          )}
        </Show>
      </Match>
      <Match when={props.fact.kind === 'unclear'}>{t('lensRootUnclear', props.lang)}</Match>
      <Match when={props.fact.kind === 'name'}>{t('lensKindName', props.lang)}</Match>
    </Switch>
  );
}

/** The related word a checked entry names for a rare word from a common root. */
function relatedWord(lemma: Lemma): string | undefined {
  const fact = rootFact(lemma);
  return fact?.kind === 'common' ? fact.related : undefined;
}

/** The quotes behind a card, folded into one line until the reader asks for them. */
function WordSources(props: {
  sources: WordSource[];
  /** The verse note and the word entry each have their own sources. */
  part: 'note' | 'entry';
  lang: ContentLang;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <Show when={props.sources.length > 0}>
      <button
        type="button"
        class="lens-sources-toggle"
        dir={props.lang === 'he' ? 'rtl' : 'ltr'}
        lang={props.lang}
        aria-expanded={props.open ? 'true' : 'false'}
        aria-label={sourcesButtonName(props.part, props.sources.length, props.lang)}
        onClick={props.onToggle}
      >
        {sourceCountLabel(props.sources.length, props.lang)}
      </button>
      <Show when={props.open}>
        <For each={props.sources}>
          {(src) => (
            <div class="lens-src">
              <div class="lens-src-ref" dir="ltr">
                {src.ref}
              </div>
              <div class="lens-src-says" dir="ltr" lang="en">
                <BidiText text={noteText(src.says, 'en')} />
              </div>
              <div class="lens-src-quote" dir="rtl">
                {src.quote}
              </div>
            </div>
          )}
        </For>
      </Show>
    </Show>
  );
}

interface Verse {
  n: number;
  he: string;
  en: string;
  translation?: string;
}
interface Chapter {
  book: string;
  chapter: number;
  ref: string;
  heRef: string;
  verses: Verse[];
  next: string | null;
  prev: string | null;
  translationLang?: ContentLang;
  translationVersion?: string | null;
  translationFallback?: boolean;
  error?: string;
}

type View = 'scroll' | 'mikraot';

/** Parse a Sefaria section ref ("Genesis 2", "I Samuel 3") into book + chapter. */
function parseRef(ref: string): { book: string; chapter: number } | null {
  const m = ref.match(/^(.*?)\s+(\d+)$/);
  if (!m) return null;
  return { book: m[1], chapter: Number(m[2]) };
}

/** Drop niqqud + cantillation for the bare ktav-STAM look. Maqaf -> space. */
function stripNikud(html: string): string {
  return html.replace(/־/g, ' ').replace(/[֑-ֽֿ-ׇ]/g, '');
}

/** Source icons that share a line of the scroll, drawn as one MarginPod. The
 *  key names the line, so a pod keeps its place while others change. */
interface VersePod {
  key: string;
  x: number;
  y: number;
  side: 'left' | 'right';
  items: { v: number; kind: SourceKind }[];
}

const PETUCHA = '\u0001';
const SETUMA = '\u0002';

/** Margin-anchor box width + gap from the text band (used both to place the
 *  label and to decide whether it fits in the margin). */
const ANCHOR_W = 140;
// Gap from the text band to the dot (the verse tick sits close to the text); the
// label itself is pushed further into the margin by .evt-margin padding.
const ANCHOR_GAP = 26;
// Source icons (rishonim, ...) live in a thin lane right at the band edge,
// inside the event-anchor labels.
const ICON_SIZE = 14;
const ICON_GAP = 4;

/** How much of the window's top the site's header covers. On a phone it scrolls
 *  away with the page. Where it stays, it can wrap onto several rows. */
function stuckHeader(): number {
  const header = document.querySelector<HTMLElement>('.ui-reader-header');
  return header && getComputedStyle(header).position === 'sticky' ? header.offsetHeight : 0;
}

/** A reading area narrower than this puts each translation under its verse. */
const STACK_BELOW = 700;
/** The translation's part of the width, as in styles.css (.passage). */
const TRANSLATION_SHARE = 0.46;

/** One verse of the translation. */
function TranslatedVerse(props: { verse: VersePair }): JSX.Element {
  return (
    <Show when={props.verse.tr}>
      {(tr) => (
        <>
          <span class="tr-verse" data-vn={props.verse.n} lang={tr().lang}>
            <span class="tr-n">{props.verse.n}</span>
            {tr().text}
          </span>{' '}
        </>
      )}
    </Show>
  );
}

/**
 * Build the scroll's paragraphs from a chapter's verses, honouring the Masoretic
 * parsha breaks exactly as a Torah scroll lays them out (Sefaria marks them with
 * `mam-spi-pe` / `mam-spi-samekh` spans, also matched bare as a fallback):
 *   - PETUCHA (פ, "open"): the line ends and the next portion starts on a NEW
 *     line -> a paragraph boundary (justify leaves the last line short, like the
 *     scroll's blank line-remainder).
 *   - SETUMA (ס, "closed"): a gap of a few letters WITHIN the line, text
 *     continuing on the same line -> an inline tab.
 */
function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

interface VerseWords {
  data: BookWords | null | undefined;
  notes: BookNotes | null | undefined;
  chapter: number;
}

/** One verse as the scroll prints it: its number, then its tappable words. */
function verseHtml(v: Verse, labels?: Map<number, string>, words?: VerseWords): string {
  const label = labels?.get(v.n);
  // A section-start verse number doubles as the margin anchor's measurable
  // point (.evt-pt); the label itself is positioned in the margin by App.
  const cls = label ? 'vnum evt-pt' : 'vnum';
  const attrs = label ? ` data-v="${v.n}" data-label="${escapeHtml(label)}"` : '';
  return `<span class="vtext" data-vn="${v.n}"><span class="${cls}"${attrs}>${hebrewNumeral(v.n)}</span> ${markInteractiveVerseHtml(v.he, marksForVerse(words?.data, words?.chapter ?? 0, v.n), words?.notes?.notes[`${words.chapter}:${v.n}`])}</span>`;
}

/** Sefaria's paragraph-break marks as single characters. */
function markBreaks(html: string): string {
  return html
    .replace(/(?:&nbsp;|\s)*<span class="mam-spi-pe[^"]*">\{פ\}<\/span>/g, PETUCHA)
    .replace(/(?:&nbsp;|\s)*<span class="mam-spi-samekh[^"]*">\{ס\}<\/span>/g, SETUMA)
    .replace(/(?:&nbsp;|\s)*\{פ\}/g, PETUCHA)
    .replace(/(?:&nbsp;|\s)*\{[סש]\}/g, SETUMA)
    .replace(/&nbsp;/g, ' ');
}

/** A verse with its translation beside it. */
interface VersePair {
  n: number;
  he: string;
  tr: VerseTranslation | null;
  /** The scroll starts a new paragraph after this verse. */
  ends: boolean;
}

/** The chapter verse by verse, for reading with a translation. The scroll's
 *  paragraph breaks become a wider gap between verses. */
function buildPairs(
  verses: Verse[],
  nikud: boolean,
  lang: ContentLang,
  labels?: Map<number, string>,
  words?: VerseWords,
): VersePair[] {
  return verses.map((v) => {
    const marked = markBreaks(verseHtml(v, labels, words));
    const ends = marked.includes(PETUCHA) || marked.includes(SETUMA);
    const html = marked.replace(new RegExp(`[${PETUCHA}${SETUMA}]`, 'g'), ' ');
    return {
      n: v.n,
      he: nikud ? html : stripNikud(html),
      tr: verseTranslation(v, lang),
      ends,
    };
  });
}

function buildParagraphs(
  verses: Verse[],
  nikud: boolean,
  labels?: Map<number, string>,
  words?: VerseWords,
): string[] {
  const joined = markBreaks(verses.map((v) => verseHtml(v, labels, words)).join(' ')).replace(
    new RegExp(SETUMA, 'g'),
    '<span class="setuma"></span>',
  );
  let paras = joined
    .split(PETUCHA)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!nikud) paras = paras.map(stripNikud);
  return paras;
}

interface Loc {
  book: string;
  chapter: number;
  view: View;
  nikud: boolean;
  words: boolean;
  lang: ContentLang;
}

const LANG_STORAGE_KEY = 'tanach:lang';

/** Whether the translation is shown beside the Hebrew. On unless the reader
 *  hid it, and remembered in this browser. */
const TRANSLATION_STORAGE_KEY = 'tanach:translation';

function readTranslationShown(): boolean {
  try {
    return window.localStorage.getItem(TRANSLATION_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

function saveTranslationShown(shown: boolean): void {
  try {
    window.localStorage.setItem(TRANSLATION_STORAGE_KEY, shown ? 'on' : 'off');
  } catch {
    /* The choice still applies to this page. */
  }
}

function saveStoredLang(lang: ContentLang): void {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* ignore disabled storage */
  }
}

function readStoredOrBrowserLang(): ContentLang {
  try {
    const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (isContentLang(stored)) return stored;
  } catch {
    /* ignore disabled storage */
  }
  if (typeof window !== 'undefined') {
    const nav = window.navigator;
    const list = nav.languages?.length ? nav.languages : [nav.language];
    const detected = detectBrowserLang(list);
    if (detected) return detected;
  }
  return 'en';
}

/** The reader's place and options from its address: the book and chapter from
 *  the path, the options from the query string. An unknown book opens Genesis,
 *  and a chapter that is not a whole number opens chapter 1. */
function readLoc(
  book: string | undefined,
  chapter: string | undefined,
  search: string,
  fallbackLang?: ContentLang,
): Loc {
  const p = new URLSearchParams(search);
  const n = Number(chapter);
  // Mikraot Gedolot is hidden for now — force the default scroll view.
  const view: View = 'scroll';
  const nikud = p.get('nikud') !== '0';
  const words = p.get('words') !== '0';
  const rawLang = p.get('lang');
  const lang: ContentLang = isContentLang(rawLang)
    ? rawLang
    : (fallbackLang ?? readStoredOrBrowserLang());
  return {
    book: book && isBook(book) ? book : 'Genesis',
    chapter: Number.isInteger(n) && n >= 1 ? n : 1,
    view,
    nikud,
    words,
    lang,
  };
}

/** Parse a ?v=<verse> query param used by mid-chapter parsha redirects and
 *  direct verse links. */
function readVerseParam(search: string): number | null {
  const v = Number(new URLSearchParams(search).get('v'));
  return Number.isInteger(v) && v >= 1 ? v : null;
}

/** The reader's address for a place and its options: /chapter/Genesis/1?lang=he. */
function readerHref(l: Loc): string {
  const p = new URLSearchParams();
  if (l.view === 'mikraot') p.set('view', 'mikraot');
  if (!l.nikud) p.set('nikud', '0');
  if (!l.words) p.set('words', '0');
  if (l.lang !== 'en') p.set('lang', l.lang);
  const query = p.toString();
  return `${chapterHref(l.book, l.chapter)}${query ? `?${query}` : ''}`;
}

async function fetchChapter(loc: {
  book: string;
  chapter: number;
  lang: ContentLang;
}): Promise<Chapter> {
  const qs = loc.lang !== 'en' && loc.lang !== 'he' ? `?lang=${loc.lang}` : '';
  const res = await fetch(`/api/chapter/${encodeURIComponent(loc.book)}/${loc.chapter}${qs}`);
  const data = (await res.json()) as Chapter;
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

interface EventSection {
  verse: number;
  en: string;
  he: string;
}
/** The Hebrew name of a book, for the Hebrew-mode chapter refs. */
function heBook(name: string): string {
  return BOOKS.find((b) => b.name === name)?.he ?? name;
}

/** Israel and the Diaspora occasionally read different weekly portions; pick by
 *  the browser's time zone (Asia/Jerusalem => Israel). */
function inIsrael(): boolean {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Jerusalem';
  } catch {
    return false;
  }
}

async function fetchParsha(): Promise<WeeklyParsha | null> {
  const controller = new AbortController();
  // The calendar must not hold the initial chapter load indefinitely.
  const deadline = setTimeout(() => controller.abort(), 5_000);
  try {
    const res = await fetch(`/api/parsha?loc=${inIsrael() ? 'israel' : 'diaspora'}`, {
      signal: controller.signal,
    });
    return res.ok ? ((await res.json()) as WeeklyParsha) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(deadline);
  }
}

interface SectionNote {
  en: string;
  he: string;
}
/** A reader-level pill opened from the row above the text. */
type PerekPill = 'chapter' | 'parsha' | 'dvar' | 'geography' | 'parallels';
interface PerekOverviewResp {
  book: string;
  chapter: number;
  titleEn: string;
  titleHe: string;
  en: string;
  he: string;
}
interface PerekTidbitResp {
  book: string;
  chapter: number;
  flavor: string;
  titleEn: string;
  titleHe: string;
  en: string;
  he: string;
}
interface PerekArchaeologyResp {
  book: string;
  chapter: number;
  summaryEn: string;
  summaryHe: string;
  connections: { findId: string; en: string; he: string }[];
}
interface GeoPlace {
  en: string;
  he: string;
  lat: number;
  lng: number;
  /** Verse number(s) where the place is named — clicking the pin highlights them. */
  verses: number[];
}
interface PerekGeography {
  book: string;
  chapter: number;
  places: GeoPlace[];
}
/** Reader pills for the current book and chapter: Parsha and Dvar Torah only
 *  appear on the five books of Torah. Geography and Archaeology share one map-first drawer
 *  ("Places & Finds" when the chapter has cataloged finds). */
function pillsForBook(book: string, chapter: number): PerekPill[] {
  const pills: PerekPill[] =
    bookByName(book)?.section === 'Torah'
      ? ['chapter', 'parsha', 'dvar', 'geography']
      : ['chapter', 'geography'];
  if (hasParallels(book, chapter)) pills.push('parallels');
  return pills;
}

function pillLabel(pill: PerekPill, book: string, chapter: number, lang: Loc['lang']): string {
  if (pill === 'chapter') return t('chapterPill', lang);
  if (pill === 'geography' && hasArchaeology(book, chapter)) return t('placesAndFinds', lang);
  return t(pill, lang);
}

interface CommentaryEntry {
  key: string;
  en: string;
  heName: string;
  he: string[];
  enText: string[];
}
interface CommentaryResponse {
  book: string;
  chapter: number;
  verse: number;
  commentaries: CommentaryEntry[];
}
interface SourceIdx {
  verses: SourceVerse[];
}
interface GemaraResp {
  count: number;
  passages: { ref: string; he: string; en: string }[];
}

/** The event/section labels for a chapter (first producer). Best-effort: a
 *  failure just means no margin anchors — the text still renders. */
async function fetchEvents(loc: {
  book: string;
  chapter: number;
  lang: ContentLang;
}): Promise<EventSection[]> {
  try {
    const qs = loc.lang !== 'en' && loc.lang !== 'he' ? `?lang=${loc.lang}` : '';
    const res = await fetch(`/api/events/${encodeURIComponent(loc.book)}/${loc.chapter}${qs}`);
    const data = (await res.json()) as { sections?: EventSection[] };
    return res.ok && Array.isArray(data.sections) ? data.sections : [];
  } catch {
    return [];
  }
}

export interface AppProps {
  /** The chapter the address names (/chapter/<Book>/<chapter>), from the router. */
  routeBook?: string;
  routeChapter?: string;
  /** The address's query string, which carries the reader's options (?lang=he). */
  routeSearch?: string;
  /** The guided tour's reader: pinned to its chapter (the address is left
   *  alone), reporting what is open to the coach laid over it. */
  tour?: boolean;
}

export function App(props: AppProps = {}): JSX.Element {
  // The place the address names when the reader opens. Later address changes
  // (back, forward, a link) reach the reader through the effect further down.
  const routeBook = untrack(() => props.routeBook);
  const [loc, setLoc] = createSignal(
    readLoc(
      routeBook,
      untrack(() => props.routeChapter),
      untrack(() => props.routeSearch) ?? window.location.search,
    ),
  );
  createEffect(
    () => loc().lang,
    (lang) => {
      document.documentElement.lang = lang;
      document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
    },
  );
  // The other pages set their own direction, so leave the page as it loaded.
  onCleanup(() => {
    document.documentElement.lang = 'en';
    document.documentElement.removeAttribute('dir');
  });
  // The verse RANGE the parsha drawer is pointing at (a flow move, a landmark,
  // or an "Open in the text" jump — a single verse is a degenerate range). The
  // reader highlights whatever slice of it falls in the visible chapter.
  const [parshaFocus, setParshaFocus] = createSignal<{
    book: string;
    startChapter: number;
    startVerse: number;
    endChapter: number;
    endVerse: number;
  } | null>(null);
  // The move under the pointer in the parsha drawer's reading map. While set it
  // stands in for the selected move's highlight; leaving restores the selection.
  const [parshaHover, setParshaHover] = createSignal<ParshaFlowSection | null>(null);

  // A verse to bring into view and highlight for a few seconds, once its
  // chapter is on screen: where the week's portion starts, a ?v= link, or a
  // place named in a word card.
  const initialVerse = readVerseParam(untrack(() => props.routeSearch) ?? window.location.search);
  const [jumpTo, setJumpTo] = createSignal<{
    book: string;
    chapter: number;
    verse: number;
    /** Bring the verse to the top of the page, so what follows it can be read. */
    toTop?: boolean;
  } | null>(
    routeBook && initialVerse
      ? { book: untrack(loc).book, chapter: untrack(loc).chapter, verse: initialVerse }
      : null,
  );
  // A portion often starts partway through a chapter, below the end of last
  // week's. One that starts at verse 1 needs no scrolling.
  const jumpToPortion = (weekly: WeeklyParsha) =>
    setJumpTo(
      weekly.startVerse > 1
        ? { book: weekly.book, chapter: weekly.chapter, verse: weekly.startVerse }
        : null,
    );

  // A bare visit (no chapter in the address) waits for this week's portion
  // unless the reader chooses a passage.
  const [awaitingDefault, setAwaitingDefault] = createSignal(!routeBook);
  // Puts the place and options in the address, as a new history entry, so Back
  // returns to the previous chapter. Takes the new place as an argument: a
  // signal read right after its write still returns the old value until Solid
  // flushes.
  const syncUrl = (l: Loc, options: { replace?: boolean } = {}) => {
    // On the tour the address stays /tutorial whatever the reader shows.
    if (props.tour) return;
    const to = readerHref(l);
    if (to === `${window.location.pathname}${window.location.search}`) return;
    goTo(to, { ...options, scroll: false });
  };
  const update = (patch: Partial<Loc>, scroll = false) => {
    const next = { ...loc(), ...patch };
    if (patch.lang !== undefined) saveStoredLang(patch.lang);
    if (patch.book !== undefined || patch.chapter !== undefined) setAwaitingDefault(false);
    setLoc(next);
    syncUrl(next);
    if (scroll) window.scrollTo(0, 0);
  };
  // The reader follows the address: back, forward and links change it, and
  // choosing a passage goes through it too (syncUrl). An unknown book or a
  // chapter that is not a whole number corrects the address.
  createEffect(
    () => [props.routeBook, props.routeChapter, props.routeSearch] as const,
    ([book, chapter, search]) => {
      if (!book) return;
      const query = search ?? window.location.search;
      const cur = untrack(loc);
      const next = readLoc(book, chapter, query, cur.lang);
      const moved = next.book !== cur.book || next.chapter !== cur.chapter;
      if (moved) setAwaitingDefault(false);
      if (moved || next.nikud !== cur.nikud || next.words !== cur.words || next.lang !== cur.lang) {
        setLoc(next);
      }
      const verse = readVerseParam(query);
      if (moved && verse) {
        setJumpTo({ book: next.book, chapter: next.chapter, verse });
      }
      if (next.book !== book || String(next.chapter) !== chapter) {
        syncUrl(next, { replace: true });
      }
    },
  );

  const chapterKey = createMemo(
    () => (awaitingDefault() ? false : { book: loc().book, chapter: loc().chapter }),
    {
      equals: (a, b) => a === b || (!!a && !!b && a.book === b.book && a.chapter === b.chapter),
    },
  );
  // Content language for bilingual endpoints: English and Hebrew share the same
  // bilingual payload, while other languages fetch their own localized notes.
  const contentLang = createMemo<ContentLang>(() => {
    const l = loc().lang;
    return l === 'en' || l === 'he' ? 'en' : l;
  });
  const chapterFetchKey = createMemo(
    () => {
      const k = chapterKey();
      return k ? { ...k, lang: contentLang() } : false;
    },
    {
      equals: (a, b) =>
        a === b ||
        (!!a && !!b && a.book === b.book && a.chapter === b.chapter && a.lang === b.lang),
    },
  );
  const eventsKey = chapterFetchKey;
  const [data, { refetch: retryText }] = createResource(chapterFetchKey, (key) =>
    fetchChapter(key).catch(() => null),
  );
  let nextTarget: number | undefined;
  watchStudy(
    chapterKey,
    (target) => {
      const isNext = nextTarget === target.chapter;
      nextTarget = undefined;
      return isNext ? 'next' : 'reader';
    },
    () => resourceOutcome(data, (ch) => ch.verses.length > 0),
  );
  const goNext = (book: string, chapter: number) => {
    nextTarget = chapter;
    goto(book, chapter);
  };
  // Kept with the chapter and language they belong to: a resource holds the last
  // value while the next one loads.
  const [chapterEvents] = createResource(eventsKey, async (key) => ({
    book: key.book,
    chapter: key.chapter,
    lang: key.lang,
    sections: await fetchEvents(key),
  }));
  const events = () => (chapterEvents.error ? undefined : chapterEvents()?.sections);
  const [parsha] = createResource(fetchParsha);
  createEffect(
    () => (!awaitingDefault() || parsha.loading ? null : { weekly: parsha() }),
    (ready) => {
      if (!ready) return;
      const weekly = ready.weekly;
      if (weekly) {
        const next = { ...loc(), book: weekly.book, chapter: weekly.chapter };
        setLoc(next);
        // Replace, not push: Back should leave the site, not return to a blank default.
        syncUrl(next, { replace: true });
        jumpToPortion(weekly);
      }
      // If the calendar is unreachable we fall back to Genesis 1, and the
      // address stays bare so a reload tries the week's portion again.
      setAwaitingDefault(false);
    },
  );
  const [sourcesIndex] = createResource(chapterKey, async (k) => {
    try {
      const res = await fetch(`/api/sources-index/${encodeURIComponent(k.book)}/${k.chapter}`);
      return res.ok ? ((await res.json()) as SourceIdx) : null;
    } catch {
      return null;
    }
  });
  // Word lens: which words in this book are rare, and (on first tap) what each is.
  // Waits until a chapter is chosen so a bare visit never fetches unused Genesis files.
  const wordBook = createMemo(() => (awaitingDefault() ? false : loc().book));
  const [bookWords] = createResource(wordBook, async (book) => {
    try {
      const res = await fetch(`/words/${encodeURIComponent(book)}.json`);
      return res.ok ? ((await res.json()) as BookWords) : null;
    } catch {
      return null;
    }
  });
  const [bookNotes] = createResource(wordBook, async (book) => {
    try {
      const res = await fetch(`/words/notes/${encodeURIComponent(book)}.json`);
      return res.ok ? ((await res.json()) as BookNotes) : null;
    } catch {
      return null;
    }
  });
  const [lens, setLens] = createSignal<{
    lemma: string;
    letters: string;
    k: number;
    verse: number;
    wi: number;
    /** 'k' when the tapped word is a written form (ketiv), 'q' a read form (qere). */
    form: 'k' | 'q' | null;
    x: number;
    y: number;
    anchor: AnchorRect;
  } | null>(null);
  const [lemmaIndex] = createResource(
    () => (lens()?.lemma ? true : null),
    async () => {
      try {
        const res = await fetch('/words/index.json');
        return res.ok ? ((await res.json()) as LemmaIndex) : null;
      } catch {
        return null;
      }
    },
  );
  const [entryDetails] = createResource(
    () => {
      const key = lens()?.lemma;
      return key && lemmaIndex()?.[key]?.e ? entryBucket(key) : null;
    },
    async (bucket) => {
      try {
        const res = await fetch(`/words/entries/${bucket}.json`);
        return res.ok ? ((await res.json()) as Record<string, WordEntryDetail>) : null;
      } catch {
        return null;
      }
    },
  );
  const richSet = createMemo(
    () => new Set((sourcesIndex()?.verses ?? []).filter((v) => v.rich).map((v) => v.verse)),
  );

  const goto = (book: string, chapter: number) => update({ book, chapter }, true);

  // Header Prev/Next follow Sefaria's real chapter links once the current
  // chapter is loaded. Sefaria returns next: null at the end of a book, so
  // fall through to chapter 1 of the next book in Tanach order (Genesis 50 ->
  // Exodus 1) instead of 404ing on Genesis 51 or stranding the reader.
  const loadedChapter = createMemo(() =>
    data.error ? null : currentChapter(data(), loc().book, loc().chapter),
  );
  const nextBookFirstChapter = (book: string): { book: string; chapter: number } | null => {
    const idx = BOOKS.findIndex((b) => b.name === book);
    const next = idx >= 0 ? BOOKS[idx + 1] : undefined;
    return next ? { book: next.name, chapter: 1 } : null;
  };
  const prevChapterTarget = createMemo(() => {
    const ch = loadedChapter();
    if (ch) return ch.prev ? parseRef(ch.prev) : null;
    return loc().chapter > 1 ? { book: loc().book, chapter: loc().chapter - 1 } : null;
  });
  const nextChapterTarget = createMemo(() => {
    const ch = loadedChapter();
    if (ch) return (ch.next ? parseRef(ch.next) : null) ?? nextBookFirstChapter(ch.book);
    return { book: loc().book, chapter: loc().chapter + 1 };
  });
  const [chapterDraft, setChapterDraft] = createSignal(String(untrack(loc).chapter));
  createEffect(
    () => loc().chapter,
    (n) => {
      setChapterDraft(String(n));
    },
  );
  const commitChapter = (raw: string) => {
    const n = Math.floor(Number(raw));
    if (Number.isInteger(n) && n >= 1) {
      if (n !== loc().chapter) goto(loc().book, n);
      else setChapterDraft(String(n));
    } else {
      setChapterDraft(String(loc().chapter));
    }
  };

  const [translationShown, setTranslationShown] = createSignal(readTranslationShown());
  const toggleTranslation = () => {
    const next = !translationShown();
    saveTranslationShown(next);
    setTranslationShown(next);
  };
  // A Hebrew reader has no second language to show.
  const beside = createMemo(() => translationShown() && loc().lang !== 'he');
  const sectionLabels = createMemo(
    () => new Map((events() ?? []).map((s) => [s.verse, proseIn(loc().lang, s.en, s.he)] as const)),
  );
  const verseWordMarks = (): VerseWords => ({
    data: bookWords(),
    notes: bookNotes(),
    chapter: loc().chapter,
  });
  const paragraphs = createMemo(() => {
    const ch = data();
    if (!ch || beside()) return [];
    return buildParagraphs(ch.verses, loc().nikud, sectionLabels(), verseWordMarks());
  });
  const versePairs = createMemo(() => {
    const ch = data();
    if (!ch || !beside()) return [];
    return buildPairs(ch.verses, loc().nikud, loc().lang, sectionLabels(), verseWordMarks());
  });
  const passages = createMemo(() =>
    groupPassages(versePairs(), new Set((events() ?? []).map((s) => s.verse))),
  );
  /** Which edition the translation is, or that English is standing in for it. */
  const translationNote = createMemo(() => {
    const ch = data();
    if (!ch || !beside()) return null;
    if (loc().lang !== 'en' && ch.translationFallback) return t('translationFallback', loc().lang);
    // Sefaria ends some titles with a language tag: "Bible du Rabbinat 1899 [fr]".
    const edition = ch.translationVersion?.replace(/\s*\[[a-z]{2}\]$/i, '');
    return edition ? t('translationEdition', loc().lang).replace('{edition}', edition) : null;
  });

  // Margin anchors: measure each section-start verse number (.evt-pt) and pin its
  // event label in the outer margin at that vertical position, on whichever side
  // its column faces. Re-measured on reflow (resize / font load / nikud toggle).
  let scrollMain: HTMLElement | undefined;
  let scrollBand: HTMLElement | undefined;
  const [anchors, setAnchors] = createSignal<
    { v: string; label: string; top: number; left: number; side: 'left' | 'right' }[]
  >([]);
  // One pod per line of source icons, shared with the Talmud gutter.
  const [verseIcons, setVerseIcons] = createSignal<VersePod[]>([]);
  // The verse whose icon is under the pointer; highlighted like a selection.
  const [iconHoverVerse, setIconHoverVerse] = createSignal<number | null>(null);
  const [reflow, setReflow] = createSignal(0);
  const bumpReflow = () => setReflow((n) => n + 1);
  /** Too narrow for two columns: each verse's translation goes under it. */
  const stacked = createMemo(() => {
    reflow();
    return (scrollMain?.clientWidth || window.innerWidth) < STACK_BELOW;
  });
  // Re-measure on ANY geometry change of the text band. The reading column is
  // CSS multi-column (column-count: 2), which rebalances as fonts + content
  // settle — moving verses near the column break into the other column AFTER
  // the initial measure. A one-shot fonts.ready + double-rAF misses that late
  // reflow and strands the margin labels/icons at stale positions (e.g. piled
  // at the bottom). A ResizeObserver on the band catches every reflow.
  const bandObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => bumpReflow()) : null;
  onCleanup(() => bandObserver?.disconnect());

  // Pointing at a verse on one side lights it up on the other.
  let linkedVerse = '';
  const linkVerse = (e: PointerEvent) => {
    if (!beside() || !scrollBand) return;
    const verse =
      (e.target as HTMLElement).closest<HTMLElement>('.vtext, .tr-verse')?.dataset.vn ?? '';
    if (e.type !== 'pointerleave' && verse === linkedVerse) return;
    linkedVerse = e.type === 'pointerleave' ? '' : verse;
    for (const el of scrollBand.querySelectorAll('.linked')) el.classList.remove('linked');
    if (!linkedVerse) return;
    for (const el of scrollBand.querySelectorAll(
      `.vtext[data-vn="${linkedVerse}"], .tr-verse[data-vn="${linkedVerse}"]`,
    )) {
      el.classList.add('linked');
    }
  };

  const measure = () => {
    if (loc().view !== 'scroll' || !scrollMain || !scrollBand) {
      setAnchors([]);
      setVerseIcons([]);
      return;
    }
    const m = scrollMain.getBoundingClientRect();
    const b = scrollBand.getBoundingClientRect();
    const out: { v: string; label: string; top: number; left: number; side: 'left' | 'right' }[] =
      [];
    scrollBand.querySelectorAll<HTMLElement>('.evt-pt').forEach((pt) => {
      const r = pt.getBoundingClientRect();
      if (!r.height) return;
      // Side = which half of the band the verse sits in. Position the label just
      // OUTSIDE the band on that side; skip it when the margin can't hold it (so
      // it never overlaps the text — at narrow widths the layout drops to one
      // column, which widens the margins and brings the anchors back).
      // Beside a translation they are always on the Hebrew's side.
      const side: 'left' | 'right' =
        !beside() && r.left + r.width / 2 < m.left + m.width / 2 ? 'left' : 'right';
      const left =
        side === 'right' ? b.right - m.left + ANCHOR_GAP : b.left - m.left - ANCHOR_W - ANCHOR_GAP;
      if (left < 4 || left + ANCHOR_W > m.width - 4) return;
      out.push({
        v: pt.dataset.v ?? '',
        label: pt.dataset.label ?? '',
        top: r.top - m.top,
        left,
        side,
      });
    });
    // De-collide labels per side: nudge a label down when it would overlap the
    // one above (height estimated from text length wrapped to ANCHOR_W), like
    // the Talmud gutter stack.
    const estH = (label: string) => Math.max(1, Math.ceil(label.length / 16)) * 15 + 12;
    for (const sd of ['left', 'right'] as const) {
      let prevBottom = -Infinity;
      for (const a of out.filter((x) => x.side === sd).sort((x, y) => x.top - y.top)) {
        if (a.top < prevBottom + 6) a.top = prevBottom + 6;
        prevBottom = a.top + estH(a.label);
      }
    }
    setAnchors(out);

    // Source icons for the chapter's standout verses, centered on the verse's
    // first line. Every verse number is clickable for Commentary/Talmud/Midrash,
    // so only standout verses get margin icons to keep the page uncluttered.
    const kindsByVerse = standoutMarginIcons(sourcesIndex()?.verses ?? []);
    const icons: { v: number; kind: SourceKind; x: number; y: number; side: 'left' | 'right' }[] =
      [];
    if (kindsByVerse.size) {
      scrollBand.querySelectorAll<HTMLElement>('.vtext').forEach((vt) => {
        const vn = Number(vt.dataset.vn);
        const kinds = kindsByVerse.get(vn);
        if (!kinds) return;
        const pos = verseIconPosition({
          main: m,
          band: b,
          vnum: vt.querySelector<HTMLElement>('.vnum')?.getBoundingClientRect() ?? null,
          clientRects: Array.from(vt.getClientRects()),
          fallback: vt.getBoundingClientRect(),
          iconSize: ICON_SIZE,
          iconGap: beside() ? ICON_GAP + 5 : ICON_GAP,
          onlyRight: beside(),
        });
        if (!pos) return;
        for (const kind of kinds) icons.push({ v: vn, kind, x: pos.x, y: pos.y, side: pos.side });
      });
    }
    setVerseIcons(
      (['left', 'right'] as const).flatMap((side) =>
        clusterByLine(icons.filter((ic) => ic.side === side)).map((line) => ({
          key: `${side}:${Math.round(line[0].y)}`,
          side,
          x: line[0].x,
          y: line.reduce((sum, ic) => sum + ic.y, 0) / line.length,
          items: line.map(({ v, kind }) => ({ v, kind })),
        })),
      ),
    );
  };

  onSettled(() => {
    window.addEventListener('resize', bumpReflow);
    document.fonts?.ready.then(bumpReflow);
    return () => window.removeEventListener('resize', bumpReflow);
  });

  createEffect(
    () => {
      // dependencies that change the layout of .evt-pt points
      paragraphs();
      versePairs();
      reflow();
      loc().view;
      loc().nikud;
      richSet();
      sourcesIndex();
    },
    () => {
      requestAnimationFrame(() => requestAnimationFrame(measure));
    },
  );

  // Section note popover: clicking a margin anchor opens a short p'shat note for
  // that section's verse range (start..next section - 1).
  const [selected, setSelected] = createSignal<{
    start: number;
    end: number;
    label: string;
    top: number;
    side: 'left' | 'right';
  } | null>(null);
  const openAnchor = (a: { v: string; label: string; top: number; side: 'left' | 'right' }) => {
    const start = Number(a.v);
    // With the Chapter panel open, its own line is where the note belongs.
    if (perekPill() === 'chapter') {
      showPoint(loc().chapter, start);
      return;
    }
    const secs = (events() ?? []).slice().sort((x, y) => x.verse - y.verse);
    const idx = secs.findIndex((s) => s.verse === start);
    const end =
      idx >= 0 && idx + 1 < secs.length
        ? secs[idx + 1].verse - 1
        : (data()?.verses.length ?? start);
    setSelected({ start, end, label: a.label, top: a.top, side: a.side });
  };
  // The same note under a point in the Chapter panel. The panel can choose a
  // point in another chapter, so where it ends waits for that chapter to load.
  const [openPoint, setOpenPoint] = createSignal<{
    book: string;
    chapter: number;
    verse: number;
  } | null>(null);
  /** The points of the chapter on screen, in order. Null while they load. */
  const chapterPoints = createMemo(() => {
    if (chapterEvents.error) return [];
    const found = currentChapter(chapterEvents(), loc().book, loc().chapter);
    // Another language can divide the chapter at other verses.
    return found?.lang === contentLang()
      ? found.sections.slice().sort((a, b) => a.verse - b.verse)
      : null;
  });
  const openSection = createMemo<{ start: number; end: number; label: string } | null>(
    () => {
      const at = openPoint();
      const points = chapterPoints();
      const chapter = loadedChapter();
      if (!at || !points || !chapter) return null;
      if (at.book !== chapter.book || at.chapter !== chapter.chapter) return null;
      const index = points.findIndex((p) => p.verse === at.verse);
      if (index < 0) return null;
      return {
        start: at.verse,
        end: pointEnd(points, index, chapter.verses.length),
        label: proseIn(loc().lang, points[index].en, points[index].he),
      };
    },
    {
      equals: (a, b) =>
        a === b || (!!a && !!b && a.start === b.start && a.end === b.end && a.label === b.label),
    },
  );
  const [note, { refetch: retryNote }] = createResource(
    () => {
      const sel = openSection() ?? selected();
      return sel ? { ...sel, lang: contentLang() } : null;
    },
    async (sel) => {
      const l = loc();
      const qs = sel.lang !== 'en' && sel.lang !== 'he' ? `&lang=${sel.lang}` : '';
      const url = `/api/note/${encodeURIComponent(l.book)}/${l.chapter}/${sel.start}?end=${sel.end}&label=${encodeURIComponent(sel.label)}${qs}`;
      const res = await fetch(url);
      if (res.ok) {
        noteAiSuccess();
        return (await res.json()) as SectionNote;
      }
      noteAiResponse(await res.json().catch(() => null));
      return null;
    },
  );
  createEffect(chapterKey, () => {
    setSelected(null);
  });
  createEffect(contentLang, () => {
    setSelected(null);
    setOpenPoint(null);
  });
  /** The note itself, for the popover beside the text and for the panel. */
  const SectionNoteBody = () => (
    <>
      <Show when={note.loading}>
        <p class="note-pop-body muted">{t('loadingNote', loc().lang)}</p>
      </Show>
      <Show when={!note.loading && (note.error || note() === null)}>
        <StatusMessage
          tone="error"
          onRetry={() => void retryNote()}
          retryLabel={t('retry', loc().lang)}
        >
          {t('unavailable', loc().lang)}
        </StatusMessage>
      </Show>
      <Show when={!note.loading && !note.error && note()}>
        {(n) => (
          <p class="note-pop-body" dir={loc().lang === 'he' ? 'rtl' : 'ltr'}>
            <BidiText text={noteIn(loc().lang, n().en, n().he)} />
          </p>
        )}
      </Show>
    </>
  );

  // Word, phrase, clause, and verse translation with shoresh + grammar breakdown:
  // tap any word or drag across a phrase or sentence.
  const [wordSel, setWordSel] = createSignal<{
    he: string;
    ctx: string;
    clause?: string | null;
    verse?: string | null;
    verseNum?: number;
    /** The reader tapped a verse's translation, not one of its words. */
    wholeVerse?: boolean;
    anchor: AnchorRect;
  } | null>(null);
  const [xlateOutcome, setXlateOutcome] = createSignal<'loading' | 'ready' | 'failed' | null>(null);
  createEffect(wordSel, () => {
    setXlateOutcome(null);
  });
  const openWordAt = (vn: number, wi: number, rect: AnchorRect, fallbackText: string) => {
    const rawVerse = data()?.verses.find((v) => v.n === vn);
    const scopes = rawVerse ? extractVerseScopes(rawVerse.he, wi) : null;
    const he = scopes?.word || fallbackText.trim();
    if (!he || !/[א-ת]/.test(he)) return;
    setLens(null);
    setWordSel({
      he,
      ctx: scopes?.verse ?? fallbackText,
      clause: scopes?.clause ?? null,
      verse: scopes?.verse ?? null,
      verseNum: vn || undefined,
      anchor: rect,
    });
  };
  /** Tapping a verse's translation: the same box, about the whole verse. */
  const openVerseAt = (vn: number, rect: AnchorRect) => {
    const rawVerse = data()?.verses.find((v) => v.n === vn);
    const scopes = rawVerse ? extractVerseScopes(rawVerse.he, 0) : null;
    const he = scopes?.verse ?? scopes?.word;
    if (!he) return;
    setLens(null);
    setWordSel({ he, ctx: he, verse: he, verseNum: vn, wholeVerse: true, anchor: rect });
  };
  const onTextSelect = () => {
    const g = window.getSelection();
    const text = g?.toString().trim() ?? '';
    if (!g || g.rangeCount === 0 || !text || text.length > 500 || !/[א-ת]/.test(text)) return;
    const range = g.getRangeAt(0);
    const r = range.getBoundingClientRect();
    const anchorEl =
      g.anchorNode instanceof HTMLElement ? g.anchorNode : g.anchorNode?.parentElement;
    const vt = anchorEl?.closest<HTMLElement>('.vtext');
    const vn = vt ? Number(vt.dataset.vn) : NaN;
    const rawVerse = Number.isInteger(vn) ? data()?.verses.find((v) => v.n === vn) : undefined;
    const scopes = rawVerse ? extractVerseScopes(rawVerse.he, 0) : null;
    const ctx =
      scopes?.verse ??
      (anchorEl?.closest('.vtext')?.textContent ?? anchorEl?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    setLens(null);
    setWordSel({
      he: text,
      ctx,
      clause: null,
      verse: scopes?.verse && scopes.verse !== text ? scopes.verse : null,
      verseNum: Number.isInteger(vn) ? vn : undefined,
      anchor: { top: r.top, left: r.left, bottom: r.bottom, right: r.right },
    });
  };
  onSettled(() => {
    // Dismiss popups on outside click or Escape. A fresh click on another word
    // or drag selection replaces the popup cleanly.
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.xlate-pop')) return;
      setWordSel(null);
      if (!target?.closest('.rw, .lens-card')) setLens(null);
      if (!target?.closest('.note-pop, .evt-margin')) setSelected(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWordSel(null);
        setLens(null);
        setSelected(null);
        setSearchOpen(false);
        return;
      }
      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !(
          e.target instanceof HTMLElement &&
          (e.target.tagName === 'INPUT' ||
            e.target.tagName === 'TEXTAREA' ||
            e.target.tagName === 'SELECT' ||
            e.target.isContentEditable)
        )
      ) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  });
  createEffect(chapterKey, () => {
    setWordSel(null);
    setLens(null);
  });

  // Marked verses are painted as one continuous block per run of consecutive
  // verses in a paragraph (the geometry the Talmud reader uses), not as a
  // background on each line: no stripes of page between lines, and the verse
  // number sits inside the block.
  const paintVerseHighlights = () => {
    if (!scrollMain || !scrollBand) return;
    const overlay = resetOverlay(scrollMain, 'verse-hl-overlay');
    const ranges: Range[] = [];
    for (const para of scrollBand.querySelectorAll<HTMLElement>(
      '.scroll-para, .passage-tr, .verse-pair-tr',
    )) {
      let run: HTMLElement[] = [];
      const flush = () => {
        if (run.length === 0) return;
        const range = document.createRange();
        range.setStartBefore(run[0]);
        range.setEndAfter(run[run.length - 1]);
        ranges.push(range);
        run = [];
      };
      for (const verse of para.querySelectorAll<HTMLElement>('.vtext, .tr-verse')) {
        if (verse.classList.contains('hl')) run.push(verse);
        else flush();
      }
      flush();
    }
    if (ranges.length === 0) return;
    const band = scrollBand.getBoundingClientRect();
    const style = getComputedStyle(scrollBand);
    const columns = Math.max(1, Number.parseInt(style.columnCount, 10) || 1);
    const lineHeight = Number.parseFloat(style.lineHeight) || 26;
    paintRangeOverlay(overlay, scrollMain, ranges, {
      className: 'verse-hl',
      firstClass: 'verse-hl-first',
      lastClass: 'verse-hl-last',
      tolerance: 8,
      // Lines of one paragraph sit a leading apart; a wider gap is a new block.
      maxGap: lineHeight / 2,
      // The scroll is set in CSS columns: a run that crosses the column break
      // is two blocks, never one band stretched across the gap.
      // Beside a translation the two columns are the two languages.
      column: (r) =>
        beside() && !stacked()
          ? Number((r.left + r.right) / 2 > band.left + band.width * TRANSLATION_SHARE)
          : Math.min(
              columns - 1,
              Math.max(
                0,
                Math.floor(((r.left + r.right) / 2 - band.left) / (band.width / columns)),
              ),
            ),
    });
  };
  const hoveredFocus = () => {
    const section = parshaHover();
    if (!section) return null;
    const study = currentParshaStudy();
    return study
      ? {
          book: study.book,
          startChapter: section.startChapter,
          startVerse: section.startVerse,
          endChapter: section.endChapter,
          endVerse: section.endVerse,
        }
      : null;
  };

  createEffect(
    () => {
      const focus = parshaFocus();
      const chapter = data();
      paragraphs();
      versePairs();
      return { focus, chapter };
    },
    ({ focus, chapter }) => {
      if (
        !focus ||
        !chapter ||
        focus.book !== chapter.book ||
        focus.startChapter !== chapter.chapter
      )
        return;
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          scrollBand
            ?.querySelector(`.vtext[data-vn="${focus.startVerse}"]`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
        ),
      );
    },
  );

  // Verse-sources drawer: shows ONE source kind at a time (rishonim / gemara /
  // midrash) for the selected verse. Switching verse or kind remounts the panel
  // (it empties + repopulates rather than scrolling stale content).
  const [source, setSource] = createSignal<{ verse: number; kind: SourceKind } | null>(null);
  const openSource = (verse: number, kind: SourceKind) => setSource({ verse, kind });
  const kindsForVerse = (verse: number | undefined): SourceKind[] =>
    availableKinds(sourcesIndex()?.verses.find((v) => v.verse === verse));
  const onTextClick = (e: MouseEvent) => {
    // If the reader just dragged across text, let onTextSelect own the popup.
    if (window.getSelection()?.toString().trim()) return;
    const rw = loc().words ? (e.target as HTMLElement).closest<HTMLElement>('.rw') : null;
    if (rw?.dataset.w) {
      const r = rw.getBoundingClientRect();
      const vn = Number((rw.closest('.vtext') as HTMLElement | null)?.dataset.vn);
      const wi = Number(rw.dataset.wi);
      startStudy('word-lens')('opened');
      // Sefaria wraps a written form, a read form, and a pair printed as one word.
      const shown = rw.closest('.mam-kq-k')
        ? 'k'
        : rw.closest('.mam-kq-q')
          ? 'q'
          : rw.closest('.mam-kq-trivial')
            ? 'joined'
            : null;
      setWordSel(null);
      setLens({
        lemma: rw.dataset.lemma ?? '',
        letters: rw.dataset.w,
        k: Number(rw.dataset.k) || 1,
        verse: vn,
        wi: Number.isInteger(wi) ? wi : -1,
        form: pairForm(shown, rw.dataset.kq),
        x: r.left + r.width / 2,
        y: r.bottom,
        anchor: { top: r.top, left: r.left, bottom: r.bottom, right: r.right },
      });
      return;
    }
    const num = (e.target as HTMLElement).closest('.vnum');
    if (num) {
      const vt = num.closest('.vtext') as HTMLElement | null;
      const vn = vt ? Number(vt.dataset.vn) : NaN;
      if (vn) setSource({ verse: vn, kind: 'rishonim' });
      return;
    }
    const tr = (e.target as HTMLElement).closest<HTMLElement>('.tr-verse');
    if (tr) {
      const r = tr.getBoundingClientRect();
      const { top, left, bottom, right } = r;
      openVerseAt(Number(tr.dataset.vn), { top, left, bottom, right });
      return;
    }
    const tw = (e.target as HTMLElement).closest<HTMLElement>('.tw, .rw');
    if (tw) {
      const vt = tw.closest<HTMLElement>('.vtext');
      const vn = vt ? Number(vt.dataset.vn) : NaN;
      const wi = Number(tw.dataset.wi);
      const r = tw.getBoundingClientRect();
      openWordAt(
        Number.isInteger(vn) ? vn : 0,
        Number.isInteger(wi) ? wi : 0,
        { top: r.top, left: r.left, bottom: r.bottom, right: r.right },
        tw.textContent ?? '',
      );
    }
  };
  const whenKind = (kind: SourceKind) => () => {
    const s = source();
    return s && s.kind === kind
      ? { book: loc().book, chapter: loc().chapter, verse: s.verse }
      : null;
  };
  const [commentary] = createResource(whenKind('rishonim'), async (k) => {
    const res = await fetch(
      `/api/commentary/${encodeURIComponent(k.book)}/${k.chapter}/${k.verse}`,
    );
    return res.ok ? ((await res.json()) as CommentaryResponse) : null;
  });
  const [synthesis] = createResource(
    () => {
      const s = source();
      return s && s.kind === 'rishonim' && richSet().has(s.verse)
        ? { book: loc().book, chapter: loc().chapter, verse: s.verse, lang: contentLang() }
        : null;
    },
    async (k) => {
      const qs = k.lang !== 'en' && k.lang !== 'he' ? `?lang=${k.lang}` : '';
      const res = await fetch(
        `/api/synthesis/${encodeURIComponent(k.book)}/${k.chapter}/${k.verse}${qs}`,
      );
      if (res.ok) {
        noteAiSuccess();
        return (await res.json()) as SectionNote;
      }
      noteAiResponse(await res.json().catch(() => null));
      return null;
    },
  );
  const [gemara] = createResource(whenKind('gemara'), async (k) => {
    const res = await fetch(`/api/gemara/${encodeURIComponent(k.book)}/${k.chapter}/${k.verse}`);
    return res.ok ? ((await res.json()) as GemaraResp) : null;
  });
  const [midrash] = createResource(whenKind('midrash'), async (k) => {
    const res = await fetch(`/api/midrash/${encodeURIComponent(k.book)}/${k.chapter}/${k.verse}`);
    return res.ok ? ((await res.json()) as GemaraResp) : null;
  });
  watchStudy(
    source,
    (s) => s.kind,
    () => {
      switch (source()?.kind) {
        case 'rishonim':
          return resourceOutcome(commentary, (v) => v.commentaries.length > 0);
        case 'gemara':
          return resourceOutcome(gemara, (v) => v.passages.length > 0);
        case 'midrash':
          return resourceOutcome(midrash, (v) => v.passages.length > 0);
      }
    },
  );
  watchStudy(
    selected,
    () => 'note',
    () => resourceOutcome(note),
  );
  watchStudy(
    wordSel,
    () => 'translation',
    () => {
      const s = xlateOutcome();
      return s === 'ready' || s === 'failed' ? s : undefined;
    },
  );
  const [sourceQuestion, { refetch: retrySourceQuestion }] = createResource(
    () => {
      const s = source();
      return s && (s.kind === 'gemara' || s.kind === 'midrash')
        ? {
            kind: s.kind,
            book: loc().book,
            chapter: loc().chapter,
            verse: s.verse,
            lang: contentLang(),
          }
        : null;
    },
    async (k) => {
      const qs = k.lang !== 'en' && k.lang !== 'he' ? `?lang=${k.lang}` : '';
      const res = await fetch(
        `/api/source-question/${k.kind}/${encodeURIComponent(k.book)}/${k.chapter}/${k.verse}${qs}`,
      );
      if (res.status === 404) return { missing: true, preview: false, en: '', he: '' };
      if (res.status === 503) {
        const body = (await res.json().catch(() => null)) as {
          preview?: boolean;
          aiUnavailable?: boolean;
          reason?: string;
        } | null;
        if (body?.preview) return { missing: false, preview: true, en: '', he: '' };
        noteAiResponse(body);
      }
      if (!res.ok) throw new Error('Source explanation unavailable');
      noteAiSuccess();
      return { ...(await res.json()), missing: false, preview: false } as {
        missing: boolean;
        preview: boolean;
        en: string;
        he: string;
        /** The one-sentence answer, also the first paragraph of en / he. */
        answerEn?: string;
        answerHe?: string;
      };
    },
  );
  /** The sources say nothing about this verse. Show no explanation card at
   *  all, rather than a card about what is missing. */
  const nothingToExplain = (): boolean => {
    if (sourceQuestion.loading || sourceQuestion.error) return false;
    const note = sourceQuestion();
    if (!note || note.preview) return false;
    // `missing` is the server's 404: no source that quotes this verse.
    return note.missing || (!note.en.trim() && !note.he.trim());
  };
  createEffect(chapterKey, () => {
    setSource(null);
  });

  // Reader-level pills: one shared drawer, mutually
  // exclusive with the verse-source drawer (both are the same fixed right
  // panel). Opening a pill lazily fetches its enrichment (warm in KV after the
  // first reader); the resource only fires while its pill is open.
  const [perekPill, setPerekPill] = createSignal<PerekPill | null>(null);
  // The inspector (what's cached for this chapter + cost) — another tenant of
  // the one fixed right panel, so it's mutually exclusive with the pills and
  // the verse-source drawer.
  const [inspectOpen, setInspectOpen] = createSignal(false);
  const [searchOpen, setSearchOpen] = createSignal(false);
  /** Go to a passage chosen outside the text, with the open panels closed. */
  const openPassage = (book: string, chapter: number, verse?: number) => {
    setSource(null);
    setSelected(null);
    setPerekPill(null);
    setInspectOpen(false);
    if (verse) setJumpTo({ book, chapter, verse });
    goto(book, chapter);
  };

  // The guided tour only: tell the coach what the reader has open, so it can
  // tell when they have done what a step asks, and let it clear the page
  // between steps.
  createEffect(
    (): TourSeen | null => {
      if (!props.tour) return null;
      return {
        popup: lens() ? 'word' : wordSel() ? 'translation' : null,
        note: source()?.kind ?? (selected() ? 'section' : perekPill()),
      };
    },
    (seen) => {
      if (seen) setTourSeen(seen);
    },
  );
  onSettled(() => {
    if (!props.tour) return;
    setTourReader({
      clear: () => {
        setLens(null);
        setWordSel(null);
        setSource(null);
        setSelected(null);
        setPerekPill(null);
        setInspectOpen(false);
        setParshaFocus(null);
        window.getSelection()?.removeAllRanges();
        // A tap in an open panel can turn to another chapter. Come back.
        const here = loc();
        if (here.book !== FEATURED_CHAPTER.book || here.chapter !== FEATURED_CHAPTER.chapter) {
          setLoc({ ...here, ...FEATURED_CHAPTER });
        }
      },
    });
    return () => {
      setTourReader(null);
      setTourSeen({ popup: null, note: null });
    };
  });

  const openPill = (id: PerekPill) => {
    setSource(null);
    setSelected(null);
    setInspectOpen(false);
    setPerekPill((cur) => (cur === id ? null : id));
  };
  const openParshaText = (book: string, chapter: number, verse: number) => {
    setParshaFocus({
      book,
      startChapter: chapter,
      startVerse: verse,
      endChapter: chapter,
      endVerse: verse,
    });
    setPerekPill(null);
    goto(book, chapter);
  };
  // Selecting a flow move in the parsha drawer: highlight its whole verse
  // range in the reader (navigating to its first chapter if needed) while the
  // drawer STAYS OPEN alongside the close reading. Null clears the highlight.
  const focusParshaSection = (section: ParshaFlowSection | null) => {
    if (!section) {
      setParshaFocus(null);
      return;
    }
    const study = currentParshaStudy();
    if (!study) return;
    setParshaFocus({
      book: study.book,
      startChapter: section.startChapter,
      startVerse: section.startVerse,
      endChapter: section.endChapter,
      endVerse: section.endVerse,
    });
    if (loc().book !== study.book || loc().chapter !== section.startChapter)
      goto(study.book, section.startChapter);
  };
  const openHaftarah = (range: ParshaRange) => {
    startStudy('haftarah')('opened');
    setParshaFocus(range);
    setPerekPill(null);
    goto(range.book, range.startChapter);
  };
  // The parsha the chapter on screen belongs to, for the Dvar Torah pill. A
  // chapter shared by two goes to this week's.
  const chapterParsha = createMemo(() =>
    parshaForChapter(loc().book, loc().chapter, data()?.verses.length ?? 1, parsha()),
  );
  const openWeeklyParsha = () => {
    const weekly = parsha();
    if (!weekly) return;
    setSource(null);
    setSelected(null);
    setInspectOpen(false);
    const alreadyThere = loc().book === weekly.book && loc().chapter === weekly.chapter;
    goto(weekly.book, weekly.chapter);
    jumpToPortion(weekly);
    if (alreadyThere) setPerekPill('parsha');
    else queueMicrotask(() => setPerekPill('parsha'));
  };
  // Worked out on each click, so a page left open overnight opens the new day's chapter.
  const openNachYomi = () => {
    const { book, chapter } = nachYomi();
    // Verses highlighted earlier (a haftarah, a ?v= link) can be in today's chapter.
    setParshaFocus(null);
    setJumpTo(null);
    openPassage(book, chapter);
  };
  const toggleInspect = () => {
    setSource(null);
    setSelected(null);
    setPerekPill(null);
    setInspectOpen((v) => !v);
  };
  // Pill fetches share the translate popup's error discipline: a failure body
  // may be the worker's { aiUnavailable, reason } envelope (spend pause, key
  // limit, provider outage) — feed it to the shared banner so the reader learns
  // WHY instead of a bare "couldn't load"; a success re-arms/clears the banner.
  const fetchPill = async <T,>(url: string): Promise<T | null> => {
    const res = await fetch(url);
    if (res.ok) {
      noteAiSuccess();
      return (await res.json()) as T;
    }
    noteAiResponse(await res.json().catch(() => null));
    return null;
  };
  const [overview, { refetch: retryOverview }] = createResource(
    () => {
      if (perekPill() !== 'chapter') return undefined;
      const k = chapterKey();
      return k ? { ...k, lang: contentLang() } : undefined;
    },
    (k) => {
      const qs = k.lang !== 'en' && k.lang !== 'he' ? `?lang=${k.lang}` : '';
      return fetchPill<PerekOverviewResp>(
        `/api/overview/${encodeURIComponent(k.book)}/${k.chapter}${qs}`,
      );
    },
  );
  const [tidbit, { refetch: retryTidbit }] = createResource(
    () => {
      if (perekPill() !== 'chapter') return undefined;
      const k = chapterKey();
      return k ? { ...k, lang: contentLang() } : undefined;
    },
    (k) => {
      const qs = k.lang !== 'en' && k.lang !== 'he' ? `?lang=${k.lang}` : '';
      return fetchPill<PerekTidbitResp>(
        `/api/tidbit/${encodeURIComponent(k.book)}/${k.chapter}${qs}`,
      );
    },
  );
  const [parshaStudy] = createResource(
    () =>
      perekPill() === 'parsha' && parsha()
        ? { ref: parsha()!.ref, lang: contentLang() }
        : undefined,
    ({ ref, lang }) => {
      const qs = lang !== 'en' && lang !== 'he' ? `&lang=${lang}` : '';
      return fetchPill<ParshaStudy>(
        `/api/parsha-study?${parshaQuery(inIsrael() ? 'israel' : 'diaspora', ref)}${qs}`,
      );
    },
  );
  const [geography, { refetch: retryGeography }] = createResource(
    () => (perekPill() === 'geography' ? chapterKey() : undefined),
    (k) => fetchPill<PerekGeography>(`/api/geography/${encodeURIComponent(k.book)}/${k.chapter}`),
  );
  const [archaeology, { refetch: retryArchaeology }] = createResource(
    () => {
      if (perekPill() !== 'geography' || !hasArchaeology(loc().book, loc().chapter))
        return undefined;
      const k = chapterKey();
      return k ? { ...k, lang: contentLang() } : undefined;
    },
    (k) => {
      // `v=` keeps a browser from showing its saved copy of a retired note
      // (v1 was written in a doubting voice, v2 from the old catalog wording).
      const qs = k.lang !== 'en' && k.lang !== 'he' ? `?v=3&lang=${k.lang}` : '?v=3';
      return fetchPill<PerekArchaeologyResp>(
        `/api/archaeology/${encodeURIComponent(k.book)}/${k.chapter}${qs}`,
      );
    },
  );
  watchStudy(
    perekPill,
    (p) => p,
    () => {
      switch (perekPill()) {
        case 'chapter':
          return resourceOutcome(overview);
        case 'parsha':
          return resourceOutcome(parshaStudy);
        case 'geography':
          return resourceOutcome(geography);
        case 'parallels':
        case 'dvar':
          return 'ready';
      }
    },
  );
  const currentOverview = createMemo(() => {
    if (overview.error) return null;
    return currentChapter(overview(), loc().book, loc().chapter);
  });
  const currentTidbit = createMemo(() => {
    if (tidbit.error) return null;
    return currentChapter(tidbit(), loc().book, loc().chapter);
  });
  const currentArchaeology = createMemo(() => {
    if (archaeology.error) return null;
    return currentChapter(archaeology(), loc().book, loc().chapter);
  });
  const chapterFinds = createMemo(() => archaeologyForChapter(loc().book, loc().chapter));
  const chapterParallels = createMemo(() => parallelsForChapter(loc().book, loc().chapter));
  const chapterTimeline = createMemo(() => timelineForChapter(loc().book, loc().chapter));
  // The verse being read, for the Chapter panel's line. A point the reader has
  // just chosen stays the current one until they scroll the text themselves.
  const [readingVerse, setReadingVerse] = createSignal(1);
  let pointChosen = false;
  const followReading = () => {
    if (pointChosen || !scrollBand || perekPill() !== 'chapter') return;
    // Two columns side by side have no one place that is being read.
    if (!beside() && Number(getComputedStyle(scrollBand).columnCount) > 1) return;
    // On a phone the panel covers the bottom of the page.
    const panel = document.querySelector('.ui-drawer')?.getBoundingClientRect();
    const bottom = panel && panel.left <= 0 ? panel.top : window.innerHeight;
    // The reading line starts near the top of the window and moves down as the
    // chapter ends, so that the last points are reached too.
    const room = document.documentElement.scrollHeight - window.innerHeight;
    const done = room > 0 ? Math.min(1, window.scrollY / room) : 0;
    const top = stuckHeader() + 40;
    const readingLine = top + done * Math.max(0, bottom - 40 - top);
    let verse = 1;
    for (const point of chapterPoints() ?? []) {
      const start = scrollBand.querySelector(`.vtext[data-vn="${point.verse}"]`);
      if (start && start.getBoundingClientRect().top <= readingLine) verse = point.verse;
    }
    setReadingVerse(verse);
  };
  onSettled(() => {
    let frame = 0;
    const scrolled = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(followReading);
    };
    const letGo = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest('.ui-drawer'))) pointChosen = false;
    };
    // A press outside the panel is the only sign of a dragged scrollbar.
    const signs = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;
    window.addEventListener('scroll', scrolled, { passive: true });
    for (const sign of signs) window.addEventListener(sign, letGo, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scrolled);
      for (const sign of signs) window.removeEventListener(sign, letGo);
    };
  });
  // Moving on in any way other than the panel's own points closes the note and
  // starts from the top of the new chapter.
  createEffect(chapterKey, (key) => {
    const at = untrack(openPoint);
    if (at && key && at.book === key.book && at.chapter === key.chapter) return;
    pointChosen = false;
    setOpenPoint(null);
    setReadingVerse(1);
  });
  createEffect(
    () => [perekPill(), chapterPoints(), loadedChapter()] as const,
    () => {
      requestAnimationFrame(followReading);
    },
  );
  // Another chapter opened on the line to look at, while this one is read. It
  // counts only for the chapter it was opened from.
  const [lookedAt, setLookedAt] = createSignal<{ from: string; chapter: number | null } | null>(
    null,
  );
  const placeNow = () => `${loc().book} ${loc().chapter}`;
  const openStop = createMemo(() => {
    const looked = lookedAt();
    return looked?.from === placeNow() ? looked.chapter : loc().chapter;
  });
  /** Choosing the open point again closes its note. */
  const choosePoint = (chapter: number, verse: number) => {
    const at = openPoint();
    if (chapter === loc().chapter && at?.chapter === chapter && at.verse === verse) {
      setOpenPoint(null);
      return;
    }
    showPoint(chapter, verse);
  };
  const showPoint = (chapter: number, verse: number) => {
    const here = chapter === loc().chapter;
    const target = { book: loc().book, chapter, verse };
    pointChosen = true;
    setLookedAt(null);
    setOpenPoint(target);
    setReadingVerse(verse);
    setJumpTo({ ...target, toTop: true });
    if (!here) update({ chapter });
  };
  // Drawer copy for a failed pill fetch. "Try reopening" is only honest advice
  // for a transient blip — while AI is paused (banner up), reopening cannot
  // help, so say what's actually happening instead.
  const pillError = (what: string) =>
    t(aiStatus() ? 'pillErrorPaused' : 'pillErrorRetry', loc().lang).replace('{what}', what);
  // Only the geography for the chapter on screen (createResource retains the
  // previous chapter's value across a refetch).
  const currentGeography = createMemo(() => {
    if (geography.error) return null;
    return currentChapter(geography(), loc().book, loc().chapter);
  });
  // Clicking a Geography place pin highlights the verse(s) it's named in (and
  // scrolls to the first), the way clicking a place works on the Talmud daf.
  const [placeVerses, setPlaceVerses] = createSignal<number[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = createSignal<string | undefined>();
  const highlightPlace = (verses: number[]) => {
    setPlaceVerses(verses);
    const first = verses.slice().sort((a, b) => a - b)[0];
    if (!first) return;
    requestAnimationFrame(() => {
      scrollBand
        ?.querySelector(`.vtext[data-vn="${first}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };
  const clearPlace = () => {
    setPlaceVerses([]);
    setSelectedPlaceId(undefined);
  };
  // A place named in a word card ("Isaiah 34:11") opens that verse: switch to
  // its chapter, scroll to it and keep it highlighted for a few seconds.
  const openPlace = (ref: string) => {
    const m = /^(.+) (\d+):(\d+)$/.exec(ref);
    if (!m || !BOOKS.some((b) => b.name === m[1])) return;
    const target = { book: m[1], chapter: Number(m[2]), verse: Number(m[3]) };
    setLens(null);
    setJumpTo(target);
    if (target.book !== loc().book || target.chapter !== loc().chapter) {
      update({ book: target.book, chapter: target.chapter });
    }
  };
  // Once the target chapter is on screen, scroll to the verse. The highlight's
  // few seconds start then, so a slow chapter still gets them. The text is laid
  // out again as labels and word notes arrive, so the scroll repeats until the
  // reader moves the page themselves.
  let landed: object | null = null;
  let jumpTimer: ReturnType<typeof setTimeout> | undefined;
  let readerMoved = false;
  onSettled(() => {
    const moved = () => {
      readerMoved = true;
    };
    const signs = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;
    for (const sign of signs) window.addEventListener(sign, moved, { passive: true });
    return () => {
      clearTimeout(jumpTimer);
      for (const sign of signs) window.removeEventListener(sign, moved);
    };
  });
  // Leaving for another chapter drops a jump that has not happened yet.
  createEffect(chapterKey, (key) => {
    const j = untrack(jumpTo);
    if (key && j && (key.book !== j.book || key.chapter !== j.chapter)) setJumpTo(null);
  });
  createEffect(
    () => {
      const j = jumpTo();
      const chapter = data();
      paragraphs();
      versePairs();
      return { j, chapter };
    },
    ({ j, chapter }) => {
      if (!j || !chapter || chapter.book !== j.book || chapter.chapter !== j.chapter) return;
      if (landed !== j) {
        landed = j;
        readerMoved = false;
        clearTimeout(jumpTimer);
        // Only this jump: a newer one may be waiting for its chapter by then.
        jumpTimer = setTimeout(() => setJumpTo((cur) => (cur === j ? null : cur)), 6000);
      }
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (readerMoved || jumpTo() !== j) return;
          // How much of the window the site's header covers, for styles.css.
          document.documentElement.style.setProperty('--stuck-header', `${stuckHeader()}px`);
          scrollBand
            ?.querySelector(`.vtext[data-vn="${j.verse}"]`)
            ?.scrollIntoView({ behavior: 'smooth', block: j.toTop ? 'start' : 'center' });
        }),
      );
    },
  );
  // Clear the place / archaeology verse highlight when switching pills or chapters.
  createEffect(chapterKey, () => {
    clearPlace();
  });
  createEffect(perekPill, (pill) => {
    clearPlace();
    if (pill !== 'chapter') {
      setOpenPoint(null);
      setLookedAt(null);
    }
  });
  const currentParshaStudy = createMemo(() => {
    if (parshaStudy.error) return null;
    return currentReference(parshaStudy(), parsha()?.ref);
  });
  // Highlight the relevant verses: a section's range (note popover), the single
  // verse whose source drawer is open (rishonim / gemara / midrash), the
  // verse(s) a clicked Geography place is named in, or the parsha drawer's
  // selected (or hovered) move. Declared after every signal it reads: the
  // compute half runs as soon as the effect is created.
  createEffect(
    () => {
      const sel = openSection() ?? selected();
      const src = source();
      const hovered = iconHoverVerse();
      const pv = new Set(placeVerses());
      const focus = hoveredFocus() ?? parshaFocus();
      const jump = jumpTo();
      paragraphs();
      versePairs();
      reflow();
      return { sel, src, hovered, pv, focus, jump };
    },
    ({ sel, src, hovered, pv, focus, jump }) => {
      requestAnimationFrame(() => {
        if (!scrollBand) return;
        scrollBand.querySelectorAll('.vtext.hl, .tr-verse.hl').forEach((e) => {
          e.classList.remove('hl');
        });
        scrollBand.querySelectorAll<HTMLElement>('.vtext, .tr-verse').forEach((e) => {
          const vn = Number(e.dataset.vn);
          const inNote = sel && vn >= sel.start && vn <= sel.end;
          const inSource = src && vn === src.verse;
          const inIconHover = vn === hovered;
          const chapterNow = loc().chapter;
          const inParshaFocus =
            focus &&
            focus.book === loc().book &&
            chapterNow >= focus.startChapter &&
            chapterNow <= focus.endChapter &&
            vn >= (chapterNow === focus.startChapter ? focus.startVerse : 1) &&
            (chapterNow === focus.endChapter ? vn <= focus.endVerse : true);
          const inJump =
            jump && jump.book === loc().book && jump.chapter === chapterNow && jump.verse === vn;
          if (inNote || inSource || inIconHover || inParshaFocus || inJump || pv.has(vn))
            e.classList.add('hl');
        });
        paintVerseHighlights();
      });
    },
  );
  // Opening a verse-source drawer closes any open pill / inspector (one panel).
  createEffect(source, (open) => {
    if (open) {
      setPerekPill(null);
      setInspectOpen(false);
    }
  });
  // A chapter change closes the panels that are about one chapter. The Parsha
  // and Chapter panels stay: both are for moving between chapters.
  createEffect(chapterKey, () => {
    setPerekPill((cur) => (cur === 'parsha' || cur === 'chapter' ? cur : null));
    setInspectOpen(false);
  });

  // ---- Chapter load bar feed ----
  // Reset first (this effect is created before the reporters, so on a chapter
  // change it runs first and clears the previous chapter's entries); then each
  // piece reports its state. The always-on chapter pieces key by a stable id so
  // they overwrite across chapters.
  createEffect(chapterKey, () => {
    resetChapterLoad();
  });
  createEffect(
    () => {
      if (data.loading) return 'loading';
      if (data.error || data() === null) return 'error';
      return data() ? 'ok' : null;
    },
    (status) => {
      if (status) reportLoad('text', 'loadingText', status);
    },
  );
  createEffect(
    () => {
      if (chapterEvents.loading) return 'loading';
      if (chapterEvents.error) return 'error';
      return events() ? 'ok' : null;
    },
    (status) => {
      if (status) reportLoad('events', 'loadingSections', status);
    },
  );
  createEffect(
    () => {
      if (sourcesIndex.loading) return 'loading';
      if (sourcesIndex.error) return 'error';
      return sourcesIndex() !== undefined ? 'ok' : null;
    },
    (status) => {
      if (status) reportLoad('sources', 'loadingSources', status);
    },
  );

  const drawerOpen = createMemo(() => Boolean(source() || perekPill() || inspectOpen()));
  createEffect(drawerOpen, () => {
    bumpReflow();
  });

  return (
    <div
      class={[
        'app',
        {
          'view-scroll': loc().view === 'scroll',
          'view-mikraot': loc().view === 'mikraot',
          'has-drawer': drawerOpen(),
          'hide-rare-words': !loc().words,
        },
      ]}
    >
      <AiStatusBanner
        lang={() => loc().lang}
        sponsor={() => ({
          message: t('sponsorMessage', loc().lang),
          ctaLabel: t('sponsorCta', loc().lang),
          ctaHref: 'mailto:shaunregenbaum@gmail.com?subject=Sponsoring%20the%20Tanach%20project',
        })}
      />
      <ReaderHeader
        title={t('title', loc().lang)}
        utilities={
          <>
            <Button
              active={searchOpen()}
              onClick={() => setSearchOpen((v) => !v)}
              title={`${t('searchTitle', loc().lang)} (/)`}
            >
              {t('searchButton', loc().lang)}
            </Button>
            <ToolbarMenu label={t('more', loc().lang)}>
              <Button
                active={loc().nikud}
                onClick={() => update({ nikud: !loc().nikud })}
                title={t('nikud', loc().lang)}
                aria-label={t('nikud', loc().lang)}
              >
                נִקּוּד
              </Button>
              <Button
                active={loc().words}
                onClick={() => {
                  const next = !loc().words;
                  if (!next) setLens(null);
                  update({ words: next });
                }}
                title={t('rareWordsTitle', loc().lang)}
              >
                {t('rareWords', loc().lang)}
              </Button>
              <a
                class="ui-button"
                href={`${pageHref('tutorial')}${loc().lang === 'en' ? '' : `?lang=${loc().lang}`}`}
                title={t('tour.help.title', loc().lang)}
              >
                {t('tour.help', loc().lang)}
              </a>
              <a
                class="ui-button"
                href={`${pageHref('archaeology')}${loc().lang === 'en' ? '' : `?lang=${loc().lang}`}`}
              >
                {t('archaeology', loc().lang)}
              </a>
              <a class="ui-button" href={`${pageHref('usage')}?lang=${loc().lang}`}>
                {t('usage', loc().lang)}
              </a>
              <a class="ui-button" href={changelogHref(loc().book, loc().chapter, loc().lang)}>
                {t('changelog', loc().lang)}
              </a>
              <a class="ui-button" href={pageHref('connect')}>
                {t('connect', loc().lang)}
              </a>
              <a class="ui-button" href={alignHref(loc().book, loc().chapter, loc().lang)}>
                {t('align', loc().lang)}
              </a>
              <Button active={inspectOpen()} onClick={toggleInspect}>
                {t('inspect', loc().lang)}
              </Button>
              <label>
                <input
                  type="checkbox"
                  checked={countsEnabled()}
                  onChange={(e) => {
                    setCountsEnabled(e.currentTarget.checked);
                    e.currentTarget.checked = countsEnabled();
                  }}
                />{' '}
                {t('study.allow', loc().lang)}
              </label>
            </ToolbarMenu>
            <LangToggle
              lang={loc().lang}
              languages={UI_LANGS}
              onChange={(lang) => update({ lang })}
            />
          </>
        }
      >
        <Select
          aria-label={t('book', loc().lang)}
          value={loc().book}
          onChange={(e) => goto(e.currentTarget.value, 1)}
        >
          <For each={SECTIONS}>
            {(section: Section) => (
              <optgroup label={SECTION_LABELS[section][loc().lang]}>
                <For each={BOOKS.filter((b) => b.section === section)}>
                  {(b) => (
                    <option value={b.name}>
                      {loc().lang === 'he' ? b.he : `${bookTitle(b.name, loc().lang)} · ${b.he}`}
                    </option>
                  )}
                </For>
              </optgroup>
            )}
          </For>
        </Select>
        <PageNavigation
          label={t('navigation', loc().lang)}
          previousLabel={t('previous', loc().lang)}
          nextLabel={t('next', loc().lang)}
          previousDisabled={!prevChapterTarget()}
          nextDisabled={!nextChapterTarget()}
          onPrevious={() => {
            const target = prevChapterTarget();
            if (target) goto(target.book, target.chapter);
          }}
          onNext={() => {
            const target = nextChapterTarget();
            if (target) goNext(target.book, target.chapter);
          }}
        >
          <input
            class="ui-page-number"
            aria-label={t('chapter', loc().lang)}
            title={t('chapter', loc().lang)}
            type="number"
            inputmode="numeric"
            min={1}
            step={1}
            value={chapterDraft()}
            onInput={(e) => setChapterDraft(e.currentTarget.value)}
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.currentTarget.select()}
            onBlur={(e) => commitChapter(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitChapter(e.currentTarget.value);
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setChapterDraft(String(loc().chapter));
                e.currentTarget.blur();
              }
            }}
          />
        </PageNavigation>
        {/* Before the portion, which arrives later and would push this button along. */}
        <Button variant="primary" onClick={openNachYomi} title={t('nachYomiTitle', loc().lang)}>
          {t('nachYomi', loc().lang)}
        </Button>
        <Show when={parsha()}>
          {(p) => (
            <Button variant="primary" onClick={openWeeklyParsha} title={t('weekly', loc().lang)}>
              {loc().lang === 'he' ? p().heName || p().name : p().name}
            </Button>
          )}
        </Show>
      </ReaderHeader>

      <ChapterLoadProgress lang={loc().lang} />
      <Show when={!data.loading && data() === null}>
        <StatusMessage
          tone="error"
          onRetry={() => void retryText()}
          retryLabel={t('retry', loc().lang)}
        >
          {t('unavailable', loc().lang)}
        </StatusMessage>
      </Show>

      {/* Mikraot Gedolot — pasuk framed by Rashi + Onkelos (daf-renderer) */}
      <Show when={loc().view === 'mikraot'}>
        <MikraotGedolot
          book={loc().book}
          chapter={loc().chapter}
          lang={loc().lang}
          biblicalText={data.error ? null : data()}
          sections={events() ?? []}
          sources={sourcesIndex()?.verses ?? []}
          activeVerse={source()?.verse ?? null}
          activeKind={source()?.kind ?? null}
          onAnchor={(verse) => openSource(verse, 'rishonim')}
          onSource={openSource}
        />
      </Show>

      {/* First-visit offer of the guided tour (/tutorial). It sits above the
          text's own container, not inside it: the margin titles and icons are
          placed by measuring inside that container. It renders nothing once
          dismissed, so no wrapper is left behind to shift the page. */}
      <Show when={!props.tour && loc().view === 'scroll' && data()}>
        <TourBanner
          text={t('tour.banner.text', loc().lang)}
          action={t('tour.banner.action', loc().lang)}
          dismissLabel={t('tour.banner.dismiss', loc().lang)}
          href={`${pageHref('tutorial')}${loc().lang === 'en' ? '' : `?lang=${loc().lang}`}`}
        />
      </Show>

      {/* Scroll — Sefer Torah columns with Masoretic parsha breaks */}
      <Show when={loc().view === 'scroll' && data()}>
        {(ch) => (
          <main class="scroll-main" ref={(el) => (scrollMain = el)}>
            <PillRow>
              <For each={pillsForBook(loc().book, loc().chapter)}>
                {(id) => (
                  <Pill
                    active={perekPill() === id}
                    onClick={() => openPill(id)}
                    tour={`pill-${id}`}
                  >
                    {pillLabel(id, loc().book, loc().chapter, loc().lang)}
                  </Pill>
                )}
              </For>
            </PillRow>
            <Show when={loc().lang !== 'he' && !beside()}>
              <div class="translation-bar">
                <button type="button" class="translation-toggle" onClick={toggleTranslation}>
                  {t('translationShow', loc().lang)}
                </button>
              </div>
            </Show>
            {/* biome-ignore lint/a11y/noStaticElementInteractions: scripture prose surface; onMouseUp is text-selection word lookup and onClick is a pointer convenience delegated to verse-number spans inside innerHTML — a role would mis-announce running text */}
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: the click target (.vnum spans inside innerHTML) is not focusable; the same verse drawers are keyboard-reachable via the gutter <button>s (evt-margin / vgutter) */}
            <div
              class={['scroll-band', { beside: beside() }]}
              dir="rtl"
              ref={(el) => {
                scrollBand = el;
                bandObserver?.disconnect();
                if (el) bandObserver?.observe(el);
              }}
              onMouseUp={onTextSelect}
              onPointerOver={linkVerse}
              onPointerLeave={linkVerse}
              onClick={onTextClick}
            >
              <Show
                when={beside()}
                fallback={
                  <For each={paragraphs()}>{(p) => <p class="scroll-para" innerHTML={p} />}</For>
                }
              >
                <div class="beside-head" dir="ltr" lang={loc().lang}>
                  <span>{translationNote() ?? t('translationName', loc().lang)}</span>
                  <button type="button" class="translation-toggle" onClick={toggleTranslation}>
                    {t('translationHide', loc().lang)}
                  </button>
                </div>
                <Show
                  when={stacked()}
                  fallback={
                    <For each={passages()}>
                      {(verses) => (
                        <div class={['passage', { 'passage-ends': !!verses.at(-1)?.ends }]}>
                          <p
                            class="scroll-para passage-he"
                            innerHTML={verses.map((v) => v.he).join(' ')}
                          />
                          <p class="passage-tr" dir="ltr">
                            <For each={verses}>{(v) => <TranslatedVerse verse={v} />}</For>
                          </p>
                        </div>
                      )}
                    </For>
                  }
                >
                  <For each={versePairs()}>
                    {(v) => (
                      <div class={['verse-pair', { 'verse-pair-ends': v.ends }]}>
                        <div class="scroll-para" innerHTML={v.he} />
                        <div class="verse-pair-tr" dir="ltr">
                          <TranslatedVerse verse={v} />
                        </div>
                      </div>
                    )}
                  </For>
                </Show>
              </Show>
            </div>
            <For each={anchors()}>
              {(a) => (
                <button
                  type="button"
                  class={[
                    'evt-margin',
                    {
                      'evt-left': a.side === 'left',
                      'evt-right': a.side === 'right',
                      active: selected()?.start === Number(a.v),
                    },
                  ]}
                  style={{ top: `${a.top}px`, left: `${a.left}px`, width: `${ANCHOR_W}px` }}
                  data-v={a.v}
                  title={`${a.label} (${t('verseLower', loc().lang)} ${a.v})`}
                  onClick={() => openAnchor(a)}
                >
                  {a.label}
                </button>
              )}
            </For>
            <For each={verseIcons().map((pod) => pod.key)}>
              {(key) => {
                const pod = createMemo<VersePod>(
                  (prev) => verseIcons().find((p) => p.key === key) ?? (prev as VersePod),
                );
                return (
                  <MarginPod
                    items={pod().items.map(({ v, kind }) => ({
                      id: `${v}:${kind}`,
                      kind,
                      label: `${t(kind, loc().lang)} \u00b7 ${t('verse', loc().lang)} ${v}`,
                    }))}
                    textSide={pod().side === 'right' ? 'left' : 'right'}
                    x={pod().x}
                    y={pod().y}
                    activeId={source() ? `${source()?.verse}:${source()?.kind}` : null}
                    onActivate={(item) => {
                      const [v, kind] = item.id.split(':');
                      openSource(Number(v), kind as SourceKind);
                    }}
                    onPreview={(item) =>
                      setIconHoverVerse(item ? Number(item.id.split(':')[0]) : null)
                    }
                  />
                );
              }}
            </For>
            <Show when={selected()}>
              {(sel) => (
                <div
                  class={[
                    'note-pop',
                    {
                      'note-left': sel().side === 'left',
                      'note-right': sel().side === 'right',
                    },
                  ]}
                  style={{ top: `${sel().top}px` }}
                >
                  <button
                    type="button"
                    class="note-close"
                    onClick={() => setSelected(null)}
                    aria-label={t('close', loc().lang)}
                  >
                    ×
                  </button>
                  <div class="note-pop-label">{sel().label}</div>
                  <SectionNoteBody />
                </div>
              )}
            </Show>
            <div class="scroll-caption">
              <span class="he">{ch().heRef}</span>
              <ChapterFoot
                ch={ch()}
                nextFallback={nextBookFirstChapter(ch().book)}
                goNext={goNext}
                goto={goto}
                lang={loc().lang}
              />
            </div>
          </main>
        )}
      </Show>

      {/* Word, clause, and verse translation with shoresh + grammar breakdown */}
      <Show when={wordSel()}>
        {(w) => {
          const sefariaVerse = () => {
            const ch = data();
            const vn = w().verseNum;
            if (!ch || !vn) return null;
            const verse = ch.verses.find((v) => v.n === vn);
            const l = loc().lang;
            const tr = verse && verseTranslation(verse, l);
            // Only the reader's own language: English standing in for a missing
            // French edition is on the page already, and labelled there.
            if (!tr || tr.lang !== l) return null;
            return { text: tr.text, version: ch.translationVersion ?? 'Sefaria' };
          };
          return (
            <TranslationPopup
              he={w().he}
              ctx={w().ctx}
              clause={w().clause}
              verse={w().verse}
              sefariaVerseText={sefariaVerse()?.text ?? null}
              sefariaVerseVersion={sefariaVerse()?.version ?? null}
              book={loc().book}
              chapter={loc().chapter}
              verseNum={w().verseNum}
              lang={loc().lang}
              anchor={w().anchor}
              wholeVerse={w().wholeVerse}
              verseOnPage={beside()}
              sourceKinds={kindsForVerse(w().verseNum)}
              onOpenSource={(kind) => {
                const verse = w().verseNum;
                if (!verse) return;
                setWordSel(null);
                openSource(verse, kind);
              }}
              onClose={() => setWordSel(null)}
              onOutcome={setXlateOutcome}
            />
          );
        }}
      </Show>

      {/* Word lens card: a checked note on the word (if any), then how rare it is */}
      <Show when={lens()}>
        {(l) => {
          const lemma = () => lemmaIndex()?.[l().lemma];
          const entry = () => (lemma()?.e ? entryDetails()?.[l().lemma] : undefined);
          const note = () => noteFor(bookNotes(), loc().chapter, l().verse, l().letters, l().k);
          // The card element is reused from word to word, so what the reader
          // unfolded on one word is folded again on the next.
          const wordKey = () =>
            `${loc().book} ${loc().chapter}:${l().verse} ${l().letters} ${l().k} ${l().lemma}`;
          const [noteSourcesOpen, setNoteSourcesOpen] = createSignal(false);
          const [entrySourcesOpen, setEntrySourcesOpen] = createSignal(false);
          const [allPlaces, setAllPlaces] = createSignal(false);
          let placesEl: HTMLElement | undefined;
          let firstWord = true;
          createEffect(wordKey, () => {
            if (firstWord) {
              firstWord = false;
              return;
            }
            setNoteSourcesOpen(false);
            setEntrySourcesOpen(false);
            setAllPlaces(false);
          });
          // "and N more" disappears when pressed: hand the focus to the first place it revealed.
          const showAllPlaces = () => {
            setAllPlaces(true);
            // Solid 2 writes the new places to the page on flush.
            flush();
            placesEl?.querySelectorAll<HTMLElement>('.lens-place')[PLACES_SHOWN]?.focus();
          };
          return (
            <div
              class="lens-card"
              style={{
                left: `${Math.min(Math.max(l().x, 170), window.innerWidth - 170)}px`,
                top: `${Math.min(l().y + 8, window.innerHeight * 0.28)}px`,
              }}
            >
              <Show when={note()}>
                {(n) => (
                  <div class="lens-note">
                    <div class="lens-headline">
                      <BidiText text={proseText(n().headline, 'en')} />
                    </div>
                    <p class="lens-body">
                      <BidiText text={noteText(n().body, 'en')} />
                    </p>
                    <WordSources
                      sources={n().sources}
                      part="note"
                      lang={loc().lang}
                      open={noteSourcesOpen()}
                      onToggle={() => setNoteSourcesOpen((open) => !open)}
                    />
                  </div>
                )}
              </Show>
              <Show when={l().lemma}>
                <Show when={lemma()} fallback={<span class="lens-muted">…</span>}>
                  {(m) => {
                    const places = () => uniquePlaces(m().o);
                    const shown = () => (allPlaces() ? places() : places().slice(0, PLACES_SHOWN));
                    const hidden = () => places().length - shown().length;
                    return (
                      <div class={{ 'lens-rare': !!note() }}>
                        <div class="lens-head">
                          <span class="lens-he" dir="rtl">
                            {m().h}
                          </span>
                          <span class="lens-gloss" dir={m().e ? 'ltr' : undefined} lang="en">
                            <BidiText text={wordMeaning(m())} />
                          </span>
                        </div>
                        <Show when={m().u || m().a}>
                          <div class="lens-tags" dir={loc().lang === 'he' ? 'rtl' : 'ltr'}>
                            <Show when={m().u}>
                              <span class="lens-tag">{t('lensTagUncertain', loc().lang)}</span>
                            </Show>
                            <Show when={m().a}>
                              <span class="lens-tag">{t('lensTagAramaic', loc().lang)}</span>
                            </Show>
                          </div>
                        </Show>
                        <dl class="lens-facts" dir={loc().lang === 'he' ? 'rtl' : 'ltr'}>
                          <div>
                            <dt>{t('lensFactWord', loc().lang)}</dt>
                            <dd>{usesInTanach(m().c, loc().lang)}</dd>
                          </div>
                          <Show when={rootFact(m())}>
                            {(fact) => (
                              <div>
                                <dt>{rootFactLabel(fact().kind, loc().lang)}</dt>
                                <dd>
                                  <RootFactText fact={fact()} lang={loc().lang} />
                                </dd>
                              </div>
                            )}
                          </Show>
                          <Show when={relatedWord(m())}>
                            {(word) => (
                              <div>
                                <dt>{t('lensFactRelated', loc().lang)}</dt>
                                <dd>
                                  <RelatedWord text={word()} />
                                </dd>
                              </div>
                            )}
                          </Show>
                          <Show when={places().length > 1}>
                            <div>
                              <dt>{t('lensFactWhere', loc().lang)}</dt>
                              <dd class="lens-places" dir="ltr" ref={placesEl}>
                                <For each={shown()}>
                                  {(o, i) => (
                                    <>
                                      <Show when={i() > 0}> · </Show>
                                      <button
                                        type="button"
                                        class="lens-place"
                                        title={o}
                                        onClick={() => openPlace(o)}
                                      >
                                        {shortPlace(o)}
                                      </button>
                                    </>
                                  )}
                                </For>
                                <Show when={hidden() > 0}>
                                  {' · '}
                                  <button type="button" class="lens-more" onClick={showAllPlaces}>
                                    {morePlacesLabel(hidden(), loc().lang)}
                                  </button>
                                </Show>
                              </dd>
                            </div>
                          </Show>
                        </dl>
                      </div>
                    );
                  }}
                </Show>
              </Show>
              <Show when={l().form}>
                {(form) => (
                  <div class="lens-kind">
                    {t(form() === 'k' ? 'lensWritten' : 'lensRead', loc().lang)}
                  </div>
                )}
              </Show>
              <Show when={entry()}>
                {(detail) => (
                  <div class="lens-note" dir="ltr" lang="en">
                    <p class="lens-body">
                      <BidiText text={noteText(detail().summary, 'en')} />
                    </p>
                    <Show when={detail().dispute}>
                      {(dispute) => (
                        <p class="lens-body">
                          <BidiText text={noteText(dispute(), 'en')} />
                        </p>
                      )}
                    </Show>
                    <WordSources
                      sources={detail().sources}
                      part="entry"
                      lang={loc().lang}
                      open={entrySourcesOpen()}
                      onToggle={() => setEntrySourcesOpen((open) => !open)}
                    />
                  </div>
                )}
              </Show>
              <Show when={l().wi >= 0}>
                <button
                  type="button"
                  class="lens-breakdown-btn"
                  onClick={() => openWordAt(l().verse, l().wi, l().anchor, l().letters)}
                >
                  {t('xlateBreakDownLink', loc().lang)}
                </button>
              </Show>
              <Show when={l().verse}>
                <VerseSourceButtons
                  kinds={kindsForVerse(l().verse)}
                  lang={loc().lang}
                  onOpen={(kind) => {
                    const { verse } = l();
                    setLens(null);
                    openSource(verse, kind);
                  }}
                />
              </Show>
            </div>
          );
        }}
      </Show>

      {/* Search & jump modal (opened by header button or pressing /) */}
      <Show when={searchOpen()}>
        <SearchModal lang={loc().lang} onClose={() => setSearchOpen(false)} onJump={openPassage} />
      </Show>

      {/* Inspector drawer (what's cached for this chapter + cost) */}
      <Show when={inspectOpen()}>
        <Inspector
          book={loc().book}
          chapter={loc().chapter}
          lang={loc().lang}
          onClose={() => setInspectOpen(false)}
        />
      </Show>

      {/* Reader-level pill drawer — same fixed right panel as the
          verse-source drawer, mutually exclusive with it */}
      <Show when={perekPill()} keyed>
        {(pill) => (
          <Drawer
            dir={loc().lang === 'he' ? 'rtl' : 'ltr'}
            title={
              pill === 'parsha'
                ? loc().lang === 'he'
                  ? parsha()?.heName || parsha()?.name || t('parsha', 'he')
                  : parsha()?.name || t('parsha', loc().lang)
                : pill === 'dvar'
                  ? ((loc().lang === 'he' ? chapterParsha()?.he : chapterParsha()?.en) ??
                    t('parsha', loc().lang))
                  : loc().lang === 'he'
                    ? `${heBook(loc().book)} ${hebrewNumeral(loc().chapter)}`
                    : `${bookTitle(loc().book, loc().lang)} ${loc().chapter}`
            }
            label={pillLabel(pill, loc().book, loc().chapter, loc().lang)}
            onClose={() => setPerekPill(null)}
          >
            <Show when={pill === 'chapter'}>
              <ChapterTimeline
                book={loc().book}
                chapter={loc().chapter}
                lang={loc().lang}
                // This week's portion decides a chapter that two of them share.
                parsha={loadedChapter() && !parsha.loading ? chapterParsha() : undefined}
                title={
                  currentOverview()
                    ? proseIn(loc().lang, currentOverview()!.titleEn, currentOverview()!.titleHe)
                    : undefined
                }
                points={chapterPoints()}
                verse={readingVerse()}
                open={openStop()}
                onOpen={(chapter) => setLookedAt({ from: placeNow(), chapter })}
                openVerse={openSection()?.start ?? null}
                onChoose={choosePoint}
                about={
                  <ChapterAbout
                    lang={loc().lang}
                    overview={{
                      loading: overview.loading,
                      piece: currentOverview(),
                      errorText: pillError('chapter overview'),
                      retry: () => void retryOverview(),
                    }}
                    tidbit={{
                      loading: tidbit.loading,
                      piece: currentTidbit(),
                      errorText: pillError('chapter note'),
                      retry: () => void retryTidbit(),
                    }}
                    reigns={chapterTimeline()}
                  />
                }
                note={<SectionNoteBody />}
              />
            </Show>
            <Show when={pill === 'parsha'}>
              <Show when={parsha.loading}>
                <StatusMessage>{t('loadingParsha', loc().lang)}</StatusMessage>
              </Show>
              <Show when={!parsha.loading && parsha() === null}>
                <StatusMessage>{t('unavailable', loc().lang)}</StatusMessage>
              </Show>
              <Show when={!!parsha() && parshaStudy.loading}>
                <StatusMessage>{t('loadingParsha', loc().lang)}</StatusMessage>
              </Show>
              <Show when={currentParshaStudy()}>
                {(study) => (
                  <ParshaDrawer
                    study={study()}
                    lang={loc().lang}
                    location={inIsrael() ? 'israel' : 'diaspora'}
                    onOpenText={openParshaText}
                    haftarot={parsha()?.haftarot ?? []}
                    onOpenHaftarah={openHaftarah}
                    onFocusRange={focusParshaSection}
                    onHoverRange={setParshaHover}
                  />
                )}
              </Show>
              <Show when={!parshaStudy.loading && (parshaStudy.error || parshaStudy() === null)}>
                <StatusMessage tone="error">
                  {pillError(t('parshaOverviewName', loc().lang))}
                </StatusMessage>
              </Show>
            </Show>
            <Show when={pill === 'dvar' && chapterParsha()}>
              {(p) => <DvarDrawer parsha={p()} lang={loc().lang} />}
            </Show>
            <Show when={pill === 'parallels'}>
              <ParallelsDrawer
                parallels={chapterParallels()}
                currentBook={loc().book}
                currentChapter={loc().chapter}
                currentVerses={data()?.verses ?? []}
                lang={loc().lang}
                onOpenChapter={openPassage}
              />
            </Show>
            <Show when={pill === 'geography'}>
              <PlacesAndFindsDrawer
                book={loc().book}
                chapter={loc().chapter}
                lang={loc().lang}
                places={currentGeography()?.places ?? []}
                placesLoading={geography.loading}
                placesError={Boolean(
                  geography.error || (!geography.loading && geography() === null),
                )}
                onRetryPlaces={() => void retryGeography()}
                finds={chapterFinds()}
                archaeologyNote={currentArchaeology()}
                archaeologyLoading={archaeology.loading}
                archaeologyError={Boolean(archaeology.error)}
                archaeologyErrorText={pillError('archaeology note')}
                onRetryArchaeology={() => void retryArchaeology()}
                selectedId={selectedPlaceId()}
                onSelect={(id, verses) => {
                  setSelectedPlaceId(id);
                  highlightPlace(verses);
                }}
              />
            </Show>
          </Drawer>
        )}
      </Show>

      {/* Verse-sources drawer (click a verse number or a margin icon) */}
      <Show when={source()}>
        {(s) => (
          <Drawer
            dir={loc().lang === 'he' ? 'rtl' : 'ltr'}
            title={
              loc().lang === 'he'
                ? `${heBook(loc().book)} ${hebrewNumeral(loc().chapter)}:${hebrewNumeral(s().verse)}`
                : `${bookTitle(loc().book, loc().lang)} ${loc().chapter}:${s().verse}`
            }
            label={t(s().kind, loc().lang)}
            onClose={() => {
              setSource(null);
              startStudy('return')('ready');
            }}
          >
            <div class="verse-source-tabs">
              <SegmentedSwitch
                label={t('sourceTabs', loc().lang)}
                value={s().kind}
                options={[
                  { value: 'rishonim' as const, label: t('rishonim', loc().lang) },
                  { value: 'gemara' as const, label: t('gemara', loc().lang) },
                  { value: 'midrash' as const, label: t('midrash', loc().lang) },
                ]}
                onChange={(kind) => openSource(s().verse, kind)}
              />
            </div>
            <Show when={s().kind === 'rishonim'}>
              <Show when={richSet().has(s().verse)}>
                <SourceCard title={t('synthesis', loc().lang)}>
                  <Show when={synthesis.loading}>
                    <StatusMessage>{t('loadingSummary', loc().lang)}</StatusMessage>
                  </Show>
                  <Show when={!synthesis.loading && (synthesis.error || synthesis() === null)}>
                    <StatusMessage tone="error">{t('unavailable', loc().lang)}</StatusMessage>
                  </Show>
                  <Show when={!synthesis.error && synthesis()}>
                    {(sy) => (
                      <p class="comm-synth-text" dir={loc().lang === 'he' ? 'rtl' : 'ltr'}>
                        <BidiText text={noteIn(loc().lang, sy().en, sy().he)} />
                      </p>
                    )}
                  </Show>
                </SourceCard>
              </Show>
              <Show when={commentary.loading}>
                <StatusMessage>{t('loadingCommentary', loc().lang)}</StatusMessage>
              </Show>
              <Show when={!commentary.loading && (commentary.error || commentary() === null)}>
                <StatusMessage tone="error">{t('unavailable', loc().lang)}</StatusMessage>
              </Show>
              <Show when={!commentary.error && commentary()}>
                {(d) => (
                  <For
                    each={d().commentaries}
                    fallback={<StatusMessage>{t('noCommentary', loc().lang)}</StatusMessage>}
                  >
                    {(cm) => {
                      // The rishonim themselves always show in the Hebrew /
                      // Aramaic original (the English is a weak translation);
                      // fall back to English only when no Hebrew is available.
                      const useEn = cm.he.length === 0;
                      return (
                        <SourceCard title={loc().lang === 'he' ? cm.heName : cm.en}>
                          <For each={useEn ? cm.enText : cm.he}>
                            {(seg) => (
                              <p
                                class="comm-text"
                                dir={useEn ? 'ltr' : 'rtl'}
                                innerHTML={sanitizeHtml(seg)}
                              />
                            )}
                          </For>
                        </SourceCard>
                      );
                    }}
                  </For>
                )}
              </Show>
            </Show>

            <Show when={s().kind === 'gemara' || s().kind === 'midrash'}>
              <Show when={!nothingToExplain()}>
                <SourceCard
                  title={t(
                    s().kind === 'gemara' ? 'gemaraQuestion' : 'midrashQuestion',
                    loc().lang,
                  )}
                >
                  <Show when={sourceQuestion.loading}>
                    <StatusMessage>{t('loadingExplanation', loc().lang)}</StatusMessage>
                  </Show>
                  <Show when={!sourceQuestion.loading && sourceQuestion.error}>
                    <StatusMessage
                      tone="error"
                      onRetry={() => void retrySourceQuestion()}
                      retryLabel={t('retry', loc().lang)}
                    >
                      {t('explanationUnavailable', loc().lang)}
                    </StatusMessage>
                  </Show>
                  <Show when={!sourceQuestion.loading && !sourceQuestion.error && sourceQuestion()}>
                    {(note) => (
                      <Show
                        when={!note().preview}
                        fallback={
                          <StatusMessage>{t('previewExplanation', loc().lang)}</StatusMessage>
                        }
                      >
                        <Show
                          when={!note().missing}
                          fallback={
                            <StatusMessage>{t('noExplanationSources', loc().lang)}</StatusMessage>
                          }
                        >
                          <For
                            each={(loc().lang === 'he' ? note().he : note().en)
                              .split(/\n\s*\n/)
                              .filter(Boolean)}
                          >
                            {(paragraph) => {
                              // The first paragraph is the one-sentence answer
                              // to the card's heading: set it apart.
                              const answer = () =>
                                (loc().lang === 'he' ? note().answerHe : note().answerEn)?.trim();
                              return (
                                <p
                                  class={[
                                    'comm-synth-text',
                                    {
                                      'comm-synth-lead':
                                        !!answer() && paragraph.trim() === answer(),
                                    },
                                  ]}
                                  dir={loc().lang === 'he' ? 'rtl' : 'ltr'}
                                >
                                  <BidiText text={noteText(paragraph, loc().lang)} />
                                </p>
                              );
                            }}
                          </For>
                        </Show>
                      </Show>
                    )}
                  </Show>
                </SourceCard>
              </Show>
              <SectionHeading title={t('sourcePassages', loc().lang)} />
            </Show>
            <Show when={s().kind === 'gemara'}>
              <Show when={gemara.loading}>
                <StatusMessage>{t('loadingTalmud', loc().lang)}</StatusMessage>
              </Show>
              <Show when={!gemara.loading && (gemara.error || gemara() === null)}>
                <StatusMessage tone="error">{t('unavailable', loc().lang)}</StatusMessage>
              </Show>
              <Show when={!gemara.error && gemara()}>
                {(g) => <PassageList passages={g().passages} empty={t('noTalmud', loc().lang)} />}
              </Show>
            </Show>

            <Show when={s().kind === 'midrash'}>
              <Show when={midrash.loading}>
                <StatusMessage>{t('loadingMidrash', loc().lang)}</StatusMessage>
              </Show>
              <Show when={!midrash.loading && (midrash.error || midrash() === null)}>
                <StatusMessage tone="error">{t('unavailable', loc().lang)}</StatusMessage>
              </Show>
              <Show when={!midrash.error && midrash()}>
                {(md) => (
                  <PassageList passages={md().passages} empty={t('noMidrash', loc().lang)} />
                )}
              </Show>
            </Show>
          </Drawer>
        )}
      </Show>
    </div>
  );
}

function PassageList(props: {
  passages: { ref: string; he: string; en: string }[];
  empty: string;
}): JSX.Element {
  return (
    <For each={props.passages} fallback={<StatusMessage tone="empty">{props.empty}</StatusMessage>}>
      {(p) => {
        // Source passages (Gemara / Midrash) always show the Hebrew / Aramaic
        // original; fall back to English only when Sefaria has no Hebrew text.
        const text = p.he || p.en;
        const ltr = !p.he && !!p.en;
        return (
          <SourceCard
            title={
              <a href={passageHref(p.ref)} target="_blank" rel="noopener">
                {p.ref}
              </a>
            }
          >
            <Show when={text}>
              <p class="gem-text" dir={ltr ? 'ltr' : 'rtl'}>
                {text}…
              </p>
            </Show>
          </SourceCard>
        );
      }}
    </For>
  );
}

function ChapterFoot(props: {
  goNext: (book: string, chapter: number) => void;
  ch: Chapter;
  nextFallback?: { book: string; chapter: number } | null;
  goto: (b: string, c: number) => void;
  lang: ContentLang;
}): JSX.Element {
  const fmt = (book: string, chapter: number) =>
    props.lang === 'he'
      ? `${heBook(book)} ${hebrewNumeral(chapter)}`
      : `${bookTitle(book, props.lang)} ${chapter}`;
  const nav = (target: { book: string; chapter: number } | null, dir: 'prev' | 'next') => (
    <Show when={target} fallback={<span />}>
      {(p) => {
        const txt = fmt(p().book, p().chapter);
        return (
          <Button
            onClick={() => (dir === 'next' ? props.goNext : props.goto)(p().book, p().chapter)}
          >
            {dir === 'prev' ? `‹ ${txt}` : `${txt} ›`}
          </Button>
        );
      }}
    </Show>
  );
  const prevTarget = () => (props.ch.prev ? parseRef(props.ch.prev) : null);
  const nextTarget = () =>
    (props.ch.next ? parseRef(props.ch.next) : null) ?? props.nextFallback ?? null;
  return (
    <nav class="chapter-foot">
      {nav(prevTarget(), 'prev')}
      {nav(nextTarget(), 'next')}
    </nav>
  );
}
