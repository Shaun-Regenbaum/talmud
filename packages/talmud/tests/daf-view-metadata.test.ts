import { describe, expect, it } from 'vitest';
import { synthRunResult } from '../src/client/dafViewStore';
import { type DafViewPiece, dafViewResultFields } from '../src/worker/daf-view';

// Empty transport bodies only: these tests make no study-content claims.
describe('daf-view rendering metadata', () => {
  for (const kind of ['mark', 'enrichment'] as const) {
    it(`preserves ${kind} metadata through JSON and client reconstruction`, () => {
      const cached = {
        parsed: {},
        content: '{}',
        deps_resolved: {},
        anchors_resolved: {},
        stand_in: true,
        stale: true,
        refreshing: false,
      };
      const piece: DafViewPiece = {
        producerId: '',
        label: '',
        kind,
        ...dafViewResultFields(cached),
      };
      const result = synthRunResult(JSON.parse(JSON.stringify(piece)));
      expect(result).toMatchObject(cached);
      expect(result.cache_hit).toBe(true);
    });
  }

  it('does not claim a translated stand-in is actively refreshing', () => {
    const fields = dafViewResultFields({ parsed: {}, stand_in: true });
    const result = synthRunResult({ producerId: '', label: '', kind: 'enrichment', ...fields });
    expect(result.stand_in).toBe(true);
    expect(result.refreshing).toBeUndefined();
    expect(result.stale).toBeUndefined();
  });

  it('preserves an active refresh without turning it into a translated stand-in', () => {
    const fields = dafViewResultFields({ parsed: {}, stale: true, refreshing: true });
    const result = synthRunResult({ producerId: '', label: '', kind: 'enrichment', ...fields });
    expect(result.refreshing).toBe(true);
    expect(result.stale).toBe(true);
    expect(result.stand_in).toBeUndefined();
  });

  it('keeps older completed entries usable without inventing flags', () => {
    const fields = dafViewResultFields({ parsed: {} });
    const result = synthRunResult({ producerId: '', label: '', kind: 'mark', ...fields });
    expect(result.content).toBe('');
    expect(result.stand_in).toBeUndefined();
    expect(result.refreshing).toBeUndefined();
    expect(result.anchors_resolved).toBeUndefined();
  });
});
