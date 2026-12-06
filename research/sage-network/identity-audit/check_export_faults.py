"""Reject altered copies of actual saved evidence; no invented passages."""
import argparse
import json
import shutil
import tempfile
from pathlib import Path
from export_evidence import build

p = argparse.ArgumentParser()
p.add_argument('--run', type=Path, required=True)
p.add_argument('--sources', type=Path, required=True)
p.add_argument('--registry', type=Path, required=True)
a = p.parse_args()
with tempfile.TemporaryDirectory() as temporary:
    root = Path(temporary) / 'run'
    shutil.copytree(a.run, root)
    registry = Path(temporary) / 'registry.json'
    shutil.copyfile(a.registry, registry)
    sources = Path(temporary) / 'sources'
    sources.mkdir()
    corrections = json.loads((root / 'user-corrections.json').read_text())
    packs = {r['passageId'].split('-')[0] for r in corrections['connections'] + corrections['exclusions']}
    for name in packs:
        shutil.copytree(a.sources / name, sources / name)
    build(root, sources, registry)

    def reject(path, change, expected):
        original = path.read_bytes()
        try:
            value = json.loads(original)
            change(value)
            path.write_text(json.dumps(value, ensure_ascii=False))
            try:
                build(root, sources, registry)
            except ValueError as exc:
                assert expected in str(exc), (expected, str(exc))
            else:
                raise AssertionError(f'Failed to reject {expected}')
        finally:
            path.write_bytes(original)
        print('PASS:', expected)

    reject(root / 'back/name-00/answer.json', lambda d: d['groups'][0].update(reason='changed'), 'Answer receipt mismatch')
    reject(root / 'review-overlays.json', lambda d: d['groupComparisons'][0].update(answerSha256='0'*64), 'Stale group comparison')
    reject(root / 'review-overlays.json', lambda d: d['groupComparisons'][0]['evidence'][0].update(reason='changed'), 'Changed group comparison evidence')
    reject(root / 'review-overlays.json', lambda d: d.update(registrySha256='0'*64), 'Registry is missing or changed')
    reject(root / 'user-corrections.json', lambda d: d['exclusions'][0]['evidence'][0].update(quote='altered quote'), 'Correction evidence does not match')
    reject(sources / 'b042/PACK.md', lambda d: d['passages'][0]['people'][0].update(label='altered participant'), 'Corrected participant or claim definitions changed')
    reject(root / 'manifest.json', lambda d: d.update(checker_sha256='0'*64), 'Changed dossier checker')
    guide = root / 'inputs/name-00/GUIDE.md'
    original = guide.read_bytes()
    try:
        guide.write_bytes(original + b'\n')
        try:
            build(root, sources, registry)
        except ValueError as exc:
            assert 'Changed guide' in str(exc)
        else:
            raise AssertionError('Failed to reject changed guide')
    finally:
        guide.write_bytes(original)
    print('PASS: Changed guide')
