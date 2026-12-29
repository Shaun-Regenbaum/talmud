/** A parsha's modern essay, as the worker sends it and the reader shows it. */
export interface Essay {
  parsha: string;
  title: string;
  ref: string;
  licence: string;
  /** Paragraphs as printed, with footnote markers. HTML: clean before showing. */
  paragraphs: string[];
  notes: string[];
}
