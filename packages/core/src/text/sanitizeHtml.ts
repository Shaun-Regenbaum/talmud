/**
 * Clean a piece of HTML that came from outside the app before it is put on the
 * page as HTML.
 *
 * Commentary and verse text from Sefaria carries real formatting (bold lemmas,
 * small print, footnote markers, right-to-left spans), so it cannot simply be
 * shown as plain text. But it is still text someone else wrote, and a model
 * translation of it is text a model wrote. Neither may be allowed to run code
 * in a reader's browser. This keeps a short list of formatting tags and a
 * shorter list of attributes, and removes everything else:
 *
 *   - a tag that is not on the list is removed and its text is kept
 *     (`<font color=red>x</font>` becomes `x`)
 *   - a tag that only ever carries code or outside content is removed with
 *     everything inside it (`<script>`, `<style>`, `<iframe>`, ...)
 *   - every attribute is removed except class, dir, lang and title, a link's
 *     href when it is an ordinary web or in-page address, and a picture's
 *     source when it is an embedded bitmap or an https address (Sefaria embeds
 *     the printed page's diagrams this way). That drops all `on...` handlers
 *     and inline `style`.
 *
 * It parses with the browser's own HTML parser, so it sees the markup exactly
 * the way the page would. Where there is no parser (a worker, a plain Node
 * test), it falls back to escaping everything, which is always safe.
 */

/** Formatting tags that may stay. Lower case. */
const ALLOWED_TAGS = new Set([
  'a',
  'b',
  'big',
  'blockquote',
  'br',
  'cite',
  'code',
  'del',
  'div',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'ins',
  'li',
  'mark',
  'ol',
  'p',
  'pre',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
]);

/** Tags removed together with everything inside them. Their content is code,
 *  styling or an outside document, never text a reader should see. */
const DROP_WITH_CONTENT = new Set([
  'applet',
  'audio',
  'base',
  'button',
  'canvas',
  'embed',
  'form',
  'frame',
  'frameset',
  'head',
  'iframe',
  'input',
  'link',
  'math',
  'meta',
  'noembed',
  'noframes',
  'noscript',
  'object',
  'option',
  'script',
  'select',
  'style',
  'svg',
  'template',
  'textarea',
  'title',
  'video',
  'xmp',
]);

/** Attributes that may stay on any allowed tag. */
const ALLOWED_ATTRS = new Set(['class', 'dir', 'lang', 'title']);

/** A link target is kept only when it is an ordinary address: http(s), mailto,
 *  or a path / fragment on this site. Everything else (javascript:, data:, a
 *  protocol-relative //host) is dropped. Control characters and spaces are
 *  ignored first, the way a browser ignores them, so `java\tscript:` is caught. */
export function isSafeHref(href: string): boolean {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
  const v = href.replace(/[\u0000- \u007f-\u009f]/g, '');
  if (v.startsWith('//')) return false;
  if (/^(https?:|mailto:)/i.test(v)) return true;
  // No scheme at all: a relative path, a query, or a fragment.
  return !/^[a-z][a-z0-9+.-]*:/i.test(v);
}

/** A picture source is kept only when it is a bitmap embedded in the text
 *  itself, or an https address. Never an SVG data URI, never another scheme. */
export function isSafeImageSrc(src: string): boolean {
  const v = src.trim();
  if (/^data:image\/(png|gif|jpe?g|webp);base64,[a-z0-9+/=\s]+$/i.test(v)) return true;
  return /^https:\/\/[^\s]+$/i.test(v);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanAttributes(el: Element): void {
  const tag = el.tagName.toLowerCase();
  for (const attr of [...el.attributes]) {
    const name = attr.name.toLowerCase();
    if (ALLOWED_ATTRS.has(name)) continue;
    if (tag === 'a' && name === 'href' && isSafeHref(attr.value)) continue;
    if (tag === 'img') {
      if (name === 'src' && isSafeImageSrc(attr.value)) continue;
      if (name === 'alt') continue;
      if ((name === 'width' || name === 'height') && /^\d{1,4}$/.test(attr.value)) continue;
    }
    if ((tag === 'td' || tag === 'th') && (name === 'colspan' || name === 'rowspan')) {
      if (/^\d{1,3}$/.test(attr.value)) continue;
    }
    el.removeAttribute(attr.name);
  }
  if (tag === 'a' && el.hasAttribute('href')) {
    // A link out of the app opens in a new tab and tells the other site nothing.
    el.setAttribute('target', '_blank');
    el.setAttribute('rel', 'noopener noreferrer nofollow');
  }
}

/** Walk `parent`'s children, cleaning in place. Children are visited from a
 *  snapshot because the walk removes and unwraps nodes as it goes. */
function cleanChildren(parent: Node): void {
  for (const node of [...parent.childNodes]) {
    // 1 = element, 3 = text. Comments, processing instructions and anything
    // else are removed.
    if (node.nodeType === 3) continue;
    if (node.nodeType !== 1) {
      parent.removeChild(node);
      continue;
    }
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (DROP_WITH_CONTENT.has(tag)) {
      parent.removeChild(el);
      continue;
    }
    cleanChildren(el);
    if (!ALLOWED_TAGS.has(tag)) {
      // Unknown tag: keep what is inside it, drop the tag itself.
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
      continue;
    }
    cleanAttributes(el);
    // A picture left with nothing to show is removed rather than drawn broken.
    if (tag === 'img' && !el.hasAttribute('src')) parent.removeChild(el);
  }
}

/**
 * Return `html` with only safe formatting left in it. Safe to assign to
 * `innerHTML`. Never throws; an input that is not a string becomes ''.
 */
export function sanitizeHtml(html: string | null | undefined): string {
  if (typeof html !== 'string' || html === '') return '';
  // Plain text is the common case and needs no parse.
  if (!/[<&]/.test(html)) return html;
  if (typeof DOMParser === 'undefined') return escapeHtml(html);
  // A parsed document is inert: nothing in it loads or runs while we clean it.
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  cleanChildren(doc.body);
  return doc.body.innerHTML;
}
