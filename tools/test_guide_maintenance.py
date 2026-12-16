import copy, datetime as dt, pathlib, unittest
from guide_maintenance import (execute, holidays, expiry, calendar_merge, candidates, load_json, Page, TYPES)

BASE=pathlib.Path(__file__).resolve().parent.parent
DATA={g:load_json(BASE/"jp-guide"/f"{g}.json") for g in ("knowledge","months","festivals","shopping")}
CFG=load_json(BASE/"tools"/"guide-maintenance"/"JP.json")
NOW=dt.datetime.fromisoformat("2026-12-16T04:58:00+00:00")
TODAY=NOW.date()

class Fake:
    def __init__(self,status="fetched",body=b""): self.status=status;self.body=body;self.urls=[]
    def get(self,u,old):
        self.urls.append(u)
        return {"status":self.status,"sha256":"new","httpStatus":200,"finalUrl":u,"contentType":"text/html"},self.body

def run(data=DATA,old=None,pub=None,kind="all",mode="full",reader=None,today=TODAY):
    return execute(data,CFG,old if old is not None else {},pub or {},today,NOW,kind,mode,"","",3,reader or Fake())

class GuardTests(unittest.TestCase):
    def test_exact_baseline(self):
        r,*_=run()
        self.assertEqual(r["datasetCounts"],{kind:len(DATA[kind]) for kind in CFG["minimum"]})
        self.assertTrue(all(r["datasetCounts"][k]>=n for k,n in CFG["minimum"].items()))
        self.assertEqual(r["status"],"ok")
    def test_missing_row_blocks_publication(self):
        data=copy.deepcopy(DATA);data["shopping"]=data["shopping"][:CFG["minimum"]["shopping"]-1]
        r,a,b,p=run(data)
        self.assertEqual(r["status"],"blocked");self.assertFalse(a);self.assertEqual(b[-1]["grade"],"C")
    def test_duplicate_blocks(self):
        data=copy.deepcopy(DATA);data["shopping"][1]=data["shopping"][0]
        self.assertEqual(run(data)[0]["status"],"blocked")
    def test_old_date_not_published_as_current(self):
        d={"festivals":[{"id":"old","status":"active","start":"2026-11-01","end":""},
                        {"id":"recurs","status":"recurring","start":"2025-11-01"},
                        {"id":"later","status":"announced","start":"2027-11-01"},
                        {"id":"today","status":"active","start":"2026-12-16"},
                        {"id":"deferred","status":"postponed","start":"2026-11-01"}],"shopping":[]}
        self.assertEqual(list(expiry(d,TODAY)),["old"])
    def test_daily_does_not_fetch(self):
        f=Fake();run(kind="expiry",reader=f)
        self.assertFalse(f.urls)
    def test_future_rule_kept_on_conflict_and_failure(self):
        src=DATA["knowledge"][0]["sourceUrl"]; row={**DATA["knowledge"][0],"effective":"2027-04-01"}
        b=candidates("knowledge",row,src,{"sha256":"before"},{"status":"fetched","sha256":"after"},b"")
        c=candidates("knowledge",row,src,{"sha256":"before"},{"status":"unverified"},b"")
        self.assertEqual([b[0]["grade"],c[0]["grade"]],["B","B"])
        self.assertEqual(row["effective"],"2027-04-01")
    def test_incremental_does_not_repeat_recent_sources(self):
        cp={}; first=Fake();run(old=cp,reader=first)
        second=Fake();run(old=cp,reader=second,mode="incremental")
        self.assertFalse(set(first.urls)&set(second.urls))
    def test_report_and_rollback_replay_identical(self):
        later=dt.date(2028,1,1)
        _,a,_,state=run(kind="expiry",today=later)
        self.assertTrue(a)
        self.assertFalse(run(kind="expiry",pub=state,today=later)[1])
        self.assertEqual(a,run(kind="expiry",today=later)[1])
    def test_failed_source_retains_previous_hash(self):
        cp={}; f=Fake();run(old=cp,reader=f)
        for x in cp.values(): x["sha256"]="last-known"
        failure=Fake("unverified")
        run(old=cp,reader=failure)
        for u in set(f.urls)&set(failure.urls): self.assertEqual(cp[u]["sha256"],"last-known")
    def test_parse_and_quarantine_calendar(self):
        raw="国民の祝日・休日月日,国民の祝日・休日名称\n"+"".join(f"2026/1/{i},休日\n" for i in range(1,18))
        parsed=holidays(raw.encode("cp932"),TODAY)
        self.assertEqual(len(parsed),17)
        with self.assertRaises(ValueError): calendar_merge(parsed,parsed[1:],TODAY)
        with self.assertRaises(ValueError): holidays(("oops\n"+raw).encode(),TODAY)
    def test_structured_events_never_auto_publish(self):
        page=b'<script type="application/ld+json">{"@type":"Event","name":"New Festival","startDate":"2027-02-15"}</script>'
        self.assertEqual(Page(page).events[0]["name"],"New Festival")
        row=DATA["festivals"][0]
        r=candidates("festivals",row,row["sourceUrl"],{},{"status":"fetched","contentType":"text/html"},page)
        self.assertEqual(r[0]["reason"],"new-event-needs-identity-review")
        self.assertEqual(r[0]["grade"],"B")

if __name__=="__main__": unittest.main()
