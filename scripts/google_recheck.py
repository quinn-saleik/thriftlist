"""Read-only: show what Google returns for given store ids (name, status, address, distance). Changes nothing."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from refresh import google_lookup, miles, similar, PATH  # noqa: E402

ids = os.environ["IDS"].split(",")
key = os.environ["GOOGLE_PLACES_KEY"]
stores = {s["id"]: s for s in json.load(open(PATH))["stores"]}
for i in ids:
    s = stores.get(i.strip())
    if not s:
        continue
    q = dict(s)
    try:
        p = google_lookup(q, key, strict=False)
    except Exception as e:
        print(f"{s['id']} | {s['name']} | ERROR {e}")
        continue
    if not p:
        print(f"{s['id']} | {s['name']} | no match")
        continue
    loc = p.get("location") or {}
    d = miles((s["lat"], s["lng"]), (loc.get("latitude", 0), loc.get("longitude", 0))) if s.get("lat") is not None else -1
    g = (p.get("displayName") or {}).get("text", "")
    print(f"{s['id']} | {s['name']} | google: {g} | {p.get('businessStatus')} | {d:.2f} mi | name sim {similar(s['name'], g):.2f}")
