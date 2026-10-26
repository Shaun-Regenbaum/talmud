"""My hand reading of sheet.json (296 anchor and tie mentions), written as data.

Verdicts:
  same            the anchor man; the next word belongs to the sentence (בן נח = a gentile,
                  בן שנתו = a year old, מן הדא = from this) or is his own patronymic
  same-in-bracket the anchor man, but inside an editor's parenthesis
  cut-other       the page gives a longer name that marks a different man (another father,
                  or the page itself sets the two apart)
  cut-byname      a byname or place the finder dropped; the page does not say whether he is
                  the anchor man (רב דימי מנהרדעא, עולא ביראה, רבי יונה בוצרייה)
  refers-back     bare anchor string pointing back to a longer-named man earlier in the passage
  other-early     bare anchor string in an early text for a man the page does not name, who
                  cannot be the later anchor
  other-parallel  bare anchor string; a parallel passage names a different man
  deleted-reading the name sits inside an editor's ( ), marked for deletion or replaced
  added-reading   the name sits inside an editor's [ ], added to the base text
  bible           a Bible figure (the typing step kept it as a sage)
  unclear         the page does not settle it
"""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
R = {}


def mark(ids, verdict, reason):
    for i in ids:
        R[f'{i:03d}'] = (verdict, reason)


mark([0, 1, 7, 83], 'cut-byname', 'רב דימי אחוה דרב ספרא: "brother of Rav Safra" dropped')
mark([56], 'refers-back', 'בי רב דימי אחוה דרב ספרא שכיב רב דימי ... ידענא ביה ברב דימי: later bare mentions point back to the brother of Rav Safra')
mark([2], 'cut-other', 'כי אתא רב דימי הוסיפו ... רב דימי מנהרדעא מתני איפכא: the page sets the two Rav Dimis against each other')
mark([5, 8, 9, 10, 11, 12, 15, 33, 34, 38, 40, 51, 52, 73, 74, 75, 77, 86, 88, 106, 129], 'cut-byname', 'רב דימי מנהרדעא: "of Nehardea" dropped')
mark([69], 'cut-byname', 'רב דימי דמן חיפא: "of Haifa" dropped')
mark([49, 76], 'cut-other', 'רב דימי בר שישנא: a different father')
mark([3], 'cut-other', 'רבי יוחנן בן ארזא: a different father')
mark([4, 44, 132], 'same', 'א"ר יוחנן בן נח נהרג: בן נח is "a gentile", not a patronymic')
mark([6, 64, 90], 'cut-byname', 'רבין סבא: "the elder" dropped')
mark([16, 17, 18, 19], 'cut-other', 'רבין בר ר"נ (רבין אחי): Ravin son of Rav Nachman')
mark([39], 'cut-other', 'רבין בר שבא: a different father')
mark([242], 'cut-other', 'רבין בר ממלא: a different father')
mark([50], 'cut-byname', 'רבין דמן נרש: "of Naresh" dropped')
mark([65], 'cut-byname', 'רבין חסידא: "the pious" dropped')
mark([20, 22, 31, 96, 100, 102, 107, 110, 119, 120, 121, 126, 133, 135], 'deleted-reading', 'the name is inside ( ), which the Vilna editors mark for deletion')
mark([53, 146, 226], 'deleted-reading', 'ר\' (יוחנן) [יונתן/נתן]: the editors replace Yochanan with another name')
mark([208], 'deleted-reading', 'רבי (יוחנן) [חנינא] בן דוסא: replaced by Chanina; the father is also dropped')
mark(range(170, 205, 2), 'deleted-reading', 'Mekhilta DRSBY 18:26: ר\' (יוחנן) [נתן] אומר, one passage stored under 18 page labels')
mark(range(171, 206, 2), 'same-in-bracket', 'Mekhilta DRSBY 18:26: (אמר ר\' יוחנן עליה צוח בלעם...): an amoraic line in an editor\'s parenthesis, one passage stored under 18 page labels')
mark([105, 148, 158, 159], 'added-reading', 'the name is inside [ ], added by the editor to the base text')
mark([144], 'added-reading', '(חד) [רבי יוחנן] אמר: the editor replaces "one of them" with R. Yochanan, an identity decision')
mark([13, 21, 29, 43, 45, 46, 71, 89, 127, 128], 'cut-other', 'אביי בר אבין: a different father (paired with his brother רב חנינא בר אבין)')
mark([111], 'cut-other', 'אביי בר רבין: a different father')
mark([131], 'cut-other', 'אביי בר אבא: a different father')
mark([136], 'cut-other', 'אביי בר הונא: a different father')
mark([257], 'cut-other', 'אביי בר בנימן: a different father')
mark([63], 'cut-other', 'אביי בריה דרבי אבהו: son of R. Abbahu')
mark([48, 57, 58, 59, 60, 61, 62, 101, 109, 113, 114, 130], 'cut-other', 'אביי קשישא: the page sets him apart from Abaye (Ketubot 94a:6: אביי אמר דאביי קשישא איכא בינייהו)')
mark([14], 'same', 'אבוה דשמואל ... שמואל בריה: "Shmuel his son" is the anchor Shmuel')
mark([277, 282, 288, 295], 'same', 'אבא בר בא ... שמואל בריה: "Shmuel his son", the anchor Shmuel')
mark([23], 'cut-other', 'ר\' אבהו בן זוטרתי: a different father')
mark([24, 25, 140, 143, 164], 'cut-other', 'הלל בריה דר\' שמואל בר נחמני: a later Hillel, not Hillel the Elder')
mark([97, 98], 'cut-other', 'הלל בריה דרבי וולס: a later Hillel')
mark([166], 'cut-other', 'רבי הלל בר הילני: a later Hillel')
mark([248], 'cut-other', 'רבי הלל בן הליס: a later Hillel')
mark([252, 265, 285, 286], 'cut-other', 'רבי הלל בן/בר פזי: a later Hillel')
mark([26, 27, 28, 91, 92, 93, 94, 95, 108, 117, 122, 123, 124, 142, 153, 157, 163, 209, 221, 222, 223, 235, 238, 239,
      240, 241, 246, 260, 261, 284, 289, 290, 291], 'cut-other',
     'שמואל הקטן: the tanna, "student of Hillel", cut to the anchor שמואל')
mark([41], 'bible', 'יעקב הקטן שמואל הקטן (שמואל א יז, יד) דוד הקטן: the prophet Samuel in a list of righteous men')
mark([79], 'bible', 'מיתתו של שמואל הרמתי: the prophet Samuel of Ramah')
mark([30, 32, 103, 104, 134], 'cut-other', 'רב יהודה אחוה דרב סלא חסידא: brother of Rav Sala the Pious')
mark([42], 'cut-other', 'רב יהודה בר אישתתא: a different father')
mark([54], 'cut-other', 'רב יהודה בר אחותאי: a different father')
mark([55], 'cut-other', 'רב יהודה בר קזא: a different father')
mark([115], 'cut-other', 'רב יהודה בר זבינא: a different father')
mark([149], 'cut-other', 'רב יהודה בר שלום: a different father')
mark([137], 'cut-other', 'רב יהודה בריה דר"ש בן פזי: son of R. Shimon b. Pazi')
mark([269], 'cut-other', 'ר"ח רובא אמר לרב יהודה בריה: Yehuda son of R. Chiya')
mark([66, 138, 139, 147, 151, 160, 292], 'same', 'רב יהודה בר יחזקאל: the anchor man\'s own patronymic')
mark([47, 81, 82, 84, 85, 87, 112, 116, 118], 'cut-byname', 'רב יהודה מדיסקרתא: "of Diskarta" dropped; he speaks to Rava and Rav Pappa')
mark([80], 'same', 'מאי אישות אמר רב יהודה בריה שאין לה עינים: בריה is "a creature"')
mark([35, 36, 37], 'same', 'בן שנתו: "a year old", part of the ruling')
mark([67, 68, 152, 243, 245, 247, 249, 251, 254, 255, 256, 258, 259, 264, 270, 271, 273, 278, 279, 280, 283, 287, 293],
     'same', 'מן ...: the next word is "from", part of the sentence')
mark([70, 78, 125, 141, 161, 165, 167], 'cut-byname', 'עולא ביראה: "of Bira" dropped')
mark([250, 272], 'cut-other', 'עולא ב"ר ישמעאל: son of R. Yishmael')
mark([294], 'cut-other', 'עולא בר קושב: a different father')
mark([72, 99], 'cut-byname', 'רב פפא סבא: "the elder" dropped; he cites Rav')
mark([145, 154, 155, 156, 169, 244, 253, 266, 267, 268, 274, 275, 276], 'cut-byname', 'רבי יונה בוצרייה: "of Bostra" dropped')
mark([150], 'cut-other', 'רבי יוחנן בנו של רבי יוסי: son of R. Yosi')
mark([162], 'cut-other', 'רבי יוחנן בן תורתה: a different father')
mark([168], 'cut-other', 'רבי יוחנן בר שאונה: a different father')
mark([262], 'cut-other', 'ר\' יוחנן בר מרה: a different father')
mark([281], 'cut-other', 'רבי יוחנן בר מריא בשם רבי יוחנן: the page names both, so they are two men')
mark([263], 'cut-other', 'ר\' יוחנן בן בג בג: a different father')
mark([231, 232, 234], 'cut-other', 'העיד רבי יוחנן בן גדגדה: a different father')
mark([236], 'cut-other', 'ר\' יוחנן בן החירוני: a different father')
mark([206], 'refers-back', 'רבן יוחנן בן זכי ... אמר להם רבי יוחנן לתלמידיו: the same story, Rabban Yochanan b. Zakkai')
mark([233], 'refers-back', 'רבי יוחנן בן נורי אומר ... אמר רבי יוחנן: ben Nuri, in the same mishnah')
mark([211], 'refers-back', 'מכדי ר\' יוחנן בן דהבאי ... א"ר יוחנן אסורים הם אמרו ליה רבנן כי קאמרת משמיה דמלאכי השרת: ben Dahavai')
mark([219, 220], 'other-parallel', 'Kallah 2:5 אמר רבי יוחנן ארבעה דברים סחו לי מלאכי השרת: Nedarim 20a gives this to רבי יוחנן בן דהבאי')
mark([237], 'other-early', 'רשב"ג אומר משם רבי יוחנן: an early R. Yochanan cited by Rabban Shimon b. Gamliel; the page does not say which')
mark([207], 'unclear', 'Sifrei Bamidbar 153:7 דברי ר\' יאשיה. ר\' יוחנן אומר: an early disputant, likely a variant of ר\' יונתן (R. Yoshiya\'s usual partner); the page does not settle it')
mark([210, 212, 213, 214, 215, 216, 217, 218, 224, 225, 227, 228, 229, 230], 'same',
     'minor tractate quoting the amora (Kallah Rabbati gemara, Soferim): Bavli or Yerushalmi parallels give the line to R. Yochanan the amora')

sheet = json.load(open(os.path.join(HERE, 'sheet.json')))
missing = {s['id'] for s in sheet} - set(R)
assert not missing and set(R) <= {s['id'] for s in sheet}, sorted(missing)
with open(os.path.join(HERE, 'judgements.jsonl'), 'w') as f:
    for s in sheet:
        v, why = R[s['id']]
        f.write(json.dumps(dict(s, judgement=v, reason=why, reader='hand reading, 2026-10-26'), ensure_ascii=False) + '\n')
print('wrote', len(sheet))
