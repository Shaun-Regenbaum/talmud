/**
 * How the reader turns saved prose into the text on screen: once, before it is
 * drawn. The rules are in @corpus/core/text/prose, shared with Tanach. This
 * file only hands them the page's own names and terms, which arrive in the same
 * response as the page's notes (dafViewStore), and makes sure that text already
 * on screen is never worded again.
 */
import { formatProse, respell } from '@corpus/core/text/prose';
import { untrack } from 'solid-js';
import { pageProse } from './dafViewStore';
import { lang } from './i18n';

/** What each paragraph of the page on screen was first drawn as. While a new
 *  page is still being written its list of names grows; a paragraph drawn
 *  earlier keeps its wording even if its card is drawn again. */
const drawn = new Map<string, string>();
let drawnFor = '';

/** Saved prose as the reader sees it. It follows the text and the language
 *  only: a list that grows later never changes it. */
export function proseText(
  text: string | undefined | null,
  options: { capitalize?: boolean } = {},
): string {
  const language = lang();
  if (!text) return '';
  return untrack(() => {
    const page = pageProse();
    if (page.key !== drawnFor) {
      drawn.clear();
      drawnFor = page.key;
    }
    const id = `${language}${options.capitalize ? '^' : ':'}${text}`;
    const before = drawn.get(id);
    if (before !== undefined) return before;
    const out = formatProse(text, { lang: language, list: page.list, ...options });
    if (page.key) drawn.set(id, out);
    return out;
  });
}

/** A name standing alone as a label (a voice, a heading): the language's own
 *  spelling, with no Hebrew added. */
export function nameText(name: string | undefined | null): string {
  return respell(name ?? '', lang());
}
