"""Fill missing lat/lng in public/data/stores.json with the free US Census geocoder (no API key).

Usage: python3 scripts/geocode.py [public/data/stores.json]
Runs in GitHub Actions (see .github/workflows/data-check.yml). Rows it can't match stay blank;
fix those by hand: drop a pin in Google Maps, copy the coords into stores.json.
"""
import json, re, sys, time, urllib.parse, urllib.request

PATH = sys.argv[1] if len(sys.argv) > 1 else "public/data/stores.json"
BASE = "https://geocoding.geo.census.gov/geocoder/locations/"
# Rough bounding box for "about an hour from downtown Nashville" (KY border down to Lewisburg).
BOX = (35.3, 37.0, -87.8, -85.7)


def lookup(endpoint, params):
    q = urllib.parse.urlencode({**params, "benchmark": "Public_AR_Current", "format": "json"})
    with urllib.request.urlopen(BASE + endpoint + "?" + q, timeout=30) as r:
        matches = json.load(r)["result"]["addressMatches"]
    for m in matches:
        lat, lng = m["coordinates"]["y"], m["coordinates"]["x"]
        if BOX[0] <= lat <= BOX[1] and BOX[2] <= lng <= BOX[3]:
            return round(lat, 5), round(lng, 5)
    return None


def nominatim(s, street):
    """Fallback: OpenStreetMap's free geocoder (max 1 request/second, identify the app)."""
    q = urllib.parse.urlencode({"street": street, "city": s["city"], "state": s["state"], "postalcode": s.get("zip", ""),
                                "countrycodes": "us", "format": "json", "limit": 3})
    req = urllib.request.Request("https://nominatim.openstreetmap.org/search?" + q,
                                 headers={"User-Agent": "ThriftList-geocoder/1.0"})
    time.sleep(1.1)
    with urllib.request.urlopen(req, timeout=30) as r:
        for m in json.load(r):
            lat, lng = float(m["lat"]), float(m["lon"])
            if BOX[0] <= lat <= BOX[1] and BOX[2] <= lng <= BOX[3]:
                return round(lat, 5), round(lng, 5)
    return None


# Spellings the geocoders understand better.
SWAPS = [(r"\bHwy 41A\b", "US Highway 41A"), (r"\bOld Hwy\b", "Old Highway"), (r"\bHwy\b", "Highway"),
         (r"\bDr\. Martin Luther King Jr\.? Blvd\b", "Martin Luther King Jr Blvd")]


def variants(street):
    out = [street]
    alt = street
    for a, b in SWAPS:
        alt = re.sub(a, b, alt)
    if alt != street:
        out.append(alt)
    return out


def clean(addr):
    addr = re.sub(r"\(.*?\)", "", addr)
    addr = re.sub(r"\s*(#|suite|ste\.?|unit|bldg)\s*\S+", "", addr, flags=re.I)
    return addr.split(" / ")[0].strip(" ,")


data = json.load(open(PATH))
todo = [s for s in data["stores"] if s.get("lat") is None and s.get("address")]
print(f"{len(todo)} stores need coordinates")
fixed = 0
for s in todo:
    street = clean(s["address"])
    hit = None
    for v in variants(street):
        try:
            hit = (lookup("address", {"street": v, "city": s["city"], "state": s["state"], "zip": s.get("zip", "")})
                   or lookup("onelineaddress", {"address": f"{v}, {s['city']}, {s['state']} {s.get('zip', '')}"})
                   or nominatim(s, v))
        except Exception as e:  # network hiccup: leave it for the next run
            print("error", s["name"], e)
        if hit:
            break
    if hit:
        s["lat"], s["lng"] = hit
        s["needs_geocode"] = False
        s["uncertain_fields"] = [f for f in s.get("uncertain_fields", []) if f not in ("lat", "lng")]
        fixed += 1
    else:
        print("no match:", s["name"], "|", street, s["city"])
    time.sleep(0.3)

json.dump(data, open(PATH, "w"), indent=1, ensure_ascii=False)
open(PATH, "a").write("\n")
print(f"geocoded {fixed}; still missing {sum(1 for s in data['stores'] if s.get('lat') is None)}")
