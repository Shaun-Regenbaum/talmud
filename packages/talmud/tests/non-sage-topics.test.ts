import { describe, expect, it } from 'vitest';
import { isNonSageTopic } from '../src/lib/nonSageTopics';
import { rabbiCandidates, resolveRabbiSlug } from '../src/worker/rabbi-graph';
import { resolveRabbiByHe, resolveRabbiByName } from '../src/worker/rabbi-places';

describe('isNonSageTopic', () => {
  it('flags liturgy, kabbalah concepts, and biblical name-colliders', () => {
    expect(isNonSageTopic('hallel', 'הַלֵּל')).toBe(true);
    expect(isNonSageTopic('partzuf', 'פַּרְצוּף (קבלה)')).toBe(true);
    expect(isNonSageTopic('mordekhai', 'מרדכי')).toBe(true);
    expect(isNonSageTopic('hillel', 'הלל')).toBe(false);
    expect(isNonSageTopic('rava', 'רבא')).toBe(false);
  });
});

describe('resolver excludes non-sage topics', () => {
  it('does not offer the Ami–Asi pair as an individual sage', () => {
    expect(isNonSageTopic('rabbi-ami-and-rabbi-asi')).toBe(true);
    expect(resolveRabbiByHe('רבי אמי ורבי אסי')).toBeNull();
    expect(resolveRabbiByName('Rabbi Ami and Rabbi Asi')).toBeNull();
    expect(rabbiCandidates('Rabbi Ami')).not.toContain('rabbi-ami-and-rabbi-asi');
    expect(rabbiCandidates('Rabbi Ami and Rabbi Asi', 'רבי אמי ורבי אסי')).toEqual([]);
    expect(rabbiCandidates('Rabbi Ami', 'רבי אמי')).toContain('rabbi-ami');
    expect(rabbiCandidates('Rabbi Assi', 'רבי אסי')).toContain('rabbi-assi');
  });
  it('bare Hillel is UNIQUE again — the liturgical Hallel no longer makes it a fake homonym', () => {
    const cands = rabbiCandidates('Hillel', 'הלל');
    expect(cands).toEqual(['hillel']);
    expect(resolveRabbiSlug('Hillel', 'הלל')).toEqual({ slug: 'hillel', basis: 'unique' });
  });

  it('a non-sage topic never resolves from a daf name', () => {
    // DELIBERATE: names reach the resolver only after the AI asserted them as
    // a PERSON, and a person written הלל is Hillel — the transliteration
    // "Hallel" identifies with the sage, not with the (excluded) liturgy topic.
    expect(rabbiCandidates('Hallel', 'הַלֵּל')).toEqual(['hillel']);
    expect(rabbiCandidates('Partzuf')).toEqual([]);
  });
});
