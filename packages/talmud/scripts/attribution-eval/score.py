"""Score blind judgments by variant.

usage: python3 -I score.py blind-map.json eval-ids.json control-ids.json orig0.json,orig1.json,... result0.json [result1.json ...]
(orig* = the first-round judgments of the 60 cached summaries, used only for the weighting)

Reports, per variant: summaries judged, share with a major error, share with any
error, claims per summary, error claims by type, empty rate, mean informativeness.
The flagged rows were picked BECAUSE the original summary had errors, so the
"flagged" numbers overstate how bad the baseline is. The "weighted" line puts the
flagged and control rows back in the proportions of the random 60-row sample.
"""

import collections
import json
import sys

map_path, eval_path, control_path, orig_paths, *res_paths = sys.argv[1:]
orig = {}
for p in orig_paths.split(","):
    for r in json.load(open(p)):
        orig[r["id"]] = r["verdict"]
mapping = json.load(open(map_path))
flagged = set(json.load(open(eval_path)))
controls = set(json.load(open(control_path)))
results = []
for p in res_paths:
    results += json.load(open(p))

VARIANTS = ["baseline", "prompt-only", "quotes", "verify"]


def stats(rows):
    n = len(rows)
    if n == 0:
        return None
    maj = sum(r["verdict"] == "major_issues" for r in rows)
    anyerr = sum(r["verdict"] in ("major_issues", "minor_issues") for r in rows)
    empty = sum(r["verdict"] == "empty" for r in rows)
    claims = sum(len(r["claims"]) for r in rows)
    bad = collections.Counter(c["label"] for r in rows for c in r["claims"] if c["label"] != "OK")
    info = [r["informativeness"] for r in rows if r["verdict"] != "empty" and "informativeness" in r]
    return dict(
        n=n,
        major=maj / n,
        any=anyerr / n,
        empty=empty / n,
        claims=claims / n,
        bad_claims=dict(bad),
        info=sum(info) / len(info) if info else None,
    )


by_variant = {v: {"flagged": [], "control": []} for v in VARIANTS}
for r in results:
    names = mapping[r["id"]][r["label"]]
    group = "flagged" if r["id"] in flagged else "control"
    for v in names:
        by_variant[v][group].append(r)

for v in VARIANTS:
    for g in ("flagged", "control"):
        s = stats(by_variant[v][g])
        if s:
            print(
                f"{v:12s} {g:8s} n={s['n']:2d} major={s['major']:.0%} any={s['any']:.0%} "
                f"empty={s['empty']:.0%} claims/summary={s['claims']:.1f} "
                f"info={s['info'] and round(s['info'], 2)} bad={s['bad_claims']}"
            )

# Weighted back to the random 60-row sample. Strata come from the ORIGINAL
# verdict of each cached summary: major (17, all re-run), minor (22, 12 re-run),
# clean (21, all re-run). Each re-run row stands for 17/17, 22/12 or 21/21 rows.
STRATUM_WEIGHT = {"major_issues": 17 / 17, "minor_issues": 22 / 12, "clean": 21 / 21}
print("\nweighted to the random 60-row sample (major / any error / empty):")
for v in VARIANTS:
    rows = [r for g in ("flagged", "control") for r in by_variant[v][g] if r["id"] in orig]
    if not rows:
        continue
    w = {r["id"]: STRATUM_WEIGHT[orig[r["id"]]] for r in rows}
    tot = sum(w.values())
    maj = sum(w[r["id"]] for r in rows if r["verdict"] == "major_issues")
    anyerr = sum(w[r["id"]] for r in rows if r["verdict"] in ("major_issues", "minor_issues"))
    empty = sum(w[r["id"]] for r in rows if r["verdict"] == "empty")
    print(f"  {v:12s} major={maj / tot:.0%}  any={anyerr / tot:.0%}  empty={empty / tot:.0%}")

k = [r for r in results if r["id"] == "Kiddushin.2a.seg0"]
print("\nreported case (Kiddushin 2a seg 0):")
for r in k:
    print(" ", mapping[r["id"]][r["label"]], r["verdict"], [c["claim"][:80] for c in r["claims"] if c["label"] != "OK"])
