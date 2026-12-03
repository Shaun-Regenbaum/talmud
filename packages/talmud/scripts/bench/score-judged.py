"""Score blind judgments by model.

usage (from packages/talmud):
  python3 -I scripts/bench/score-judged.py mapping.json judge-a.json [judge-b.json ...]

Per judge and per arm: share of summaries with a major error, with any error, empty, mean
informativeness, claims per summary. Also how often two judges agree, and an interval for the
major-error share (a bootstrap over segments, so the same segment is never counted as independent).
"""

import collections
import json
import random
import sys

mapping = json.load(open(sys.argv[1]))
judges = {}
for p in sys.argv[2:]:
    for r in json.load(open(p)):
        judges.setdefault(r["judge"], {})[r["id"]] = {s["label"]: s for s in r.get("summaries", [])}

arms = sorted({a for m in mapping.values() for names in m.values() for a in names})


def per_arm(j):
    """arm -> list of (segment id, judged summary)"""
    out = collections.defaultdict(list)
    for rid, labels in mapping.items():
        for label, names in labels.items():
            s = judges[j].get(rid, {}).get(label)
            if s is None:
                continue
            for a in names:
                out[a].append((rid, s))
    return out


def interval(rows, pred, reps=1000, seed=3):
    by = collections.defaultdict(list)
    for rid, s in rows:
        by[rid].append(pred(s))
    keys = list(by)
    rnd = random.Random(seed)
    means = []
    for _ in range(reps):
        pick = [rnd.choice(keys) for _ in keys]
        vals = [v for k in pick for v in by[k]]
        means.append(sum(vals) / len(vals))
    means.sort()
    return means[int(reps * 0.025)], means[int(reps * 0.975)]


for j in judges:
    print(f"\n== judge {j}")
    pa = per_arm(j)
    for a in arms:
        rows = pa[a]
        n = len(rows)
        if not n:
            continue
        major = lambda s: s.get("verdict") == "major_issues"  # noqa: E731
        anyerr = lambda s: s.get("verdict") in ("major_issues", "minor_issues")  # noqa: E731
        lo, hi = interval(rows, major)
        info = [s.get("informativeness", 0) for _, s in rows if s.get("verdict") != "empty"]
        claims = sum(len(s.get("claims", [])) for _, s in rows) / n
        empty = sum(s.get("verdict") == "empty" for _, s in rows) / n
        bad = collections.Counter(c["label"] for _, s in rows for c in s.get("claims", []) if c.get("label") != "OK")
        print(
            f"{a:10s} n={n:2d}  major {sum(map(major, [s for _, s in rows])) / n:4.0%} [{lo:.0%}-{hi:.0%}]"
            f"  any {sum(map(anyerr, [s for _, s in rows])) / n:4.0%}  empty {empty:4.0%}"
            f"  info {sum(info) / max(1, len(info)):.2f}  claims/summary {claims:.1f}  {dict(bad)}"
        )

if len(judges) > 1:
    names = list(judges)
    a, b = names[0], names[1]
    same = tot = same_major = 0
    for rid, labels in mapping.items():
        for label in labels:
            x, y = judges[a].get(rid, {}).get(label), judges[b].get(rid, {}).get(label)
            if x and y:
                tot += 1
                same += x.get("verdict") == y.get("verdict")
                same_major += (x.get("verdict") == "major_issues") == (y.get("verdict") == "major_issues")
    print(f"\njudges {a} and {b}: same verdict {same}/{tot} ({same / max(1, tot):.0%}); agree on major vs not {same_major}/{tot} ({same_major / max(1, tot):.0%})")
