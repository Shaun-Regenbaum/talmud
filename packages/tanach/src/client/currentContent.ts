/** Retained resource values are usable only at the address currently on screen. */
export function currentChapter<T extends { book: string; chapter: number }>(
  value: T | null | undefined,
  book: string,
  chapter: number,
): T | null {
  return value?.book === book && value.chapter === chapter ? value : null;
}

export function currentReference<T extends { ref: string }>(
  value: T | null | undefined,
  ref: string | undefined,
): T | null {
  return value && value.ref === ref ? value : null;
}

export interface BiblicalChapter {
  book: string;
  chapter: number;
  heRef: string;
  verses: { n: number; he: string }[];
}

/** Empty commentary columns mean not loaded, not invented commentary. */
export function biblicalSpread(value: BiblicalChapter) {
  return {
    ...value,
    verses: value.verses.map((verse) => ({
      n: verse.n,
      pasuk: verse.he,
      rashi: '',
      targum: '',
    })),
  };
}
