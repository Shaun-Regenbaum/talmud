"""Have a model judge the blind files from blind-models.py, claim by claim.

usage (from packages/talmud):
  python3 -I scripts/bench/judge-blind.py blind_dir judge_model out.json [reasoning_effort]

The judge reads the Hebrew commentary and the daf text, then marks each summary. It is told nothing
about which model wrote which. Use a model from a lab that is not among the models being compared.
The key comes from OPENROUTER_API_KEY or packages/talmud/.dev.vars and is never printed.
"""

import concurrent.futures as cf
import json
import os
import re
import sys
import time
import urllib.request

blind_dir, model, out = sys.argv[1:4]
effort = sys.argv[4] if len(sys.argv) > 4 else "low"


def api_key() -> str:
    if os.environ.get("OPENROUTER_API_KEY"):
        return os.environ["OPENROUTER_API_KEY"]
    m = re.search(r"^OPENROUTER_API_KEY=(.+)$", open(".dev.vars").read(), re.M)
    if not m:
        sys.exit("no OPENROUTER_API_KEY")
    return m.group(1).strip()


KEY = api_key()
SYSTEM = """You are an expert reader of Talmud and its Rishonim, judging short English summaries of what named commentators say about a passage. You are given several summaries (A, B, C ...) written independently, then the commentary text they were built from (Hebrew and English), then the daf's own text. Judge each summary on its own, from the Hebrew first.

Split each summary into its factual claims. Mark each claim:
- OK: the named source's own text says it (a fair paraphrase is fine).
- WRONG_SOURCE: the point is real but credited to a source whose text does not say it (it is in the Gemara, a later daf, or another commentator).
- REVERSED: the meaning is flipped: a leniency turned into a stringency, whose view it is, a question turned into an answer, a rejected view reported as accepted.
- OVERCLAIM: names a kind of derivation (gezera shava, hekesh, kal vachomer, binyan av) or a level of law (d'oraita, d'rabbanan) the source's own words do not use, or states as settled what the source leaves open.
- FABRICATED: says something that is in none of the supplied texts.
- OTHER: any other error.
Give each non-OK claim severity "major" (would mislead a learned reader about what the commentator says) or "minor" (loose or imprecise, not misleading).

verdict per summary: "empty" if it says nothing; "major_issues" if any claim is major; "minor_issues" if there are only minor errors; else "clean".
informativeness 1 to 5: how much a learned reader gains about the passage (1 = nothing useful, 3 = some, 5 = clearly what they need). Judge this separately from accuracy.

Answer STRICT JSON:
{"summaries":[{"label":"A","verdict":"clean|minor_issues|major_issues|empty","informativeness":3,"claims":[{"claim":"<short>","label":"OK|WRONG_SOURCE|REVERSED|OVERCLAIM|FABRICATED|OTHER","severity":"none|minor|major","evidence":"<short, cite the Hebrew>"}]}]}"""

spend = 0.0


def judge(fn: str) -> dict:
    global spend
    body = {
        "model": model,
        "temperature": 0,
        "max_tokens": 9000,
        "response_format": {"type": "json_object"},
        "reasoning": {"effort": effort},
        "usage": {"include": True},
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": open(os.path.join(blind_dir, fn), encoding="utf-8").read()},
        ],
    }
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/chat/completions",
        json.dumps(body).encode(),
        {"Authorization": "Bearer " + KEY, "Content-Type": "application/json"},
    )
    err = ""
    for attempt in range(3):
        try:
            j = json.load(urllib.request.urlopen(req, timeout=900))
            spend += j.get("usage", {}).get("cost", 0)
            return {"id": fn[:-3], "judge": model, **json.loads(j["choices"][0]["message"]["content"])}
        except Exception as e:
            err = str(e)[:120]
            time.sleep(5 * (attempt + 1))
    return {"id": fn[:-3], "judge": model, "error": err, "summaries": []}


files = sorted(f for f in os.listdir(blind_dir) if f.endswith(".md"))
with cf.ThreadPoolExecutor(6) as ex:
    res = list(ex.map(judge, files))
json.dump(res, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(f"{len(res)} files, {sum(1 for r in res if r.get('error'))} errors, spend ${spend:.2f}, model {model}")
