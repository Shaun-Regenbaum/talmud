import { describe, expect, it } from 'vitest';
import { pickChapterTranslation } from '../src/worker/sefaria-sources';

describe('pickChapterTranslation', () => {
  it('rejects sparse partial versions and picks the locked complete edition', () => {
    const full = Array.from({ length: 31 }, (_, i) => `Versículo ${i + 1}`);
    const picked = pickChapterTranslation(
      [
        {
          language: 'en',
          actualLanguage: 'es',
          versionTitle: 'El Pentateuco Con El Comentario de Rashí [es]',
          status: '',
          text: ['Uno', 'Dos'],
        },
        {
          language: 'en',
          actualLanguage: 'es',
          versionTitle: 'Sefaria Community Translation [es]',
          status: '',
          text: full,
        },
        {
          language: 'en',
          actualLanguage: 'es',
          versionTitle: 'Tanaj Español, trans. Rav Yehuda Ribco, 2026 [es]',
          status: 'locked',
          text: full,
        },
      ],
      'es',
      31,
    );
    expect(picked?.versionTitle).toBe('Tanaj Español, trans. Rav Yehuda Ribco, 2026 [es]');
    expect(picked?.verses.length).toBe(31);
  });

  it('ignores test entries and picks the complete Russian or Italian edition', () => {
    const ruVerses = Array.from({ length: 22 }, (_, i) => `Стих ${i + 1}`);
    const ru = pickChapterTranslation(
      [
        {
          language: 'en',
          actualLanguage: 'ru',
          versionTitle: 'Test [ru]',
          status: '',
          text: ['Тест'],
        },
        {
          language: 'en',
          actualLanguage: 'ru',
          versionTitle: 'Russian Torah translation, by Dmitri Slivniak [ru]',
          status: 'locked',
          text: ruVerses,
        },
      ],
      'ru',
      22,
    );
    expect(ru?.versionTitle).toContain('Slivniak');
    expect(ru?.verses[0]).toBe('Стих 1');

    const itVerses = Array.from({ length: 22 }, (_, i) => `Versetto ${i + 1}`);
    const itPicked = pickChapterTranslation(
      [
        {
          language: 'en',
          actualLanguage: 'it',
          versionTitle: 'Il Pentateuco. Traduzione italiana di Samuel David Luzzatto, 1872 [it]',
          status: '',
          text: itVerses,
        },
      ],
      'it',
      22,
    );
    expect(itPicked?.versionTitle).toContain('Luzzatto');
    expect(itPicked?.verses.length).toBe(22);
  });

  it('returns null when no version covers at least half the chapter', () => {
    const picked = pickChapterTranslation(
      [
        {
          language: 'en',
          actualLanguage: 'ru',
          versionTitle: 'Partial [ru]',
          status: '',
          text: ['Один', '', '', '', ''],
        },
      ],
      'ru',
      20,
    );
    expect(picked).toBeNull();
  });
});
