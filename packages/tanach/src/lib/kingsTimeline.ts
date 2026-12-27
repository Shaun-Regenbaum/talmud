/**
 * Deterministic historical timeline card ("Who is king right now?") for
 * Prophets, Chronicles, and late narrative books.
 *
 * Readers in Kings, Isaiah, Jeremiah, Chronicles, and the Twelve Prophets
 * constantly lose track of which king sits in Judah, which sits in Israel,
 * which prophets overlap, and which regional empire is on the border. Keeping
 * this deterministic makes it instant (0 ms, $0) and prevents chronological
 * hallucinations.
 */

export interface ChapterTimeline {
  eraEn: string;
  eraHe: string;
  dateEn: string;
  dateHe: string;
  judahEn?: string;
  judahHe?: string;
  israelEn?: string;
  israelHe?: string;
  prophetsEn?: string;
  prophetsHe?: string;
  empireEn: string;
  empireHe: string;
  noteEn: string;
  noteHe: string;
}

interface TimelineRule {
  book: string;
  from: number;
  to: number;
  entry: ChapterTimeline;
}

const RULES: readonly TimelineRule[] = [
  // Joshua & Judges
  {
    book: 'Joshua',
    from: 1,
    to: 24,
    entry: {
      eraEn: 'Entry into Canaan',
      eraHe: 'הכניסה לארץ',
      dateEn: 'c. 13th–12th c. BCE',
      dateHe: 'המאות ה־13–12 לפנה״ס',
      prophetsEn: 'Joshua son of Nun',
      prophetsHe: 'יהושע בן נון',
      empireEn: 'Late Bronze Egypt & Canaanite city-states',
      empireHe: 'מצרים של הברונזה המאוחרת וערי כנען',
      noteEn: 'Before the monarchy: tribal confederation entering and dividing the land of Canaan.',
      noteHe: 'לפני תקופת המלוכה: התנחלות השבטים וחלוקת הנחלות בארץ כנען.',
    },
  },
  {
    book: 'Judges',
    from: 1,
    to: 21,
    entry: {
      eraEn: 'Period of the Judges',
      eraHe: 'תקופת השופטים',
      dateEn: 'c. 1200–1025 BCE',
      dateHe: 'בערך 1200–1025 לפנה״ס',
      prophetsEn: 'Deborah, Gideon, Samuel (late)',
      prophetsHe: 'דבורה, גדעון, שמואל (בסוף התקופה)',
      empireEn: 'No dominant empire; Philistines, Moab, Midian, Ammon',
      empireHe: 'ללא אימפריה שלטת; פלישתים, מואב, מדיין ועמון',
      noteEn:
        '"In those days there was no king in Israel": local charismatic leaders arise during regional crises.',
      noteHe: '"בימים ההם אין מלך בישראל" — מנהיגים מקומיים קמים בעתות משבר אזוריות.',
    },
  },
  // I & II Samuel
  {
    book: 'I Samuel',
    from: 1,
    to: 8,
    entry: {
      eraEn: 'End of the Judges',
      eraHe: 'סוף תקופת השופטים',
      dateEn: 'c. 1050–1025 BCE',
      dateHe: 'בערך 1050–1025 לפנה״ס',
      prophetsEn: 'Samuel',
      prophetsHe: 'שמואל',
      empireEn: 'Philistine city-states (Pentapolis)',
      empireHe: 'חמשת סרני פלישתים',
      noteEn: 'Shiloh falls and Philistine pressure drives Israel to ask Samuel for a king.',
      noteHe: 'חורבן שילה ולחץ הפלישתים מביאים את ישראל לבקש משמואל מלך.',
    },
  },
  {
    book: 'I Samuel',
    from: 9,
    to: 31,
    entry: {
      eraEn: 'United Monarchy (Saul)',
      eraHe: 'ראשית המלוכה (שאול)',
      dateEn: 'c. 1025–1005 BCE',
      dateHe: 'בערך 1025–1005 לפנה״ס',
      judahEn: 'Saul (all Israel)',
      judahHe: 'שאול (כל ישראל)',
      prophetsEn: 'Samuel, Gad',
      prophetsHe: 'שמואל, גד החוזה',
      empireEn: 'Philistia & Ammon',
      empireHe: 'פלישתים ועמון',
      noteEn:
        'Israel’s first king fights Philistia and Ammon while young David rises and flees into Judah.',
      noteHe: 'המלך הראשון נלחם בפלישתים ובעמון בזמן שדוד עולה ונמלט במדבר יהודה.',
    },
  },
  {
    book: 'II Samuel',
    from: 1,
    to: 24,
    entry: {
      eraEn: 'United Monarchy (David)',
      eraHe: 'הממלכה המאוחדת (דוד)',
      dateEn: 'c. 1005–970 BCE',
      dateHe: 'בערך 1005–970 לפנה״ס',
      judahEn: 'David (all Israel)',
      judahHe: 'דוד (כל ישראל)',
      prophetsEn: 'Nathan, Gad',
      prophetsHe: 'נתן הנביא, גד החוזה',
      empireEn: 'Regional vacuum; Aram, Moab, Edom, Philistia',
      empireHe: 'ריק אימפריאלי; ארם, מואב, אדום ופלישתים',
      noteEn:
        'David unites the tribes in Jerusalem, brings up the Ark, and faces family turmoil and Absalom’s revolt.',
      noteHe: 'דוד מאחד את השבטים בירושלים, מעלה את הארון ומתמודד עם מרד אבשלום.',
    },
  },
  // I Kings
  {
    book: 'I Kings',
    from: 1,
    to: 11,
    entry: {
      eraEn: 'United Monarchy (Solomon)',
      eraHe: 'הממלכה המאוחדת (שלמה)',
      dateEn: 'c. 970–931 BCE',
      dateHe: 'בערך 970–931 לפנה״ס',
      judahEn: 'Solomon (all Israel)',
      judahHe: 'שלמה (כל ישראל)',
      prophetsEn: 'Nathan, Ahijah of Shiloh',
      prophetsHe: 'נתן, אחיה השילוני',
      empireEn: 'Egypt (21st–22nd Dyn.), Tyre & Aram',
      empireHe: 'מצרים, צור וארם',
      noteEn:
        'Peak of the united kingdom: building the First Temple, trade expansion, and the seeds of north–south split.',
      noteHe: 'שיא הממלכה המאוחדת: בניין בית ראשון, מסחר רחב וניצני הקרע בין צפון לדרום.',
    },
  },
  {
    book: 'I Kings',
    from: 12,
    to: 15,
    entry: {
      eraEn: 'Divided Kingdom (Early Split)',
      eraHe: 'פילוג הממלכה',
      dateEn: 'c. 931–885 BCE',
      dateHe: 'בערך 931–885 לפנה״ס',
      judahEn: 'Rehoboam → Abijam → Asa',
      judahHe: 'רחבעם ← אבים ← אסא',
      israelEn: 'Jeroboam I → Nadab → Baasha',
      israelHe: 'ירבעם א׳ ← נדב ← בעשא',
      prophetsEn: 'Ahijah, Shemaiah, Jehu ben Hanani',
      prophetsHe: 'אחיה, שמעיה, יהוא בן חנני',
      empireEn: 'Egypt (Shishak / Shoshenq I) & Aram-Damascus',
      empireHe: 'מצרים (שישק) וארם דמשק',
      noteEn:
        'Ten northern tribes break away under Jeroboam; border wars flare between Judah and Israel.',
      noteHe: 'עשרת השבטים מתפלגים תחת ירבעם, ומלחמות גבול פורצות בין יהודה לישראל.',
    },
  },
  {
    book: 'I Kings',
    from: 16,
    to: 22,
    entry: {
      eraEn: 'Divided Kingdom (House of Omri)',
      eraHe: 'ימי בית עמרי',
      dateEn: 'c. 885–852 BCE',
      dateHe: 'בערך 885–852 לפנה״ס',
      judahEn: 'Asa → Jehoshaphat',
      judahHe: 'אסא ← יהושפט',
      israelEn: 'Omri → Ahab → Ahaziah',
      israelHe: 'עמרי ← אחאב ← אחזיהו',
      prophetsEn: 'Elijah, Micaiah ben Imlah',
      prophetsHe: 'אליהו הנביא, מיכיהו בן ימלה',
      empireEn: 'Aram-Damascus & rising Assyria (Shalmaneser III)',
      empireHe: 'ארם דמשק ועליית אשור (שלמנאסר השלישי)',
      noteEn:
        'Omri builds Samaria; Ahab and Jezebel bring Phoenician Baal worship, sparking Elijah’s confrontation.',
      noteHe: 'עמרי בונה את שומרון; אחאב ואיזבל מביאים את פולחן הבעל ומולידים את מאבק אליהו.',
    },
  },
  // II Kings
  {
    book: 'II Kings',
    from: 1,
    to: 8,
    entry: {
      eraEn: 'Divided Kingdom (Elisha Era)',
      eraHe: 'תקופת אלישע',
      dateEn: 'c. 852–841 BCE',
      dateHe: 'בערך 852–841 לפנה״ס',
      judahEn: 'Jehoshaphat → Jehoram → Ahaziah',
      judahHe: 'יהושפט ← יהורם ← אחזיהו',
      israelEn: 'Joram (son of Ahab)',
      israelHe: 'יהורם בן אחאב',
      prophetsEn: 'Elijah → Elisha',
      prophetsHe: 'אליהו ← אלישע',
      empireEn: 'Aram-Damascus (Ben-Hadad, Hazael) & Moab (Mesha)',
      empireHe: 'ארם דמשק (חזאל) ומואב (מישע)',
      noteEn: 'Moab revolts and Aram besieges Samaria while Elisha advises kings and heals Naaman.',
      noteHe: 'מואב מורדת וארם צרה על שומרון בזמן שאלישע פועל בממלכת ישראל.',
    },
  },
  {
    book: 'II Kings',
    from: 9,
    to: 14,
    entry: {
      eraEn: 'Divided Kingdom (Jehu Dynasty)',
      eraHe: 'שושלת יהוא',
      dateEn: 'c. 841–753 BCE',
      dateHe: 'בערך 841–753 לפנה״ס',
      judahEn: 'Athaliah → Joash → Amaziah → Uzziah',
      judahHe: 'עתליה ← יואש ← אמציה ← עוזיהו',
      israelEn: 'Jehu → Jehoahaz → Joash → Jeroboam II',
      israelHe: 'יהוא ← יהואחז ← יואש ← ירבעם ב׳',
      prophetsEn: 'Elisha, Jonah, Amos, Hosea',
      prophetsHe: 'אלישע, יונה, עמוס, הושע',
      empireEn: 'Aram-Damascus → early Assyria (tribute of Jehu)',
      empireHe: 'ארם דמשק ← אשור (מנחת יהוא)',
      noteEn:
        'Jehu wipes out the House of Ahab; later Jeroboam II and Uzziah enjoy a final boom before Assyria surges.',
      noteHe: 'יהוא מפיל את בית אחאב; בימי ירבעם ב׳ ועוזיהו שורר שגשוג אחרון לפני עליית אשור.',
    },
  },
  {
    book: 'II Kings',
    from: 15,
    to: 17,
    entry: {
      eraEn: 'Fall of the Northern Kingdom',
      eraHe: 'נפילת ממלכת ישראל',
      dateEn: 'c. 750–722 BCE',
      dateHe: 'בערך 750–722 לפנה״ס',
      judahEn: 'Uzziah → Jotham → Ahaz',
      judahHe: 'עוזיהו ← יותם ← אחז',
      israelEn: 'Menahem → Pekah → Hoshea (last king)',
      israelHe: 'מנחם ← פקח ← הושע (המלך האחרון)',
      prophetsEn: 'Isaiah, Hosea, Micah',
      prophetsHe: 'ישעיהו, הושע, מיכה',
      empireEn: 'Neo-Assyrian Empire (Tiglath-Pileser III, Shalmaneser V, Sargon II)',
      empireHe: 'האימפריה האשורית (תגלת־פלאסר, שלמנאסר, סרגון)',
      noteEn:
        'Rapid coups weaken Samaria until Assyria conquers the north and exiles the ten tribes in 722 BCE.',
      noteHe:
        'הפיכות חצר מחלישות את שומרון עד שאשור כובשת את הממלכה ומגלה את עשרת השבטים ב־722 לפנה״ס.',
    },
  },
  {
    book: 'II Kings',
    from: 18,
    to: 20,
    entry: {
      eraEn: 'Hezekiah & the Assyrian Crisis',
      eraHe: 'חזקיהו והמשבר האשורי',
      dateEn: 'c. 715–686 BCE (siege: 701 BCE)',
      dateHe: 'בערך 715–686 לפנה״ס (המצור: 701 לפנה״ס)',
      judahEn: 'Hezekiah',
      judahHe: 'חזקיהו',
      prophetsEn: 'Isaiah, Micah',
      prophetsHe: 'ישעיהו, מיכה',
      empireEn: 'Neo-Assyrian Empire (Sennacherib)',
      empireHe: 'האימפריה האשורית (סנחריב)',
      noteEn:
        'After Samaria falls, Judah stands alone; Sennacherib takes 46 Judean towns and besieges Jerusalem, which survives.',
      noteHe: 'לאחר נפילת שומרון יהודה נותרת לבדה; סנחריב כובש את ערי יהודה וצר על ירושלים שניצלת.',
    },
  },
  {
    book: 'II Kings',
    from: 21,
    to: 23,
    entry: {
      eraEn: 'Manasseh to Josiah’s Reform',
      eraHe: 'מנשה עד רפורמת יאשיהו',
      dateEn: 'c. 687–609 BCE',
      dateHe: 'בערך 687–609 לפנה״ס',
      judahEn: 'Manasseh → Amon → Josiah',
      judahHe: 'מנשה ← אמון ← יאשיהו',
      prophetsEn: 'Zephaniah, Huldah, Nahum, young Jeremiah',
      prophetsHe: 'צפניה, חולדה, נחום, ירמיהו בראשית דרכו',
      empireEn: 'Assyria collapsing → Egypt & rising Babylon',
      empireHe: 'דעיכת אשור ← מצרים ועליית בבל',
      noteEn:
        'After Manasseh’s long vassalage to Assyria, Josiah restores the Temple and centralizes worship before falling at Megiddo.',
      noteHe: 'לאחר שנות מנשה תחת אשור, יאשיהו מחדש את הברית ומטהר את הפולחן עד מותו במגידו.',
    },
  },
  {
    book: 'II Kings',
    from: 24,
    to: 25,
    entry: {
      eraEn: 'Fall of Judah & Babylonian Exile',
      eraHe: 'חורבן יהודה וגלות בבל',
      dateEn: '609–561 BCE (Temple destroyed: 586 BCE)',
      dateHe: '609–561 לפנה״ס (החורבן: 586 לפנה״ס)',
      judahEn: 'Jehoiakim → Jehoiachin → Zedekiah',
      judahHe: 'יהויקים ← יהויכין ← צדקיהו',
      prophetsEn: 'Jeremiah, Ezekiel, Habakkuk',
      prophetsHe: 'ירמיהו, יחזקאל, חבקוק',
      empireEn: 'Neo-Babylonian Empire (Nebuchadnezzar II)',
      empireHe: 'האימפריה הבבלית (נבוכדנצר השני)',
      noteEn:
        'Babylon defeats Egypt, exiles Jehoiachin in 597 BCE, and burns Jerusalem and the First Temple in 586 BCE.',
      noteHe:
        'בבל מביסה את מצרים, מגלה את יהויכין ב־597 לפנה״ס ומחריבה את ירושלים ובית ראשון ב־586 לפנה״ס.',
    },
  },
  // Major Prophets
  {
    book: 'Isaiah',
    from: 1,
    to: 39,
    entry: {
      eraEn: 'Assyrian Crisis (First Isaiah)',
      eraHe: 'המשבר האשורי (ישעיהו)',
      dateEn: 'c. 740–700 BCE',
      dateHe: 'בערך 740–700 לפנה״ס',
      judahEn: 'Uzziah → Jotham → Ahaz → Hezekiah',
      judahHe: 'עוזיהו ← יותם ← אחז ← חזקיהו',
      israelEn: 'Pekah → Hoshea (until 722 BCE)',
      israelHe: 'פקח ← הושע (עד 722 לפנה״ס)',
      prophetsEn: 'Isaiah, Micah, Hosea',
      prophetsHe: 'ישעיהו, מיכה, הושע',
      empireEn: 'Neo-Assyrian Empire (Tiglath-Pileser III → Sennacherib)',
      empireHe: 'האימפריה האשורית (תגלת־פלאסר ← סנחריב)',
      noteEn:
        'Isaiah counsels Judah’s kings through the Syro-Ephraimite crisis, the fall of Samaria, and Sennacherib’s 701 BCE siege.',
      noteHe: 'ישעיהו מייעץ למלכי יהודה במשבר ארם־אפרים, בנפילת שומרון ובמצור סנחריב ב־701 לפנה״ס.',
    },
  },
  {
    book: 'Isaiah',
    from: 40,
    to: 66,
    entry: {
      eraEn: 'Babylonian Exile & Return to Zion',
      eraHe: 'גלות בבל ושיבת ציון',
      dateEn: 'c. 550–520 BCE (setting)',
      dateHe: 'בערך 550–520 לפנה״ס (הרקע)',
      prophetsEn: 'Isaiah (Comfort of Zion)',
      prophetsHe: 'ישעיהו (נבואות הנחמה)',
      empireEn: 'Fall of Babylon → Persian Empire (Cyrus the Great)',
      empireHe: 'נפילת בבל ← האימפריה הפרסית (כורש)',
      noteEn:
        'Speaks directly to exiles in Babylon on the eve of Cyrus’s conquest (539 BCE) and the return to rebuild Jerusalem.',
      noteHe: 'פונה אל גולי בבל ערב כיבוש כורש (539 לפנה״ס) ושיבת ציון לבניין ירושלים.',
    },
  },
  {
    book: 'Jeremiah',
    from: 1,
    to: 52,
    entry: {
      eraEn: 'Final Decades of Judah',
      eraHe: 'העשורים האחרונים של ממלכת יהודה',
      dateEn: '627–582 BCE',
      dateHe: '627–582 לפנה״ס',
      judahEn: 'Josiah → Jehoiakim → Jehoiachin → Zedekiah',
      judahHe: 'יאשיהו ← יהויקים ← יהויכין ← צדקיהו',
      prophetsEn: 'Jeremiah, Ezekiel (in Babylon), Habakkuk, Zephaniah',
      prophetsHe: 'ירמיהו, יחזקאל (בבבל), חבקוק, צפניה',
      empireEn: 'Neo-Babylonian Empire (Nebuchadnezzar II) & Egypt',
      empireHe: 'האימפריה הבבלית (נבוכדנצר) ומצרים',
      noteEn:
        'Forty turbulent years from Josiah’s reform through the siege and burning of Jerusalem (586 BCE) and flight to Egypt.',
      noteHe:
        'ארבעים שנות סערה מימי יאשיהו דרך המצור וחורבן ירושלים (586 לפנה״ס) ועד הירידה למצרים.',
    },
  },
  {
    book: 'Ezekiel',
    from: 1,
    to: 48,
    entry: {
      eraEn: 'Babylonian Exile (Chebar Canal)',
      eraHe: 'גלות בבל (על נהר כבר)',
      dateEn: '593–571 BCE',
      dateHe: '593–571 לפנה״ס',
      judahEn: 'Zedekiah (ch. 1–32) · Post-destruction (ch. 33–48)',
      judahHe: 'צדקיהו (א׳–ל״ב) · לאחר החורבן (ל״ג–מ״ח)',
      prophetsEn: 'Ezekiel (in Babylonia), Jeremiah (in Jerusalem)',
      prophetsHe: 'יחזקאל (בבבל), ירמיהו (בירושלים)',
      empireEn: 'Neo-Babylonian Empire (Nebuchadnezzar II)',
      empireHe: 'האימפריה הבבלית (נבוכדנצר)',
      noteEn:
        'Exiled with Jehoiachin in 597 BCE, Ezekiel prophesies from Babylonia before and after Jerusalem falls in 586 BCE.',
      noteHe: 'יחזקאל הוגלה עם יהויכין ב־597 לפנה״ס ומתנבא בבבל לפני חורבן ירושלים ואחריו.',
    },
  },
  // Twelve Prophets
  {
    book: 'Hosea',
    from: 1,
    to: 14,
    entry: {
      eraEn: 'Final Decades of Northern Israel',
      eraHe: 'העשורים האחרונים של ממלכת ישראל',
      dateEn: 'c. 755–725 BCE',
      dateHe: 'בערך 755–725 לפנה״ס',
      judahEn: 'Uzziah → Jotham → Ahaz → Hezekiah',
      judahHe: 'עוזיהו ← יותם ← אחז ← חזקיהו',
      israelEn: 'Jeroboam II → Hoshea',
      israelHe: 'ירבעם ב׳ ← הושע',
      prophetsEn: 'Hosea, Amos, Isaiah, Micah',
      prophetsHe: 'הושע, עמוס, ישעיהו, מיכה',
      empireEn: 'Rising Assyria & Egypt',
      empireHe: 'עליית אשור ומצרים',
      noteEn:
        'Northern prophet watching Israel’s prosperous calm under Jeroboam II collapse into coups and Assyrian vassalage.',
      noteHe: 'נביא צפוני הצופה בקריסת השגשוג של ימי ירבעם ב׳ אל הפיכות ושעבוד לאשור.',
    },
  },
  {
    book: 'Amos',
    from: 1,
    to: 9,
    entry: {
      eraEn: 'Prosperity Before the Storm',
      eraHe: 'שגשוג לפני הסערה',
      dateEn: 'c. 760–750 BCE',
      dateHe: 'בערך 760–750 לפנה״ס',
      judahEn: 'Uzziah',
      judahHe: 'עוזיהו',
      israelEn: 'Jeroboam II',
      israelHe: 'ירבעם השני',
      prophetsEn: 'Amos, Hosea, Jonah',
      prophetsHe: 'עמוס, הושע, יונה',
      empireEn: 'Temporary lull before Assyria’s resurgence',
      empireHe: 'הפוגה זמנית לפני התעצמות אשור',
      noteEn:
        'A Judean shepherd travels north to Bethel at the height of Jeroboam II’s wealth to warn of coming exile.',
      noteHe: 'בוקר מתקוע עולה לבית אל בשיא העושר של ירבעם השני ומזהיר מפני גלות קרובה.',
    },
  },
  {
    book: 'Jonah',
    from: 1,
    to: 4,
    entry: {
      eraEn: 'Age of Jeroboam II & Nineveh',
      eraHe: 'ימי ירבעם השני ונינווה',
      dateEn: 'c. 780–750 BCE (setting)',
      dateHe: 'בערך 780–750 לפנה״ס (הרקע)',
      israelEn: 'Jeroboam II (cf. II Kings 14:25)',
      israelHe: 'ירבעם השני (מלכים ב׳ י״ד:כ״ה)',
      prophetsEn: 'Jonah son of Amittai, Amos',
      prophetsHe: 'יונה בן אמתי, עמוס',
      empireEn: 'Assyria (Nineveh)',
      empireHe: 'אשור (נינווה)',
      noteEn:
        'Jonah is sent to Nineveh, the great Assyrian capital that will later destroy the northern kingdom.',
      noteHe: 'יונה נשלח לנינווה, בירת אשור שעתידה להחריב את ממלכת ישראל.',
    },
  },
  {
    book: 'Micah',
    from: 1,
    to: 7,
    entry: {
      eraEn: 'Assyrian Invasion of Judah',
      eraHe: 'הפלישה האשורית ליהודה',
      dateEn: 'c. 735–700 BCE',
      dateHe: 'בערך 735–700 לפנה״ס',
      judahEn: 'Jotham → Ahaz → Hezekiah',
      judahHe: 'יותם ← אחז ← חזקיהו',
      prophetsEn: 'Micah (of Moresheth), Isaiah',
      prophetsHe: 'מיכה המורשתי, ישעיהו',
      empireEn: 'Neo-Assyrian Empire (Sargon II, Sennacherib)',
      empireHe: 'האימפריה האשורית (סרגון, סנחריב)',
      noteEn:
        'A rural prophet from the Shephelah (near Lachish) witnessing Samaria’s fall and Sennacherib’s march on Judah.',
      noteHe: 'נביא משפלת יהודה (ליד לכיש) הצופה בנפילת שומרון ובמסע סנחריב על ערי השפלה.',
    },
  },
  {
    book: 'Nahum',
    from: 1,
    to: 3,
    entry: {
      eraEn: 'Fall of Nineveh',
      eraHe: 'נפילת נינווה',
      dateEn: 'c. 660–612 BCE',
      dateHe: 'בערך 660–612 לפנה״ס',
      judahEn: 'Manasseh → Josiah',
      judahHe: 'מנשה ← יאשיהו',
      prophetsEn: 'Nahum, Zephaniah, Jeremiah',
      prophetsHe: 'נחום, צפניה, ירמיהו',
      empireEn: 'Assyria falling to Babylon & Media (612 BCE)',
      empireHe: 'נפילת אשור בידי בבל ומדי (612 לפנה״ס)',
      noteEn:
        'Celebrates the imminent collapse of Nineveh, ending over a century of Assyrian dominance.',
      noteHe: 'חוזה את נפילת נינווה, שחתמה למעלה ממאה שנות שלטון אשורי.',
    },
  },
  {
    book: 'Habakkuk',
    from: 1,
    to: 3,
    entry: {
      eraEn: 'Rise of Babylon',
      eraHe: 'עליית בבל',
      dateEn: 'c. 605–598 BCE',
      dateHe: 'בערך 605–598 לפנה״ס',
      judahEn: 'Jehoiakim',
      judahHe: 'יהויקים',
      prophetsEn: 'Habakkuk, Jeremiah',
      prophetsHe: 'חבקוק, ירמיהו',
      empireEn: 'Neo-Babylonian Empire ("the Chaldeans")',
      empireHe: 'האימפריה הבבלית ("הכשדים")',
      noteEn: 'Wrestles with how God can use the ruthless rising Babylonians to punish Judah.',
      noteHe: 'מתמודד עם השאלה כיצד משמשים הכשדים האכזריים כלי בידי ההשגחה.',
    },
  },
  {
    book: 'Zephaniah',
    from: 1,
    to: 3,
    entry: {
      eraEn: 'Reign of Josiah',
      eraHe: 'ימי יאשיהו',
      dateEn: 'c. 630–622 BCE',
      dateHe: 'בערך 630–622 לפנה״ס',
      judahEn: 'Josiah',
      judahHe: 'יאשיהו',
      prophetsEn: 'Zephaniah, Jeremiah, Huldah',
      prophetsHe: 'צפניה, ירמיהו, חולדה',
      empireEn: 'Waning Assyria',
      empireHe: 'אשור בשקיעתה',
      noteEn: 'Prophesies in Jerusalem right before or during Josiah’s religious reform.',
      noteHe: 'מתנבא בירושלים ערב רפורמת יאשיהו או במהלכה.',
    },
  },
  {
    book: 'Haggai',
    from: 1,
    to: 2,
    entry: {
      eraEn: 'Rebuilding the Second Temple',
      eraHe: 'בניין בית שני',
      dateEn: '520 BCE (Year 2 of Darius I)',
      dateHe: '520 לפנה״ס (שנה ב׳ לדריווש)',
      judahEn: 'Zerubbabel (governor) & Joshua (high priest)',
      judahHe: 'זרובבל (פחה) ויהושע (כהן גדול)',
      prophetsEn: 'Haggai, Zechariah',
      prophetsHe: 'חגי, זכריה',
      empireEn: 'Persian Empire (Darius I)',
      empireHe: 'האימפריה הפרסית (דריווש הראשון)',
      noteEn:
        'Four dated prophecies across four months in 520 BCE urging the stalled returnees to resume building the Temple.',
      noteHe: 'ארבע נבואות מתוארכות בשנת 520 לפנה״ס המאיצות בשבי ציון לחדש את בניין המקדש.',
    },
  },
  {
    book: 'Zechariah',
    from: 1,
    to: 14,
    entry: {
      eraEn: 'Early Persian Period (Second Temple)',
      eraHe: 'ראשית בית שני (התקופה הפרסית)',
      dateEn: '520–518 BCE (ch. 1–8)',
      dateHe: '520–518 לפנה״ס (א׳–ח׳)',
      judahEn: 'Zerubbabel (governor) & Joshua (high priest)',
      judahHe: 'זרובבל ויהושע הכהן הגדול',
      prophetsEn: 'Zechariah, Haggai',
      prophetsHe: 'זכריה, חגי',
      empireEn: 'Persian Empire (Darius I)',
      empireHe: 'האימפריה הפרסית (דריווש הראשון)',
      noteEn: 'Night visions encouraging Jerusalem’s reconstruction alongside Haggai.',
      noteHe: 'מראות הלילה המעודדים את בניין ירושלים והמקדש לצד חגי.',
    },
  },
  {
    book: 'Malachi',
    from: 1,
    to: 3,
    entry: {
      eraEn: 'Persian-Period Judea',
      eraHe: 'פחוות יהוד (התקופה הפרסית)',
      dateEn: 'c. 460–430 BCE',
      dateHe: 'בערך 460–430 לפנה״ס',
      prophetsEn: 'Malachi (last of the prophets)',
      prophetsHe: 'מלאכי (אחרון הנביאים)',
      empireEn: 'Persian Empire (Artaxerxes I)',
      empireHe: 'האימפריה הפרסית (ארתחשסתא)',
      noteEn:
        'The Second Temple stands, but enthusiasm has cooled; Malachi addresses the same abuses Ezra and Nehemiah confront.',
      noteHe:
        'בית שני כבר עומד, אך ההתלהבות דעכה; מלאכי מתמודד עם אותם אתגרים שפוגשים עזרא ונחמיה.',
    },
  },
  // Late Historical Books & Chronicles
  {
    book: 'Daniel',
    from: 1,
    to: 12,
    entry: {
      eraEn: 'Babylonian & Early Persian Courts',
      eraHe: 'חצר מלכי בבל ופרס',
      dateEn: '605–536 BCE (setting)',
      dateHe: '605–536 לפנה״ס (הרקע)',
      prophetsEn: 'Daniel, Ezekiel',
      prophetsHe: 'דניאל, יחזקאל',
      empireEn: 'Babylon (Nebuchadnezzar, Belshazzar) → Persia (Cyrus)',
      empireHe: 'בבל (נבוכדנצר, בלשאצר) ← פרס (כורש)',
      noteEn:
        'Set among Judean courtiers in Babylon from the first deportation (605 BCE) to the Persian conquest (539 BCE).',
      noteHe: 'מתרחש בחצר המלכות בבבל מן הגלות הראשונה (605 לפנה״ס) ועד כיבוש כורש (539 לפנה״ס).',
    },
  },
  {
    book: 'Ezra',
    from: 1,
    to: 6,
    entry: {
      eraEn: 'First Return & Second Temple',
      eraHe: 'העלייה הראשונה ובניין בית שני',
      dateEn: '538–516 BCE',
      dateHe: '538–516 לפנה״ס',
      judahEn: 'Sheshbazzar → Zerubbabel (governor)',
      judahHe: 'ששבצר ← זרובבל (פחה)',
      prophetsEn: 'Haggai, Zechariah',
      prophetsHe: 'חגי, זכריה',
      empireEn: 'Persian Empire (Cyrus → Darius I)',
      empireHe: 'האימפריה הפרסית (כורש ← דריווש א׳)',
      noteEn:
        'Cyrus’s decree brings the first wave home; after local opposition stalls work, the Second Temple finishes in 516 BCE.',
      noteHe: 'הצהרת כורש משיבה את הגל הראשון, ולאחר עיכובים נשלם בניין בית שני ב־516 לפנה״ס.',
    },
  },
  {
    book: 'Ezra',
    from: 7,
    to: 10,
    entry: {
      eraEn: 'Ezra’s Mission to Jerusalem',
      eraHe: 'עליית עזרא הסופר',
      dateEn: '458 BCE (Year 7 of Artaxerxes I)',
      dateHe: '458 לפנה״ס (שנה ז׳ לארתחשסתא)',
      judahEn: 'Ezra the Scribe',
      judahHe: 'עזרא הסופר',
      empireEn: 'Persian Empire (Artaxerxes I)',
      empireHe: 'האימפריה הפרסית (ארתחשסתא הראשון)',
      noteEn:
        'Nearly sixty years after the Temple is finished, Ezra arrives with royal authorization to teach Torah law.',
      noteHe: 'כשישים שנה לאחר חנוכת המקדש עולה עזרא בייפוי כוח מלכותי ללמד תורה ולחזק את הקהילה.',
    },
  },
  {
    book: 'Nehemiah',
    from: 1,
    to: 13,
    entry: {
      eraEn: 'Rebuilding Jerusalem’s Walls',
      eraHe: 'שיקום חומות ירושלים',
      dateEn: '445–432 BCE',
      dateHe: '445–432 לפנה״ס',
      judahEn: 'Nehemiah (governor) & Ezra',
      judahHe: 'נחמיה (פחה) ועזרא',
      empireEn: 'Persian Empire (Artaxerxes I)',
      empireHe: 'האימפריה הפרסית (ארתחשסתא הראשון)',
      noteEn:
        'Artaxerxes’ cupbearer returns as governor, rebuilds Jerusalem’s walls in 52 days despite Samarian opposition, and renews the covenant.',
      noteHe:
        'משקה המלך עולה כפחת יהודה, משקם את חומות ירושלים ב־52 יום למרות התנגדות סנבלט, ומחדש את האמנה.',
    },
  },
  {
    book: 'Esther',
    from: 1,
    to: 10,
    entry: {
      eraEn: 'Persian Diaspora (Susa)',
      eraHe: 'יהדות פרס (שושן הבירה)',
      dateEn: 'c. 483–473 BCE (Xerxes I / Ahasuerus)',
      dateHe: 'בערך 483–473 לפנה״ס (חשיארש הראשון)',
      empireEn: 'Achaemenid Persian Empire (Xerxes I)',
      empireHe: 'האימפריה הפרסית (אחשוורוש / חשיארש)',
      noteEn:
        'Set in the winter palace of Susa between the Temple’s completion (516 BCE) and Ezra’s arrival (458 BCE).',
      noteHe: 'מתרחש בארמון שושן בין חנוכת בית שני (516 לפנה״ס) לבין עליית עזרא (458 לפנה״ס).',
    },
  },
  {
    book: 'I Chronicles',
    from: 10,
    to: 29,
    entry: {
      eraEn: 'Reign of David (Retold)',
      eraHe: 'מלכות דוד (במבט בית שני)',
      dateEn: 'c. 1005–970 BCE',
      dateHe: 'בערך 1005–970 לפנה״ס',
      judahEn: 'David (all Israel)',
      judahHe: 'דוד (כל ישראל)',
      prophetsEn: 'Nathan, Gad',
      prophetsHe: 'נתן, גד',
      empireEn: 'Regional vacuum; Philistia, Aram, Ammon',
      empireHe: 'פלישתים, ארם ועמון',
      noteEn:
        'Chronicles retells David’s reign around the Ark, Levitical music, and preparations for the Temple.',
      noteHe: 'דברי הימים מספר את מלכות דוד סביב הארון, משמרות הלויים וההכנות לבניין המקדש.',
    },
  },
  {
    book: 'II Chronicles',
    from: 1,
    to: 9,
    entry: {
      eraEn: 'Reign of Solomon (Retold)',
      eraHe: 'מלכות שלמה',
      dateEn: 'c. 970–931 BCE',
      dateHe: 'בערך 970–931 לפנה״ס',
      judahEn: 'Solomon',
      judahHe: 'שלמה',
      empireEn: 'Egypt & Tyre',
      empireHe: 'מצרים וצור',
      noteEn: 'Focuses almost entirely on building and dedicating the First Temple.',
      noteHe: 'מתמקד כמעט כולו בבניין בית ראשון ובחנוכתו.',
    },
  },
  {
    book: 'II Chronicles',
    from: 10,
    to: 28,
    entry: {
      eraEn: 'Kings of Judah (Rehoboam to Ahaz)',
      eraHe: 'מלכי יהודה (רחבעם עד אחז)',
      dateEn: 'c. 931–715 BCE',
      dateHe: 'בערך 931–715 לפנה״ס',
      judahEn: 'Rehoboam → Jehoshaphat → Joash → Uzziah → Ahaz',
      judahHe: 'רחבעם ← יהושפט ← יואש ← עוזיהו ← אחז',
      prophetsEn: 'Shemaiah, Jehu, Elijah, Isaiah',
      prophetsHe: 'שמעיה, יהוא, אליהו, ישעיהו',
      empireEn: 'Egypt → Aram → rising Assyria',
      empireHe: 'מצרים ← ארם ← עליית אשור',
      noteEn:
        'Follows the Davidic dynasty in Jerusalem, emphasizing Temple fidelity and repentance.',
      noteHe: 'עוקב אחר שושלת בית דוד בירושלים בדגש על הנאמנות למקדש ותשובה.',
    },
  },
  {
    book: 'II Chronicles',
    from: 29,
    to: 36,
    entry: {
      eraEn: 'Hezekiah to Cyrus’s Decree',
      eraHe: 'מחזקיהו עד הצהרת כורש',
      dateEn: '715–538 BCE',
      dateHe: '715–538 לפנה״ס',
      judahEn: 'Hezekiah → Manasseh → Josiah → Zedekiah',
      judahHe: 'חזקיהו ← מנשה ← יאשיהו ← צדקיהו',
      prophetsEn: 'Isaiah, Jeremiah, Huldah',
      prophetsHe: 'ישעיהו, ירמיהו, חולדה',
      empireEn: 'Assyria → Babylon → Persia (Cyrus)',
      empireHe: 'אשור ← בבל ← פרס (כורש)',
      noteEn:
        'From Hezekiah and Josiah’s great Passovers through 586 BCE, ending with Cyrus’s call to return and rebuild.',
      noteHe: 'מפסחי חזקיהו ויאשיהו דרך חורבן 586 לפנה״ס ועד קריאת כורש לשוב ולבנות.',
    },
  },
];

/** Historical chronology card for a chapter of Prophets, Chronicles, or late narrative books. */
export function timelineForChapter(book: string, chapter: number): ChapterTimeline | null {
  for (const r of RULES) {
    if (r.book === book && chapter >= r.from && chapter <= r.to) return r.entry;
  }
  return null;
}
