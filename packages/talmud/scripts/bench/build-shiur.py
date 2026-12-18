"""Write the kept shiur questions to evals/bench/private/shiur.jsonl.

usage (from packages/talmud):
  python3 -I scripts/bench/build-shiur.py Chullin.76=items76.json Chullin.77=items77.json

Each argument is <Tractate.daf>=<output of extract-shiur.py>. The daf must also be built by
build-kollel.py, because the models are given that daf's Hebrew text (kollel-context.json).
The run uses `TASKS=shiur`, the same way as the Kollel questions.
"""

import json
import os
import sys

os.makedirs("evals/bench/private", exist_ok=True)
n = 0
with open("evals/bench/private/shiur.jsonl", "w", encoding="utf-8") as out:
    for arg in sys.argv[1:]:
        daf, path = arg.split("=", 1)
        kept = [x for x in json.load(open(path, encoding="utf-8"))["items"] if x["keep"]]
        for j, i in enumerate(kept):
            out.write(
                json.dumps(
                    {
                        "id": f"shiur.{daf}.{j}",
                        "task": "shiur",
                        "lang": "en",
                        "daf": daf,
                        "question": i["q"],
                        "key": i["a"],
                        "quote": i["quote"],
                        "kind": i["kind"],
                        "by": i["by"],
                        "review": "cross-checked",
                    },
                    ensure_ascii=False,
                )
                + "\n"
            )
            n += 1
print(n, "items written")
