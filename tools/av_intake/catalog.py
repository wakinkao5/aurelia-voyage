"""Explicit pilot scopes; extend the registry only after checking boundary IDs and rights."""
CITIES = {
    "osaka": dict(country="JP",pref="大阪府",code="27",city="大阪",relation=358674,wikidata="Q35765",
                  bbox=(34.61,135.455,34.71,135.525)),
    "kyoto": dict(country="JP",pref="京都府",code="26",city="京都",relation=357794,wikidata="Q34600",
                  bbox=(34.97,135.71,35.06,135.81)),
    "tokyo": dict(country="JP",pref="東京都",code="13",city="東京",relation=19631009,wikidata="Q308891",
                  bbox=(35.64,139.68,35.73,139.785)),
}
CITIES["fukui"]=dict(country="JP",pref="福井縣",code="18",city="福井",official_name="福井市",association=True)
OSM=dict(provider="OpenStreetMap contributors",license="ODbL 1.0",
         license_url="https://opendatacommons.org/licenses/odbl/1-0/",
         attribution_url="https://www.openstreetmap.org/copyright", partition="osm-odbl")
WD=dict(provider="Wikidata",license="CC0 1.0",license_url="https://creativecommons.org/publicdomain/zero/1.0/",
        attribution_url="https://www.wikidata.org/wiki/Wikidata:Licensing",partition="wikidata-cc0")
