import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readingPosition, type Shiur } from '../src/client/shiur-demo/model';
import { reviewDemoResult } from '../src/worker/shiur-demo-exclusions';

const shiur: Shiur = JSON.parse(
  readFileSync(new URL('../demo/public/data/shiur.json', import.meta.url), 'utf8'),
);
describe('persistent shiur position', () => {
  it('keeps context in gaps and before first cue, recomputes on backwards seek', () => {
    expect(readingPosition(shiur.clauses, 0).clause?.candidate?.ref).toBe('Berakhot 32b:30');
    expect(readingPosition(shiur.clauses, 610).held).toBe(true);
    expect(readingPosition(shiur.clauses, 610).clause?.candidate).toBeTruthy();
    expect(readingPosition(shiur.clauses, 900).clause?.candidate?.ref).toBe('Berakhot 33a:9');
    expect(readingPosition(shiur.clauses, 25.5).clause?.candidate?.ref).toBe('Berakhot 32b:30');
  });
  it('rejects only the reviewed false parallel prose without rewriting cache or valid citation', () => {
    const original = {
      parsed: {
        prose:
          "The daf's kal vahomer about the mortal king versus the King of Kings echoes the same rhetorical formula found in רבי חנינא בן דוסא's (Rabbi Ḥanina ben Dosa's) words before his executioners.",
        parallels: [{ ref: 'Berakhot 28b:9' }],
      },
    };
    const result = reviewDemoResult('aggadata.parallels', original);
    expect((result.parsed as typeof original.parsed).prose).toBe('');
    expect((result.parsed as typeof original.parsed).parallels).toEqual(original.parsed.parallels);
    expect(original.parsed.prose).toContain('executioners');
  });
});
