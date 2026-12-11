"""Transcribe a shiur recording with a model that accepts audio, through the model gateway.

usage (from packages/talmud):
  python3 -I scripts/bench/transcribe-shiur.py <audio file> <out.txt>

The audio is made mono and small, cut into 10-minute pieces, each piece is transcribed, and the
pieces are joined in order. Set TRANSCRIBE_MODEL to change the model (default qwen/qwen3.8-omni-flash,
about 2 cents an hour of audio; google/gemini-4-hydrogen with TRANSCRIBE_REASONING='{"effort":"low"}'
was about 40 cents an hour and wrote Hebrew quotations more cleanly). Needs ffmpeg.
The key comes from OPENROUTER_API_KEY or packages/talmud/.dev.vars and is never printed.

Recordings and transcripts belong to their authors: keep them under evals/bench/private/ (git-ignored).
"""

import base64
import concurrent.futures as cf
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request

audio, out = sys.argv[1:3]
model = os.environ.get("TRANSCRIBE_MODEL", "qwen/qwen3.8-omni-flash")
reasoning = os.environ.get("TRANSCRIBE_REASONING")


def api_key() -> str:
    if os.environ.get("OPENROUTER_API_KEY"):
        return os.environ["OPENROUTER_API_KEY"]
    m = re.search(r"^OPENROUTER_API_KEY=(.+)$", open(".dev.vars").read(), re.M)
    if not m:
        sys.exit("no OPENROUTER_API_KEY")
    return m.group(1).strip()


KEY = api_key()
GLOSSARY = (
    "Rashi, Tosfos, Rambam, Ritva, Gemara, Mishnah, Beraisa, Amora, Tanna, Rav Yehudah, Rav Ashi, "
    "Rav Papa, Ula, Shmuel, Rebbi Yochanan, Resh Lakish"
)
PROMPT = (
    "Transcribe this Talmud shiur exactly as spoken, in order, with no summary and no commentary. "
    "The speaker uses English with Hebrew and Aramaic terms and quotations. Write the English in English "
    "letters, and write Hebrew and Aramaic quotations in Hebrew letters. Spell names and terms the usual "
    f"way, for example: {GLOSSARY}. Start a new paragraph at each change of topic. Output only the transcript."
)


def transcribe(path: str) -> tuple[str, float]:
    b64 = base64.b64encode(open(path, "rb").read()).decode()
    body = {
        "model": model,
        "temperature": 0,
        "max_tokens": 16000,
        "usage": {"include": True},
        **({"reasoning": json.loads(reasoning)} if reasoning else {}),
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": PROMPT},
                    {"type": "input_audio", "input_audio": {"data": b64, "format": "mp3"}},
                ],
            }
        ],
    }
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/chat/completions",
        json.dumps(body).encode(),
        {"Authorization": "Bearer " + KEY, "Content-Type": "application/json"},
    )
    for attempt in range(3):
        try:
            j = json.load(urllib.request.urlopen(req, timeout=900))
            return j["choices"][0]["message"]["content"] or "", j.get("usage", {}).get("cost", 0)
        except Exception:
            time.sleep(5 * (attempt + 1))
    return "", 0.0


with tempfile.TemporaryDirectory() as tmp:
    small = f"{tmp}/small.mp3"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", audio, "-ac", "1", "-ar", "16000", "-b:a", "32k", small], check=True)
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", small, "-f", "segment", "-segment_time", "600", "-c", "copy", f"{tmp}/p%02d.mp3"],
        check=True,
    )
    pieces = sorted(p for p in os.listdir(tmp) if p.startswith("p"))
    with cf.ThreadPoolExecutor(4) as ex:
        results = list(ex.map(lambda p: transcribe(f"{tmp}/{p}"), pieces))

missing = [i for i, (t, _) in enumerate(results) if not t.strip()]
open(out, "w", encoding="utf-8").write("\n\n".join(t for t, _ in results))
print(f"{len(pieces)} pieces, {sum(len(t.split()) for t, _ in results)} words, ${sum(c for _, c in results):.3f}, model {model}")
if missing:
    print("pieces with no text (retry the file):", missing)
