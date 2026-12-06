"""Attach passage-level decisions to frozen source readings."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
OUT = Path(__file__).resolve().parent
# Each decision follows a reading of the passage and its saved context.
DECISIONS = {
'b060-p9': ('included', ['views'], 'discussion', 'Rava challenges the implication of Rav Yosef’s question about women’s hair. This connects their arguments, without establishing a meeting.'),
'b121-p8': ('excluded', [], 'discussion', 'Rav Adda explains a teaching before Rav Yosef. Rava answers an unattributed question. The text does not connect Rava’s answer to Rav Yosef himself.'),
'b131-p4': ('excluded', [], 'reported', 'Rav Yosef occurs only as Rav Aha’s father. Rav Aha and Rav Ashi discuss a teaching reported in Rava’s name.'),
'b151-p2': ('included', ['events'], 'narrated', 'Rava says he was sitting before Rav Yosef. He reports a difficulty he had, but does not say he voiced it to Rav Yosef. No lasting teacher–student tie is asserted.'),
'b172-p7': ('excluded', [], 'narrated', 'Rav Nehemya son of Rav Yosef stands before Rava. Rav Yosef is named only as his father.'),
'b198-p7': ('included', ['words', 'views'], 'reported', 'Rav Yosef asks Rava’s son about his father’s view and says he agrees with it. This is an indirect report through the son, not a conversation with Rava.'),
'b218-p6': ('included', ['views'], 'discussion', 'Rava gives a different ruling from Rav Yosef about a hollow. Abaye addresses Rav Yosef; Rava’s statement does not establish a meeting.'),
'b245-p2': ('included', ['words'], 'reported', 'Rava’s son tells Rava about answers he received from Rav Yosef. Rav Yosef and Rava are connected through this report, not a direct exchange.'),
'b284-p7': ('excluded', [], 'reported', 'The later statement belongs to Rav Aha son of Rava. Rava himself is named only as the father.'),
'b286-p2': ('included', ['words', 'views'], 'message', 'Rava sends Rav Yosef a question about what counts as income. Rav Yosef gives an answer. Sending the question does not establish a meeting.'),
'b294-p2': ('included', ['words', 'views'], 'reported', 'Rava identifies a case with Rav Yosef’s unanswered question to Rav Huna. He refers to that earlier question; he is not shown speaking to Rav Yosef.'),
'b328-p7': ('included', ['events'], 'narrated', 'Rava sends his son to study before Rav Yosef. This is an action linking them through the son. The father and teacher are not described as meeting, and this does not make Rava the student.'),
'b344-p8': ('included', ['words', 'views'], 'reported', 'Rava asks Rav Avya about a ruling attributed jointly to Rabbah and Rav Yosef. Rava discusses Rav Yosef’s ruling with someone else.'),
'b345-p2': ('excluded', [], 'message', 'Rabbah son of Rava sends Rav Yosef a question. The sender is the son, not Rava.'),
'b354-p9': ('included', ['words', 'views'], 'reported', 'Rava reports that Rav Yosef tested a group including him, and that they answered. This supports a reported question and answer. It does not explicitly establish a lasting teacher–student tie or a physical meeting.'),
'b361-p7': ('excluded', [], 'narrated', 'Abaye visits Rav Yosef. Rava’s ruling appears before the story, but the text does not say Rav Yosef answers Rava or follows his ruling.'),
'b403-p7': ('unresolved', [], 'discussion', 'The questioner is explicitly Rav Yosef son of Rabbi Yehoshua ben Levi. The saved short label hides this distinction. Resolve his identity before assigning this discussion to the intended Rav Yosef profile.'),
'b406-p6': ('included', ['views'], 'discussion', 'Rava challenges an explanation of Rav Yosef’s objection. He speaks about Rav Yosef, without addressing him directly.'),
'b493-p0': ('excluded', [], 'message', 'Rabbah son of Rava sends the question to Rav Yosef. Rava is named only as the sender’s father.'),
'b494-p9': ('excluded', [], 'reported', 'Rav Nehemya son of Rav Yosef tests the lung. Rav Yosef appears only in that name; the teaching attributed to Rava does not connect the father to Rava.'),
'b532-p1': ('included', ['words', 'views'], 'reported', 'Rava reports Rabbah’s longstanding question to Rav Yosef and Rav Yosef’s answer. Rabbah and Rava are separate people in this sentence. The reported exchange is not Rava’s own encounter.'),
'b563-p6': ('included', ['words', 'views'], 'reported', 'Rav Yosef and Rava report different versions of Shmuel’s ruling through different transmitters. This connects the reported views, without establishing direct contact between them.'),
'b585-p1': ('excluded', [], 'narrated', 'Rav Hamnuna son of Rav Yosef describes standing before Rava. Rav Yosef is named only as his father.'),
'b587-p6': ('included', ['views'], 'discussion', 'Rav Yosef and Rava give different reasons for the same ruling. Their explanations are placed together; no direct address or meeting is stated.'),
'b596-p8': ('unresolved', [], 'reported', 'Rav Haviva is named as son of Rav Yosef son of Rava. This states a father–son tie between the local names Yosef and Rava. Resolve which Yosef is meant before assigning that family tie to the intended profile; transmission is not the relevant test here.'),
}

def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()).hexdigest()

def build():
    sources = []
    for pack in sorted((ROOT / 'packages/talmud/static/story-readings').glob('b*.json')):
        for passage in json.loads(pack.read_text())['passages']:
            labels = {p['label'] for p in (passage.get('reading') or {}).get('people', [])}
            if {'רבא', 'רב יוסף'} <= labels:
                sources.append(passage)
    if len(sources) != len({p['id'] for p in sources}):
        raise ValueError('Duplicate source ID')
    if {p['id'] for p in sources} != set(DECISIONS):
        raise ValueError('Candidate set changed; review the additions and removals.')
    expected_hashes = json.loads((OUT / 'input-hashes.json').read_text())
    if {p['id']: digest(p) for p in sources} != expected_hashes:
        raise ValueError('Reviewed source changed; check the decisions before updating input hashes.')
    rows = []
    for p in sources:
        status, groups, mode, reason = DECISIONS[p['id']]
        rows.append(dict(passageId=p['id'], ref=p['ref'], readingHash=digest(p),
                         status=status, groups=groups, mode=mode, reason=reason,
                         quote=p['source']['passage'],
                         people={label: [x['id'] for x in p['reading']['people'] if x['label'] == label]
                                 for label in ['רבא', 'רב יוסף']}))
    return {'version': 1, 'status': 'provisional', 'graphReady': False,
            'scope': 'All 25 saved readings with exact labels רבא and רב יוסף. Variants and other passages are outside this check.',
            'identityLimit': 'Decisions concern the roles named in these passages. They do not resolve every occurrence to one historical person. Historical identity review is still required before graph import.',
            'groupLimit': 'Groups can overlap. Events include narrated actions through another person; they do not necessarily mean a meeting.',
            'sourceCommit': '84157da8f0bc825f3c8b1a393b6a1c284df22e66',
            'rows': rows}, sources

if __name__ == '__main__':
    review, sources = build()
    for name, value in [('review.json', review), ('sources.json', sources)]:
        temp = OUT / (name + '.part')
        temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
        temp.replace(OUT / name)
    print({s: sum(r['status'] == s for r in review['rows']) for s in ['included','excluded','unresolved']})
