"""Monthly store refresh. Run by .github/workflows/store-refresh.yml.

  python3 scripts/refresh.py auto     # fills hours/phone in stores.json (auto-applied) and writes
                                      # .refresh/proposals.json + .refresh/pr.md (closures, new shops, reports)
  python3 scripts/refresh.py propose  # applies .refresh/proposals.json to stores.json (on the PR branch)

Sources, in order (free first, Google only as backup):
  1. The shop's own website: schema.org JSON-LD (openingHours / openingHoursSpecification / telephone)
  2. OpenStreetMap via Overpass: opening_hours, phone, and new secondhand shops in the area
  3. Google Places (only if GOOGLE_PLACES_KEY is set): for shops still missing hours, with a dead
     website, or reported closed. Also the only source trusted to call a shop permanently closed.
Friend reports come from Supabase store_requests (only if SUPABASE_URL + SUPABASE_SECRET_KEY are set).
"""
import json, os, re, sys, time, difflib, datetime, urllib.request, urllib.parse
from html import unescape

PATH = "public/data/stores.json"
OUT = ".refresh"
TODAY = datetime.date.today().isoformat()
BBOX = (35.45, -87.55, 36.75, -85.95)  # about an hour around Nashville
UA = {"User-Agent": "Mozilla/5.0 (ThriftList monthly check)"}
DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
OSM_DAYS = {"Mo": 0, "Tu": 1, "We": 2, "Th": 3, "Fr": 4, "Sa": 5, "Su": 6}
SCHEMA_DAYS = {d.lower(): i for i, d in enumerate(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"])}


# ---------- hours: everything becomes week = {day 0-6: (open_min, close_min) | None (closed)} ----------
def hm(t):
    h, m = t.split(":")[:2]
    return int(h) * 60 + int(m)


def fmt_time(m):
    h, mm = divmod(m, 60)
    suf = "am" if h < 12 or h == 24 else "pm"
    h12 = (h - 1) % 12 + 1
    return f"{h12}{':%02d' % mm if mm else ''}{suf}"


def format_week(week):
    """{0..6: (a,b)|None} -> 'Mon-Sat 9am-8pm; Sun 12-6pm' style text the app's hours parser reads."""
    if not week or all(week.get(d) is None for d in range(7)):
        return ""
    segs, d = [], 0
    while d < 7:
        v = week.get(d)
        e = d
        while e + 1 < 7 and week.get(e + 1) == v:
            e += 1
        days = DAYS[d] if d == e else f"{DAYS[d]}-{DAYS[e]}"
        segs.append(f"{days} closed" if v is None else f"{days} {fmt_time(v[0])}-{fmt_time(v[1])}")
        d = e + 1
    # Drop "closed" segments: the app treats unlisted days as closed.
    open_segs = [s for s in segs if not s.endswith("closed")]
    return "; ".join(open_segs if open_segs else segs)


def parse_osm_hours(text):
    """'Mo-Sa 09:00-20:00; Su 10:00-18:00' (simple subset). Returns week or None."""
    if not text or text.strip() == "24/7":
        return None
    week = {d: None for d in range(7)}
    for part in text.split(";"):
        part = part.strip()
        m = re.fullmatch(r"((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)\s+(\d\d:\d\d)-(\d\d:\d\d)", part)
        off = re.fullmatch(r"[A-Za-z,\- ]+\s+(?:off|closed)", part)
        if off:
            continue
        if not m:
            return None
        rng = (hm(m.group(2)), hm(m.group(3)))
        if rng[1] <= rng[0]:
            return None
        for chunk in m.group(1).split(","):
            a, _, b = chunk.partition("-")
            i, j = OSM_DAYS[a], OSM_DAYS[b or a]
            while True:
                week[i] = rng
                if i == j:
                    break
                i = (i + 1) % 7
    return week if any(week.values()) else None


def parse_schema_hours(node):
    """schema.org openingHours (string/list) or openingHoursSpecification. Returns week or None."""
    spec = node.get("openingHoursSpecification")
    if spec:
        week = {d: None for d in range(7)}
        for s in spec if isinstance(spec, list) else [spec]:
            days = s.get("dayOfWeek") or []
            days = days if isinstance(days, list) else [days]
            try:
                rng = (hm(s["opens"]), hm(s["closes"]))
            except Exception:
                continue
            for d in days:
                key = str(d).rsplit("/", 1)[-1].lower()
                if key in SCHEMA_DAYS and rng[1] > rng[0]:
                    week[SCHEMA_DAYS[key]] = rng
        return week if any(week.values()) else None
    oh = node.get("openingHours")
    if oh:
        return parse_osm_hours("; ".join(oh) if isinstance(oh, list) else oh)
    return None


def parse_google_hours(roh):
    periods = (roh or {}).get("periods") or []
    week = {d: None for d in range(7)}
    for p in periods:
        o, c = p.get("open"), p.get("close")
        if not o or not c or o.get("day") != c.get("day"):
            continue  # skip overnight / 24h oddities
        d = (o["day"] - 1) % 7  # Google: 0 = Sunday
        rng = (o["hour"] * 60 + o.get("minute", 0), c["hour"] * 60 + c.get("minute", 0))
        if rng[1] > rng[0]:
            week[d] = rng
    return week if any(week.values()) else None


# ---------- helpers ----------
def get(url, data=None, headers=None, timeout=25):
    req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def norm(name):
    n = re.sub(r"\(.*?\)", "", name.lower())
    n = re.sub(r"[^a-z0-9 ]", " ", n)
    n = re.sub(r"\b(the|llc|inc|co|shop|store|thrift|antiques?|vintage|and)\b", " ", n)
    return " ".join(n.split())


def similar(a, b):
    a, b = norm(a), norm(b)
    return 1.0 if a and a == b else difflib.SequenceMatcher(None, a, b).ratio()


def miles(a, b):
    from math import radians, sin, cos, asin, sqrt
    dlat, dlng = radians(b[0] - a[0]), radians(b[1] - a[1])
    x = sin(dlat / 2) ** 2 + cos(radians(a[0])) * cos(radians(b[0])) * sin(dlng / 2) ** 2
    return 3958.8 * 2 * asin(sqrt(x))


def clean_phone(p):
    if isinstance(p, list):
        p = p[0] if p else ""
    d = re.sub(r"\D", "", str(p or ""))
    d = d[1:] if len(d) == 11 and d.startswith("1") else d
    return f"{d[:3]}-{d[3:6]}-{d[6:]}" if len(d) == 10 else ""


# ---------- sources ----------
def from_website(s):
    """Returns ({'week','phone'}, site_ok)."""
    try:
        html = get(s["website"])
    except Exception:
        return {}, False
    found = {}
    for block in re.findall(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', html, re.S | re.I):
        try:
            data = json.loads(unescape(block.strip()))
        except Exception:
            continue
        nodes = data if isinstance(data, list) else data.get("@graph", [data]) if isinstance(data, dict) else []
        for n in nodes:
            if not isinstance(n, dict):
                continue
            w = parse_schema_hours(n)
            if w and "week" not in found:
                found["week"] = w
            if n.get("telephone") and "phone" not in found:
                found["phone"] = clean_phone(n["telephone"])
    return found, True


def overpass_shops():
    q = f"""[out:json][timeout:90];
    (nwr["shop"~"^(second_hand|charity|antiques)$"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
     nwr["name"~"donation (center|centre|express|drop)",i]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]}););
    out center tags;"""
    body = urllib.parse.urlencode({"data": q}).encode()
    hdr = {"User-Agent": "ThriftList-monthly-check/1.0", "Accept": "application/json"}
    data, err = None, None
    for ep in ("https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"):
        try:
            data = json.loads(get(ep, data=body, headers=hdr, timeout=120))
            break
        except Exception as e:
            err = e
    if data is None:
        raise err
    out = []
    for e in data["elements"]:
        t = e.get("tags", {})
        lat = e.get("lat") or e.get("center", {}).get("lat")
        lng = e.get("lon") or e.get("center", {}).get("lon")
        if t.get("name") and lat:
            out.append({"name": t["name"], "lat": lat, "lng": lng, "tags": t, "osm": f"{e['type']}/{e['id']}"})
    return out


DROPOFF = re.compile(r"donation|drop[- ]?off|donate", re.I)
NATIONAL = re.compile(r"goodwill|salvation army|habitat|america'?s thrift|st\.? vincent|savers|value village|purple heart|vietnam veterans", re.I)


def is_dropoff(name):
    """Donation-only centers (e.g. Goodwill Donation Express) rather than stores."""
    return bool(DROPOFF.search(name or ""))


def give_fields(name, kind, dropoff):
    """Best-guess Who-runs-it and Donate-here fields for a suggested spot; Quinn checks them in the PR."""
    if not (dropoff or kind == "charity"):
        return {}
    org = "national_nonprofit" if NATIONAL.search(name) else "local_nonprofit"
    return {"org_type": org, "org_note": "Nonprofit (guess from OpenStreetMap; check before merging).",
            "give": {"accepts": ["clothing", "household"], "pickup": None, "receipt": None,
                     "notes": "Donation drop-off." if dropoff else "Donate in person during store hours."}}


GOOGLE_MAX_CALLS = 400  # hard stop so a data mistake can't run up a bill


def osm_match(s, osm):
    if s.get("lat") is None:
        return None
    best = None
    for o in osm:
        if miles((s["lat"], s["lng"]), (o["lat"], o["lng"])) > 0.2:
            continue
        r = similar(s["name"], o["name"])
        if r >= 0.6 and (not best or r > best[0]):
            best = (r, o)
    return best[1] if best else None


def google_lookup(s, key, strict=True):
    q = ", ".join(x for x in (s["name"], s.get("address"), s.get("city"), s.get("state") or "TN") if x)
    req = {"textQuery": q, "maxResultCount": 1}
    if s.get("lat") is not None:  # shops with no address yet: search around their pin
        req["locationBias"] = {"circle": {"center": {"latitude": s["lat"], "longitude": s["lng"]}, "radius": 500.0}}
    body = json.dumps(req).encode()
    fields = ("places.id,places.displayName,places.businessStatus,places.regularOpeningHours,places.nationalPhoneNumber,"
              "places.location,places.websiteUri,places.addressComponents")
    data = json.loads(get("https://places.googleapis.com/v1/places:searchText", data=body, headers={
        "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": fields}))
    p = (data.get("places") or [None])[0]
    if not p:
        return None
    loc = p.get("location", {})
    if s.get("lat") is not None and loc and miles((s["lat"], s["lng"]), (loc["latitude"], loc["longitude"])) > 0.5:
        return None  # matched a different business
    if strict and similar(s["name"], p.get("displayName", {}).get("text", "")) < 0.45:
        return None
    return p


def google_address(comps):
    """Street, city and ZIP from Google addressComponents."""
    by = {}
    for c in comps:
        for t in c.get("types", []):
            by.setdefault(t, c.get("shortText") or c.get("longText"))
    street = " ".join(x for x in (by.get("street_number"), by.get("route")) if x)
    return {"address": street, "city": by.get("locality") or by.get("sublocality") or by.get("postal_town"), "zip": by.get("postal_code")}


def sb_headers(key):
    # New-style keys (sb_secret_...) go only in the apikey header; legacy JWT keys also go in Authorization.
    h = {"apikey": key}
    if not key.startswith("sb_"):
        h["Authorization"] = f"Bearer {key}"
    return h


def supabase_reports():
    url, key = os.environ.get("SUPABASE_URL"), (os.environ.get("SUPABASE_SECRET_KEY") or "").strip()
    if not (url and key):
        return []
    q = url.rstrip("/") + "/rest/v1/store_requests?status=eq.open&select=id,kind,store_id,message,created_at&order=created_at"
    return json.loads(get(q, headers=sb_headers(key)))


# ---------- main steps ----------
def auto():
    doc = json.load(open(PATH))
    stores = doc["stores"]
    gkey = os.environ.get("GOOGLE_PLACES_KEY")
    log, proposals = [], {"close": [], "add": [], "reports": [], "check": []}

    try:
        osm = overpass_shops()
        print(f"OSM: {len(osm)} secondhand shops in the area")
    except Exception as e:
        osm = []
        print("OSM failed:", e)
    try:
        reports = supabase_reports()
    except Exception as e:
        reports = []
        print("Reports failed:", e)
    reported_closed = {r["store_id"]: r["id"] for r in reports if r["kind"] == "closed" and r.get("store_id")}

    calls = 0
    for s in stores:
        if s.get("closed") or s.get("hidden"):
            continue
        changed = {}
        site_ok = True
        if s.get("website"):
            try:
                found, site_ok = from_website(s)
            except Exception as e:  # odd markup on one site shouldn't stop the run
                print("website parse failed for", s["name"], e)
                found, site_ok = {}, True
            if found.get("week") and format_week(found["week"]) != s["hours"]:
                changed["hours"] = (format_week(found["week"]), "website")
            # Chain sites often list one corporate number for every store; don't copy that.
            if found.get("phone") and not s.get("phone") and "chain" not in s.get("tags", []):
                changed["phone"] = (found["phone"], "website")
        o = osm_match(s, osm)
        if o:
            s.setdefault("osm_id", o["osm"])
            w = parse_osm_hours(o["tags"].get("opening_hours", ""))
            if w and not s["hours"] and "hours" not in changed:
                changed["hours"] = (format_week(w), "OpenStreetMap")
            ph = clean_phone(o["tags"].get("phone") or o["tags"].get("contact:phone"))
            if ph and not s.get("phone") and "phone" not in changed:
                changed["phone"] = (ph, "OpenStreetMap")
        if not site_ok and not re.search(r"instagram\.com|facebook\.com", s["website"]):  # these always block bots
            proposals["check"].append(f"{s['name']} ({s['city']}): website didn't load: {s['website']}")

        dead_site = not site_ok and not re.search(r"instagram\.com|facebook\.com", s.get("website", ""))
        # Quinn chose "monthly, all shops" (2026-12-15): ~250 lookups/month, inside Google's free allowance.
        need_google = gkey and calls < GOOGLE_MAX_CALLS
        if need_google:
            try:
                p = google_lookup(s, gkey)
                calls += 1
            except Exception as e:
                p = None
                print("Google failed for", s["name"], e)
            loc = (p or {}).get("location") or {}
            gd = miles((s["lat"], s["lng"]), (loc.get("latitude", 0), loc.get("longitude", 0))) if loc and s.get("lat") is not None else 0
            # Same door (<0.1 mi) is enough even if Google words the name differently ("Goodwill Retail Store").
            if p and (gd > 0.3 or (gd > 0.1 and similar(s["name"], (p.get("displayName") or {}).get("text", "")) < 0.5)):
                p = None  # Google matched a different place; ignore it rather than guess
            if p:
                status = p.get("businessStatus")
                gname = (p.get("displayName") or {}).get("text", "")
                if status == "CLOSED_PERMANENTLY" and similar(s["name"], gname) < 0.6:
                    # A closed listing at the same door under another name is usually a previous business.
                    proposals["check"].append(f"{s['name']} ({s['city']}): Google shows a closed business here called \"{gname}\"; probably an old listing")
                elif status == "CLOSED_PERMANENTLY":
                    proposals["close"].append({"id": s["id"], "why": f"Google lists it as permanently closed (as \"{gname}\")"})
                elif status == "CLOSED_TEMPORARILY":
                    proposals["check"].append(f"{s['name']} ({s['city']}): Google says temporarily closed")
                elif status == "OPERATIONAL":
                    s["confirmed"] = TODAY
                    w = parse_google_hours(p.get("regularOpeningHours"))
                    # The shop's own website wins; otherwise Google is fresher than our seed hours.
                    if w and "hours" not in changed and s.get("hours_source") != "website" and format_week(w) != s["hours"]:
                        changed["hours"] = (format_week(w), "Google")
                if p.get("nationalPhoneNumber") and not s.get("phone") and "phone" not in changed:
                    changed["phone"] = (clean_phone(p["nationalPhoneNumber"]), "Google")
                if p.get("websiteUri") and not s.get("website"):
                    changed["website"] = (p["websiteUri"], "Google")
                addr = google_address(p.get("addressComponents") or [])
                for f in ("address", "city", "zip"):
                    if addr.get(f) and not s.get(f):
                        changed[f] = (addr[f], "Google")
            time.sleep(0.1)

        for field, (val, src) in changed.items():
            if not val:
                continue
            log.append(f"- {s['name']} ({s['city']}): {field} {'updated' if s.get(field) else 'added'} from {src}: {val}")
            s[field] = val
            s[f"{field}_source"] = src
            s["uncertain_fields"] = [f for f in s.get("uncertain_fields", []) if f != field]
        if changed:
            s["last_verified"] = TODAY

    # Closed reports without a Google confirmation still go to Quinn for a decision.
    for sid, rid in reported_closed.items():
        hit = next((c for c in proposals["close"] if c["id"] == sid), None)
        if hit:
            hit["report_id"] = rid
        else:
            proposals["close"].append({"id": sid, "why": "A friend reported it closed", "report_id": rid})

    # New shops: OSM shops with no existing store nearby by a similar name.
    next_n = max(int(s["id"].split("-")[1]) for s in stores) + 1
    for o in osm:
        if re.search(r"pantry|food|auction", o["name"], re.I):
            continue  # pantries and auctions aren't secondhand spots
        if any(s.get("lat") is not None and (similar(s["name"], o["name"]) >= 0.6
               and miles((s["lat"], s["lng"]), (o["lat"], o["lng"])) < 1.0) for s in stores):
            continue
        if any(norm(s["name"]) == norm(o["name"]) and norm(o["name"]) for s in stores):
            continue
        if any(similar(a["name"], o["name"]) >= 0.8 and miles((a["lat"], a["lng"]), (o["lat"], o["lng"])) < 1.0 for a in proposals["add"]):
            continue
        t = o["tags"]
        kind = t.get("shop")
        dropoff = is_dropoff(o["name"])
        types = ["donation_center"] if dropoff else {"second_hand": ["thrift"], "charity": ["thrift", "charity_resale"], "antiques": ["antique_shop"]}[kind]
        addr = " ".join(x for x in [t.get("addr:housenumber"), t.get("addr:street")] if x)
        proposals["add"].append({
            "id": f"tn-{next_n:04d}", "slug": re.sub(r"[^a-z0-9]+", "-", o["name"].lower()).strip("-"), "name": o["name"],
            "types": types, "is_vintage": False, "is_thrift": "thrift" in types,
            "price_level": "$$" if kind == "antiques" else "$", "categories": ["antiques"] if kind == "antiques" else ["clothing", "home"],
            "address": addr, "city": t.get("addr:city", ""), "state": "TN", "zip": t.get("addr:postcode", ""),
            "lat": round(o["lat"], 5), "lng": round(o["lng"], 5), "needs_geocode": False,
            "hours": format_week(parse_osm_hours(t.get("opening_hours", ""))) if t.get("opening_hours") else "",
            "website": t.get("website") or t.get("contact:website") or "", "phone": clean_phone(t.get("phone") or t.get("contact:phone")),
            "tags": ["charity"] if kind == "charity" else [], "approx_drive_min_est": None, "source": ["osm"],
            "source_url": f"https://www.openstreetmap.org/{o['osm']}", "last_verified": TODAY,
            "uncertain_fields": ["types", "price_level", "categories"] + ([] if addr else ["address"]),
            "notes": "Suggested by the monthly check (OpenStreetMap)", "osm_id": o["osm"], "added": TODAY,
            **give_fields(o["name"], kind, dropoff),
        })
        next_n += 1

    proposals["reports"] = [r for r in reports if r["kind"] != "closed"]
    json.dump(doc, open(PATH, "w"), indent=1, ensure_ascii=False)
    open(PATH, "a").write("\n")
    os.makedirs(OUT, exist_ok=True)
    json.dump(proposals, open(f"{OUT}/proposals.json", "w"), indent=1)
    open(f"{OUT}/applied.md", "w").write("\n".join(log) or "No hours or phone changes this month.")
    open(f"{OUT}/pr.md", "w").write(pr_body(stores, proposals, log))
    print(f"auto-applied {len(log)} changes; Google calls {calls}; proposals: "
          f"{len(proposals['close'])} closures, {len(proposals['add'])} new shops, {len(proposals['reports'])} reports")


def pr_body(stores, p, log):
    by = {s["id"]: s for s in stores}
    lines = [f"Monthly store check, {TODAY}. **Merging this PR approves everything below.** "
             "To skip an item, delete it from `public/data/stores.json` in this PR (or tell Claude) before merging.\n"]
    if p["close"]:
        lines.append("### Mark as closed (hidden from the app, reviews kept)")
        lines += [f"- [ ] **{by[c['id']]['name']}** ({by[c['id']]['city']}): {c['why']}" for c in p["close"] if c["id"] in by]
    if p["add"]:
        lines.append("\n### New shops and donation drop-offs to add (types, prices and who runs it are guesses; fix any that are off)")
        lines += [f"- [ ] **{a['name']}**, {a['address'] or 'address unknown'} {a['city']} ({', '.join(a['types'])}) [map]({a['source_url']})" for a in p["add"]]
    if p["reports"]:
        lines.append("\n### Friend reports to look at (not changed automatically)")
        lines += [f"- [ ] {r['kind']}: {by.get(r.get('store_id'), {}).get('name', 'new shop')}: \"{r['message']}\"" for r in p["reports"]]
    if p["check"]:
        lines.append("\n<details><summary>Websites that didn't load (may be closed, or may just block bots)</summary>\n")
        lines += [f"- {c}" for c in p["check"]]
        lines.append("</details>")
    lines.append(f"\n<details><summary>Already applied automatically: {len(log)} hours/phone updates</summary>\n")
    lines += log or ["None"]
    lines.append("</details>")
    return "\n".join(lines)


def propose():
    doc = json.load(open(PATH))
    p = json.load(open(f"{OUT}/proposals.json"))
    close = {c["id"] for c in p["close"]}
    for s in doc["stores"]:
        if s["id"] in close:
            s["closed"] = True
            s["tags"] = sorted(set(s["tags"]) | {"closed"})
            s["last_verified"] = TODAY
    doc["stores"] += p["add"]
    doc["count"] = len(doc["stores"])
    json.dump(doc, open(PATH, "w"), indent=1, ensure_ascii=False)
    open(PATH, "a").write("\n")
    print(f"proposed: {len(close)} closures, {len(p['add'])} new shops")


def mark_reports():
    """After the PR is open, mark the reports it lists as handled so they aren't listed again next month."""
    url, key = os.environ.get("SUPABASE_URL"), (os.environ.get("SUPABASE_SECRET_KEY") or "").strip()
    p = json.load(open(f"{OUT}/proposals.json"))
    ids = [r["id"] for r in p["reports"]]
    closed_ids = [c.get("report_id") for c in p["close"] if c.get("report_id")]
    ids += closed_ids
    if not (url and key and ids):
        return
    q = url.rstrip("/") + f"/rest/v1/store_requests?id=in.({','.join(map(str, ids))})"
    req = urllib.request.Request(q, data=json.dumps({"status": "done"}).encode(), method="PATCH", headers={
        **UA, **sb_headers(key), "Content-Type": "application/json"})
    urllib.request.urlopen(req, timeout=30)
    print(f"marked {len(ids)} reports as handled")


if __name__ == "__main__":
    {"auto": auto, "propose": propose, "mark_reports": mark_reports}[sys.argv[1] if len(sys.argv) > 1 else "auto"]()
