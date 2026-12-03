"""Turn a shiur transcript into question and answer items, with two models checking each other.

usage (from packages/talmud):
  python3 -I scripts/bench/extract-shiur.py <transcript.txt> <out.json>

Two models (EXTRACT_MODELS, default "openai/gpt-5.6-sol,google/gemini-4-carbon") each write items from
the transcript. Every item carries a quote that must appear word for word in the transcript; code checks
that. Then each model judges the OTHER model's items. An item is kept when its quote is real, and the
other model says the answer is supported, the question stands alone, and there is one clear answer.

The key is what the speaker says, not what is true. A model may answer well and differently, so these
items are a hard tier to compare models against each other, not an absolute score.
The key comes from OPENROUTER_API_KEY or packages/talmud/.dev.vars and is never printed.
"""

import concurrent.futures as cf
import json
import os
import re
import sys
import time
import urllib.request

tx_path, out = sys.argv[1:3]
A, B = os.environ.get("EXTRACT_MODELS", "openai/gpt-5.6-sol,google/gemini-4-carbon").split(",")


def api_key() -> str:
    if os.environ.get("OPENROUTER_API_KEY"):
        return os.environ["OPENROUTER_API_KEY"]
    m = re.search(r"^OPENROUTER_API_KEY=(.+)$", open(".dev.vars").read(), re.M)
    if not m:
        sys.exit("no OPENROUTER_API_KEY")
    return m.group(1).strip()


KEY = api_key()
tx = open(tx_path, encoding="utf-8").read()
spend = {A: 0.0, B: 0.0}


def chat(model: str, system: str, user: str, max_tokens: int = 9000) -> dict:
    body = {
        "model": model,
        "temperature": 0,
        "max_tokens": max_tokens,
        "response_format": {"type": "json_object"},
        "reasoning": {"effort": "low"},
        "usage": {"include": True},
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
    }
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/chat/completions",
        json.dumps(body).encode(),
        {"Authorization": "Bearer " + KEY, "Content-Type": "application/json"},
    )
    err = ""
    for attempt in range(3):
        try:
            j = json.load(urllib.request.urlopen(req, timeout=600))
            spend[model] += j.get("usage", {}).get("cost", 0)
            return json.loads(j["choices"][0]["message"]["content"])
        except Exception as e:
            err = str(e)[:100]
            time.sleep(5 * (attempt + 1))
    return {"error": err}


EXTRACT = """You are building a test from the transcript of a Talmud shiur. Write 12 to 20 question and answer items. Each tests one point the speaker really makes about the daf: what a passage says, why a sage holds a view, how two cases differ, who holds what and why.
Rules:
- The answer is what the speaker says. Do not add your own knowledge, and do not correct the speaker.
- Each item has a quote: 10 to 40 words copied exactly from the transcript that support the answer.
- The question must make sense to someone who has the daf open but did not hear the shiur. Never write "the speaker" or "the shiur". Name the sages and the case.
- Skip jokes, personal stories, announcements, and points that need a picture or an earlier shiur.
- kind is one of: reading, reason, distinction, dispute.
Answer STRICT JSON: {"items":[{"q":"...","a":"...","quote":"...","kind":"..."}]}"""

VERIFY = """You check test items written from the transcript of a Talmud shiur. For each item, decide from the transcript alone:
- supported: true only if the transcript says what the answer says (the speaker's view, not your own).
- stands_alone: true only if someone with the daf open, who did not hear the shiur, could understand the question and would know what is being asked.
- one_answer: true only if the transcript gives one clear answer, not several or a vague one.
Answer STRICT JSON: {"verdicts":[{"i":<item number>,"supported":true|false,"stands_alone":true|false,"one_answer":true|false}]}"""


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", s.lower())).strip()


ntx = " " + norm(tx) + " "

with cf.ThreadPoolExecutor(2) as ex:
    fa, fb = ex.submit(chat, A, EXTRACT, tx), ex.submit(chat, B, EXTRACT, tx)
    ra, rb = fa.result(), fb.result()

items = []
for who, r in ((A, ra), (B, rb)):
    for it in r.get("items") or []:
        if all(k in it for k in ("q", "a", "quote")):
            it["by"] = who
            it["quote_real"] = (" " + norm(it["quote"]) + " ") in ntx
            items.append(it)


def verify(judge: str, written_by: str) -> None:
    lst = [it for it in items if it["by"] == written_by]
    num = "\n".join(f"{n}. Q: {it['q']}\n   A: {it['a']}\n   Quote: {it['quote']}" for n, it in enumerate(lst))
    r = chat(judge, VERIFY, f"TRANSCRIPT:\n{tx}\n\nITEMS:\n{num}")
    for v in r.get("verdicts") or []:
        try:
            lst[int(v["i"])]["check"] = v
        except Exception:
            pass


with cf.ThreadPoolExecutor(2) as ex:
    list(ex.map(lambda a: verify(*a), [(B, A), (A, B)]))

for it in items:
    c = it.get("check") or {}
    it["keep"] = bool(it["quote_real"] and c.get("supported") and c.get("stands_alone") and c.get("one_answer"))
json.dump({"transcript": tx_path, "spend": spend, "items": items}, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
for who in (A, B):
    mine = [i for i in items if i["by"] == who]
    print(who, "wrote", len(mine), "| quote real", sum(i["quote_real"] for i in mine), "| kept", sum(i["keep"] for i in mine))
print("spend", {k: round(v, 3) for k, v in spend.items()})
