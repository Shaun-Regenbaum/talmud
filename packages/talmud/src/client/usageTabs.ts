export const TABS: Array<{ id: string; labelKey: string }> = [
  { id: 'traffic', labelKey: 'usage.tab.traffic' },
  { id: 'mcp', labelKey: 'usage.tab.mcp' },
  { id: 'api', labelKey: 'usage.tab.api' },
  { id: 'cost', labelKey: 'usage.tab.cost' },
  { id: 'health', labelKey: 'usage.tab.health' },
  { id: 'reports', labelKey: 'usage.tab.reports' },
  { id: 'study', labelKey: 'study.title' },
];

/** The tab an address under /usage names: "cost" for /usage/cost. Undefined for
 *  /usage itself or a tab that does not exist. */
export function tabFromRest(rest: string | undefined) {
  const id = rest?.split('/')[0];
  return TABS.find((tab) => tab.id === id)?.id;
}
