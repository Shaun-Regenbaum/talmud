"""Build blind judging files that compare models on the same Rishonim segments.

usage (from packages/talmud):
  python3 -I scripts/bench/blind-models.py pool.json ids.json out_dir mapping.json cached gen-a.json=name-a gen-b.json=name-b ...

For every segment id, one markdown file holds the summaries written by each arm (labels A, B, C ... in a
shuffled order), then the commentary text they were built from, then the daf's own text. Arms that wrote
the same text share a label. `cached` adds the summary that was on the live site. Each gen-*.json is the
output of scripts/attribution-eval/run-eval.ts (its `quotes` field is the summary).
mapping.json records which arm each label stands for, so judges never see model names.
"""

import json
import os
import random
import sys

pool_path, ids_path, out, mapping_path, *arms = sys.argv[1:]
pool = {r["id"]: r for r in json.load(open(pool_path))}
ids = json.load(open(ids_path))
include_cached = "cached" in arms
gens = {}
for a in arms:
    if a == "cached":
        continue
    path, name = a.split("=", 1)
    gens[name] = {r["id"]: (r.get("quotes") or "").strip() for r in json.load(open(path))}

os.makedirs(out, exist_ok=True)
rnd = random.Random(23)
CAP_HE, CAP_EN = 12000, 16000
LABELS = "ABCDEFGH"
mapping = {}
for rid in ids:
    row = pool[rid]
    texts = {}
    if include_cached:
        texts.setdefault((row.get("summary") or "").strip(), []).append("cached")
    for name, by in gens.items():
        texts.setdefault(by.get(rid, ""), []).append(name)
    items = list(texts.items())
    rnd.shuffle(items)
    mapping[rid] = {}
    parts = [f"# {rid}\n\n## SUMMARIES UNDER REVIEW (independent; judge each on its own)\n"]
    for i, (t, names) in enumerate(items):
        mapping[rid][LABELS[i]] = names
        parts.append(f"\n### Summary {LABELS[i]}\n{t if t else '(empty)'}\n")
    inst = row["instance"]["fields"]
    parts.append("\n## COMMENTARY TEXT THE SUMMARIES WERE BUILT FROM (segment %d)\n" % row["segIdx"])
    for c in inst["comments"]:
        parts.append(
            f"\n### {c['work']} ({c['sourceRef']})\nHEBREW:\n{c['textHe'][:CAP_HE]}\nENGLISH:\n{c.get('textEn', '')[:CAP_EN]}\n"
        )
    parts.append("\n## THE DAF'S OWN GEMARA/MISHNAH TEXT\n")
    for i, h in enumerate(row["gemaraHe"]):
        parts.append(f"[{i}] {h}\n")
    parts.append("\nENGLISH:\n")
    for i, e in enumerate(row["gemaraEn"]):
        parts.append(f"[{i}] {e}\n")
    open(os.path.join(out, rid + ".md"), "w", encoding="utf-8").write("".join(parts))
json.dump(mapping, open(mapping_path, "w"), indent=1)
print(len(mapping), "files")
