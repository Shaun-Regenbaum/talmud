/**
 * How a find is shown in a list: a short plain title and one line saying what
 * it is.
 *
 * The catalog's own names are the formal ones a museum uses ("Royal Bulla
 * (Seal Impression) of King Hezekiah"). They are right, and they are hard to
 * scan in a narrow list. A reader choosing what to open needs "Hezekiah's
 * seal" and one line about it.
 *
 * Rules for an entry:
 *  - The title is a few everyday words. No "bulla", "ostracon" or "stele".
 *  - The line says what the thing is and what makes it worth opening.
 *  - Nothing here may add a fact that is not in the find's catalog entry
 *    (`archaeology.ts`), and it follows the site's voice (`voice.ts`).
 * tests/find-cards.test.ts holds every find to these.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import type { ArchaeologyFind } from './archaeology.ts';
import { FIND_PHOTOS } from './findPhotos.ts';

export interface FindCard {
  titleEn: string;
  lineEn: string;
  titleHe: string;
  lineHe: string;
}

const card = (titleEn: string, lineEn: string, titleHe: string, lineHe: string): FindCard => ({
  titleEn,
  lineEn,
  titleHe,
  lineHe,
});

export const FIND_CARDS: Readonly<Record<string, FindCard>> = {
  'ebla-tablets': card(
    'Ebla tablets',
    '17,000 clay tablets from an early kingdom in Syria, long before the Patriarchs.',
    'לוחות אבלה',
    '17,000 לוחות חרס מממלכה קדומה בסוריה, הרבה לפני ימי האבות.',
  ),
  'lament-for-ur': card(
    'Lament for Ur',
    'A Sumerian lament over a destroyed city and its ruined temple.',
    'קינת אור',
    'קינה שומרית על עיר שחרבה ועל מקדשה ההרוס.',
  ),
  'beni-hasan-tomb': card(
    'Beni Hasan wall painting',
    'An Egyptian tomb painting of 37 Semitic travelers arriving in Egypt.',
    'ציור הקבר בבני חסן',
    'ציור קבר מצרי של שיירת 37 שמיים המגיעה למצרים.',
  ),
  'etemenanki-ziggurat': card(
    'The tower of Babylon',
    "Babylon's stepped temple-tower, built of baked brick and bitumen.",
    'מגדל המקדש של בבל',
    'מגדל המדרגות של בבל, בנוי לבנים שרופות וחֵמר.',
  ),
  'mari-letters': card(
    'Mari letters',
    '20,000 tablets from a city on the Euphrates that name Haran and Nahor.',
    'מכתבי מארי',
    '20,000 לוחות מעיר על הפרת, ובהם השמות חרן ונחור.',
  ),
  'code-of-hammurabi': card(
    'Code of Hammurabi',
    'Babylonian laws with the cases of Exodus 21–22: the goring ox, injury, debt.',
    'חוקי חמורבי',
    'חוקים בבליים ובהם המקרים של פרשת משפטים: שור נגח, נזקי גוף ועבדות חוב.',
  ),
  'papyrus-brooklyn': card(
    'Egyptian servants list',
    'A list of 95 household servants in Egypt. Many have Semitic names; one is Shiphrah.',
    'רשימת עבדים ממצרים',
    'רשימה של 95 עבדי בית במצרים. לרבים שמות שמיים, ואחת מהם שפרה.',
  ),
  'gilgamesh-flood': card(
    'Mesopotamian flood tablets',
    'Tablets that tell of a flood, a boat, a dove and a raven, for a very different reason.',
    'לוחות המבול ממסופוטמיה',
    'לוחות המספרים על מבול, תיבה, יונה ועורב, מסיבה שונה לגמרי.',
  ),
  'hittite-laws': card(
    'Hittite land laws',
    "Laws on buying a field that explain Abraham's bargain with Ephron.",
    'חוקי הקרקע של החיתים',
    'דיני מכירת שדה המבארים את המשא ומתן של אברהם עם עפרון.',
  ),
  'nuzi-tablets': card(
    'Nuzi family contracts',
    'Family contracts: adopting an heir, a handmaid for a barren wife, household idols.',
    'חוזי המשפחה מנוזי',
    'חוזי משפחה: אימוץ יורש, שפחה לאישה עקרה ותרפים.',
  ),
  'amarna-letters': card(
    'Amarna letters',
    'Letters to Pharaoh from the rulers of Jerusalem, Hazor and Shechem.',
    'מכתבי אל־עמארנה',
    'מכתבים אל פרעה ממושלי ירושלים, חצור ושכם.',
  ),
  'ugaritic-poetry': card(
    'Ugarit poems',
    'Poems in a language close to Hebrew that name Leviathan.',
    'שירי אוגרית',
    'שירים בשפה קרובה לעברית, ובהם לויתן נחש בריח.',
  ),
  'pi-ramesses-delta': card(
    'Pi-Ramesses and its bricks',
    "Ramesses II's capital in the Delta, with records of brick quotas and missing straw.",
    'פר־רעמסס והלבנים',
    'בירת רעמסס השני בדלתא, ותעודות על מכסות לבנים ומחסור בתבן.',
  ),
  'tel-hazor': card(
    'Hazor',
    "Canaan's largest city: a palace destroyed by fire, and later six-chambered gates.",
    'חצור',
    'הגדולה בערי כנען: ארמון שעלה באש, ושערי ששת התאים המאוחרים.',
  ),
  'merneptah-stele': card(
    "Merneptah's victory stone",
    'An Egyptian victory stone with the earliest mention of Israel outside Tanach.',
    'מצבת מרנפתח',
    'מצבת ניצחון מצרית ובה האזכור הקדום ביותר של ישראל מחוץ לתנ״ך.',
  ),
  'timna-copper-mines': card(
    'Timna copper mines',
    'Desert copper mines with a tent-shrine and a bronze serpent.',
    'מכרות הנחושת בתמנע',
    'מכרות נחושת במדבר, ובהם מקדש אוהל ונחש נחושת.',
  ),
  'mount-ebal-altar': card(
    'Mount Ebal altar',
    'A structure of whole stones with a ramp, and ash holding burnt animal bones.',
    'המזבח בהר עיבל',
    'מבנה אבנים שלמות ובו כבש, ושכבת אפר עם עצמות בעלי חיים שרופות.',
  ),
  'egyptian-love-poetry': card(
    'Egyptian love songs',
    'Love poems with "my sister", gardens and gazelles, as in the Song of Songs.',
    'שירי אהבה מצריים',
    'שירי אהבה ובהם "אחותי", גנים וצבאים, כבשיר השירים.',
  ),
  'enuma-elish': card(
    'Babylonian creation story',
    'Creation told as a war among gods: the opposite of Genesis 1.',
    'סיפור הבריאה הבבלי',
    'בריאה כמלחמת אלים: ההפך מבראשית א׳.',
  ),
  'ludlul-bel-nemeqi': card(
    'The Babylonian sufferer',
    'A Babylonian poem of a devout man who loses everything and asks why.',
    'שיר הצדיק הסובל',
    'שיר בבלי על אדם ירא שמים שאיבד הכול ושואל מדוע.',
  ),
  'ashkelon-philistine': card(
    'Philistine Ashkelon',
    'A Philistine city: its pottery, loom weights and wineries, and its fall to Babylon.',
    'אשקלון הפלישתית',
    'עיר פלישתית: כלי החרס, משקולות הנול והיקבים, וחורבנה בידי בבל.',
  ),
  'instruction-of-amenemope': card(
    'Sayings of Amenemope',
    'An Egyptian book of thirty sayings close to Proverbs 22–24.',
    'משלי אמנ־אם־אופה',
    'ספר מצרי של שלושים אמרות, קרוב למשלי כ״ב–כ״ד.',
  ),
  'izbet-sartah': card(
    'Early alphabet sherd',
    'A pottery sherd with the 22 letters, from a village facing Philistine Aphek.',
    'חרס האלפבית הקדום',
    'חרס ועליו 22 האותיות, מכפר מול אפק הפלישתית.',
  ),
  'tel-shiloh': card(
    'Shiloh',
    'Storerooms, bones that point to sacrificial meals, and the great fire that ended it.',
    'שילה',
    'מחסנים, עצמות המעידות על סעודות זבח, והשריפה הגדולה שהחריבה אותה.',
  ),
  'khirbet-qeiyafa': card(
    'Fort over the Elah Valley',
    'A walled town with two gates above the valley of David and Goliath.',
    'המבצר שמעל עמק האלה',
    'עיר מבוצרת ולה שני שערים, מעל עמק דוד וגוליית.',
  ),
  'tell-es-safi-gath': card(
    'Gath of the Philistines',
    "Goliath's city, with a sherd bearing names like his.",
    'גת פלישתים',
    'עירו של גוליית, ובה חרס ועליו שמות הדומים לשמו.',
  ),
  'gezer-calendar': card(
    'Gezer calendar',
    'A small stone listing the farming months in early Hebrew script.',
    'לוח גזר',
    'לוח אבן קטן המונה את חודשי החקלאות בכתב עברי קדום.',
  ),
  'tel-megiddo': card(
    'Megiddo',
    'A fortress on the main road: gates, stables and a deep water shaft.',
    'מגידו',
    'מבצר על דרך הים: שערים, אורוות ופיר מים עמוק.',
  ),
  'shoshenq-karnak': card(
    "Shishak's wall at Karnak",
    "Pharaoh Shishak's carved list of more than 150 towns he marched against.",
    'תבליט שישק בכרנך',
    'רשימה חקוקה של יותר מ־150 ערים שעלה עליהן שישק.',
  ),
  'tel-dan-high-place': card(
    'The high place at Dan',
    "A stone platform, stairs and an altar base at Israel's northern border.",
    'הבמה בדן',
    'במת אבן, מדרגות ובסיס מזבח בגבול הצפוני של ישראל.',
  ),
  'kurkh-monolith': card(
    'Ahab in an Assyrian record',
    'An Assyrian stone listing "Ahab the Israelite" with 2,000 chariots.',
    'אחאב בכתובת אשורית',
    'מצבה אשורית המונה את "אחאב הישראלי" ולו 2,000 רכב.',
  ),
  'samaria-ivories': card(
    'Samaria ivories',
    'Carved ivory from the palace of Israel\'s kings: Ahab\'s "ivory house".',
    'שנהבי שומרון',
    'שנהב מגולף מארמון מלכי ישראל: "בית השן" של אחאב.',
  ),
  'mesha-stele': card(
    "Mesha's stone",
    'The king of Moab tells his side of the revolt against Israel.',
    'מצבת מישע',
    'מלך מואב מספר את גרסתו למרד בישראל.',
  ),
  'tel-dan-stele': card(
    '"House of David" stone',
    'An Aramean king\'s inscription naming the "House of David".',
    'כתובת "בית דוד"',
    'כתובת של מלך ארמי המזכירה את "בית דוד".',
  ),
  'black-obelisk-jehu': card(
    'Jehu on the Black Obelisk',
    'An Assyrian carving of Jehu, or his envoy, bowing with tribute.',
    'יהוא באובליסק השחור',
    'תבליט אשורי של יהוא, או שליחו, כורע ומגיש מנחה.',
  ),
  'deir-alla-balaam': card(
    'Balaam inscription',
    'A wall inscription that names "Balaam son of Beor", a seer.',
    'כתובת בלעם',
    'כתובת קיר המזכירה את "בלעם בר בעור" החוזה.',
  ),
  'kuntillet-ajrud': card(
    'Desert waystation blessings',
    'Blessings from a desert waystation that show the mixed worship the prophets fought.',
    'ברכות מתחנת הדרכים במדבר',
    'ברכות מתחנת דרכים במדבר, עדות לפולחן המעורב שהנביאים נלחמו בו.',
  ),
  'samaria-ostraca': card(
    'Samaria tax receipts',
    '63 receipts for wine and oil, with clan names from Joshua 17.',
    'קבלות המס משומרון',
    '63 קבלות על יין ושמן, ובהן שמות משפחות מיהושע י״ז.',
  ),
  'arad-sanctuary': card(
    'Arad fort and its letters',
    'A Judean border fort with a temple, and a letter naming "the House of the LORD".',
    'מצודת ערד ומכתביה',
    'מצודת גבול ביהודה ובה מקדש, ומכתב המזכיר את "בית ה׳".',
  ),
  'sargon-samaria': card(
    "Assyria on Samaria's fall",
    'Assyrian records naming Menahem, Pekah and Hoshea, and the exile of Samaria.',
    'נפילת שומרון בכתבי אשור',
    'כתובות אשוריות המזכירות את מנחם, פקח והושע ואת גלות שומרון.',
  ),
  'khirbet-el-qom': card(
    'Tomb inscription of Uriyahu',
    'An inscription cut into a Judean tomb for "Uriyahu the prosperous".',
    'כתובת הקבר של אוריהו',
    'כתובת חקוקה בקבר ביהודה עבור "אוריהו העשר".',
  ),
  'tel-beersheba-altar': card(
    'Beersheba horned altar',
    'A stone altar with four horns, taken apart and built into a wall.',
    'המזבח המוקרן מבאר שבע',
    'מזבח אבן בעל ארבע קרנות, שפורק ונבנה בתוך קיר.',
  ),
  'hezekiah-bulla': card(
    "Hezekiah's seal",
    'A clay seal impression: "Belonging to Hezekiah [son of] Ahaz, king of Judah".',
    'חותם חזקיהו',
    'טביעת חותם בחרס: "לחזקיהו [בן] אחז מלך יהודה".',
  ),
  'lmlk-seals': card(
    '"For the king" jar handles',
    'More than 2,000 jar handles stamped "for the king", from Hezekiah\'s supplies.',
    'ידיות "למלך"',
    'יותר מ־2,000 ידיות קנקנים בחותם "למלך", מן האספקה של חזקיהו.',
  ),
  'siloam-inscription': card(
    "Hezekiah's tunnel",
    'The water tunnel under Jerusalem, and the inscription telling how the diggers met.',
    'נקבת חזקיהו',
    'נקבת המים מתחת לירושלים, והכתובת המספרת על מפגש החוצבים.',
  ),
  'tel-lachish-ramp': card(
    'Siege ramp at Lachish',
    'The Assyrian ramp piled against the wall of Lachish, with arrowheads and sling stones.',
    'סוללת המצור בלכיש',
    'הסוללה האשורית שנשפכה אל חומת לכיש, ובה ראשי חצים ואבני קלע.',
  ),
  'royal-steward-inscription': card(
    'Tomb of the royal steward',
    'A rock-cut tomb in Jerusalem of the man "over the house", as in Isaiah 22.',
    'קבר "אשר על הבית"',
    'קבר חצוב בירושלים של מי ש"על הבית", כבישעיהו כ״ב.',
  ),
  'sennacherib-prism': card(
    "Sennacherib's prism",
    'Sennacherib\'s own account: Hezekiah shut in Jerusalem "like a bird in a cage".',
    'מנסרת סנחריב',
    'סנחריב בלשונו: חזקיהו סגור בירושלים "כציפור בכלוב".',
  ),
  'esarhaddon-treaty': card(
    "Kings' treaties",
    'Ancient treaties between a king and his subjects: loyalty, witnesses and curses.',
    'בריתות מלכים',
    'בריתות קדומות בין מלך לעבדיו: נאמנות, עדים וקללות.',
  ),
  'ekron-inscription': card(
    'Ekron inscription',
    'A temple stone naming the city Ekron and its king Ikausu, the name Achish.',
    'כתובת עקרון',
    'אבן הקדשה ממקדש עקרון, ובה שם העיר ושם מלכה אכיש.',
  ),
  'ramat-rahel': card(
    'Palace at Ramat Rahel',
    'A royal palace near Jerusalem: red plaster, carved windows and a garden.',
    'הארמון ברמת רחל',
    'ארמון מלכותי ליד ירושלים: טיח אדום, חלונות מגולפים וגן.',
  ),
  'mesad-hashavyahu': card(
    "The reaper's letter",
    "A field worker's plea to get back the cloak that was taken from him.",
    'מכתב הקוצר',
    'תחינת פועל שדה להשיב לו את בגדו שנלקח.',
  ),
  'nebuchadnezzar-chronicle': card(
    'Babylonian chronicle',
    "Babylon's own record of Carchemish and of the day Jerusalem was taken.",
    'הכרוניקה הבבלית',
    'הרישום הבבלי של קרב כרכמיש ושל יום כיבוש ירושלים.',
  ),
  'ketef-hinnom': card(
    'Priestly blessing in silver',
    'Two tiny silver scrolls with the priestly blessing: the oldest text of Tanach found.',
    'ברכת כהנים על כסף',
    'שתי לוחיות כסף זעירות ועליהן ברכת כהנים: הכתוב הקדום ביותר מן התנ״ך.',
  ),
  'nebo-sarsekim-tablet': card(
    'Nebo-Sarsekim tablet',
    'A Babylonian receipt naming the officer of Jeremiah 39:3.',
    'לוח נבו־שרסכים',
    'קבלה בבלית המזכירה את השר שבירמיהו ל״ט:ג.',
  ),
  'babylonian-chronicles': card(
    "Jehoiachin's rations",
    'Babylonian lists of oil given to "the king of Judah" and his sons in exile.',
    'מנות יהויכין',
    'רשימות בבליות של שמן שניתן ל"מלך יהודה" ולבניו בגלות.',
  ),
  'city-of-david-bullae': card(
    "Seals of Jeremiah's officials",
    'Clay seal impressions with the names of officials from Jeremiah 36 and 38.',
    'חותמות השרים שבירמיהו',
    'טביעות חותם ועליהן שמות שרים מירמיהו ל״ו ול״ח.',
  ),
  'lachish-letters': card(
    'Lachish letters',
    'Letters from the last weeks before Jerusalem fell: "we cannot see Azekah".',
    'מכתבי לכיש',
    'מכתבים מן השבועות האחרונים לפני החורבן: "לא נראה את עזקה".',
  ),
  'ishtar-gate-babylon': card(
    'Ishtar Gate of Babylon',
    "Nebuchadnezzar's blue-glazed gate, and his boasts about building Babylon.",
    'שער עשתר בבבל',
    'השער הכחול של נבוכדנצר, והתפארותו בבניין בבל.',
  ),
  'al-yahudu-tablets': card(
    '"Judah-town" tablets',
    'Contracts of the Judean exiles in Babylonia: business, family and Hebrew names.',
    'לוחות "עיר יהודה"',
    'חוזים של גולי יהודה בבבל: מסחר, משפחה ושמות עבריים.',
  ),
  'nabonidus-cylinder': card(
    'Nabonidus cylinders',
    'King Nabonidus prays for his son Belshazzar, who ruled Babylon in his place.',
    'גלילי נבונאיד',
    'המלך נבונאיד מתפלל על בנו בלשאצר, שמשל בבבל במקומו.',
  ),
  'cyrus-cylinder': card(
    'Cyrus cylinder',
    'Cyrus tells how he sent exiled peoples home and restored their temples.',
    'גליל כורש',
    'כורש מספר כיצד השיב עמים גולים לארצם ושיקם את מקדשיהם.',
  ),
  'behistun-inscription': card(
    "Darius's cliff inscription",
    'Darius tells in three languages how he took the throne, in the days of Haggai and Zechariah.',
    'כתובת דריווש בביסותון',
    'דריווש מספר בשלוש לשונות כיצד עלה למלוכה, בימי חגי וזכריה.',
  ),
  'persepolis-fortification': card(
    'Persian palace records',
    'Thousands of receipts for couriers, wine and feasts at the Persian court.',
    'רשומות חצר פרס',
    'אלפי קבלות על רצים, יין ומשתאות בחצר מלך פרס.',
  ),
  'susa-palace': card(
    'Palace of Shushan',
    'The winter palace of Darius and Xerxes at Susa: a pillared hall and courtyards.',
    'ארמון שושן',
    'ארמון החורף של דריווש ואחשוורוש בשושן: אולם עמודים וחצרות.',
  ),
  'elephantine-papyri': card(
    'Elephantine letters',
    "Letters of a Judean garrison in Egypt that name Sanballat's sons.",
    'מכתבי יב',
    'מכתבי חיל מצב יהודי במצרים, ובהם בני סנבלט.',
  ),
  'yehud-coinage': card(
    'Coins of Judah',
    'Tiny silver coins stamped "Yehud", the Persian province of Judah.',
    'מטבעות יהוד',
    'מטבעות כסף זעירים בחותם "יהד", פחוות יהודה בימי פרס.',
  ),
  'famine-stela': card(
    'Egyptian famine inscription',
    'An Egyptian inscription about seven years of famine and a wise adviser.',
    'כתובת הרעב המצרית',
    'כתובת מצרית על שבע שנות רעב ועל יועץ חכם.',
  ),
  'great-isaiah-scroll': card(
    'Great Isaiah Scroll',
    'All 66 chapters of Isaiah on one scroll, about 2,100 years old.',
    'מגילת ישעיהו השלמה',
    'כל 66 פרקי ישעיהו במגילה אחת, בת כ־2,100 שנה.',
  ),
  '4qpaleoexod-m': card(
    'Exodus in the old script',
    'A scroll of Exodus written in the ancient Hebrew letters.',
    'שמות בכתב העברי הקדום',
    'מגילת שמות הכתובה באותיות העבריות הקדומות.',
  ),
  '4qdeut-q': card(
    "Scroll of Ha'azinu",
    "A small scroll of the song of Ha'azinu, written in poetic lines.",
    'מגילת האזינו',
    'מגילה קטנה של שירת האזינו, כתובה שורות שירה.',
  ),
  '4qsam-a-nahash': card(
    'Samuel scroll',
    'A scroll of Samuel that tells what Nahash had done before the siege.',
    'מגילת שמואל',
    'מגילת שמואל המספרת מה עשה נחש לפני המצור.',
  ),
  'pesher-habakkuk': card(
    'Habakkuk commentary scroll',
    'Habakkuk quoted verse by verse, each followed by an ancient commentary.',
    'פשר חבקוק',
    'חבקוק פסוק אחר פסוק, ואחרי כל פסוק פירוש קדום.',
  ),
  'nahal-hever-minor-prophets': card(
    'Greek scroll of the Twelve',
    "The Twelve Prophets in Greek, with God's Name kept in Hebrew letters.",
    'מגילת תרי עשר ביוונית',
    'תרי עשר ביוונית, ושם ה׳ נשאר באותיות עבריות.',
  ),
  '11qps-a-psalms': card(
    'Great Psalms Scroll',
    'More than 40 psalms, with a note crediting David with 4,050 songs.',
    'מגילת התהלים הגדולה',
    'למעלה מ־40 מזמורים, ורשימה המייחסת לדוד 4,050 שירים.',
  ),
  'en-gedi-scroll': card(
    'En-Gedi scroll',
    'A burnt scroll read by scanner: the start of Leviticus, letter for letter as ours.',
    'מגילת עין גדי',
    'מגילה שרופה שנקראה בסריקה: תחילת ויקרא, אות באות כבספרינו.',
  ),
};

/**
 * What kind of thing a find is, for the icon shown when it has no helpful
 * photo: something written on stone or clay, a scroll or papyrus, a place that
 * was dug, or a small object.
 */
export type FindForm = 'text' | 'scroll' | 'site' | 'object';

const FIND_FORMS: Readonly<Record<string, FindForm>> = {
  // site
  'beni-hasan-tomb': 'site',
  'etemenanki-ziggurat': 'site',
  'pi-ramesses-delta': 'site',
  'tel-hazor': 'site',
  'timna-copper-mines': 'site',
  'mount-ebal-altar': 'site',
  'ashkelon-philistine': 'site',
  'tel-shiloh': 'site',
  'khirbet-qeiyafa': 'site',
  'tell-es-safi-gath': 'site',
  'tel-megiddo': 'site',
  'tel-dan-high-place': 'site',
  'arad-sanctuary': 'site',
  'tel-beersheba-altar': 'site',
  'siloam-inscription': 'site',
  'tel-lachish-ramp': 'site',
  'ramat-rahel': 'site',
  'ishtar-gate-babylon': 'site',
  'susa-palace': 'site',
  // scroll
  'great-isaiah-scroll': 'scroll',
  '4qpaleoexod-m': 'scroll',
  '4qdeut-q': 'scroll',
  '4qsam-a-nahash': 'scroll',
  'pesher-habakkuk': 'scroll',
  'nahal-hever-minor-prophets': 'scroll',
  '11qps-a-psalms': 'scroll',
  'en-gedi-scroll': 'scroll',
  'ketef-hinnom': 'scroll',
  'elephantine-papyri': 'scroll',
  'papyrus-brooklyn': 'scroll',
  'egyptian-love-poetry': 'scroll',
  'instruction-of-amenemope': 'scroll',
  // object
  'samaria-ivories': 'object',
  'hezekiah-bulla': 'object',
  'lmlk-seals': 'object',
  'city-of-david-bullae': 'object',
  'yehud-coinage': 'object',
  // text
  'ebla-tablets': 'text',
  'lament-for-ur': 'text',
  'mari-letters': 'text',
  'code-of-hammurabi': 'text',
  'gilgamesh-flood': 'text',
  'hittite-laws': 'text',
  'nuzi-tablets': 'text',
  'amarna-letters': 'text',
  'ugaritic-poetry': 'text',
  'merneptah-stele': 'text',
  'enuma-elish': 'text',
  'ludlul-bel-nemeqi': 'text',
  'izbet-sartah': 'text',
  'gezer-calendar': 'text',
  'shoshenq-karnak': 'text',
  'kurkh-monolith': 'text',
  'mesha-stele': 'text',
  'tel-dan-stele': 'text',
  'black-obelisk-jehu': 'text',
  'deir-alla-balaam': 'text',
  'kuntillet-ajrud': 'text',
  'samaria-ostraca': 'text',
  'sargon-samaria': 'text',
  'khirbet-el-qom': 'text',
  'royal-steward-inscription': 'text',
  'sennacherib-prism': 'text',
  'esarhaddon-treaty': 'text',
  'ekron-inscription': 'text',
  'mesad-hashavyahu': 'text',
  'nebuchadnezzar-chronicle': 'text',
  'nebo-sarsekim-tablet': 'text',
  'babylonian-chronicles': 'text',
  'lachish-letters': 'text',
  'al-yahudu-tablets': 'text',
  'nabonidus-cylinder': 'text',
  'cyrus-cylinder': 'text',
  'behistun-inscription': 'text',
  'persepolis-fortification': 'text',
  'famine-stela': 'text',
};

export function findForm(find: ArchaeologyFind): FindForm {
  return FIND_FORMS[find.id] ?? (find.kind === 'manuscript' ? 'scroll' : 'text');
}

/** The short title and line for a find, in the reader's language. Falls back
 *  to the catalog's formal name if a find was added without a card. */
export function findCard(
  find: ArchaeologyFind,
  lang: ContentLang,
): { title: string; line: string } {
  const entry = FIND_CARDS[find.id];
  if (!entry) return { title: lang === 'he' ? find.nameHe : find.nameEn, line: '' };
  return lang === 'he'
    ? { title: entry.titleHe, line: entry.lineHe }
    : { title: entry.titleEn, line: entry.lineEn };
}

/**
 * A small version of a find's photo for a list. The catalog links Wikimedia's
 * 960-pixel rendering; the same address with another width gives a thumbnail
 * (Wikimedia serves a fixed set of widths; 120, 250 and 500 are among them).
 */
export function findThumb(find: ArchaeologyFind, width: 120 | 250 | 500 = 120): string | null {
  const url = find.imageUrl;
  if (!url) return null;
  if (url.includes('/960px-')) return url.replace('/960px-', `/${width}px-`);
  // The address of the file itself: .../commons/a/ab/Name.jpg. Its thumbnail is
  // .../commons/thumb/a/ab/Name.jpg/120px-Name.jpg.
  const original =
    /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f]\/[0-9a-f]{2})\/([^/]+)$/.exec(
      url,
    );
  return original
    ? `${original[1]}/thumb/${original[2]}/${original[3]}/${width}px-${original[3]}`
    : url;
}

/** The verdict on a find's photo, if the photo it was given for is still the
 *  find's photo. A changed photo has not been looked at. */
function photoVerdict(find: ArchaeologyFind) {
  const verdict = FIND_PHOTOS[find.id];
  return verdict && verdict.photo === find.imageUrl ? verdict : null;
}

/**
 * The small photo for a find in a list, or null when the list should show the
 * find's icon. A photo is shown only if a model that looked at it found that it
 * shows the find and still reads at this size (scripts/check-find-photos.mjs).
 * A photo nobody has checked is not shown.
 */
export function findListPhoto(find: ArchaeologyFind): string | null {
  return photoVerdict(find)?.use === 'list' ? findThumb(find, 120) : null;
}

/**
 * What a photo shows, when it is not the find itself: the ruins an object came
 * from, a drawing of it, a carving of the same event. Under the opened photo
 * the reader sees this line, not the find's name, so a picture of a cliff is
 * never labelled as a scroll. Written by hand from each photo's Wikimedia page.
 * A test requires one for every shown photo the check marked "related".
 */
const PHOTO_CAPTIONS: Readonly<Record<string, { en: string; he: string }>> = {
  'beni-hasan-tomb': {
    en: 'Tombs cut into the cliff at Beni Hasan in Egypt. The painting is inside one of the tombs here.',
    he: 'קברים חצובים בצוק בבני חסן שבמצרים. הציור נמצא בתוך אחד הקברים שבמקום.',
  },
  'etemenanki-ziggurat': {
    en: 'A reconstruction drawing of the temple tower of Babylon.',
    he: 'שחזור מצויר של מגדל המקדש של בבל.',
  },
  'mari-letters': {
    en: 'The ruins of Mari on the Euphrates, where the letters were found.',
    he: 'חורבות מארי שעל הפרת, המקום שבו נמצאו המכתבים.',
  },
  'hittite-laws': {
    en: 'A Hittite clay tablet in cuneiform, like the ones the laws were written on.',
    he: 'לוח חרס חתי בכתב יתדות, כמו הלוחות שעליהם נכתבו החוקים.',
  },
  'timna-copper-mines': {
    en: 'Sandstone cliffs in the Timna Valley, where the copper was mined.',
    he: 'צוקי אבן חול בבקעת תמנע, המקום שבו נכרתה הנחושת.',
  },
  'enuma-elish': {
    en: 'A drawing of an Assyrian wall carving in which a god fights a monster. The story itself is written on clay tablets.',
    he: 'ציור של תבליט אשורי ובו אל נלחם במפלצת. הסיפור עצמו כתוב על לוחות חרס.',
  },
  'instruction-of-amenemope': {
    en: 'A limestone flake with the opening lines of the Sayings of Amenemope. Metropolitan Museum of Art.',
    he: 'שבר אבן גיר ועליו שורות הפתיחה של משלי אמנ־אם־אופה. מוזיאון המטרופוליטן לאמנות.',
  },
  'samaria-ivories': {
    en: 'The ruins of Samaria, capital of the kingdom of Israel, where the ivories were found.',
    he: 'חורבות שומרון, בירת ממלכת ישראל, המקום שבו נמצאו השנהבים.',
  },
  'deir-alla-balaam': {
    en: 'A drawing of the plaster pieces fitted back together, with the writing in black and red ink.',
    he: 'ציור של שברי הטיח לאחר שחוברו מחדש, והכתב בדיו שחורה ואדומה.',
  },
  'samaria-ostraca': {
    en: 'A drawing of five of the sherds, with a chart of their letters.',
    he: 'ציור של חמישה מן החרסים, ולצדו טבלה של צורות האותיות.',
  },
  'sargon-samaria': {
    en: 'Sargon II, king of Assyria, on a stone wall carving. Iraq Museum, Baghdad.',
    he: 'סרגון השני מלך אשור בתבליט אבן. מוזיאון עיראק, בגדאד.',
  },
  'khirbet-el-qom': {
    en: 'A burial inscription from Khirbet el-Qom.',
    he: 'כתובת קבורה מחורבת אל־כום.',
  },
  'tel-beersheba-altar': {
    en: 'The town uncovered at Tel Beersheba, where the altar stones were found built into a wall.',
    he: 'העיר שנחשפה בתל באר שבע, המקום שבו נמצאו אבני המזבח בנויות בתוך קיר.',
  },
  'hezekiah-bulla': {
    en: "Two clay seal impressions bearing King Hezekiah's name.",
    he: 'שתי טביעות חותם בחמר הנושאות את שמו של חזקיהו המלך.',
  },
  'tel-lachish-ramp': {
    en: "A wall carving from Sennacherib's palace at Nineveh: a siege engine climbs a ramp to the wall of Lachish. British Museum.",
    he: 'תבליט מארמון סנחריב בנינוה: מכונת מצור עולה בסוללה אל חומת לכיש. המוזיאון הבריטי.',
  },
  '4qdeut-q': {
    en: 'The caves at Qumran by the Dead Sea, where the scroll was found.',
    he: 'המערות בקומראן שליד ים המלח, המקום שבו נמצאה המגילה.',
  },
};

/**
 * The line under an opened find's photo, in the reader's language, or null
 * when the photo is the find itself and its own name is the right caption.
 */
export function findPhotoCaption(find: ArchaeologyFind, lang: string): string | null {
  const caption = PHOTO_CAPTIONS[find.id];
  if (!caption || photoVerdict(find)?.match !== 'related') return null;
  return lang === 'he' ? caption.he : caption.en;
}

/** Every find that has a hand-written photo caption. For the tests. */
export const PHOTO_CAPTION_IDS: readonly string[] = Object.keys(PHOTO_CAPTIONS);

/** The photo for an opened find, or null. Shown when it helps at full size,
 *  even if it is too fine to read as a thumbnail. */
export function findDetailPhoto(find: ArchaeologyFind): string | null {
  const use = photoVerdict(find)?.use;
  return use === 'list' || use === 'detail' ? findThumb(find, 500) : null;
}
