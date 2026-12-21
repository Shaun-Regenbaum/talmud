// @vitest-environment jsdom

import { dismissAiStatus } from '@corpus/ui/aiStatus';
import { render, waitFor } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../../src/client/i18n';
import { TranslationPopup } from '../../src/client/TranslationPopup';

const KEY_URL = 'https://openrouter.ai/settings/keys';

function popup(word: string) {
  return render(() => (
    <TranslationPopup
      word={word}
      tractate="Berakhot"
      page="2a"
      anchor={{ top: 200, left: 100, bottom: 220, right: 160 }}
      onClose={() => {}}
    />
  ));
}

afterEach(() => {
  setLang('en');
  dismissAiStatus();
  vi.unstubAllGlobals();
});

describe('translation popup errors', () => {
  it('does not show an upstream key URL that the server used to return', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: 'All translation models failed',
              attempts: [
                `deepseek-v4-flash: Key limit exceeded (weekly limit). Manage it using ${KEY_URL}`,
              ],
            }),
            { status: 502, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );
    const { container } = popup('פילפול');
    await waitFor(() => {
      expect(container.textContent).toContain(t('translation.unavailable'));
    });
    expect(container.textContent).not.toContain('openrouter.ai');
    expect(container.textContent).not.toContain('Key limit');
    expect(container.textContent).not.toContain('attempts');
  });

  it('shows the Hebrew catalog line for the same failure', async () => {
    setLang('he');
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: `Key limit exceeded ${KEY_URL}`,
              aiUnavailable: true,
              reason: 'key-limit',
            }),
            { status: 503, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );
    const { container } = popup('סברא');
    await waitFor(() => {
      expect(container.textContent).toContain('התרגום אינו זמין כרגע');
    });
    expect(container.textContent).not.toContain(KEY_URL);
  });

  it('still shows a translation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ translation: 'dialectic' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );
    const { container } = popup('פלפולא');
    await waitFor(() => {
      expect(container.textContent).toContain('dialectic');
    });
  });
});

describe('the language and shoresh line under a one-word translation', () => {
  function answer(info: unknown) {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(String(url));
        return Response.json(
          String(url).includes('/api/word-info') ? { info } : { translation: 'a gloss' },
        );
      }),
    );
    return urls;
  }

  it('shows the language and the shoresh', async () => {
    answer({ language: 'aramaic', origin: null, root: 'סבר' });
    const { container } = popup('מסתברא');
    await waitFor(() => {
      expect(container.querySelector('.translation-word-info')?.textContent).toBe(
        'Aramaic · root סבר',
      );
    });
  });

  it('shows where a borrowed word comes from', async () => {
    answer({
      language: null,
      origin: { language: 'greek', word: 'synedrion', meaning: 'council' },
      root: null,
    });
    const { container } = popup('סנהדרין');
    await waitFor(() => {
      expect(container.querySelector('.translation-word-info')?.textContent).toBe(
        'From Greek synedrion (council)',
      );
    });
  });

  it('is written in Hebrew for a Hebrew reader, without the English meaning', async () => {
    setLang('he');
    answer({
      language: null,
      origin: { language: 'persian', word: 'pairidaeza', meaning: 'enclosure' },
      root: null,
    });
    const { container } = popup('פרדס');
    await waitFor(() => {
      expect(container.querySelector('.translation-word-info')?.textContent).toBe(
        'מפרסית pairidaeza',
      );
    });
  });

  it('takes no room when there is nothing to say', async () => {
    answer({ language: null, origin: null, root: null });
    const { container } = popup('רבינא');
    await waitFor(() => {
      expect(container.textContent).toContain('a gloss');
      expect(container.querySelector('.translation-word-info')).toBeNull();
    });
  });

  it('shows the second word, not the first, when going between two saved words', async () => {
    const answers: Record<string, unknown> = {
      אזיל: { language: 'aramaic', origin: null, root: 'אזל' },
      הקדים: { language: 'hebrew', origin: null, root: 'קדם' },
      אכסניא: {
        language: null,
        origin: { language: 'greek', word: 'xenia', meaning: 'hospitality' },
        root: null,
      },
      דורון: {
        language: null,
        origin: { language: 'greek', word: 'doron', meaning: 'gift' },
        root: null,
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: { body: string }) =>
        Response.json(
          String(url).includes('/api/word-info')
            ? { info: answers[(JSON.parse(init.body) as { word: string }).word] }
            : { translation: 'a gloss' },
        ),
      ),
    );
    const [word, setWord] = createSignal('אזיל');
    const { container } = render(() => (
      <TranslationPopup
        word={word()}
        tractate="Berakhot"
        page="2a"
        anchor={{ top: 200, left: 100, bottom: 220, right: 160 }}
        onClose={() => {}}
      />
    ));
    const line = () => container.querySelector('.translation-word-info')?.textContent;
    const steps: [string, string][] = [
      ['אזיל', 'Aramaic · root אזל'],
      ['הקדים', 'Hebrew · root קדם'],
      // From here on every answer is already saved in the page.
      ['אזיל', 'Aramaic · root אזל'],
      ['הקדים', 'Hebrew · root קדם'],
      ['אכסניא', 'From Greek xenia (hospitality)'],
      ['דורון', 'From Greek doron (gift)'],
      ['אכסניא', 'From Greek xenia (hospitality)'],
      ['אזיל', 'Aramaic · root אזל'],
    ];
    for (const [next, shown] of steps) {
      setWord(next);
      await waitFor(() => {
        expect(line()).toBe(shown);
      });
    }
  });

  it('is not asked for a phrase or an abbreviation', async () => {
    const urls = answer({ language: 'aramaic', origin: null, root: 'אמר' });
    const phrase = popup('אמר ליה רבא');
    await waitFor(() => {
      expect(phrase.container.textContent).toContain('a gloss');
    });
    const short = popup('קמ"ל דלא');
    await waitFor(() => {
      expect(short.container.textContent).toContain('a gloss');
    });
    expect(urls.some((u) => u.includes('/api/word-info'))).toBe(false);
  });
});
