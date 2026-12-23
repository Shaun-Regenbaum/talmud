// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { injectSegmentMarkers } from '../../src/client/injectSegmentMarkers';
import { readingRanges } from '../../src/client/tappedPhrase';
import { tokenizeHebrewHtml } from '../../src/client/tokenize';

it('selects the clause and sentence containing אמרו on Berakhot 2a', () => {
  // The printed daf has no comma after אמרו. Its aligned Sefaria text does.
  const printed =
    'מעשה ובאו בניו מבית המשתה אמרו לו לא קרינו את שמע אמר להם אם לא עלה עמוד השחר חייבין אתם לקרות ולא זו בלבד אמרו אלא כל מה שאמרו חכמים עד חצות מצותן עד שיעלה עמוד השחר';
  const source =
    'מַעֲשֶׂה וּבָאוּ בָנָיו מִבֵּית הַמִּשְׁתֶּה, אָמְרוּ לוֹ: לֹא קָרִינוּ אֶת שְׁמַע, אָמַר לָהֶם: אִם לֹא עָלָה עַמּוּד הַשַּׁחַר חַיָּיבִין אַתֶּם לִקְרוֹת. וְלֹא זוֹ בִּלְבַד אָמְרוּ, אֶלָּא כָּל מַה שֶּׁאָמְרוּ חֲכָמִים ״עַד חֲצוֹת״, מִצְוָתָן עַד שֶׁיַּעֲלֶה עַמּוּד הַשַּׁחַר.';
  const column = document.createElement('div');
  column.className = 'daf-text';
  column.innerHTML = injectSegmentMarkers(tokenizeHebrewHtml(printed), [source]).html;
  const words = Array.from(column.querySelectorAll<HTMLElement>('.daf-word'));
  const tapped = words[words.findIndex((w) => w.textContent === 'בלבד') + 1];
  const { phrase, sentence } = readingRanges(tapped);
  expect(phrase?.words.map((w) => w.textContent).join(' ')).toBe('ולא זו בלבד אמרו');
  expect(sentence?.map((w) => w.textContent).join(' ')).toBe(
    printed.slice(printed.indexOf('ולא זו')),
  );
});

it('offers Word and Sentence when the clause is just one word on Berakhot 2b', () => {
  const printed = "סיפא ודאי פליגא אמתניתין. רישא מי לימא פליגי אמתני'.";
  const source = 'סֵיפָא, וַדַּאי פְּלִיגָא אַמַּתְנִיתִין. רֵישָׁא, מִי לֵימָא פְּלִיגִי אַמַּתְנִיתִין?';
  const column = document.createElement('div');
  column.className = 'daf-text';
  column.innerHTML = injectSegmentMarkers(tokenizeHebrewHtml(printed), [source]).html;
  const tapped = column.querySelector<HTMLElement>('.daf-word')!;
  const { phrase, sentence } = readingRanges(tapped);
  expect(phrase).toBeUndefined();
  expect(sentence?.map((w) => w.textContent).join(' ')).toBe('סיפא ודאי פליגא אמתניתין.');
});
