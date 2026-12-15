"""Query a reviewed administrative relation, not a guessed city-name match."""
import json,urllib.parse
from ..catalog import OSM
ENDPOINT="https://ovp.dresel.systems/api-as/interpreter"
GROUPS=(
 ("""nwr["tourism"~"^(attraction|museum|gallery|viewpoint|theme_park|zoo|aquarium|artwork)$"]["name"](area.city);nwr["historic"]["name"](area.city);nwr["leisure"~"^(park|garden|nature_reserve)$"]["name"](area.city);nwr["amenity"="place_of_worship"]["name"](area.city);""",37),
 ("""nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|ice_cream)$"]["name"](area.city);""",39),
 ("""nwr["shop"~"^(mall|department_store|bakery|pastry|confectionery|deli|tea|coffee|electronics|chemist|gift|craft|second_hand|clothes|shoes|variety_store|convenience)$"]["name"](area.city);nwr["amenity"="marketplace"]["name"](area.city);nwr["amenity"="public_bath"]["name"](area.city);""",24),
)
def query(region,limit):
    prefix='[out:json][timeout:35];'
    box=",".join(str(float(v)) for v in region["bbox"])
    count=[limit*share//100 for _,share in GROUPS];count[0]+=limit-sum(count)
    return prefix+"".join(f"({clause.replace('nwr','node').replace('(area.city)','('+box+')')});out center qt {n};" for (clause,_),n in zip(GROUPS,count) if n)
def good(data):
    try:
        val=json.loads(data)
        return isinstance(val.get("elements"),list) and bool(val["elements"]) and "remark" not in val
    except (ValueError,AttributeError):return False
def address_fields(tags):
    full=tags.get("addr:full")
    street=tags.get("addr:street") or tags.get("addr:place") or tags.get("addr:neighbourhood") or tags.get("addr:quarter") or tags.get("addr:suburb")
    number=tags.get("addr:housenumber") or tags.get("addr:block_number")
    if full and any(c.isalpha() for c in full):
        return full, None
    if street and number:
        components=(*[tags.get("addr:"+key) for key in ("province","prefecture","city","ward","suburb","quarter","neighbourhood","street","place","block_number","housenumber")],)
        return " ".join(dict.fromkeys(x for x in components if x)), None
    parts=[tags[k] for k in ("addr:province","addr:prefecture","addr:city","addr:ward","addr:suburb","addr:quarter","addr:neighbourhood","addr:street","addr:place","addr:block_number","addr:housenumber") if tags.get(k)]
    return None, full or " ".join(parts) or None

def administrative_ward(tags,region):
    ward=tags.get("addr:ward")
    if ward:return ward
    city=tags.get("addr:city") or ""
    if region["code"]=="13" and city in {"千代田区","中央区","港区","新宿区","文京区","台東区","墨田区","江東区","品川区","目黒区","大田区","世田谷区","渋谷区","中野区","杉並区","豊島区","北区","荒川区","板橋区","練馬区","足立区","葛飾区","江戸川区"}:
        return city
    return None

def records(net,region,limit):
    address=ENDPOINT+"?"+urllib.parse.urlencode({"data":query(region,limit)})
    payload=json.loads(net.get(address,"osm",validator=good,timeout=44))
    stamp=payload.get("osm3s",{}).get("timestamp_osm_base")
    for e in payload["elements"]:
        typ=e.get("type"); oid=e.get("id"); t=e.get("tags",{})
        if typ not in ("node","way","relation") or not isinstance(oid,int):continue
        coord=e.get("center",e)
        addr,partial=address_fields(t)
        yield dict(source="osm",source_id=f"{typ}/{oid}",source_url=f"https://www.openstreetmap.org/{typ}/{oid}",
          rights=OSM,source_updated=stamp,name_zh=t.get("name:zh-Hant") or t.get("name:zh"),name=t.get("name"),name_ja=t.get("name:ja") or (t.get("name") if any("\u3040"<=ch<="\u30ff" or "\u4e00"<=ch<="\u9fff" for ch in t.get("name","")) else None),
          name_en=t.get("name:en"), aliases=[t.get("alt_name"),t.get("official_name")],lat=coord.get("lat"),lon=coord.get("lon"),
          site=t.get("website") or t.get("contact:website"),wikidata=t.get("wikidata"),address=addr,address_partial=partial,
          hours=t.get("opening_hours"),intro=t.get("description:zh") or t.get("description:ja"),intro_lang="zh" if t.get("description:zh") else ("ja" if t.get("description:ja") else None),
          commons=t.get("wikimedia_commons"),admin=administrative_ward(t,region) or t.get("addr:suburb"),tags=t)
