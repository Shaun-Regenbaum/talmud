/**
 * Plain names for API routes, for the Analytics page. A reader who does not
 * know the API cannot tell what `/api/rabbi-observations/:slug` returns, so
 * the page shows "Every daf where a sage appears" and keeps the path beside it.
 *
 * A route with no name here is shown by its path alone. Nothing breaks when a
 * route is added to the API and not to this list.
 */

/** Route -> name. Each variable part of a route is written as a bare `:`, so
 *  the two ways a route is recorded (`:page` and `{page}`) find the same name. */
const NAMES: Record<string, string> = {
  '/api/daf/:/:': 'dafText',
  '/api/daf-view/:/:': 'dafAll',
  '/api/daf-layout/:/:': 'dafLayout',
  '/api/daf-generate/:/:': 'dafGenerate',
  '/api/dafyomi/:/:': 'dafyomi',
  '/api/context/:/:': 'dafSources',
  '/api/context/match': 'dafSources',
  '/api/references/:/:': 'dafReferences',
  '/api/commentaries/:/:': 'dafCommentaries',
  '/api/marks': 'noteTypes',
  '/api/marks/:': 'noteTypes',
  '/api/enrichments': 'noteTypes',
  '/api/enrichments/:': 'noteTypes',
  '/api/marks/:/:': 'dafNotes',
  '/api/run': 'makeNote',
  '/api/run-status/:': 'noteReady',
  '/api/sages-index': 'sages',
  '/api/rabbi/:': 'sage',
  '/api/rabbi-interactions/:': 'sageLinks',
  '/api/rabbi-observations/:': 'sageDafs',
  '/api/entity/rabbi/:': 'sageNotes',
  '/api/entity/place/:': 'placeNotes',
  '/api/mesorah/:/:': 'dafTeachers',
  '/api/region/:/:': 'dafRegions',
  '/api/translate': 'translate',
  '/api/word-info': 'wordInfo',
  '/api/pasuk': 'verse',
  '/api/pesukim/:/:': 'dafVerses',
  '/api/links/:/:': 'dafStructure',
  '/api/bridge/:/:': 'dafStructure',
  '/api/derived-flow/:/:': 'dafStructure',
  '/api/statement-spine/:/:': 'dafStructure',
  '/api/spine-view/:': 'tractateMap',
  '/api/spine-coverage/:': 'tractateMap',
  '/api/halacha-text/:/:': 'dafHalacha',
  '/api/yerushalmi/:/:': 'dafYerushalmi',
  '/api/health': 'siteWorking',
  '/api/worker-health': 'siteWorking',
  '/api/usage': 'siteNumbers',
  '/api/usage/cost': 'siteNumbers',
  '/api/usage/telemetry': 'siteNumbers',
  '/api/usage/activity': 'siteNumbers',
  '/api/usage/backlog': 'siteNumbers',
  '/api/usage/health': 'siteNumbers',
  '/api/usage/surfaces': 'siteNumbers',
  '/api/usage/study': 'siteNumbers',
  '/api/usage/tanach-cost': 'siteNumbers',
  '/api/usage/daf/:/:': 'siteNumbers',
  '/api/admin/cache-stats': 'siteNumbers',
  '/api/admin/recent-errors': 'siteNumbers',
  '/api/shas-cost': 'siteNumbers',
  '/api/daf-runs/:/:': 'siteNumbers',
  '/api/run-tree/:/:/:': 'siteNumbers',
  '/api/stale/:/:/:': 'siteNumbers',
  '/api/dependents/:': 'siteNumbers',
  '/api/log/recent': 'siteNumbers',
  '/api/chapter-runs/:/:': 'siteNumbers',
  '/api/parsha-warm': 'siteNumbers',
  '/api/admin/reports': 'readerReports',
  '/api/admin/report-dismiss': 'readerReports',
  '/api/chapter/:/:': 'chapterText',
  '/api/mikraot/:/:': 'chapterMikraot',
  '/api/events/:/:': 'chapterEvents',
  '/api/overview/:/:': 'chapterOverview',
  '/api/geography/:/:': 'chapterPlaces',
  '/api/tidbit/:/:': 'chapterTidbit',
  '/api/archaeology/:/:': 'chapterArchaeology',
  '/api/sources-index/:/:': 'chapterSources',
  '/api/parsha': 'parsha',
  '/api/parsha-study': 'parshaStudy',
  '/api/parsha-section/:': 'parshaStudy',
  '/api/parsha-thread/:': 'parshaStudy',
  '/api/note/:/:/:': 'verseNote',
  '/api/commentary/:/:/:': 'verseCommentary',
  '/api/synthesis/:/:/:': 'verseSummary',
  '/api/gemara/:/:/:': 'verseTalmud',
  '/api/midrash/:/:/:': 'verseMidrash',
  '/api/midrash-synthesis/:/:/:': 'verseMidrash',
  '/api/source-question/:/:/:/:': 'verseWhy',
  other: 'other',
};

/** Which `usage.route.*` text names this route, or nothing. */
export function routeNameKey(route: string): string | undefined {
  const key = route.replace(/\{[^}]+\}|:[^/]+/g, ':').replace(/\/$/, '');
  return Object.hasOwn(NAMES, key) ? `usage.route.${NAMES[key]}` : undefined;
}
