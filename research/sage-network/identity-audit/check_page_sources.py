"""Check reviewed source names against saved reader segments, without importing."""
import hashlib
import html
import json
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import quote

root = Path(sys.argv[1])
records = json.loads((root / 'accepted-records-v1.json').read_text())
evidence = json.loads((root / 'evidence-reviewed-all-nine.json').read_text())
sources = {p['id']: p for p in evidence['passages'] + evidence['userCorrections']['sources']}
folder = root / 'page-text-check-v1'
folder.mkdir(exist_ok=True)
checks = []


def letters(text):
    return ''.join(c for c in text if '\u05d0' <= c <= '\u05ea')


for occurrence in records['occurrences']:
    match = re.fullmatch(r'(.*?) (\d+[ab]):(\d+)', occurrence['ref'])
    if not match or match[1].startswith('Jerusalem'):
        checks.append(dict(personKey=occurrence['personKey'], ref=occurrence['ref'],
                           status='outside_bavli_reader'))
        continue
    tractate, page, segment = match.groups()
    saved = folder / f'{tractate}-{page}.json'
    if not saved.exists():
        url = f'https://talmud.dev/api/daf/{quote(tractate)}/{page}?source=sefaria'
        raw = subprocess.check_output(['curl', '--fail', '--silent', '--show-error', '--max-time', '30', url])
        data = json.loads(raw)
        if not isinstance(data.get('mainSegmentsHe'), list):
            raise ValueError('Response has no page segments')
        saved.write_bytes(raw)
    data = json.loads(saved.read_text())
    raw_segment = data['mainSegmentsHe'][int(segment) - 1]
    text = html.unescape(re.sub('<[^>]*>', '', raw_segment))
    source = sources[occurrence['passageId']]['source']['passage']
    same = letters(source) == letters(text)
    result = dict(personKey=occurrence['personKey'], ref=occurrence['ref'],
                  sourceStart=occurrence['characterStart'], sourceEnd=occurrence['characterEnd'],
                  status='matching_segment_letters' if same else 'segment_text_differs',
                  pageSegmentSha256=hashlib.sha256(raw_segment.encode()).hexdigest())
    if same:
        start = len(letters(source[:occurrence['characterStart']]))
        end = len(letters(source[:occurrence['characterEnd']]))
        positions = [i for i, c in enumerate(text) if '\u05d0' <= c <= '\u05ea']
        result.update(pageCharacterStart=positions[start], pageCharacterEnd=positions[end - 1] + 1,
                      pageQuote=text[positions[start]:positions[end - 1] + 1])
        assert letters(result['pageQuote']) == letters(occurrence['quote'])
    checks.append(result)
payload = json.dumps(dict(productionReady=False, checks=checks), ensure_ascii=False, indent=2) + '\n'
out = folder / 'checks.json'
if out.exists() and out.read_text() != payload:
    raise ValueError('Refusing to replace a different saved page check')
out.write_text(payload)
print(dict(Counter(c['status'] for c in checks)))
