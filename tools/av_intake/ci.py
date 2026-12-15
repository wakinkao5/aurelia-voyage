"""CI inputs are data, never evaluated as shell or options."""
import os,sys
from pathlib import Path
from .engine import cli
tmp=Path(os.environ["RUNNER_TEMP"])
event=os.environ.get("GITHUB_EVENT_NAME","")
if event not in ("push","workflow_dispatch"):
    raise SystemExit("unrecognized event")
default=event=="push"
pairs={"country":("INPUT_COUNTRY","JP"),"prefecture":("INPUT_PREFECTURE",""),"city":("INPUT_CITY","osaka"),
       "category":("INPUT_CATEGORY",""),"sources":("INPUT_SOURCES","government" if default else "osm"),
       "limit":("INPUT_LIMIT","20" if default else "500"),"batch-size":("INPUT_BATCH","75")}
for key,(name,d) in pairs.items():
    value=d if default else os.environ.get(name) or d
    if value:sys.argv.append("--"+key+"="+value)
sys.argv.extend(["--out="+str(tmp/"av21-data"),"--reference="+str(tmp/"av-existing.jsonl"),"--budget=120"])
if default:sys.argv.append("--refresh") # real push acceptance, not merely cache replay
raise SystemExit(cli())
