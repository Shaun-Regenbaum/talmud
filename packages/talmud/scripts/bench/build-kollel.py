"""Build review-question items from the Kollel Iyun HaDaf pages already ingested.

usage (from packages/talmud):
  python3 -I scripts/bench/build-kollel.py /path/to/sefaria-export-folder

Reads   static/dafyomi/<Tractate>/<daf>.json    (from scripts/scrape-dafyomi.mjs --types review)
        <folder>/<Tractate>.{gem,rashi,tos}.json  Sefaria bulk-export files (Hebrew)
Writes  evals/bench/private/kollel.jsonl         one item per question, answer = the Kollel's own
        evals/bench/private/kollel-context.json  the daf text (Gemara, Rashi, Tosafot) per daf

The questions and answers are (c) Kollel Iyun HaDaf (dafyomi.co.il), so both files are git-ignored.
Each page has numbered groups; a group's sub-parts often continue the parent's sentence ("... from
the Arkuvah downwards?"). Every leaf becomes one item, with its parents' wording joined in front.
"""

import glob
import json
import os
import re
import sys

folder = sys.argv[1]
NIKUD = re.compile("[֑-ׇ]")
TAG = re.compile(r"<[^>]*>")


def flat(x):
    if isinstance(x, str):
        return [x]
    if isinstance(x, list):
        return [s for y in x for s in flat(y)]
    return []


def clean_he(s: str) -> str:
    s = TAG.sub(" ", s)
    s = NIKUD.sub("", s)
    return re.sub(r"\s+", " ", s).strip()


def amud_text(doc, daf: int, amud: str) -> str:
    idx = 2 * daf - 2 + (1 if amud == "b" else 0)
    t = doc["text"]
    if idx >= len(t):
        return ""
    return " ".join(clean_he(s) for s in flat(t[idx]) if clean_he(s))


def split_qa(body: str):
    m = re.split(r"\n?ANSWER:\s*", body, maxsplit=1)
    return (m[0].strip(), m[1].strip()) if len(m) == 2 else (body.strip(), "")


def leaves(node, stems):
    body = (node.get("body") or {}).get("en", "")
    q, a = split_qa(body) if body else ("", "")
    kids = node.get("children") or []
    if kids:
        for k in kids:
            yield from leaves(k, stems + ([q] if q else []))
    elif q and a:
        yield stems + [q], a


def join_question(parts):
    q = " ".join(parts)
    q = re.sub(r"(\s*\.\.\.\s*)+", " ", q)
    q = re.sub(r"\s+([?.,;:])", r"\1", q)
    return re.sub(r"\s+", " ", q).strip()


def clean_answer(a: str) -> str:
    a = re.sub(r"^(\.\.\.\s*)+", "", a).strip()
    return re.sub(r"\s+", " ", a)


items = []
context = {}
cache = {}
for path in sorted(glob.glob("static/dafyomi/*/*.json")):
    d = json.load(open(path, encoding="utf-8"))
    trac, daf = d["tractate"], int(d["daf"])
    base = trac.replace(" ", "")
    files = {k: f"{folder}/{base}.{k}.json" for k in ("gem", "rashi", "tos")}
    if not all(os.path.exists(f) for f in files.values()):
        continue
    for k, f in files.items():
        cache.setdefault(f, json.load(open(f, encoding="utf-8")))
    rev = None
    for am in d["amudim"].values():
        if am.get("review"):
            rev = am["review"]
            break
    if not rev:
        continue
    ctx = {}
    for amud in ("a", "b"):
        ctx[amud] = {
            "gemara": amud_text(cache[files["gem"]], daf, amud),
            "rashi": amud_text(cache[files["rashi"]], daf, amud),
            "tosafot": amud_text(cache[files["tos"]], daf, amud),
        }
    ref = f"{trac}.{daf}"
    context[ref] = ctx
    n = 0
    for g in rev["body"]["entries"]:
        gi = re.sub(r"\D", "", g.get("marker", "")) or "x"
        for parts, ans in leaves(g, []):
            q, a = join_question(parts), clean_answer(ans)
            if len(q) < 15 or len(a) < 6:
                continue
            n += 1
            items.append(
                {
                    "id": f"kollel.{base}.{daf}.{gi}.{n}",
                    "task": "kollel",
                    "lang": "en",
                    "daf": ref,
                    "question": q,
                    "key": a,
                    "review": "kollel",
                }
            )

os.makedirs("evals/bench/private", exist_ok=True)
with open("evals/bench/private/kollel.jsonl", "w", encoding="utf-8") as f:
    for it in items:
        f.write(json.dumps(it, ensure_ascii=False) + "\n")
json.dump(context, open("evals/bench/private/kollel-context.json", "w", encoding="utf-8"), ensure_ascii=False)
words = {r: sum(len(" ".join(v.values()).split()) for v in c.values()) for r, c in context.items()}
print(len(items), "questions from", len(context), "dafim; Hebrew words per daf:", words)
