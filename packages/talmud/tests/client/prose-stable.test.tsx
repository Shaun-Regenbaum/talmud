// @vitest-environment jsdom
import { render } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadDafView } from '../../src/client/dafViewStore';
import { Hebraized } from '../../src/client/Hebraized';
import { HebraizedWithRabbis } from '../../src/client/rabbiLinks';

// The promise to the reader: a paragraph is worded once, before it is drawn.
// Its page's names arrive in the same response as the page's notes, nothing
// else is asked for, and a list that grows later changes only new paragraphs.

const requests: string[] = [];
function serve(pieces: Record<string, unknown>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      requests.push(String(url));
      return new Response(JSON.stringify({ complete: false, pieces }), {
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
}
const rabbis = (...names: [string, string][]) => ({
  rabbi: {
    producerId: 'rabbi',
    kind: 'mark',
    label: 'rabbi',
    parsed: { instances: names.map(([name, nameHe]) => ({ fields: { name, nameHe } })) },
  },
});

afterEach(() => {
  vi.unstubAllGlobals();
  requests.length = 0;
});

describe('prose on screen', () => {
  it('is final on the first draw and asks the server for nothing', async () => {
    serve(rabbis(['Rav Achai', 'רב אחאי']));
    await loadDafView('Berakhot', '2a', 'en');
    const text = "Rav Achai rules, via a verbal analogy (גזירה שווה), as Rav Achai's court did.";
    const { container } = render(() => (
      <>
        <p>
          <Hebraized text={text} />
        </p>
        <p>
          <HebraizedWithRabbis text={text} />
        </p>
      </>
    ));
    const [plain, linked] = [...container.querySelectorAll('p')].map((p) => p.textContent);
    expect(plain).toBe(
      "רב אחאי (Rav Achai) rules, via a גזירה שווה (verbal analogy), as רב אחאי's court did.",
    );
    expect(linked).toBe(plain);
    await new Promise((r) => setTimeout(r, 60));
    flush();
    expect(container.querySelector('p')?.textContent).toBe(plain);
    expect(requests).toEqual(['/api/daf-view/Berakhot/2a?lang=en']);
  });

  it('keeps its words when the page’s list grows, even if its card is drawn again', async () => {
    serve(rabbis(['Rava', 'רבא']));
    await loadDafView('Berakhot', '3a', 'en');
    const early = 'Rava asks and Rav Ashi answers.';
    const draw = (text: string) => render(() => <Hebraized text={text} />).container;
    const first = draw(early);
    expect(first.textContent).toBe('רבא (Rava) asks and Rav Ashi answers.');

    serve(rabbis(['Rava', 'רבא'], ['Rav Ashi', 'רב אשי']));
    await loadDafView('Berakhot', '3a', 'en');
    flush();
    expect(first.textContent).toBe('רבא (Rava) asks and Rav Ashi answers.');
    expect(draw(early).textContent).toBe(first.textContent);
    // A paragraph not drawn before uses everything known now.
    expect(draw('Later Rav Ashi agrees.').textContent).toBe('Later רב אשי (Rav Ashi) agrees.');
  });

  it('does not borrow the last page’s names while a new page loads', async () => {
    serve(rabbis(['Rav Ashi', 'רב אשי']));
    await loadDafView('Kiddushin', '13b', 'en');
    const draw = () => render(() => <Hebraized text="Rav Ashi agrees." />).container.textContent;
    expect(draw()).toBe('רב אשי (Rav Ashi) agrees.');

    serve(rabbis(['Rav Ashi', 'רב אשי']));
    const loading = loadDafView('Niddah', '36a', 'en');
    const early = draw();
    expect(early).toBe('Rav Ashi agrees.');
    await loading;
    flush();
    // Drawn before the page arrived, so it keeps those words on this page.
    expect(draw()).toBe(early);
  });

  it('follows its own text', async () => {
    const [text, setText] = createSignal('Rashi explains.');
    const { container } = render(() => <Hebraized text={text()} />);
    expect(container.textContent).toBe('רש״י (Rashi) explains.');
    setText('Tosafot asks.');
    flush();
    expect(container.textContent).toBe('תוספות (Tosafot) asks.');
  });
});
