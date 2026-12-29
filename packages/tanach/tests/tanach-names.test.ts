import { PROSE_LANGUAGES } from '@corpus/core/text/languages';
import { keyOf } from '@corpus/core/text/phrases';
import { describe, expect, it } from 'vitest';
import { noteIn, noteText, proseIn } from '../src/lib/prose';
import {
  NAMES,
  parseNames,
  russianForms,
  TERMS,
  TITLES,
  tanachItems,
} from '../src/lib/tanachNames';

describe('Hebrew beside Tanach’s own names and words', () => {
  it('gives a name its Hebrew once in a paragraph, then uses the Hebrew', () => {
    expect(noteText('Moses speaks to Pharaoh. Pharaoh refuses, and Moses returns.', 'en')).toBe(
      'משה (Moses) speaks to פרעה (Pharaoh). פרעה refuses, and משה returns.',
    );
    expect(noteText('Moses speaks.\n\nMoses returns.', 'en')).toBe(
      'משה (Moses) speaks.\n\nמשה (Moses) returns.',
    );
  });

  it('keeps an ordinary word after its first mention', () => {
    expect(noteText('He builds an altar. The altar stands.', 'en')).toBe(
      'He builds an מזבח (altar). The altar stands.',
    );
    expect(noteText("It answers the angel's words.", 'en')).toBe(
      "It answers the מלאך (angel's) words.",
    );
  });

  it('never labels Hebrew already in the note by its letters alone', () => {
    // אָדֹם is "red" and שֵׁם is "a name", though they spell Adam and Shem.
    const note = 'Esau asks for אָדֹם, red stuff, and wants a שֵׁם of his own.';
    expect(noteText(note, 'en')).toBe(note.replace('Esau', 'עשו (Esau)'));
  });

  it('leaves references and joined words alone', () => {
    const note = 'See Isaiah 6:1 and Shabbat 119b on the Nile-fed cows.';
    expect(noteText(note, 'en')).toBe(note);
  });

  it('takes the longer name first, in either case', () => {
    expect(noteText('Jacob is buried in the cave of Machpelah.', 'en')).toBe(
      'יעקב (Jacob) is buried in the מערת המכפלה (cave of Machpelah).',
    );
    expect(noteText('At Mount Sinai the Israelites hear.', 'en')).toBe(
      'At הר סיני (Mount Sinai) the בני ישראל (Israelites) hear.',
    );
    expect(noteText('Ibn Ezra reads it plainly.', 'en')).toBe(
      'אבן עזרא (Ibn Ezra) reads it plainly.',
    );
  });

  it('writes one name when the note gives it twice', () => {
    expect(noteText('the household of Yaakov (Jacob)', 'en')).toBe('the household of יעקב (Jacob)');
  });

  it('leaves titles, buttons and Hebrew notes as they are', () => {
    expect(proseIn('en', 'Moses at the Bush', 'משה בסנה')).toBe('Moses at the Bush');
    expect(noteIn('he', 'Moses', 'משה')).toBe('משה');
  });

  it('does not guess at ordinary words', () => {
    const note = 'A blessing and a curse. He was offering him the job, and she can.';
    expect(noteText(note, 'en')).toBe(note);
  });

  it('works in the other languages, with their own endings and articles', () => {
    expect(noteText('Moïse quitte l’Égypte.', 'fr')).toContain('משה (Moïse)');
    expect(noteText('Moisés habla con Faraón.', 'es')).toBe(
      'משה (Moisés) habla con פרעה (Faraón).',
    );
    expect(noteText('Бог говорит Аврааму.', 'ru')).toBe('Бог говорит אברהם (Аврааму).');
    expect(noteText('Аврам уходит.', 'ru')).toBe('Аврам уходит.');
    expect(noteText('Mosè parla.', 'it')).toBe('משה (Mosè) parla.');
  });
});

describe('ordinary words that look like a name', () => {
  // Each of these starts a normal sentence. Taking one for a name would put the
  // wrong Hebrew beside it.
  it.each([
    ['it', 'Sarà un segno per tutti.', '"it will be", not Sarah'],
    ['es', 'Aman a Dios con todo el corazón.', '"they love", not Haman'],
    ['es', 'Lea el versículo otra vez.', '"read", not Leah'],
    ['es', 'Dan gracias por el pan.', '"they give", not Dan'],
    ['ru', 'Дан закон народу.', '"is given", not Dan'],
    ['ru', 'Дана ему сила.', '"is given", not Dan'],
    ['fr', 'Il a dit cela.', 'nothing to mark'],
  ] as const)('%s: %s (%s)', (lang, note, _why) => {
    expect(noteText(note, lang)).toBe(note);
  });

  it('knows an English spelling inside another language', () => {
    expect(noteText('Se casa con Zipporah.', 'es')).toBe('Se casa con צפורה (Zipporah).');
  });
});

describe('the list itself', () => {
  const lines = [NAMES, TITLES, TERMS].flatMap(parseNames);

  it('has six columns on every line and Hebrew letters only in the first', () => {
    for (const table of [NAMES, TITLES, TERMS]) {
      for (const line of table.trim().split('\n')) {
        expect(line.split('|'), line).toHaveLength(6);
        expect(line.split('|')[0], line).toMatch(/^[א-ת]+(?: [א-ת]+)*$/);
        expect(line.split('|').slice(1).join(''), line).not.toMatch(/[א-ת]/);
      }
    }
  });

  it('has no two names the formatter would take for each other', () => {
    for (const lang of ['en', 'fr', 'es', 'ru', 'it'] as const) {
      const seen = new Map<string, string>();
      const clashes: string[] = [];
      for (const { local, he } of tanachItems(lang)) {
        const key = keyOf(local, PROSE_LANGUAGES[lang]);
        const other = seen.get(key);
        if (other && other !== he) clashes.push(`${local}: ${other} and ${he}`);
        else seen.set(key, he);
      }
      expect(clashes, lang).toEqual([]);
    }
  });

  it('names no Hebrew twice', () => {
    const all = lines.map(({ he }) => he);
    expect(all.filter((he, i) => all.indexOf(he) !== i)).toEqual([]);
  });

  it('bends Russian names and leaves the ones that do not bend', () => {
    expect(russianForms('Авраам')).toEqual(['Авраам', 'Авраама', 'Аврааму', 'Авраамом', 'Аврааме']);
    expect(russianForms('Моше')).toEqual(['Моше']);
    expect(russianForms('Красное море')).toEqual(['Красное море']);
  });
});
