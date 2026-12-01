"""Build an importable book from a privately delivered draft JSON."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
from uuid import UUID, uuid4

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("draft", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--request-id", type=UUID)
parser.add_argument("--revision", type=int, default=1)
args = parser.parse_args()

draft = json.loads(args.draft.read_text(encoding="utf-8"))
title = draft.get("title")
days = draft.get("days")
if not isinstance(title, str) or not title.strip():
    parser.error("title is required")
if not isinstance(days, list) or not 1 <= len(days) <= 366:
    parser.error("days must have between 1 and 366 entries")
for day in days:
    if not isinstance(day, dict) or not isinstance(day.get("stops"), list) or len(day["stops"]) > 100:
        parser.error("each day must have a stops array of at most 100 entries")
    if any(not isinstance(stop, dict) or not isinstance(stop.get("name"), str)
           or not stop["name"].strip() for stop in day["stops"]):
        parser.error("each stop must have a name")
if not 1 <= args.revision < 2**53 - 1:
    parser.error("revision is out of range")


book = {
    "id": str(uuid4()), "title": title.strip(), "revision": args.revision,
    "updated": datetime.now(timezone.utc).isoformat(),
    "requestId": str(args.request_id) if args.request_id else "",
    "original": days, "working": days, "final": None, "request": {}, "notes": "",
}
with args.output.open("x", encoding="utf-8") as output:
    json.dump({"kind": "aurelia-trip", "schema": 1, "book": book},
              output, ensure_ascii=False, indent=2)
