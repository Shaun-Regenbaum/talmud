import { render } from '@solidjs/web';
import { flush } from 'solid-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DvarDrawer } from '../src/client/DvarDrawer';
import { ParshaDrawer } from '../src/client/ParshaDrawer';
import type { ParshaStudy } from '../src/lib/parsha';
import { PARSHIYOT } from '../src/lib/parshiyot';

const study = {
  name: 'Shemot',
  heName: 'שמות',
  ref: 'Exodus 1:1-6:1',
  book: 'Exodus',
  startChapter: 1,
  titleEn: 'From Bondage to the Bush',
  titleHe: 'משעבוד לסנה',
  overviewEn: 'The portion opens with names.',
  overviewHe: 'הפרשה פותחת בשמות.',
  composition: {},
  map: null,
  flow: [],
  landmarks: [],
  terms: [],
} as unknown as ParshaStudy;

let dispose: (() => void) | undefined;
let requests: string[];
const settle = async () => {
  await new Promise((done) => setTimeout(done, 0));
  flush();
};

beforeEach(() => {
  requests = [];
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      requests.push(url);
      if (url.startsWith('/api/essay/')) {
        const paragraphs = ['One. '.repeat(120), 'The last line.'];
        return Response.json({ parsha: 'Shemot', licence: 'CC-BY-NC', paragraphs, notes: [] });
      }
      if (url.startsWith('/api/haftarah/')) {
        return Response.json({ en: 'Jeremiah is sent, like Moses.', he: 'ירמיהו נשלח.' });
      }
      return new Response('{}', { status: 502 });
    }),
  );
});
afterEach(() => {
  dispose?.();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it('puts the map above the overview, and keeps the haftarah notes closed', async () => {
  dispose = render(
    () => (
      <ParshaDrawer
        study={study}
        lang="en"
        location="diaspora"
        haftarot={[
          { custom: 'ashkenazi', refs: ['Isaiah 27:6-28:13', 'Isaiah 29:22-23'] },
          { custom: 'sephardi', refs: ['Jeremiah 1:1-2:3'] },
        ]}
        onOpenText={() => {}}
        onFocusRange={() => {}}
        onOpenHaftarah={() => {}}
      />
    ),
    document.body,
  );
  await settle();
  const text = document.body.textContent ?? '';
  expect(text.indexOf('move by move')).toBeLessThan(text.indexOf('From Bondage'));
  expect(text.indexOf('From Bondage')).toBeLessThan(text.indexOf('Haftarah'));
  // The passages can be opened straight away. The notes are neither shown nor asked for.
  expect(document.querySelectorAll('.haftarah-refs button')).toHaveLength(3);
  expect(document.querySelector('.haftarah-refs')?.textContent).toBe('Isaiah 27:6–28:1329:22–23');
  expect(requests).toEqual([]);

  document.querySelectorAll<HTMLElement>('.haftarah-row [aria-expanded]')[1].click();
  await settle();
  expect(requests).toHaveLength(1);
  expect(requests[0]).toContain('/api/haftarah/1');
  expect(document.body.textContent).toContain('Jeremiah');
});

it('shows Rabbi Sacks first, and unfolds the whole essay in place', async () => {
  const shemot = PARSHIYOT.find((p) => p.section === 'Shemot')!;
  dispose = render(() => <DvarDrawer parsha={shemot} lang="en" />, document.body);
  await settle();
  const kinds = [...document.querySelectorAll<HTMLElement>('.dvar-card')].map(
    (c) => c.dataset.kind,
  );
  expect(kinds).toEqual(['modern', 'plain', 'chassidic']);
  const card = document.querySelector('.dvar-card[data-kind="modern"]')!;
  expect(card.textContent).not.toContain('The last line.');
  expect(card.textContent).toContain('CC BY-NC');
  card.querySelector<HTMLElement>('.dvar-actions button')?.click();
  await settle();
  expect(card.textContent).toContain('The last line.');
});
