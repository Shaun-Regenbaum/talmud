import { type ContentLang, isContentLang } from '@corpus/core/cache/lang';
import { startStudy } from '@corpus/ui/studyMetrics';
import { createRouter, type RouteSectionProps, useNavigate } from '@solidjs/router';
import { createEffect, lazy, onSettled, Show, untrack } from 'solid-js';
import { detectBrowserLang } from '../lib/browserLang';
import { bookFromSlug, chapterHref } from '../lib/routes';
import { AlignPage } from './AlignPage.tsx';
import { App } from './App.tsx';
import { ConnectPage } from './ConnectPage.tsx';
import { setNavigator } from './navigate';
import { TutorialCoach } from './TutorialCoach.tsx';
import { FEATURED_CHAPTER } from './tutorial.ts';

const TanachCosts = lazy(() => import('./TanachCosts'));
const UsagePage = lazy(() => import('./UsagePage'));
const ArchaeologyPage = lazy(() => import('./ArchaeologyPage'));
const ChangelogPage = lazy(() =>
  import('@corpus/ui/ChangelogPage').then((m) => ({ default: m.ChangelogPage })),
);

/** The reader. On "/" it opens this week's Torah portion; on /chapter/... the chapter named. */
function ChapterRoute(props: RouteSectionProps) {
  return (
    <App
      routeBook={props.params.book ? bookFromSlug(props.params.book) : undefined}
      routeChapter={props.params.chapter}
      routeSearch={props.location.search}
    />
  );
}

/**
 * The guided tour: the real reader pinned to one chapter, with the coach laid
 * over it. The reader leaves the address alone here, so the tour stays at
 * /tutorial while the coach walks around the chapter.
 */
function TutorialRoute(props: RouteSectionProps) {
  const lang = (): ContentLang => {
    const raw = new URLSearchParams(props.location.search).get('lang');
    if (isContentLang(raw)) return raw;
    try {
      const stored = window.localStorage.getItem('tanach:lang');
      if (isContentLang(stored)) return stored;
    } catch {
      /* ignore */
    }
    const nav = window.navigator;
    const list = nav.languages?.length ? nav.languages : [nav.language];
    return detectBrowserLang(list) ?? 'en';
  };
  // One visit to the tour is counted. The taps made on it are not.
  onSettled(() => {
    startStudy('tutorial')('opened');
  });
  return (
    <>
      <App
        routeBook={FEATURED_CHAPTER.book}
        routeChapter={String(FEATURED_CHAPTER.chapter)}
        routeSearch={props.location.search}
        tour
      />
      <TutorialCoach lang={lang()} />
    </>
  );
}

/** The usage dashboard, or with ?view=cost this reader's own cost report. */
function UsageRoute(props: RouteSectionProps) {
  return (
    <Show
      when={new URLSearchParams(props.location.search).get('view') === 'cost'}
      fallback={<UsagePage {...props} />}
    >
      <TanachCosts location={props.location} />
    </Show>
  );
}

/** The release history shared with Talmud. "Back to reader" returns to the chapter the link came from. */
function ChangelogRoute(props: RouteSectionProps) {
  const query = () => new URLSearchParams(props.location.search);
  const back = () => {
    const book = query().get('book');
    const path = book ? chapterHref(book, query().get('chapter') ?? undefined) : '/';
    const lang = query().get('lang');
    return lang ? `${path}?lang=${encodeURIComponent(lang)}` : path;
  };
  return <ChangelogPage lang={query().get('lang') ?? 'en'} readerHref={back()} />;
}

const onUsagePages = (pathname: string) => /^\/usage(\/|$)/.test(pathname);

/**
 * The layout around every page. It hands the router to goTo(), and keeps the
 * usage pages apart from the rest of the app.
 *
 * The usage dashboard is the Talmud app's page, and it brings that app's page
 * stylesheet, which styles every header and main on the page and the body's
 * font. Loaded once, it would restyle the reader. So moving between the usage
 * pages and the rest of the app loads the new address as a fresh page.
 */
export function Layout(props: RouteSectionProps) {
  setNavigator(useNavigate());
  const startedOnUsage = onUsagePages(untrack(() => props.location.pathname));
  const crossed = () => onUsagePages(props.location.pathname) !== startedOnUsage;
  createEffect(crossed, (leaving) => {
    if (!leaving) return;
    // The router writes a link's address once the move settles, so load the
    // page after that. Back and forward have already changed the address.
    setTimeout(() => window.location.reload());
  });
  return <Show when={!crossed()}>{props.children}</Show>;
}

/**
 * Every page and its address. src/lib/routes.ts builds the links to them.
 * "/", /chapter/... and any unknown address are all the reader, so moving
 * between chapters keeps the same reader on screen. "*rest" passes the part
 * after /usage/ to the dashboard (/usage/cost opens its cost tab).
 */
export const Router = createRouter({
  routes: [
    { path: ['/', '/chapter/:book/:chapter?', '*404'], component: ChapterRoute },
    { path: '/usage/*rest', component: UsageRoute },
    { path: '/align', component: AlignPage },
    { path: '/connect', component: ConnectPage },
    { path: '/changelog', component: ChangelogRoute },
    { path: '/tutorial', component: TutorialRoute },
    { path: '/archaeology', component: ArchaeologyPage },
  ],
});
