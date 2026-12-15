export interface YerushalmiLocation {
  chapter: number;
  halakhah: number;
  segment?: number;
}

export function parseYerushalmiHash(hash: string): YerushalmiLocation | null {
  if (hash === '#yerushalmi') return { chapter: 1, halakhah: 1 };
  const match = /^#yerushalmi\/Berakhot\/([1-9]\d*)\/([1-9]\d*)(?:\/([1-9]\d*))?$/.exec(hash);
  if (!match) return null;
  const numbers = match.slice(1).filter(Boolean).map(Number);
  if (!numbers.every(Number.isSafeInteger)) return null;
  return { chapter: numbers[0], halakhah: numbers[1], segment: numbers[2] };
}

export function yerushalmiHash(location: YerushalmiLocation): string {
  return `#yerushalmi/Berakhot/${location.chapter}/${location.halakhah}${location.segment ? `/${location.segment}` : ''}`;
}
