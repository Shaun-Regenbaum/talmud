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
let dvarReply: unknown;
const settle = async () => {
  await new Promise((done) => setTimeout(done, 0));
  flush();
};

beforeEach(() => {
  // jsdom has no layout, so it has no scrolling either.
  Element.prototype.scrollIntoView = vi.fn<Element['scrollIntoView']>();
  requests = [];
  dvarReply = null;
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
      if (url.startsWith('/api/dvar/') && dvarReply) return Response.json(dvarReply);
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

const shemot = PARSHIYOT.find((p) => p.section === 'Shemot')!;
const row = (kind: string) => document.querySelector(`.dvar-card[data-kind="${kind}"]`)!;

it('lists the divrei Torah closed, and opens the whole essay in place', async () => {
  dispose = render(() => <DvarDrawer parsha={shemot} lang="en" />, document.body);
  await settle();
  const kinds = [...document.querySelectorAll<HTMLElement>('.dvar-card')].map(
    (c) => c.dataset.kind,
  );
  expect(kinds).toEqual(['modern', 'plain', 'chassidic']);
  const essay = row('modern');
  const title = essay.querySelector<HTMLElement>('.dvar-row')!;
  expect(title.textContent).toContain(shemot.essay.title);
  expect(title.getAttribute('aria-expanded')).toBe('false');
  // Nothing but the title until the reader asks, and nothing fetched for it.
  expect(essay.textContent).not.toContain('One.');
  expect(requests.some((url) => url.startsWith('/api/essay/'))).toBe(false);

  title.click();
  await settle();
  expect(title.getAttribute('aria-expanded')).toBe('true');
  expect(essay.textContent).toContain('The last line.');
  expect(essay.textContent).toContain('CC BY-NC');

  essay.querySelector<HTMLElement>('.dvar-actions button')?.click();
  await settle();
  expect(essay.textContent).not.toContain('The last line.');
  title.click();
  await settle();
  expect(essay.textContent).toContain('The last line.');
  expect(requests.filter((url) => url.startsWith('/api/essay/'))).toHaveLength(1);
});

it('names a written dvar in the list, and opens it to the question and the short version', async () => {
  dvarReply = {
    parsha: 'Shemot',
    kind: 'plain',
    teacherEn: 'Kli Yakar',
    teacherHe: 'כלי יקר',
    sourceRef: 'Kli Yakar on Exodus 1:1:1',
    sourceHe: 'ואלה שמות',
    titleEn: 'As If They Just Arrived',
    titleHe: 'כאילו עכשיו הגיעו',
    questionEn: 'Why the present tense?',
    questionHe: 'מדוע לשון הווה?',
    shortEn: 'The short one.',
    shortHe: 'הקצר.',
    fullEn: 'The full one.',
    fullHe: 'המלא.',
  };
  dispose = render(() => <DvarDrawer parsha={shemot} lang="en" />, document.body);
  await settle();
  const plain = row('plain');
  const title = plain.querySelector<HTMLElement>('.dvar-row')!;
  expect(title.textContent).toContain('Kli Yakar');
  expect(title.textContent).toContain('As If They Just Arrived');
  expect(plain.textContent).not.toContain('Why the present tense?');
  title.click();
  await settle();
  expect(plain.textContent).toContain('Why the present tense?');
  expect(plain.textContent).toContain('The short one.');
  expect(plain.textContent).not.toContain('The full one.');
});

it('says so in the list when a dvar cannot be loaded, with a way to try again', async () => {
  dispose = render(() => <DvarDrawer parsha={shemot} lang="en" />, document.body);
  await settle();
  expect(row('plain').querySelector('.dvar-row')).toBeNull();
  const before = requests.length;
  row('plain').querySelector<HTMLElement>('button')!.click();
  await settle();
  expect(requests.length).toBe(before + 1);
});
