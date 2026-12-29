import { describe, expect, it } from 'vitest';
import { ARCHAEOLOGY_CATALOG } from '../src/lib/archaeology';
import { findDetailPhoto, findForm, findListPhoto } from '../src/lib/findCards';
import { FIND_PHOTOS } from '../src/lib/findPhotos';

const byId = (id: string) => {
  const find = ARCHAEOLOGY_CATALOG.find((f) => f.id === id);
  if (!find) throw new Error(`no find ${id}`);
  return find;
};

describe('a photo is shown only after a model looked at it', () => {
  it('every photo in the catalog has a verdict for that exact photo', () => {
    // A new find, or a new photo for an old one, fails here until
    // scripts/check-find-photos.mjs has looked at it.
    for (const find of ARCHAEOLOGY_CATALOG) {
      if (!find.imageUrl) continue;
      expect(FIND_PHOTOS[find.id]?.photo, `${find.id}: run scripts/check-find-photos.mjs`).toBe(
        find.imageUrl,
      );
    }
  });

  it('has no verdict left over for a find without a photo', () => {
    const withPhoto = new Set(ARCHAEOLOGY_CATALOG.filter((f) => f.imageUrl).map((f) => f.id));
    for (const id of Object.keys(FIND_PHOTOS)) expect(withPhoto.has(id), id).toBe(true);
  });

  it('every verdict says what the photo shows and why', () => {
    for (const [id, verdict] of Object.entries(FIND_PHOTOS)) {
      expect(['list', 'detail', 'none'], id).toContain(verdict.use);
      expect(verdict.shows.length, id).toBeGreaterThan(15);
      expect(verdict.why.length, id).toBeGreaterThan(15);
      // A photo that is not the find is never shown.
      if (verdict.match === 'not-it') expect(verdict.use, id).toBe('none');
    }
  });

  it('shows a photo in the list only when it reads small, and in the opened find when it helps', () => {
    for (const find of ARCHAEOLOGY_CATALOG) {
      const use = FIND_PHOTOS[find.id]?.use;
      expect(findListPhoto(find) !== null, find.id).toBe(use === 'list');
      expect(findDetailPhoto(find) !== null, find.id).toBe(use === 'list' || use === 'detail');
    }
  });

  it('a map of Israel is not shown for the fort above the Elah Valley', () => {
    // The photo Wikipedia's article gave for Khirbet Qeiyafa is a locator map.
    expect(findListPhoto(byId('khirbet-qeiyafa'))).toBeNull();
    expect(findDetailPhoto(byId('khirbet-qeiyafa'))).toBeNull();
    // The seal of Hezekiah is the seal of Hezekiah.
    expect(findListPhoto(byId('hezekiah-bulla'))).toContain('/120px-');
  });

  it('a photo that was changed since it was looked at is not shown', () => {
    const changed = { ...byId('hezekiah-bulla'), imageUrl: 'https://example.org/another.jpg' };
    expect(findListPhoto(changed)).toBeNull();
    expect(findDetailPhoto(changed)).toBeNull();
  });
});

describe('the icon for a find with no helpful photo', () => {
  it('every find is one of four kinds of thing', () => {
    for (const find of ARCHAEOLOGY_CATALOG) {
      expect(['text', 'scroll', 'site', 'object'], find.id).toContain(findForm(find));
    }
  });

  it('knows a scroll from a dig from a seal from an inscription', () => {
    expect(findForm(byId('great-isaiah-scroll'))).toBe('scroll');
    expect(findForm(byId('tel-megiddo'))).toBe('site');
    expect(findForm(byId('hezekiah-bulla'))).toBe('object');
    expect(findForm(byId('mesha-stele'))).toBe('text');
  });

  it('falls back by the catalog kind for a find added without one', () => {
    expect(findForm({ ...byId('great-isaiah-scroll'), id: 'new-scroll' })).toBe('scroll');
    expect(findForm({ ...byId('mesha-stele'), id: 'new-stone' })).toBe('text');
  });
});
