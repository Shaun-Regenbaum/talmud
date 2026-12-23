/**
 * Ensure the opening word of a masechet carries the `.gdropcap` class so it
 * renders as a centered block incipit (styled in daf-render/styles.css).
 *
 * HebrewBooks source markup is inconsistent — most masechetot wrap the
 * opening word in `<span class="gdropcap">`, but some (Shabbat, Kiddushin,
 * Yevamot, etc.) do not. When gdropcap is already present we leave the
 * document untouched; otherwise we tag the first `.daf-word` span.
 *
 * Call site is gated on the first page of the masechet (Bavli 2a, Yerushalmi 1a).
 */
export function ensureMasechetIncipit(html: string): string {
  if (!html || typeof document === 'undefined') return html;

  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  if (doc.body.querySelector('.gdropcap')) return html;

  // The Yerushalmi opens with a "משנה:" label before the first word; the
  // incipit is the word after it.
  const firstWord = [...doc.body.querySelectorAll('.daf-word')].find(
    (w) => !/^משנה:?$/.test((w.textContent ?? '').trim()),
  );
  if (!firstWord) return html;

  firstWord.classList.add('gdropcap');
  return doc.body.innerHTML;
}
