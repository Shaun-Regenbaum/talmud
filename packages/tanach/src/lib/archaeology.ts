/**
 * Curated catalog of verifiable archaeological finds, inscriptions, ancient
 * manuscripts, and Ancient Near Eastern historical parallels tied to specific
 * chapters of Tanach.
 *
 * Shared by both the client (to know deterministically which chapters carry
 * real historical material, and to render dates/museums/links immediately) and
 * the worker (as the sole source of finds the `archaeology` producer may cite).
 * Keeping the catalog deterministic makes invented inscriptions or fake museum
 * pieces structurally impossible.
 */

export type ArchaeologyKind = 'direct' | 'manuscript' | 'background';

export interface ArchaeologyFind {
  id: string;
  kind: ArchaeologyKind;
  nameEn: string;
  nameHe: string;
  dateEn: string;
  dateHe: string;
  whereEn: string;
  whereHe: string;
  /** Short verified factual description of the artifact or historical source. */
  factEn: string;
  factHe: string;
  /** Public reference URL (museum catalog or encyclopedia entry). */
  url: string;
  /** Chapters this find illuminates. */
  chapters: readonly { book: string; chapters: readonly number[] }[];
}

export const ARCHAEOLOGY_CATALOG: readonly ArchaeologyFind[] = [
  {
    id: 'enuma-elish',
    kind: 'background',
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
    url: 'https://en.wikipedia.org/wiki/En%C5%ABma_Eli%C5%A1',
    chapters: [{ book: 'Genesis', chapters: [1, 2] }],
  },
  {
    id: 'gilgamesh-flood',
    kind: 'background',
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
    url: 'https://en.wikipedia.org/wiki/Gilgamesh_flood_myth',
    chapters: [{ book: 'Genesis', chapters: [6, 7, 8, 9] }],
  },
  {
    id: 'etemenanki-ziggurat',
    kind: 'background',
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
    url: 'https://en.wikipedia.org/wiki/Etemenanki',
    chapters: [{ book: 'Genesis', chapters: [11] }],
  },
  {
    id: 'mari-letters',
    kind: 'background',
    nameEn: 'Mari Royal Archives',
    nameHe: 'ארכיון מארי',
    dateEn: 'c. 1810–1760 BCE',
    dateHe: 'בערך 1810–1760 לפנה״ס',
    whereEn: 'Tell Hariri, Syria · Louvre & National Museum of Aleppo',
    whereHe: 'תל חרירי, סוריה · הלובר ומוזיאון חלב',
    factEn:
      'Over 20,000 Akkadian tablets from the Euphrates trade city of Mari documenting Amorite pastoral tribes, covenant rituals, and place and personal names echoing the patriarchal era (Haran, Nahor, Benjaminite tribes).',
    factHe:
      'למעלה מ־20,000 לוחות אכדיים מממלכת מארי שעל הפרת המתעדים שבטים אמוריים נודדים, טקסי ברית ושמות מקומות ואישים מן המרחב של תקופת האבות (חרן, נחור).',
    url: 'https://en.wikipedia.org/wiki/Mari,_Syria',
    chapters: [{ book: 'Genesis', chapters: [11, 12, 14, 15, 24] }],
  },
  {
    id: 'beni-hasan-tomb',
    kind: 'background',
    nameEn: 'Beni Hasan Tomb Painting (Khnumhotep II)',
    nameHe: 'ציור הקבר בבני חסן (ח׳נומחותפ השני)',
    dateEn: 'c. 1890 BCE (12th Dynasty)',
    dateHe: 'בערך 1890 לפנה״ס (השושלת ה־12)',
    whereEn: 'Beni Hasan, Middle Egypt',
    whereHe: 'בני חסן, מצרים התיכונה',
    factEn:
      'Wall painting showing a caravan of 37 Semitic ("Aamu") travelers in multicolored woven garments arriving in Egypt with donkeys and trade goods during the Middle Kingdom—a rare visual window onto Canaanite migration into Egypt.',
    factHe:
      'ציור קיר המתאר שיירה של 37 שמיים לבושים בבגדים צבעוניים היורדים למצרים עם חמורים וסחורות בימי הממלכה התיכונה — הצצה חזותית נדירה לתנועת כנענים למצרים.',
    url: 'https://en.wikipedia.org/wiki/Beni_Hasan',
    chapters: [{ book: 'Genesis', chapters: [12, 37, 42, 46] }],
  },
  {
    id: 'nuzi-tablets',
    kind: 'background',
    nameEn: 'Nuzi Tablets',
    nameHe: 'לוחות נוזי',
    dateEn: 'c. 15th–14th c. BCE',
    dateHe: 'המאות ה־15–14 לפנה״ס',
    whereEn: 'Yorghan Tepe (near Kirkuk, Iraq)',
    whereHe: 'יורגאן טפה (ליד כירכוכ, עיראק)',
    factEn:
      'Hurrian family-law contracts recording customs such as adopting a household steward as heir when childless, a barren wife providing a handmaid, and household figurines (teraphim) tied to family inheritance.',
    factHe:
      'חוזי משפחה חוריים המתעדים מנהגים כמו אימוץ בן בית כיורש בהיעדר בנים, מסירת שפחה בידי אישה עקרה, ופסלוני בית הקשורים לירושה המשפחתית.',
    url: 'https://en.wikipedia.org/wiki/Nuzi',
    chapters: [{ book: 'Genesis', chapters: [15, 16, 25, 31] }],
  },
  {
    id: 'pi-ramesses-delta',
    kind: 'background',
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
    url: 'https://en.wikipedia.org/wiki/Pi-Ramesses',
    chapters: [{ book: 'Exodus', chapters: [1, 5, 12] }],
  },
  {
    id: 'merneptah-stele',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Merneptah_Stele',
    chapters: [
      { book: 'Exodus', chapters: [1, 14, 15] },
      { book: 'Joshua', chapters: [10, 11] },
      { book: 'Judges', chapters: [1, 5] },
    ],
  },
  {
    id: 'code-of-hammurabi',
    kind: 'background',
    nameEn: 'Code of Hammurabi & Laws of Eshnunna',
    nameHe: 'חוקי חמורבי וחוקי אשנונה',
    dateEn: 'c. 1770–1750 BCE',
    dateHe: 'בערך 1770–1750 לפנה״ס',
    whereEn: 'Susa & Tell Harmal · Louvre & Iraq Museum',
    whereHe: 'שושן ותל חרמל · הלובר ומוזיאון עיראק',
    factEn:
      'Babylonian casuistic law collections sharing classic cases with Exodus 21–22 (the goring ox, injury compensation, debt servitude) while diverging on class-based penalties and capital punishment for property theft.',
    factHe:
      'קובצי חוקים בבליים הכוללים מקרים דומים למשפטים בשמות כ״א–כ״ב (שור נגח, נזקי גוף, עבדות חוב), תוך פער חד בענישה המעמדית ובעונש מוות על גניבת רכוש.',
    url: 'https://en.wikipedia.org/wiki/Code_of_Hammurabi',
    chapters: [{ book: 'Exodus', chapters: [21, 22, 23] }],
  },
  {
    id: 'en-gedi-scroll',
    kind: 'manuscript',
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
    url: 'https://en.wikipedia.org/wiki/En-Gedi_Scroll',
    chapters: [{ book: 'Leviticus', chapters: [1, 2] }],
  },
  {
    id: 'ketef-hinnom',
    kind: 'manuscript',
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
    url: 'https://en.wikipedia.org/wiki/Ketef_Hinnom_scrolls',
    chapters: [{ book: 'Numbers', chapters: [6] }],
  },
  {
    id: 'deir-alla-balaam',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Deir_Alla_inscription',
    chapters: [{ book: 'Numbers', chapters: [22, 23, 24] }],
  },
  {
    id: 'esarhaddon-treaty',
    kind: 'background',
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
    url: 'https://en.wikipedia.org/wiki/Vassal_Treaties_of_Esarhaddon',
    chapters: [{ book: 'Deuteronomy', chapters: [1, 6, 13, 27, 28, 29] }],
  },
  {
    id: 'amarna-letters',
    kind: 'background',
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
    url: 'https://en.wikipedia.org/wiki/Amarna_letters',
    chapters: [
      { book: 'Joshua', chapters: [10, 11, 12] },
      { book: 'Judges', chapters: [1, 9] },
    ],
  },
  {
    id: 'tel-hazor',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Tel_Hazor',
    chapters: [
      { book: 'Joshua', chapters: [11] },
      { book: 'Judges', chapters: [4] },
      { book: 'I Kings', chapters: [9] },
    ],
  },
  {
    id: 'khirbet-qeiyafa',
    kind: 'background',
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
    url: 'https://en.wikipedia.org/wiki/Khirbet_Qeiyafa',
    chapters: [{ book: 'I Samuel', chapters: [17] }],
  },
  {
    id: 'tel-dan-stele',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Tel_Dan_stele',
    chapters: [
      { book: 'II Samuel', chapters: [5, 7, 8] },
      { book: 'II Kings', chapters: [8, 9, 10] },
    ],
  },
  {
    id: 'gezer-calendar',
    kind: 'background',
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
    url: 'https://en.wikipedia.org/wiki/Gezer_calendar',
    chapters: [{ book: 'I Kings', chapters: [9] }],
  },
  {
    id: 'shoshenq-karnak',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Bubastite_Portal',
    chapters: [
      { book: 'I Kings', chapters: [14] },
      { book: 'II Chronicles', chapters: [12] },
    ],
  },
  {
    id: 'kurkh-monolith',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Kurkh_Monoliths',
    chapters: [{ book: 'I Kings', chapters: [20, 22] }],
  },
  {
    id: 'mesha-stele',
    kind: 'direct',
    nameEn: 'Mesha Stele (Moabite Stone)',
    nameHe: 'מצבת מישע',
    dateEn: 'c. 840 BCE',
    dateHe: 'בערך 840 לפנה״ס',
    whereEn: 'Dhiban, Jordan · Louvre, Paris',
    whereHe: 'דיבון, ירדן · מוזיאון הלובר בפריז',
    factEn:
      'Basalt victory stele of King Mesha of Moab telling his side of Moab’s revolt against Israel’s Omride dynasty—naming Omri, Israel, the tribe of Gad, and the vessels of YHWH (compare II Kings 3).',
    factHe:
      'מצבת ניצחון מבזלת של מישע מלך מואב המספרת את גרסתו למרד בבית עמרי — ומזכירה במפורש את עמרי, ישראל, איש גד וכלי ה׳ (השוו למלכים ב׳ ג׳).',
    url: 'https://en.wikipedia.org/wiki/Mesha_Stele',
    chapters: [{ book: 'II Kings', chapters: [3] }],
  },
  {
    id: 'black-obelisk-jehu',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Black_Obelisk_of_Shalmaneser_III',
    chapters: [{ book: 'II Kings', chapters: [9, 10] }],
  },
  {
    id: 'sargon-samaria',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Sargon_II',
    chapters: [{ book: 'II Kings', chapters: [15, 17] }],
  },
  {
    id: 'sennacherib-prism',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Sennacherib%27s_Annals',
    chapters: [
      { book: 'II Kings', chapters: [18, 19] },
      { book: 'Isaiah', chapters: [36, 37] },
      { book: 'II Chronicles', chapters: [32] },
    ],
  },
  {
    id: 'siloam-inscription',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Siloam_inscription',
    chapters: [
      { book: 'II Kings', chapters: [20] },
      { book: 'II Chronicles', chapters: [32] },
      { book: 'Isaiah', chapters: [22] },
    ],
  },
  {
    id: 'babylonian-chronicles',
    kind: 'direct',
    nameEn: 'Babylonian Chronicle (BM 21946) & Jehoiachin Rations Tablets',
    nameHe: 'הכרוניקה הבבלית ולוחות הקצבות יהויכין',
    dateEn: '597–592 BCE',
    dateHe: '597–592 לפנה״ס',
    whereEn: 'Babylon · British Museum & Pergamon Museum, Berlin',
    whereHe: 'בבל · המוזיאון הבריטי ומוזיאון פרגמון בברלין',
    factEn:
      'Nebuchadnezzar’s chronicle dates his capture of Jerusalem to 2 Adar (March 16, 597 BCE) and the appointment of a king of his choice (Zedekiah), while Babylonian palace ration tablets list sesame-oil rations for "Yau-kin, king of Judah" and his five sons (II Kings 25:27–30).',
    factHe:
      'הכרוניקה של נבוכדנצר מתארכת את כיבוש ירושלים לב׳ באדר 597 לפנה״ס ומינוי מלך מטעמו (צדקיהו), ולוחות הקצבות מארמון בבל מפרטים מנות שמן ל"יכין מלך ארץ יהודה" ולחמשת בניו (מלכים ב׳ כ״ה:כ״ז–ל׳).',
    url: 'https://en.wikipedia.org/wiki/Jehoiachin%27s_Rations_Tablets',
    chapters: [
      { book: 'II Kings', chapters: [24, 25] },
      { book: 'Jeremiah', chapters: [52] },
      { book: 'II Chronicles', chapters: [36] },
    ],
  },
  {
    id: 'great-isaiah-scroll',
    kind: 'manuscript',
    nameEn: 'Great Isaiah Scroll (1QIsaᵃ)',
    nameHe: 'מגילת ישעיהו השלמה (1QIsaᵃ)',
    dateEn: 'c. 125 BCE',
    dateHe: 'בערך 125 לפנה״ס',
    whereEn: 'Qumran Cave 1 · Shrine of the Book, Israel Museum',
    whereHe: 'מערה 1 בקומראן · היכל הספר, מוזיאון ישראל',
    factEn:
      'A 7.3-meter parchment scroll preserving all 66 chapters of Isaiah a full millennium earlier than the medieval Masoretic codices—matching the received text closely while preserving a handful of illuminating ancient variants.',
    factHe:
      'מגילת קלף באורך 7.3 מטרים המשמרת את כל 66 פרקי ישעיהו אלף שנה לפני כתבי היד המסורתיים מימי הביניים — בקרבה מדהימה לנוסח המקובל לצד כמה חילופי נוסח מאירים.',
    url: 'https://en.wikipedia.org/wiki/Isaiah_Scroll',
    chapters: [{ book: 'Isaiah', chapters: [1, 6, 40, 53] }],
  },
  {
    id: 'lachish-letters',
    kind: 'direct',
    nameEn: 'Lachish Letters (Ostraca)',
    nameHe: 'מכתבי לכיש',
    dateEn: 'c. 588–586 BCE',
    dateHe: 'בערך 588–586 לפנה״ס',
    whereEn: 'Tel Lachish gatehouse · British Museum & Israel Museum',
    whereHe: 'שער תל לכיש · המוזיאון הבריטי ומוזיאון ישראל',
    factEn:
      'Twenty-one ink-on-pottery military dispatches written in the final weeks before Jerusalem’s fall; Letter 4 reports watching for the fire-signals of Lachish because "we cannot see Azekah"—directly mirroring Jeremiah 34:7.',
    factHe:
      'עשרים ואחת איגרות צבאיות על חרסים מן השבועות האחרונים לפני חורבן ירושלים; מכתב 4 מדווח שהם צופים למשואות לכיש "כי את עזקה לא נראה" — הד ישיר לירמיהו ל״ד:ז.',
    url: 'https://en.wikipedia.org/wiki/Lachish_letters',
    chapters: [{ book: 'Jeremiah', chapters: [34] }],
  },
  {
    id: 'city-of-david-bullae',
    kind: 'direct',
    nameEn: 'City of David Clay Seal Impressions (Bullae)',
    nameHe: 'בולות החותם מעיר דוד (גמריהו, יוכל וגדליהו)',
    dateEn: 'c. 605–586 BCE',
    dateHe: 'בערך 605–586 לפנה״ס',
    whereEn: 'City of David, Jerusalem · Israel Museum',
    whereHe: 'עיר דוד, ירושלים · מוזיאון ישראל',
    factEn:
      'Fired clay seal impressions discovered in Jerusalem’s 586 BCE destruction layer bearing the exact names and patronymics of royal officials named in Jeremiah: Gemariah son of Shaphan (Jeremiah 36:10), Jehucal son of Shelemiah, and Gedaliah son of Pashhur (Jeremiah 38:1).',
    factHe:
      'טביעות חותם מטין שרוף משכבת חורבן 586 לפנה״ס בירושלים ובהן שמותיהם המלאים של שרי המלך הנזכרים בירמיהו: גמריהו בן שפן (ל״ו:י), יוכל בן שלמיהו וגדליהו בן פשחור (ל״ח:א).',
    url: 'https://en.wikipedia.org/wiki/Gedaliah_ben_Pashhur',
    chapters: [{ book: 'Jeremiah', chapters: [36, 38] }],
  },
  {
    id: 'nebo-sarsekim-tablet',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Nebo-Sarsekim_Tablet',
    chapters: [{ book: 'Jeremiah', chapters: [39] }],
  },
  {
    id: 'al-yahudu-tablets',
    kind: 'direct',
    nameEn: 'Al-Yahudu Tablets (Judeans in Babylonia)',
    nameHe: 'לוחות אל־יהודו (גולי יהודה בבבל)',
    dateEn: '572–477 BCE',
    dateHe: '572–477 לפנה״ס',
    whereEn: 'Rural Babylonia · Bible Lands Museum, Jerusalem',
    whereHe: 'אזור בבל · מוזיאון ארצות המקרא, ירושלים',
    factEn:
      'Over 200 Akkadian business and family contracts from "Al-Yahudu" ("Judahtown") and neighboring canal settlements near Nippur, documenting daily life, Hebrew Yahwistic names, and economic integration of the Babylonian exiles.',
    factHe:
      'למעלה מ־200 חוזים אכדיים מ"אל־יהודו" ("עיר יהודה") ומיישובי תעלות סמוכים לניפור, המתעדים את חיי היומיום, השמות העבריים וההתבססות הכלכלית של גולי בבל.',
    url: 'https://en.wikipedia.org/wiki/Al-Yahudu_Tablets',
    chapters: [
      { book: 'Ezekiel', chapters: [1, 3] },
      { book: 'Psalms', chapters: [137] },
    ],
  },
  {
    id: 'ugaritic-poetry',
    kind: 'background',
    nameEn: 'Ugaritic Tablets from Ras Shamra',
    nameHe: 'לוחות אוגרית מראס שמרה',
    dateEn: 'c. 14th–12th c. BCE',
    dateHe: 'המאות ה־14–12 לפנה״ס',
    whereEn: 'Ugarit, Syria · Louvre & National Museum of Damascus',
    whereHe: 'אוגרית, סוריה · הלובר ומוזיאון דמשק',
    factEn:
      'West Semitic poetic texts sharing the rhythmic parallelism, rare vocabulary, and storm-theophany imagery (Lebanon, Sirion, voice over the waters) recast in praise of the God of Israel in Psalm 29.',
    factHe:
      'כתבי שירה שמיים־מערביים החולקים תקבולת שירית, אוצר מילים נדיר ודימויי סערה (לבנון, שריון, קול על המים) המופנים בתהלים כ״ט אל ה׳.',
    url: 'https://en.wikipedia.org/wiki/Ugaritic_texts',
    chapters: [{ book: 'Psalms', chapters: [29, 74] }],
  },
  {
    id: 'instruction-of-amenemope',
    kind: 'background',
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
    url: 'https://en.wikipedia.org/wiki/Instruction_of_Amenemope',
    chapters: [{ book: 'Proverbs', chapters: [22, 23] }],
  },
  {
    id: 'cyrus-cylinder',
    kind: 'direct',
    nameEn: 'Cyrus Cylinder',
    nameHe: 'גליל כורש',
    dateEn: '539 BCE',
    dateHe: '539 לפנה״ס',
    whereEn: 'Babylon · British Museum',
    whereHe: 'בבל · המוזיאון הבריטי',
    factEn:
      'Baked-clay foundation barrel in Akkadian recording Cyrus the Great’s policy after conquering Babylon: returning displaced peoples and restoring local sanctuaries—historical corroboration of the imperial policy behind Ezra 1 (though Judah itself is not named on the cylinder).',
    factHe:
      'גליל חרס באכדית המתעד את מדיניות כורש לאחר כיבוש בבל: השבת עמים גולים ושיקום מקדשיהם — אישוש היסטורי למדיניות האימפריאלית שברקע עזרא א׳ (אם כי יהודה עצמה אינה נזכרת בגליל).',
    url: 'https://en.wikipedia.org/wiki/Cyrus_Cylinder',
    chapters: [
      { book: 'Ezra', chapters: [1, 6] },
      { book: 'Isaiah', chapters: [44, 45] },
      { book: 'II Chronicles', chapters: [36] },
    ],
  },
  {
    id: 'elephantine-papyri',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Elephantine_papyri_and_ostraca',
    chapters: [{ book: 'Nehemiah', chapters: [2, 4, 6, 13] }],
  },
  {
    id: 'susa-palace',
    kind: 'background',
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
    url: 'https://en.wikipedia.org/wiki/Palace_of_Darius_in_Susa',
    chapters: [{ book: 'Esther', chapters: [1, 2, 3, 8] }],
  },
  {
    id: 'nabonidus-cylinder',
    kind: 'direct',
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
    url: 'https://en.wikipedia.org/wiki/Cylinders_of_Nabonidus',
    chapters: [{ book: 'Daniel', chapters: [5] }],
  },
];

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
