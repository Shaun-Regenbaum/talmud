/**
 * Curated map of canonical parallel passages across Tanach (stories, laws,
 * psalms, and prophecies told twice—often with telling changes).
 *
 * Pure and deterministic: shared by the client to show a "Parallels" pill on
 * chapters that have a true twin elsewhere in Tanach, load both texts side by
 * side from `/api/chapter`, and explain the key differences up front.
 */

export interface ParallelPassage {
  book: string;
  chapter: number;
  /** Optional verse subset within that chapter (1-based inclusive). */
  startVerse?: number;
  endVerse?: number;
}

export interface TanachParallel {
  id: string;
  titleEn: string;
  titleHe: string;
  /** Short plain-English & Hebrew summary of what changes between the versions. */
  diffEn: string;
  diffHe: string;
  passages: readonly ParallelPassage[];
}

export const TANACH_PARALLELS: readonly TanachParallel[] = [
  {
    id: 'ten-commandments',
    titleEn: 'The Ten Commandments',
    titleHe: 'עשרת הדיברות',
    diffEn:
      'Exodus says "Remember" (זכור) the Sabbath and grounds it in Creation; Deuteronomy says "Observe" (שמור) and grounds it in the Exodus from Egypt. Deuteronomy also separates coveting a neighbor’s wife from coveting property.',
    diffHe:
      'בשמות נאמר "זכור את יום השבת" בנימוק של בריאת העולם, ובדברים נאמר "שמור" בנימוק של יציאת מצרים. דברים גם מפריד בין "לא תחמוד" אשת רעך לבין "לא תתאווה" לרכושו.',
    passages: [
      { book: 'Exodus', chapter: 20, startVerse: 1, endVerse: 17 },
      { book: 'Deuteronomy', chapter: 5, startVerse: 6, endVerse: 18 },
    ],
  },
  {
    id: 'dietary-laws',
    titleEn: 'Kosher and Forbidden Animals',
    titleHe: 'דיני מאכלות אסורים',
    diffEn:
      'Deuteronomy 14 opens by naming ten permitted wild and domestic animals (ox, sheep, goat, deer, gazelle…) before giving the split-hoof and cud signs, while Leviticus 11 begins straight with the signs and adds detailed impurity laws for carcasses.',
    diffHe:
      'דברים י״ד פותח ברשימה מפורטת של עשר חיות ובהמות מותרות לפני הסימנים, ואילו ויקרא י״א מתחיל מיד בסימני הטהרה ומוסיף דיני טומאת נבלה ושרצים.',
    passages: [
      { book: 'Leviticus', chapter: 11 },
      { book: 'Deuteronomy', chapter: 14, startVerse: 3, endVerse: 21 },
    ],
  },
  {
    id: 'festival-calendar',
    titleEn: 'The Annual Festivals',
    titleHe: 'לוח המועדים',
    diffEn:
      'Leviticus 23 frames the year around sacred convocations and agricultural offerings (like the Omer and Four Species); Numbers 28–29 lists exact public Temple sacrifices; Deuteronomy 16 focuses on the three pilgrimage feasts in the one chosen city.',
    diffHe:
      'ויקרא כ״ג מדגיש מקראי קודש ומצוות חקלאיות (עומר, ארבעת המינים), במדבר כ״ח–כ״ט מפרט את קרבנות המוסף, ודברים ט״ז מתמקד בשלוש הרגלים בעלייה למקום אחד.',
    passages: [
      { book: 'Leviticus', chapter: 23 },
      { book: 'Deuteronomy', chapter: 16, startVerse: 1, endVerse: 17 },
    ],
  },
  {
    id: 'saul-death',
    titleEn: 'Death of King Saul at Gilboa',
    titleHe: 'מות שאול בהר הגלבוע',
    diffEn:
      'I Chronicles 10 retells I Samuel 31 almost word for word, then adds an explicit theological verdict at the end (verses 13–14): Saul died for his unfaithfulness and consulting the medium at En-Dor, so God turned the kingdom over to David.',
    diffHe:
      'דברי הימים א׳ י׳ חוזר על שמואל א׳ ל״א כמעט מילה במילה, אך חותם בהסבר מפורש (פסוקים י״ג–י״ד) ששאול מת על מעלו ושאילת האוב ולכן הוסבה המלוכה לדוד.',
    passages: [
      { book: 'I Samuel', chapter: 31 },
      { book: 'I Chronicles', chapter: 10 },
    ],
  },
  {
    id: 'david-jerusalem',
    titleEn: 'David Captures Jerusalem',
    titleHe: 'כיבוש ירושלים בידי דוד',
    diffEn:
      'I Chronicles 11 skips the civil war with Ish-Bosheth—showing all Israel uniting behind David immediately—and credits Joab with climbing up first to win command of the army.',
    diffHe:
      'דברי הימים א׳ י״א מדלג על מלחמת האחים עם איש־בשת ומציג את כל ישראל מתאחדים מיד סביב דוד, ומוסיף שיואב עלה בראש וזכה להיות שר הצבא.',
    passages: [
      { book: 'II Samuel', chapter: 5, startVerse: 1, endVerse: 10 },
      { book: 'I Chronicles', chapter: 11, startVerse: 1, endVerse: 9 },
    ],
  },
  {
    id: 'ark-to-jerusalem',
    titleEn: 'Bringing the Ark to Jerusalem',
    titleHe: 'העלאת הארון לירושלים',
    diffEn:
      'Chronicles splits the journey across chapters 13 and 15–16, adds explicit Levitical choirs and priests carrying the Ark on poles (explaining why Uzzah’s first attempt failed), and inserts a medley of Psalms 105, 96, and 106.',
    diffHe:
      'דברי הימים מרחיב את הסיפור על פני פרקים י״ג וט״ו–ט״ז, מוסיף את נשיאת הארון בכתף הלויים ואת מקהלת המשוררים, ומשלב מזמור המורכב מתהלים ק״ה, צ״ו וק״ו.',
    passages: [
      { book: 'II Samuel', chapter: 6 },
      { book: 'I Chronicles', chapter: 13 },
      { book: 'I Chronicles', chapter: 15 },
    ],
  },
  {
    id: 'davidic-covenant',
    titleEn: 'Nathan’s Prophecy and the Promise to David',
    titleHe: 'נבואת נתן והברית עם בית דוד',
    diffEn:
      'II Samuel 7 warns that if David’s son sins he will be chastised "with the rod of men"; I Chronicles 17 omits that warning about sin and speaks simply of establishing Solomon’s throne forever.',
    diffHe:
      'שמואל ב׳ ז׳ כולל אזהרה שאם יחטא בן דוד ייענש "בשבט אנשים", ואילו דברי הימים א׳ י״ז משמיט את האזהרה ומדגיש את קיום המלוכה והמקדש לעולם.',
    passages: [
      { book: 'II Samuel', chapter: 7 },
      { book: 'I Chronicles', chapter: 17 },
    ],
  },
  {
    id: 'david-song-deliverance',
    titleEn: 'David’s Song of Deliverance',
    titleHe: 'שירת דוד ("וידבר דוד לה׳")',
    diffEn:
      'II Samuel 22 and Psalm 18 are the same 51-verse victory hymn with dozens of small poetic and orthographic shifts—including Psalm 18 adding its opening line "I love you, O Lord, my strength" (ארחמך ה׳ חזקי).',
    diffHe:
      'שמואל ב׳ כ״ב ותהלים י״ח הם אותה שירה בת כחמישים פסוקים עם עשרות שינויי לשון קטנים, ובהם פסוק הפתיחה "ארחמך ה׳ חזקי" שנוסף בתהלים.',
    passages: [
      { book: 'II Samuel', chapter: 22 },
      { book: 'Psalms', chapter: 18 },
    ],
  },
  {
    id: 'david-census',
    titleEn: 'David’s Census and the Threshing Floor',
    titleHe: 'מפקד דוד וגורן ארוונה',
    diffEn:
      'One of the sharpest shifts in Tanach: II Samuel 24:1 says "the anger of the Lord burned… and He incited David" to take a census, while I Chronicles 21:1 says "Satan stood up against Israel and incited David." Chronicles also records fire descending from heaven on the altar.',
    diffHe:
      'אחד השינויים המפורסמים בתנ״ך: בשמואל ב׳ כ״ד:א ה׳ מסית את דוד למנות את העם, ואילו בדברי הימים א׳ כ״א:א "ויעמוד שטן על ישראל ויסת את דוד". דברי הימים גם מוסיף ירידת אש מן השמים על המזבח.',
    passages: [
      { book: 'II Samuel', chapter: 24 },
      { book: 'I Chronicles', chapter: 21 },
    ],
  },
  {
    id: 'solomon-dream',
    titleEn: 'Solomon’s Dream at Gibeon',
    titleHe: 'חלום שלמה בגבעון',
    diffEn:
      'II Chronicles 1 notes that Moses’ bronze Tabernacle still stood at Gibeon (explaining why Solomon sacrificed there before the Temple was built), while I Kings 3 moves straight into the famous judgment of the two mothers.',
    diffHe:
      'דברי הימים ב׳ א׳ מסביר שמשכן משה ומזבח הנחושת היו עדיין בגבעון, ואילו מלכים א׳ ג׳ ממשיך מיד לסיפור משפט שלמה ושתי הנשים.',
    passages: [
      { book: 'I Kings', chapter: 3, startVerse: 4, endVerse: 15 },
      { book: 'II Chronicles', chapter: 1, startVerse: 3, endVerse: 13 },
    ],
  },
  {
    id: 'temple-dedication',
    titleEn: 'Dedication of Solomon’s Temple',
    titleHe: 'חנוכת מקדש שלמה',
    diffEn:
      'II Chronicles 6–7 mirrors Solomon’s long prayer in I Kings 8, then adds fire falling from heaven to consume the offerings and a crowd of Levitical singers chanting "For He is good, for His kindness endures forever."',
    diffHe:
      'דברי הימים ב׳ ו׳–ז׳ מקביל לתפילת שלמה במלכים א׳ ח׳, אך מוסיף אש היורדת מן השמים לאכול את הקרבנות ואת שירת הלויים "כי טוב כי לעולם חסדו".',
    passages: [
      { book: 'I Kings', chapter: 8 },
      { book: 'II Chronicles', chapter: 6 },
      { book: 'II Chronicles', chapter: 7 },
    ],
  },
  {
    id: 'queen-of-sheba',
    titleEn: 'The Queen of Sheba Visits Solomon',
    titleHe: 'ביקור מלכת שבא אצל שלמה',
    diffEn:
      'Nearly identical accounts of Solomon’s wisdom, wealth, and trade—except I Kings 11 follows immediately with Solomon’s foreign wives and idolatry, which Chronicles omits completely.',
    diffHe:
      'תיאור כמעט זהה של חוכמת שלמה ועושרו — אך במלכים א׳ י״א מגיעה מיד פרשת נשיו הנכריות והפילוג, שדברי הימים משמיט לגמרי.',
    passages: [
      { book: 'I Kings', chapter: 10 },
      { book: 'II Chronicles', chapter: 9 },
    ],
  },
  {
    id: 'kingdom-splits',
    titleEn: 'Rehoboam and the Splitting of the Kingdom',
    titleHe: 'רחבעם ופילוג הממלכה',
    diffEn:
      'Both tell the identical story of Rehoboam rejecting the elders’ advice; I Kings 12 then follows Jeroboam north to build the golden calves at Bethel and Dan, whereas II Chronicles 10–11 stays in Judah.',
    diffHe:
      'שניהם מספרים באותן מילים על דחיית עצת הזקנים בידי רחבעם; מלכים א׳ י״ב ממשיך לעגלי הזהב של ירבעם בצפון, בעוד דברי הימים ב׳ י׳ מתמקד ביהודה.',
    passages: [
      { book: 'I Kings', chapter: 12, startVerse: 1, endVerse: 24 },
      { book: 'II Chronicles', chapter: 10 },
    ],
  },
  {
    id: 'shishak-invasion',
    titleEn: 'Pharaoh Shishak Invades Judah',
    titleHe: 'מסע שישק מלך מצרים',
    diffEn:
      'I Kings 14 devotes four terse verses to Shishak plundering the Temple shields; II Chronicles 12 expands it with the prophet Shemaiah explaining the invasion as a call to humility so Jerusalem is spared.',
    diffHe:
      'מלכים א׳ י״ד מקדיש ארבעה פסוקים קצרים לביזת מגני הזהב, ודברי הימים ב׳ י״ב מרחיב עם נבואת שמעיה והכנעת רחבעם שהצילה את ירושלים מחורבן.',
    passages: [
      { book: 'I Kings', chapter: 14, startVerse: 25, endVerse: 28 },
      { book: 'II Chronicles', chapter: 12, startVerse: 1, endVerse: 12 },
    ],
  },
  {
    id: 'micaiah-ahab',
    titleEn: 'Micaiah’s Vision and Ahab’s Death',
    titleHe: 'נבואת מיכיהו בן ימלה ומות אחאב',
    diffEn:
      'One of the rare northern-kingdom stories copied into Chronicles (because King Jehoshaphat of Judah joins Ahab at Ramoth-Gilead); Chronicles adds that God explicitly turned the Aramean chariots away when Jehoshaphat cried out.',
    diffHe:
      'אחד מסיפורי ממלכת ישראל המעטים שנכנסו לדברי הימים בזכות שותפות יהושפט מלך יהודה; דברי הימים מדגיש כי ה׳ עזר ליהושפט והסית ממנו את מרכבות ארם כשזעק.',
    passages: [
      { book: 'I Kings', chapter: 22, startVerse: 1, endVerse: 38 },
      { book: 'II Chronicles', chapter: 18 },
    ],
  },
  {
    id: 'athaliah-joash',
    titleEn: 'Coup Against Athaliah and Crowning of Joash',
    titleHe: 'הדחת עתליה והמלכת יואש',
    diffEn:
      'In II Kings 11 the palace guards (Carites) carry out Jehoiada’s coup; in II Chronicles 23 Jehoiada mobilizes the priests and Levites from across Judah so no non-Levite enters the Temple.',
    diffHe:
      'במלכים ב׳ י״א אנשי המשמר המלכותי מבצעים את ההפיכה, ואילו בדברי הימים ב׳ כ״ג יהוידע מגייס את הכוהנים והלויים כדי שלא ייכנס זר לבית ה׳.',
    passages: [
      { book: 'II Kings', chapter: 11 },
      { book: 'II Chronicles', chapter: 23 },
    ],
  },
  {
    id: 'sennacherib-hezekiah',
    titleEn: 'Sennacherib’s Siege of Jerusalem (Three-Way Parallel)',
    titleHe: 'מצור סנחריב על ירושלים (מקבילה משולשת)',
    diffEn:
      'II Kings 18–19 and Isaiah 36–37 run almost verse for verse, except Isaiah skips Hezekiah’s silver-and-gold tribute to Sennacherib (II Kings 18:14–16). II Chronicles 32 condenses the speeches and spotlights Hezekiah’s water tunnel and wall-building.',
    diffHe:
      'מלכים ב׳ י״ח–י״ט וישעיהו ל״ו–ל״ז מקבילים כמעט פסוק בפסוק, אך ישעיהו משמיט את תשלום המס של חזקיהו לסנחריב (מלכים ב׳ י״ח:י״ד–ט״ז). דברי הימים ב׳ ל״ב מקצר את הנאומים ומדגיש את סתימת המעיינות והביצורים.',
    passages: [
      { book: 'II Kings', chapter: 18, startVerse: 13, endVerse: 37 },
      { book: 'Isaiah', chapter: 36 },
      { book: 'II Chronicles', chapter: 32 },
    ],
  },
  {
    id: 'hezekiah-deliverance',
    titleEn: 'Isaiah’s Oracle and the Assyrian Withdrawal',
    titleHe: 'נבואת ישעיהו ונסיגת אשור',
    diffEn:
      'II Kings 19 and Isaiah 37 preserve the same dramatic prayer of Hezekiah and Isaiah’s taunt-poem against Sennacherib’s pride, ending with the sudden destruction of the Assyrian camp.',
    diffHe:
      'מלכים ב׳ י״ט וישעיהו ל״ז משמרים אותה תפילה של חזקיהו ואותה נבואת לעג על גאוות סנחריב, עד לתבוסת מחנה אשור.',
    passages: [
      { book: 'II Kings', chapter: 19 },
      { book: 'Isaiah', chapter: 37 },
    ],
  },
  {
    id: 'hezekiah-illness',
    titleEn: 'Hezekiah’s Illness and the Babylonian Envoys',
    titleHe: 'מחלת חזקיהו ומשלחת בבל',
    diffEn:
      'Isaiah 38 inserts Hezekiah’s poignant 12-verse thanksgiving poem after his recovery (verses 9–20), which does not appear in II Kings 20.',
    diffHe:
      'ישעיהו ל״ח מוסיף את מכתב ההודיה השירי של חזקיהו לאחר החלמתו (פסוקים ט׳–כ׳), שאינו מופיע במלכים ב׳ כ׳.',
    passages: [
      { book: 'II Kings', chapter: 20 },
      { book: 'Isaiah', chapter: 38 },
      { book: 'Isaiah', chapter: 39 },
    ],
  },
  {
    id: 'josiah-scroll',
    titleEn: 'Josiah Finds the Torah Scroll and Renews the Covenant',
    titleHe: 'מציאת ספר התורה ורפורמת יאשיהו',
    diffEn:
      'In II Kings 22–23 Josiah’s purge of idolatry happens AFTER the scroll is found; in II Chronicles 34 Josiah begins purging Judah and northern Israel years BEFORE the scroll is discovered during Temple repairs.',
    diffHe:
      'במלכים ב׳ כ״ב–כ״ג ביעור העבודה הזרה בא אחרי מציאת הספר, ואילו בדברי הימים ב׳ ל״ד יאשיהו מתחיל לטהר את יהודה וישראל עוד לפני מציאת הספר בבדק הבית.',
    passages: [
      { book: 'II Kings', chapter: 22 },
      { book: 'II Kings', chapter: 23 },
      { book: 'II Chronicles', chapter: 34 },
      { book: 'II Chronicles', chapter: 35 },
    ],
  },
  {
    id: 'fall-of-jerusalem',
    titleEn: 'Fall of Jerusalem and Jehoiachin’s Release',
    titleHe: 'חורבן ירושלים ושחרור יהויכין',
    diffEn:
      'II Kings 25 and Jeremiah 52 share the same historical appendix on the 586 BCE destruction and Jehoiachin’s ration in Babylon (Jeremiah 52 adds exact exile counts in verses 28–30); II Chronicles 36 ends instead on hope—Cyrus’s decree to rebuild.',
    diffHe:
      'מלכים ב׳ כ״ה וירמיהו נ״ב חולקים אותו נספח היסטורי על חורבן 586 לפנה״ס (ירמיהו מוסיף מספרי גולים מדויקים בפסוקים כ״ח–ל׳); דברי הימים ב׳ ל״ו בוחר לסיים בתקווה — הצהרת כורש.',
    passages: [
      { book: 'II Kings', chapter: 25 },
      { book: 'Jeremiah', chapter: 52 },
      { book: 'II Chronicles', chapter: 36 },
    ],
  },
  {
    id: 'swords-to-plowshares',
    titleEn: 'Swords into Plowshares',
    titleHe: 'וכתתו חרבותם לאתים',
    diffEn:
      'Isaiah 2:2–4 and Micah 4:1–3 share the same vision of nations streaming to Zion; Micah adds an extra line of rural peace ("every person shall sit under his vine and fig tree") and ends with each nation walking in the name of its god while Israel walks with YHWH.',
    diffHe:
      'ישעיהו ב׳:ב–ד ומיכה ד׳:א–ג חולקים אותו חזון של נהירת העמים לציון; מיכה מוסיף את "וישבו איש תחת גפנו ותחת תאנתו" ומסיים בהליכת כל עם בשם אלוהיו ואנחנו בשם ה׳.',
    passages: [
      { book: 'Isaiah', chapter: 2, startVerse: 2, endVerse: 4 },
      { book: 'Micah', chapter: 4, startVerse: 1, endVerse: 5 },
    ],
  },
  {
    id: 'twin-psalms-14-53',
    titleEn: 'The Fool Says "There Is No God"',
    titleHe: 'אמר נבל בלבו אין אלוהים',
    diffEn:
      'Psalm 14 and Psalm 53 are virtually the same psalm—except Psalm 53 systematically swaps the personal Name YHWH for Elohim (characteristic of the "Elohistic Psalter" in Psalms 42–83) and rewrites verse 6 with a vivid image of scattered bones.',
    diffHe:
      'תהלים י״ד ותהלים נ״ג הם אותו מזמור כמעט מילה במילה — אך מזמור נ״ג מחליף בעקביות את שם הויה ב"אלוהים" (כדרכו של קובץ תהלים מ״ב–פ״ג) ומשנה את פסוק ו׳ לדימוי פיזור עצמות.',
    passages: [
      { book: 'Psalms', chapter: 14 },
      { book: 'Psalms', chapter: 53 },
    ],
  },
  {
    id: 'twin-psalms-40-70',
    titleEn: 'Hasten to Rescue Me',
    titleHe: 'אלוהים להצילני ה׳ לעזרתי חושה',
    diffEn:
      'All five verses of Psalm 70 repeat the closing urgent plea of Psalm 40 (verses 14–18), excerpted as a standalone emergency prayer.',
    diffHe:
      'כל חמשת פסוקי תהלים ע׳ הם חזרה על סיומו הבהול של תהלים מ׳ (פסוקים י״ד–י״ח), שנעשו לתפילת צרה עצמאית.',
    passages: [
      { book: 'Psalms', chapter: 40, startVerse: 14, endVerse: 18 },
      { book: 'Psalms', chapter: 70 },
    ],
  },
  {
    id: 'composite-psalm-108',
    titleEn: 'Psalm 108 (Built from Psalms 57 and 60)',
    titleHe: 'תהלים ק״ח (צירוף של נ״ז וס׳)',
    diffEn:
      'Psalm 108 stitches together the joyous praise ending of Psalm 57 (verses 8–12) with the military oracle ending of Psalm 60 (verses 7–14), dropping both earlier psalms’ dark opening laments.',
    diffHe:
      'תהלים ק״ח מחבר את שירת ההודיה שבסוף מזמור נ״ז (פסוקים ח׳–י״ב) עם הנבואה הצבאית שבסוף מזמור ס׳ (פסוקים ז׳–י״ד), תוך השמטת פתיחות הצרה שבשני המזמורים.',
    passages: [
      { book: 'Psalms', chapter: 108 },
      { book: 'Psalms', chapter: 57, startVerse: 8, endVerse: 12 },
      { book: 'Psalms', chapter: 60, startVerse: 7, endVerse: 14 },
    ],
  },
  {
    id: 'psalm-16-chronicles',
    titleEn: 'Song of Thanks Before the Ark',
    titleHe: 'מזמור ההודיה לפני הארון',
    diffEn:
      'I Chronicles 16:8–36 weaves together Psalm 105:1–15, almost all of Psalm 96, and the opening/closing verses of Psalm 106 into one inaugural Temple liturgy.',
    diffHe:
      'דברי הימים א׳ ט״ז:ח–ל״ו שוזר יחד את תהלים ק״ה:א–ט״ו, כמעט את כל תהלים צ״ו, ואת פסוקי הפתיחה והסיום של תהלים ק״ו למזמור חנוכה אחד.',
    passages: [
      { book: 'I Chronicles', chapter: 16, startVerse: 8, endVerse: 36 },
      { book: 'Psalms', chapter: 96 },
      { book: 'Psalms', chapter: 105, startVerse: 1, endVerse: 15 },
    ],
  },
  {
    id: 'cyrus-decree',
    titleEn: 'The Decree of Cyrus',
    titleHe: 'הצהרת כורש',
    diffEn:
      'The closing two verses of II Chronicles 36 (the end of the Hebrew Bible) repeat the opening proclamation of Ezra 1 word for word—with Ezra continuing the sentence into the practical call to bring silver, gold, and Temple vessels.',
    diffHe:
      'שני הפסוקים החותמים את דברי הימים ב׳ ל״ו (סוף התנ״ך) חוזרים מילה במילה על פתיחת עזרא א׳, שבה המשפט ממשיך לקריאה המעשית להעלות כסף, זהב וכלי מקדש.',
    passages: [
      { book: 'II Chronicles', chapter: 36, startVerse: 22, endVerse: 23 },
      { book: 'Ezra', chapter: 1, startVerse: 1, endVerse: 4 },
    ],
  },
  {
    id: 'returnees-list',
    titleEn: 'Census of Those Who Returned from Babylon',
    titleHe: 'רשימת שבי ציון מבבל',
    diffEn:
      'Ezra 2 and Nehemiah 7 record the same census of returning families with identical grand total (42,360), though individual family tallies and spelling variants differ slightly across the two lists.',
    diffHe:
      'עזרא ב׳ ונחמיה ז׳ מביאים אותה רשימת משפחות עולי בבל באותו סך הכול (42,360), עם הבדלים קטנים במספרי חלק מן המשפחות ובאיות השמות.',
    passages: [
      { book: 'Ezra', chapter: 2 },
      { book: 'Nehemiah', chapter: 7, startVerse: 6, endVerse: 72 },
    ],
  },
];

const BY_CHAPTER = new Map<string, TanachParallel[]>();
for (const parallel of TANACH_PARALLELS) {
  const seenInParallel = new Set<string>();
  for (const p of parallel.passages) {
    const key = `${p.book}:${p.chapter}`;
    if (seenInParallel.has(key)) continue;
    seenInParallel.add(key);
    const list = BY_CHAPTER.get(key) ?? [];
    list.push(parallel);
    BY_CHAPTER.set(key, list);
  }
}

/** Curated parallel passages that include this chapter. */
export function parallelsForChapter(book: string, chapter: number): TanachParallel[] {
  return BY_CHAPTER.get(`${book}:${chapter}`) ?? [];
}

/** Whether a chapter has a canonical parallel elsewhere in Tanach. */
export function hasParallels(book: string, chapter: number): boolean {
  return BY_CHAPTER.has(`${book}:${chapter}`);
}
