export const TABS: Array<{ id: string; labelKey: string }> = [
  { id: 'traffic', labelKey: 'usage.tab.traffic' },
  { id: 'mcp', labelKey: 'usage.tab.mcp' },
  { id: 'api', labelKey: 'usage.tab.api' },
  { id: 'cost', labelKey: 'usage.tab.cost' },
  { id: 'health', labelKey: 'usage.tab.health' },
  { id: 'reports', labelKey: 'usage.tab.reports' },
  { id: 'study', labelKey: 'study.title' },
];

export function tabFromHash(hash: string) {
  return TABS.find((tab) => hash === `#usage/${tab.id}`)?.id;
}
