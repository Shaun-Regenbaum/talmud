import type { ContentLang } from '@corpus/core/cache/lang';

interface PhraseGloss {
  gloss: Record<ContentLang, string>;
  autoExpand: boolean;
}

// Short glosses of the expressions as used in the cited passages.
const phrases = new Map<string, PhraseGloss>([
  // Berakhot 10a:21, introducing Psalms 103:1.
  [
    'מאי דכתיב',
    {
      gloss: {
        en: 'What does the verse mean?',
        he: 'מה פירוש הפסוק?',
        fr: 'Que signifie ce verset ?',
        es: '¿Qué significa este versículo?',
      },
      autoExpand: true,
    },
  ],
  // Berakhot 13a:26
  [
    'מאי טעמא',
    {
      gloss: {
        en: 'what is the reason',
        he: 'מה הטעם?',
        fr: 'Quelle en est la raison ?',
        es: '¿Cuál es la razón?',
      },
      autoExpand: true,
    },
  ],
  // Berakhot 3a:15
  [
    'תנו רבנן',
    {
      gloss: {
        en: 'our Rabbis taught',
        he: 'שנו חכמים',
        fr: 'Les Sages ont enseigné',
        es: 'Nuestros sabios enseñaron',
      },
      autoExpand: true,
    },
  ],
  // Berakhot 2b:12
  [
    'שמע מינה',
    {
      gloss: { en: 'learn from this', he: 'למד מכאן', fr: 'On en déduit', es: 'De aquí se deduce' },
      autoExpand: true,
    },
  ],
  // Berakhot 2b:10. The words can also be an ordinary invitation.
  [
    'תא שמע',
    {
      gloss: { en: 'come and hear', he: 'בוא ושמע', fr: 'Viens écouter', es: 'Ven y escucha' },
      autoExpand: false,
    },
  ],
  // Berakhot 2b:8
  [
    'בני אדם',
    { gloss: { en: 'people', he: 'אנשים', fr: 'les gens', es: 'personas' }, autoExpand: false },
  ],
]);

export function phraseGloss(text: string): PhraseGloss | undefined {
  const key = text
    .normalize('NFC')
    .replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u200e\u200f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.,:;!?׃]+$/u, '');
  return phrases.get(key);
}
