"""Retrieve possible namesakes across registry spellings; never decide identity."""
import re
from scan import name_key

FAMILIES = [
    ({'הונא'}, {'huna'}),
    ({'כהנא'}, {'kahana'}),
    ({'יוחנן'}, {'yochanan', 'yohanan', 'johanan'}),
    ({'אלעזר', 'אליעזר', 'לעזר', 'ליעזר'}, {'elazar', 'eleazar', 'eliezer'}),
    ({'יוסי', 'יוסה', 'יוסיי'}, {'yosei', 'yose', 'yosi', 'yossi', 'jose'}),
    ({'יהודה', 'יודה', 'יהודא'}, {'yehuda', 'yehudah', 'judah'}),
    ({'שמעון', 'סימון'}, {'shimon', 'simon', 'simeon'}),
    ({'חנינא', 'חנינה', 'חנניה', 'חנניא'}, {'hanina', 'chanina', 'haninah', 'hananya', 'hananyah', 'chananya', 'chananyah', 'hananiah'}),
    ({'ירמיה', 'ירמיהו'}, {'yirmeyah', 'yirmeya', 'yirmiyah', 'jeremiah'}),
]


def first_hebrew(label):
    words = re.sub(r'[()\[\]]', ' ', name_key(label)).split()
    while words and words[0] in ('רב', 'רבי', 'רבן', "ר'", 'ר'):
        words.pop(0)
    return words[0] if words else ''


def first_english(label):
    words = re.findall(r'[a-z]+', label.lower().replace("'", ''))
    while words and words[0] in ('rabbi', 'rav', 'rabban', 'rebbi', 'rebbu', 'r'):
        words.pop(0)
    return words[0] if words else ''


def possible_candidate(target, row):
    first = first_hebrew(target)
    hebrew, english = next(((h, e) for h, e in FAMILIES if first in h), ({first}, set()))
    labels = [row.get('canonicalHe', ''), row.get('canonical', ''), *row.get('aliases', [])]
    return any(first_hebrew(label) in hebrew or first_english(label) in english for label in labels)
