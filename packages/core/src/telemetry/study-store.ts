import type { ContentLang } from '../cache/lang';
import type { McpEvent } from '../mcp/code-mode';
import { type StudyApp, type StudyCount, type StudyLangCount, validStudyEvent } from './study';

async function increment(
  db: D1Database,
  app: StudyApp,
  layout: StudyCount['layout'],
  previous: StudyCount['previous'],
  feature: StudyCount['feature'],
  outcome: StudyCount['outcome'],
  slow: boolean,
) {
  await db
    .prepare(`INSERT INTO study_counts (day,app,layout,previous,feature,outcome,count,slow)
    VALUES (date('now'),?,?,?,?,?,1,?)
    ON CONFLICT(day,app,layout,previous,feature,outcome)
    DO UPDATE SET count=count+1,slow=slow+excluded.slow`)
    .bind(app, layout, previous, feature, outcome, Number(slow))
    .run();
}

async function incrementLang(
  db: D1Database,
  app: StudyApp,
  lang: ContentLang,
  layout: 'mobile' | 'desktop',
  isOpen: boolean,
) {
  await db
    .prepare(`INSERT INTO study_lang_counts (day,app,lang,layout,opens,actions)
    VALUES (date('now'),?,?,?,?,1)
    ON CONFLICT(day,app,lang,layout)
    DO UPDATE SET opens=opens+excluded.opens,actions=actions+1`)
    .bind(app, lang, layout, Number(isOpen))
    .run();
}

export async function recordStudyRequest(
  request: Request,
  db: D1Database | undefined,
  app: StudyApp,
) {
  const h = request.headers;
  if (h.get('sec-gpc') === '1' || h.get('dnt') === '1') return new Response(null, { status: 204 });
  if (
    h.get('origin') !== new URL(request.url).origin ||
    h.get('content-type') !== 'application/json'
  )
    return new Response(null, { status: 403 });
  const event: unknown = await request.json().catch(() => null);
  if (!validStudyEvent(app, event)) return new Response(null, { status: 400 });
  if (!db) return new Response(null, { status: 503 });
  await increment(db, app, event.layout, event.previous, event.feature, event.outcome, event.slow);
  if (event.lang && event.outcome === 'started') {
    await incrementLang(db, app, event.lang, event.layout, event.feature === 'reader').catch(
      () => {},
    );
  }
  return new Response(null, { status: 204 });
}

export async function recordStudyTool(db: D1Database | undefined, app: StudyApp, ev: McpEvent) {
  if (!db || ev.method !== 'tools/call' || (ev.tool !== 'search' && ev.tool !== 'execute')) return;
  const outcome = ev.timedOut ? 'timeout' : ev.error || ev.status >= 400 ? 'failed' : 'ready';
  await increment(db, app, 'mcp', 'entry', ev.tool, outcome, ev.ms >= 3000);
}

// Both readers share the same database in each environment.
export async function studyReportResponse(db?: D1Database) {
  if (!db) return Response.json({ error: 'Study counts unavailable' }, { status: 503 });
  const result = await db
    .prepare(`SELECT app,layout,previous,feature,outcome,SUM(count) AS count,SUM(slow) AS slow
    FROM study_counts WHERE day >= date('now','-6 days')
    GROUP BY app,layout,previous,feature,outcome`)
    .all<StudyCount>();
  return Response.json(result.results, { headers: { 'Cache-Control': 'no-store' } });
}

export async function studyLangReportResponse(db?: D1Database) {
  if (!db) return Response.json({ error: 'Study counts unavailable' }, { status: 503 });
  try {
    const result = await db
      .prepare(`SELECT app,lang,layout,SUM(opens) AS opens,SUM(actions) AS actions
      FROM study_lang_counts WHERE day >= date('now','-6 days')
      GROUP BY app,lang,layout`)
      .all<StudyLangCount>();
    return Response.json(result.results, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json([], { headers: { 'Cache-Control': 'no-store' } });
  }
}
