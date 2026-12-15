import { sanitizeHtml } from '@corpus/core/text/sanitizeHtml';

/** Sefaria's relative citations belong to Sefaria, not to this reader's origin. */
export function yerushalmiHtml(source: string): string {
  const safe = sanitizeHtml(source);
  const template = document.createElement('template');
  template.innerHTML = safe;
  for (const link of template.content.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href');
    if (!href) continue;
    let url: URL;
    try {
      url = new URL(href, 'https://www.sefaria.org/');
    } catch {
      link.removeAttribute('href');
      continue;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      link.removeAttribute('href');
      continue;
    }
    link.setAttribute('href', url.href);
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
  }
  return template.innerHTML;
}
