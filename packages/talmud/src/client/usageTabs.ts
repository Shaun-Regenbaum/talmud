export const TABS: Array<{ id: string; labelKey: string }> = [
  { id: 'traffic', labelKey: 'usage.tab.traffic' },
  { id: 'api', labelKey: 'usage.tab.api' },
  { id: 'cost', labelKey: 'usage.tab.cost' },
  { id: 'health', labelKey: 'usage.tab.health' },
  { id: 'study', labelKey: 'study.title' },
];

/** Tabs that were removed, and where an old link to one lands now. Reports
 *  moved off the dashboard: the owner reads them through talmud.dev's MCP. */
const RETIRED_TABS = new Map([
  ['reports', 'traffic'],
  // MCP is the API reached another way, so its numbers moved into the API tab.
  ['mcp', 'api'],
]);

/** The tab an address under /usage names: "cost" for /usage/cost. Undefined for
 *  /usage itself or a tab that does not exist. A retired tab names its replacement. */
export function tabFromRest(rest: string | undefined) {
  const id = rest?.split('/')[0];
  if (!id) return undefined;
  return TABS.find((tab) => tab.id === id)?.id ?? RETIRED_TABS.get(id);
}
