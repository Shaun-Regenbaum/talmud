"""My hand reading of reading-sheet.json (246 places), written as data.

Each place gets one verdict:
  real      the page names this person here, and the finder missed or cut him
  not-name  the string here is not this person (a word, a book, a phrase)
  unclear   the words on the page do not settle it
and the pattern that explains the miss. Run to write judgements.jsonl.
"""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))

# Patterns
UNTITLED = 'untitled name: no title, so the finder never starts a name here'
PREFIX = 'untitled or Mar name after a prefix letter (ד, ל, ו, כ, ש)'
BYNAME = 'byname, place or description after the name is dropped'
BARE = 'given name unknown to the lexicon, so only the bare title is reported (and read as Rav or Rebbi)'
SONOF = '"son of X" written as בנו של, not as בן or בר'
WORD = 'not a person here'

R = {}
def mark(ids, verdict, pattern, reason):
    for i in ids:
        R[f'{i:03d}'] = (verdict, pattern, reason)

mark(range(0, 4), 'real', UNTITLED, 'רמי בר חמא speaks or acts here (מתקיף לה, אמר, אתא); רמי takes no title')
mark(range(4, 8), 'real', BYNAME, 'רבי יהושע דסכנין בשם רבי לוי: the later aggadist of Sikhnin, cut to plain רבי יהושע')
mark(range(8, 12), 'real', UNTITLED, 'אדמון is the judge whose view רבן גמליאל endorses (רואה אני את דברי אדמון)')
mark([12], 'real', UNTITLED, 'לאבוה דקרנא: Karna\'s father, so Karna is a man here')
mark([13, 14, 15], 'not-name', WORD, 'קרנא is the principal sum (קרנא בלא שבועה; וקא כליא קרנא), an ordinary Aramaic word')
mark(range(16, 20), 'real', UNTITLED, 'שמעון התימני אומר / דרש / מעשה בשמעון התימני: the tanna, untitled')
mark([20, 21, 23], 'real', UNTITLED, 'אבימי speaks or is cited (אמר באלי אמר אבימי, ודרש אבימי)')
mark([22], 'real', BARE, 'דרבי אבימי תני מנחות: titled here and still not found, so אבימי is missing from the lexicon')
mark(range(24, 28), 'real', BYNAME, 'רבי יצחק נפחא: the byname is the only thing that separates him from the other men called רבי יצחק')
mark([28], 'not-name', WORD, 'אמרו לפונדקית איו חבירינו: "where is our friend"')
mark([29, 31], 'not-name', WORD, 'האומרה לי (איה) [איו] ה\' אלהיך: the verse word "where is"')
mark([30], 'real', UNTITLED, 'תנא דבי איו: the school of Iyo')
mark(range(32, 36), 'real', UNTITLED, 'אבטליון אומר / שמעיה ואבטליון: the Zugot pair, untitled')
mark(range(36, 40), 'real', BYNAME, 'רבי אלעזר בן שמוע cut to רבי אלעזר; בן שמוע is the only mark that he is not R. Elazar b. Pedat or b. Azaryah')
mark(range(40, 44), 'real', BYNAME, 'ר\' אלעזר חסמא אומר: byname dropped')
mark(range(44, 48), 'real', SONOF, 'רבי יהודה בר שלום (Tanchuma aggadist) cut to רבי יהודה, the name of the tanna')
mark(range(48, 52), 'real', UNTITLED, 'רמי בר יחזקאל teaches or writes (תני, שלח ליה); untitled')
mark(range(52, 56), 'real', BYNAME, 'רבי חנינא סגן הכהנים: the Temple deputy cut to plain רבי חנינא')
mark(range(56, 60), 'real', SONOF, 'רבי ישמעאל בנו של רבי יוחנן בן ברוקה split into רבי ישמעאל plus his father; plain רבי ישמעאל is a different, famous man')
mark([60, 62], 'real', UNTITLED, 'מעשה באונקלוס הגר / טבחו של אונקלוס הגר: the convert')
mark([61, 63], 'not-name', WORD, 'יתן על בית יד אונקלוס שלו: a garment, not the convert')
mark(range(64, 68), 'real', BARE, 'רב מרדכי speaks to רב אשי or asks רבא; the finder kept only רב, which reads as Rav')
mark(range(68, 72), 'real', BYNAME, 'רבי שמעון שזורי cut to רבי שמעון, the name of R. Shimon b. Yochai')
mark([72], 'real', BYNAME, 'דתני נחום המדי אומר: cut to נחום')
mark([73, 74, 75], 'real', UNTITLED, 'נחום המדי אומר / טעה נחום המדי: untitled tanna')
mark(range(76, 80), 'real', UNTITLED, 'רמי בר אבא אמר / לבי רמי בר אבא חמוה: untitled')
mark(range(80, 84), 'real', BYNAME, 'רב אחא מדפתי לרבינא cut to רב אחא, a name several men share')
mark(range(84, 88), 'real', BARE, 'רב שמן בר אבא cut to רב, which reads as Rav (the bare-title step later repairs this only where the mention sits in a pair)')
mark(range(88, 92), 'real', BYNAME, 'רבן גמליאל הזקן cut to רבן גמליאל, the name of his grandson at Yavneh')
mark(range(92, 96), 'real', BYNAME, 'רבי יוסי בן כיפר cut to רבי יוסי')
mark(range(96, 100), 'real', BARE, 'רבי זכריה בן הקצב: the finder kept only רבי, which reads as Rebbi')
mark([100, 102, 103], 'real', UNTITLED, 'אלישע בן אבויה: untitled; the finder reports nothing')
mark([101], 'real', UNTITLED, 'אלישע בן אבויה אומר: the finder reports only אבויה')
mark([104], 'not-name', WORD, 'בימי רבי כהן גדול מי הוה: "in Rebbi\'s days, was there a High Priest?"; the finder\'s bare רבי is right')
mark([105, 106, 107], 'real', BARE, 'ר\' כהן walks with ר\' חזקיה / רבי כהן בשם רב: a real Yerushalmi amora, cut to the title')
mark(range(108, 112), 'real', BYNAME, 'רב דימי מנהרדעא cut to רב דימי, the name of the travelling Rav Dimi used as a tie in ANCHORS.md')
mark([112, 114], 'real', UNTITLED, 'בן סירא אומר: the finder reports only סירא')
mark([113, 115], 'not-name', WORD, 'כתיב בספר בן סירא: the book title')
mark(range(116, 120), 'real', BYNAME, 'ר\' אלעזר בן יהודה איש ברתותא: origin dropped; the rest of the name is kept')
mark(range(120, 124), 'real', BYNAME, 'רבי מתיא בן חרש cut to רבי מתיא (father dropped)')
mark(range(124, 128), 'real', BYNAME, 'רב הונא בר מנוח cut to רב הונא, a very common name (father dropped)')
mark(range(128, 132), 'real', BARE, 'בעא מיניה רבי טבלא מרב: cut to רבי, which reads as Rebbi asking Rav')
mark(range(132, 136), 'real', UNTITLED, 'פלימו אומר / פלימו קטל גברא: untitled')
mark(range(136, 140), 'real', BARE, 'נח נפשיה דרבי אפס / וכן אמר ר\' אפס: cut to the title')
mark(range(140, 144), 'real', BYNAME, 'רבי יוסי הכהן cut to רבי יוסי')
mark(range(144, 148), 'real', BARE, 'העיד רבי פפייס: cut to the title')
mark(range(148, 152), 'real', BYNAME, 'רב חנא בגדתאה cut to רב חנא')
mark(range(152, 156), 'real', BYNAME, 'ואמר רבא בר מחסיא אמר רב חמא בר גוריא: cut to רבא, which reads as Rava')
mark(range(156, 160), 'real', BYNAME, 'רב זביד מנהרדעא cut to רב זביד')
mark(range(160, 164), 'real', UNTITLED, 'חנן המצרי אומר: untitled tanna')
mark(range(164, 168), 'real', UNTITLED, 'בבא בן בוטא: untitled')
mark(range(168, 172), 'real', BYNAME, 'רבי יהודה הנחתום (the martyr) cut to רבי יהודה, the tanna\'s name')
mark(range(172, 176), 'real', BYNAME, 'רבי שמעון חסידא cut to רבי שמעון')
mark(range(176, 180), 'real', BYNAME, 'רב מרי בר רחל cut to רב מרי (mother\'s name dropped)')
mark(range(180, 184), 'real', UNTITLED, 'אמר רחבא אמר ר\' יהודה / רחבא דפומבדיתא: untitled')
mark(range(184, 188), 'real', UNTITLED, 'עקילס הגר: untitled')
mark(range(188, 192), 'real', BYNAME, 'רב יעקב מנהר פקוד cut to רב יעקב')
mark(range(192, 196), 'real', BARE, 'רב בר שבא cut to רב, which reads as Rav')
mark([196, 197, 198], 'real', BYNAME, 'רבי שמעון בן נתנאל cut to רבי שמעון (father dropped)')
mark([199], 'real', PREFIX, 'ולשמעון בן נתנאל: untitled after a prefix')
mark([200], 'unclear', WORD, 'מדויל לאפייהו באלי ואתי (Niddah 26b:10): may be a verb or the man Bali; the page alone does not settle it')
mark([201, 202, 203], 'real', UNTITLED, 'וכן אמר באלי / א"ל רבי חייא לבאלי: the amora Bali, untitled')
mark(range(204, 208), 'real', BYNAME, 'משום רבי שמעון בן הסגן cut to רבי שמעון')
mark(range(208, 212), 'real', BYNAME, 'רבי אבדימי דמן חיפה: origin dropped')
mark(range(212, 216), 'real', UNTITLED, 'יעקב איש כפר נבוריא: untitled')
mark(range(216, 220), 'real', UNTITLED, 'אבטולמוס העיד: untitled')
mark(range(220, 224), 'not-name', WORD, 'אילפא is a ship here (סליק לאילפא, באילפא אתינא); the typing step was RIGHT to drop it')
mark(range(224, 228), 'real', PREFIX, 'שעקביא בן מהללאל / כעקביא בן מהללאל: untitled name after a prefix')
mark(range(228, 232), 'real', PREFIX, 'למר זוטרא / דמר זוטרא: the finder never peels a prefix off מר (names.NEVER_PEELED)')
mark([232, 233, 235], 'real', PREFIX, 'דמר עוקבא / ומר עוקבא: same rule')
mark([234], 'real', PREFIX, 'ולמר עוקבא בר חמא: found as עוקבא בר חמא without the title; identity kept')
mark(range(236, 240), 'real', PREFIX, 'וחייא בר רב אמר: only the רב is reported, as Rav, so Rav gets Chiya\'s words')
mark([240, 241], 'real', PREFIX, 'וחנניה בן חזקיה שמו: untitled after a prefix')
mark([242, 243], 'real', PREFIX, 'דחנניה בן אחי רבי יהושע: only רבי יהושע is reported, so the uncle gets the nephew\'s act')
mark([244, 245], 'real', PREFIX, 'כיוחנן בן דהבאי: untitled after a prefix')

sheet = json.load(open(os.path.join(HERE, 'reading-sheet.json')))
assert set(R) == {s['id'] for s in sheet}, set(x['id'] for x in sheet) ^ set(R)
with open(os.path.join(HERE, 'judgements.jsonl'), 'w') as f:
    for s in sheet:
        v, p, why = R[s['id']]
        f.write(json.dumps(dict(s, judgement=v, pattern=p, reason=why, reader='hand reading, 2026-10-26'),
                           ensure_ascii=False) + '\n')
print('wrote', len(sheet))
