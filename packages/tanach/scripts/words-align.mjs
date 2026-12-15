/** Conservative placement in the edition the reader shows. Counts stay with OSHB. */
import { splitVerseHtml } from '../src/lib/wordLens.ts';
import { stripFootnotes } from './words-measure.mjs';

/** Only insertion/deletion of vav or yod, never a change to another consonant. */
export function spellingMatch(a, b) {
  return (
    a === b || (a.replace(/[וי]/g, '') !== '' && a.replace(/[וי]/g, '') === b.replace(/[וי]/g, ''))
  );
}

/** Keep the reader's copy numbers even when a read form is printed before its written form. */
function displayedWords(html) {
  const { pieces, words } = splitVerseHtml(html);
  const stack = [];
  const contexts = [];
  let pair = 0;
  for (const piece of pieces) {
    const tag = piece.text.match(/^<(\/?)\w+\b[^>]*>$/);
    if (tag) {
      if (tag[1]) stack.pop();
      else if (!/^<(?:br|hr)\b/i.test(piece.text)) {
        const cls = piece.text.match(/class="([^"]*)"/)?.[1] ?? '';
        stack.push({ cls, pair: cls === 'mam-kq' ? ++pair : 0 });
      }
    }
    contexts.push({
      role: stack.some((s) => s.cls === 'mam-kq-k')
        ? 'k'
        : stack.some((s) => s.cls === 'mam-kq-q')
          ? 'q'
          : stack.some((s) => s.cls === 'mam-kq-trivial')
            ? 't'
            : 'main',
      pair: stack.find((s) => s.pair)?.pair ?? 0,
    });
  }
  const out = words.map((w) => ({ ...w, ...contexts[w.first] }));
  const rank = { k: 0, t: 1, main: 1, q: 2 };
  for (let i = 0; i < out.length; ) {
    let j = i + 1;
    if (out[i].pair) {
      while (j < out.length && out[j].pair === out[i].pair) j++;
      out.splice(i, j - i, ...out.slice(i, j).sort((a, b) => rank[a.role] - rank[b.role]));
    }
    i = j;
  }
  return out;
}

/**
 * A pair is usable only if EVERY best alignment puts it there. Exact words
 * outweigh spelling variants. A tie or a possible omission leaves it unknown.
 * Then require exact words on both sides of the uninterrupted matched run;
 * the start and end of the verse also serve as boundaries.
 */
export function alignForReader(oshbWords, html) {
  const reader = displayedWords(stripFootnotes(html));
  const n = oshbWords.length;
  const m = reader.length;
  const width = m + 1;
  const writtenSpots = new Set(oshbWords.filter((w) => w.role === 'k').map((w) => w.spot));
  const weight = (i, j) => {
    const a = oshbWords[i];
    const b = reader[j];
    if ((b.role === 'q' && a.role === 'k') || (b.role === 'k' && a.role === 'q')) return -Infinity;
    // A read form which is not printed must not steal its written form's span.
    if (a.role === 'q' && writtenSpots.has(a.spot) && b.role !== 'q') return -Infinity;
    if (!spellingMatch(a.cons, b.letters)) return -Infinity;
    return a.cons === b.letters ? Math.max(n, m) + 1 : 1;
  };
  const before = new Int32Array((n + 1) * width);
  const after = new Int32Array((n + 1) * width);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      before[(i + 1) * width + j + 1] = Math.max(
        before[i * width + j] + weight(i, j),
        before[i * width + j + 1],
        before[(i + 1) * width + j],
      );
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      after[i * width + j] = Math.max(
        after[(i + 1) * width + j + 1] + weight(i, j),
        after[(i + 1) * width + j],
        after[i * width + j + 1],
      );
    }
  }
  const best = after[0];
  const forced = oshbWords.map((_, i) => {
    const choices = [];
    for (let j = 0; j <= m; j++) {
      if (before[i * width + j] + after[(i + 1) * width + j] === best) return -1;
      if (j < m && before[i * width + j] + weight(i, j) + after[(i + 1) * width + j + 1] === best)
        choices.push(j);
    }
    return choices.length === 1 ? choices[0] : -1;
  });
  const anchored = (i, direction) => {
    let j = forced[i];
    for (let x = i + direction; x >= 0 && x < n; x += direction) {
      j += direction;
      if (forced[x] !== j || j < 0 || j >= m) return false;
      if (oshbWords[x].cons === reader[j].letters) return true;
    }
    return j + direction === (direction < 0 ? -1 : m);
  };
  return {
    reader,
    targets: forced.map((j, i) => (j >= 0 && anchored(i, -1) && anchored(i, 1) ? j : -1)),
  };
}

/** Leave uncertain marks byte-for-byte unchanged, and report every such mark. */
export function remapVerseMarks(oshbWords, html, marks) {
  const { reader, targets } = alignForReader(oshbWords, html);
  const source = new Map();
  const seen = new Map();
  oshbWords.forEach((w, i) => {
    const k = (seen.get(w.cons) ?? 0) + 1;
    seen.set(w.cons, k);
    source.set(`${w.cons}#${k}`, i);
  });
  const changes = [];
  const unresolved = [];
  const proposed = marks.map((mark) => {
    const [letters, k, lemma] = mark;
    const at = source.get(`${letters}#${k}`);
    const target = at === undefined ? undefined : reader[targets[at]];
    if (!target || oshbWords[at].key !== lemma) {
      unresolved.push({ mark, reason: 'no-certain-alignment' });
      return mark;
    }
    if (letters === target.letters && k === target.k) return mark;
    return [target.letters, target.k, lemma, mark[3], mark[4] ?? null, [letters, k]];
  });
  // Two source words must never silently overwrite one another in the reader's map.
  const collisions = new Set();
  const addresses = new Set();
  for (const [letters, k] of proposed) {
    const key = `${letters}#${k}`;
    if (addresses.has(key)) collisions.add(key);
    addresses.add(key);
  }
  if (collisions.size) {
    // Reverting only one colliding mark could create a second collision at its old address.
    for (let i = 0; i < marks.length; i++) {
      if (proposed[i] !== marks[i]) unresolved.push({ mark: marks[i], reason: 'target-collision' });
    }
    return { marks, changes, unresolved };
  }
  proposed.forEach((mark, i) => {
    if (mark !== marks[i]) changes.push({ from: marks[i], to: mark });
  });
  return { marks: proposed, changes, unresolved };
}

export function remapBookMarks(verses, text, file) {
  const changes = [];
  const unresolved = [];
  for (const verse of verses) {
    const ref = `${verse.ch}:${verse.v}`;
    if (!file.words[ref]) continue;
    const html = text[verse.ch - 1]?.[verse.v - 1];
    if (typeof html !== 'string') throw new Error(`Missing reader text: ${file.book} ${ref}`);
    const result = remapVerseMarks(verse.words, html, file.words[ref]);
    file.words[ref] = result.marks;
    changes.push(...result.changes.map((x) => ({ ref: `${file.book} ${ref}`, ...x })));
    unresolved.push(...result.unresolved.map((x) => ({ ref: `${file.book} ${ref}`, ...x })));
  }
  return { changes, unresolved };
}
