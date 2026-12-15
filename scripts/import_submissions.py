"""Copy shops Quinn approved in the app (Supabase shop_submissions, status=approved) into stores.json.
Uses only the public publishable key: approved rows are readable by anyone. Runs daily in GitHub Actions.
Each imported store keeps `submission_id`, so a row is never added twice."""
import json, os, re, sys, datetime, urllib.request

PATH = "public/data/stores.json"
TODAY = datetime.date.today().isoformat()


def env_file(path=".env.production"):
    out = {}
    for line in open(path):
        if "=" in line and not line.startswith("#"):
            k, v = line.strip().split("=", 1)
            out[k] = v
    return out


def fetch_approved():
    e = env_file()
    url, key = e["VITE_SUPABASE_URL"].rstrip("/"), e["VITE_SUPABASE_ANON_KEY"]
    req = urllib.request.Request(f"{url}/rest/v1/shop_submissions?status=eq.approved&select=*&order=id",
                                 headers={"apikey": key, "Accept": "application/json", "User-Agent": "ThriftList-import/1.0"})
    return json.loads(urllib.request.urlopen(req, timeout=30).read())


def to_store(r, n, slugs):
    types = r.get("types") or ["thrift"]
    slug = re.sub(r"[^a-z0-9]+", "-", r["name"].lower()).strip("-")
    if slug in slugs:
        slug = f"{slug}-{n:04d}"
    e = env_file()
    photo = f"{e['VITE_SUPABASE_URL'].rstrip('/')}/storage/v1/object/public/review-photos/{r['photo']}" if r.get("photo") else None
    return {
        "id": f"tn-{n:04d}", "slug": slug, "name": r["name"], "types": types,
        "is_vintage": "vintage" in types, "is_thrift": "thrift" in types,
        "price_level": r.get("price_level") or "$$", "categories": [],
        "address": r.get("address") or "", "city": r.get("city") or "", "state": "TN", "zip": r.get("zip") or "",
        "lat": round(r["lat"], 5), "lng": round(r["lng"], 5), "needs_geocode": False,
        "hours": "", "website": r.get("website") or "", "phone": "", "tags": [],
        "source": ["submission"], "submission_id": r["id"], "added": TODAY, "last_verified": TODAY,
        "uncertain_fields": ["hours", "categories"] + ([] if r.get("price_level") else ["price_level"]),
        "notes": (r.get("notes") or "").strip(), **({"photo": photo} if photo else {}),
    }


def main():
    doc = json.load(open(PATH))
    stores = doc["stores"]
    have = {s.get("submission_id") for s in stores if s.get("submission_id")}
    try:
        rows = fetch_approved()
    except Exception as e:
        print("Couldn't read submissions (has migration-003 been run?):", e)
        return
    new = [r for r in rows if r["id"] not in have]
    n = max(int(s["id"].split("-")[1]) for s in stores) + 1
    slugs = {s["slug"] for s in stores}
    for r in new:
        st = to_store(r, n, slugs)
        stores.append(st); slugs.add(st["slug"]); n += 1
        print(f"- added {st['name']} ({st['city']}) as {st['id']}")
    if new:
        doc["count"] = len(stores)
        json.dump(doc, open(PATH, "w"), indent=1, ensure_ascii=False)
        open(PATH, "a").write("\n")
    print(f"{len(new)} approved shop(s) imported")


if __name__ == "__main__":
    main()
