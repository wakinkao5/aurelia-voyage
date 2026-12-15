"""Association opt-in registry. Only spot master, never visitor survey responses."""
import csv,io
from .government import decode,csv_good,category,num,clean
URL="https://raw.githubusercontent.com/code4fukui/fukui-kanko-survey/master/spot.csv"
SCOPE="https://www.fuku-e.com/FTAS"
TERMS="https://kanko-dx.go.jp/wp-content/uploads/2022/11/e8f9fecfa8e17a0014058603fc75cc2c.pdf#page=25"
def records(net,region,limit):
    if region.get("code")!="18":return
    raw=net.get(URL,"assoc-fukui-spot",accept="text/plain, text/csv, */*;q=0.1",validator=csv_good)
    count=0
    for r in csv.DictReader(io.StringIO(decode(raw))):
        title=clean(r.get("施設名称"))
        address=clean(r.get("住所"))
        if not title or region.get("official_name","福井市") not in (address or ""):continue
        root,child=clean(r.get("親番号")),clean(r.get("子番号"))
        if not root or not child:continue
        yield dict(source="association",source_id=f"fukui-ftas/{root}/{child}",source_url=SCOPE,
                   rights=dict(provider="福井縣觀光聯盟",license="CC BY（授權說明未標示版本）",license_url=TERMS,
                               attribution_url=SCOPE,partition="association-ccby-version-unspecified"),name_ja=title,
                   address=address,lat=num(r.get("緯度")),lon=num(r.get("経度")),category=category(title),
                   site=clean(r.get("店舗URL")),intro=clean(r.get("施設説明文")),intro_lang="ja",
                   hours=clean(r.get("営業時間")),closures=clean(r.get("定休日")),tags={})
        count+=1
        if count>=limit:return
