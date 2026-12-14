"""Adds Give / Sell details and "who runs it" labels to public/data/stores.json, and adds donation-only spots.
Safe to re-run: rules only fill fields that are missing, so hand edits in stores.json win.

  python3 scripts/enrich_give_sell.py

Fields it writes on a store:
  org_type: local_nonprofit | national_nonprofit | local_business | chain_business
  org_note: one line on where the money goes
  give: { accepts: [...], pickup: true|false|null, receipt: true|false|null, notes } or absent
  sell: { pays: "cash or store credit" | "consignment", buys: [...], notes } or absent
null means unknown: the app shows "Ask".
Sources (Dec 2026): giveit2goodwill.org FAQ, nashville.citycast.fm donate guide, nashvillemoms.com donate guide,
investigatewest.org "There's big business in thrift". Anything not in those is marked uncertain.
"""
import json, re, datetime

PATH = "public/data/stores.json"
TODAY = datetime.date.today().isoformat()

HOUSE = ["clothing", "shoes", "household", "books", "toys"]
RULES = [  # (name regex, org_type, org_note, give, sell)
    (r"^Goodwill Outlet", "local_nonprofit", "Goodwill Industries of Middle Tennessee: Nashville-based nonprofit with its own board; funds job training.",
     {"accepts": HOUSE + ["electronics"], "pickup": False, "receipt": True, "notes": "Outlet stores: confirm they take drop-offs before you go."}, None),
    (r"^Goodwill", "local_nonprofit", "Goodwill Industries of Middle Tennessee: Nashville-based nonprofit with its own board; funds job training.",
     {"accepts": HOUSE + ["electronics", "furniture"], "pickup": False, "receipt": True,
      "notes": "Laptops are the only computers taken. Working electronics only. Big appliances go to Donation Express centers."}, None),
    (r"^Habitat for Humanity ReStore", "local_nonprofit", "Run by the local Habitat affiliate; proceeds build homes in the county.",
     {"accepts": ["furniture", "appliances", "building materials", "household"], "pickup": True, "receipt": True,
      "notes": "Free pickup for large items (ground floor)."}, None),
    (r"^Salvation Army", "national_nonprofit", "The Salvation Army: national nonprofit; stores fund its rehab programs.",
     {"accepts": HOUSE + ["furniture"], "pickup": None, "receipt": True, "notes": ""}, None),
    (r"^ThriftSmart", "local_nonprofit", "ThriftSmart (The Thrift Alliance): Nashville nonprofit that funds local charities like Safe Haven Family Shelter.",
     {"accepts": HOUSE + ["furniture", "electronics", "appliances", "linens"], "pickup": True, "receipt": None,
      "notes": "Free scheduled pickup. Say a donation is for Safe Haven and families there earn store credit."}, None),
    (r"^America's Thrift", "chain_business", "For-profit chain (mostly private-equity owned); pays partner charities a share for donations.",
     {"accepts": HOUSE, "pickup": None, "receipt": None, "notes": "Donations are credited to a partner charity."}, None),
    (r"^Southern Thrift", "chain_business", "For-profit chain; buys donated goods collected by The Arc of Davidson County's pickup service.",
     None, None),
    (r"^(City Thrift|Music City Thrift)", "chain_business", "For-profit chain (Texas Thrift); charity beneficiaries unclear.", None, None),
    (r"^Hunts Thrift", "local_business", "Small local chain.", None, None),
    (r"^Plato's Closet", "chain_business", "For-profit franchise.", None,
     {"pays": "cash or store credit", "buys": ["teen & 20s clothing", "shoes", "accessories"], "notes": "Pays on the spot. Bring clean, current styles."}),
    (r"^Clothes Mentor", "chain_business", "For-profit franchise.", None,
     {"pays": "cash or store credit", "buys": ["women's clothing", "shoes", "handbags"], "notes": "Pays on the spot."}),
    (r"^Uptown Cheapskate", "chain_business", "For-profit franchise.", None,
     {"pays": "cash or store credit", "buys": ["clothing", "shoes", "accessories"], "notes": "Pays on the spot."}),
    (r"^(Once Upon A Child|Kid to Kid)", "chain_business", "For-profit franchise.", None,
     {"pays": "cash or store credit", "buys": ["kids' clothing", "toys", "baby gear"], "notes": "Pays on the spot; store credit is usually worth more."}),
    (r"^Buffalo Exchange", "chain_business", "For-profit chain.", None,
     {"pays": "cash or store credit", "buys": ["clothing", "shoes", "accessories"], "notes": "Pays on the spot; trade credit is worth more than cash."}),
    (r"^Edgehill Free Store", "local_nonprofit", "Free store: everything is free for neighbors who need it.",
     {"accepts": ["clothing", "household"], "pickup": None, "receipt": None, "notes": "Call ahead for what's needed now."}, None),
    (r"^GraceWorks", "local_nonprofit", "GraceWorks Ministries: Franklin nonprofit; funds food and housing help in Williamson County.",
     {"accepts": HOUSE + ["furniture", "appliances"], "pickup": True, "receipt": None,
      "notes": "Good or excellent condition only. Free pickup in Williamson County for large items. Never leave items outside."}, None),
    (r"^Pink Glitter", "local_nonprofit", "Nonprofit thrift supporting cancer patients.",
     {"accepts": ["women's clothing", "kids' clothing", "accessories"], "pickup": None, "receipt": None, "notes": ""}, None),
    (r"^Ladies of Charity", "local_nonprofit", "Ladies of Charity Nashville: funds its emergency assistance office.",
     {"accepts": ["clothing", "household"], "pickup": None, "receipt": None, "notes": ""}, None),
    (r"^This-N-That", "local_nonprofit", "Funds the Child Development Program at St. Luke's Community House.",
     {"accepts": ["clothing"], "pickup": None, "receipt": None, "notes": "Clean, undamaged clothing for all ages."}, None),
]

NEW_SPOTS = [  # donation-only places (not shops). Coordinates get filled by the geocoder workflow.
    {"name": "Nashville Rescue Mission Donation Center", "address": "616 7th Ave S", "city": "Nashville", "zip": "37203",
     "hours": "Mon-Sat 7am-7pm", "website": "https://nashvillerescuemission.org/gifts-in-kind",
     "org_type": "local_nonprofit", "org_note": "Nashville nonprofit serving people experiencing homelessness.",
     "give": {"accepts": ["clothing", "shoes", "household", "hygiene items"], "pickup": None, "receipt": True,
              "notes": "Check their current needs list before you go."}},
    {"name": "Dress for Success Nashville (YWCA)", "address": "1608 Woodmont Blvd", "city": "Nashville", "zip": "37215",
     "hours": "", "website": "",
     "org_type": "local_nonprofit", "org_note": "YWCA Nashville: work clothes for women entering jobs.",
     "give": {"accepts": ["women's work clothes", "shoes", "purses", "jewelry", "scrubs"], "pickup": False, "receipt": None,
              "notes": "By appointment only. On hangers, under 5 years old, up to 25 items."}},
    {"name": "Outreach Thrift Store", "address": "338 SE Broad St Ste A", "city": "Murfreesboro", "zip": "37130",
     "hours": "", "website": "", "types": ["thrift"], "categories": ["clothing", "home"], "tags": ["charity"],
     "org_type": "local_nonprofit", "org_note": "Local charity thrift.",
     "give": {"accepts": ["clothing", "household"], "pickup": False, "receipt": None, "notes": "Donate in person during store hours, or at their drop boxes."}},
]

# Shown in Give mode as a "Free pickup" box (no single map location).
PICKUP_SERVICES = [
    {"name": "The Arc of Davidson County Pick Up", "phone": "615-248-4112", "url": "",
     "takes": "Clothes, tools, dishes, books, games, bikes", "note": "Free pickup; supports people with disabilities."},
    {"name": "ThriftSmart", "phone": "", "url": "https://thriftsmart.com", "takes": "Clothes, housewares, furniture, appliances",
     "note": "Free scheduled pickup across Nashville."},
    {"name": "Habitat for Humanity ReStore", "phone": "", "url": "",
     "takes": "Furniture, appliances, building materials", "note": "Free pickup for large items."},
    {"name": "GraceWorks", "phone": "", "url": "", "takes": "Furniture, appliances",
     "note": "Free pickup in Williamson County."},
]


def main():
    doc = json.load(open(PATH))
    stores = doc["stores"]
    n = {"org": 0, "give": 0, "sell": 0}
    for s in stores:
        for rx, org, note, give, sell in RULES:
            if re.search(rx, s["name"]):
                if "org_type" not in s:
                    s["org_type"], s["org_note"] = org, note
                    n["org"] += 1
                if give and "give" not in s:
                    s["give"] = give
                    n["give"] += 1
                if sell and "sell" not in s:
                    s["sell"] = sell
                    n["sell"] += 1
                break
        else:
            charity = "charity" in s["tags"] or "charity_resale" in s["types"]
            if "org_type" not in s:
                s["org_type"] = "local_nonprofit" if charity else ("chain_business" if "chain" in s["tags"] else "local_business")
                s["org_note"] = "Local charity thrift." if charity else "Independent local shop."
                s.setdefault("uncertain_fields", []).append("org_type")
                n["org"] += 1
            if charity and "give" not in s:
                s["give"] = {"accepts": ["clothing", "household"], "pickup": None, "receipt": None, "notes": "Call ahead for large items."}
                n["give"] += 1
            if "sell" not in s and ("consignment" in s["types"] or "buys_clothes" in s["tags"]):
                cons = "consignment" in s["types"]
                s["sell"] = {"pays": "consignment" if cons else "cash or store credit",
                             "buys": s["categories"][:4] or ["clothing"],
                             "notes": "Paid when your item sells; ask about their split and intake days." if cons else "Call ahead for buying hours."}
                n["sell"] += 1
    have = {(s["name"].lower(), s["address"].lower()) for s in stores}
    next_n = max(int(s["id"].split("-")[1]) for s in stores) + 1
    for spot in NEW_SPOTS:
        if (spot["name"].lower(), spot["address"].lower()) in have:
            continue
        types = spot.pop("types", ["donation_center"])
        stores.append({
            "id": f"tn-{next_n:04d}", "slug": re.sub(r"[^a-z0-9]+", "-", spot["name"].lower()).strip("-"), "name": spot["name"],
            "types": types, "is_vintage": False, "is_thrift": "thrift" in types, "price_level": "$",
            "categories": spot.pop("categories", []), "address": spot["address"], "city": spot["city"], "state": "TN", "zip": spot["zip"],
            "lat": None, "lng": None, "needs_geocode": True, "hours": spot["hours"], "website": spot["website"], "phone": "",
            "tags": spot.pop("tags", []), "approx_drive_min_est": None, "source": ["guides"],
            "source_url": "https://nashvillemoms.com/places-donate-used-clothes-toys-household-goods-around-nashville/",
            "last_verified": TODAY, "uncertain_fields": ["hours"], "notes": "",
            "org_type": spot["org_type"], "org_note": spot["org_note"], "give": spot["give"],
        })
        next_n += 1
        n["new"] = n.get("new", 0) + 1
    doc["count"] = len(stores)
    doc["pickup_services"] = PICKUP_SERVICES
    json.dump(doc, open(PATH, "w"), indent=1, ensure_ascii=False)
    open(PATH, "a").write("\n")
    print(n)


if __name__ == "__main__":
    main()
