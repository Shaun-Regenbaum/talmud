/** The Dvar Torah pill's shapes, shared by the worker and the reader. */

/** The two that are written here from a classic teaching. The third, a modern
 *  essay, is a link (`Parsha.essay`). */
export const DVAR_KINDS = ['plain', 'chassidic'] as const;
export type DvarKind = (typeof DVAR_KINDS)[number];

export function isDvarKind(value: string): value is DvarKind {
  return (DVAR_KINDS as readonly string[]).includes(value);
}

export interface Teacher {
  /** Sefaria's title, as it starts a reference: "Kli Yakar on Exodus 1:8". */
  title: string;
  en: string;
  he: string;
}

export const TEACHERS: Record<DvarKind, readonly Teacher[]> = {
  plain: [
    { title: 'Ramban', en: 'Ramban', he: 'רמב״ן' },
    { title: 'Kli Yakar', en: 'Kli Yakar', he: 'כלי יקר' },
    { title: 'Or HaChaim', en: 'Or HaChaim', he: 'אור החיים' },
    { title: 'Sforno', en: 'Sforno', he: 'ספורנו' },
  ],
  chassidic: [
    { title: 'Sefat Emet', en: 'Sefat Emet', he: 'שפת אמת' },
    { title: 'Kedushat Levi', en: 'Kedushat Levi', he: 'קדושת לוי' },
  ],
};

export function teacherOf(ref: string): Teacher | undefined {
  return Object.values(TEACHERS)
    .flat()
    .find((teacher) => ref.startsWith(teacher.title));
}

/** A finished dvar Torah, with the teaching it was written from. */
export interface Dvar {
  sourceRef: string;
  /** The teaching itself, in Hebrew, so a reader can check the dvar against it. */
  sourceHe: string;
  titleEn: string;
  titleHe: string;
  questionEn: string;
  questionHe: string;
  /** About a minute aloud. Stands on its own. */
  shortEn: string;
  shortHe: string;
  /** Three or four minutes aloud. */
  fullEn: string;
  fullHe: string;
}

export interface DvarResponse extends Dvar {
  parsha: string;
  kind: DvarKind;
  teacherEn: string;
  teacherHe: string;
}
