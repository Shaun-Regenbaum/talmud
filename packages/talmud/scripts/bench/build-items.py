"""Build the benchmark items from checked-in seeds. Deterministic (fixed seed).

usage (from packages/talmud): python3 -I scripts/bench/build-items.py

Reads:  evals/attribution/cases.json          source text per segment
        evals/bench/seed/clean-claims.json    claims from summaries judged clean, quote found in source
Writes: evals/bench/items/planted.jsonl       supported / planted-error claims
        evals/bench/items/rules.jsonl         which interpretive rule a passage uses
        evals/bench/items/abbrev.jsonl        abbreviation expansion

Every item has a `review` field:
  code           the key follows from how the item was built (a planted error, a literal marker in the text)
  sample-check   built by code, but a person should spot-check a sample
  needs-review   the key rests on judgment; a person must confirm before the item counts
"""

import json
import random
import re

rnd = random.Random(7)
cases = {c["id"]: c for c in json.load(open("evals/attribution/cases.json"))}
claims = json.load(open("evals/bench/seed/clean-claims.json"))

NIKUD = re.compile("[֑-ׇ]")


def norm(s: str) -> str:
    s = re.sub(r"<[^>]*>", " ", s)
    s = NIKUD.sub("", s)
    s = re.sub(r"[^א-ת0-9a-zA-Z ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def strip(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]*>", " ", s)).strip()


def sources_for(case):
    """name -> Hebrew text (one entry per commentary work) plus Gemara."""
    by = {}
    for c in case["comments"]:
        by.setdefault(c["work"], []).append(strip(c["textHe"]))
    out = {w: " ".join(t) for w, t in by.items()}
    out["Gemara"] = " ".join(strip(g) for g in case["gemaraHe"])
    return out


def has(quote: str, text: str) -> bool:
    return f" {norm(quote)} " in f" {norm(text)} "


def cut(text: str, n: int) -> str:
    return text if len(text) <= n else text[:n] + " ..."


def passage(src: dict, limit_each=2200):
    return [{"name": k, "he": cut(v, limit_each)} for k, v in src.items()]


FLIPS = [
    (r"\blenien(?:t|cy)\b", "stringent"), (r"\bstringen(?:t|cy)\b", "lenient"),
    (r"\bpermitted\b", "forbidden"), (r"\bforbidden\b", "permitted"),
    (r"\bexempt\b", "liable"), (r"\bliable\b", "exempt"),
    (r"\bvalid\b", "invalid"), (r"\binvalid\b", "valid"),
    (r"\brejects\b", "accepts"), (r"\baccepts\b", "rejects"),
    (r"\bagrees\b", "disagrees"), (r"\bdisagrees\b", "agrees"),
]
TERMS = [
    ("gezera shava", r"גזירה שוה|גזרה שוה|גז\"ש|גמר"),
    ("hekesh", r"היקש|הקש|מקיש|הקישו"),
    ("kal vachomer", r"קל וחומר|ק\"ו"),
    ("binyan av", r"בנין אב|בניין אב"),
]

planted = []
sources_out = {}
for i, cl in enumerate(claims):
    case = cases.get(cl["segId"])
    if not case:
        continue
    src = sources_for(case)
    name = cl["source"]
    if name not in src:
        # alias like "Tosafot" vs "Tosafot HaRosh": skip rather than guess
        continue
    sources_out[cl["segId"]] = passage(src)
    base = {"task": "planted", "lang": "en", "seg": cl["segId"]}
    planted.append({**base, "id": f"planted.{i}.true", "claim": {"source": name, "sentence": cl["sentence"]},
                    "key": True, "kind": "supported", "review": "sample-check"})
    # 1. credit the same sentence to ANOTHER commentary (never the Gemara: it may state the same
    #    idea) whose text shares under a quarter of the quote's words. The named commentator is swapped too.
    qw = set(norm(cl["quote"]).split())
    def overlap(t):
        tw = set(norm(t).split())
        return len(qw & tw) / max(1, len(qw))
    others = [k for k, v in src.items() if k not in (name, "Gemara") and overlap(v) < 0.25]
    if others and cl["sentence"].startswith(name):
        pick = rnd.choice(others)
        planted.append({**base, "id": f"planted.{i}.swap",
                        "claim": {"source": pick, "sentence": pick + cl["sentence"][len(name):]},
                        "key": False, "kind": "wrong-source", "review": "code"})
    # 2. flip a direction word
    skip_flip = re.search(r"\b(not|no|never|neither|nor|but|unlike|without|also|even)\b", cl["sentence"], re.I)
    for pat, rep in ([] if skip_flip else FLIPS):
        if re.search(pat, cl["sentence"], re.I):
            flipped = re.sub(pat, rep, cl["sentence"], count=1, flags=re.I)
            planted.append({**base, "id": f"planted.{i}.flip", "claim": {"source": name, "sentence": flipped},
                            "key": False, "kind": "reversed", "review": "sample-check"})
            break
    # 3. swap a named rule for another the source never uses
    for label, pat in TERMS:
        if re.search(label.replace(" ", r"\s+"), cl["sentence"], re.I) and re.search(pat, norm(src[name])):
            wrong = [(l, p) for l, p in TERMS if l != label and not re.search(p, norm(src[name]))]
            if wrong:
                l2 = rnd.choice(wrong)[0]
                new = re.sub(label.replace(" ", r"\s+"), l2, cl["sentence"], count=1, flags=re.I)
                planted.append({**base, "id": f"planted.{i}.term", "claim": {"source": name, "sentence": new},
                                "key": False, "kind": "wrong-rule", "review": "code"})
            break

# ---- rule recognition: passages that name a rule in their own words -------------
RULES = {
    "gezera-shava": r"גזירה שוה|גזרה שוה|גזירות שוות|גז\"ש",
    "hekesh": r"היקש|הקישו|מקיש\b|מקישי\b|הקישא",
    "kal-vachomer": r"קל וחומר|קו\"ח|ק\"ו",
    "binyan-av": r"בנין אב|בניין אב",
    "ribui-miut": r"ריבוי|רבוי|לרבות|מיעוט|למעוטי|לאפוקי",
    "gezerat-hakatuv": r"גזירת הכתוב|גזרת הכתוב",
}
rules = []
cands = json.load(open("evals/bench/seed/rule-candidates.json"))
ALL = "|".join(f"(?:{p})" for p in RULES.values())
for c in cands:
    t = c["he"]
    # Bavli text only: no modern introductions, no Yerushalmi (its Aramaic and rule names differ)
    if c["ref"].startswith(("Introduction", "Jerusalem", "Mevo", "Tractate")):
        continue
    # the named rule must stand as its own word(s), not inside a longer word
    m = re.search(r"(?<![א-ת])" + re.escape(c["query"]) + r"(?![א-ת])", t)
    if not m:
        continue
    lo, hi = max(0, m.start() - 260), min(len(t), m.end() + 260)
    window = t[lo:hi]
    # a window naming two different rules (a list of rules) proves nothing
    if len({r for r, p in RULES.items() if re.search(p, window)}) != 1:
        continue
    rules.append({"seg": c["ref"], "from": "Gemara", "rule": c["rule"], "text": window, "matched": m.group(0)})

HOLD = set()
rule_items = []
for j, r in enumerate(rules):
    rule_items.append({"id": f"rules.{j}.marked", "task": "rules", "lang": "en", "tier": "marked",
                       "seg": r["seg"], "from": r["from"], "text": r["text"], "key": r["rule"], "review": "sample-check"})
    masked = r["text"].replace(r["matched"], "___")
    rule_items.append({"id": f"rules.{j}.masked", "task": "rules", "lang": "en", "tier": "masked",
                       "seg": r["seg"], "from": r["from"], "text": masked, "key": r["rule"], "review": "needs-review"})
    REVIEWED_OUT = {"rules.106.masked", "rules.111.masked", "rules.112.masked", "rules.21.masked", "rules.34.masked",
                "rules.35.masked", "rules.36.masked", "rules.37.masked", "rules.50.masked", "rules.51.masked",
                "rules.85.masked", "rules.86.masked"}
    if rule_items[-1]["id"] in REVIEWED_OUT:
        rule_items[-1].update(review="reviewers-dropped", hold=True)
    # a blank that fits two rules ("אין ___ למחצה" fits gezera shava and hekesh) waits for a rabbi
    if "למחצה" in masked or "___ למה לי" in masked:
        rule_items[-1].update(review="disputed", hold=True)

# ---- abbreviations (hand-written; every key is a standard expansion) ------------
ABBR = [
    ("ק\"ו", ["קל וחומר"]), ("גז\"ש", ["גזירה שוה", "גזירה שווה", "גזרה שוה", "גזרה שווה"]),
    ("ת\"ש", ["תא שמע"]), ("ש\"מ", ["שמע מינה"]), ("מ\"ט", ["מאי טעמא"]), ("ה\"ק", ["הכי קאמר", "הכי קתני"]),
    ("ה\"ג", ["הכי גרסינן"]), ("ס\"ד", ["סלקא דעתך"]), ("מנ\"ל", ["מנא ליה", "מנא לן", "מנא לי"]),
    ("ה\"נ", ["הכי נמי", "הכא נמי"]), ("א\"נ", ["אי נמי"]), ("אע\"ג", ["אף על גב"]), ("אע\"פ", ["אף על פי"]),
    ("מ\"מ", ["מכל מקום"]), ("ת\"ק", ["תנא קמא"]), ("ב\"ש", ["בית שמאי"]),
    ("ב\"ה", ["בית הלל"]), ("ר\"ל", ["ריש לקיש", "רוצה לומר"]),
    ("ריב\"ל", ["רבי יהושע בן לוי"]), ("רשב\"ג", ["רבן שמעון בן גמליאל"]),
    ("רשב\"י", ["רבי שמעון בר יוחאי", "רבי שמעון בן יוחאי", "רבי שמעון בן יוחי"]), ("ר\"מ", ["רבי מאיר"]), ("ר\"ע", ["רבי עקיבא"]),
    ("ר\"ג", ["רבן גמליאל"]), ("ב\"ק", ["בבא קמא"]), ("ב\"מ", ["בבא מציעא"]), ("ב\"ב", ["בבא בתרא"]),
    ("ע\"ז", ["עבודה זרה"]), ("ד\"א", ["דבר אחר", "ארבע אמות", "דרך ארץ"]), ("ה\"ה", ["הוא הדין"]),
    ("מ\"ש", ["מאי שנא", "מה שנא", "מה שכתב", "מה שכתוב", "מוצאי שבת", "מעשר שני"]), ("ל\"ש", ["לא שנא", "לא שנו"]),
    ("חז\"ל", ["חכמינו זכרונם לברכה", "חכמינו זכרם לברכה", "חכמים זכרונם לברכה"]),
    ("ע\"ש", ["על שם", "עיין שם", "ערב שבת"]), ("בד\"א", ["במה דברים אמורים"]), ("ה\"ד", ["היכי דמי"]),
]
abbr_items = [{"id": f"abbrev.{k}", "task": "abbrev", "lang": "en", "abbr": a, "key": keys, "review": "needs-review"}
              for k, (a, keys) in enumerate(ABBR)]

for it in planted:
    if it["id"] == "planted.123.swap":  # reviewers: Rashi does say it, so the claim is supported
        it.update(review="reviewers-dropped", hold=True)
json.dump(sources_out, open("evals/bench/sources.json", "w"), ensure_ascii=False)
for name, items in (("planted", planted), ("rules", rule_items), ("abbrev", abbr_items)):
    with open(f"evals/bench/items/{name}.jsonl", "w") as f:
        for it in items:
            f.write(json.dumps(it, ensure_ascii=False) + "\n")
    kinds = {}
    for it in items:
        k = it.get("kind") or it.get("tier") or "-"
        kinds[k] = kinds.get(k, 0) + 1
    print(name, len(items), kinds)
