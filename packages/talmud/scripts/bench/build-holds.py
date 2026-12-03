"""Build the "who holds which view" items from the Beit Yosef benchmark.

usage (from packages/talmud):
  python3 -I scripts/bench/build-holds.py /path/to/NLP_Benchs_for_LLM

Source: github.com/Avraham2048/NLP_Benchs_for_LLM (Vizel and Guez, academic project; no licence
file). Each single-debate item is a Tur plus Beit Yosef passage (sep_origins) and the researchers'
answer (sep_reco_gt): a question, then the views, each with lines "chain: quote" where the
chain names who is cited ("בית יוסף>>ר"ן>>ראב"ד").

We turn that into a placement test a program can mark: given the passage, the list of views, and
the list of authorities, say which view each authority holds. The authority is the LAST name in a
chain. An authority listed under two different views is left out as ambiguous.

The items are written to evals/bench/private/ (git-ignored): the text belongs to its authors.
"""

import json
import os
import random
import re
import sys

src = sys.argv[1]
rnd = random.Random(11)
items = []


def clean(s: str) -> str:
    return re.sub(r"\s+", " ", s.replace("‏", "").replace("‎", "")).strip()


for fn in sorted(os.listdir(f"{src}/sep_reco_gt")):
    gt = open(f"{src}/sep_reco_gt/{fn}", encoding="utf-8").read()
    org_path = f"{src}/sep_origins/{fn}"
    if not os.path.exists(org_path):
        continue
    origin = open(org_path, encoding="utf-8").read().strip()
    lines = [l.rstrip() for l in gt.splitlines() if l.strip()]
    title = ""
    views = []  # [ [heading, [authorities...]] ]
    for l in lines:
        if l.startswith("##"):
            views.append([clean(l.lstrip("#").rstrip(":")), []])
        elif l.startswith("#"):
            title = clean(l.lstrip("#"))
        elif views:
            body = l.lstrip("-").strip()
            chain = body.split(":", 1)[0]
            parts = [clean(p) for p in chain.split(">>")]
            if not parts or not parts[-1]:
                continue
            # a line with no colon is a bare quotation: skip it
            if ":" not in body:
                continue
            views[-1][1].append(parts[-1])
    views = [[h, list(dict.fromkeys(a))] for h, a in views if h]
    if len(views) < 2:
        continue
    seen = {}
    for vi, (_, auths) in enumerate(views):
        for a in auths:
            seen.setdefault(a, set()).add(vi)
    key = {a: sorted(v)[0] for a, v in seen.items() if len(v) == 1}
    if len(key) < 2:
        continue
    order = list(range(len(views)))
    rnd.shuffle(order)  # the position of a view in the list must not give the answer
    items.append(
        {
            "id": f"holds.{len(items)}",
            "task": "holds",
            "lang": "he",
            "file": fn,
            "title": title,
            "text": origin,
            "views": [views[i][0] for i in order],
            "key": {a: order.index(v) for a, v in key.items()},
            "review": "authors",
        }
    )

os.makedirs("evals/bench/private", exist_ok=True)
with open("evals/bench/private/holds.jsonl", "w", encoding="utf-8") as f:
    for it in items:
        f.write(json.dumps(it, ensure_ascii=False) + "\n")
print(len(items), "items;", sum(len(i["key"]) for i in items), "placements")
