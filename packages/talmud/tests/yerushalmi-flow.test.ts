import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import berakhotFlow from '../src/lib/data/yerushalmi-flow-berakhot.json';
import { iterAmudim } from '../src/lib/sefref/amudim';
import { vilnaPageNumber } from '../src/lib/yerushalmi-daf';
import {
  columnRoom,
  compareNoteAddress,
  type FlowNote,
  type FlowRoom,
  flowColumn,
  parseFlowPlan,
} from '../src/lib/yerushalmi-flow';
import { loadYerushalmiDaf, parseVilnaCatalog } from '../src/worker/yerushalmi-daf';
import { yerushalmiDisplayData, yerushalmiPageData } from '../src/worker/yerushalmi-source';

const Y = 'Jerusalem Talmud Berakhot';
const room: FlowRoom = { pageWords: 1000, share: 0.5, minWords: 40 };
const note = (address: string, owner: number, words: number): FlowNote => ({
  address,
  owner,
  words,
});

afterEach(() => vi.unstubAllGlobals());

describe('commentary runs over onto the next page', () => {
  it('fills a page and carries the rest, in order, with nothing lost or repeated', () => {
    // Room per column: 0.5 * (1000 - 200) = 400 words on each page.
    const notes = [
      note('1:1:1:1', 0, 300),
      note('1:1:1:2', 0, 300),
      note('1:1:1:3', 0, 300),
      note('1:1:2:1', 1, 100),
    ];
    const pages = flowColumn(notes, [200, 200, 200], room);
    expect(pages).toEqual([['1:1:1:1'], ['1:1:1:2'], ['1:1:1:3', '1:1:2:1']]);
    expect(pages.flat()).toEqual(notes.map((n) => n.address));
  });

  it('never shows a note before the page that owns it', () => {
    const pages = flowColumn(
      [note('1:1:1:1', 0, 10), note('1:1:2:1', 2, 10)],
      [100, 100, 100],
      room,
    );
    expect(pages).toEqual([['1:1:1:1'], [], ['1:1:2:1']]);
  });

  it('always shows one waiting note, even one longer than the room', () => {
    expect(flowColumn([note('1:1:1:1', 0, 5000)], [100, 100], room)[0]).toEqual(['1:1:1:1']);
  });

  it('shows everything still waiting on the last page', () => {
    const notes = [note('1:1:1:1', 0, 900), note('1:1:1:2', 0, 900), note('1:1:1:3', 0, 900)];
    expect(flowColumn(notes, [100], room)).toEqual([['1:1:1:1', '1:1:1:2', '1:1:1:3']]);
  });

  it('gives a page with less text more room for commentary', () => {
    expect(columnRoom(room, 100)).toBeGreaterThan(columnRoom(room, 600));
    expect(columnRoom(room, 5000)).toBe(room.minWords);
  });
});

describe('the saved plan for Berakhot', () => {
  const plan = parseFlowPlan(berakhotFlow);
  const labels = [...iterAmudim(Y)];

  it('covers every Vilna page of the tractate', () => {
    expect(
      Object.keys(plan.pages).sort((a, b) => vilnaPageNumber(a)! - vilnaPageNumber(b)!),
    ).toEqual(labels);
    expect(plan.titles).toEqual({ inner: 'Penei Moshe', outer: 'Sirilio' });
  });

  it('gives each column one run of notes per page, in order, never overlapping', () => {
    for (const side of ['inner', 'outer'] as const) {
      let last: string | null = null;
      for (const label of labels) {
        const range = plan.pages[label][side];
        if (!range) continue;
        expect(compareNoteAddress(range[0], range[1])).toBeLessThanOrEqual(0);
        if (last) expect(compareNoteAddress(last, range[0])).toBeLessThan(0);
        last = range[1];
      }
    }
  });

  it('shows no note more than two pages after the page that owns it', () => {
    for (const label of labels) {
      const back = vilnaPageNumber(label)! - vilnaPageNumber(plan.pages[label].from)!;
      expect(back).toBeGreaterThanOrEqual(0);
      expect(back).toBeLessThanOrEqual(2);
    }
  });
});

describe('page 1a in the reader', () => {
  // Unmodified Sefaria captures (see yerushalmi-daf.test.ts).
  const capture = (name: string) =>
    JSON.parse(
      readFileSync(new URL(`./fixtures/yerushalmi-daf/${name}.json`, import.meta.url), 'utf8'),
    );
  async function page1a() {
    vi.stubGlobal('fetch', async (url: string) => {
      const u = decodeURIComponent(String(url));
      const name = u.includes('Penei Moshe')
        ? 'penei-1a'
        : u.includes('Sirilio')
          ? 'sirilio-1a'
          : 'main-1a';
      return new Response(JSON.stringify(capture(name)), { status: 200 });
    });
    const page = await loadYerushalmiDaf(parseVilnaCatalog(capture('index')), '1a');
    vi.unstubAllGlobals();
    return page;
  }

  it('keeps Sirilio to the notes that fit, and leaves the rest for the next pages', async () => {
    const page = await page1a();
    const byPassage = yerushalmiPageData(page);
    const shown = await yerushalmiDisplayData(undefined, Y, page);
    expect(shown.mainText).toEqual(byPassage.mainText);
    // Sirilio on the first Mishnah runs to about 1,460 words; 1a shows notes 1-8.
    expect(shown.tosafot?.pieces?.length).toBe(8);
    expect((byPassage.tosafot?.pieces?.length ?? 0) > 8).toBe(true);
    expect(shown.tosafot?.pieceKeys).toEqual([
      '1:1',
      '1:2',
      '1:3',
      '1:4',
      '1:5',
      '1:6',
      '1:7',
      '1:8',
    ]);
    const words = (t: string | undefined) => (t ?? '').split(/\s+/).filter(Boolean).length;
    expect(words(shown.tosafot?.hebrew)).toBeLessThan(words(byPassage.tosafot?.hebrew) / 2);
  });
  it('keeps one column on its plan when the other commentary could not be read', async () => {
    const page = await page1a();
    const broken = {
      ...page,
      commentaries: page.commentaries.map((c) =>
        c.column === 'outer' ? { ...c, availability: 'unavailable' as const, fragments: [] } : c,
      ),
    };
    const shown = await yerushalmiDisplayData(undefined, Y, broken);
    const planned = await yerushalmiDisplayData(undefined, Y, page);
    expect(shown.rashi?.pieceKeys).toEqual(planned.rashi?.pieceKeys);
    expect(shown.tosafot).toBeUndefined();
  });
});
