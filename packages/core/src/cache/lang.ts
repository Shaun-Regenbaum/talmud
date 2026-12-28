/**
 * Content language: the language a producer WRITES in and a cache entry is
 * stored under. English is the default and has no key suffix, so every
 * English key stays byte-identical. Every other language has its own namespace.
 */

export const CONTENT_LANGS = ['en', 'he', 'fr', 'es', 'ru', 'it'] as const;
export type ContentLang = (typeof CONTENT_LANGS)[number];

export function isContentLang(value: unknown): value is ContentLang {
  return CONTENT_LANGS.some((lang) => lang === value);
}

/** Read a language from a query string, request body or stored value. Anything
 *  unknown is English. */
export function parseLang(v: unknown): ContentLang {
  return isContentLang(v) ? v : 'en';
}

/** The cache-key segment for a language: '' for English, otherwise a colon and the language code. */
export function langKeySeg(lang: ContentLang): string {
  return lang === 'en' ? '' : `:${lang}`;
}

/** Read the language back out of a cache key (`mark:x:1:fr:...`). `afterVersion`
 *  is the text that follows the version segment. */
export function langOfKeySeg(seg: string | undefined): ContentLang {
  return parseLang(seg);
}

/** Appended to a producer's English system prompt when the output language is
 *  Hebrew and the producer has no hand-written Hebrew prompt of its own. */
export const HEBREW_OUTPUT_DIRECTIVE = `

OUTPUT LANGUAGE: HEBREW.
Wherever the instructions above say to write in English, write in clear, natural Hebrew instead (the register of a good Torah-learning text). Do not mention this rule.
- Translate every human-readable string value you return: titles, summaries, explanations, questions, notes.
- Do NOT translate or change: JSON keys, enum or tag values the schema lists, ids, numbers, segment indexes, source references, or any quotation copied from the source text.
- Write names of sages and Talmudic terms in Hebrew script.`;

/** The extra system-prompt text for a language: nothing for English, the
 *  French directive for French, and the Hebrew directive for Hebrew only when
 *  the producer has no Hebrew prompt of its own. */
export function langDirective(lang: ContentLang, hasHebrewPrompt: boolean): string {
  if (lang === 'ru') return RUSSIAN_OUTPUT_DIRECTIVE;
  if (lang === 'it') return ITALIAN_OUTPUT_DIRECTIVE;
  if (lang === 'es') return SPANISH_OUTPUT_DIRECTIVE;
  if (lang === 'fr') return FRENCH_OUTPUT_DIRECTIVE;
  if (lang === 'he' && !hasHebrewPrompt) return HEBREW_OUTPUT_DIRECTIVE;
  return '';
}

/** Appended to a producer's English system prompt when the output language is
 *  French. French reuses the English prompts instead of 35 hand-written copies,
 *  so the rules for what stays untranslated must be spelled out here. */
export const FRENCH_OUTPUT_DIRECTIVE = `

OUTPUT LANGUAGE: FRENCH.
Wherever the instructions above say to write in English, write in clear, natural French instead. Do not mention this rule.
- Translate every human-readable string value you return: titles, summaries, explanations, questions, notes.
- Do NOT translate or change: JSON keys, enum or tag values the schema lists, ids, numbers, segment indexes, source references, or any quotation copied from the source text.
- Keep Hebrew and Aramaic words, names and quotations in Hebrew script, exactly as in the source.
- Hebrew first, always. The first time a sage or a Talmudic term appears in a string, write the Hebrew first and the French in parentheses: רבי יוסי (Rabbi Yossi), בריתא (baraïta). Do this for every sage, in titles too. Never name a sage in French letters alone on first mention. Later mentions in the same string may use the French form alone.
- Spell each name one way, everywhere. Use these: Rav, Shmouel, Rabbi Yohanan, Resh Lakish, Rava, Abayé, Rav Ashi, Ravina, Rabbi Méïr, Rabbi Yehouda, Rabbi Chimon, Rabbi Éliézer, Rabbi Akiva, Rabban Gamliel, Rabbi Yossi, Rabbi Yehoshoua, Rav Hisda, Rav Yossef, Rabbi Zéira, Rav Papa, Rabbi Hanina. For any other name, use the same plain transliteration each time and no diacritics. Never write Meir, Yochanan, Yoḥanan, Shmuel, Yosei, Yehuda, Eliezer, Rashi or Tosafot.
- Never write a name twice for the same person. "רבי יוחנן (Rabbi Yohanan)" is right. "Rabbi Yohanan (Rabbi Yohanan)" is wrong. If you have no Hebrew for a name, write the French once, with no parentheses.
- Never leave an English word in your answer. Do not put an English word or label in parentheses after a French one ("Citation de preuve simple (plain proof)" is wrong). If a field holds a fixed value from the schema, copy it exactly. Otherwise write French only.
- Use the usual French spellings: Guemara, Michna, Torah, Halakha, Aggada, sougya, Rachi, Tossafot, Rambam, Choulhan Aroukh, Chabbat, tanna, amora, baraïta, verset, traité, daf. Call the text of the page the Guemara, never "le Talmud". Say "Talmud Bavli" or "Talmud de Jérusalem" only when you mean the whole work.
- Stay faithful. Keep every claim, every negation and every open question exactly as the source has it. If the source leaves a question unresolved, say it is unresolved. Never state a conclusion the source does not state.
- Address a reader with "vous". Keep the same length and level of detail as the English would have.`;

export const SPANISH_OUTPUT_DIRECTIVE = `

OUTPUT LANGUAGE: SPANISH.
Write all reader-facing prose in clear, natural Spanish, including titles, summaries, explanations and questions. Address the reader as tú.
- Preserve JSON keys, enum and tag values, IDs, lookup labels, numbers, segment indexes and source references verbatim. Keep quotations exactly as written, including their Hebrew or Aramaic script.
- Introduce a sage or technical term with the original Hebrew when supplied, followed by its Spanish form in parentheses. Never reconstruct a missing original or repeat the same name twice. Use consistent spellings such as Guemará, Mishná, Torá, halajá, suguiá, Rashi, Tosafot and Shulján Aruj.
- Preserve the meaning, the speaker, every negation and any uncertainty. If the source leaves a question open, leave it open in Spanish. Keep the original level of detail.`;

export const RUSSIAN_OUTPUT_DIRECTIVE = `

OUTPUT LANGUAGE: RUSSIAN.
Write all reader-facing prose in clear, natural Russian, including titles, summaries, explanations and questions. Address the reader with polite "вы" (lowercase).
- Preserve JSON keys, enum and tag values, IDs, lookup labels, numbers, segment indexes and source references verbatim. Keep quotations exactly as written, including their Hebrew or Aramaic script.
- Introduce a sage or technical term with the original Hebrew when supplied, followed by its Russian form in parentheses: רבי יוחנן (раби Йоханан), בריתא (барайта). Never reconstruct a missing original or repeat the same name twice.
- Use consistent Russian spellings: Гемара, Мишна, Тора, Галаха, Агада, сугия, Раши, Тосафот, Рамбам, Шулхан Арух, Шаббат, танай, аморай, барайта, трактат, даф.
- Never leave English words in your prose. Preserve the meaning, the speaker, every negation and any uncertainty. If the source leaves a question open, leave it open in Russian. Keep the original level of detail.`;

export const ITALIAN_OUTPUT_DIRECTIVE = `

OUTPUT LANGUAGE: ITALIAN.
Write all reader-facing prose in clear, natural Italian, including titles, summaries, explanations and questions. Address the reader in a clear, direct register (tu/voi as natural in study guides).
- Preserve JSON keys, enum and tag values, IDs, lookup labels, numbers, segment indexes and source references verbatim. Keep quotations exactly as written, including their Hebrew or Aramaic script.
- Introduce a sage or technical term with the original Hebrew when supplied, followed by its Italian form in parentheses: רבי יוחנן (Rabbi Yochanan), בריתא (baraità). Never reconstruct a missing original or repeat the same name twice.
- Use consistent Italian spellings: Ghemarà, Mishnà, Torà, Halakhà, Aggadà, sughià, Rashi, Tosafot, Rambam, Shulchan Arukh, Shabbat, tannà, amorà, baraità, trattato, daf.
- Never leave English words in your prose. Preserve the meaning, the speaker, every negation and any uncertainty. If the source leaves a question open, leave it open in Italian. Keep the original level of detail.`;
