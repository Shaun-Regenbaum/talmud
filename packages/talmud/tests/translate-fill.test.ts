import { describe, expect, it } from 'vitest';
import {
  applyProse,
  chunkByChars,
  collectProse,
  type FillPorts,
  fillDaf,
  isStandIn,
  langKey,
  matchFillInstances,
  type NoteRef,
  nextCursor,
  type StoredNote,
  translateFillTick,
  translatePrompt,
} from '../src/worker/translate-fill';

it('matches the opening section of Berakhot 2a across its published English and French titles', async () => {
  const english = [
    {
      startSegIdx: 0,
      endSegIdx: 4,
      fields: {
        excerpt: 'מֵאֵימָתַי קוֹרִין אֶת שְׁמַע בָּעֲרָבִין?',
        title: 'Opening Mishnah: Time for Evening Shema',
      },
    },
    {
      startSegIdx: 5,
      endSegIdx: 7,
      fields: {
        excerpt: 'גְּמָ׳ תַּנָּא הֵיכָא קָאֵי דְּקָתָנֵי ״מֵאֵימָתַי״?',
        title: "Gemara's First Question: Why Begin with Evening?",
      },
    },
  ];
  const french = [
    {
      startSegIdx: 0,
      endSegIdx: 4,
      fields: {
        excerpt: 'מֵאֵימָתַי קוֹרִין אֶת שְׁמַע בָּעֲרָבִין?',
        title: "Michna d'ouverture : les temps pour le Shema du soir",
      },
    },
    {
      startSegIdx: 5,
      endSegIdx: 8,
      fields: {
        excerpt: 'גְּמָ׳ תַּנָּא הֵיכָא קָאֵי דְּקָתָנֵי ״מֵאֵימָתַי״?',
        title: 'Question de la Guemara : pourquoi commencer par le Shema du soir ?',
      },
    },
  ];
  const matches = await matchFillInstances(english, french);
  expect(matches.get('opening_mishnah_time_for_evening_shema')).toBe(
    'michna_d_ouverture_les_temps_pour_le_shema_du_soir',
  );
  expect((await matchFillInstances(english.slice(0, 1), french.slice(1))).size).toBe(0);
});

describe('langKey', () => {
  it('puts the language right after the version, like keyForMark/keyForEnrichment', () => {
    expect(langKey('mark:argument:7:berakhot:2a', 'fr')).toBe('mark:argument:7:fr:berakhot:2a');
    expect(langKey('enrich:rabbi.synthesis:12:rav-huna:berakhot:2a', 'he')).toBe(
      'enrich:rabbi.synthesis:12:he:rav-huna:berakhot:2a',
    );
  });
  it('refuses a key that already has a language', () => {
    expect(langKey('mark:argument:7:he:berakhot:2a', 'fr')).toBeNull();
    expect(langKey('not-a-note', 'fr')).toBeNull();
  });
});

describe('collectProse / applyProse', () => {
  const note = {
    synthesis: 'Rava rules leniently.',
    ref: 'Berakhot 2a:3',
    excerpt: 'אמר רבא',
    generation: 'amora-bavel-4',
    startSegIdx: 3,
    items: [{ title: 'The four guardians', hebrew: 'ארבעה שומרים', kind: 'legal-concept' }],
    heOnly: 'רבא',
  };
  it('takes only readable English, never ids, refs, enums, numbers or Hebrew', () => {
    expect(collectProse(note, 'enrichment').map((s) => s.text)).toEqual([
      'Rava rules leniently.',
      'The four guardians',
    ]);
  });
  it('leaves rabbi names in marks alone (they are lookup keys)', () => {
    const mark = {
      instances: [{ excerpt: 'רבא', fields: { name: 'Rava', note: 'Head of Mahoza.' } }],
    };
    expect(collectProse(mark, 'mark').map((s) => s.text)).toEqual(['Head of Mahoza.']);
  });
  it('never translates references or lookup labels (seen live: verseRef became "Exode 25:8")', () => {
    const mark = {
      instances: [
        {
          fields: {
            verseRef: 'Exodus 25:8',
            sourceRef: 'Rashi on Temurah 31b:1',
            voice: 'Mishnah',
            rabbiNames: ['Rabbi Abbahu'],
            work: 'Rashi',
            summary: 'Rabbi Abbahu cites this verse.',
          },
        },
      ],
    };
    expect(collectProse(mark, 'mark').map((s) => s.text)).toEqual([
      'Rabbi Abbahu cites this verse.',
    ]);
  });
  it('puts translations back without touching anything else', () => {
    const slots = collectProse(note, 'enrichment');
    const out = applyProse(note, slots, [
      'Rava est indulgent.',
      'Les quatre gardiens',
    ]) as typeof note;
    expect(out.synthesis).toBe('Rava est indulgent.');
    expect(out.items[0].title).toBe('Les quatre gardiens');
    expect(out.ref).toBe(note.ref);
    expect(out.startSegIdx).toBe(3);
    expect(note.synthesis).toBe('Rava rules leniently.'); // the source is not mutated
  });
});

describe('chunkByChars', () => {
  it('keeps order and splits on the size limit', () => {
    expect(chunkByChars(['aaaa', 'bb', 'cccc', 'd'], 6)).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });
});

describe('translatePrompt', () => {
  it('tells the Hebrew translator not to rebuild quotations it only has in English', () => {
    expect(translatePrompt('he', 'X')).toMatch(/do not try to rebuild its original wording/);
    expect(translatePrompt('fr', 'X')).not.toMatch(/rebuild its original wording/);
  });
});

// ---------------------------------------------------------------------------

function fakePorts(opts: {
  notes: NoteRef[];
  store: Map<string, StoredNote>;
  fail?: boolean;
  usd?: number;
}): FillPorts & { calls: number } {
  const ports = {
    calls: 0,
    listNotes: async () => opts.notes,
    readSource: async (ref: NoteRef) => opts.store.get(ref.key) ?? null,
    exists: async (key: string) => opts.store.has(key),
    write: async (key: string, v: StoredNote) => {
      opts.store.set(key, v);
    },
    translate: async (_lang: 'fr' | 'he', items: string[]) => {
      ports.calls += 1;
      return opts.fail
        ? { items: null, usd: opts.usd ?? 0.001, model: 'm' }
        : { items: items.map((s) => `T(${s})`), usd: opts.usd ?? 0.001, model: 'm' };
    },
  };
  return ports;
}

const A: NoteRef = {
  key: 'enrich:a.synthesis:1:x:berakhot:2a',
  producerId: 'a.synthesis',
  kind: 'enrichment',
};
const B: NoteRef = {
  key: 'enrich:b.synthesis:1:x:berakhot:2a',
  producerId: 'b.synthesis',
  kind: 'enrichment',
};

describe('fillDaf', () => {
  it('fills only empty spots, and never touches a note that exists', async () => {
    const store = new Map<string, StoredNote>([
      [A.key, { parsed: { synthesis: 'Alpha.' } }],
      [B.key, { parsed: { synthesis: 'Beta.' } }],
      ['enrich:b.synthesis:1:fr:x:berakhot:2a', { parsed: { synthesis: 'Écrit à la main.' } }],
    ]);
    const r = await fillDaf(fakePorts({ notes: [A, B], store }), 'Berakhot', '2a', 'fr', {
      opBudget: 900,
      spendLeftUsd: 1,
    });
    expect(r.written).toBe(1);
    expect(r.skippedExisting).toBe(1);
    expect(store.get('enrich:a.synthesis:1:fr:x:berakhot:2a')?.parsed).toEqual({
      synthesis: 'T(Alpha.)',
    });
    expect(store.get('enrich:b.synthesis:1:fr:x:berakhot:2a')?.parsed).toEqual({
      synthesis: 'Écrit à la main.',
    });
  });

  it('French is final, Hebrew is a stand-in', async () => {
    const store = new Map<string, StoredNote>([[A.key, { parsed: { synthesis: 'Alpha.' } }]]);
    const ports = fakePorts({ notes: [A], store });
    await fillDaf(ports, 'Berakhot', '2a', 'fr', { opBudget: 900, spendLeftUsd: 1 });
    await fillDaf(ports, 'Berakhot', '2a', 'he', { opBudget: 900, spendLeftUsd: 1 });
    expect(isStandIn(store.get('enrich:a.synthesis:1:fr:x:berakhot:2a'))).toBe(false);
    expect(isStandIn(store.get('enrich:a.synthesis:1:he:x:berakhot:2a'))).toBe(true);
    expect(store.get('enrich:a.synthesis:1:he:x:berakhot:2a')?.provenance).toMatchObject({
      translatedFrom: A.key,
      lang: 'he',
    });
  });

  it('writes nothing when the model does not return a usable list', async () => {
    const store = new Map<string, StoredNote>([[A.key, { parsed: { synthesis: 'Alpha.' } }]]);
    const r = await fillDaf(fakePorts({ notes: [A], store, fail: true }), 'Berakhot', '2a', 'fr', {
      opBudget: 900,
      spendLeftUsd: 1,
    });
    expect(r.written).toBe(0);
    expect(r.failed).toBe(1);
    expect(store.size).toBe(1);
  });

  it('stops and says where to resume when the operation budget runs out', async () => {
    const notes = Array.from({ length: 40 }, (_, i) => ({
      ...A,
      key: `enrich:a.synthesis:1:n${i}:berakhot:2a`,
    }));
    const store = new Map<string, StoredNote>(
      notes.map((n) => [n.key, { parsed: { synthesis: 'x y' } }]),
    );
    const r = await fillDaf(fakePorts({ notes, store }), 'Berakhot', '2a', 'fr', {
      opBudget: 100,
      spendLeftUsd: 1,
    });
    expect(r.resumeAt).not.toBeNull();
    expect(r.written).toBe(r.resumeAt);
  });
});

describe('translateFillTick', () => {
  const memKV = () => {
    const m = new Map<string, string>();
    return {
      m,
      get: async (k: string) => m.get(k) ?? null,
      put: async (k: string, v: string) => void m.set(k, v),
    };
  };

  it('walks French, Hebrew, Spanish, Russian and Italian for each amud and saves its place', async () => {
    expect(nextCursor({ idx: 4, lang: 'fr', startAt: 9 })).toEqual({
      idx: 4,
      lang: 'he',
      startAt: 0,
    });
    expect(nextCursor({ idx: 4, lang: 'he', startAt: 0 })).toEqual({
      idx: 4,
      lang: 'es',
      startAt: 0,
    });
    expect(nextCursor({ idx: 4, lang: 'es', startAt: 0 })).toEqual({
      idx: 4,
      lang: 'ru',
      startAt: 0,
    });
    expect(nextCursor({ idx: 4, lang: 'ru', startAt: 0 })).toEqual({
      idx: 4,
      lang: 'it',
      startAt: 0,
    });
    expect(nextCursor({ idx: 4, lang: 'it', startAt: 0 })).toEqual({
      idx: 5,
      lang: 'fr',
      startAt: 0,
    });
    const kv = memKV();
    const store = new Map<string, StoredNote>([[A.key, { parsed: { synthesis: 'Alpha.' } }]]);
    const s = await translateFillTick(
      fakePorts({ notes: [A], store }),
      kv,
      [
        ['Berakhot', '2a'],
        ['Berakhot', '2b'],
      ],
      { nightCapUsd: 10, now: new Date('2026-12-02T05:00:00Z') },
    );
    expect(s.ran).toBe(true);
    expect(JSON.parse(kv.m.get('translate-fill:v3:cursor') ?? '{}')).toMatchObject({ idx: 2 });
    expect(store.has('enrich:a.synthesis:1:fr:x:berakhot:2a')).toBe(true);
    expect(store.has('enrich:a.synthesis:1:es:x:berakhot:2a')).toBe(true);
    expect(store.has('enrich:a.synthesis:1:ru:x:berakhot:2a')).toBe(true);
    expect(store.has('enrich:a.synthesis:1:it:x:berakhot:2a')).toBe(true);
    expect(store.has('enrich:a.synthesis:1:he:x:berakhot:2a')).toBe(true);
  });

  it('does nothing once the night cap is spent', async () => {
    const kv = memKV();
    kv.m.set('translate-fill:v1:spend:2026-12-02', '10');
    const s = await translateFillTick(
      fakePorts({ notes: [A], store: new Map() }),
      kv,
      [['Berakhot', '2a']],
      { nightCapUsd: 10, now: new Date('2026-12-02T05:00:00Z') },
    );
    expect(s.ran).toBe(false);
    expect(s.reason).toBe('night cap reached');
  });

  it('stops within a tick when the cap is reached and records the spend', async () => {
    const kv = memKV();
    const store = new Map<string, StoredNote>([[A.key, { parsed: { synthesis: 'Alpha.' } }]]);
    const s = await translateFillTick(
      fakePorts({ notes: [A], store, usd: 0.6 }),
      kv,
      [
        ['Berakhot', '2a'],
        ['Berakhot', '2b'],
        ['Berakhot', '3a'],
      ],
      { nightCapUsd: 1, now: new Date('2026-12-02T05:00:00Z') },
    );
    expect(s.usd).toBeGreaterThanOrEqual(1);
    expect(s.usd).toBeLessThan(2);
    expect(Number(kv.m.get('translate-fill:v1:spend:2026-12-02'))).toBe(s.usd);
  });
});
