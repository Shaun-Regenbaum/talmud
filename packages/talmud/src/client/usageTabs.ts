export const TABS: Array<{ id: string; labelKey: string }> = [
  { id: 'traffic', labelKey: 'usage.tab.traffic' },
  { id: 'mcp', labelKey: 'usage.tab.mcp' },
  { id: 'api', labelKey: 'usage.tab.api' },
  { id: 'cost', labelKey: 'usage.tab.cost' },
  { id: 'health', labelKey: 'usage.tab.health' },
  { id: 'study', labelKey: 'study.title' },
];

/** Tabs that were removed, and where an old link to one lands now. Reports
 *  moved off the dashboard: the owner reads them through talmud.dev's MCP. */
const RETIRED_TABS = new Map([['reports', 'traffic']]);

export function tabFromHash(hash: string) {
  const live = TABS.find((tab) => hash === `#usage/${tab.id}`)?.id;
  if (live) return live;
  return hash.startsWith('#usage/') ? RETIRED_TABS.get(hash.slice('#usage/'.length)) : undefined;
}
