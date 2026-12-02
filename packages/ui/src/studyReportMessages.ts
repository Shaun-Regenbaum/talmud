export type ReportLanguage = 'en' | 'he' | 'fr';
const messages: Record<string, Record<ReportLanguage, string>> = {
  order: { en: 'Sort by', he: 'מיון לפי', fr: 'Trier par' },
  most: { en: 'Most used first', he: 'מהשכיח לנדיר', fr: 'Du plus utilisé au moins utilisé' },
  least: { en: 'Least used first', he: 'מהנדיר לשכיח', fr: 'Du moins utilisé au plus utilisé' },
  openedHint: {
    en: 'For some panels we can count when someone opens them. We do not have a separate signal for when their contents appear.',
    he: 'בחלק מהחלוניות נספרת הפתיחה בלבד. אין דיווח נוסף על הצגת התוכן.',
    fr: 'Pour certains volets, seule l’ouverture est comptée. L’affichage du contenu ne produit pas de signal distinct.',
  },
  morePaths: {
    en: 'Show all action pairs',
    he: 'הצגת כל זוגות הפעולות',
    fr: 'Afficher toutes les paires',
  },
  lessPaths: {
    en: 'Show fewer action pairs',
    he: 'הצגת פחות זוגות פעולות',
    fr: 'Afficher moins de paires',
  },
  mcpRoutes: {
    en: 'See the API routes these tools called',
    he: 'הצגת נתיבי ה־API שאליהם פנו הכלים',
    fr: 'Voir les routes API appelées par ces outils',
  },
  opened: {
    en: 'panel opened',
    he: 'חלונית נפתחה',
    fr: 'volet ouvert',
  },
  unknown: {
    en: 'outcome unknown',
    he: 'תוצאה לא ידועה',
    fr: 'issue inconnue',
  },
  'detail-argument': {
    en: 'Argument explanation',
    he: 'הסבר הסוגיה',
    fr: 'Explication du raisonnement',
  },
  'detail-rabbi': {
    en: 'Sage biography',
    he: 'ביוגרפיה של חכם',
    fr: 'Biographie du sage',
  },
  'detail-place': {
    en: 'Place explanation',
    he: 'הסבר על המקום',
    fr: 'Explication du lieu',
  },
  'detail-halacha': {
    en: 'Halacha explanation',
    he: 'הסבר ההלכה',
    fr: 'Explication de la halakha',
  },
  'detail-aggadata': {
    en: 'Aggadah explanation',
    he: 'הסבר האגדה',
    fr: 'Explication de l’aggada',
  },
  'detail-pesuk': {
    en: 'Verse explanation',
    he: 'הסבר הפסוק',
    fr: 'Explication du verset',
  },
  'detail-rishonim': {
    en: 'Commentary explanation',
    he: 'הסבר הפרשנות',
    fr: 'Explication du commentaire',
  },
  sages: {
    en: 'Sage directory',
    he: 'רשימת החכמים',
    fr: 'Répertoire des sages',
  },
  stories: {
    en: 'Stories',
    he: 'סיפורים',
    fr: 'Récits',
  },
  compare: {
    en: 'Compare texts',
    he: 'השוואת טקסטים',
    fr: 'Comparer les textes',
  },
  tutorial: {
    en: 'Guided tour',
    he: 'סיור מודרך',
    fr: 'Visite guidée',
  },
  'argument-map': {
    en: 'Argument graph',
    he: 'תרשים הסוגיה',
    fr: 'Carte des arguments',
  },
  spine: {
    en: 'Text outline',
    he: 'מבנה הטקסט',
    fr: 'Structure du texte',
  },
  'word-lens': {
    en: 'Word details',
    he: 'פרטי מילה',
    fr: 'Détails du mot',
  },
  'typed-answer': {
    en: 'Personal question',
    he: 'שאלה אישית',
    fr: 'Question personnelle',
  },
  'starter-answer': {
    en: 'Suggested daf question',
    he: 'שאלה מוצעת לדף',
    fr: 'Question proposée sur le daf',
  },
  window: {
    en: 'Last 7 days, including today (UTC).',
    he: 'שבעת הימים האחרונים, כולל היום (UTC).',
    fr: 'Sept derniers jours, aujourd’hui compris (UTC).',
  },
  app: {
    en: 'Reader',
    he: 'יישום',
    fr: 'Lecteur',
  },
  layout: {
    en: 'View',
    he: 'תצוגה',
    fr: 'Affichage',
  },
  ui: {
    en: 'All reader screens',
    he: 'כל מסכי הקוראים',
    fr: 'Tous les écrans',
  },
  mobile: {
    en: 'Mobile layout',
    he: 'מסך קטן',
    fr: 'Petit écran',
  },
  desktop: {
    en: 'Desktop layout',
    he: 'מסך רחב',
    fr: 'Grand écran',
  },
  mcp: {
    en: 'MCP tool calls',
    he: 'קריאות לכלי MCP',
    fr: 'Appels d’outils MCP',
  },
  noData: {
    en: 'No study counts for this selection yet.',
    he: 'עדיין אין נתונים לבחירה זו.',
    fr: 'Aucune donnée pour cette sélection.',
  },
  features: {
    en: 'Which features did people use?',
    he: 'באילו כלים השתמשו?',
    fr: 'Quels outils ont été utilisés ?',
  },
  feature: {
    en: 'Feature',
    he: 'כלי',
    fr: 'Outil',
  },
  count: {
    en: 'Attempts',
    he: 'ניסיונות',
    fr: 'Essais',
  },
  ready: {
    en: 'ready',
    he: 'תוצאה זמינה',
    fr: 'résultat disponible',
  },
  failed: {
    en: 'failed',
    he: 'כשל',
    fr: 'échec',
  },
  empty: {
    en: 'no content',
    he: 'אין תוכן',
    fr: 'sans contenu',
  },
  timeout: {
    en: 'timed out',
    he: 'פג הזמן',
    fr: 'délai dépassé',
  },
  left: {
    en: 'left before the result',
    he: 'עזבו לפני קבלת תוצאה',
    fr: 'départ avant le résultat',
  },
  slow: {
    en: 'took 3 seconds or more',
    he: 'ארכו 3 שניות לפחות',
    fr: 'ont pris au moins 3 secondes',
  },
  paths: {
    en: 'Which actions follow each other?',
    he: 'אילו פעולות באות זו אחר זו?',
    fr: 'Quelles actions se suivent ?',
  },
  path: {
    en: 'Consecutive actions',
    he: 'פעולות עוקבות',
    fr: 'Actions consécutives',
  },
  reader: {
    en: 'Open the text',
    he: 'פתיחת הטקסט',
    fr: 'Ouvrir le texte',
  },
  next: {
    en: 'Next page',
    he: 'העמוד הבא',
    fr: 'Page suivante',
  },
  argument: {
    en: 'Argument',
    he: 'מהלך הסוגיה',
    fr: 'Argument',
  },
  halacha: {
    en: 'Halacha',
    he: 'הלכה',
    fr: 'Halakha',
  },
  chart: {
    en: 'Chart',
    he: 'תרשים',
    fr: 'Tableau',
  },
  aggadata: {
    en: 'Aggadah',
    he: 'אגדה',
    fr: 'Aggada',
  },
  yerushalmi: {
    en: 'Jerusalem Talmud',
    he: 'תלמוד ירושלמי',
    fr: 'Talmud de Jérusalem',
  },
  pesuk: {
    en: 'Quoted verse',
    he: 'פסוק מצוטט',
    fr: 'Verset cité',
  },
  rabbi: {
    en: 'Sage',
    he: 'חכם',
    fr: 'Sage',
  },
  'source-person': {
    en: 'Person in a source',
    he: 'דמות במקור',
    fr: 'Personne citée',
  },
  place: {
    en: 'Place',
    he: 'מקום',
    fr: 'Lieu',
  },
  'voice-group': {
    en: 'Group of speakers',
    he: 'קבוצת דוברים',
    fr: 'Groupe d’intervenants',
  },
  rishonim: {
    en: 'Commentary',
    he: 'פרשנות',
    fr: 'Commentaire',
  },
  'argument-overview': {
    en: 'Argument overview',
    he: 'סקירת הסוגיה',
    fr: 'Vue d’ensemble de la discussion',
  },
  'daf-background': {
    en: 'Page background',
    he: 'רקע לדף',
    fr: 'Contexte de la page',
  },
  tidbit: {
    en: 'Did you know?',
    he: 'הידעתם?',
    fr: 'Le saviez-vous ?',
  },
  questions: {
    en: 'Questions panel',
    he: 'חלונית שאלות',
    fr: 'Questions',
  },
  biyun: {
    en: 'In-depth study',
    he: 'עיון',
    fr: 'Étude approfondie',
  },
  geography: {
    en: 'Geography',
    he: 'גאוגרפיה',
    fr: 'Géographie',
  },
  explanation: {
    en: 'Passage explanation',
    he: 'הסבר הקטע',
    fr: 'Explication du passage',
  },
  answer: {
    en: 'Open an answer',
    he: 'פתיחת תשובה',
    fr: 'Ouvrir une réponse',
  },
  gemara: {
    en: 'Talmud source',
    he: 'מקור בתלמוד',
    fr: 'Source talmudique',
  },
  midrash: {
    en: 'Midrash source',
    he: 'מקור במדרש',
    fr: 'Source midrachique',
  },
  note: {
    en: 'Section note',
    he: 'הערה לקטע',
    fr: 'Note de section',
  },
  translation: {
    en: 'Word translation',
    he: 'תרגום מילה',
    fr: 'Traduction d’un mot',
  },
  parsha: {
    en: 'Weekly portion',
    he: 'פרשת השבוע',
    fr: 'Section hebdomadaire',
  },
  return: {
    en: 'Return to the chapter',
    he: 'חזרה לפרק',
    fr: 'Revenir au chapitre',
  },
  search: {
    en: 'Search available routes',
    he: 'חיפוש נתיבים זמינים',
    fr: 'Rechercher des routes',
  },
  execute: {
    en: 'Run a tool request',
    he: 'הפעלת בקשת כלי',
    fr: 'Exécuter une requête',
  },
  'page-shown': {
    en: 'Text available',
    he: 'הטקסט זמין',
    fr: 'Texte disponible',
  },
  'mark-open': {
    en: 'Opened a marked passage or its panel',
    he: 'נפתח קטע מסומן או חלונית שלו',
    fr: 'Passage marqué ou volet ouvert',
  },
  'mark-ready': {
    en: 'Explanation available',
    he: 'ההסבר זמין',
    fr: 'Explication disponible',
  },
  'question-open': {
    en: 'Opened a question',
    he: 'נפתחה שאלה',
    fr: 'Question ouverte',
  },
  'answer-ready': {
    en: 'Answer available',
    he: 'התשובה זמינה',
    fr: 'Réponse disponible',
  },
  'source-open': {
    en: 'Opened a verse source',
    he: 'נפתח מקור לפסוק',
    fr: 'Source d’un verset ouverte',
  },
  'source-ready': {
    en: 'Source text available',
    he: 'טקסט המקור זמין',
    fr: 'Texte de la source disponible',
  },
  'source-return': {
    en: 'Closed the source and returned to the chapter',
    he: 'המקור נסגר והקורא חזר לפרק',
    fr: 'Source fermée et retour au chapitre',
  },
  'next-open': {
    en: 'Chose Next',
    he: 'נבחר העמוד הבא',
    fr: 'Page suivante demandée',
  },
  'next-ready': {
    en: 'Next text available',
    he: 'הטקסט הבא זמין',
    fr: 'Texte suivant disponible',
  },
  heading: {
    en: 'Study activity',
    he: 'פעילות הלימוד',
    fr: 'Activité d’étude',
  },
  both: {
    en: 'Both readers',
    he: 'שני האתרים',
    fr: 'Les deux lecteurs',
  },
  usesHint: {
    en: 'Each opening or tool call counts once. A reader can make several attempts.',
    he: 'כל פתיחה או קריאה לכלי נספרת פעם אחת. קורא אחד יכול לבצע כמה ניסיונות.',
    fr: 'Chaque ouverture ou appel compte une fois. Une personne peut faire plusieurs essais.',
  },
  selectFeature: {
    en: 'Each bar counts openings or tool calls. Choose a feature to see its results.',
    he: 'כל עמודה מונה פתיחות או קריאות לכלי. בחרו כלי כדי לראות מה קרה.',
    fr: 'Chaque barre compte les ouvertures ou appels. Choisissez une fonction pour voir ses résultats.',
  },
  leftHint: {
    en: 'Closing the panel or choosing another item before the result appears counts as leaving early.',
    he: 'סגירת החלונית או בחירה בפריט אחר לפני הופעת התוצאה נספרת כעזיבה מוקדמת.',
    fr: 'Fermer le volet ou choisir un autre élément avant le résultat compte comme un départ anticipé.',
  },
  pairsHint: {
    en: 'Each bar counts how often the second action followed the first.',
    he: 'כל עמודה מראה כמה פעמים הפעולה השנייה באה אחרי הראשונה.',
    fr: 'Chaque barre compte les fois où la deuxième action a suivi la première.',
  },
  whatHappened: {
    en: 'What happened',
    he: 'מה קרה',
    fr: 'Résultats',
  },
  unused: {
    en: 'Features with no recorded use ({n})',
    he: 'כלים ללא שימוש מתועד ({n})',
    fr: 'Outils sans utilisation enregistrée ({n})',
  },
  early: {
    en: 'Most early exits',
    he: 'הכי הרבה עזיבות לפני קבלת תוצאה',
    fr: 'Le plus de départs avant le résultat',
  },
  leftSummary: {
    en: '{n} of {attempts} attempts ended before the result was ready ({pct}%).',
    he: 'ב־{n} מתוך {attempts} ניסיונות הפעולה הסתיימה לפני שהתוצאה הייתה מוכנה ({pct}%).',
    fr: 'Dans {n} essais sur {attempts}, le lecteur a quitté la vue avant le résultat ({pct} %).',
  },
  journeys: {
    en: 'How far did readers get?',
    he: 'עד לאן הגיעו הקוראים?',
    fr: 'Jusqu’où vont les lecteurs ?',
  },
  pagesHint: {
    en: 'Each step counts pages that reached it in order. Reloading starts a new page view.',
    he: 'כל שלב מונה צפיות בדף שהגיעו אליו לפי הסדר. טעינה מחדש מתחילה צפייה חדשה.',
    fr: 'Chaque étape compte les pages qui y sont arrivées dans l’ordre. Recharger démarre une nouvelle vue.',
  },
  talmudPath: {
    en: 'Talmud · From a marked passage to an answer',
    he: 'תלמוד · מקטע מסומן לתשובה',
    fr: 'Talmud · D’un passage marqué à une réponse',
  },
  tanachPath: {
    en: 'Tanach · Open a verse source and return',
    he: 'תנ״ך · פתיחת מקור לפסוק וחזרה לפרק',
    fr: 'Tanakh · Ouvrir une source et revenir au chapitre',
  },
  nextPath: {
    en: 'Continue to the next page',
    he: 'המשך לעמוד הבא',
    fr: 'Passer à la page suivante',
  },
  through: {
    en: 'Page views started · {pages}  /  Reached the last step · {n}',
    he: 'צפיות בדף שהחלו · {pages}  /  הגיעו לשלב האחרון · {n}',
    fr: 'Vues commencées · {pages}  /  Dernière étape atteinte · {n}',
  },
  noPages: {
    en: 'No page views recorded',
    he: 'אין צפיות מתועדות בדף',
    fr: 'Aucune vue enregistrée',
  },
};

export function studyText(
  lang: ReportLanguage,
  key: string,
  values: Record<string, string | number> = {},
) {
  const value = messages[key]?.[lang] ?? key;
  return value.replace(/\{(\w+)\}/g, (match, k: string) => String(values[k] ?? match));
}
