"""Collect Bavli passages that name an interpretive rule, from Sefaria search + text API.

usage (from packages/talmud): python3 -I scripts/bench/collect-rules.py
Writes evals/bench/seed/rule-candidates.json. Read-only against Sefaria. Gemara passages only
(refs with ' on ' are commentary and are skipped).
"""
import json, re, time, urllib.request, urllib.parse

QUERIES = {
    "gezera-shava": ["גזירה שוה"],
    "hekesh": ["היקש", "מקיש", "הקישו"],
    "kal-vachomer": ["קל וחומר"],
    "binyan-av": ["בנין אב"],
    "ribui-miut": ["ריבוי", "מיעוט"],
    "gezerat-hakatuv": ["גזירת הכתוב"],
}
PER_RULE = 45
NIKUD = re.compile("[֑-ׇ]")


def post(q):
    body = json.dumps({"query": q, "type": "text", "size": 100, "filters": ["Talmud"],
                       "filter_fields": ["path"], "source_proj": True}).encode()
    req = urllib.request.Request("https://www.sefaria.org/api/search-wrapper", body,
                                 {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=40))


def text_of(ref):
    url = "https://www.sefaria.org/api/texts/" + urllib.parse.quote(ref) + "?context=0&commentary=0&pad=0&wrapLinks=0"
    d = json.load(urllib.request.urlopen(url, timeout=40))
    he = d.get("he")
    if isinstance(he, list):
        he = " ".join(x for x in he if isinstance(x, str))
    return re.sub(r"\s+", " ", re.sub(r"<[^>]*>", " ", he or "")).strip(), d.get("heVersionTitle")


out, seen = [], set()
for rule, qs in QUERIES.items():
    n = 0
    for q in qs:
        hits = post(q).get("hits", {}).get("hits", [])
        for h in hits:
            ref = h["_source"].get("ref", "")
            if " on " in ref or ref in seen or n >= PER_RULE:
                continue
            seen.add(ref)
            try:
                he, ver = text_of(ref)
            except Exception as e:
                continue
            plain = NIKUD.sub("", he)
            m = re.search(re.escape(q), plain)
            if not m:
                continue
            out.append({"rule": rule, "ref": ref, "query": q, "he": plain, "version": ver})
            n += 1
            time.sleep(0.15)
    print(rule, n)
json.dump(out, open("evals/bench/seed/rule-candidates.json", "w"), ensure_ascii=False, indent=1)
print(len(out))
