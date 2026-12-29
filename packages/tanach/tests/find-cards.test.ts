import { describe, expect, it } from 'vitest';
import { ARCHAEOLOGY_CATALOG } from '../src/lib/archaeology';
import { FIND_CARDS, findCard, findThumb } from '../src/lib/findCards';
import { findVoiceBreaches } from '../src/lib/voice';

describe('how a find is shown in a list', () => {
  it('every find has a card, and no card is left over', () => {
    const ids = ARCHAEOLOGY_CATALOG.map((find) => find.id).sort();
    expect(Object.keys(FIND_CARDS).sort()).toEqual(ids);
  });

  it('titles are short and lines fit two rows of a narrow list', () => {
    for (const [id, card] of Object.entries(FIND_CARDS)) {
      for (const title of [card.titleEn, card.titleHe]) {
        expect(title.trim().length, `${id}: ${title}`).toBeGreaterThan(2);
        expect(title.length, `${id}: ${title}`).toBeLessThanOrEqual(30);
      }
      for (const line of [card.lineEn, card.lineHe]) {
        expect(line.trim().length, `${id}: ${line}`).toBeGreaterThan(20);
        expect(line.length, `${id}: ${line}`).toBeLessThanOrEqual(92);
      }
    }
  });

  it('titles use everyday words, not the trade ones', () => {
    for (const [id, card] of Object.entries(FIND_CARDS)) {
      expect(card.titleEn, id).not.toMatch(
        /\b(?:bulla|bullae|ostrac(?:on|a)|stel(?:e|a)|monolith|epigraph\w*)\b/i,
      );
      expect(`${card.titleEn} ${card.lineEn}`, id).not.toMatch(/\b(?:YHWH|Yahweh)\b/);
    }
  });

  it('cards follow the site voice', () => {
    for (const [id, card] of Object.entries(FIND_CARDS)) {
      for (const text of [card.titleEn, card.lineEn, card.titleHe, card.lineHe]) {
        expect(findVoiceBreaches(text), `${id}: ${text}`).toEqual([]);
      }
    }
  });

  it("gives the card in the reader's language, English for the others", () => {
    const seal = ARCHAEOLOGY_CATALOG.find((find) => find.id === 'hezekiah-bulla');
    expect(seal).toBeDefined();
    if (!seal) return;
    expect(findCard(seal, 'en').title).toBe("Hezekiah's seal");
    expect(findCard(seal, 'he').title).toBe('חותם חזקיהו');
    expect(findCard(seal, 'fr').title).toBe("Hezekiah's seal");
  });

  it('falls back to the formal name for a find without a card', () => {
    const made = { ...ARCHAEOLOGY_CATALOG[0], id: 'not-in-the-list' };
    expect(findCard(made, 'en')).toEqual({ title: made.nameEn, line: '' });
  });

  it('asks Wikimedia for a small photo, and has none when the find has none', () => {
    const seal = ARCHAEOLOGY_CATALOG.find((find) => find.imageUrl?.includes('/960px-'));
    expect(seal).toBeDefined();
    if (!seal) return;
    expect(findThumb(seal)).toContain('/120px-');
    expect(findThumb(seal, 250)).toContain('/250px-');
    // Some entries link the file itself, not a rendering of it.
    const whole = ARCHAEOLOGY_CATALOG.find(
      (find) => find.imageUrl && !find.imageUrl.includes('/thumb/'),
    );
    expect(whole).toBeDefined();
    if (whole)
      expect(findThumb(whole)).toMatch(
        /\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/[^/]+\/120px-[^/]+$/,
      );
    const none = ARCHAEOLOGY_CATALOG.find((find) => !find.imageUrl);
    expect(none).toBeDefined();
    if (none) expect(findThumb(none)).toBeNull();
  });
});
