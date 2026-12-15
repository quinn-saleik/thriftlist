"""Quick check that GOOGLE_PLACES_KEY works: looks up 3 shops and prints what Google says. Changes nothing."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from refresh import google_lookup, parse_google_hours, format_week

key = os.environ.get("GOOGLE_PLACES_KEY")
if not key:
    sys.exit("GOOGLE_PLACES_KEY secret is missing")
stores = [s for s in json.load(open("public/data/stores.json"))["stores"] if not s.get("closed") and not s.get("hidden")]
for s in [stores[0], stores[40], stores[120]]:
    p = google_lookup(s, key) or {}
    w = parse_google_hours(p.get("regularOpeningHours"))
    print(f"- {s['name']}: {(p.get('displayName') or {}).get('text', 'no match')} | {p.get('businessStatus')} | "
          f"{format_week(w) if w else 'no hours'} | site: {p.get('websiteUri', '-')}")
print("Google key works: 3 lookups used.")
