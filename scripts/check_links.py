"""Flag store websites that look dead (closed stores often lose their site first).
Usage: python3 scripts/check_links.py [public/data/stores.json]  -> markdown report on stdout."""
import json, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

PATH = sys.argv[1] if len(sys.argv) > 1 else "public/data/stores.json"
stores = [s for s in json.load(open(PATH))["stores"] if s.get("website")]
UA = {"User-Agent": "Mozilla/5.0 (ThriftList link check)"}


def check(s):
    for method in ("HEAD", "GET"):
        try:
            req = urllib.request.Request(s["website"], method=method, headers=UA)
            with urllib.request.urlopen(req, timeout=20) as r:
                if r.status < 400:
                    return None
        except Exception as e:
            err = str(e)[:80]
    return f"| {s['name']} | {s['city']} | {s['website']} | {err} |"


with ThreadPoolExecutor(8) as ex:
    bad = [r for r in ex.map(check, stores) if r]
print(f"### Link check: {len(bad)} of {len(stores)} sites failed\n")
if bad:
    print("| Store | City | Site | Error |\n|---|---|---|---|")
    print("\n".join(bad))
print("\nA failure can be a bot block, not a closure. Check before removing anything.")
