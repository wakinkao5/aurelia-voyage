"""Read only listed open municipal datasets, with per-resource rights and provenance."""
from __future__ import annotations
import csv,io,re,hashlib
from datetime import datetime, timezone
TOKYO_BASE="https://www.opendata.metro.tokyo.lg.jp/"
TOKYO_SPEC="https://spec.api.metro.tokyo.lg.jp/spec/"
TOKYO=(
 ("sumida","墨田区",TOKYO_BASE+"sumida/131075_tourism.csv",TOKYO_SPEC+"t131075d0000000135-370d93b118a7cdf466b9200f4ce0e6c2-0"),
 ("koto","江東区",TOKYO_BASE+"koto/131083_011_tourism.csv",TOKYO_SPEC+"t131083d0000000016-d95a5f09b4b2c5c5fefcc3b6e97d286c-0"),
 ("itabashi","板橋区","https://www.city.itabashi.tokyo.jp/_res/projects/default_project/_page_/001/035/617/131199_tourism.csv",TOKYO_SPEC+"t131199d0000006098-1ce3dcfc9bac271c6316193c9dcfdb23-0"),
 ("edogawa","江戸川区",TOKYO_BASE+"edogawa/131237_tourism.csv",TOKYO_SPEC+"t131237d3100000007-16fa570bb694d4c398228b5d13e7662d-0"),
)
OSAKA=("osaka-pref","大阪府","https://data.bodik.jp/dataset/ba02ece9-05f6-478a-91a2-01bdf55c44fa/resource/abe57732-c0c1-4e97-ae6f-9e6d30ec82bb/download/270008_tourism.csv","https://data.bodik.jp/dataset/270008_tourism")
KYOTO_LANDING="https://data.city.kyoto.lg.jp/dataset/00073/"
KYOTO_CULTURE="https://data.city.kyoto.lg.jp/resource/?id=7052"
CCBY="https://creativecommons.org/licenses/by/4.0/"
def permission(publisher,source):
    return dict(provider=publisher,license="CC BY 4.0",license_url=CCBY,attribution_url=source,partition="government-ccby")
def category(name):
    for cat,patterns in (
      ("worship",r"神社|神宮|大社|天満宮|観音寺|(?:[一-龯]寺)$|寺院"),
      ("museum",r"博物館|資料館|科学館"),
      ("gallery",r"美術館|画廊|ギャラリー"),
      ("heritage",r"古墳|史跡|遺跡|城跡|本殿|歴史|記念碑"),
      ("nature",r"自然|山頂|滝|岬"),
      ("park",r"公園|庭園|緑地"),
      ("hot_spring",r"温泉"),
      ("market",r"市場"),
      ("shopping_street",r"商店街"),
      ("mall",r"ショッピングモール|ショッピングセンター"),
      ("department_store",r"百貨店|デパート"),
      ("viewpoint",r"展望"),
      ("theme_park",r"遊園地|テーマパーク"),
    ):
        if re.search(patterns,name):return cat
    return None
def num(s):
    try:return float(s)
    except (ValueError,TypeError):return None
def clean(v):return (v or "").strip() or None
def decode(data):
    for codec in ("utf-8-sig","cp932"):
        try:return data.decode(codec)
        except UnicodeDecodeError: pass
    raise ValueError("unsupported CSV encoding")
def csv_good(b):
    try:
        v=decode(b)
        return not v.lstrip().startswith("<") and "\n" in v and "," in v
    except ValueError:return False
def gettokyo(net,region,limit):
    got=0
    for key,publisher,url,licenses in (TOKYO if region["code"]=="13" else (OSAKA,)):
        try: raw=net.get(url,"gov-"+key,accept="text/csv, */*;q=0.1",validator=csv_good)
        except Exception as err:
            net.events.append(dict(source="government",dataset=key,error=str(err)));continue
        for row in csv.DictReader(io.StringIO(decode(raw))):
            def read(*args):
                return next((v for k in args if (v:=clean(row.get(k)))),None)
            addr=read("所在地_連結表記","住所","所在地");adm=read("所在地_市区町村","自治体")
            if key=="osaka-pref" and "大阪市" not in (adm or addr or ""):continue
            title=read("名称","施設名称","施設名","観光スポット名")
            if not title:continue
            rid=read("ID","全国地方公共団体コード") or hashlib.sha256((title+str(addr)).encode()).hexdigest()[:20]
            # City CSV's licence does not grant reuse of linked images; do not open them.
            yield dict(source="government",source_id=key+"/"+rid,source_url=licenses,rights=permission(publisher,licenses),
                       name_ja=title,name_en=read("名称_英語"),lat=num(read("緯度","latitude")),lon=num(read("経度","longitude")),
                       category=category(title),address=addr,site=read("URL"),admin=adm or (publisher if key!="osaka-pref" else None),
                       intro=read("説明"), intro_lang="ja",transport=read("アクセス方法"),
                       hours_note=read("利用可能日時特記事項"),hours_start=read("開始時間"),hours_end=read("終了時間"),
                       hours_days=read("利用可能曜日"),tags={})
            got+=1
            if got>=limit:return
def records(net,region,limit):
    if region["code"]!="26":
        if region["code"] in ("13","27"):yield from gettokyo(net,region,limit)
        return
    raw=net.get(KYOTO_CULTURE,"gov-kyoto",accept="text/csv, */*;q=0.1",validator=csv_good,
                form={"upload_file":"DSIGHT_1.csv","download":"このデータをダウンロード"})
    n=0
    for row in csv.reader(io.StringIO(decode(raw))):
        if len(row)<10 or not row[0].isdigit() or not row[7].strip():continue
        yield dict(source="government",source_id="kyoto-navi/"+row[0],source_url=KYOTO_CULTURE,
                   rights=permission("京都市",KYOTO_LANDING),source_updated="2021-03 (portal resource)",historical_source=True,
                   name_ja=row[7].strip(),category=category(row[7]),intro=clean(row[9]),intro_lang="ja",tags={})
        n+=1
        if n>=limit:return
