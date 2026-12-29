import { CONTENT_LANGS, type ContentLang } from '@corpus/core/cache/lang';
import type { RootFact } from '../lib/wordLens';
import { ES } from './i18n-es';
import { FR } from './i18n-fr';
import { IT } from './i18n-it';
import { RU } from './i18n-ru';

/** The buttons the language switch shows, in order: the left-to-right languages
 *  first (EN, FR, ES), then Hebrew, the only right-to-left one. */
export const UI_LANGS: readonly ContentLang[] = [...CONTENT_LANGS.filter((l) => l !== 'he'), 'he'];

const messages = {
  changelog: { en: 'Changelog', he: 'יומן שינויים' },
  'study.allow': {
    en: 'Allow anonymous study counts on this browser',
    he: 'לאפשר ספירת פעולות לימוד ללא זיהוי בדפדפן הזה',
  },
  parsha: { en: 'Parsha', he: 'פרשה' },
  dvar: { en: 'Dvar Torah', he: 'דבר תורה' },
  dvarPlain: { en: 'The plain meaning', he: 'פשט' },
  dvarChassidic: { en: 'Chassidic', he: 'חסידות' },
  dvarModern: { en: 'Modern', he: 'בן זמננו' },
  dvarSacks: { en: 'Rabbi Jonathan Sacks', he: 'הרב יונתן זקס' },
  dvarSacksNote: {
    en: 'An essay on this parsha from Covenant & Conversation.',
    he: 'מאמר על הפרשה מתוך Covenant & Conversation, באנגלית.',
  },
  dvarLoading: {
    en: 'Preparing a dvar Torah… The first time can take half a minute.',
    he: 'מכין דבר תורה… בפעם הראשונה זה עשוי לקחת חצי דקה.',
  },
  dvarUnavailable: {
    en: 'Could not prepare this dvar Torah.',
    he: 'לא הצלחנו להכין את דבר התורה הזה.',
  },
  dvarFull: { en: 'Read the full version', he: 'לגרסה המלאה' },
  dvarShort: { en: 'One-minute version', he: 'גרסה של דקה' },
  dvarCopy: { en: 'Copy', he: 'העתקה' },
  dvarSource: { en: 'Based on', he: 'על פי' },
  dvarBasedOn: { en: 'Based on {teaching}', he: 'על פי {teaching}' },
  dvarOnSefaria: { en: 'Read on Sefaria', he: 'לקריאה בספריא' },
  haftarah: { en: 'Haftarah', he: 'הפטרה' },
  haftarahAshkenazi: { en: 'Ashkenazi', he: 'אשכנזים' },
  haftarahSephardi: { en: 'Sephardi', he: 'ספרדים' },
  essayMore: { en: 'Read the whole essay', he: 'למאמר המלא' },
  essayLess: { en: 'Show less', he: 'הצגת פחות' },
  essayCredit: {
    en: 'From Covenant & Conversation by Rabbi Jonathan Sacks, shown as printed under',
    he: 'מתוך Covenant & Conversation מאת הרב יונתן זקס, כלשונו, ברישיון',
  },
  haftarahWhyShort: { en: 'Why?', he: 'למה?' },
  haftarahWhy: { en: 'Why this haftarah?', he: 'למה ההפטרה הזאת?' },
  haftarahLoading: { en: 'Finding the link to the parsha…', he: 'מחפש את הקשר לפרשה…' },
  chapterPill: { en: 'Chapter', he: 'פרק' },
  geography: { en: 'Geography', he: 'מקומות' },
  placesAndFinds: { en: 'Places & Finds', he: 'מקומות וממצאים' },
  geoFrameFull: { en: 'Full map', he: 'מפה מלאה' },
  geoFrameIsrael: { en: 'Land of Israel', he: 'ארץ ישראל' },
  geoLayerSites: { en: 'Places', he: 'מקומות' },
  geoLayerFinds: { en: 'Finds', he: 'ממצאים' },
  geoLayerArcs: { en: 'Links', he: 'קישורים' },
  geoLayerRivers: { en: 'Rivers', he: 'נהרות' },
  geoLayerWater: { en: 'Seas', he: 'ימים' },
  geoLayerLabels: { en: 'Labels', he: 'שמות' },
  geoLegendPlace: { en: 'Place in chapter', he: 'מקום בפרק' },
  geoLegendFind: { en: 'Archaeological find', he: 'ממצא ארכיאולוגי' },
  geoLegendFindUnlisted: { en: 'Find at unnamed site', he: 'ממצא באתר שלא נזכר' },
  geoLegendArc: { en: 'Found to story link', he: 'מקום גילוי אל הסיפור' },
  geoTabFinds: { en: 'Finds ({n})', he: 'ממצאים ({n})' },
  geoTabPlaces: { en: 'Places ({n})', he: 'מקומות ({n})' },
  geoRelOnsite: { en: 'Found on site', he: 'נמצא במקום עצמו' },
  geoRelRemote: { en: 'Found elsewhere', he: 'נמצא במקום אחר' },
  geoRelUnlisted: { en: 'Site not named in chapter', he: 'אתר שאינו נזכר בפרק' },
  geoFoundAt: { en: 'Found at', he: 'מקום גילוי' },
  geoAboutPlace: { en: 'About', he: 'קשור למקום' },
  geoKmAway: { en: '~{n} km away', he: 'כ־{n} ק״מ משם' },
  geoLinkedFinds: {
    en: 'Archaeological finds linked here',
    he: 'ממצאים ארכיאולוגיים הקשורים לכאן',
  },
  geoNoLinkedFinds: {
    en: 'No cataloged archaeological finds linked to this place in this chapter.',
    he: 'אין ממצאים ארכיאולוגיים מקוטלגים המקושרים למקום הזה בפרק.',
  },
  geoFindsSummary: { en: 'Historical setting', he: 'רקע היסטורי' },
  archaeology: { en: 'Archaeology', he: 'ארכיאולוגיה' },
  loadingArchaeology: { en: 'Connecting historical finds\u2026', he: 'מחבר ממצאים היסטוריים…' },
  archKindDirect: { en: 'Direct find', he: 'ממצא ישיר' },
  archKindManuscript: { en: 'Ancient manuscript', he: 'כתב יד קדום' },
  archKindBackground: { en: 'Ancient Near East', he: 'המזרח הקדום' },
  archFindsHeading: { en: 'Verified finds and sources', he: 'ממצאים ומקורות מאומתים' },
  archReference: { en: 'Reference', he: 'מקור' },
  archHighlightVerses: { en: 'Highlight {verses}', he: 'הדגשת {verses}' },
  archExploreAll: {
    en: 'Explore all {n} finds (timeline & map)',
    he: 'לכל {n} הממצאים (ציר זמן ומפה)',
  },
  archPageTitle: { en: 'Archaeology & Ancient World', he: 'ארכיאולוגיה והמזרח הקדום' },
  archPageIntro: {
    en: '{finds} verified inscriptions, excavations, manuscripts, and ancient parallels across {books} books ({chapters} chapters).',
    he: '{finds} כתובות, חפירות, כתבי יד ומקבילות מאומתות ב־{books} ספרים ({chapters} פרקים).',
  },
  archSearchPlaceholder: {
    en: 'Filter by name, site, or book…',
    he: 'סינון לפי שם, אתר או ספר…',
  },
  archNoMatches: {
    en: 'No finds match this filter.',
    he: 'אין ממצאים התואמים לסינון הזה.',
  },
  'archEra.bronze': { en: 'Bronze Age', he: 'תקופת הברונזה' },
  'archEra.iron1': { en: 'Early Iron Age', he: 'ראשית תקופת הברזל' },
  'archEra.iron2': { en: 'Monarchy', he: 'ימי המלוכה' },
  'archEra.babylonian': { en: 'Babylonian Exile', he: 'גלות בבל' },
  'archEra.persian': { en: 'Persian Period', he: 'התקופה הפרסית' },
  'archEra.second-temple': { en: 'Dead Sea Scrolls', he: 'מגילות מדבר יהודה' },
  parallels: { en: 'Parallels', he: 'מקבילות' },
  parallelOpen: { en: 'Open {ref}', he: 'פתיחת {ref}' },
  parallelLoading: { en: 'Loading parallel chapter…', he: 'טוען את הפרק המקביל…' },
  parallelShowAll: { en: 'Show all {n} verses', he: 'הצגת כל {n} הפסוקים' },
  parallelShowLess: { en: 'Show fewer verses', he: 'הצגת פחות פסוקים' },
  searchTitle: { en: 'Search Tanach', he: 'חיפוש בתנ״ך' },
  searchButton: { en: 'Search', he: 'חיפוש' },
  searchPlaceholder: {
    en: 'Book, chapter, parsha, or phrase (e.g. Isaiah 53:5, Balak, שמע ישראל)…',
    he: 'ספר, פרק, פרשה או פסוק (למשל ישעיהו נג, בלק, שמע ישראל)…',
  },
  searchHint: {
    en: 'Type a reference (Isaiah 53:5), a parsha (Balak), or any Hebrew or English phrase. Press / anytime to search.',
    he: 'הקלידו פרק (ישעיהו נג), פרשה (בלק) או מילה בעברית או באנגלית. לחצו / בכל עת לחיפוש.',
  },
  searchJump: { en: 'Jump to', he: 'מעבר מהיר' },
  searchVerses: { en: 'Matching verses', he: 'פסוקים תואמים' },
  searchLoading: { en: 'Searching Tanach…', he: 'מחפש בתנ״ך…' },
  searchNoResults: { en: 'No matching verses found.', he: 'לא נמצאו פסוקים תואמים.' },
  timelineHeading: { en: 'Who is king right now?', he: 'מי מולך עכשיו?' },
  timelineJudah: { en: 'Judah', he: 'יהודה' },
  timelineIsrael: { en: 'Israel (North)', he: 'ישראל (צפון)' },
  timelineProphets: { en: 'Prophets', he: 'נביאים' },
  timelineEmpire: { en: 'Empire', he: 'מעצמה' },
  overview: { en: 'Overview', he: 'סקירה' },
  tidbit: { en: 'Did you notice?', he: 'שמתם לב?' },
  loadingOverview: { en: 'Loading chapter overview\u2026', he: 'טוען את סקירת הפרק…' },
  loadingTidbit: { en: 'Loading chapter note\u2026', he: 'טוען תובנה לפרק…' },
  chapterPassages: { en: 'Passages in this chapter', he: 'מקטעים בפרק' },
  rareWords: { en: 'Rare words', he: 'מילים נדירות' },
  rareWordsTitle: { en: 'Underline rare words in the text', he: 'סימון מילים נדירות בטקסט' },
  'flavor.wordplay': { en: 'Wordplay', he: 'משחק מילים' },
  'flavor.structure': { en: 'Structure', he: 'מבנה' },
  'flavor.echo': { en: 'Echo', he: 'הד מקראי' },
  'flavor.gap': { en: 'What is left unsaid', he: 'פער בטקסט' },
  'flavor.irony': { en: 'Irony', he: 'אירוניה' },
  'flavor.character': { en: 'Character', he: 'דמות' },
  'flavor.image': { en: 'Image', he: 'דימוי' },
  'flavor.name-number': { en: 'Name or number', he: 'שם או מספר' },
  rishonim: { en: 'Commentary', he: 'פירושים' },
  gemara: { en: 'In the Talmud', he: 'בתלמוד' },
  midrash: { en: 'Midrash', he: 'מדרש' },
  sourceTabs: { en: 'Verse sources', he: 'מקורות לפסוק' },
  close: { en: 'Close', he: 'סגירה' },
  loadingNote: { en: 'Reading the section\u2026', he: 'קורא את הקטע…' },

  loading: { en: 'Loading\u2026', he: 'טוען…' },
  loadingCommentaries: { en: 'Loading commentaries\u2026', he: 'טוען פירושים…' },
  retry: { en: 'Try again', he: 'ניסיון נוסף' },
  unavailable: { en: 'Could not load this content.', he: 'לא ניתן לטעון את התוכן.' },
  aiPaused: { en: 'AI paused', he: 'ה־AI מושהה' },
  aiPausedShort: { en: 'AI generation is paused right now.', he: 'יצירת תוכן מושבתת כרגע.' },
  sponsorMessage: {
    en: 'This is a self-funded project (about $300/week of AI). If you would like to help keep its AI features running, get in touch.',
    he: 'זה פרויקט במימון עצמי (כ-300 דולר לשבוע ל-AI). אם תרצו לעזור להמשיך להפעיל את תכונות ה-AI, צרו קשר.',
  },
  sponsorCta: { en: 'Sponsor / get in touch', he: 'לתמיכה / ליצירת קשר' },
  pillErrorPaused: {
    en: "AI generation is paused right now, so the {what} for this chapter isn't available yet. Chapters that were already generated still work.",
    he: 'יצירת התוכן ב־AI מושהה כרגע, ולכן {what} לפרק הזה אינם זמינים עדיין. פרקים שכבר נוצרו ממשיכים לעבוד.',
  },
  pillErrorRetry: {
    en: "Couldn't load the {what} — try reopening.",
    he: 'לא ניתן לטעון את {what} — נסו לפתוח מחדש.',
  },
  parshaOverviewName: { en: 'parsha overview', he: 'סקירת הפרשה' },
  emptyCache: { en: 'Nothing saved for this chapter yet.', he: 'עדיין לא נשמר תוכן לפרק הזה.' },
  emptyPiece: { en: 'Nothing saved for this item yet.', he: 'עדיין לא נשמר תוכן לפריט הזה.' },
  readingCache: { en: 'Loading saved content\u2026', he: 'טוען תוכן שמור…' },
  all: { en: 'All', he: 'הכול' },
  wholeChapter: { en: 'whole chapter', he: 'כל הפרק' },
  verse: { en: 'Verse', he: 'פסוק' },
  verses: { en: 'Verses', he: 'פסוקים' },
  verseLower: { en: 'verse', he: 'פסוק' },
  versesLower: { en: 'verses', he: 'פסוקים' },
  saved: { en: 'Saved items', he: 'פריטים שמורים' },
  items: { en: 'Items', he: 'פריטים' },
  locate: {
    en: 'Point to an item to find its verses.',
    he: 'הצביעו על פריט כדי למצוא את הפסוקים שלו.',
  },
  noText: { en: 'No text available for this chapter.', he: 'אין טקסט זמין לפרק הזה.' },
  backItems: { en: 'Back to items', he: 'חזרה לפריטים' },
  notSaved: { en: 'Not saved', he: 'לא נשמר' },
  provenance: { en: 'Sources and steps', he: 'מקורות ושלבים' },
  sourcesOnly: { en: 'Uses source texts directly', he: 'משתמש ישירות בטקסטים של המקורות' },
  both: { en: 'Both languages', he: 'שתי השפות' },
  english: { en: 'English', he: 'אנגלית' },
  hebrew: { en: 'Hebrew', he: 'עברית' },
  textLanguage: { en: 'Text language', he: 'שפת הטקסט' },
  loadingParsha: { en: 'Loading the portion overview\u2026', he: 'טוען את סקירת הפרשה…' },
  loadingMap: { en: 'Loading places\u2026', he: 'טוען מקומות…' },
  noPlaces: { en: 'No mapped places in this chapter.', he: 'אין מקומות ממופים בפרק הזה.' },
  parshaMoveByMove: { en: 'The parsha, move by move', he: 'מהלך הפרשה' },
  parshaMoves: { en: 'moves', he: 'יחידות' },
  parshaReadingClosely: { en: 'Reading the passage closely…', he: 'קורא את הקטע מקרוב…' },
  parshaCannotRead: {
    en: "Couldn't read this passage. Try again.",
    he: 'לא הצלחנו לקרוא את הקטע. נסו שוב.',
  },
  parshaOpenInText: { en: 'Open in the text', he: 'פתח בטקסט' },
  parshaBuildDvar: { en: 'Build a dvar Torah', he: 'בנה דבר תורה' },
  parshaLandmarks: { en: 'Landmarks', he: 'ציוני דרך' },
  parshaLandmarksDetail: { en: 'Find them quickly', he: 'מקומות שכדאי להכיר' },
  parshaStudyThread: { en: 'study thread', he: 'מסלול לימוד' },
  parshaBuildingThread: {
    en: 'Connecting the passage, sources, and dvar Torah…',
    he: 'מחבר את הפסוקים למקורות ולדבר תורה…',
  },
  parshaCannotBuildThread: {
    en: "Couldn't build this study thread. Try again.",
    he: 'לא הצלחנו לבנות את מסלול הלימוד. נסו שוב.',
  },
  parshaQuestion: { en: 'The question', he: 'השאלה' },
  parshaDeeperIdea: { en: 'The deeper idea', he: 'העומק' },
  parshaSources: { en: 'Sources that sharpen it', he: 'מקורות' },
  parshaReadyDvar: { en: 'Ready-to-share dvar Torah', he: 'דבר תורה מוכן' },
  parshaCopied: { en: 'Copied', he: 'הועתק' },
  parshaCopyDvar: { en: 'Copy dvar Torah', he: 'העתק דבר תורה' },
  gemaraQuestion: {
    en: 'Why does the Gemara bring this verse?',
    he: 'מדוע הגמרא מביאה את הפסוק הזה?',
  },
  midrashQuestion: {
    en: 'What does the Midrash draw from this verse?',
    he: 'מה המדרש לומד מהפסוק הזה?',
  },
  previewExplanation: {
    en: 'This new explanation is not available in the local preview yet. The source passages are below.',
    he: 'ההסבר החדש עדיין אינו זמין בתצוגה המקומית. המקורות מופיעים למטה.',
  },
  sourcePassages: { en: 'Source passages', he: 'המקורות' },
  loadingExplanation: { en: 'Reading the sources…', he: 'קורא את המקורות…' },
  explanationUnavailable: {
    en: 'The explanation is unavailable. You can still read the sources below.',
    he: 'ההסבר אינו זמין. אפשר לקרוא את המקורות למטה.',
  },
  noExplanationSources: {
    en: 'No source text is available to explain this connection.',
    he: 'אין טקסט מקור זמין שמאפשר להסביר את הקשר.',
  },
  synthesis: { en: 'Summary', he: 'סיכום' },
  loadingSummary: { en: 'Loading the summary\u2026', he: 'טוען את הסיכום…' },
  loadingCommentary: { en: 'Loading commentary\u2026', he: 'טוען פירושים…' },
  noCommentary: { en: 'No commentary on this verse.', he: 'אין פירוש לפסוק הזה.' },
  loadingTalmud: { en: 'Loading Talmud passages\u2026', he: 'טוען קטעי תלמוד…' },
  noTalmud: { en: 'Not cited in the Talmud.', he: 'אינו מצוטט בתלמוד.' },
  loadingMidrash: { en: 'Loading midrash\u2026', he: 'טוען מדרש…' },
  noMidrash: { en: 'No midrash on this verse.', he: 'אין מדרש לפסוק הזה.' },

  loadingText: { en: 'Loading text\u2026', he: 'טוען טקסט…' },
  loadingSections: { en: 'Loading sections\u2026', he: 'טוען מקטעים…' },
  loadingSources: { en: 'Loading sources\u2026', he: 'טוען מקורות…' },
  upToDate: { en: 'Up to date', he: 'מעודכן' },

  more: { en: 'More', he: 'עוד' },
  title: { en: 'Tanach', he: 'תנ״ך' },
  book: { en: 'Book', he: 'ספר' },
  navigation: { en: 'Chapter navigation', he: 'ניווט בפרקים' },
  previous: { en: 'Previous chapter', he: 'הפרק הקודם' },
  next: { en: 'Next chapter', he: 'הפרק הבא' },
  chapter: { en: 'Chapter', he: 'פרק' },
  usage: { en: 'Analytics', he: 'נתוני שימוש' },
  backReader: { en: 'Back to Tanach', he: 'חזרה לתנ״ך' },
  trafficReport: { en: 'Traffic and API reports', he: 'דוחות תעבורה ו־API' },
  costReport: { en: 'Tanach generation costs', he: 'עלויות יצירת תוכן לתנ״ך' },
  connect: { en: 'Connect', he: 'חיבור' },
  align: { en: 'Alignment', he: 'התאמה' },
  inspect: { en: 'Inspect', he: 'בדיקה' },
  nikud: { en: 'Vowel marks', he: 'ניקוד' },
  // Two counts in the same words, one under the other: this dictionary word in
  // all its forms, then every word of its root.
  lensFactWord: { en: 'This word', he: 'מילה זו' },
  lensFactRoot: { en: 'Its shoresh', he: 'השורש שלה' },
  lensFactRelated: { en: 'Related', he: 'מילה קרובה' },
  lensInTanach: { en: '{n} in Tanach', he: '{n} בתנ״ך' },
  lensFactForm: { en: 'Form', he: 'צורה' },
  lensFactKind: { en: 'Kind', he: 'סוג' },
  lensFactWhere: { en: 'Where', he: 'היכן' },
  lensOnce: { en: 'once', he: 'פעם אחת' },
  lensTwice: { en: 'twice', he: 'פעמיים' },
  lensTimes: { en: '{n} times', he: '{n} פעמים' },
  lensRootRare: { en: 'rare', he: 'נדיר' },
  lensRootCommon: { en: 'common', he: 'נפוץ' },
  lensFormOf: { en: 'another form of', he: 'צורה אחרת של' },
  lensFormOfCommon: { en: 'another form of a common word', he: 'צורה אחרת של מילה נפוצה' },
  lensRootUnclear: { en: 'unclear how rare', he: 'לא ברור עד כמה נדיר' },
  lensKindName: { en: 'a name', he: 'שם פרטי' },
  lensTagUncertain: { en: 'meaning uncertain', he: 'המשמעות אינה ודאית' },
  lensTagAramaic: { en: 'Aramaic', he: 'ארמית' },
  lensMorePlaces: { en: 'and {n} more', he: 'ועוד {n}' },
  lensSourcesOne: { en: '1 source', he: 'מקור אחד' },
  lensSources: { en: '{n} sources', he: '{n} מקורות' },
  lensSourcesForNote: { en: '{n} for the note on this verse', he: '{n} להערה על הפסוק' },
  lensSourcesForEntry: { en: '{n} for the meaning of this word', he: '{n} למשמעות המילה' },
  lensWritten: {
    en: 'Written this way, read differently (ketiv).',
    he: 'כך כתוב, ונקרא אחרת (כתיב).',
  },
  lensRead: {
    en: 'Read this way, written differently (qere).',
    he: 'כך נקרא, וכתוב אחרת (קרי).',
  },
  xlateRoot: { en: 'Shoresh', he: 'שורש' },
  xlateBaseForm: { en: 'Base form', he: 'צורת יסוד' },
  xlateGrammar: { en: 'Form', he: 'דקדוק' },
  xlateOrigin: { en: 'Origin', he: 'מקור' },
  xlateParts: { en: 'Breakdown', he: 'פירוק' },
  xlateWordByWord: { en: 'Word by word ({n})', he: 'מילה במילה ({n})' },
  translationHide: { en: 'Hide', he: 'הסתרה' },
  translationName: { en: 'English translation', he: 'תרגום' },
  translationShow: { en: 'Show translation', he: 'הצגת התרגום' },
  translationEdition: { en: 'Translation: {edition}', he: 'תרגום: {edition}' },
  translationFallback: { en: 'This translation is in English.', he: 'התרגום באנגלית.' },
  xlateShowWords: { en: 'Word by word', he: 'מילה במילה' },
  xlateHideWords: { en: 'Hide word by word', he: 'הסתרת פירוט מילים' },
  xlateBackToPhrase: { en: 'Back', he: 'חזרה' },
  xlateScopeLabel: { en: 'Translation scope', he: 'טווח התרגום' },
  xlateScopeWord: { en: 'Word', he: 'מילה' },
  xlateScopeSelection: { en: 'Selection', he: 'בחירה' },
  xlateScopeClause: { en: 'Half-verse', he: 'חצי פסוק' },
  xlateScopeVerse: { en: 'Verse', he: 'פסוק' },
  xlateLoading: { en: 'Translating\u2026', he: 'מתרגם…' },
  xlateUnavailable: { en: 'Could not translate this selection.', he: 'לא ניתן לתרגם את הבחירה.' },
  xlateBreakDownLink: { en: 'Grammar & verse translation', he: 'פירוק דקדוקי ותרגום הפסוק' },
  xlateFromEgyptian: { en: 'from Egyptian', he: 'ממצרית' },
  xlateFromPersian: { en: 'from Persian', he: 'מפרסית' },
  xlateFromAkkadian: { en: 'from Akkadian', he: 'מאכדית' },
  xlateFromSumerian: { en: 'from Sumerian', he: 'משומרית' },
  xlateFromGreek: { en: 'from Greek', he: 'מיוונית' },
  xlateFromLatin: { en: 'from Latin', he: 'מלטינית' },
  xlateFromArabic: { en: 'from Arabic', he: 'מערבית' },
  weekly: { en: "This week's reading", he: 'קריאת השבוע' },
  // The guided tour (/tutorial): the card's buttons, the first-visit bar, then each step.
  'tour.help': { en: 'Help', he: 'עזרה' },
  'tour.help.title': { en: 'Open the tour', he: 'פתחו את הסיור' },
  'tour.next': { en: 'Next', he: 'הבא' },
  'tour.back': { en: 'Back', he: 'הקודם' },
  'tour.start': { en: 'Start', he: 'התחלה' },
  'tour.showMe': { en: 'Show me', he: 'הראו לי' },
  'tour.end': { en: 'End tour', he: 'סיום הסיור' },
  'tour.finish': { en: 'Start reading', he: 'התחילו ללמוד' },
  'tour.progress': { en: 'Step {n} of {total}', he: 'שלב {n} מתוך {total}' },
  'tour.banner.text': { en: 'New here?', he: 'חדשים כאן?' },
  'tour.banner.action': { en: 'Take the one-minute tour', he: 'סיור של דקה' },
  'tour.banner.dismiss': { en: 'Dismiss', he: 'סגירה' },
  'tour.welcome.title': { en: 'Learn this page in a minute', he: 'הכירו את הדף בדקה' },
  'tour.welcome.body': {
    en: 'This is a real chapter of the Torah: Genesis 12, where Abram is told to go. You will try a few things on it yourself.',
    he: 'זהו פרק אמיתי מן התורה: בראשית י״ב, "לך לך". תנסו בו בעצמכם כמה דברים.',
  },
  'tour.word.title': { en: 'Click an underlined word', he: 'לחצו על מילה עם קו תחתון' },
  'tour.word.titleMobile': { en: 'Tap an underlined word', he: 'הקישו על מילה עם קו תחתון' },
  'tour.word.body': {
    en: 'Underlined words are rare in Tanach. Try the ringed one, or any other.',
    he: 'מילים עם קו תחתון הן נדירות בתנ״ך. נסו את המילה המוקפת, או כל מילה אחרת.',
  },
  'tour.word.doneTitle': { en: 'What makes this word stand out', he: 'מה מיוחד במילה הזאת' },
  'tour.word.doneBody': {
    en: 'A solid line means the commentators say something about the word here. A dotted line means the word is rare, and the card says how rare. Double-click any other word to translate it.',
    he: 'קו רצוף: המפרשים אומרים כאן משהו על המילה. קו מנוקד: המילה נדירה, והכרטיס מראה עד כמה. לחיצה כפולה על כל מילה אחרת מתרגמת אותה.',
  },
  'tour.word.doneBodyMobile': {
    en: 'A solid line means the commentators say something about the word here. A dotted line means the word is rare, and the card says how rare.',
    he: 'קו רצוף: המפרשים אומרים כאן משהו על המילה. קו מנוקד: המילה נדירה, והכרטיס מראה עד כמה.',
  },
  'tour.verse.title': { en: 'Click a verse number', he: 'לחצו על מספר פסוק' },
  'tour.verse.titleMobile': { en: 'Tap a verse number', he: 'הקישו על מספר פסוק' },
  'tour.verse.body': {
    en: 'The small red letters number the verses. Click the ringed one.',
    he: 'האותיות האדומות הקטנות הן מספרי הפסוקים. לחצו על המוקפת.',
  },
  'tour.verse.bodyMobile': {
    en: 'The small red letters number the verses. Tap the ringed one.',
    he: 'האותיות האדומות הקטנות הן מספרי הפסוקים. הקישו על המוקפת.',
  },
  'tour.verse.doneTitle': { en: 'The commentators on this verse', he: 'המפרשים על הפסוק הזה' },
  'tour.verse.doneBody': {
    en: 'A short summary, then each commentator in turn. The icons beside each verse also show where the Talmud and the Midrash quote it.',
    he: 'סיכום קצר, ואחריו כל מפרש בתורו. הסמלים שלצד כל פסוק מראים גם היכן התלמוד והמדרש מביאים אותו.',
  },
  'tour.verse.doneBodyMobile': {
    en: 'A short summary, then each commentator in turn. Scroll to read them.',
    he: 'סיכום קצר, ואחריו כל מפרש בתורו. גללו כדי לקרוא אותם.',
  },
  'tour.section.title': { en: 'Read a short note on a passage', he: 'קראו הערה קצרה על קטע' },
  'tour.section.body': {
    en: 'The titles in the margin name each passage. Click the ringed one.',
    he: 'הכותרות שבשוליים נותנות שם לכל קטע. לחצו על המוקפת.',
  },
  'tour.section.doneTitle': { en: 'The passage in plain words', he: 'הקטע במילים פשוטות' },
  'tour.section.doneBody': {
    en: 'A few sentences on what happens in these verses, and where they sit in the story.',
    he: 'כמה משפטים על מה שקורה בפסוקים האלה, ועל מקומם בסיפור.',
  },
  'tour.map.title': { en: 'See where it happens', he: 'ראו איפה זה קורה' },
  'tour.map.body': {
    en: 'The buttons above the text are about the whole chapter. Click {geography}.',
    he: 'הכפתורים שמעל הטקסט עוסקים בפרק כולו. לחצו על "{geography}".',
  },
  'tour.map.bodyMobile': {
    en: 'The buttons above the text are about the whole chapter. Tap {geography}.',
    he: 'הכפתורים שמעל הטקסט עוסקים בפרק כולו. הקישו על "{geography}".',
  },
  'tour.map.doneTitle': { en: 'The places in this chapter', he: 'המקומות שבפרק' },
  'tour.map.doneBody': {
    en: 'Abram goes from Haran down to Egypt. The {parsha} button lays out this week’s Torah portion.',
    he: 'אברם יורד מחרן עד מצרים. הכפתור "{parsha}" פורש את פרשת השבוע.',
  },
  'tour.nav.title': { en: 'Go to any chapter', he: 'עברו לכל פרק' },
  'tour.nav.body': {
    en: 'Choose a book and a chapter here. The red button opens this week’s Torah portion. The language buttons change the menus and the notes.',
    he: 'כאן בוחרים ספר ופרק. הכפתור האדום פותח את פרשת השבוע. כפתורי השפה משנים את התפריטים ואת ההערות.',
  },
  'tour.finish.title': { en: 'You are ready', he: 'אתם מוכנים' },
  'tour.finish.body': {
    en: 'The notes are written by AI and can be wrong. To see this tour again, open {more} and choose {help}.',
    he: 'ההערות נכתבות בבינה מלאכותית ועלולות לטעות. כדי לראות שוב את הסיור, פתחו את "{more}" ובחרו "{help}".',
  },
  'tour.finish.contact': {
    en: 'Questions, ideas, or feedback? Feel free to reach out:',
    he: 'שאלות, רעיונות או משוב? אתם מוזמנים לכתוב לי:',
  },
} as const;

/** Every key in the catalog. */
export type MessageKey = keyof typeof messages;

/** Every key in the catalog, for parity tests. */
export const MESSAGE_KEYS = Object.keys(messages) as MessageKey[];

export function t(key: MessageKey, lang: ContentLang): string {
  if (lang === 'fr') return FR[key] ?? messages[key].en;
  if (lang === 'es') return ES[key] ?? messages[key].en;
  if (lang === 'ru') return RU[key] ?? messages[key].en;
  if (lang === 'it') return IT[key] ?? messages[key].en;
  return messages[key][lang];
}

export function checkedWordCount(count: number, lang: ContentLang): string {
  if (count === 1) return t('lensOnce', lang);
  if (count === 2) return t('lensTwice', lang);
  return t('lensTimes', lang).replace('{n}', String(count));
}

/** The label over the card's line about the root: a variant is a form, a name is a kind. */
export function rootFactLabel(kind: RootFact['kind'], lang: ContentLang): string {
  if (kind === 'form') return t('lensFactForm', lang);
  if (kind === 'name') return t('lensFactKind', lang);
  return t('lensFactRoot', lang);
}

/** "twice in Tanach", "17 times in Tanach": the same words for a word's uses and for its root's. */
export function usesInTanach(count: number, lang: ContentLang): string {
  return t('lensInTanach', lang).replace('{n}', checkedWordCount(count, lang));
}

export function morePlacesLabel(count: number, lang: ContentLang): string {
  return t('lensMorePlaces', lang).replace('{n}', String(count));
}

export function sourceCountLabel(count: number, lang: ContentLang): string {
  return count === 1
    ? t('lensSourcesOne', lang)
    : t('lensSources', lang).replace('{n}', String(count));
}

/** What a screen reader calls a sources button: a card can have one for the note and one for the entry. */
export function sourcesButtonName(
  part: 'note' | 'entry',
  count: number,
  lang: ContentLang,
): string {
  return t(part === 'note' ? 'lensSourcesForNote' : 'lensSourcesForEntry', lang).replace(
    '{n}',
    sourceCountLabel(count, lang),
  );
}
