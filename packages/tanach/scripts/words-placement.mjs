/** Checks that a stored word position still describes the displayed edition. */
import { splitVerseHtml, validWordPosition, verseFingerprint } from '../src/lib/wordLens.ts';

// Isaiah 27:2 prints חמר, a different dictionary word from the source's חמד.
export const MAX_DROPPED = 1;

export function checkPositions(html, marks) {
  const { words } = splitVerseHtml(html);
  const hash = verseFingerprint(words);
  const errors = [];
  for (const [i, mark] of marks.entries()) {
    const position = mark[6];
    const problem = (reason) => errors.push({ mark: i, letters: mark[0], reason });
    if (!position) {
      problem('missing-position');
      continue;
    }
    if (position.h !== hash) problem('verse-fingerprint-changed');
    if (!validWordPosition(position, words)) problem('position-letters-changed');
  }
  return errors;
}

export function placementFailures(report) {
  const failures = [];
  const total = report.placement.total;
  if (report.positions.errors.length)
    failures.push(`${report.positions.errors.length} invalid word positions`);
  if (total.dropped > MAX_DROPPED)
    failures.push(`${total.dropped} dropped marks; limit ${MAX_DROPPED}`);
  for (const status of ['misplaced', 'unconfirmed', 'stale']) {
    if (total[status]) failures.push(`${total[status]} ${status} marks`);
  }
  if (report.placement.versesWhereMarkingChangedTheText)
    failures.push('Marking changed verse text');
  return failures;
}
