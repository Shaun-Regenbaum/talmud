/**
 * Curated catalog of verifiable archaeological finds, inscriptions, ancient
 * manuscripts, and Ancient Near Eastern historical parallels tied to specific
 * chapters of Tanach.
 *
 * Shared by both the client (to know deterministically which chapters carry
 * real historical material, to render verified photos, quotes, dates, museum
 * provenance, and verse highlights immediately, and to power /archaeology) and
 * the worker (as the sole source of finds the `archaeology` producer may cite).
 * Keeping the catalog deterministic makes invented inscriptions or fake museum
 * pieces structurally impossible.
 */

export type ArchaeologyKind = 'direct' | 'manuscript' | 'background';
export type ArchaeologyEra =
  | 'bronze'
  | 'iron1'
  | 'iron2'
  | 'babylonian'
  | 'persian'
  | 'second-temple';

export const ARCHAEOLOGY_ERAS: readonly ArchaeologyEra[] = [
  'bronze',
  'iron1',
  'iron2',
  'babylonian',
  'persian',
  'second-temple',
];

export interface ArchaeologyChapterLink {
  book: string;
  chapters: readonly number[];
  /** Specific verses in a chapter highlighted when the reader clicks this find. */
  verses?: Readonly<Record<number, readonly number[]>>;
}

export interface ArchaeologyQuote {
  /** Short original-language excerpt (Paleo-Hebrew / Hebrew / Aramaic) when available. */
  original?: string;
  en: string;
  he: string;
  sourceEn: string;
  sourceHe: string;
}

export interface ArchaeologyFind {
  id: string;
  kind: ArchaeologyKind;
  era: ArchaeologyEra;
  /** Approximate year for timeline sorting (negative = BCE, positive = CE). */
  sortYear: number;
  /** Excavation or provenance coordinates for the Archaeology map. */
  lat: number;
  lng: number;
  nameEn: string;
  nameHe: string;
  dateEn: string;
  dateHe: string;
  whereEn: string;
  whereHe: string;
  /** Short verified factual description of the artifact or historical source. */
  factEn: string;
  factHe: string;
  /** Real quoted excerpt from the inscription, tablet, or manuscript. */
  quote?: ArchaeologyQuote;
  /** Verified Wikimedia Commons museum/site photo URL. */
  imageUrl?: string;
  /** Public reference URL (museum catalog or encyclopedia entry). */
  url: string;
  /** Chapters (and optional verse highlights) this find illuminates. */
  chapters: readonly ArchaeologyChapterLink[];
}

export const ARCHAEOLOGY_CATALOG: readonly ArchaeologyFind[] = [
  {
    id: 'ebla-tablets',
    kind: 'background',
    era: 'bronze',
    sortYear: -2350,
    lat: 35.798,
    lng: 36.798,
    nameEn: 'Ebla Royal Archives',
    nameHe: 'ארכיון אבלה',
    dateEn: 'c. 2500–2250 BCE',
    dateHe: 'בערך 2500–2250 לפנה״ס',
    whereEn: 'Tell Mardikh, Syria · National Museum of Aleppo',
    whereHe: 'תל מרדיח, סוריה · מוזיאון חלב',
    factEn:
      'Over 17,000 cuneiform tablets in Eblaite and Sumerian revealing an early urban West Semitic kingdom in northern Syria with trade links across the Levant, personal names built from familiar Semitic roots, and treaty diplomacy centuries before the patriarchal period.',
    factHe:
      'למעלה מ־17,000 לוחות בכתב יתדות המתעדים ממלכה שמית־מערבית קדומה בצפון סוריה, קשרי מסחר בלבנט, שמות שמיים קדומים וחוזים מדיניים מאות שנים לפני תקופת האבות.',
    chapters: [
      {
        book: 'Genesis',
        chapters: [10, 14],
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Ebla_tablets',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Calco_di_tavoletta_in_terracotta_da_Ebla_-_Museo_d%27Arte_Orientale_Roma.jpg/960px-Calco_di_tavoletta_in_terracotta_da_Ebla_-_Museo_d%27Arte_Orientale_Roma.jpg',
  },
  {
    id: 'lament-for-ur',
    kind: 'background',
    era: 'bronze',
    sortYear: -2000,
    lat: 30.962,
    lng: 46.103,
    nameEn: 'Lament for Ur',
    nameHe: 'קינת אור',
    dateEn: 'c. 2000 BCE',
    dateHe: 'בערך 2000 לפנה״ס',
    whereEn: 'Nippur & Ur, Iraq · Penn Museum & Louvre',
    whereHe: 'ניפור ואור, עיראק · מוזיאון פן והלובר',
    factEn:
      'Sumerian lament over the destruction of the city of Ur and the ruin of its temple. It shows how the ancient world mourned a fallen city: the city weeps like a woman, her streets lie empty, and her sanctuary is broken, the same pictures with which Lamentations mourns Jerusalem.',
    factHe:
      'קינה שומרית על חורבן העיר אור ועל מקדשה החרב. היא מראה כיצד קונן העולם הקדום על עיר שנפלה: העיר בוכה כאישה, רחובותיה ריקים ומקדשה הרוס, אותן תמונות שבהן מגילת איכה מקוננת על ירושלים.',
    quote: {
      en: 'O city, a bitter lament has been set up as your lament; in its streets where feasts were held, scattered they lay.',
      he: 'הוי עיר, קינה מרה הוקמה לך; ברחובותיה שבהם נערכו משתאות, מוטלים הם פזורים.',
      sourceEn: 'Lament for Ur, lines 215–218',
      sourceHe: 'קינת אור, שורות 215–218',
    },
    chapters: [
      {
        book: 'Lamentations',
        chapters: [1, 2, 4],
        verses: {
          '1': [1, 2, 4],
          '2': [1, 7, 11],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Lament_for_Ur',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/01/Lament_for_ur_%28cropped%29.JPG/960px-Lament_for_ur_%28cropped%29.JPG',
  },
  {
    id: 'beni-hasan-tomb',
    kind: 'background',
    era: 'bronze',
    sortYear: -1890,
    lat: 27.929,
    lng: 30.875,
    nameEn: 'Beni Hasan Tomb Painting (Khnumhotep II)',
    nameHe: 'ציור הקבר בבני חסן (ח׳נומחותפ השני)',
    dateEn: 'c. 1890 BCE (12th Dynasty)',
    dateHe: 'בערך 1890 לפנה״ס (השושלת ה־12)',
    whereEn: 'Beni Hasan, Middle Egypt',
    whereHe: 'בני חסן, מצרים התיכונה',
    factEn:
      'Wall painting showing a caravan of 37 Semitic ("Aamu") travelers in multicolored woven garments arriving in Egypt with donkeys, lyres, and eye-paint trade goods during the Middle Kingdom—a rare visual window onto Canaanite migration into Egypt.',
    factHe:
      'ציור קיר המתאר שיירה של 37 שמיים לבושים בבגדים צבעוניים היורדים למצרים עם חמורים, נבלים וסחורות בימי הממלכה התיכונה — הצצה חזותית נדירה לתנועת כנענים למצרים.',
    chapters: [
      {
        book: 'Genesis',
        chapters: [12, 37, 42, 46],
        verses: {
          '12': [10],
          '37': [3, 25],
          '42': [1, 2, 3],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Beni_Hasan',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/37/Exterior_view_of_tombs_of_Khety_and_Barquet_III.JPG/960px-Exterior_view_of_tombs_of_Khety_and_Barquet_III.JPG',
  },
  {
    id: 'etemenanki-ziggurat',
    kind: 'background',
    era: 'bronze',
    sortYear: -1800,
    lat: 32.536,
    lng: 44.421,
    nameEn: 'Etemenanki Ziggurat of Babylon',
    nameHe: 'הזיגוראת אתמנאנכי בבבל',
    dateEn: '2nd–1st millennium BCE',
    dateHe: 'האלף השני–הראשון לפנה״ס',
    whereEn: 'Babylon, Iraq',
    whereHe: 'בבל, עיראק',
    factEn:
      'Babylon’s stepped mudbrick temple-tower ("house of the foundation of heaven and earth"), built with baked brick and bitumen mortar—the same building materials named in Genesis 11:3.',
    factHe:
      'מגדל המקדש המדורג בבבל ("בית יסוד שמים וארץ"), שנבנה מלבנים שרופות וחומר (ביטומן) — אותם חומרי בנייה הנזכרים בבראשית י״א:ג.',
    chapters: [
      {
        book: 'Genesis',
        chapters: [11],
        verses: {
          '11': [3, 4, 9],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Etemenanki',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/8/83/Etemenanki_drawing.gif',
  },
  {
    id: 'mari-letters',
    kind: 'background',
    era: 'bronze',
    sortYear: -1780,
    lat: 34.55,
    lng: 40.89,
    nameEn: 'Mari Royal Archives',
    nameHe: 'ארכיון מארי',
    dateEn: 'c. 1810–1760 BCE',
    dateHe: 'בערך 1810–1760 לפנה״ס',
    whereEn: 'Tell Hariri, Syria · Louvre & National Museum of Aleppo',
    whereHe: 'תל חרירי, סוריה · הלובר ומוזיאון חלב',
    factEn:
      'Over 20,000 Akkadian tablets from the Euphrates trade city of Mari documenting Amorite pastoral tribes, animal-slaughter covenant rituals, and place and personal names echoing the patriarchal era (Haran, Nahor, Benjaminite tribes).',
    factHe:
      'למעלה מ־20,000 לוחות אכדיים מממלכת מארי שעל הפרת המתעדים שבטים אמוריים נודדים, טקסי ברית ושמות מקומות ואישים מן המרחב של תקופת האבות (חרן, נחור).',
    chapters: [
      {
        book: 'Genesis',
        chapters: [11, 12, 14, 15, 24],
        verses: {
          '11': [31],
          '15': [9, 10, 17],
          '24': [10],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Mari,_Syria',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4b/MariZiggurat.jpg/960px-MariZiggurat.jpg',
  },
  {
    id: 'code-of-hammurabi',
    kind: 'background',
    era: 'bronze',
    sortYear: -1755,
    lat: 32.189,
    lng: 48.258,
    nameEn: 'Code of Hammurabi & Laws of Eshnunna',
    nameHe: 'חוקי חמורבי וחוקי אשנונה',
    dateEn: 'c. 1770–1750 BCE',
    dateHe: 'בערך 1770–1750 לפנה״ס',
    whereEn: 'Susa & Tell Harmal · Louvre & Iraq Museum',
    whereHe: 'שושן ותל חרמל · הלובר ומוזיאון עיראק',
    factEn:
      'Babylonian casuistic law collections sharing classic cases with Exodus 21–22 (the goring ox, injury compensation, debt servitude) while diverging sharply on class-based penalties and capital punishment for property theft.',
    factHe:
      'קובצי חוקים בבליים הכוללים מקרים דומים למשפטים בשמות כ״א–כ״ב (שור נגח, נזקי גוף, עבדות חוב), תוך פער חד בענישה המעמדית ובעונש מוות על גניבת רכוש.',
    quote: {
      en: 'If an ox is known to gore and its owner was warned, yet did not blunt its horns or tie it up, and it gores a free person to death, he shall pay half a mina of silver.',
      he: 'אם שור נגח הוא והתרו בבעליו ולא שמרנו והמית בן חורין, ישלם חצי מנה כסף.',
      sourceEn: 'Code of Hammurabi §251 (compare Exodus 21:29–30)',
      sourceHe: 'חוקי חמורבי §251 (השוו לשמות כ״א:כ״ט–ל׳)',
    },
    chapters: [
      {
        book: 'Exodus',
        chapters: [21, 22, 23],
        verses: {
          '21': [2, 23, 24, 28, 29, 35],
          '22': [1, 2, 6],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Code_of_Hammurabi',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/64/P1050763_Louvre_code_Hammurabi_face_rwk.JPG/960px-P1050763_Louvre_code_Hammurabi_face_rwk.JPG',
  },
  {
    id: 'papyrus-brooklyn',
    kind: 'background',
    era: 'bronze',
    sortYear: -1740,
    lat: 25.7,
    lng: 32.65,
    nameEn: 'Papyrus Brooklyn 35.1446 (Semitic Servants List)',
    nameHe: 'פפירוס ברוקלין 35.1446 (רשימת עבדים שמיים)',
    dateEn: 'c. 1740 BCE (13th Dynasty)',
    dateHe: 'בערך 1740 לפנה״ס (השושלת ה־13)',
    whereEn: 'Thebes, Egypt · Brooklyn Museum',
    whereHe: 'תבאי, מצרים · מוזיאון ברוקלין',
    factEn:
      'Egyptian estate register listing 95 household servants in Upper Egypt, over half of them Semitic ("Asiatic") workers bearing recognizable West Semitic names including Shiphrah (Shifra, the name of a Hebrew midwife in Exodus 1:15), Menahem, and Asher.',
    factHe:
      'רשימת משק מצרית המונה 95 עבדים ושפחות, יותר ממחציתם שמיים בעלי שמות מוכרים ובהם "שפרה" (כשם המיילדת העברייה בשמות א׳:ט״ו), מנחם ואשר.',
    chapters: [
      {
        book: 'Genesis',
        chapters: [39],
        verses: {
          '39': [1, 2, 4],
        },
      },
      {
        book: 'Exodus',
        chapters: [1],
        verses: {
          '1': [15],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Papyrus_Brooklyn_35.1446',
  },
  {
    id: 'gilgamesh-flood',
    kind: 'background',
    era: 'bronze',
    sortYear: -1650,
    lat: 36.36,
    lng: 43.15,
    nameEn: 'Epic of Gilgamesh (Tablet XI) & Atrahasis',
    nameHe: 'עלילות גילגמש (לוח 11) ואתרחסיס',
    dateEn: 'c. 18th–7th c. BCE',
    dateHe: 'המאות ה־18–7 לפנה״ס',
    whereEn: 'Nineveh (Library of Ashurbanipal) · British Museum',
    whereHe: 'נינווה (ספריית אשורבניפל) · המוזיאון הבריטי',
    factEn:
      'Mesopotamian flood tablets in which a survivor builds a pitched boat, survives a deluge, releases a dove and a raven, and offers a sacrifice—differing sharply from Genesis in why the flood happens.',
    factHe:
      'לוחות מבול ממסופוטמיה שבהם ניצול בונה תיבה מזופתת, משלח יונה ועורב ומקריב קורבן — אך מניעי המבול בהם (רעש אנושי וגחמות אלים) שונים מן הטיעון המוסרי בבראשית.',
    quote: {
      en: 'I brought out a dove and set it free; the dove went off and came back to me—no perch was visible so it circled back.',
      he: 'הוצאתי יונה ושילחתי אותה; הלכה היונה ושבה אליי — לא מצאה מנוח ותשב.',
      sourceEn: 'Epic of Gilgamesh, Tablet XI, lines 146–148',
      sourceHe: 'עלילות גילגמש, לוח 11, שורות 146–148',
    },
    chapters: [
      {
        book: 'Genesis',
        chapters: [6, 7, 8, 9],
        verses: {
          '6': [14],
          '8': [7, 8, 9, 20, 21],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Gilgamesh_flood_myth',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5b/British_Museum_Flood_Tablet_1.jpg/960px-British_Museum_Flood_Tablet_1.jpg',
  },
  {
    id: 'hittite-laws',
    kind: 'background',
    era: 'bronze',
    sortYear: -1600,
    lat: 40.019,
    lng: 34.615,
    nameEn: 'Hittite Laws & Land-Sale Customs',
    nameHe: 'חוקי החיתים ודיני מכירת שדה',
    dateEn: 'c. 1650–1500 BCE',
    dateHe: 'בערך 1650–1500 לפנה״ס',
    whereEn: 'Hattusa (Boğazkale), Turkey · Museum of Anatolian Civilizations',
    whereHe: 'חתושש, טורקיה · המוזיאון לתרבויות אנטוליה',
    factEn:
      'Hittite legal tablets specify that buying an entire estate transfers feudal land-tax duties along with the field, while buying only a portion leaves obligations with the seller—and land deeds painstakingly count the trees on the plot, illuminating Abraham’s negotiation with Ephron the Hittite in Genesis 23.',
    factHe:
      'לוחות החוק החיתיים מבחינים בין רכישת חלקה חלקית לרכישת כל השדה כולל החובות המלכותיות, ומונה את העצים שבגבול השדה — רקע מאיר למשא ומתן של אברהם עם עפרון החיתי בבראשית כ״ג.',
    chapters: [
      {
        book: 'Genesis',
        chapters: [23],
        verses: {
          '23': [8, 9, 11, 17, 18],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Hittite_laws',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/Hittite_Cuneiform_Tablet-_Legal_Deposition%28%3F%29.jpg/960px-Hittite_Cuneiform_Tablet-_Legal_Deposition%28%3F%29.jpg',
  },
  {
    id: 'nuzi-tablets',
    kind: 'background',
    era: 'bronze',
    sortYear: -1450,
    lat: 35.37,
    lng: 44.25,
    nameEn: 'Nuzi Tablets',
    nameHe: 'לוחות נוזי',
    dateEn: 'c. 15th–14th c. BCE',
    dateHe: 'המאות ה־15–14 לפנה״ס',
    whereEn: 'Yorghan Tepe (near Kirkuk, Iraq) · Harvard Museum of the Ancient Near East',
    whereHe: 'יורגאן טפה (ליד כירכוכ, עיראק) · מוזיאון הרווארד',
    factEn:
      'Hurrian family-law contracts recording customs such as adopting a household steward as heir when childless, a barren wife providing a handmaid, and household figurines (teraphim) tied to family inheritance.',
    factHe:
      'חוזי משפחה חוריים המתעדים מנהגים כמו אימוץ בן בית כיורש בהיעדר בנים, מסירת שפחה בידי אישה עקרה, ופסלוני בית הקשורים לירושה המשפחתית.',
    chapters: [
      {
        book: 'Genesis',
        chapters: [15, 16, 25, 31],
        verses: {
          '15': [2, 3],
          '16': [2],
          '31': [19, 30],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Nuzi',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9c/Legal_dispute_over_land_-_Nuzi.jpg/960px-Legal_dispute_over_land_-_Nuzi.jpg',
  },
  {
    id: 'amarna-letters',
    kind: 'background',
    era: 'bronze',
    sortYear: -1350,
    lat: 27.645,
    lng: 30.899,
    nameEn: 'Amarna Letters',
    nameHe: 'מכתבי אל־עמארנה',
    dateEn: 'c. 1360–1332 BCE',
    dateHe: 'בערך 1360–1332 לפנה״ס',
    whereEn: 'Tell el-Amarna, Egypt · British Museum, Pergamon & Cairo',
    whereHe: 'תל אל־עמארנה, מצרים · המוזיאון הבריטי, פרגמון וקהיר',
    factEn:
      'Diplomatic clay tablets from Canaanite rulers of Jerusalem (Abdi-Heba), Hazor, Lachish, Gezer, and Shechem writing to Pharaoh about local rivalries and raids by groups called "Habiru"—illuminating Late Bronze Age Canaan.',
    factHe:
      'לוחות דיפלומטיים משליטי ערי כנען (ירושלים, חצור, לכיש, גזר ושכם) אל פרעה על מאבקים מקומיים וקבוצות ה"חבירו" — תיעוד חי של כנען בסוף תקופת הברונזה המאוחרת.',
    quote: {
      en: 'The Habiru are now capturing all the cities of the king; not a single ruler remains to the king my lord—all are lost.',
      he: 'החבירו לוכדים עתה את כל ערי המלך; לא נותר אף שליט אחד למלך אדוני — כולם אבדו.',
      sourceEn: 'Amarna Letter EA 286 (Abdi-Heba of Jerusalem)',
      sourceHe: 'מכתב אל־עמארנה EA 286 (עבדי־חבה מושל ירושלים)',
    },
    chapters: [
      {
        book: 'Joshua',
        chapters: [10, 11, 12],
        verses: {
          '10': [1, 3],
          '11': [1],
        },
      },
      {
        book: 'Judges',
        chapters: [1, 9],
        verses: {
          '1': [8, 21],
          '9': [1, 2],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Amarna_letters',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d3/Five_Amarna_letters_on_display_at_the_British_Museum%2C_LondonA.jpg/960px-Five_Amarna_letters_on_display_at_the_British_Museum%2C_LondonA.jpg',
  },
  {
    id: 'ugaritic-poetry',
    kind: 'background',
    era: 'bronze',
    sortYear: -1300,
    lat: 35.602,
    lng: 35.785,
    nameEn: 'Ugaritic Tablets from Ras Shamra',
    nameHe: 'לוחות אוגרית מראס שמרה',
    dateEn: 'c. 14th–12th c. BCE',
    dateHe: 'המאות ה־14–12 לפנה״ס',
    whereEn: 'Ugarit, Syria · Louvre & National Museum of Damascus',
    whereHe: 'אוגרית, סוריה · הלובר ומוזיאון דמשק',
    factEn:
      'Poems in Ugaritic, a language so close to the Hebrew of Tanach that they have helped explain some of its rarest words. They are built of the same paired poetic lines, name the sea-monster Leviathan ("Litan, the fleeing serpent"), and picture a storm breaking over Lebanon and Sirion. In Psalms, Isaiah, and Job these images praise the God of Israel alone, who rules the sea and everything in it.',
    factHe:
      'שירים באוגריתית, שפה קרובה כל כך ללשון התנ״ך עד שסייעה לבאר כמה ממילותיו הנדירות. יש בהם אותה תקבולת שירית, "לויתן נחש בריח" ותיאור סערה מעל הלבנון ושריון. בתהלים, בישעיהו ובאיוב הדימויים האלה משבחים את ה׳ לבדו, המושל בים ובכל אשר בו.',
    quote: {
      en: 'Though you smote Litan the fleeing serpent, finished off the twisting serpent, the tyrant with seven heads…',
      he: 'כי הכית את לותן נחש בריח, כילית את נחש עקלתון, שליט שבעת הראשים…',
      sourceEn: 'Ugaritic Baal Cycle, KTU 1.5 I 1–3 (compare Isaiah 27:1 & Psalm 74:14)',
      sourceHe: 'עלילות בעל מאוגרית (השוו לישעיהו כ״ז:א ותהלים ע״ד:י״ד)',
    },
    chapters: [
      {
        book: 'Psalms',
        chapters: [29, 74, 89],
        verses: {
          '29': [3, 5, 6],
          '74': [13, 14],
        },
      },
      {
        book: 'Isaiah',
        chapters: [27],
        verses: {
          '27': [1],
        },
      },
      {
        book: 'Job',
        chapters: [26],
        verses: {
          '26': [12, 13],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Ugaritic_texts',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d1/P1180250_Louvre_Langue_ougaritique_Tablette_poeme_mythologique_AO16641_et_16642_rwk.jpg/960px-P1180250_Louvre_Langue_ougaritique_Tablette_poeme_mythologique_AO16641_et_16642_rwk.jpg',
  },
  {
    id: 'pi-ramesses-delta',
    kind: 'background',
    era: 'bronze',
    sortYear: -1250,
    lat: 30.8,
    lng: 31.83,
    nameEn: 'Pi-Ramesses (Qantir) & Ramesside Brick Records',
    nameHe: 'פר־רעמסס (קנטיר) ותעודות ייצור הלבנים',
    dateEn: 'c. 1279–1213 BCE (19th Dynasty)',
    dateHe: 'בערך 1279–1213 לפנה״ס (השושלת ה־19)',
    whereEn: 'Eastern Nile Delta, Egypt · Louvre & British Museum',
    whereHe: 'מזרח דלתת הנילוס · הלובר והמוזיאון הבריטי',
    factEn:
      'Excavations at Qantir uncovered Ramesses II’s massive Delta capital Pi-Ramesses; contemporary Egyptian documents (Papyrus Anastasi III–IV, Louvre leather roll) record state mudbrick quotas and complaints about shortages of straw.',
    factHe:
      'חפירות בקנטיר חשפו את פר־רעמסס, בירתו העצומה של רעמסס השני בדלתא; תעודות מצריות בנות התקופה (פפירוסי אנסטסי ומגילת העור בלובר) מתעדות מכסות לבני בוץ ותלונות על מחסור בתבן.',
    quote: {
      en: 'There is no one to mold bricks, and there is no straw in the neighborhood.',
      he: 'אין איש ללבון לבנים, ואין תבן בסביבה.',
      sourceEn: 'Papyrus Anastasi IV, 12:5 (compare Exodus 5:7–16)',
      sourceHe: 'פפירוס אנסטסי IV, י״ב:5 (השוו לשמות ה׳:ז–ט״ז)',
    },
    chapters: [
      {
        book: 'Exodus',
        chapters: [1, 5, 12],
        verses: {
          '1': [11, 14],
          '5': [7, 8, 10, 16],
          '12': [37],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Pi-Ramesses',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Kolossalstatue_Qantir.JPG/960px-Kolossalstatue_Qantir.JPG',
  },
  {
    id: 'tel-hazor',
    kind: 'direct',
    era: 'bronze',
    sortYear: -1230,
    lat: 33.017,
    lng: 35.568,
    nameEn: 'Tel Hazor Excavations',
    nameHe: 'חפירות תל חצור',
    dateEn: '13th–8th c. BCE',
    dateHe: 'המאות ה־13–8 לפנה״ס',
    whereEn: 'Upper Galilee, Israel',
    whereHe: 'הגליל העליון, ישראל',
    factEn:
      'Canaan’s largest city ("formerly the head of all those kingdoms", Joshua 11:10) shows a massive 13th-century BCE conflagration of its royal acropolis and later Iron Age six-chambered fortification gates.',
    factHe:
      'העיר הכנענית הגדולה ביותר ("כי חצור לפנים היא ראש כל הממלכות האלה") ובה שכבת שריפה אדירה במצודת המלוכה במאה ה־13 לפנה״ס ושערים מבוצרים בני שישה תאים מתקופת הברזל.',
    chapters: [
      {
        book: 'Joshua',
        chapters: [11],
        verses: {
          '11': [1, 10, 11, 13],
        },
      },
      {
        book: 'Judges',
        chapters: [4],
        verses: {
          '4': [2, 17],
        },
      },
      {
        book: 'I Kings',
        chapters: [9],
        verses: {
          '9': [15],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Tel_Hazor',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e9/Hatzor-HouseofPillars.jpg/960px-Hatzor-HouseofPillars.jpg',
  },
  {
    id: 'merneptah-stele',
    kind: 'direct',
    era: 'bronze',
    sortYear: -1208,
    lat: 25.72,
    lng: 32.61,
    nameEn: 'Merneptah Stele (Israel Stele)',
    nameHe: 'מצבת מרנפתח (מצבת ישראל)',
    dateEn: 'c. 1208 BCE',
    dateHe: 'בערך 1208 לפנה״ס',
    whereEn: 'Thebes · Egyptian Museum, Cairo',
    whereHe: 'תבאי · המוזיאון המצרי בקהיר',
    factEn:
      'Granite victory inscription of Pharaoh Merneptah containing the earliest known extra-biblical mention of "Israel"—marked with the Egyptian determinative for a people rather than a city-state, already in Canaan by 1208 BCE.',
    factHe:
      'מצבת ניצחון מגרניט של פרעה מרנפתח ובה האזכור החוץ־מקראי הקדום ביותר של "ישראל" — מסומן כמגדיר של עם ולא של עיר־מדינה, שכבר יושב בכנען סביב 1208 לפנה״ס.',
    quote: {
      en: 'Canaan has been plundered into every sort of woe; Ashkelon has been overcome; Gezer has been captured; Israel is laid waste, his seed is not.',
      he: 'כנען נבזזה בכל רע; אשקלון נלקחה; גזר נלכדה; ישראל הושם, אין לו זרע.',
      sourceEn: 'Merneptah Stele, lines 26–27 (c. 1208 BCE)',
      sourceHe: 'מצבת מרנפתח, שורות 26–27 (בערך 1208 לפנה״ס)',
    },
    chapters: [
      {
        book: 'Exodus',
        chapters: [1, 14, 15],
        verses: {
          '1': [9, 11],
          '15': [14, 15],
        },
      },
      {
        book: 'Joshua',
        chapters: [10, 11],
      },
      {
        book: 'Judges',
        chapters: [1, 5],
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Merneptah_Stele',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/09/Merneptah_Steli_%28cropped%29.jpg/960px-Merneptah_Steli_%28cropped%29.jpg',
  },
  {
    id: 'timna-copper-mines',
    kind: 'background',
    era: 'bronze',
    sortYear: -1200,
    lat: 29.788,
    lng: 34.989,
    nameEn: 'Timna Valley Copper Mines & Midianite Tent-Shrine',
    nameHe: 'מכרות הנחושת בתמנע ומקדש האוהל המדייני',
    dateEn: 'c. 13th–10th c. BCE',
    dateHe: 'המאות ה־13–10 לפנה״ס',
    whereEn: 'Timna Valley, Arava · Eretz Israel Museum',
    whereHe: 'בקעת תמנע, הערבה · מוזיאון ארץ ישראל',
    factEn:
      'Ancient copper-smelting complex in the Arava where Midianite miners converted an abandoned Egyptian shrine into a draped desert tent-sanctuary—and left behind a gilded bronze serpent figurine inside its inner sanctum.',
    factHe:
      'מתחם הפקת נחושת בערבה שבו כורים מדיינים הסבו מקדש מצרי למקדש אוהל מדברי עטוי יריעות — ובקודש הקודשים שלו נמצא נחש נחושת מצופה זהב.',
    chapters: [
      {
        book: 'Exodus',
        chapters: [25, 38],
        verses: {
          '25': [3, 8],
          '38': [1, 29],
        },
      },
      {
        book: 'Numbers',
        chapters: [21],
        verses: {
          '21': [8, 9],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Timna_Valley',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/Timna_7.JPG/960px-Timna_7.JPG',
  },
  {
    id: 'mount-ebal-altar',
    kind: 'background',
    era: 'iron1',
    sortYear: -1190,
    lat: 32.238,
    lng: 35.276,
    nameEn: 'Mount Ebal Iron I Cultic Site',
    nameHe: 'האתר הפולחני בהר עיבל',
    dateEn: 'c. 1200–1150 BCE (Iron I)',
    dateHe: 'בערך 1200–1150 לפנה״ס (ברזל א׳)',
    whereEn: 'Mount Ebal (above Shechem), Samaria',
    whereHe: 'הר עיבל (מעל שכם), שומרון',
    factEn:
      'A large structure of unhewn fieldstones on Mount Ebal, with a ramp instead of steps and a thick layer of ash holding the charred bones of young male sheep, goats, cattle, and fallow deer (and not one pig or donkey bone). Its excavator, Adam Zertal, identified it as an Israelite altar from the days of Joshua (Joshua 8:30–31), built of whole stones as the Torah commands.',
    factHe:
      'מבנה גדול מאבני גוויל בהר עיבל, ובו כבש במקום מדרגות ושכבת אפר עבה עם עצמות שרופות של צאן, בקר ויחמור צעירים (ואף לא עצם אחת של חזיר או חמור). חופר האתר, אדם זרטל, זיהה אותו כמזבח ישראלי מימי יהושע (יהושע ח׳:ל–ל״א), הבנוי אבנים שלמות כמצוות התורה.',
    chapters: [
      {
        book: 'Deuteronomy',
        chapters: [27],
        verses: {
          '27': [4, 5, 6],
        },
      },
      {
        book: 'Joshua',
        chapters: [8],
        verses: {
          '8': [30, 31],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Mount_Ebal_site',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c0/IHM_%D7%9E%D7%96%D7%91%D7%97_%D7%94%D7%A8_%D7%A2%D7%99%D7%91%D7%9C.jpeg/960px-IHM_%D7%9E%D7%96%D7%91%D7%97_%D7%94%D7%A8_%D7%A2%D7%99%D7%91%D7%9C.jpeg',
  },
  {
    id: 'egyptian-love-poetry',
    kind: 'background',
    era: 'bronze',
    sortYear: -1180,
    lat: 25.73,
    lng: 32.6,
    nameEn: 'New Kingdom Egyptian Love Songs (Papyrus Chester Beatty I)',
    nameHe: 'שירי האהבה המצריים (פפירוס צ׳סטר ביטי I)',
    dateEn: 'c. 1300–1150 BCE',
    dateHe: 'בערך 1300–1150 לפנה״ס',
    whereEn: 'Deir el-Medina, Egypt · Chester Beatty Library, Dublin',
    whereHe: 'דיר אל־מדינה, מצרים · ספריית צ׳סטר ביטי, דבלין',
    factEn:
      'Ramesside love poems celebrating lovers who call each other "my sister" and "my brother", praise each other’s bodies with orchard and gazelle imagery, and meet in walled gardens—sharing the poetic conventions of the Song of Songs.',
    factHe:
      'שירי אהבה ממצרים הרעמססית שבהם האוהבים מכנים זה את זו "אחותי" ו"אחי", מתארים יופי בדימויי גן וצבי ונפגשים בגנים סגורים — שפה שירית קרובה לשיר השירים.',
    chapters: [
      {
        book: 'Song of Songs',
        chapters: [1, 2, 4, 7],
        verses: {
          '4': [9, 10, 12],
          '7': [2, 8],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Chester_Beatty_Papyri',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3d/Dublin%2C_Chester_Beatty_Ms_Papyrus_45_BP_I_ff.13-14_Luke_11.50-12.12%3B_12.18-37%3B_12.42-13.1%3B_13.jpg/960px-Dublin%2C_Chester_Beatty_Ms_Papyrus_45_BP_I_ff.13-14_Luke_11.50-12.12%3B_12.18-37%3B_12.42-13.1%3B_13.jpg',
  },
  {
    id: 'enuma-elish',
    kind: 'background',
    era: 'iron1',
    sortYear: -1150,
    lat: 36.36,
    lng: 43.15,
    nameEn: 'Enuma Elish (Babylonian Creation Epic)',
    nameHe: 'אנומה אליש (אפוס הבריאה הבבלי)',
    dateEn: 'c. 12th–7th c. BCE (surviving copies)',
    dateHe: 'המאות ה־12–7 לפנה״ס (עותקים ששרדו)',
    whereEn: 'Nineveh & Ashur · British Museum',
    whereHe: 'נינווה ואשור · המוזיאון הבריטי',
    factEn:
      'Seven cuneiform tablets describing creation through a battle among gods and the splitting of the watery chaos Tiamat, offering a sharp foil to Genesis 1’s single Creator speaking the world into order.',
    factHe:
      'שבעה לוחות בכתב יתדות המתארים בריאה מתוך מאבק אלים ופיצול התהום תיאמת — רקע שמחדד את הפער מול בראשית א׳, שבו בורא יחיד מכונן סדר בדיבור.',
    quote: {
      en: 'When on high heaven was not named, and earth beneath did not yet bear a name…',
      he: 'בעת שממעל השמים טרם נקראו בשם, והארץ מתחת טרם נשאה שם…',
      sourceEn: 'Enuma Elish, Tablet I, lines 1–2',
      sourceHe: 'אנומה אליש, לוח א׳, שורות 1–2',
    },
    chapters: [
      {
        book: 'Genesis',
        chapters: [1, 2],
        verses: {
          '1': [1, 2, 6, 7],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/En%C5%ABma_Eli%C5%A1',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c3/Chaos_Monster_and_Sun_God.png/960px-Chaos_Monster_and_Sun_God.png',
  },
  {
    id: 'ludlul-bel-nemeqi',
    kind: 'background',
    era: 'iron1',
    sortYear: -1150,
    lat: 32.54,
    lng: 44.42,
    nameEn: 'Ludlul bēl nēmeqi ("Poem of the Righteous Sufferer")',
    nameHe: 'לודלול בל נמקי ("שיר הצדיק הסובל")',
    dateEn: 'c. 12th–7th c. BCE',
    dateHe: 'המאות ה־12–7 לפנה״ס',
    whereEn: 'Babylon & Nineveh · British Museum',
    whereHe: 'בבל ונינווה · המוזיאון הבריטי',
    factEn:
      'Classic Babylonian wisdom poem (sometimes called the "Babylonian Job") in which a devout nobleman loses health, status, and friends and wrestles with the inscrutability of divine justice before his restoration.',
    factHe:
      'יצירת חוכמה בבלית קלאסית שבה אציל ירא שמים מאבד את בריאותו, מעמדו ורעיו ותוהה על סוד הצדק האלוהי — מקבילה ספרותית מרתקת לספר איוב.',
    quote: {
      en: 'What seems good to oneself is an offense to a god; what is despised in one’s heart is good to one’s god. Who can learn the reasoning of the gods in heaven?',
      he: 'הטוב בעיני האדם תועבה הוא לאל; והבזוי בלבו טוב לאלוהיו. מי ידע את עצת האלים בשמים?',
      sourceEn: 'Ludlul bēl nēmeqi, Tablet II, lines 34–36',
      sourceHe: 'לודלול בל נמקי, לוח ב׳, שורות 34–36',
    },
    chapters: [
      {
        book: 'Job',
        chapters: [1, 3, 19, 38],
        verses: {
          '19': [13, 14, 19],
          '38': [2, 3, 4],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Ludlul_b%C4%93l_n%C4%93meqi',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c2/Ludlul_bel_nemeqi_Ninive.jpg/960px-Ludlul_bel_nemeqi_Ninive.jpg',
  },
  {
    id: 'ashkelon-philistine',
    kind: 'direct',
    era: 'iron1',
    sortYear: -1100,
    lat: 31.663,
    lng: 34.548,
    nameEn: 'Tel Ashkelon Philistine Excavations',
    nameHe: 'חפירות אשקלון הפלישתית',
    dateEn: '12th–7th c. BCE',
    dateHe: 'המאות ה־12–7 לפנה״ס',
    whereEn: 'Ashkelon, Mediterranean coast',
    whereHe: 'אשקלון, מישור החוף',
    factEn:
      'Excavations documented the Philistines’ Aegean-style bichrome pottery, loom weights, hearths, and wineries from the 12th century BCE—plus the sudden December 604 BCE Babylonian destruction layer echoed in Jeremiah 47 and Zephaniah 2.',
    factHe:
      'החפירות חשפו כלי חרס אגאיים, משקולות נול, אחים ביתיות וגתות פלישתיות מהמאה ה־12 לפנה״ס — וכן שכבת חורבן בבלית חדה מ־604 לפנה״ס המהדהדת בירמיהו מ״ז ובצפניה ב׳.',
    chapters: [
      {
        book: 'Judges',
        chapters: [14, 16],
        verses: {
          '14': [19],
        },
      },
      {
        book: 'I Samuel',
        chapters: [6],
        verses: {
          '6': [17],
        },
      },
      {
        book: 'Amos',
        chapters: [1],
        verses: {
          '1': [8],
        },
      },
      {
        book: 'Zephaniah',
        chapters: [2],
        verses: {
          '2': [4, 7],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Ashkelon_National_Park',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/Ashkelon-8999.jpg/960px-Ashkelon-8999.jpg',
  },
  {
    id: 'instruction-of-amenemope',
    kind: 'background',
    era: 'iron1',
    sortYear: -1100,
    lat: 25.71,
    lng: 32.63,
    nameEn: 'Instruction of Amenemope',
    nameHe: 'משלי אמנ־אם־אופה המצרי',
    dateEn: 'c. 1100 BCE (Ramesside Egypt)',
    dateHe: 'בערך 1100 לפנה״ס (מצרים הרעמססית)',
    whereEn: 'Thebes · British Museum (Papyrus BM 10474)',
    whereHe: 'תבאי · המוזיאון הבריטי',
    factEn:
      'Egyptian wisdom book arranged in 30 chapters ("thirty sayings") whose advice on not robbing the poor, avoiding hot-tempered people, and wealth flying away like wings closely parallels Proverbs 22:17–24:22.',
    factHe:
      'חיבור חוכמה מצרי בן שלושים פרקים שעצותיו — שלא לגזול דל, להתרחק מבעל אף, ועל עושר העף ככנפיים — מקבילות מקרוב למשלי כ״ב:י״ז–כ״ד:כ״ב.',
    quote: {
      en: 'Guard yourself from robbing the poor and from oppressing the weak… They have made themselves wings like geese and have flown away to heaven.',
      he: 'הישמר מלגזול דל ומלעשוק חלש… עשו להם כנפיים כאווזים ויעופו השמימה.',
      sourceEn: 'Instruction of Amenemope, ch. 2 & ch. 7 (compare Proverbs 22:22 & 23:5)',
      sourceHe: 'משלי אמנ־אם־אופה, פרקים ב׳ וז׳ (השוו למשלי כ״ב:כ״ב וכ״ג:ה)',
    },
    chapters: [
      {
        book: 'Proverbs',
        chapters: [22, 23],
        verses: {
          '22': [17, 20, 22, 24],
          '23': [4, 5],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Instruction_of_Amenemope',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c1/Hieratic_Ostracon_with_the_beginning_of_%22The_Wisdom_of_Amenemope%22_MET_LC-26_3_165_EGDP027774.jpg/960px-Hieratic_Ostracon_with_the_beginning_of_%22The_Wisdom_of_Amenemope%22_MET_LC-26_3_165_EGDP027774.jpg',
  },
  {
    id: 'izbet-sartah',
    kind: 'background',
    era: 'iron1',
    sortYear: -1100,
    lat: 32.104,
    lng: 34.961,
    nameEn: 'Izbet Sartah Ostracon (Early Alphabet)',
    nameHe: 'אוסטרקון עזבת צרטה (האלפבית הקדום)',
    dateEn: 'c. 1200–1000 BCE',
    dateHe: 'בערך 1200–1000 לפנה״ס',
    whereEn: 'Izbet Sartah (near Aphek) · Israel Museum',
    whereHe: 'עזבת צרטה (ליד אפק) · מוזיאון ישראל',
    factEn:
      'Pottery sherd incised with 80+ Proto-Canaanite letters—including a full 22-letter abecedary—found in an Iron I village overlooking Philistine Aphek (widely identified with biblical Ebenezer in I Samuel 4:1).',
    factHe:
      'חרס ועליו חרוטות למעלה מ־80 אותיות בכתב פרוטו־כנעני, ובהן סדר האלפבית בן 22 האותיות — נמצא בכפר מתקופת הברזל א׳ מול אפק (המזוהה לעיתים עם אבן העזר בשמואל א׳ ד׳).',
    chapters: [
      {
        book: 'I Samuel',
        chapters: [4],
        verses: {
          '4': [1, 2],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Rosh_HaAyin',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/12/RoshHaAyinDec052022_08.jpg/960px-RoshHaAyinDec052022_08.jpg',
  },
  {
    id: 'tel-shiloh',
    kind: 'direct',
    era: 'iron1',
    sortYear: -1050,
    lat: 32.056,
    lng: 35.289,
    nameEn: 'Tel Shiloh Excavations',
    nameHe: 'חפירות תל שילה',
    dateEn: '12th–11th c. BCE',
    dateHe: 'המאות ה־12–11 לפנה״ס',
    whereEn: 'Shiloh, central hill country',
    whereHe: 'שילה, הרי אפרים',
    factEn:
      'Excavations uncovered large Iron I pillared storerooms packed with collared-rim pithoi, bone deposits consistent with sacrificial meals, and a fierce mid-11th-century BCE destruction fire matching Jeremiah 7:12’s memory of Shiloh’s ruin.',
    factHe:
      'החפירות חשפו מחסני עמודים עמוסים קנקני שפת צווארון, ריכוזי עצמות מסעודות פולחן ושכבת שריפה עזה מאמצע המאה ה־11 לפנה״ס, התואמת את זיכרון חורבן שילה בירמיהו ז׳:י״ב.',
    chapters: [
      {
        book: 'Joshua',
        chapters: [18],
        verses: {
          '18': [1],
        },
      },
      {
        book: 'I Samuel',
        chapters: [1, 3, 4],
        verses: {
          '1': [3, 9],
          '4': [3, 12],
        },
      },
      {
        book: 'Jeremiah',
        chapters: [7],
        verses: {
          '7': [12, 14],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Shiloh_(biblical_city)',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/91/Ancient_Shiloh_IMG_2924.JPG/960px-Ancient_Shiloh_IMG_2924.JPG',
  },
  {
    id: 'khirbet-qeiyafa',
    kind: 'background',
    era: 'iron1',
    sortYear: -1000,
    lat: 31.696,
    lng: 34.958,
    nameEn: 'Khirbet Qeiyafa Fortified City & Ostracon',
    nameHe: 'חורבת קייאפה והאוסטרקון העברי',
    dateEn: 'c. 1020–980 BCE',
    dateHe: 'בערך 1020–980 לפנה״ס',
    whereEn: 'Elah Valley, Judah · Israel Museum',
    whereHe: 'עמק האלה · מוזיאון ישראל',
    factEn:
      'Fortified Iron IIA site overlooking the Elah Valley (the setting of David and Goliath in I Samuel 17) with two gates, an early Proto-Canaanite/Hebrew ink ostracon, and an absence of pig bones.',
    factHe:
      'עיר מבוצרת מראשית המאה ה־10 לפנה״ס הצופה על עמק האלה (זירת דוד וגוליית בשמואל א׳ י״ז), ובה שני שערים, אוסטרקון דיו קדום והיעדר עצמות חזיר.',
    chapters: [
      {
        book: 'I Samuel',
        chapters: [17],
        verses: {
          '17': [1, 2, 19, 52],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Khirbet_Qeiyafa',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/c/c5/Israel_outline_jerusalem.png',
  },
  {
    id: 'tell-es-safi-gath',
    kind: 'direct',
    era: 'iron1',
    sortYear: -1000,
    lat: 31.7,
    lng: 34.847,
    nameEn: 'Tell es-Safi (Philistine Gath) & "Goliath" Sherd',
    nameHe: 'תל צפית (גת פלישתים) וחרס "גוליית"',
    dateEn: '12th–9th c. BCE',
    dateHe: 'המאות ה־12–9 לפנה״ס',
    whereEn: 'Tell es-Safi, Judean Shephelah',
    whereHe: 'תל צפית, שפלת יהודה',
    factEn:
      'Philistia’s largest city (home of Goliath and King Achish) yielded a 10th/9th-century BCE pottery shard inscribed with two Indo-European names etymologically akin to Goliath (ALWT / WLT) and a massive Aramean siege trench from Hazael’s capture of Gath in II Kings 12:18.',
    factHe:
      'הגדולה בערי הפלישתים (עיר גוליית ואכיש) ובה נמצא חרס מהמאה ה־10–9 לפנה״ס עם שמות הודו־אירופיים קרובים אטימולוגית לגוליית (אלות / ולת), וכן חפיר המצור של חזאל ממלכים ב׳ י״ב:י״ח.',
    chapters: [
      {
        book: 'I Samuel',
        chapters: [5, 17, 21, 27],
        verses: {
          '17': [4, 23],
          '21': [11],
          '27': [2],
        },
      },
      {
        book: 'II Kings',
        chapters: [12],
        verses: {
          '12': [18],
        },
      },
      {
        book: 'Amos',
        chapters: [6],
        verses: {
          '6': [2],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Tell_es-Safi',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/32/Tel-Tsafit-206.jpg/960px-Tel-Tsafit-206.jpg',
  },
  {
    id: 'gezer-calendar',
    kind: 'background',
    era: 'iron2',
    sortYear: -950,
    lat: 31.859,
    lng: 34.919,
    nameEn: 'Gezer Calendar & Six-Chambered Gates',
    nameHe: 'לוח גזר ושערי ששת התאים',
    dateEn: '10th c. BCE',
    dateHe: 'המאה ה־10 לפנה״ס',
    whereEn: 'Tel Gezer · Istanbul Archaeology Museums',
    whereHe: 'תל גזר · מוזיאון הארכיאולוגיה באיסטנבול',
    factEn:
      'Limestone plaque listing the agricultural months of the year in early Hebrew script, found at Tel Gezer—one of the three cities (Hazor, Megiddo, Gezer) linked to Solomon’s fortifications in I Kings 9:15.',
    factHe:
      'לוח אבן גיר ובו פירוט חודשי החקלאות בכתב עברי קדום, שנתגלה בתל גזר — אחת משלוש הערים (חצור, מגידו, גזר) הנזכרות במפעלי הבנייה של שלמה במלכים א׳ ט׳:ט״ו.',
    quote: {
      original: 'ירחו אסף · ירחו זרע · ירחו לקש · ירח עצד פשת',
      en: 'Two months of ingathering, two months of sowing, two months of late planting, a month of hoeing flax…',
      he: 'ירחיו אסף, ירחיו זרע, ירחיו לקש, ירח עצד פשתה…',
      sourceEn: 'Gezer Calendar, lines 1–3',
      sourceHe: 'לוח גזר, שורות 1–3',
    },
    chapters: [
      {
        book: 'I Kings',
        chapters: [9],
        verses: {
          '9': [15, 16, 17],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Gezer_calendar',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/0/05/Gezer_calendar_close_up.jpg',
  },
  {
    id: 'tel-megiddo',
    kind: 'direct',
    era: 'iron2',
    sortYear: -940,
    lat: 32.585,
    lng: 35.184,
    nameEn: 'Tel Megiddo Gates, Stables & Water Tunnel',
    nameHe: 'תל מגידו (שערים, אורוות ומפעל המים)',
    dateEn: '10th–7th c. BCE',
    dateHe: 'המאות ה־10–7 לפנה״ס',
    whereEn: 'Jezreel Valley, Israel',
    whereHe: 'עמק יזרעאל, ישראל',
    factEn:
      'Strategic fortress guarding the Via Maris with monumental Iron Age six-chambered gates, pillared horse stables/storehouses, a deep rock-cut water shaft, and strata spanning Solomon, the Omrides, Assyria’s provincial capital, and King Josiah’s fatal stand.',
    factHe:
      'מבצר מפתח השולט בדרך הים ובו שער ששת התאים, מבני האורוות והמחסנים, מפעל המים החצוב בסלע ושכבות מימי שלמה, בית עמרי, אשור וקרב יאשיהו.',
    chapters: [
      {
        book: 'Judges',
        chapters: [5],
        verses: {
          '5': [19],
        },
      },
      {
        book: 'I Kings',
        chapters: [9],
        verses: {
          '9': [15],
        },
      },
      {
        book: 'II Kings',
        chapters: [9, 23],
        verses: {
          '9': [27],
          '23': [29, 30],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Tel_Megiddo',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bf/TEL_MEGIDO_AERIAL_C.JPG/960px-TEL_MEGIDO_AERIAL_C.JPG',
  },
  {
    id: 'shoshenq-karnak',
    kind: 'direct',
    era: 'iron2',
    sortYear: -925,
    lat: 25.718,
    lng: 32.657,
    nameEn: 'Shoshenq I (Shishak) Karnak Relief',
    nameHe: 'תבליט שישק (שושנק הראשון) בכרנך',
    dateEn: 'c. 925 BCE',
    dateHe: 'בערך 925 לפנה״ס',
    whereEn: 'Temple of Amun, Karnak, Egypt',
    whereHe: 'מקדש אמון בכרנך, מצרים',
    factEn:
      'Monumental Egyptian wall relief listing over 150 Levantine towns campaigned against by Pharaoh Shoshenq I (biblical Shishak)—the first external chronological anchor synchronized with the Book of Kings (I Kings 14:25–26).',
    factHe:
      'תבליט קיר מונומנטלי המונה למעלה מ־150 יישובים בארץ ישראל שאליהם פלש פרעה שושנק הראשון (שישק) — העוגן הכרונולוגי החיצוני הראשון המסונכרן עם ספר מלכים.',
    chapters: [
      {
        book: 'I Kings',
        chapters: [14],
        verses: {
          '14': [25, 26],
        },
      },
      {
        book: 'II Chronicles',
        chapters: [12],
        verses: {
          '12': [2, 3, 4, 9],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Bubastite_Portal',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/eb/Karnak_Tempel_19.jpg/960px-Karnak_Tempel_19.jpg',
  },
  {
    id: 'tel-dan-high-place',
    kind: 'direct',
    era: 'iron2',
    sortYear: -900,
    lat: 33.249,
    lng: 35.652,
    nameEn: 'Tel Dan Sacred Precinct (Northern High Place)',
    nameHe: 'הבמה והמתחם המקודש בתל דן',
    dateEn: '9th–8th c. BCE',
    dateHe: 'המאות ה־9–8 לפנה״ס',
    whereEn: 'Tel Dan, Upper Galilee',
    whereHe: 'תל דן, הגליל העליון',
    factEn:
      'Monumental ashlar open-air temple platform, broad staircase, horned altar foundation, and bronze incense shovels excavated at Israel’s northern border—vivid material witness to the northern sanctuary established by Jeroboam (I Kings 12:28–30).',
    factHe:
      'במת אבני גזית מרשימה, גרם מדרגות רחב, יסוד מזבח מוקרן ומחתות ברונזה שנחשפו בגבול הצפון — עדות מוחשית למרכז הפולחני הצפוני מימי ירבעם (מלכים א׳ י״ב).',
    chapters: [
      {
        book: 'Judges',
        chapters: [18],
        verses: {
          '18': [29, 30],
        },
      },
      {
        book: 'I Kings',
        chapters: [12],
        verses: {
          '12': [28, 29, 30, 31],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Dan_(ancient_city)',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c7/Tel_Dan_Canaanite_Gate_1.jpg/960px-Tel_Dan_Canaanite_Gate_1.jpg',
  },
  {
    id: 'kurkh-monolith',
    kind: 'direct',
    era: 'iron2',
    sortYear: -853,
    lat: 37.82,
    lng: 40.53,
    nameEn: 'Kurkh Monolith of Shalmaneser III (Ahab at Qarqar)',
    nameHe: 'מונולית כורח של שלמנאסר השלישי (אחאב בקרב קרקר)',
    dateEn: '853 BCE',
    dateHe: '853 לפנה״ס',
    whereEn: 'Kurkh, Turkey · British Museum',
    whereHe: 'כורח, טורקיה · המוזיאון הבריטי',
    factEn:
      'Assyrian royal stele recording that "Ahab the Israelite" brought 2,000 chariots and 10,000 soldiers to the anti-Assyrian coalition at the Battle of Qarqar—an external measure of Israel’s military scale under the Omrides.',
    factHe:
      'מצבת מלך אשור המתעדת כי "אחאב הישראלי" התייצב לקרב קרקר עם 2,000 מרכבות ו־10,000 חיילים — עדות חיצונית לעוצמתה הצבאית של ממלכת ישראל בימי בית עמרי.',
    quote: {
      en: '2,000 chariots, 10,000 foot-soldiers of Ahab the Israelite (A-ha-ab-bu Sir-i-la-a-a).',
      he: '2,000 מרכבות ו־10,000 רגלים של אחאב הישראלי.',
      sourceEn: 'Kurkh Monolith, col. ii, lines 91–92 (853 BCE)',
      sourceHe: 'מונולית כורח, עמודה ב׳, שורות 91–92 (853 לפנה״ס)',
    },
    chapters: [
      {
        book: 'I Kings',
        chapters: [20, 22],
        verses: {
          '20': [1, 26],
          '22': [1, 3],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Kurkh_Monoliths',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/e/ef/Karkar.jpg',
  },
  {
    id: 'samaria-ivories',
    kind: 'direct',
    era: 'iron2',
    sortYear: -850,
    lat: 32.276,
    lng: 35.195,
    nameEn: 'Samaria Royal Palace & Ivory Inlays',
    nameHe: 'ארמון שומרון ושנהבי שומרון',
    dateEn: '9th–8th c. BCE',
    dateHe: 'המאות ה־9–8 לפנה״ס',
    whereEn: 'Sebaste (Samaria) · Israel Museum & Rockefeller Museum',
    whereHe: 'סבסטיה (שומרון) · מוזיאון ישראל ומוזיאון רוקפלר',
    factEn:
      'Hundreds of finely carved Phoenician-style ivory furniture plaques excavated in the acropolis palace of Israel’s capital—matching the "ivory house" built by Ahab (I Kings 22:39) and the "beds of ivory" denounced by Amos (Amos 3:15; 6:4).',
    factHe:
      'מאות לוחיות שנהב מגולפות בסגנון פיניקי מארמון המלוכה בבירת ישראל — הד ישיר ל"בית השן" של אחאב (מלכים א׳ כ״ב:ל״ט) ול"מיטות שן" שבהן מוכיח עמוס את עשירי שומרון.',
    chapters: [
      {
        book: 'I Kings',
        chapters: [22],
        verses: {
          '22': [39],
        },
      },
      {
        book: 'Amos',
        chapters: [3, 6],
        verses: {
          '3': [15],
          '6': [4],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Samaria_(ancient_city)',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4f/2016_WLM_-_OVEDC_-_Shomron_capital_of_the_Kingdom_of_Israel_067.jpg/960px-2016_WLM_-_OVEDC_-_Shomron_capital_of_the_Kingdom_of_Israel_067.jpg',
  },
  {
    id: 'mesha-stele',
    kind: 'direct',
    era: 'iron2',
    sortYear: -840,
    lat: 31.502,
    lng: 35.778,
    nameEn: 'Mesha Stele (Moabite Stone)',
    nameHe: 'מצבת מישע',
    dateEn: 'c. 840 BCE',
    dateHe: 'בערך 840 לפנה״ס',
    whereEn: 'Dhiban, Jordan · Louvre, Paris',
    whereHe: 'דיבון, ירדן · מוזיאון הלובר בפריז',
    factEn:
      'Basalt victory stele of King Mesha of Moab telling his side of Moab’s revolt against Israel’s Omride dynasty—naming Omri, Israel, the tribe of Gad, and the vessels of the LORD (compare II Kings 3).',
    factHe:
      'מצבת ניצחון מבזלת של מישע מלך מואב המספרת את גרסתו למרד בבית עמרי — ומזכירה במפורש את עמרי, ישראל, איש גד וכלי ה׳ (השוו למלכים ב׳ ג׳).',
    quote: {
      original: 'עמרי מלך ישראל ויענו את מאב ימן רבן',
      en: 'Omri was king of Israel, and he oppressed Moab for many days… And I took from there the vessels of the LORD and dragged them before Chemosh.',
      he: 'עמרי מלך ישראל ויענו את מואב ימים רבים… ואקח משם את כלי ה׳ ואסחבם לפני כמוש.',
      sourceEn: 'Mesha Stele, lines 4–5 & 17–18 (c. 840 BCE)',
      sourceHe: 'מצבת מישע, שורות 4–5 ו־17–18',
    },
    chapters: [
      {
        book: 'II Kings',
        chapters: [3],
        verses: {
          '3': [4, 5, 27],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Mesha_Stele',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7b/P1120870_Louvre_st%C3%A8le_de_M%C3%A9sha_AO5066_rwk.JPG/960px-P1120870_Louvre_st%C3%A8le_de_M%C3%A9sha_AO5066_rwk.JPG',
  },
  {
    id: 'tel-dan-stele',
    kind: 'direct',
    era: 'iron2',
    sortYear: -835,
    lat: 33.249,
    lng: 35.652,
    nameEn: 'Tel Dan Stele ("House of David")',
    nameHe: 'כתובת תל דן ("ביתדוד")',
    dateEn: 'c. 840–800 BCE',
    dateHe: 'בערך 840–800 לפנה״ס',
    whereEn: 'Tel Dan, northern Israel · Israel Museum',
    whereHe: 'תל דן · מוזיאון ישראל',
    factEn:
      'Aramaic basalt victory stele erected by an Aramean king (likely Hazael of Damascus) boasting of defeating "the king of Israel" and "the king of the House of David" (ביתדוד)—the earliest extra-biblical reference to David’s dynasty.',
    factHe:
      'מצבת ניצחון ארמית מבזלת (ככל הנראה של חזאל מלך ארם) המתפארת בניצחון על "מלך ישראל" ועל מלך מ"ביתדוד" — העדות החוץ־מקראית הקדומה ביותר לשושלת דוד.',
    quote: {
      original: 'וקטלת [יהור]ם בר [אחאב] מלך ישראל וקטלת את [אחז]יהו בר [יהורם מל]ך ביתדוד',
      en: 'I killed [Jor]am son of [Ahab] king of Israel, and I killed [Ahaz]iah son of [Joram ki]ng of the House of David.',
      he: 'והרגתי את [יהור]ם בן [אחאב] מלך ישראל והרגתי את [אחז]יהו בן [יהורם מל]ך ביתדוד.',
      sourceEn: 'Tel Dan Stele, lines 7–9',
      sourceHe: 'כתובת תל דן, שורות 7–9',
    },
    chapters: [
      {
        book: 'II Samuel',
        chapters: [5, 7, 8],
        verses: {
          '7': [11, 16],
        },
      },
      {
        book: 'II Kings',
        chapters: [8, 9, 10],
        verses: {
          '8': [28, 29],
          '9': [24, 27],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Tel_Dan_stele',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/40/JRSLM_300116_Tel_Dan_Stele_01.jpg/960px-JRSLM_300116_Tel_Dan_Stele_01.jpg',
  },
  {
    id: 'black-obelisk-jehu',
    kind: 'direct',
    era: 'iron2',
    sortYear: -825,
    lat: 36.098,
    lng: 43.329,
    nameEn: 'Black Obelisk of Shalmaneser III (Tribute of Jehu)',
    nameHe: 'האובליסק השחור של שלמנאסר השלישי (מנחת יהוא)',
    dateEn: 'c. 825 BCE',
    dateHe: 'בערך 825 לפנה״ס',
    whereEn: 'Nimrud (Kalhu) · British Museum',
    whereHe: 'כלח (נמרוד) · המוזיאון הבריטי',
    factEn:
      'Black limestone obelisk depicting "Jehu of the House of Omri" (or his envoy) bowing before the Assyrian king with silver and gold tribute—the only surviving contemporary picture of an Israelite monarch.',
    factHe:
      'אובליסק אבן שחורה המתאר את "יהוא בן עמרי" (או שליחו) כורע לפני מלך אשור ומגיש מנחת כסף וזהב — התיאור החזותי הקדום היחיד של מלך ישראלי.',
    quote: {
      en: 'Tribute of Jehu, son of Omri (Ia-ú-a mār Hu-um-ri-i): silver, gold, a golden bowl, a golden vase, golden goblets, tin, a royal staff.',
      he: 'מנחת יהוא בן עמרי: כסף, זהב, קערת זהב, אגן זהב, גביעי זהב, בדיל ושרביט מלכות.',
      sourceEn: 'Black Obelisk of Shalmaneser III, Register 2',
      sourceHe: 'האובליסק השחור של שלמנאסר השלישי, רצועה ב׳',
    },
    chapters: [
      {
        book: 'II Kings',
        chapters: [9, 10],
        verses: {
          '9': [13],
          '10': [32, 36],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Black_Obelisk_of_Shalmaneser_III',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/30/The_Black_Obelisk_of_Shalmaneser_III%2C_9th_century_BC%2C_from_Nimrud%2C_Iraq._The_British_Museum.jpg/960px-The_Black_Obelisk_of_Shalmaneser_III%2C_9th_century_BC%2C_from_Nimrud%2C_Iraq._The_British_Museum.jpg',
  },
  {
    id: 'deir-alla-balaam',
    kind: 'direct',
    era: 'iron2',
    sortYear: -800,
    lat: 32.198,
    lng: 35.622,
    nameEn: 'Deir Alla Plaster Inscription (Balaam Text)',
    nameHe: 'כתובת בלעם מדיר עלא',
    dateEn: 'c. 840–760 BCE',
    dateHe: 'בערך 840–760 לפנה״ס',
    whereEn: 'Tell Deir Alla, Jordan Valley · Jordan Archaeological Museum',
    whereHe: 'תל דיר עלא, בקעת הירדן · מוזיאון עמאן',
    factEn:
      'Ink-on-plaster wall inscription from Transjordan explicitly titled "The warnings of the book of Balaam son of Beor, a seer of the gods"—proving Balaam was a celebrated regional prophet outside Israel as well.',
    factHe:
      'כתובת דיו על טיח מעבר הירדן הפותחת במילים "יסורי ספר בלעם בר בער אש חזה אלהן" — עדות ישירה שדמותו של בלעם בן בעור הייתה מוכרת באזור גם מחוץ לישראל.',
    quote: {
      original: 'יסרי ספר בלעם בר בער אש חזה אלהן הא',
      en: 'The warnings of the book of Balaam son of Beor, a seer of the gods was he. The gods came to him at night…',
      he: 'יסורי ספר בלעם בן בעור, איש חוזה אלוהים הוא. ויבואו אליו האלים בלילה…',
      sourceEn: 'Deir Alla Plaster Inscription, Combination I, lines 1–2',
      sourceHe: 'כתובת דיר עלא, צירוף א׳, שורות 1–2',
    },
    chapters: [
      {
        book: 'Numbers',
        chapters: [22, 23, 24],
        verses: {
          '22': [5, 8, 9],
          '24': [3, 4, 15, 16],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Deir_Alla_inscription',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/91/Deir_%27Alla_Inscription.png/960px-Deir_%27Alla_Inscription.png',
  },
  {
    id: 'kuntillet-ajrud',
    kind: 'background',
    era: 'iron2',
    sortYear: -800,
    lat: 30.193,
    lng: 34.421,
    nameEn: 'Kuntillet Ajrud Desert Waystation Inscriptions',
    nameHe: 'כתובות כונתילת עג׳רוד',
    dateEn: 'c. 800 BCE',
    dateHe: 'בערך 800 לפנה״ס',
    whereEn: 'Northeastern Sinai · Israel Museum',
    whereHe: 'צפון־מזרח סיני · מוזיאון ישראל',
    factEn:
      'Remote caravan waystation with ink-on-plaster blessings and pottery jars written in northern Israelite Hebrew that invoke "the LORD of Samaria and his Asherah"—vividly illustrating the popular syncretism that Elijah, Hosea, and Kings condemn.',
    factHe:
      'תחנת דרכים מדברית ובה כתובות עבריות מהמאה ה־8 לפנה״ס המברכות בשם "ה׳ שומרון ואשרתו" — הצצה נדירה לפולחן העממי המעורב שנגדו נלחמו הנביאים.',
    chapters: [
      {
        book: 'I Kings',
        chapters: [16, 18],
        verses: {
          '16': [32, 33],
          '18': [19],
        },
      },
      {
        book: 'II Kings',
        chapters: [17],
        verses: {
          '17': [10, 16],
        },
      },
      {
        book: 'Hosea',
        chapters: [4, 10],
        verses: {
          '4': [12, 13],
          '10': [1, 2],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Kuntillet_Ajrud',
  },
  {
    id: 'samaria-ostraca',
    kind: 'direct',
    era: 'iron2',
    sortYear: -770,
    lat: 32.276,
    lng: 35.195,
    nameEn: 'Samaria Ostraca (Tax Receipts of Israel)',
    nameHe: 'חרסי שומרון',
    dateEn: 'c. 780–750 BCE (reign of Jeroboam II)',
    dateHe: 'בערך 780–750 לפנה״ס (ימי ירבעם השני)',
    whereEn: 'Samaria · Rockefeller Museum & Istanbul Archaeology Museums',
    whereHe: 'שומרון · מוזיאון רוקפלר ומוזיאון איסטנבול',
    factEn:
      'Sixty-three ink-on-pottery royal tax receipts recording shipments of aged wine and fine oil sent to Samaria from Manasseh clan districts named in Numbers 26 and Joshua 17 (including Shemida, Hoglah, and Noah)—illuminating the luxury economy Amos criticized.',
    factHe:
      'שישים ושלושה חרסים המתעדים משלוחי יין ישן ושמן רחוץ לשומרון ממחוזות משפחות מנשה הנזכרים בבמדבר כ״ו וביהושע י״ז — תיעוד חי של כלכלת הפאר שתקף עמוס.',
    chapters: [
      {
        book: 'Joshua',
        chapters: [17],
        verses: {
          '17': [2, 3],
        },
      },
      {
        book: 'II Kings',
        chapters: [14],
        verses: {
          '14': [23, 25],
        },
      },
      {
        book: 'Amos',
        chapters: [4, 6],
        verses: {
          '4': [1],
          '6': [6],
        },
      },
      {
        book: 'Hosea',
        chapters: [2],
        verses: {
          '2': [7, 10],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Samaria_Ostraca',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/3/39/Ostraca_House_samaria.jpg',
  },
  {
    id: 'arad-sanctuary',
    kind: 'direct',
    era: 'iron2',
    sortYear: -750,
    lat: 31.281,
    lng: 35.125,
    nameEn: 'Tel Arad Fortress Temple & Ostraca ("House of the LORD")',
    nameHe: 'מקדש תל ערד וחרסי ערד ("בית ה׳")',
    dateEn: '10th–6th c. BCE',
    dateHe: 'המאות ה־10–6 לפנה״ס',
    whereEn: 'Tel Arad, Negev · Israel Museum',
    whereHe: 'תל ערד, הנגב · מוזיאון ישראל',
    factEn:
      'Judean border citadel containing an Israelite temple (complete with courtyard altar and Holy of Holies) that was deliberately buried in the late 8th century BCE—plus over 100 Hebrew military ostraca, including Letter 18’s explicit mention of "the House of the LORD".',
    factHe:
      'מצודת גבול יהודאית ובה מקדש ישראלי, שנגנז במכוון בסוף המאה ה־8 לפנה״ס (ימי חזקיהו) — ולצדו למעלה מ־100 חרסים צבאיים, בהם מכתב 18 המזכיר במפורש את "בית ה׳".',
    quote: {
      original: 'בית יהוה הא ישב',
      en: 'As for the matter about which you commanded me, all is well: he is staying in the House of the LORD.',
      he: 'ולעניין אשר ציוויתני — שלום; בבית ה׳ הוא יושב.',
      sourceEn: 'Arad Ostracon 18 (c. 600 BCE)',
      sourceHe: 'חרס ערד 18 (בערך 600 לפנה״ס)',
    },
    chapters: [
      {
        book: 'Numbers',
        chapters: [21],
        verses: {
          '21': [1],
        },
      },
      {
        book: 'I Kings',
        chapters: [6],
      },
      {
        book: 'II Kings',
        chapters: [18, 23],
        verses: {
          '18': [4, 22],
          '23': [8],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Tel_Arad',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/8/8f/Tel_arad_fortress.JPG',
  },
  {
    id: 'sargon-samaria',
    kind: 'direct',
    era: 'iron2',
    sortYear: -722,
    lat: 36.509,
    lng: 43.229,
    nameEn: 'Assyrian Annals of Tiglath-Pileser III & Sargon II',
    nameHe: 'כרוניקות תגלת־פלאסר השלישי וסרגון השני',
    dateEn: 'c. 732–720 BCE',
    dateHe: 'בערך 732–720 לפנה״ס',
    whereEn: 'Nimrud & Khorsabad · Louvre & British Museum',
    whereHe: 'כלח וחורסבאד · הלובר והמוזיאון הבריטי',
    factEn:
      'Assyrian royal inscriptions naming Israelite kings Menahem, Pekah, and Hoshea, and recording Sargon II’s deportation of 27,290 inhabitants after the fall of Samaria and resettlement of foreign populations.',
    factHe:
      'כתובות מלכי אשור המזכירות את מנחם, פקח והושע, ומתעדות את הגליית 27,290 תושבים עם נפילת שומרון והושבת אוכלוסיות זרות במקומם.',
    quote: {
      en: 'I besieged and conquered Samaria; I carried off as spoil 27,290 of its inhabitants and resettled people from lands my hands had conquered.',
      he: 'צרתי על שומרון וכבשתיה; 27,290 מתושביה הגליתי שלל והושבתי בה עמים מארצות שכבשתי.',
      sourceEn: 'Sargon II Display Inscription, Khorsabad',
      sourceHe: 'כתובת סרגון השני בחורסבאד',
    },
    chapters: [
      {
        book: 'II Kings',
        chapters: [15, 17],
        verses: {
          '15': [19, 29],
          '17': [6, 24],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Sargon_II',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e1/Sargon_II%2C_Iraq_Museum_in_Baghdad.jpg/960px-Sargon_II%2C_Iraq_Museum_in_Baghdad.jpg',
  },
  {
    id: 'khirbet-el-qom',
    kind: 'background',
    era: 'iron2',
    sortYear: -720,
    lat: 31.533,
    lng: 34.967,
    nameEn: 'Khirbet el-Qom Tomb Inscription',
    nameHe: 'כתובת הקבר מחורבת אל־כום',
    dateEn: 'c. 750–700 BCE',
    dateHe: 'בערך 750–700 לפנה״ס',
    whereEn: 'Khirbet el-Qom (near Hebron) · Israel Museum',
    whereHe: 'חורבת אל־כום (ליד חברון) · מוזיאון ישראל',
    factEn:
      'Chiseled Paleo-Hebrew funerary inscription from a Judean hill-country tomb for "Uriyahu the prosperous", showing widespread Judean literacy and popular religious formulas alongside an incised protective hand.',
    factHe:
      'כתובת קבורה בכתב עברי קדום ממערת קבורה בהרי יהודה עבור "אוריהו העשר", המלמדת על תפוצת הכתיבה ביהודה ועל נוסחי ברכה עממיים.',
    chapters: [
      {
        book: 'II Kings',
        chapters: [21, 23],
        verses: {
          '21': [7],
          '23': [6],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Khirbet_el-Qom',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/%D7%9B%D7%AA%D7%95%D7%91%D7%AA_%D7%A7%D7%91%D7%95%D7%A8%D7%94_%D7%9E%D7%97%D7%95%D7%A8%D7%91%D7%AA_%D7%90%D7%9C-%D7%9B%D7%95%D7%9D.jpg/960px-%D7%9B%D7%AA%D7%95%D7%91%D7%AA_%D7%A7%D7%91%D7%95%D7%A8%D7%94_%D7%9E%D7%97%D7%95%D7%A8%D7%91%D7%AA_%D7%90%D7%9C-%D7%9B%D7%95%D7%9D.jpg',
  },
  {
    id: 'tel-beersheba-altar',
    kind: 'direct',
    era: 'iron2',
    sortYear: -720,
    lat: 31.245,
    lng: 34.841,
    nameEn: 'Tel Beersheba Dismantled Horned Altar',
    nameHe: 'המזבח המוקרן המפורק מתל באר שבע',
    dateEn: '8th c. BCE',
    dateHe: 'המאה ה־8 לפנה״ס',
    whereEn: 'Tel Beersheba · Israel Museum',
    whereHe: 'תל באר שבע · מוזיאון ישראל',
    factEn:
      'Monumental dressed-stone four-horned altar whose blocks were deliberately dismantled and built into a storehouse wall in the late 8th century BCE—striking physical evidence of King Hezekiah’s centralization of worship in Jerusalem (II Kings 18:4, 22).',
    factHe:
      'מזבח אבן מוקרן בן ארבע קרנות שפורק במכוון ושולב בקיר מחסן בסוף המאה ה־8 לפנה״ס — עדות מוחשית לרפורמת ריכוז הפולחן של חזקיהו (מלכים ב׳ י״ח:ד, כ״ב).',
    chapters: [
      {
        book: 'Exodus',
        chapters: [27],
        verses: {
          '27': [1, 2],
        },
      },
      {
        book: 'II Kings',
        chapters: [18, 23],
        verses: {
          '18': [4, 22],
          '23': [8],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Tel_Be%27er_Sheva',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/62/Tel_Be%27er_Sheva_Overview_2007041.JPG/960px-Tel_Be%27er_Sheva_Overview_2007041.JPG',
  },
  {
    id: 'hezekiah-bulla',
    kind: 'direct',
    era: 'iron2',
    sortYear: -710,
    lat: 31.775,
    lng: 35.236,
    nameEn: 'Royal Bulla (Seal Impression) of King Hezekiah',
    nameHe: 'בולת החותם המלכותית של חזקיהו מלך יהודה',
    dateEn: 'c. 715–686 BCE',
    dateHe: 'בערך 715–686 לפנה״ס',
    whereEn: 'Ophel Excavations, Jerusalem · Israel Museum',
    whereHe: 'חפירות העופל, ירושלים · מוזיאון ישראל',
    factEn:
      'Tiny fired-clay seal impression excavated in a controlled archaeological layer just south of the Temple Mount, reading in Paleo-Hebrew: "Belonging to Hezekiah [son of] Ahaz, king of Judah", flanked by a winged sun disk and ankh life symbols.',
    factHe:
      'טביעת חותם מטין שרוף שנחשפה בחפירה מבוקרת בעופל מדרום להר הבית, ועליה חרוט בכתב עברי קדום: "לחזקיהו [בן] אחז מלך יהדה", עם סמל שמש מכונפת.',
    quote: {
      original: 'לחזקיהו [בן] אחז מלך יהדה',
      en: 'Belonging to Hezekiah [son of] Ahaz, king of Judah.',
      he: 'לחזקיהו [בן] אחז מלך יהודה.',
      sourceEn: 'Ophel Bulla, Jerusalem (excavated 2009)',
      sourceHe: 'בולת העופל, ירושלים (נחשפה ב־2009)',
    },
    chapters: [
      {
        book: 'II Kings',
        chapters: [18, 20],
        verses: {
          '18': [1, 2, 5],
          '20': [1, 5],
        },
      },
      {
        book: 'Isaiah',
        chapters: [38],
        verses: {
          '38': [1, 5],
        },
      },
      {
        book: 'II Chronicles',
        chapters: [29, 32],
        verses: {
          '29': [1],
          '32': [1, 2],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/King_Hezekiah_bulla',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/5/59/LMLK%2C_Ezekiah_seals.jpg',
  },
  {
    id: 'lmlk-seals',
    kind: 'direct',
    era: 'iron2',
    sortYear: -704,
    lat: 31.565,
    lng: 34.849,
    nameEn: 'LMLK Royal Storage-Jar Seals ("Belonging to the King")',
    nameHe: 'חותמות "למלך" על קנקני האגירה של חזקיהו',
    dateEn: 'c. 705–701 BCE',
    dateHe: 'בערך 705–701 לפנה״ס',
    whereEn: 'Lachish, Jerusalem & Judean towns · Israel Museum',
    whereHe: 'לכיש, ירושלים וערי יהודה · מוזיאון ישראל',
    factEn:
      'Over 2,000 standardized storage-jar handles stamped "LMLK" (למלך, "belonging to the king") with one of four supply-center names (Hebron, Socoh, Ziph, Mamshit)—physical trace of Hezekiah’s emergency logistics ahead of Sennacherib’s 701 BCE invasion.',
    factHe:
      'למעלה מ־2,000 ידיות קנקני אגירה חתומות "למלך" בצירוף אחת מארבע ערי אספקה (חברון, שוכה, זיף, ממשת) — שריד למערך ההיערכות של חזקיהו לקראת פלישת סנחריב.',
    chapters: [
      {
        book: 'II Kings',
        chapters: [18],
        verses: {
          '18': [7, 13],
        },
      },
      {
        book: 'II Chronicles',
        chapters: [32],
        verses: {
          '32': [28, 29],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/LMLK_seal',
    imageUrl:
      'https://upload.wikimedia.org/wikipedia/commons/6/6c/Lmlk-seal_impression-h2d-gg22_2003-02-21.jpg',
  },
  {
    id: 'siloam-inscription',
    kind: 'direct',
    era: 'iron2',
    sortYear: -701,
    lat: 31.773,
    lng: 35.235,
    nameEn: 'Siloam Tunnel, Siloam Inscription & Broad Wall',
    nameHe: 'נקבת השילוח, כתובת השילוח והחומה הרחבה',
    dateEn: 'c. 701 BCE',
    dateHe: 'בערך 701 לפנה״ס',
    whereEn: 'City of David & Jewish Quarter, Jerusalem · Istanbul Archaeology Museums',
    whereHe: 'עיר דוד והרובע היהודי, ירושלים · מוזיאון איסטנבול',
    factEn:
      'The 533-meter rock-cut water tunnel channeling the Gihon Spring inside Jerusalem’s walls, its Paleo-Hebrew wall inscription celebrating the moment the two tunneling crews met pick-to-pick, and the 7-meter-thick Broad Wall built for the Assyrian siege.',
    factHe:
      'נקבת המים באורך 533 מטרים שהזרימה את מי הגיחון אל תוך העיר, כתובת השילוח בכתב עברי קדום המתארת את רגע המפגש "גרזן אל רעו" בין שתי קבוצות החוצבים, והחומה הרחבה שבנה חזקיהו לקראת המצור האשורי.',
    quote: {
      original: 'ויכו החצבם אש לקרת רעו גרזן על גרזן וילכו המים מן המוצא אל הברכה',
      en: 'The stonecutters struck each man toward his fellow, pick against pick. And the waters flowed from the spring to the pool for 1,200 cubits.',
      he: 'ויכו החוצבים איש לקראת רעהו גרזן על גרזן, וילכו המים מן המוצא אל הבריכה אלף ומאתיים אמה.',
      sourceEn: 'Siloam Tunnel Inscription, lines 3–5',
      sourceHe: 'כתובת השילוח, שורות 3–5',
    },
    chapters: [
      {
        book: 'II Kings',
        chapters: [20],
        verses: {
          '20': [20],
        },
      },
      {
        book: 'II Chronicles',
        chapters: [32],
        verses: {
          '32': [3, 4, 5, 30],
        },
      },
      {
        book: 'Isaiah',
        chapters: [22],
        verses: {
          '22': [9, 10, 11],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Siloam_inscription',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/Siloam_Inscription_2.jpg/960px-Siloam_Inscription_2.jpg',
  },
  {
    id: 'tel-lachish-ramp',
    kind: 'direct',
    era: 'iron2',
    sortYear: -701,
    lat: 31.565,
    lng: 34.849,
    nameEn: 'Tel Lachish Assyrian Siege Ramp & Battlefield',
    nameHe: 'סוללת המצור האשורית בתל לכיש',
    dateEn: '701 BCE',
    dateHe: '701 לפנה״ס',
    whereEn: 'Tel Lachish National Park, Judah',
    whereHe: 'תל לכיש, שפלת יהודה',
    factEn:
      'The only surviving Assyrian siege ramp in the ancient Near East—a 15,000-ton stone-and-earth wedge piled against Lachish’s southwest wall, met by a Judean counter-ramp, iron arrowheads, sling stones, and a perforated counter-siege chain.',
    factHe:
      'סוללת המצור האשורית היחידה ששרדה במזרח הקדום — כ־15,000 טון אבנים ועפר שנערמו מול חומת לכיש, ולמולה סוללת נגד יהודאית, ראשי חצים ואבני קלע מ־701 לפנה״ס.',
    chapters: [
      {
        book: 'II Kings',
        chapters: [18, 19],
        verses: {
          '18': [14, 17],
          '19': [8],
        },
      },
      {
        book: 'Isaiah',
        chapters: [36, 37],
        verses: {
          '36': [2],
          '37': [8],
        },
      },
      {
        book: 'Micah',
        chapters: [1],
        verses: {
          '1': [13],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Siege_of_Lachish',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/93/Assyrian_siege-engine_attacking_the_city_wall_of_Lachish%2C_part_of_the_ascending_assaulting_wave._Detail_of_a_wall_relief_dating_back_to_the_reign_of_Sennacherib%2C_700-692_BCE._From_Nineveh%2C_Iraq%2C_currently_housed_in_the_British_Museum.jpg/960px-thumbnail.jpg',
  },
  {
    id: 'royal-steward-inscription',
    kind: 'direct',
    era: 'iron2',
    sortYear: -700,
    lat: 31.773,
    lng: 35.239,
    nameEn: 'Royal Steward ("...yahu Over the House") Tomb Inscription',
    nameHe: 'כתובת "אשר על הבית" (סוכן המלך בשילוח)',
    dateEn: 'c. 700 BCE',
    dateHe: 'בערך 700 לפנה״ס',
    whereEn: 'Silwan, Jerusalem · British Museum',
    whereHe: 'כפר השילוח, ירושלים · המוזיאון הבריטי',
    factEn:
      'Rock-cut limestone tomb lintel overlooking the Kidron Valley belonging to "[Shebna?]yahu who is over the house", warning looters that no silver or gold lies inside—closely echoing Isaiah 22:15–16’s rebuke of the royal steward Shebna for hewing himself a high rock-cut tomb.',
    factHe:
      'משקוף אבן מקבר חצוב בסלע מעל נחל קדרון של "[שבנ?]יהו אשר על הבית", המזהיר כי אין בו כסף וזהב — הד מדהים לתוכחת ישעיהו כ״ב:ט״ו–ט״ז נגד שבנא הסוכן החוצב לו קבר במרום.',
    quote: {
      original: 'זאת [קברת ... ]יהו אשר על הבית אין פה כסף וזהב',
      en: 'This is [the burial of …]yahu who is over the house. There is no silver and no gold here, only [his bones] and the bones of his maidservant with him.',
      he: 'זאת קבורת […]יהו אשר על הבית; אין פה כסף וזהב, כי אם עצמותיו ועצמות אמתו איתו.',
      sourceEn: 'Silwan Royal Steward Inscription (British Museum BM 125205)',
      sourceHe: 'כתובת "אשר על הבית", המוזיאון הבריטי',
    },
    chapters: [
      {
        book: 'Isaiah',
        chapters: [22],
        verses: {
          '22': [15, 16],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Royal_Steward_inscription',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/f/f3/Cippus_-_Louvre.jpg',
  },
  {
    id: 'sennacherib-prism',
    kind: 'direct',
    era: 'iron2',
    sortYear: -691,
    lat: 36.36,
    lng: 43.15,
    nameEn: 'Sennacherib’s Annals (Taylor Prism) & Lachish Reliefs',
    nameHe: 'מנסרת סנחריב ותבליטי לכיש',
    dateEn: '691 BCE (campaign: 701 BCE)',
    dateHe: '691 לפנה״ס (המסע: 701 לפנה״ס)',
    whereEn: 'Nineveh · British Museum & Israel Museum',
    whereHe: 'נינווה · המוזיאון הבריטי ומוזיאון ישראל',
    factEn:
      'Sennacherib’s hexagonal clay prism boasts of capturing 46 fortified towns of Judah and shutting "Hezekiah the Judahite like a bird in a cage in Jerusalem," while room-sized Nineveh reliefs depict the siege of Lachish—yet neither claims Jerusalem fell.',
    factHe:
      'מנסרת החרס של סנחריב מתפארת בכיבוש 46 ערים בצורות ביהודה ובכליאת "חזקיהו היהודאי כציפור בכלוב בירושלים", ותבליטי נינווה מתארים את המצור על לכיש — אך אף אחד מהם אינו טוען שירושלים נכבשה.',
    quote: {
      en: 'As for Hezekiah the Judahite, who did not submit to my yoke: 46 of his strong walled cities I besieged and took… Himself, like a caged bird, I shut up in Jerusalem his royal city.',
      he: 'וחזקיהו היהודאי שלא נכנע לעולי — 46 ערים בצורות שלו צרתי עליהן ולכדתי… ואותו כציפור בכלוב סגרתי בירושלים עיר מלכותו.',
      sourceEn: 'Taylor Prism of Sennacherib, col. iii, lines 18–28',
      sourceHe: 'מנסרת סנחריב (מנסרת טיילור), עמודה ג׳',
    },
    chapters: [
      {
        book: 'II Kings',
        chapters: [18, 19],
        verses: {
          '18': [13, 14, 15, 16, 17],
          '19': [35, 36],
        },
      },
      {
        book: 'Isaiah',
        chapters: [36, 37],
        verses: {
          '36': [1, 2],
          '37': [36, 37],
        },
      },
      {
        book: 'II Chronicles',
        chapters: [32],
        verses: {
          '32': [1, 9, 21],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Sennacherib%27s_Annals',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Sennacherib%27s_Prism_in_the_Israel_Museum_%282%29.JPG/960px-Sennacherib%27s_Prism_in_the_Israel_Museum_%282%29.JPG',
  },
  {
    id: 'esarhaddon-treaty',
    kind: 'background',
    era: 'iron2',
    sortYear: -672,
    lat: 36.098,
    lng: 43.329,
    nameEn: 'Esarhaddon’s Succession Treaty & Hittite Suzerainty Treaties',
    nameHe: 'חוזי הנאמנות של אסרחדון ובריתות החיתים',
    dateEn: 'c. 14th–7th c. BCE (Esarhaddon: 672 BCE)',
    dateHe: 'המאות ה־14–7 לפנה״ס (אסרחדון: 672 לפנה״ס)',
    whereEn: 'Nimrud (Kalhu) & Tell Tayinat · British Museum',
    whereHe: 'כלח ותל טעינאת · המוזיאון הבריטי',
    factEn:
      'Ancient Near Eastern royal vassal treaties structured with historical prologue, exclusive loyalty stipulations, witnesses, and extended covenant curses—closely matching the literary architecture of Deuteronomy.',
    factHe:
      'בריתות וסאלים מן המזרח הקדום הבנויות מפתיחה היסטורית, חיוב נאמנות בלעדית, עדים וקללות ברית ארוכות — מבנה המקביל לצורתו הספרותית של ספר דברים.',
    quote: {
      en: 'If you hear any evil, improper, or unseemly word… you shall not conceal it, you shall come and report it; may your sky be bronze and your earth iron.',
      he: 'אם תשמע דבר רע ובלתי ראוי… אל תסתיר אותו; ויהיו שמיך נחושת וארצך ברזל.',
      sourceEn: 'Esarhaddon Succession Treaty §§10, 64 (compare Deuteronomy 13 & 28:23)',
      sourceHe: 'חוזה אסרחדון (השוו לדברים י״ג וכ״ח:כ״ג)',
    },
    chapters: [
      {
        book: 'Deuteronomy',
        chapters: [1, 6, 13, 27, 28, 29],
        verses: {
          '6': [4, 5],
          '13': [7, 8, 9],
          '28': [23, 24],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Esarhaddon%27s_Treaty_with_Ba%27al_of_Tyre',
    imageUrl:
      'https://upload.wikimedia.org/wikipedia/commons/c/c8/Treaty_of_Esarhaddon_with_Baal_of_Tyre_%28K_3500_%2B_K_4444_%2B_K_10235%29.png',
  },
  {
    id: 'ekron-inscription',
    kind: 'direct',
    era: 'iron2',
    sortYear: -660,
    lat: 31.778,
    lng: 34.851,
    nameEn: 'Ekron Royal Dedicatory Inscription',
    nameHe: 'הכתובת המלכותית מעקרון',
    dateEn: 'c. 680–650 BCE',
    dateHe: 'בערך 680–650 לפנה״ס',
    whereEn: 'Tel Miqne-Ekron · Israel Museum',
    whereHe: 'תל מקנה (עקרון) · מוזיאון ישראל',
    factEn:
      'Five-line limestone temple dedication excavated in situ inside Ekron’s monumental palace-temple, explicitly naming the city "Ekron" (עקרן) and its Philistine king Ikausu (the same name as Achish in I Samuel) and a five-generation royal dynasty.',
    factHe:
      'כתובת הקדשה בת חמש שורות מאבן גיר שנמצאה במקומה במקדש עקרון, ומזכירה במפורש את שם העיר "עקרן" ואת המלך הפלישתי אכיש (אכיוש) וארבעה מדורות שושלתו.',
    quote: {
      original: 'בת ז בן אכיש בן פדי בן יסד בן אדא בן יער שר עקרן',
      en: 'The temple which Achish (Ikausu) son of Padi, son of Ysd, son of Ada, son of Ya’ir, ruler of Ekron, built…',
      he: 'הבית הזה בנה אכיש בן פדי בן יסד בן אדא בן יער שר עקרון…',
      sourceEn: 'Ekron Royal Dedicatory Inscription, lines 1–3',
      sourceHe: 'הכתובת המלכותית מעקרון, שורות 1–3',
    },
    chapters: [
      {
        book: 'Joshua',
        chapters: [13, 15],
        verses: {
          '13': [3],
          '15': [45],
        },
      },
      {
        book: 'I Samuel',
        chapters: [5, 6],
        verses: {
          '5': [10],
          '6': [17],
        },
      },
      {
        book: 'II Kings',
        chapters: [1],
        verses: {
          '1': [2, 3],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Ekron_Royal_Dedicatory_Inscription',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/28/JRSLM_300116_Ekron_inscription.jpg/960px-JRSLM_300116_Ekron_inscription.jpg',
  },
  {
    id: 'ramat-rahel',
    kind: 'background',
    era: 'iron2',
    sortYear: -630,
    lat: 31.74,
    lng: 35.217,
    nameEn: 'Ramat Rahel Royal Palace & Garden',
    nameHe: 'הארמון והגן המלכותי ברמת רחל',
    dateEn: '7th c. BCE',
    dateHe: 'המאה ה־7 לפנה״ס',
    whereEn: 'Ramat Rahel (south of Jerusalem)',
    whereHe: 'רמת רחל (דרום ירושלים)',
    factEn:
      'Lavish late-Judean royal administrative citadel featuring carved stone window balustrades, red-painted plaster, proto-Aeolic capitals, and an irrigated pleasure garden—often linked to the cedar-and-vermilion palace Jeremiah condemned King Jehoiakim for building (Jeremiah 22:13–15).',
    factHe:
      'ארמון ומצודה מלכותית מפוארת מסוף ימי בית ראשון עם מעקות חלונות מגולפים, טיח אדום, כותרות פרוטו־איאוליות וגן נוי — רקע מוחשי לביקורת ירמיהו כ״ב על ארמון יהויקים.',
    chapters: [
      {
        book: 'Jeremiah',
        chapters: [22],
        verses: {
          '22': [13, 14, 15],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Ramat_Rachel',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1b/RamatRachelFeb162022_02.jpg/960px-RamatRachelFeb162022_02.jpg',
  },
  {
    id: 'mesad-hashavyahu',
    kind: 'direct',
    era: 'iron2',
    sortYear: -620,
    lat: 31.923,
    lng: 34.696,
    nameEn: 'Mesad Hashavyahu Ostracon (The Reaper’s Cloak Appeal)',
    nameHe: 'אוסטרקון מצד חשביהו (תלונת הקוצר על בגדו)',
    dateEn: 'c. 630–609 BCE (reign of Josiah)',
    dateHe: 'בערך 630–609 לפנה״ס (ימי יאשיהו)',
    whereEn: 'Yavneh-Yam (Mediterranean coast) · Israel Museum',
    whereHe: 'מצד חשביהו (ליד יבנה־ים) · מוזיאון ישראל',
    factEn:
      'Fourteen-line Hebrew ink petition from a fieldworker begging the fortress commander to return his confiscated garment before Sabbath/rest—the earliest real-life legal appeal echoing Torah law on returning a poor worker’s pledged cloak (Exodus 22:25–26; Deuteronomy 24:12–13).',
    factHe:
      'איגרת עברית בת 14 שורות מקוצר הפונה לשר המצודה בבקשה להשיב לו את בגדו שנלקח ממנו — העדות הממשית הקדומה ביותר ליישום דין השבת עבוט העני שבתורה (שמות כ״ב:כ״ה; דברים כ״ד:י״ב).',
    quote: {
      original: 'ויקח את בגד עבדך… השיבה נא את בגד עבדך',
      en: 'He took your servant’s garment after I had finished my harvest… Please return your servant’s garment, and do not remain silent.',
      he: 'וייקח את בגד עבדך אחרי שכיליתי את קצירי… השיבה נא את בגד עבדך ואל תחדל.',
      sourceEn: 'Yavneh-Yam Ostracon, lines 6–13 (c. 620 BCE)',
      sourceHe: 'אוסטרקון מצד חשביהו, שורות 6–13',
    },
    chapters: [
      {
        book: 'Exodus',
        chapters: [22],
        verses: {
          '22': [25, 26],
        },
      },
      {
        book: 'Deuteronomy',
        chapters: [24],
        verses: {
          '24': [12, 13, 15],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Yavne-Yam_ostracon',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/61/Mesad_Hashavyahu_Ostracon_in_Israel_Museum.jpg/960px-Mesad_Hashavyahu_Ostracon_in_Israel_Museum.jpg',
  },
  {
    id: 'nebuchadnezzar-chronicle',
    kind: 'direct',
    era: 'babylonian',
    sortYear: -605,
    lat: 32.54,
    lng: 44.42,
    nameEn: 'Nebuchadnezzar Chronicle (Carchemish & 597 BCE)',
    nameHe: 'כרוניקת נבוכדנצר (קרב כרכמיש וגלות יהויכין)',
    dateEn: '605–595 BCE',
    dateHe: '605–595 לפנה״ס',
    whereEn: 'Babylon · British Museum (BM 21946)',
    whereHe: 'בבל · המוזיאון הבריטי',
    factEn:
      'Official Babylonian state chronicle recording Nebuchadnezzar’s decisive 605 BCE victory over Pharaoh Neco II at Carchemish (Jeremiah 46:2) and the exact day—2 Adar 597 BCE—he captured Jerusalem and replaced its king.',
    factHe:
      'הכרוניקה הרשמית של בבל המתעדת את ניצחון נבוכדנצר על פרעה נכה בכרכמיש (605 לפנה״ס, ירמיהו מ״ו:ב) ואת התאריך המדויק של כיבוש ירושלים — ב׳ באדר 597 לפנה״ס.',
    quote: {
      en: 'In the seventh year, month of Kislev, the king of Akkad mustered his army and marched to Hattu. He encamped against the city of Judah and on the second day of Adar he captured the city and seized its king.',
      he: 'בשנה השביעית, בחודש כסלו, כינס מלך אכד את צבאו ועלה אל ארץ חת. הוא חנה מול עיר יהודה, וביום השני לאדר כבש את העיר ולכד את מלכה.',
      sourceEn: 'Babylonian Chronicle BM 21946, reverse lines 11–13',
      sourceHe: 'הכרוניקה הבבלית BM 21946, גב, שורות 11–13',
    },
    chapters: [
      {
        book: 'II Kings',
        chapters: [23, 24],
        verses: {
          '23': [29],
          '24': [1, 7, 10, 12, 17],
        },
      },
      {
        book: 'Jeremiah',
        chapters: [46],
        verses: {
          '46': [2],
        },
      },
      {
        book: 'II Chronicles',
        chapters: [35],
        verses: {
          '35': [20],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Nebuchadnezzar_Chronicle',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/The_cuneiform_inscription_highlights_the_conquest_of_Jerusalem_and_the_surrender_of_Jehoiakim%2C_king_of_Judah%2C_in_597_BCE._From_Babylon%2C_Iraq.jpg/960px-The_cuneiform_inscription_highlights_the_conquest_of_Jerusalem_and_the_surrender_of_Jehoiakim%2C_king_of_Judah%2C_in_597_BCE._From_Babylon%2C_Iraq.jpg',
  },
  {
    id: 'ketef-hinnom',
    kind: 'manuscript',
    era: 'iron2',
    sortYear: -600,
    lat: 31.769,
    lng: 35.225,
    nameEn: 'Ketef Hinnom Silver Scrolls',
    nameHe: 'לוחיות הכסף מכתף הינום',
    dateEn: 'c. 600 BCE (late First Temple period)',
    dateHe: 'בערך 600 לפנה״ס (סוף ימי בית ראשון)',
    whereEn: 'Ketef Hinnom, Jerusalem · Israel Museum',
    whereHe: 'כתף הינום, ירושלים · מוזיאון ישראל',
    factEn:
      'Two tiny rolled silver amulets excavated in a Jerusalem burial cave, etched in Paleo-Hebrew with the Priestly Blessing of Numbers 6:24–26—the oldest surviving biblical text ever found.',
    factHe:
      'שני קמעות כסף זעירים ממערת קבורה בירושלים ועליהם חרוטה בכתב עברי קדום ברכת כהנים מבמדבר ו׳:כ״ד–כ״ו — הטקסט המקראי הקדום ביותר שנתגלה אי־פעם.',
    quote: {
      original: 'יברך יהוה וישמרך · יאר יהוה פניו אליך וישם לך שלום',
      en: 'May the LORD bless you and keep you; may the LORD make His face shine upon you and give you peace.',
      he: 'יברכך ה׳ וישמרך, יאר ה׳ פניו אליך וישם לך שלום.',
      sourceEn: 'Ketef Hinnom Amulet II (c. 600 BCE; Numbers 6:24–26)',
      sourceHe: 'לוחית הכסף מכתף הינום II (במדבר ו׳:כ״ד–כ״ו)',
    },
    chapters: [
      {
        book: 'Numbers',
        chapters: [6],
        verses: {
          '6': [24, 25, 26],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Ketef_Hinnom_scrolls',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/46/Kettef_Hinnom_scrolls1.jpg/960px-Kettef_Hinnom_scrolls1.jpg',
  },
  {
    id: 'nebo-sarsekim-tablet',
    kind: 'direct',
    era: 'babylonian',
    sortYear: -595,
    lat: 33.059,
    lng: 44.252,
    nameEn: 'Nebo-Sarsekim Cuneiform Tablet',
    nameHe: 'לוח נבו־שרסכים',
    dateEn: '595 BCE',
    dateHe: '595 לפנה״ס',
    whereEn: 'Sippar, Babylonia · British Museum',
    whereHe: 'סיפר, בבל · המוזיאון הבריטי',
    factEn:
      'Babylonian temple receipt recording a gold offering by "Nabu-sharrussu-ukin, the chief eunuch"—the exact name and title of Nebuchadnezzar’s officer listed at Jerusalem’s breach in Jeremiah 39:3.',
    factHe:
      'קבלת מקדש בבלית המתעדת תרומת זהב של "נבו־שרסו־אוכין, רב הסריסים" — שמו ותוארו המדויקים של שר נבוכדנצר הנזכר בירמיהו ל״ט:ג.',
    quote: {
      en: '1.5 minas of gold, property of Nabu-sharrussu-ukin, the chief eunuch, which he sent via Arad-Banitu to the Esagila temple.',
      he: '1.5 מנה זהב, רכוש נבו־שרסו־אוכין רב הסריסים, ששלח אל מקדש אסגילה.',
      sourceEn: 'Sippar Receipt Tablet (British Museum BM 114789, 595 BCE)',
      sourceHe: 'לוח סיפר, המוזיאון הבריטי (595 לפנה״ס)',
    },
    chapters: [
      {
        book: 'Jeremiah',
        chapters: [39],
        verses: {
          '39': [3],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Nebo-Sarsekim_Tablet',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/90/The_chief_eunuch%2C_Nabu-sharussu-ukin_%28Nebuchadnezzar_II%27s_right-hand_man%29%2C_%22rab_sha-reshi%22%2C_donated_gold_to_the_god_Marduk_temple_at_Babylon._His_name_and_title_occur_as_Nebo-Sarsekim%2C%22rab-saris%22%2C_in_Hebrew_in_the_Book_of_Jeremiah.jpg/960px-thumbnail.jpg',
  },
  {
    id: 'babylonian-chronicles',
    kind: 'direct',
    era: 'babylonian',
    sortYear: -592,
    lat: 32.54,
    lng: 44.42,
    nameEn: 'Jehoiachin’s Rations Tablets (Babylon Palace Archives)',
    nameHe: 'לוחות הקצבות יהויכין מארמון בבל',
    dateEn: '595–570 BCE',
    dateHe: '595–570 לפנה״ס',
    whereEn: 'Babylon (near Ishtar Gate) · Pergamon Museum, Berlin',
    whereHe: 'בבל (ליד שער עשתר) · מוזיאון פרגמון בברלין',
    factEn:
      'Cuneiform palace administrative tablets excavated near Babylon’s Ishtar Gate listing monthly sesame-oil rations for "Yau-kin, king of the land of Judah" and his five sons—echoing II Kings 25:27–30’s closing note on Jehoiachin’s royal allowance in exile.',
    factHe:
      'לוחות מנהל מארמון נבוכדנצר המפרטים מנות שמן שומשום ל"יכין מלך ארץ יהודה" ולחמשת בניו — אישוש ישיר לסיום ספר מלכים (מלכים ב׳ כ״ה:כ״ז–ל׳).',
    quote: {
      en: '10 sila [of oil] for Yau-kin, king of the land of Judah; 2.5 sila for the five sons of the king of Judah.',
      he: '10 סאה [שמן] ליכין מלך ארץ יהודה; 2.5 סאה לחמשת בני מלך יהודה.',
      sourceEn: 'Babylon Ration Tablet Weidner C (592 BCE)',
      sourceHe: 'לוח הקצבות בבל (592 לפנה״ס)',
    },
    chapters: [
      {
        book: 'II Kings',
        chapters: [24, 25],
        verses: {
          '24': [12, 15],
          '25': [27, 28, 29, 30],
        },
      },
      {
        book: 'Jeremiah',
        chapters: [52],
        verses: {
          '52': [31, 32, 33, 34],
        },
      },
      {
        book: 'II Chronicles',
        chapters: [36],
        verses: {
          '36': [9, 10],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Jehoiachin%27s_Rations_Tablets',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/51/Jehoiachin_Ration_Tablet.JPG/960px-Jehoiachin_Ration_Tablet.JPG',
  },
  {
    id: 'city-of-david-bullae',
    kind: 'direct',
    era: 'babylonian',
    sortYear: -588,
    lat: 31.773,
    lng: 35.236,
    nameEn: 'City of David Clay Seal Impressions (Gemariah, Jehucal & Gedaliah)',
    nameHe: 'בולות החותם מעיר דוד (גמריהו, יוכל וגדליהו)',
    dateEn: 'c. 605–586 BCE',
    dateHe: 'בערך 605–586 לפנה״ס',
    whereEn: 'City of David, Jerusalem · Israel Museum',
    whereHe: 'עיר דוד, ירושלים · מוזיאון ישראל',
    factEn:
      'Fired clay seal impressions discovered in Jerusalem’s 586 BCE destruction layer bearing the exact names and patronymics of royal officials named in Jeremiah: Gemariah son of Shaphan (Jeremiah 36:10), Jehucal son of Shelemiah, and Gedaliah son of Pashhur (Jeremiah 38:1).',
    factHe:
      'טביעות חותם מטין שרוף משכבת חורבן 586 לפנה״ס בירושלים ובהן שמותיהם המלאים של שרי המלך הנזכרים בירמיהו: גמריהו בן שפן (ל״ו:י), יוכל בן שלמיהו וגדליהו בן פשחור (ל״ח:א).',
    quote: {
      original: 'ליהוכָל בן שלמיהו בן שבי · לגדליהו בן פשחור',
      en: 'Belonging to Jehucal son of Shelemiah son of Shovi · Belonging to Gedaliah son of Pashhur.',
      he: 'ליהוכָל בן שלמיהו בן שבי · לגדליהו בן פשחור.',
      sourceEn: 'City of David Bullae (Jeremiah 36:10; 38:1)',
      sourceHe: 'בולות עיר דוד (ירמיהו ל״ו:י; ל״ח:א)',
    },
    chapters: [
      {
        book: 'Jeremiah',
        chapters: [36, 38],
        verses: {
          '36': [10, 12],
          '38': [1, 4],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Jehucal',
  },
  {
    id: 'lachish-letters',
    kind: 'direct',
    era: 'babylonian',
    sortYear: -587,
    lat: 31.565,
    lng: 34.849,
    nameEn: 'Lachish Letters (Military Ostraca)',
    nameHe: 'מכתבי לכיש',
    dateEn: 'c. 588–586 BCE',
    dateHe: 'בערך 588–586 לפנה״ס',
    whereEn: 'Tel Lachish gatehouse · British Museum & Israel Museum',
    whereHe: 'שער תל לכיש · המוזיאון הבריטי ומוזיאון ישראל',
    factEn:
      'Twenty-one ink-on-pottery military dispatches written in the final weeks before Jerusalem’s fall; Letter 4 reports watching for the fire-signals of Lachish because "we cannot see Azekah"—directly mirroring Jeremiah 34:7.',
    factHe:
      'עשרים ואחת איגרות צבאיות על חרסים מן השבועות האחרונים לפני חורבן ירושלים; מכתב 4 מדווח שהם צופים למשואות לכיש "כי את עזקה לא נראה" — הד ישיר לירמיהו ל״ד:ז.',
    quote: {
      original: 'כי אל משאת לכש נחנ שמרם ככל האתת אשר נתן אדני כי לא נראה את עזקה',
      en: 'We are watching for the fire-signals of Lachish according to all the signs my lord gave, for we cannot see Azekah.',
      he: 'כי אל משואות לכיש אנחנו שומרים ככל האותות אשר נתן אדוני, כי לא נראה את עזקה.',
      sourceEn: 'Lachish Letter IV, lines 10–13 (compare Jeremiah 34:7)',
      sourceHe: 'מכתב לכיש ד׳, שורות 10–13 (השוו לירמיהו ל״ד:ז)',
    },
    chapters: [
      {
        book: 'Jeremiah',
        chapters: [34],
        verses: {
          '34': [6, 7],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Lachish_letters',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Steen_met_inscriptie_in_het_Lahish_schrift%2C_Bestanddeelnr_255-6141.jpg/960px-Steen_met_inscriptie_in_het_Lahish_schrift%2C_Bestanddeelnr_255-6141.jpg',
  },
  {
    id: 'ishtar-gate-babylon',
    kind: 'background',
    era: 'babylonian',
    sortYear: -575,
    lat: 32.543,
    lng: 44.422,
    nameEn: 'Ishtar Gate & Nebuchadnezzar II’s Royal Building Inscriptions',
    nameHe: 'שער עשתר וכתובות הבנייה של נבוכדנצר השני',
    dateEn: 'c. 575 BCE',
    dateHe: 'בערך 575 לפנה״ס',
    whereEn: 'Babylon · Pergamon Museum, Berlin',
    whereHe: 'בבל · מוזיאון פרגמון בברלין',
    factEn:
      'Nebuchadnezzar II’s blue glazed-brick Processional Way and royal foundation inscriptions boasting "I built Babylon magnificently by my royal power"—vivid imperial backdrop to Daniel 4:27 ("Is not this great Babylon that I have built?") and Jeremiah 50–51’s oracles against Babylon’s walls.',
    factHe:
      'שער עשתר מלבנים מזוגגות כחולות וכתובות נבוכדנצר המתפארות ב"בבל הגדולה אשר בניתי" — הרקע הממשי לדניאל ד׳:כ״ז ולנבואות ירמיהו נ׳–נ״א על חומות בבל.',
    quote: {
      en: 'I, Nebuchadnezzar, king of Babylon… pulled down these gates and laid their foundations at the water table with asphalt and bricks, and made them of bricks with blue stone on which wonderful bulls and dragons were depicted.',
      he: 'אני נבוכדנצר מלך בבל… יסדתי את השערים בלבנים וחימר ועשיתים לבנים כחולות ועליהן פרים ודרקונים.',
      sourceEn: 'Ishtar Gate Dedication Inscription of Nebuchadnezzar II',
      sourceHe: 'כתובת ההקדשה של שער עשתר',
    },
    chapters: [
      {
        book: 'Jeremiah',
        chapters: [50, 51],
        verses: {
          '51': [44, 58],
        },
      },
      {
        book: 'Daniel',
        chapters: [1, 4],
        verses: {
          '4': [27],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Ishtar_Gate',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1f/Berl%C3%ADn%2C_Museo_de_P%C3%A9rgamo_05.jpg/960px-Berl%C3%ADn%2C_Museo_de_P%C3%A9rgamo_05.jpg',
  },
  {
    id: 'al-yahudu-tablets',
    kind: 'direct',
    era: 'babylonian',
    sortYear: -560,
    lat: 32.126,
    lng: 45.231,
    nameEn: 'Al-Yahudu Tablets (Judeans in Babylonia)',
    nameHe: 'לוחות אל־יהודו (גולי יהודה בבבל)',
    dateEn: '572–477 BCE',
    dateHe: '572–477 לפנה״ס',
    whereEn: 'Rural Babylonia (near Nippur) · Bible Lands Museum, Jerusalem',
    whereHe: 'אזור בבל (ליד ניפור) · מוזיאון ארצות המקרא, ירושלים',
    factEn:
      'Over 200 Akkadian business and family contracts from "Al-Yahudu" ("Judahtown") and neighboring canal settlements near Nippur, documenting the daily life of the Babylonian exiles: their business dealings, their families, and Hebrew names that still carry the Name of God.',
    factHe:
      'למעלה מ־200 חוזים אכדיים מ"אל־יהודו" ("עיר יהודה") ומיישובי תעלות סמוכים לניפור, המתעדים את חיי היומיום, השמות העבריים וההתבססות הכלכלית של גולי בבל.',
    chapters: [
      {
        book: 'Ezekiel',
        chapters: [1, 3],
        verses: {
          '1': [1, 3],
          '3': [15],
        },
      },
      {
        book: 'Psalms',
        chapters: [137],
        verses: {
          '137': [1, 2, 3],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Al-Yahudu_Tablets',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/42/Al-Yahudu_Tablets3_%28cropped%29.jpg/960px-Al-Yahudu_Tablets3_%28cropped%29.jpg',
  },
  {
    id: 'nabonidus-cylinder',
    kind: 'direct',
    era: 'babylonian',
    sortYear: -545,
    lat: 30.962,
    lng: 46.103,
    nameEn: 'Nabonidus Cylinders (Belshazzar as Co-Regent)',
    nameHe: 'גלילי נבונאיד (בלשאצר כעוצר בבל)',
    dateEn: 'c. 555–539 BCE',
    dateHe: 'בערך 555–539 לפנה״ס',
    whereEn: 'Ur & Sippar, Iraq · British Museum',
    whereHe: 'אור וסיפר, עיראק · המוזיאון הבריטי',
    factEn:
      'Cuneiform foundation cylinders in which Babylon’s last king Nabonidus prays for his eldest son Bel-shar-usur (Belshazzar), who governed Babylon during Nabonidus’s decade-long stay in Tema—explaining why Daniel 5 offers the "third" rank in the kingdom.',
    factHe:
      'גלילי יסוד בכתב יתדות שבהם מלך בבל האחרון נבונאיד מתפלל לשלום בנו בכורו בל־שר־אוצר (בלשאצר), ששלט בבבל בהיעדרו — הסבר מדוע דניאל ה׳ מציע משרת "שליט שלישי" בממלכה.',
    quote: {
      en: 'As for Bel-shar-usur (Belshazzar), the eldest son, my offspring, instil reverence for your great godhead in his heart.',
      he: 'ולבל־שר־אוצר (בלשאצר), בני בכורי יוצא חלציי, תן יראת אלוהותך הגדולה בלבו.',
      sourceEn: 'Nabonidus Cylinder from Ur, col. ii, lines 24–26',
      sourceHe: 'גליל נבונאיד מאור, עמודה ב׳',
    },
    chapters: [
      {
        book: 'Daniel',
        chapters: [5],
        verses: {
          '5': [1, 7, 16, 29],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Cylinders_of_Nabonidus',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Cylinder_of_Nabonidus_from_the_temple_of_Shamash_at_Larsa%2C_Mesopotamia..JPG/960px-Cylinder_of_Nabonidus_from_the_temple_of_Shamash_at_Larsa%2C_Mesopotamia..JPG',
  },
  {
    id: 'cyrus-cylinder',
    kind: 'direct',
    era: 'persian',
    sortYear: -539,
    lat: 32.54,
    lng: 44.42,
    nameEn: 'Cyrus Cylinder',
    nameHe: 'גליל כורש',
    dateEn: '539 BCE',
    dateHe: '539 לפנה״ס',
    whereEn: 'Babylon · British Museum',
    whereHe: 'בבל · המוזיאון הבריטי',
    factEn:
      'Baked-clay foundation barrel in Akkadian recording what Cyrus the Great did after conquering Babylon: he sent displaced peoples home and restored their sanctuaries. It is the same royal policy that opens the book of Ezra, where Cyrus sends the exiles of Judah back to rebuild the Temple (Ezra 1:1–4).',
    factHe:
      'גליל חרס באכדית המתעד את מעשי כורש לאחר כיבוש בבל: השבת עמים גולים לארצם ושיקום מקדשיהם. זו אותה מדיניות מלכותית הפותחת את ספר עזרא, שבו כורש משיב את גולי יהודה לבנות את בית המקדש (עזרא א׳:א–ד).',
    quote: {
      en: 'I returned the images of the gods to the sanctuaries on the other side of the Tigris, whose shrines had long been in ruins… I also gathered all their former inhabitants and returned them to their habitations.',
      he: 'השבתי את מקדשי העמים שחרבו זה מכבר על כנם… ואספתי את כל יושביהם והשבותים למקומם.',
      sourceEn: 'Cyrus Cylinder, lines 30–32 (539 BCE)',
      sourceHe: 'גליל כורש, שורות 30–32 (539 לפנה״ס)',
    },
    chapters: [
      {
        book: 'Ezra',
        chapters: [1, 6],
        verses: {
          '1': [1, 2, 3],
          '6': [3, 4, 5],
        },
      },
      {
        book: 'Isaiah',
        chapters: [44, 45],
        verses: {
          '44': [28],
          '45': [1],
        },
      },
      {
        book: 'II Chronicles',
        chapters: [36],
        verses: {
          '36': [22, 23],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Cyrus_Cylinder',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e5/Cyrus_Cylinder_front.jpg/960px-Cyrus_Cylinder_front.jpg',
  },
  {
    id: 'behistun-inscription',
    kind: 'background',
    era: 'persian',
    sortYear: -520,
    lat: 34.391,
    lng: 47.436,
    nameEn: 'Behistun Inscription of Darius I',
    nameHe: 'כתובת ביסותון של דריווש הראשון',
    dateEn: 'c. 520 BCE',
    dateHe: 'בערך 520 לפנה״ס',
    whereEn: 'Mount Behistun, western Iran',
    whereHe: 'הר ביסותון, מערב איראן',
    factEn:
      'Trilingual cliff relief (Old Persian, Elamite, Babylonian—also circulated in Aramaic copies to Egypt!) narrating Darius I’s rise to the throne amid empire-wide revolts in 522–520 BCE, anchoring the exact political year of Haggai, Zechariah, and the Second Temple’s rebuilding.',
    factHe:
      'כתובת מצוק תלת־לשונית (שהופצה גם בארמית למצרים) המתעדת את עליית דריווש הראשון בתוך מרידות 522–520 לפנה״ס — הרקע המדויק לנבואות חגי וזכריה ולחידוש בניין בית שני.',
    chapters: [
      {
        book: 'Ezra',
        chapters: [4, 5, 6],
        verses: {
          '4': [24],
          '5': [6],
          '6': [1],
        },
      },
      {
        book: 'Haggai',
        chapters: [1],
        verses: {
          '1': [1],
        },
      },
      {
        book: 'Zechariah',
        chapters: [1],
        verses: {
          '1': [1, 11],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Behistun_inscription',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4b/%DA%A9%D8%AA%DB%8C%D8%A8%D9%87_%D8%AF%D8%A7%D8%B1%DB%8C%D9%88%D8%B4_%28_%D8%A8%DB%8C%D8%B3%D8%AA%D9%88%D9%86%28.jpg/960px-%DA%A9%D8%AA%DB%8C%D8%A8%D9%87_%D8%AF%D8%A7%D8%B1%DB%8C%D9%88%D8%B4_%28_%D8%A8%DB%8C%D8%B3%D8%AA%D9%88%D9%86%28.jpg',
  },
  {
    id: 'persepolis-fortification',
    kind: 'background',
    era: 'persian',
    sortYear: -500,
    lat: 29.935,
    lng: 52.891,
    nameEn: 'Persepolis Fortification Archive',
    nameHe: 'ארכיון הביצורים בפרספוליס',
    dateEn: '509–494 BCE',
    dateHe: '509–494 לפנה״ס',
    whereEn: 'Persepolis, Iran · Oriental Institute Chicago & National Museum of Iran',
    whereHe: 'פרספוליס, איראן · המכון האוריינטלי בשיקגו ומוזיאון איראן',
    factEn:
      'Thousands of clay ration and courier receipts documenting the Achaemenid Empire’s relay postal riders, royal wine and banquet disbursements, and official translators across provinces—matching the court administration depicted in Esther and Ezra.',
    factHe:
      'אלפי לוחות אספקה ושליחים המתעדים את מערכת הרצים המלכותית, משתאות החצר והתרגום ללשונות המדינות באימפריה הפרסית — רקע תואם לאסתר ולעזרא.',
    chapters: [
      {
        book: 'Esther',
        chapters: [1, 3, 8],
        verses: {
          '1': [22],
          '3': [13],
          '8': [9, 10],
        },
      },
      {
        book: 'Ezra',
        chapters: [6],
        verses: {
          '6': [1, 2],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Persepolis_Administrative_Archives',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/7/74/Persepolis_tablet.jpg',
  },
  {
    id: 'susa-palace',
    kind: 'background',
    era: 'persian',
    sortYear: -485,
    lat: 32.189,
    lng: 48.258,
    nameEn: 'Royal Palace of Susa (Shushan) & Xerxes I',
    nameHe: 'ארמון שושן וכתובות אחשוורוש (חשיארש הראשון)',
    dateEn: 'c. 515–465 BCE (Achaemenid period)',
    dateHe: 'בערך 515–465 לפנה״ס (התקופה האחמנית)',
    whereEn: 'Susa, Iran · Louvre, Paris',
    whereHe: 'שושן, איראן · מוזיאון הלובר בפריז',
    factEn:
      'Excavations of Darius I and Xerxes I’s winter palace at Susa revealed the Apadana columned hall, colored stone pavements, inner/outer courtyards, and Persian administrative loanwords that match the court setting of Esther 1.',
    factHe:
      'חפירות ארמון החורף של דריווש וחשיארש בשושן חשפו את אולם העמודים (אפדנה), רצפות אבן צבעוניות, חצרות פנימיות וחיצוניות ומונחי מנהל פרסיים התואמים את רקע מגילת אסתר.',
    chapters: [
      {
        book: 'Esther',
        chapters: [1, 2, 3, 8],
        verses: {
          '1': [2, 5, 6],
          '2': [19],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Palace_of_Darius_in_Susa',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4a/Susa_map.jpg/960px-Susa_map.jpg',
  },
  {
    id: 'elephantine-papyri',
    kind: 'direct',
    era: 'persian',
    sortYear: -407,
    lat: 24.084,
    lng: 32.885,
    nameEn: 'Elephantine Papyri',
    nameHe: 'פפירוסי יב (אלפנטינה)',
    dateEn: 'c. 495–399 BCE (Persian period)',
    dateHe: 'בערך 495–399 לפנה״ס (התקופה הפרסית)',
    whereEn: 'Elephantine Island, Egypt · Berlin & Brooklyn Museums',
    whereHe: 'האי יב, מצרים · מוזיאוני ברלין וברוקלין',
    factEn:
      'Aramaic letters from a Judean garrison in southern Egypt addressing Bagohi governor of Judah, the Jerusalem priesthood, and "Delaiah and Shelemiah sons of Sanballat governor of Samaria"—directly confirming key Persian-period figures in Nehemiah.',
    factHe:
      'מכתבים בארמית מחיל מצב יהודי בדרום מצרים אל בגוהי פחת יהודה, כוהני ירושלים ובני "סנבלט פחת שומרון" — אישוש ישיר לדמויות מרכזיות בתקופת נחמיה.',
    quote: {
      en: 'We have also sent a letter in our name to Delaiah and Shelemiah, the sons of Sanballat, governor of Samaria.',
      he: 'וגם שלחנו איגרת בשמנו אל דליה ושלמיה בני סנבלט פחת שומרון.',
      sourceEn: 'Elephantine Petition to Bagohi (407 BCE; compare Nehemiah 2:10)',
      sourceHe: 'איגרת יהודי יב אל בגוהי (407 לפנה״ס; השוו לנחמיה ב׳:י)',
    },
    chapters: [
      {
        book: 'Nehemiah',
        chapters: [2, 4, 6, 13],
        verses: {
          '2': [10, 19],
          '6': [1, 2],
          '13': [28],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Elephantine_papyri_and_ostraca',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7f/Papyrus_narrating_the_story_of_the_wise_chancellor_Ahiqar._Aramaic_script._5th_century_BCE._From_Elephantine%2C_Egypt._Neues_Museum.jpg/960px-Papyrus_narrating_the_story_of_the_wise_chancellor_Ahiqar._Aramaic_script._5th_century_BCE._From_Elephantine%2C_Egypt._Neues_Museum.jpg',
  },
  {
    id: 'yehud-coinage',
    kind: 'direct',
    era: 'persian',
    sortYear: -375,
    lat: 31.776,
    lng: 35.234,
    nameEn: 'Yehud Silver Coins (יהד)',
    nameHe: 'מטבעות פחוות יהוד (יהד)',
    dateEn: 'c. 4th c. BCE',
    dateHe: 'המאה ה־4 לפנה״ס',
    whereEn: 'Jerusalem & Judea · Israel Museum',
    whereHe: 'ירושלים ויהודה · מוזיאון ישראל',
    factEn:
      'Tiny silver coins struck in Jerusalem bearing the Paleo-Hebrew / Aramaic province name "YHD" (יהד) and occasionally the names of local governors or high priests ("Yohanan the Priest", "Hezekiah the Governor"), documenting Judah’s autonomous Persian-period administration.',
    factHe:
      'מטבעות כסף זעירים שנטבעו בירושלים ועליהם שם הפחווה "יהד" ולעיתים שמות פחות וכוהנים ("יוחנן הכהן", "יחזקיה הפחה") — עדות מוחשית למנהל יהודה בתקופה הפרסית.',
    chapters: [
      {
        book: 'Ezra',
        chapters: [2],
        verses: {
          '2': [69],
        },
      },
      {
        book: 'Nehemiah',
        chapters: [5, 11],
        verses: {
          '5': [14, 15],
        },
      },
      {
        book: 'I Chronicles',
        chapters: [9],
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Yehud_coinage',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/8/88/YehudReverse.jpg',
  },
  {
    id: 'famine-stela',
    kind: 'background',
    era: 'second-temple',
    sortYear: -200,
    lat: 24.069,
    lng: 32.873,
    nameEn: 'Famine Stela of Sehel Island',
    nameHe: 'מצבת הרעב מהאי סהל',
    dateEn: 'c. 3rd–2nd c. BCE (set in 3rd Dynasty)',
    dateHe: 'המאות ה־3–2 לפנה״ס (מיוחסת לשושלת ה־3)',
    whereEn: 'Sehel Island (Aswan), Egypt',
    whereHe: 'האי סהל (אסואן), מצרים',
    factEn:
      'Granite cliff inscription telling of seven years in which the Nile failed to rise in the days of King Djoser, of the king turning in his distress to his wise adviser Imhotep, and of a dream that brings the answer. Egypt itself remembered a seven-year famine and a ruler who needed a wise man to meet it: the world of Pharaoh’s dreams and Joseph in Genesis 41.',
    factHe:
      'כתובת סלע מצרית המספרת על שבע שנים שבהן הנילוס לא עלה בימי המלך ג׳וסר, על המלך הפונה בצרתו אל יועצו החכם אימחותפ, ועל חלום שמביא את הפתרון. מצרים עצמה זכרה רעב של שבע שנים ושליט הנזקק לאיש חכם: זה עולמם של חלומות פרעה ויוסף בבראשית מ״א.',
    chapters: [
      {
        book: 'Genesis',
        chapters: [41],
        verses: {
          '41': [1, 2, 27, 29, 30],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Famine_Stela',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/eb/Sehel-steleFamine.jpg/960px-Sehel-steleFamine.jpg',
  },
  {
    id: 'great-isaiah-scroll',
    kind: 'manuscript',
    era: 'second-temple',
    sortYear: -125,
    lat: 31.741,
    lng: 35.459,
    nameEn: 'Great Isaiah Scroll (1QIsaᵃ)',
    nameHe: 'מגילת ישעיהו השלמה (1QIsaᵃ)',
    dateEn: 'c. 125 BCE',
    dateHe: 'בערך 125 לפנה״ס',
    whereEn: 'Qumran Cave 1 · Shrine of the Book, Israel Museum',
    whereHe: 'מערה 1 בקומראן · היכל הספר, מוזיאון ישראל',
    factEn:
      'A 7.3-meter parchment scroll with all 66 chapters of Isaiah, copied about a thousand years before the oldest complete codices we have. Its text matches the book of Isaiah as we read it today very closely, chapter after chapter.',
    factHe:
      'מגילת קלף באורך 7.3 מטרים ובה כל 66 פרקי ישעיהו, שהועתקה כאלף שנה לפני כתבי היד השלמים הקדומים ביותר שבידינו. נוסחה קרוב מאוד לספר ישעיהו כפי שאנו קוראים אותו היום, פרק אחר פרק.',
    chapters: [
      {
        book: 'Isaiah',
        chapters: [1, 6, 40, 53],
        verses: {
          '40': [3, 6, 8],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Isaiah_Scroll',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/1/13/1QIsa_b.jpg',
  },
  {
    id: '4qpaleoexod-m',
    kind: 'manuscript',
    era: 'second-temple',
    sortYear: -75,
    lat: 31.741,
    lng: 35.459,
    nameEn: 'Qumran Paleo-Hebrew Exodus Scroll (4QpaleoExodᵐ)',
    nameHe: 'מגילת שמות בכתב עברי קדום מקומראן (4QpaleoExodᵐ)',
    dateEn: 'c. 100–25 BCE',
    dateHe: 'בערך 100–25 לפנה״ס',
    whereEn: 'Qumran Cave 4 · Israel Antiquities Authority',
    whereHe: 'מערה 4 בקומראן · רשות העתיקות',
    factEn:
      'Large parchment scroll of Exodus 6–37 written entirely in the ancient Hebrew script of First Temple times. It shows that the old script was still used for Torah scrolls centuries after the square script had become the usual one.',
    factHe:
      'מגילת קלף גדולה של ספר שמות (פרקים ו׳–ל״ז) הכתובה כולה בכתב העברי הקדום (דעץ) של ימי בית ראשון. היא מראה שהכתב הקדום עוד שימש לכתיבת ספרי תורה מאות שנים אחרי שהכתב המרובע נעשה הרגיל.',
    chapters: [
      {
        book: 'Exodus',
        chapters: [15, 20],
        verses: {
          '15': [1, 2],
          '20': [1, 18],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Paleo-Hebrew_alphabet',
  },
  {
    id: '4qdeut-q',
    kind: 'manuscript',
    era: 'second-temple',
    sortYear: -50,
    lat: 31.741,
    lng: 35.459,
    nameEn: 'Qumran Song of Moses Scroll (4QDeutᵠ)',
    nameHe: 'מגילת שירת האזינו מקומראן (4QDeutᵠ)',
    dateEn: 'c. 50 BCE',
    dateHe: 'בערך 50 לפנה״ס',
    whereEn: 'Qumran Cave 4 · Israel Antiquities Authority',
    whereHe: 'מערה 4 בקומראן · רשות העתיקות',
    factEn:
      'Small Dead Sea Scroll that most likely held the song of Ha’azinu by itself, for reciting. The end of the song survives (Deuteronomy 32:37–43), written out in short poetic lines.',
    factHe:
      'מגילה קטנה ממערה 4 שהכילה כנראה את שירת האזינו בפני עצמה, לשם אמירתה. שרד בה סוף השירה (דברים ל״ב:ל״ז–מ״ג), כתוב שורות קצרות כדרך שירה.',
    chapters: [
      {
        book: 'Deuteronomy',
        chapters: [32],
        verses: {
          '32': [37, 38, 39, 40, 41, 42, 43],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Qumran_Caves',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Qumran.jpeg/960px-Qumran.jpeg',
  },
  {
    id: '4qsam-a-nahash',
    kind: 'manuscript',
    era: 'second-temple',
    sortYear: -50,
    lat: 31.741,
    lng: 35.459,
    nameEn: 'Qumran Samuel Scroll (4QSamᵃ — Nahash the Ammonite)',
    nameHe: 'מגילת שמואל מקומראן (4QSamᵃ — פרשת נחש העמוני)',
    dateEn: 'c. 50–25 BCE',
    dateHe: 'בערך 50–25 לפנה״ס',
    whereEn: 'Qumran Cave 4 · Israel Antiquities Authority',
    whereHe: 'מערה 4 בקומראן · רשות העתיקות',
    factEn:
      'A Samuel scroll from Qumran that tells, before the siege of Jabesh-Gilead, what Nahash king of Ammon had already done east of the Jordan: he had oppressed Gad and Reuben and put out right eyes, and seven thousand men had fled to Jabesh-Gilead. Josephus too tells that Nahash had been putting out the right eyes of those he subdued beyond the Jordan. It shows how the threat of I Samuel 11:2 was understood in Second Temple times.',
    factHe:
      'מגילת שמואל מקומראן המספרת, לפני המצור על יבש גלעד, מה כבר עשה נחש מלך בני עמון בעבר הירדן: לחץ את בני גד ובני ראובן וניקר עין ימין, ושבעת אלפים איש נמלטו ליבש גלעד. גם יוסף בן מתתיהו מספר שנחש נהג לנקר את עין ימין של אלה שהכניע בעבר הירדן. מכאן כיצד הובן האיום שבשמואל א׳ י״א:ב בימי בית שני.',
    quote: {
      en: 'Nahash king of the Ammonites severely oppressed the Gadites and Reubenites, gouging out every right eye… and seven thousand men escaped to Jabesh-Gilead.',
      he: 'ונחש מלך בני עמון לחץ את בני גד ואת בני ראובן בחוזקה וניקר להם כל עין ימין… וימלטו שבעת אלפים איש ויבואו יבש גלעד.',
      sourceEn: '4QSamᵃ col. 10',
      sourceHe: '4QSamᵃ עמודה 10',
    },
    chapters: [
      {
        book: 'I Samuel',
        chapters: [11],
        verses: {
          '11': [1, 2],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Dead_Sea_Scrolls',
  },
  {
    id: 'pesher-habakkuk',
    kind: 'manuscript',
    era: 'second-temple',
    sortYear: -40,
    lat: 31.741,
    lng: 35.459,
    nameEn: 'Pesher Habakkuk (1QpHab)',
    nameHe: 'פשר חבקוק (1QpHab)',
    dateEn: 'c. 50–1 BCE',
    dateHe: 'בערך 50–1 לפנה״ס',
    whereEn: 'Qumran Cave 1 · Shrine of the Book, Israel Museum',
    whereHe: 'מערה 1 בקומראן · היכל הספר, מוזיאון ישראל',
    factEn:
      'Well-preserved Qumran scroll quoting Habakkuk 1–2 verse by verse (with the Divine Name written in Paleo-Hebrew) followed by the community’s actualizing commentary ("its pesher concerns…")—the earliest surviving running commentary on a biblical book.',
    factHe:
      'מגילה שמורה היטב ממערה 1 המצטטת את חבקוק א׳–ב׳ פסוק אחר פסוק (עם שם ה׳ בכתב עברי קדום) ומפרשת אותו לאור אירועי זמנה — הפירוש הרציף הקדום ביותר לספר מקראי.',
    chapters: [
      {
        book: 'Habakkuk',
        chapters: [1, 2],
        verses: {
          '1': [6],
          '2': [4],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Habakkuk_Commentary',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/0/0b/Habakkuk_Pesher.png',
  },
  {
    id: 'nahal-hever-minor-prophets',
    kind: 'manuscript',
    era: 'second-temple',
    sortYear: -20,
    lat: 31.425,
    lng: 35.335,
    nameEn: 'Nahal Hever Greek Minor Prophets Scroll (8ḤevXIIgr)',
    nameHe: 'מגילת תרי עשר ביוונית מנחל חבר (8ḤevXIIgr)',
    dateEn: 'c. 50 BCE–50 CE',
    dateHe: 'בערך 50 לפנה״ס – 50 לספירה',
    whereEn: 'Cave of Horror, Nahal Hever · Israel Antiquities Authority',
    whereHe: 'מערת האימה, נחל חבר · רשות העתיקות',
    factEn:
      'Early Jewish Greek revision of the Twelve Prophets discovered in the Judean Desert, systematically bringing the older Septuagint closer to the proto-Masoretic Hebrew while still writing the Divine Name in Paleo-Hebrew letters.',
    factHe:
      'תרגום יווני יהודי קדום לתרי עשר ממדבר יהודה, המדייק את נוסח השבעים לפי הנוסח העברי הקדם־מסורתי ומשאיר את שם ה׳ בכתב עברי קדום.',
    chapters: [
      {
        book: 'Jonah',
        chapters: [1, 2, 3, 4],
      },
      {
        book: 'Micah',
        chapters: [1, 4, 5],
      },
      {
        book: 'Habakkuk',
        chapters: [1, 2, 3],
      },
      {
        book: 'Zechariah',
        chapters: [8, 9],
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Greek_Minor_Prophets_Scroll_from_Nahal_Hever',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/1/12/Lxx_Minorprophets.gif',
  },
  {
    id: '11qps-a-psalms',
    kind: 'manuscript',
    era: 'second-temple',
    sortYear: 40,
    lat: 31.741,
    lng: 35.459,
    nameEn: 'Great Psalms Scroll (11QPsᵃ)',
    nameHe: 'מגילת התהלים הגדולה (11QPsᵃ)',
    dateEn: 'c. 30–50 CE',
    dateHe: 'בערך 30–50 לספירה',
    whereEn: 'Qumran Cave 11 · Shrine of the Book, Israel Museum',
    whereHe: 'מערה 11 בקומראן · היכל הספר, מוזיאון ישראל',
    factEn:
      'Four-meter scroll with more than 40 psalms, among them Psalms 119, 121, 136, 145, and 150. The Name of God is written each time in the ancient Hebrew script, set apart from the rest of the writing, and a note in the scroll credits David with 4,050 songs.',
    factHe:
      'מגילה באורך 4 מטרים ובה למעלה מ־40 מזמורי תהלים, בהם קי״ט, קכ״א, קל״ו, קמ״ה וק״נ. שם ה׳ נכתב בה בכל פעם בכתב העברי הקדום, מובדל משאר הכתב, ורשימה במגילה מייחסת לדוד 4,050 שירים.',
    chapters: [
      {
        book: 'Psalms',
        chapters: [119, 121, 136, 145, 150],
        verses: {
          '145': [1],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/Great_Psalms_Scroll',
    imageUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Psalms_Scroll_%28cropped%29.jpg/960px-Psalms_Scroll_%28cropped%29.jpg',
  },
  {
    id: 'en-gedi-scroll',
    kind: 'manuscript',
    era: 'second-temple',
    sortYear: 300,
    lat: 31.462,
    lng: 35.388,
    nameEn: 'En-Gedi Leviticus Scroll',
    nameHe: 'מגילת ויקרא מעין גדי',
    dateEn: 'c. 3rd–4th c. CE (radiocarbon)',
    dateHe: 'המאות ה־3–4 לספירה (תארוך פחמן)',
    whereEn: 'En-Gedi Synagogue · Israel Antiquities Authority',
    whereHe: 'בית הכנסת בעין גדי · רשות העתיקות',
    factEn:
      'Charred parchment scroll found in the En-Gedi synagogue ark and digitally "unwrapped" by micro-CT scanning in 2015, revealing Leviticus 1–2 letter-for-letter identical to the Masoretic consonantal text.',
    factHe:
      'מגילת קלף מפוחמת מארון הקודש בבית הכנסת בעין גדי שפוענחה בסריקת CT בשנת 2015, וחשפה את ויקרא א׳–ב׳ זהים אות באות לנוסח המסורה העיצורי.',
    chapters: [
      {
        book: 'Leviticus',
        chapters: [1, 2],
        verses: {
          '1': [1, 2, 3],
          '2': [1, 2],
        },
      },
    ],
    url: 'https://en.wikipedia.org/wiki/En-Gedi_Scroll',
    imageUrl:
      'https://upload.wikimedia.org/wikipedia/commons/b/b2/Ein_Gedi_Scroll_Fragment_2-Shai_Halevi-IAA.jpg',
  },
] as const;

const BY_CHAPTER = new Map<string, ArchaeologyFind[]>();
for (const find of ARCHAEOLOGY_CATALOG) {
  for (const ref of find.chapters) {
    for (const ch of ref.chapters) {
      const key = `${ref.book}:${ch}`;
      const list = BY_CHAPTER.get(key) ?? [];
      list.push(find);
      BY_CHAPTER.set(key, list);
    }
  }
}

/** Verified archaeological finds and Ancient Near Eastern parallels for a chapter. */
export function archaeologyForChapter(book: string, chapter: number): ArchaeologyFind[] {
  return BY_CHAPTER.get(`${book}:${chapter}`) ?? [];
}

/** Whether a chapter has at least one curated archaeological or historical entry. */
export function hasArchaeology(book: string, chapter: number): boolean {
  return BY_CHAPTER.has(`${book}:${chapter}`);
}

/** Specific verses in a chapter that a find illuminates (for click-to-highlight). */
export function archaeologyVersesFor(
  find: Pick<ArchaeologyFind, 'chapters'>,
  book: string,
  chapter: number,
): number[] {
  const link = find.chapters.find((c) => c.book === book && c.chapters.includes(chapter));
  const verses = link?.verses?.[chapter];
  return verses ? [...verses] : [];
}

/** Coverage counts across the curated catalog. */
export function archaeologyStats(): { finds: number; books: number; chapters: number } {
  const books = new Set<string>();
  const chapters = new Set<string>();
  for (const find of ARCHAEOLOGY_CATALOG) {
    for (const ref of find.chapters) {
      books.add(ref.book);
      for (const ch of ref.chapters) chapters.add(`${ref.book}:${ch}`);
    }
  }
  return { finds: ARCHAEOLOGY_CATALOG.length, books: books.size, chapters: chapters.size };
}
