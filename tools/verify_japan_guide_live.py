"""Read back the two public AV Japan guide datasets after a Pages deployment."""
import json
import os
from pathlib import Path
from time import sleep, time_ns
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

BASE = "https://wakinkao5.github.io/aurelia-voyage/jp-guide/"
FILES = ("festivals", "shopping")
MAX_BYTES = 2_000_000

def index(rows):
    if not isinstance(rows, list) or not all(isinstance(row, dict) and isinstance(row.get("id"), str) for row in rows):
        raise ValueError("invalid row structure")
    map_ = {row["id"]: row for row in rows}
    if len(map_) != len(rows):
        raise ValueError("duplicate ids")
    return map_

def check(expected, data):
    observed = index(data)
    different = sum(observed.get(k) != v for k, v in expected.items())
    return len(observed), different

def main():
    ref = os.environ.get("GITHUB_SHA", "local")[:40]
    expected = {k: index(json.loads(Path("jp-guide", k+".json").read_text(encoding="utf-8"))) for k in FILES}
    for attempt in range(1, 9):
        result = {}
        for k in FILES:
            req = Request(f"{BASE}{k}.json?av-readback={ref}-{time_ns()}", headers={"Accept":"application/json", "User-Agent":"AV static deployment verification/1.0"})
            try:
                with urlopen(req, timeout=7) as r:
                    blob = r.read(MAX_BYTES + 1)
                if len(blob) > MAX_BYTES:
                    raise ValueError("response exceeds byte cap")
                n, delta = check(expected[k], json.loads(blob))
                result[k] = {"live":n, "expected":len(expected[k]), "missingOrChanged":delta}
            except HTTPError as e:
                result[k] = {"http":e.code}
                if e.code in (401, 403, 429):
                    print(json.dumps({"attempt":attempt,"result":result}, ensure_ascii=False), flush=True)
                    raise SystemExit("Readback withheld on access denial or rate limit")
            except (OSError, URLError, ValueError, UnicodeError) as e:
                result[k] = {"error":type(e).__name__}
        ok = all(result[k].get("missingOrChanged") == 0 for k in FILES)
        print(json.dumps({"readbackConfirmed":ok,"attempt":attempt,"result":result}), flush=True)
        if ok:
            return
        if attempt < 8:
            sleep(15)
    raise SystemExit("Pages readback still unconfirmed")

if __name__ == "__main__":
    main()
