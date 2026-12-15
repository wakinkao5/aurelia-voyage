"""AV candidate classification, conservative policy gating and deduplication.

Input: canonical dictionaries; measurements in metres; no external services.
Call gate before indexing non-curated candidates. Add curated rows first. A
match is evidence for reporting, never permission to overwrite the older row.
"""
from collections import defaultdict
from pathlib import Path
import json
from math import atan2, cos, isfinite, radians, sin, sqrt
import re
import unicodedata
from urllib.parse import urlsplit

CATEGORIES = frozenset({
    "attraction", "heritage", "worship", "museum", "gallery", "park", "nature",
    "theme_park", "viewpoint", "restaurant", "street_food", "cafe", "dessert",
    "shop", "shopping_street", "market", "pharmacy", "electronics", "mall",
    "department_store", "hot_spring",
})
RETAIL = frozenset({"shop", "pharmacy", "electronics"})
FOOD = frozenset({"restaurant", "street_food", "cafe", "dessert"})
KNOWN_INTL = re.compile(
    r"starbucks|スターバックス|星巴克|mcdonald|マクドナルド|麥當勞|麦当劳|"
    r"burgerking|バーガーキング|漢堡王|kfc|ケンタッキー|肯德基|"
    r"seveneleven|7eleven|セブンイレブン|familymart|ファミリーマート|"
    r"lawson|ローソン|ルイヴィトン|louisvuitton|"
    r"dominos|ドミノピザ|必勝客|pizzahut|ピザハット|uniqlo|ユニクロ|hennesmauritz|gucci|グッチ|zara|ザラ|ikea|イケア",
    re.I,
)
ADULT = re.compile(r"ソープランド|ラブホテル|風俗店|ピンクサロン|ストリップ劇場|"
                   r"\b(?:brothel|sex shop|strip club|adult store|love hotel)\b", re.I)
YES = {"yes", "true", "1"}
NO = {"no", "false", "0", "vacant", "disused", "abandoned", "closed", "empty"}
LIFECYCLE = ("disused:", "abandoned:", "demolished:", "removed:", "razed:")
GEO_CELL = 0.003
MALL_EVIDENCE = Path(__file__).with_name("pilot_mall_evidence.json")
VERIFIED_MALL = json.loads(MALL_EVIDENCE.read_text(encoding="utf-8")) if MALL_EVIDENCE.is_file() else {}

def norm(value):
    if not isinstance(value, str):
        return ""
    value = unicodedata.normalize("NFKC", value).casefold()
    return "".join(c for c in value if c.isalnum())

def tagmap(row):
    return row.get("tags", {}) if isinstance(row.get("tags"), dict) else {}

def value(tags, key):
    return str(tags.get(key, "")).strip().casefold()

def coords(row):
    try:
        lat, lon = float(row.get("lat")), float(row.get("lon"))
    except (TypeError, ValueError):
        return None
    return (lat, lon) if isfinite(lat) and isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180 else None

def web_key(row):
    raw = row.get("site") or row.get("website")
    if not isinstance(raw, str):
        return ""
    try:
        url = urlsplit(raw)
        if url.scheme not in ("https", "http") or not url.hostname:
            return ""
        host = url.hostname.casefold().removeprefix("www.")
        if host in {"instagram.com", "facebook.com", "x.com", "google.com", "maps.app.goo.gl"} and not url.path.strip("/"):
            return ""
        return host + url.path.rstrip("/")
    except ValueError:
        return ""

def names(row):
    aliases = row.get("aliases")
    if isinstance(aliases, str):
        aliases = re.split(r"[;；]", aliases)
    aliases = aliases if isinstance(aliases, (list, tuple, set)) else ()
    return {n for s in [*(row.get(k) for k in ("name_zh", "name_ja", "name_en", "name", "local")), *aliases] if (n := norm(s))}

def identity(row):
    src, sid = row.get("source"), row.get("source_id")
    if isinstance(src, dict):
        src = src.get("id") or src.get("name")
    src = str(src).lower() if src else ""
    if src in {"overpass", "openstreetmap"}:
        src = "osm"
    return (src, str(sid)) if src and sid is not None else None

def qid(row):
    q = row.get("wikidata") or tagmap(row).get("wikidata")
    if not q and isinstance(row.get("source_id"), str) and str(row.get("source")).lower() == "wikidata":
        q = row["source_id"]
    return q.upper() if isinstance(q, str) and re.fullmatch(r"Q[1-9]\d*", q, re.I) else ""

def classify_source(tags):
    """Translate source tags into the AV ingest taxonomy, or None if unknown."""
    tags = tags if isinstance(tags, dict) else {}
    tourism, amenity, shop, natural, leisure, historic = (
        value(tags, k) for k in ("tourism", "amenity", "shop", "natural", "leisure", "historic"))
    if shop in {"mall", "department_store"}:
        return shop
    if value(tags, "highway") == "pedestrian" and (
        value(tags, "covered") in YES or value(tags, "shopping") in YES
    ):
        return "shopping_street"
    if tourism in {"museum", "gallery", "theme_park", "viewpoint", "attraction", "zoo", "aquarium"}:
        return {"zoo": "attraction", "aquarium": "attraction"}.get(tourism, tourism)
    if historic and historic not in NO:
        return "heritage"
    if (amenity == "place_of_worship" or value(tags, "building") in {"shrine", "temple"}
            or value(tags, "man_made") == "torii"):
        return "worship"
    if natural in {"hot_spring"} or value(tags, "spa") in {"yes", "onsen"} or value(tags, "bath:type") in {"onsen", "hot_spring"}:
        return "hot_spring"
    if amenity == "marketplace":
        return "market"
    if amenity in {"restaurant", "fast_food", "food_court", "cafe", "ice_cream"}:
        return {"fast_food":"street_food", "food_court":"restaurant", "ice_cream":"dessert"}.get(amenity, amenity)
    if shop in {"bakery", "confectionery", "pastry", "chocolate", "tea"}:
        return "dessert"
    if amenity == "pharmacy" or shop in {"chemist", "drugstore"}:
        return "pharmacy"
    if shop in {"electronics", "computer", "appliance"}:
        return "electronics"
    if shop and shop not in NO:
        return "shop"
    if leisure in {"park", "garden", "nature_reserve"}:
        return "park"
    if natural in {"peak", "beach", "cave_entrance", "volcano", "spring", "waterfall", "rock", "cliff"} or value(tags, "waterway") == "waterfall":
        return "nature"
    return None

def gate(row):
    """Return (keep|review|exclude, machine-readable reason) for non-curated input."""
    tags = tagmap(row)
    category = row.get("category") or classify_source(tags)
    nm = " ".join(str(row.get(k) or "") for k in ("name_ja", "name_zh", "name_en", "name"))
    status = {str(row.get("status","")).lower(), *(value(tags,k) for k in ("status","opening_hours","operation_status"))}
    perm_closed = {"permanently_closed", "permanently closed", "closed permanently", "demolished", "permanent_closure", "abandoned"}
    life = any(k.startswith(LIFECYCLE) and k.rsplit(":",1)[-1] in ("amenity","shop","tourism","leisure") and value(tags,k) not in ("","no","false","0") for k in tags)
    has_active = any(value(tags,k) and value(tags,k) not in NO for k in ("amenity","shop","tourism","leisure"))
    if status & perm_closed or any(value(tags,k) in YES for k in ("abandoned","demolished","permanently_closed")) or (life and not has_active) or (value(tags,"shop") == "vacant" and not has_active) or re.search(r"[(（](?:閉店|閉業|閉館|廃業|撤去)(?:済)?[)）]",nm):
        return "exclude", "permanently_closed"
    if (value(tags,"shop") in {"erotic","adult","sex"} or value(tags,"amenity") in {"brothel","stripclub","strip_club"} or
        value(tags,"tourism") == "love_hotel" or value(tags,"adult") in YES or ADULT.search(nm)):
        return "exclude", "adult_venue"
    if value(tags,"access") in {"private","customers_only_private","no"} and not category:
        return "exclude", "not_public_or_touristic"
    if not category and (value(tags,"building") in {"apartments","residential","apartments","house","industrial","office"} or
        value(tags,"office") or value(tags,"man_made") in {"works","wastewater_plant"} or
        value(tags,"amenity") in {"parking","toilets","bench","waste_basket","recycling","school","hospital"}):
        return "exclude", "non_touristic_use"
    if category not in CATEGORIES:
        return "review", "unknown_category"
    if not names(row):
        return "review", "missing_name"
    if not coords(row):
        return "review", "missing_coordinates"
    if value(tags,"access") in {"private","no"}:
        return "review", "restricted_access"
    if status & {"closed","temporarily_closed","temporary_closure","seasonal_closure","off"} or (life and has_active):
        return "review", "closure_or_stale_tags"
    if row.get("source")=="osm" and re.search(r"(?:mlit.{0,36}2006|2006.{0,36}mlit|国土数値情報.{0,26}2006)",str(tags.get("note","")),re.I) and not (qid(row) or row.get("site")):
        return "review","legacy_import_current_status_unknown"
    if category=="heritage" and value(tags,"historic")=="memorial" and value(tags,"memorial") in {"plaque","stone","stolperstein","stele","bench"} and not (qid(row) or value(tags,"tourism")=="attraction" or row.get("site")):
        return "review","small_memorial_tourism_value_unconfirmed"
    if category in FOOD | RETAIL:
        exception = value(tags,"av:verified_exception") in YES or row.get("verified_exception") is True
        mall = (value(tags,"location") in {"mall","shopping_centre","shopping_center"} or
                value(tags,"addr:mall") or value(tags,"shop:in_mall") in YES or row.get("inside_mall") is True)
        confirmed_premises = row.get("source")=="osm" and row.get("source_id") in VERIFIED_MALL
        if confirmed_premises and not exception:
            return "exclude", "official_directory_confirmed_mall_tenant"
        if mall and not exception:
            return "exclude", "ordinary_mall_tenant"
        intl = (value(tags,"brand:international") in YES or row.get("international_brand") is True or
                KNOWN_INTL.search(norm(nm) + norm(tags.get("brand"))))
        if intl and not exception:
            # A branch can be Japan-exclusive or historically important; absence of evidence is not proof.
            if value(tags,"tourism") == "attraction" or value(tags,"website:official") or row.get("specialty_evidence"):
                return "review", "international_branch_exception_unconfirmed"
            return "exclude", "ordinary_international_branch"
        tagged_outdoors = value(tags,"indoor") in {"no","false"} and value(tags,"location") in {"outdoor","outside","street"}
        indoor = (value(tags,"indoor") in YES or value(tags,"location") in {"indoor","underground","basement","concourse"} or
                  bool(value(tags,"level") or value(tags,"addr:floor") or value(tags,"addr:unit") or value(tags,"level:ref")))
        # Floor 0 is an indoor signal too. Without corroborated outdoors, review rather than discard.
        if indoor and not exception and not tagged_outdoors:
            return "review", "possible_indoor_mall_tenant"
        if not mall and not exception and category in RETAIL and not (row.get("site") or row.get("address") or value(tags,"shop") in {"chemist","electronics","appliance"}):
            return "review", "retail_eligibility_unconfirmed"
    return "keep", "eligible_candidate"

def metres(a, b):
    p1,p2=radians(a[0]),radians(b[0])
    v=sin((p2-p1)/2)**2+cos(p1)*cos(p2)*sin(radians(b[1]-a[1])/2)**2
    v=max(0.0,min(1.0,v))
    return 12_742_000*atan2(sqrt(v),sqrt(1-v))

def cell(c):
    return int(c[0]//GEO_CELL), int(c[1]//GEO_CELL)

def street_address(row):
    t=tagmap(row)
    if (not row.get("address") and value(t,"addr:housenumber") and
        (value(t,"addr:street") or value(t,"addr:place"))):
        return norm(str(row.get("city",""))+str(t.get("addr:street") or t.get("addr:place"))+str(t["addr:housenumber"]))
    address=norm(row.get("address"))
    # Administrative-only addresses (often equal to city names) must not identify a venue.
    return address if address and any(c.isdigit() for c in address) else ""

def compatible(a,b):
    a,b=a.get("category"),b.get("category")
    if a==b or not (a and b):
        return True
    # Avoid joining separate businesses that share a brand or building.
    allowed=[{"attraction","viewpoint","nature","park"},{"attraction","heritage","museum","gallery","worship"},FOOD,RETAIL]
    return any(a in x and b in x for x in allowed)

class Matcher:
    """Indexed matcher. Pass curated rows via Matcher.add before new candidates."""
    def __init__(self):
        self.ids={}
        self.qids={}
        self.grid=defaultdict(list)
        self.address=defaultdict(list)

    def add(self,row):
        if k:=identity(row):
            self.ids.setdefault(k,row)
        if q:=qid(row):
            self.qids.setdefault(q,row)
        if c:=coords(row):
            self.grid[cell(c)].append(row)
        if a:=street_address(row):
            self.address[a].append(row)

    def match(self,row):
        if (k:=identity(row)) and k in self.ids:
            return self.ids[k],"same_source_id"
        if (q:=qid(row)) and q in self.qids:
            candidate=self.qids[q]
            a,b=coords(row),coords(candidate)
            # Some imports accidentally pass a chain or generic entity QID as the venue QID.
            addr_a,addr_b=street_address(row),street_address(candidate)
            branch = row.get('category') in FOOD|RETAIL or candidate.get('category') in FOOD|RETAIL
            brand_q = q in {str(tagmap(x).get('brand:wikidata','')).upper() for x in (row,candidate)}
            near = metres(a,b) if a and b else None
            if (not addr_a or not addr_b or addr_a==addr_b) and not brand_q and compatible(row,candidate):
                if branch:
                    # A company identifier is not a branch identifier. Require close corroboration.
                    if (near is not None and near<=35) or (addr_a and addr_a==addr_b and (near is None or near<=100)):
                        return candidate,"same_wikidata_id_and_branch_position"
                elif near is None or near<=350:
                    return candidate,"same_wikidata_id"
        c, ns=coords(row), names(row)
        if not ns:
            return None,"no_match"
        address=street_address(row)
        maybe=list(self.address.get(address,[])) if address else []
        if c:
            x,y=cell(c)
            for dx in (-1,0,1):
                for dy in (-1,0,1):
                    maybe.extend(self.grid.get((x+dx,y+dy),[]))
        seen=set()
        valid=[]
        for candidate in maybe:
            if id(candidate) in seen:
                continue
            seen.add(id(candidate))
            if not compatible(row,candidate) or not (ns & names(candidate)):
                continue
            if (q and (other_q:=qid(candidate)) and q!=other_q):
                continue
            old_address=street_address(candidate)
            if address and old_address and address!=old_address:
                continue
            other=coords(candidate)
            distance=metres(c,other) if c and other else float("inf")
            category=row.get("category")
            same_site=bool(web_key(row) and web_key(row)==web_key(candidate))
            if street_address(row) and old_address==address and (not c or not other or distance<=150):
                valid.append((0,distance,candidate,"same_name_and_address"))
            elif distance<=(35 if category in FOOD|RETAIL else 75):
                valid.append((1,distance,candidate,"same_name_and_nearby"))
            elif same_site and distance<=(50 if category in FOOD|RETAIL else 120):
                valid.append((2,distance,candidate,"same_name_website_and_nearby"))
        if valid:
            _,_,candidate,reason=min(valid,key=lambda x:(x[0],x[1]))
            return candidate,reason
        return None,"no_match"

