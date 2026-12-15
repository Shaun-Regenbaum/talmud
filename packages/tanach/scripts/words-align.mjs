/** Conservative placement in the edition the reader shows. Counts stay with OSHB. */
import { consonants, splitVerseHtml, verseFingerprint } from '../src/lib/wordLens.ts';
import { stripFootnotes } from './words-measure.mjs';
import { reviewedPlacements } from './words-reviewed.mjs';

/** Remove only vowel letters whose points show that they are not consonants. */
function reading(text) {
  const clusters =
    text
      .normalize('NFD')
      .replace(/[^א-ת\u05b0-\u05bc\u05c1\u05c2\u05c7]/g, '')
      .replace(/\u05ba/g, '\u05b9')
      .replace(/\u05c7/g, '\u05b8')
      .match(/[א-ת][^א-ת]*/g) ?? [];
  const out = [];
  for (const cluster of clusters) {
    const marks = cluster.slice(1);
    if (out.length && cluster[0] === 'ו' && (marks === 'ֹ' || marks === 'ּ')) {
      out[out.length - 1] += marks === 'ֹ' ? 'ֹ' : 'ֻ';
    } else if (out.length && cluster === 'י' && /[ִֵֶ]/.test(out[out.length - 1])) {
      // A yod with its own vowel remains a consonant, as in בַּיִת.
    } else {
      out.push(cluster);
    }
  }
  return out.join('').normalize('NFD');
}

/** Different consonants need the same pointed reading, not just a bare skeleton. */
export function spellingMatch(a, b) {
  const ac = consonants(a);
  const bc = consonants(b);
  if (ac === bc) return true;
  if (!ac.replace(/[וי]/g, '') || ac.replace(/[וי]/g, '') !== bc.replace(/[וי]/g, '')) return false;
  if (!/[\u05b0-\u05bb]/.test(a) || !/[\u05b0-\u05bb]/.test(b)) return false;
  return reading(a) === reading(b);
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
  const out = words.map((w, p) => ({
    ...w,
    p,
    text: pieces
      .slice(w.first, w.last + 1)
      .map((piece) => piece.text)
      .join(''),
    ...contexts[w.first],
  }));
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
  const scorePair = (i, j) => {
    const a = oshbWords[i];
    const b = reader[j];
    if ((b.role === 'q' && a.role === 'k') || (b.role === 'k' && a.role === 'q')) return -Infinity;
    // A read form which is not printed must not steal its written form's span.
    if (a.role === 'q' && writtenSpots.has(a.spot) && b.role !== 'q') return -Infinity;
    if (!spellingMatch(a.text, b.text)) return -Infinity;
    return a.cons === b.letters ? Math.max(n, m) + 1 : 1;
  };
  const weights = Array.from({ length: n }, (_, i) =>
    Array.from({ length: m }, (_, j) => scorePair(i, j)),
  );
  const weight = (i, j) => weights[i][j];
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

/** Record every address, including an explicit missing position when no match is safe. */
export function remapVerseMarks(oshbWords, html, marks, ref) {
  html = stripFootnotes(html);
  const { reader, targets } = alignForReader(oshbWords, html);
  const printed = splitVerseHtml(html).words;
  const hash = verseFingerprint(printed);
  const reviewed = reviewedPlacements(ref, oshbWords, printed);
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
    const original = mark[5] ?? [letters, k];
    const at = source.get(`${original[0]}#${original[1]}`);
    if (at === undefined || oshbWords[at].key !== lemma)
      throw new Error(`Unknown source mark: ${ref} ${original}`);
    const decision = reviewed.get(at);
    const aligned = reader[targets[at]];
    // Existing exact spelling addresses remain usable when the stricter aligner abstains.
    const fallback = printed.findIndex((w) => w.letters === letters && w.k === k);
    const p = decision ? decision.p : aligned ? aligned.p : fallback;
    const w = decision ? decision.w : p >= 0 ? [printed[p].letters] : [];
    if (p < 0) unresolved.push({ mark, reason: decision?.reason ?? 'no-certain-alignment' });
    const target = w.length === 1 ? printed[p] : undefined;
    const next = [
      target?.letters ?? letters,
      target?.k ?? k,
      lemma,
      mark[3],
      mark[4] ?? null,
      original,
      { p, h: hash, w },
    ];
    if (next[0] !== letters || next[1] !== k || w.length > 1)
      changes.push({ from: mark, to: next });
    return next;
  });
  // Only forms of the same word at the same source spot may share printed text.
  const owners = new Map();
  for (const mark of proposed) {
    const at = source.get(`${mark[5][0]}#${mark[5][1]}`);
    mark[6].w.forEach((_, offset) => {
      const p = mark[6].p + offset;
      const previous = owners.get(p);
      if (
        previous !== undefined &&
        (oshbWords[previous].spot !== oshbWords[at].spot || oshbWords[previous].key !== mark[2])
      ) {
        throw new Error(`Placement collision: ${ref} word ${p}`);
      }
      owners.set(p, at);
    });
  }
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
    const result = remapVerseMarks(verse.words, html, file.words[ref], `${file.book} ${ref}`);
    file.words[ref] = result.marks;
    changes.push(...result.changes.map((x) => ({ ref: `${file.book} ${ref}`, ...x })));
    unresolved.push(...result.unresolved.map((x) => ({ ref: `${file.book} ${ref}`, ...x })));
  }
  return { changes, unresolved };
}
