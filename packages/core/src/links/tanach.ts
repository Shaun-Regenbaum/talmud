/**
 * How to write a Tanach chapter's address: /chapter/<Book>/<chapter>, with the
 * spaces in a book name written as underscores, the way Sefaria writes them
 * (/chapter/I_Samuel/3).
 *
 * It lives here, not in the Tanach app, because the Talmud app links verses to
 * their chapter on tanach.dev too, and one app should not reach into the
 * other's source. The Tanach app re-exports these from its own routes file.
 */

/** "I Samuel" -> "I_Samuel". Book names never contain underscores. */
export function bookToSlug(book: string): string {
  return book.replace(/ /g, '_');
}

/** "I_Samuel" -> "I Samuel". */
export function bookFromSlug(slug: string): string {
  return slug.replace(/_/g, ' ');
}

/** /chapter/Genesis/1, or /chapter/Genesis to open a book at its first chapter. */
export function chapterHref(book: string, chapter?: number | string): string {
  const b = encodeURIComponent(bookToSlug(book));
  return chapter === undefined || chapter === ''
    ? `/chapter/${b}`
    : `/chapter/${b}/${encodeURIComponent(String(chapter))}`;
}
