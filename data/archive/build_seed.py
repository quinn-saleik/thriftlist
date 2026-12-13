import csv, json, re, os

OUT = "/mnt/project-files/thriftmap-data/"
VERIFIED = "2026-12-13"

DRIVE = {"Nashville":15,"Antioch":20,"Madison":15,"Old Hickory":20,"Hermitage":20,"Goodlettsville":20,
 "Hendersonville":25,"Gallatin":35,"White House":30,"Springfield":35,"Joelton":20,"Clarksville":50,
 "Dickson":40,"Franklin":25,"Brentwood":20,"Nolensville":25,"Spring Hill":35,"Columbia":50,
 "Murfreesboro":35,"Smyrna":25,"Readyville":50,"Woodbury":60,"Lebanon":35,"Mt. Juliet":25,
 "Shelbyville":60,"Lewisburg":60,"Beechgrove":55,"Guthrie":60,"Bellevue":20}

# source keys -> URLs
SRC = {
 "atlas":"https://thriftshopatlas.com/tennessee/",
 "gw":"https://giveit2goodwill.org/locations/category/retail-stores/",
 "gwo":"https://giveit2goodwill.org/outlet/",
 "habitat":"https://www.habitat.org/local/restore?zip=37210",
 "trail":"https://www.tennesseeantiquetrail.com/Region/Middle-Tennessee-Region/",
 "amf":"https://antiquemallfinder.com/tennessee/antique-malls/",
 "notes":"https://notesonnashville.com/things-to-do/shopping/retro-vintage-boutiques-thrift-shops/",
 "lexy1":"https://lexysilverstein.com/blog/lex-in-the-city-east-nashville-second-hand-thrift-guide/",
 "lexy2":"https://lexysilverstein.com/blog/lex-in-the-city-east-nashville-secondhand-guide-part-ii/",
 "sbv":"https://styleblueprint.com/everyday/nashville-vintage-stores/",
 "sbt":"https://styleblueprint.com/everyday/nashville-thrift-stores/",
 "loc8":"https://www.loc8nearme.com/tennessee/nashville/used-vintage-and-consignment/",
 "paste":"https://www.pastemagazine.com/style/vintage/4-of-the-best-vintage-stores-in-east-nashville",
 "cui":"https://www.cuindependent.com/best-thrift-stores-in-nashville/",
 "clv":"https://clarksvillenow.com/local/explore-thrift-shopping-and-antiquing-in-clarksville",
 "yp":"https://www.yellowpages.com/brentwood-tn/platos-closet",
 "vf":"https://visitfranklin.com/blog/the-best-thrift-stores-vintage-shops-in-franklin-tennessee/",
 "cl":"https://citylifestyle.com/articles/the-unique-antique",
 "clh":"https://citylifestyle.com/articles/repurposing-and-reuse-in-the-city-by-the-lake",
 "closo":"https://closo.co/tools/registry/places/thrift-stores/in/tn/madison",
 "fair":"https://www.thefairgroundsnashville.gov/fleamarket",
 "ts":"https://thriftsmart.com/",
 "atx":"https://menafn.com/1112030395/AMERICAs-THRIFT-STORES-BRINGS-MORE-FINDS-MORE-STYLE-AND-MORE-VALUE-TO-CLARKSVILLE",
 "unearth":"https://unearththevoyage.com/this-lebanon-tennessee-flea-market-opens-at-midnight-and-is-worth-the-weekend-drive-fbd7c603/",
 "vandy":"https://vanderbilthustler.com/2023/12/17/a-vanderbilt-students-guide-to-thrifting-treasures-in-music-city/",
 "sbc":"https://styleblueprint.com/nashville/everyday/best-consignment-shops-in-nashville/",
 "nguru_starland":"https://nashvilleguru.com/businesses/starland-vintage-unusual",
 "mcv":"https://www.musiccityvtg.com/pages/visit-us-east-nashville",
 "ssv":"https://www.starstruckvintage.com/",
 "gsv":"https://www.garagesalevintage.com/nashville-1",
 "dfind":"https://shopdesignerfinds.com/",
 "hz":"https://hipzipper.com/",
 "bsv":"https://blackshagvintage.com/pages/flagship",
 "hch":"https://highclasshillbilly.com/pages/hours-and-location",
 "paloma":"https://palomavintagegoods.com",
 "dash":"https://dashwoodtn.com",
 "shm":"https://springhillantiquemall.com",
 "tnvac":"https://www.tnvacation.com/local/nashville-goodbuy-girls",
 "nivessa":"https://nivessa.com/antique_store/united-states/tn/nashville",
 "nivessa_g":"https://nivessa.com/antique_store/united-states/tn/goodlettsville",
 "nivessa_mj":"https://nivessa.com/antique_store/united-states/tn/mt-juliet",
 "opry":"https://www.opry.com/story/explore-east-nashville-s-vintage-clothing-trail",
 "greenm":"https://www.greenmatters.com/style/thrift-stores-nashville",
 "citycast":"https://nashville.citycast.fm/best/thrift-stores-nashville",
 "sustainable":"https://www.sustainablejungle.com/thrift-stores-nashville/",
}

rows = []
def S(name, types, price, cats, addr, city, zp="", lat=None, lng=None, hours="", web="", phone="",
      tags="", src="atlas", unc="", notes=""):
    rows.append(dict(name=name, types=types, price_level=price, categories=cats, address=addr, city=city,
        state="KY" if city=="Guthrie" else "TN", zip=zp, lat=lat, lng=lng, hours=hours, website=web, phone=phone,
        tags=tags, approx_drive_min_est=DRIVE.get(city, ""), source=src,
        source_url=" ; ".join(SRC[s] for s in src.split("+")), last_verified=VERIFIED,
        uncertain_fields=unc, notes=notes))

GWH = "Mon-Sat 9am-8pm; Sun 10am-6pm (chain-wide)"
GWW = "https://giveit2goodwill.org"
GW = dict(types="thrift", price="$", cats="clothing|home|furniture|books|electronics", hours=GWH, web=GWW, tags="charity|chain")
def G(label, addr, city, zp, lat, lng, phone, unc="hours", notes=""):
    S(f"Goodwill ({label})", GW["types"], "$", GW["cats"], addr, city, zp, lat, lng, GWH, GWW, phone, "charity|chain", "gw+atlas" if lat else "gw", unc + ("" if lat else "|lat|lng"), notes)

# ---------- Goodwill (official retail list, 33 stores; in-range subset) ----------
G("Bellevue","7663 Hwy 70 S","Nashville","37221",36.07767,-86.95253,"615-981-8810")
G("Berry Hill","780 Berry Rd","Nashville","37204",None,None,"615-383-7190",notes="Outlet store at same address")
G("Brentwood / Mill Creek","6708 Nolensville Rd","Brentwood","37027",35.99933,-86.68974,"615-346-1696")
G("North Nolensville Pike","5429 Nolensville Pike","Nashville","37211",36.05071,-86.71515,"615-742-4151")
G("Hermitage","4101 Lebanon Pike","Hermitage","37076",36.19794,-86.61835,"615-871-4463")
G("Madison / Rivergate","2101 Gallatin Pike N","Madison","37115",36.30196,-86.69093,"615-859-4473",notes="Large store; City Cast notes good art & dresses")
G("Mt. Juliet","1985 Providence Pkwy","Mt. Juliet","37122",36.165,-86.51655,"615-288-2367")
G("Hendersonville / Indian Lake","205A Indian Lake Blvd","Hendersonville","37075",36.31901,-86.60274,"615-346-1808")
G("Gallatin","670B Nashville Pike","Gallatin","37066",36.38321,-86.46299,"615-452-7886")
G("White House","2910A US-31W","White House","37188",None,None,"615-749-6057")
G("Springfield","2008 Memorial Blvd","Springfield","37172",36.49573,-86.8776,"615-384-4873")
G("Franklin / Hillsboro Rd","595 Hillsboro Rd","Franklin","37064",35.93213,-86.88057,"615-794-7704",notes="Good for name brands (City Cast)")
G("Franklin / Murfreesboro Rd","1203 Murfreesboro Rd Ste 135","Franklin","37067",35.91763,-86.82946,"615-346-1651")
G("Spring Hill","1008 Nasdaq St","Spring Hill","37174",35.7721,-86.91438,"615-392-7766")
G("Columbia","405 James M Campbell Blvd S","Columbia","38401",35.59053,-87.05053,"931-548-3338")
G("Murfreesboro / S Church","2955 S Church St","Murfreesboro","37127",35.78861,-86.39939,"615-346-1812")
G("Murfreesboro / Memorial","710 Memorial Blvd","Murfreesboro","37129",35.85222,-86.39533,"615-898-0998")
G("Smyrna","201 S Lowry St","Smyrna","37167",35.97781,-86.5134,"615-346-1801")
G("Lebanon","1414 W Main St","Lebanon","37087",36.21509,-86.3282,"")
G("Dickson","541 TN-46 S","Dickson","37055",36.06045,-87.37328,"615-740-9655")
G("Shelbyville","108 Lane Pkwy","Shelbyville","37160",35.48687,-86.46111,"931-680-6883")
G("Lewisburg","130 The Acres","Lewisburg","37091",None,None,"931-359-7484","hours|zip")
G("Clarksville / Madison St","1945A Madison St","Clarksville","37043",36.51646,-87.29881,"931-920-5490")
G("Clarksville East","2850 Wilma Rudolph Blvd","Clarksville","37040",None,None,"")
G("Clarksville / Tiny Town","2001 Needmore Rd","Clarksville","37040",None,None,"931-241-4599","hours|zip")
S("Goodwill Outlet (Berry Road)","thrift|bins_outlet","$","clothing|home|books|furniture","780 Berry Rd","Nashville","37204",None,None,
  "Mon-Sat 8am-7pm; Sun 10am-6pm","https://giveit2goodwill.org/outlet/","615-346-1600","charity|chain|by_the_pound","gwo","lat|lng",
  "Bins: $1.49/lb general, $0.59/lb books")
S("Goodwill Outlet (Cockrill Bend)","thrift|bins_outlet","$","clothing|home|books|furniture","7237 Cockrill Bend Blvd","Nashville","37209",36.16814,-86.88843,
  "Mon-Sat 8am-6pm; Sun 10am-6pm","https://giveit2goodwill.org/outlet/","615-425-3894","charity|chain|by_the_pound","gwo+atlas","",
  "Bins: $1.49/lb general, $0.59/lb books")

# ---------- Big thrift chains ----------
S("ThriftSmart (Nolensville Pike)","thrift","$","clothing|home|furniture|books|kids","4890 Nolensville Pike","Nashville","37211",36.06387,-86.71598,
  "Mon-Sat 9am-8pm; Sun 12-6pm","https://thriftsmart.com","615-833-8200","charity|half_price_days","ts+atlas+sbt","",
  "100% of profits to local charities; strict quality control; color-tag sales")
S("ThriftSmart (Rivergate)","thrift","$","clothing|home|furniture|books|kids","2117 Gallatin Pike N","Madison","37115",36.30257,-86.68916,
  "Mon-Sat 9am-8pm; Sun 12-6pm","https://thriftsmart.com","615-833-8200","charity|half_price_days","ts+closo","")
S("Music City Thrift (Nolensville Pike)","thrift","$","clothing|home|furniture|toys","3780 Nolensville Pike","Nashville","37211",36.08913,-86.73091,
  "Mon-Sat 9am-9pm; Sun 11am-6pm","https://buythrift.com","615-445-7818","chain|half_price_days","atlas+sbt","hours",
  "Weekly specials & discount days via newsletter; same operator as City Thrift")
S("Music City Thrift (Madison)","thrift","$","clothing|home|furniture","1150 Gallatin Pike S","Madison","37115",36.24972,-86.72089,
  "","https://buythrift.com","615-860-0267","chain|half_price_days","atlas","hours|address","Other sources list a bin store at this address; confirm still open")
S("City Thrift (Smyrna)","thrift","$","clothing|home|furniture","325 N Lowry St","Smyrna","37167",35.99274,-86.52568,"","https://buythrift.com","615-751-0054","chain|half_price_days","atlas","hours")
S("City Thrift (Clarksville)","thrift","$","clothing|home|furniture","1842 Wilma Rudolph Blvd","Clarksville","37040",36.55577,-87.32267,"","https://buythrift.com","931-645-1816","chain|half_price_days","atlas+clv","hours|address","ClarksvilleNow lists 1846")
S("America's Thrift Stores (Madison)","thrift","$","clothing|home|furniture","1655 Gallatin Pike N","Madison","37115",36.29382,-86.69879,"","https://americasthrift.com","615-647-6681","chain","closo","hours")
S("America's Thrift Stores (Murfreesboro)","thrift","$","clothing|home|furniture","1030 Dr. Martin Luther King Jr. Blvd","Murfreesboro","37130",35.83498,-86.37623,"","https://americasthrift.com","629-218-0806","chain","closo","hours")
S("America's Thrift Stores (Clarksville)","thrift","$","clothing|home|furniture","700 N Riverside Dr Ste D-12","Clarksville","37040",None,None,"","https://americasthrift.com","","chain","atx","hours|lat|lng","Opened Dec 2, 2026 (6th TN store; other TN locations not yet captured)")
for nm,a,z,lat,lng,ph,u in [("Charlotte Ave","5010 Charlotte Ave","37209",36.15217,-86.84778,"615-292-1807",""),
  ("Metroplex","412 Metroplex Dr","37211",36.08796,-86.69437,"615-833-1319",""),
  ("Donelson / Old Lebanon Pike","2710 Old Lebanon Pike","37214",36.17027,-86.66755,"615-872-0499",""),
  ("Nolensville Pike","4870 Nolensville Pike","37211",36.06467,-86.71601,"615-331-6347","address")]:
    S(f"Southern Thrift ({nm})","thrift","$","clothing|home|furniture|records",a,"Nashville",z,lat,lng,"","https://www.huntsthrift.com",ph,"chain|half_price_days","atlas+sbt",("hours|"+u).strip("|"),"$1 days & color-tag sales")
S("Hunts Thrift (Columbia)","thrift","$","clothing|home|furniture","2211 Carmack Blvd","Columbia","38401",35.59132,-87.04015,"","https://www.huntsthrift.com","931-286-3007","chain","atlas","hours")

# ---------- Habitat ReStores ----------
for nm,a,c,z,lat,lng,ph,h in [
 ("Nashville","414 Harding Pl","Nashville","37211",36.08011,-86.72865,"615-942-1291","Tue-Sat 9am-5pm"),
 ("Williamson-Maury","1725 Columbia Ave Ste 110","Franklin","37064",35.90086,-86.87195,"615-690-8094","Tue-Fri 10am-6pm; Sat 10am-5pm"),
 ("Sumner County","327 Sumner Hall Dr","Gallatin","37066",36.38331,-86.46505,"615-230-3032","Tue-Fri 9am-5pm; Sat 9am-4pm"),
 ("Wilson","200 Granville Dr","Lebanon","37090",36.18057,-86.30418,"615-964-6599","Tue-Sat 9am-5pm"),
 ("Rutherford County","850 Dr. Martin Luther King Jr. Blvd","Murfreesboro","37130",None,None,"615-849-5994",""),
 ("Dickson","223 Dickson Plaza Dr","Dickson","37055",None,None,"615-446-4385",""),
 ("Montgomery County","404 Madison St","Clarksville","37040",None,None,"931-645-4242","")]:
    S(f"Habitat for Humanity ReStore ({nm})","charity_resale","$","furniture|home|building_materials|appliances",a,c,z,lat,lng,h,"https://www.habitat.org/restore",ph,"charity|chain","habitat"+("+atlas" if lat else ""),"" if (lat and h) else ("hours|lat|lng" if not lat else "hours"))

# ---------- Salvation Army ----------
S("Salvation Army Family Store (Murfreesboro)","thrift","$","clothing|home|furniture","125 S Front St","Murfreesboro","37130",35.84561,-86.39503,"","https://www.salvationarmyusa.org","615-624-8213","charity|chain","atlas","hours")
S("Salvation Army Family Store (Clarksville)","thrift","$","clothing|home|furniture","210 Kraft St","Clarksville","37040",36.54182,-87.34519,"","https://salvationarmytennessee.org/clarksville/family-store/","931-553-8494","charity|chain","atlas+clv","hours")

# ---------- Resale chains ----------
for nm,t,a,c,z,lat,lng,ph,w,h,u in [
 ("Plato's Closet (White Bridge)","resale","72 White Bridge Pike","Nashville","37205",36.13027,-86.85188,"615-353-5006","https://www.platoscloset.com/location/nashville-tn-white-bridge/","",""),
 ("Plato's Closet (Hickory Hollow)","resale","835 Bell Rd","Antioch","37013",36.05094,-86.65042,"615-717-0717","https://www.platoscloset.com","",""),
 ("Plato's Closet (Madison)","resale","2135 Gallatin Pike N","Madison","37115",None,None,"615-851-1101","https://www.platoscloset.com","",""),
 ("Plato's Closet (Cool Springs)","resale","1731 Mallory Ln Ste 107","Brentwood","37027",35.96112,-86.81704,"615-309-8906","https://www.platoscloset.com/location/brentwood-tn-cool-springs/","",""),
 ("Plato's Closet (Murfreesboro)","resale","429 N Thompson Ln","Murfreesboro","37129",35.85432,-86.43091,"615-896-8511","https://www.platoscloset.com/location/murfreesboro-tn/","",""),
 ("Plato's Closet (Clarksville)","resale","116 Morris Rd","Clarksville","37040",36.59189,-87.28724,"931-542-9894","https://shopplatosclosetclarksville.com/","",""),
 ("Clothes Mentor (Madison)","resale","2129 Gallatin Pike N","Madison","37115",36.30313,-86.68923,"615-559-1066","https://www.clothesmentor.com","",""),
 ("Clothes Mentor (Clarksville)","resale","2714 Wilma Rudolph Blvd","Clarksville","37040",36.58407,-87.29944,"931-802-8665","https://clarksvilletn.clothesmentor.com/","Mon-Fri 11am-7pm; Sat 11am-6pm; Sun closed",""),
 ("Uptown Cheapskate (Murfreesboro)","resale","1960 Old Fort Pkwy","Murfreesboro","37129",35.84958,-86.42563,"615-809-2324","https://www.uptowncheapskate.com/location/murfreesboro","Mon-Sat 10am-8pm; Sun 1-6pm",""),
 ("Kid to Kid (Brentwood)","resale|kids","95 Seaboard Ln","Brentwood","37027",None,None,"615-309-0903","https://kidtokid.com","",""),
 ("Kid to Kid (Murfreesboro)","resale|kids","155 Mall Circle Dr","Murfreesboro","37129",35.84941,-86.42172,"615-396-0401","https://kidtokid.com/location/murfreesboro/","Mon-Sat 9am-8pm; Sun 12-7pm",""),
 ("Once Upon A Child (Franklin)","resale|kids","7090 Bakers Bridge Ave","Franklin","37067",35.96216,-86.81424,"615-790-8081","https://www.onceuponachild.com","",""),
 ("Once Upon A Child (Antioch)","resale|kids","5364 Mt View Rd","Antioch","37013",36.04689,-86.64846,"615-731-7409","https://www.onceuponachild.com","",""),
 ("Once Upon A Child (Murfreesboro)","resale|kids","1734 W Northfield Blvd","Murfreesboro","37129",35.87096,-86.41391,"615-907-0500","https://www.onceuponachild.com","",""),
 ("Once Upon A Child (Clarksville)","resale|kids","2728 Wilma Rudolph Blvd","Clarksville","37040",36.58472,-87.29923,"931-645-9346","https://www.onceuponachild.com/locations/clarksville-tn","",""),
 ("Buffalo Exchange","resale|vintage","2214 Elliston Pl","Nashville","37203",36.15094,-86.8047,"615-327-3415","https://buffaloexchange.com/location/elliston-place-nashville/","Daily 11am-8pm","")]:
    cats = "kids|toys|clothing" if "kids" in t else "clothing|shoes|accessories"
    S(nm,t,"$$",cats,a,c,z,lat,lng,h,w,ph,"chain|buys_clothes","atlas+yp" if lat else "yp",("" if h else "hours")+("" if lat else "|lat|lng"))

# ---------- East Nashville / North Nashville vintage ----------
V = "vintage"
for nm,t,p,cats,a,z,lat,lng,h,w,ph,tags,src,u,n in [
 ("Lykke Haus Curated Vintage","vintage","$$$","clothing|furniture|home|records|art","490 E Trinity Ln","37207",None,None,"","https://instagram.com/lykke_haus_vintage","","curated|multi_vendor","sbv+lexy2","hours|lat|lng","Showroom-style; MCM furniture, glassware, plants"),
 ("Anaconda Vintage","vintage","$$","clothing|shoes|jewelry|home","1062 E Trinity Ln Ste 101","37216",None,None,"","https://www.anacondavintage.com","615-864-8635","curated","notes+lexy2+loc8","hours|lat|lng","Behind Grimey's; card/Apple Pay only (no cash); outdoor sale racks"),
 ("Lucky Stars Vintage Collective","vintage","$$","clothing|western|jewelry","1086 E Trinity Ln","37216",None,None,"","","","curated|multi_vendor","lexy2","hours|lat|lng|website",""),
 ("Cherry Picked","vintage","$$","clothing|accessories","341 Douglas Ave Ste 101","37207",36.19382,-86.76365,"Sun 10-6; Mon 11-5; Tue closed; Wed-Fri 11-5; Sat 10-6","http://cherrypickednashville.com/","615-578-2879","curated","atlas+lexy2","",""),
 ("Garage Sale Vintage (East Nashville)","vintage","$$","clothing|records","1100 Douglas Ave","37207",None,None,"","https://garagesalevintage.com","","curated|bar","cui+notes","hours|lat|lng|status","POSSIBLY CLOSED: store site lists only the downtown location"),
 ("Backslide Vintage","vintage","$$","clothing|denim|records","4606 Gallatin Pike","37216",None,None,"","https://instagram.com/backslidevintage","615-649-8562","","notes+lexy2+loc8","hours|lat|lng","Cheaper than most EN boutiques"),
 ("High Class Hillbilly","vintage","$$$","clothing|western|boots|hats","4604 Gallatin Pike","37216",None,None,"Daily 11am-5pm","https://highclasshillbilly.com","","curated","hch+opry","lat|lng|phone","Luxury tier; e.g. $175-$400 statement pieces"),
 ("Old Made Good (OMG)","vintage","$$","clothing|jewelry|furniture|art|home","3701B Gallatin Pike","37216",36.21351,-86.73178,"","http://www.oldmadegoodnashville.com","615-432-2882","curated|upcycled","atlas+paste","hours","Clearance racks"),
 ("East Nashville Antiques & Vintage","antique_mall|vintage","$$","furniture|home|collectibles|clothing","3407 Gallatin Pike","37216",None,None,"","https://instagram.com/eastnashvilleantiques","615-649-8851","multi_vendor","sbv+notes+loc8","hours|lat|lng","10,000+ sq ft of booths"),
 ("Farmhouse Art & Antiques","antique_shop|vintage","$$","furniture|art|home","3621B Gallatin Pike","37216",None,None,"","","615-262-7879","","loc8","hours|lat|lng|website",""),
 ("Paloma Vintage Goods","vintage","$$$","home|decor","4106 Gallatin Pike","37216",None,None,"Tue-Fri 10am-5pm; Sat-Sun 9am-5pm (Mon unlisted)","https://palomavintagegoods.com","","curated","paloma+sbv","lat|lng|phone","Moved: store site gives 4106 Gallatin Pike (older guide: 3109)"),
 ("Torres Vintage","vintage","$$$","clothing|denim|workwear","3111 Gallatin Pike","37216",None,None,"","https://www.torresvintage.com","","curated","notes+lexy1","hours|lat|lng",""),
 ("The Bowery Vault","vintage","$$","clothing|denim|western|tees","2905-C Gallatin Pike (2nd floor)","37216",None,None,"","https://theboweryvault.com","","curated|live_music","notes+opry","hours|lat|lng",""),
 ("Music City Vintage","vintage","$$","clothing|tees|sneakers|collectibles","1006 Fatherland St Ste 305","37206",None,None,"Mon 11-5; Tue-Wed closed; Thu-Sat 11-5; Sun 12-5","https://www.musiccityvtg.com","","curated","mcv+lexy1","lat|lng","Address/hours from store site"),
 ("Ellie Monster","vintage","$$","clothing|accessories","1006 Fatherland St Unit 208","37206",None,None,"","http://elliemonster.com","615-295-6248","","loc8+opry","hours|lat|lng",""),
 ("Rusty Rats Antiques & Vintage","vintage|antique_shop","$$","collectibles|home|clothing","1006 Fatherland St Ste 105A","37206",None,None,"","","615-797-8834","","loc8","hours|lat|lng|website",""),
 ("Black Shag Vintage","vintage","$$$","clothing|tees|leather|denim|records","1220 Gallatin Ave","37206",None,None,"Mon-Sat 11am-7pm; Sun 12-5pm","https://blackshagvintage.com","615-626-1606","curated","bsv+vandy","lat|lng","Highest price tier; jeans often $100+; in a 1930s firehouse"),
 ("Nthng Prsnl","vintage","$$","clothing","1003 Gallatin Ave","37206",36.18848,-86.74592,"","http://nthngprsnl.shop/","619-277-5982","","atlas","types|price_level|hours","Listed in thrift directory; shop type unconfirmed"),
 ("Star Struck Vintage","vintage","$$$","clothing|western|boots|tees|kids","604 Gallatin Ave Ste 100","37206",None,None,"","https://www.starstruckvintage.com","615-679-9675","curated","ssv+paste+lexy1","hours|lat|lng","1920s-80s; address confirmed on store site"),
 ("Goodbuy Girls","vintage","$$$","western|boots|jewelry|tees","1108 Woodland St Unit E","37206",None,None,"Mon & Wed-Sat 12-6pm; Sun 12-5pm; Tue by appointment","https://goodbuygirlsnashville.com","","curated","tnvac+paste+lexy1","lat|lng|phone",""),
 ("Rerun Buy/Sell/Trade","resale|vintage","$","clothing|denim|shoes","1108 Woodland St","37206",None,None,"","","","buys_clothes","lexy2","hours|lat|lng|website",""),
 ("The Hip Zipper","vintage","$$","clothing|boots|hats|eyewear","1008 Forrest Ave Ste A","37206",None,None,"Daily 11am-7pm; Tue closed","https://hipzipper.com","615-228-1942","curated","hz+paste+lexy1","lat|lng","Oldest all-vintage shop in Nashville (since 1999)"),
 ("Talk Nice Shop","vintage","$$$","clothing|denim|home","730 McFerrin Ave","37206",None,None,"","","","curated","lexy1","hours|lat|lng|website",""),
 ("Local Honey (East)","vintage","$$","clothing","519 Gallatin Ave","37206",None,None,"","http://www.lhnashville.com","","","paste","hours|lat|lng|types","Vintage + salon; confirm still selling vintage"),
 ("Relik Vintage","vintage","$$","clothing|tees|sports","1306 McGavock Pike","37216",None,None,"","https://www.relikvintage.com","","curated","cui+opry","address|hours|lat|lng","Address from a low-confidence source"),
 ("Ugly Duck Vintage","vintage","$$","clothing","2628 Old Lebanon Pike Ste C","37214",None,None,"","","615-200-8770","","loc8","hours|lat|lng|website",""),
 ("TenThirtyFive","resale|thrift","$$","clothing|home","208A McGavock Pike","37214",36.16782,-86.68072,"Tue-Sat 10am-5pm","https://www.tenthirtyfive.net","615-805-6862","curated","atlas+sustainable","","Higher-end brands"),
 ("Thrift Store 707","thrift","$","clothing|home","707 E Trinity Ln","37207",36.20509,-86.75152,"","","615-573-9998","","atlas","hours|website",""),
 ("Pink Glitter Thrift Boutique","thrift","$","clothing|kids","3854 Dickerson Pike Ste C","37207",36.26658,-86.75697,"","https://pinkglitter.org","615-358-7465","charity","atlas+loc8","hours","Supports cancer patients"),
 ("Fanny's House of Music","vintage","$$$","instruments","1101 Holly St","37206",None,None,"","","615-750-5746","curated","loc8","hours|lat|lng|website|types","Vintage & new guitars/gear"),
]:
    S(nm,t,p,cats,a,"Nashville",z,lat,lng,h,w,ph,tags,src,u,n)

S("Live True Vintage","vintage","$$","clothing|kids","103 22nd St","Old Hickory","37138",None,None,"","https://instagram.com/livetruevintage","615-578-0527","","notes+loc8","hours|lat|lng|status","Former Gallatin Rd location permanently closed (Nashville Guru); confirm Old Hickory shop open")

# ---------- Rest of Nashville ----------
for nm,t,p,cats,a,z,lat,lng,h,w,ph,tags,src,u,n in [
 ("Garage Sale Vintage (Fifth + Broadway)","vintage","$$","clothing|records","5040 Broadway Ste 108-A","37203",36.16079,-86.78036,"","https://garagesalevintage.com/nashville-1","615-891-7635","curated|bar","gsv+atlas","hours","Fifth + Broadway complex; address confirmed on store site"),
 ("Starland Vintage & Unusual","vintage","$$","furniture|home|books|games|clothing|boots|collectibles","2110 8th Ave S","37204",36.13164,-86.7789,"","https://instagram.com/starlandemporium","629-777-7827","curated","loc8+notes+sbv+nguru_starland","hours|phone","Address confirmed (Nashville Guru, Nivessa). Coords from same-address listing. Alt phone 615-292-1958. Clothing mostly $30+, novelties cheap"),
  ("Savant Vintage","vintage","$$$","clothing|curiosities","2302 12th Ave S","37204",None,None,"","https://instagram.com/savantvintage","615-385-0856","curated","notes+loc8+vandy","hours|lat|lng","Steep prices"),
 ("Patina + Co.","antique_shop","$$$","furniture|art|home","2535 8th Ave S","37204",None,None,"","https://patinaandco.com","","curated","sbv","hours|lat|lng","European wood furniture"),
 ("GasLamp Antiques","antique_mall","$$","furniture|home|books|art|jewelry","100 Powell Pl Ste 200","37204",None,None,"Mon-Sat 10am-6pm; Sun 12-6pm","https://gaslampantiques.com","615-297-2224","multi_vendor","amf+trail+sbv","lat|lng",""),
 ("GasLamp Too","antique_mall","$$","furniture|home|books|art|jewelry","128 Powell Pl","37204",None,None,"Mon-Sat 10am-6pm; Sun 12-6pm","https://gaslampantiques.com","615-292-2250","multi_vendor","amf+trail+sbv","lat|lng",""),
 ("Southeastern Salvage Home Emporium","salvage","$","home|building_materials|furniture","2728 Eugenia Ave Ste 109","37211",None,None,"","https://southeasternsalvage.com","","","sbv+atlas","hours|lat|lng|types","Mostly surplus/closeout; included as salvage"),
 ("Dashwood Vintage & Flora","vintage","$$$","furniture|home|plants|pottery","2416 Music Valley Dr Ste 115","37214",None,None,"Wed-Sun 10am-4pm; Mon-Tue closed","https://dashwoodtn.com","615-712-7091","curated","dash+sbv","lat|lng|phone","MCM furniture"),
 ("Music Valley Antiques & Marketplace","antique_mall","$$","furniture|collectibles|music","2416 Music Valley Dr Ste 126","37214",None,None,"","https://musicvalleyantiques.com","615-557-6560","multi_vendor","sbv+trail","hours|lat|lng","~50 booths near Opry"),
 ("Wicked Ollie's","vintage","$$","clothing|western|kitsch","2416 Music Valley Dr","37214",None,None,"","https://facebook.com/wickedolliesvintage","","","notes","hours|lat|lng|address",""),
 ("Vinterest","antique_shop|vintage","$$","home|decor|upcycled","2416 Music Valley Dr","37214",None,None,"","https://vinterestantiques.com","","","notes","hours|lat|lng|address",""),
 ("Bits & Pieces (Germantown)","vintage|antique_shop","$$","antiques|clothing|crafts","402 Madison St","37208",None,None,"","https://www.btsnpieces.com","","","notes","hours|lat|lng|address",""),
 ("Cool Stuff Weird Things","vintage","$$","home|furniture|records","4900 Charlotte Pike","37209",None,None,"","https://coolstuffweirdthings.com","","curated","notes","hours|lat|lng",""),
 ("Vintage West","vintage","$$","clothing|western","7109 Charlotte Pike","37209",36.12721,-86.90726,"","","615-717-5827","","atlas","hours|website|types",""),
 ("Unique Thrift Store","thrift","$","furniture|appliances|home|jewelry","4802 Charlotte Ave","37209",None,None,"","https://facebook.com/Uniquethriftnashville","","","greenm","hours|lat|lng",""),
 ("This-N-That Thrift Shop","thrift","$","clothing|jewelry|books|home|art","5007 Georgia Ave","37209",None,None,"Tue-Fri 10am-4pm; Sat 10am-1pm; Sun-Mon closed","https://thisnthatnashville.com","","charity","sbt+greenm","lat|lng","Volunteer-run; biggest restock Tuesdays (line before open)"),
 ("12th Avenue Thrift (OSD)","thrift","$","clothing|furniture|appliances","1125 12th Ave S","37203",None,None,"Mon-Sat 9am-5pm; Sun closed","https://osdtn.org/thrift-store/","","charity","sbt","lat|lng|hours",""),
 ("We GOT It.","thrift","$","home|misc","6227 Robertson Ave","37209",36.15743,-86.87441,"","","615-679-0986","","atlas","hours|website|types",""),
 ("The Little Thrift Stop","thrift","$","clothing|home","130 Belle Forest Cir","37221",36.07605,-86.92288,"","","615-240-6511","","atlas","hours|website","Bellevue"),
 ("All Things Possible Bargain Center","thrift","$","home|misc","3916 Clarksville Pike","37218",36.20904,-86.8392,"","","615-299-9226","","atlas","hours|website",""),
 ("Little Luna Vintage","vintage","$$","clothing","217 6th Ave N","37219",36.16313,-86.78204,"","","615-678-5695","","atlas","hours|website|types",""),
 ("Nashville Dry Goods","vintage","$$","clothing","1117 3rd Ave S","37210",36.1458,-86.76633,"","","615-649-8410","","atlas","hours|website|types",""),
 ("Decent Folk Vintage","vintage","$$","clothing","2523B Nolensville Pike","37211",36.11748,-86.74877,"","http://www.decentfolkvintage.com","615-942-8490","curated","atlas","hours",""),
 ("Designer Renaissance","consignment","$$$","designer|clothing|accessories","2822 Bransford Ave","37204",36.11415,-86.76645,"Mon-Sat 10am-5:45pm; Sun closed","http://www.designerrenaissance.com","615-297-8822","curated","atlas","",""),
 ("Designer Finds","consignment","$$$","designer|clothing|handbags","2210 Crestmoor Rd Ste 5 (Gallery at Green Hills)","37215",36.1092,-86.81493,"Mon-Sat 10am-5pm; Sun closed","https://shopdesignerfinds.com","615-279-1994","curated","dfind+atlas","","Address/hours confirmed on store site; text 'Designer' to 615-701-4999 for sales"),
 ("The Luxury Label","consignment","$$$","designer|handbags|shoes","4094 Hillsboro Pike Ste 201","37215",36.10251,-86.81643,"","https://theluxurylabelnashville.com","615-788-1435","curated","atlas+notes","hours",""),
 ("STORE 5a","consignment","$$$","designer|jewelry|watches|handbags","2805 Green Hills Village Dr","37215",None,None,"","https://www.store5a.com","","curated|buys_clothes","notes","hours|lat|lng",""),
 ("Fashion Alteration & Consignment","consignment","$$","clothing","2209 Crestmoor Rd Ste 200","37215",None,None,"","","615-383-9558","","loc8","hours|lat|lng|website",""),
 ("Flip","consignment","$$$","designer|clothing|menswear","1100 8th Ave S","37203",None,None,"","","615-732-3547","curated","sbc","hours|lat|lng|website|address","Source undated; confirm still open"),
 ("Carter Vintage Guitars","vintage","$$$","instruments","606 8th Ave S Ste 201","37203",None,None,"","","615-915-1851","curated","loc8","hours|lat|lng|website",""),
 ("Ladies of Charity Thrift Shop","thrift","$","clothing|accessories","2216 State St","37203",36.15247,-86.80609,"Seasonal (open ~twice a year)","https://ladiesofcharitynashville.org","615-327-3453","charity|seasonal","atlas+citycast","hours","Funds emergency assistance"),
 ("Edgehill Free Store","thrift","$","clothing|home","1500 Edgehill Ave","37212",36.14323,-86.79047,"Fri 11am-2pm; Sat 9-11am","https://edgehillneighborhoodpartnership.org/programs/the-free-store","615-533-3986","charity|free","atlas","","Free items"),
 ("Hillsboro Vintage Market","popup_market|vintage","$$","clothing|accessories","1820 21st Ave S (parking lot)","37212",None,None,"Weekends 11am-5pm","https://instagram.com/hillsborovintagemarket","","multi_vendor|recurring_popup","notes+vandy","hours|lat|lng","Prices negotiable"),
 ("Nashville Flea Market (Fairgrounds)","flea_market","$","antiques|vintage|furniture|collectibles|clothing","401 Wingrove St (GPS: 625 Smith Ave)","37203",None,None,"Monthly weekend; see fairgrounds calendar","https://www.thefairgroundsnashville.gov/fleamarket","615-862-5016","multi_vendor|monthly","fair","hours|lat|lng","One of the largest monthly flea markets in the US"),
 ("Seventh-day Adventist Community Services","thrift","$","clothing|home","403 Gallatin Pike S","37115",36.25901,-86.71283,"","https://www.acsgreaternashville.com","615-860-6001","charity","atlas+closo","hours",""),
]:
    city = "Madison" if z=="37115" else "Nashville"
    S(nm,t,p,cats,a,city,z,lat,lng,h,w,ph,tags,src,u,n)

# ---------- North: Goodlettsville / Hendersonville / Gallatin / White House / Springfield / Joelton ----------
for nm,t,p,cats,a,c,z,lat,lng,h,w,ph,tags,src,u,n in [
 ("Treasure Hunters Thrift Store","thrift","$","clothing|home","600 S Main St","Goodlettsville","37072",36.31457,-86.712,"","http://goodlettsvillehelpcenter.com","615-859-8895","charity","atlas","hours","Goodlettsville Help Center"),
 ("Rare Bird Antique Mall","antique_mall","$$","antiques|collectibles|furniture","212 S Main St","Goodlettsville","37072",None,None,"Mon-Sat 10am-5pm; Sun 1-5pm","https://rarebirdantiques.com","615-851-2635","multi_vendor","amf+trail","lat|lng",""),
 ("Goodlettsville Antique Mall","antique_mall","$$","antiques|collectibles|furniture","213 N Main St","Goodlettsville","37072",None,None,"","https://goodlettsvilleantiquemall.net","615-859-7002","multi_vendor","trail","hours|lat|lng",""),
 ("Finders Keepers Consignment Furniture","consignment","$$","furniture|home","778 Rivergate Pkwy","Goodlettsville","37072",None,None,"","","615-851-5915","","yp","hours|lat|lng|website",""),
 ("Hendersonville Samaritan Thrift Store","thrift","$","clothing|home|furniture|appliances","116 Dunn St","Hendersonville","37075",36.30295,-86.62235,"","","615-824-5652","charity","atlas+clh","hours|website",""),
 ("Grateful Thrifts and Friends","thrift","$","clothing|home","707 W Main St","Hendersonville","37075",36.30251,-86.64093,"","","629-401-9692","","atlas","hours|website",""),
 ("J&K Consign Around","consignment","$$","clothing|home","127 Haven St","Hendersonville","37075",36.29986,-86.61946,"","","615-826-1955","","atlas","hours|website",""),
 ("Little Ones N' Reruns","resale|kids","$","kids|toys","235 E Main St Ste 320","Hendersonville","37075",None,None,"","","615-826-7050","","yp","hours|lat|lng|website",""),
 ("Wiggles Giggles Kids Consignment Sale","popup_market|kids","$","kids|toys","1729 Stop Thirty Rd","Hendersonville","37075",36.33318,-86.58702,"Seasonal sale","http://www.wigglesgiggles.org/","615-824-3276","seasonal","atlas","hours",""),
 ("Gallatin Cares","thrift","$","home|furniture|clothing","330 N Durham Ave","Gallatin","37066",None,None,"","https://gallatincares.org","615-452-5732","charity","clh","hours|lat|lng",""),
 ("Secret Garden","resale|kids","$$","kids","114 W Main St","Gallatin","37066",36.38833,-86.44705,"Mon-Fri 10am-6pm","http://secretgardenkids.blogspot.com","615-206-0027","","atlas","types",""),
 ("Up & Down Closet","resale","$","clothing","1176 Nashville Pike","Gallatin","37066",36.37254,-86.48091,"","","615-264-6569","","atlas","hours|website|types",""),
 ("Second Chances Consignment Boutique","consignment","$$","clothing","302 Highway 76","White House","37188",36.46915,-86.65789,"","","615-672-1552","","atlas","hours|website",""),
 ("Grace and Faith Ladies Consignment","consignment","$$","clothing","3027 Highway 31 W","White House","37188",36.46624,-86.65701,"","","615-334-6145","","atlas","hours|website",""),
 ("Hope Center Thrift Store","thrift","$","clothing|home","1115 Springfield Rd","White House","37188",36.46842,-86.69186,"","","615-672-0298","charity","atlas","hours|website",""),
 ("Joann's Thrift Store","thrift","$","clothing|home","2830 Highway 31 W","White House","37188",36.45877,-86.66554,"","","615-389-0568","","atlas","hours|website",""),
 ("Canis Corner Vintage & More","vintage","$$","home|collectibles","5029 Minnis Rd","Springfield","37172",36.57253,-86.92185,"","","609-458-9649","","atlas","hours|website",""),
 ("Non Stop Thrift Shop","thrift","$","clothing|home","3322 Highway 41 S","Springfield","37172",36.46204,-86.83564,"","","615-643-9388","","atlas","hours|website",""),
 ("Sanders Restoration and Thrift","thrift","$","furniture|home","111 9th Ave W","Springfield","37172",36.50574,-86.88591,"","","615-828-2451","","atlas","hours|website",""),
 ("C.O.P.E. Thrift","thrift","$","clothing|home","810 S Main St","Springfield","37172",36.5066,-86.8853,"","","615-384-1465","charity","atlas","hours|website|types",""),
 ("Hometown Thrift Co","thrift","$","clothing|home","710 S Main St","Springfield","37172",36.50755,-86.88509,"","","","","atlas","hours|website|phone",""),
 ("Lloyd's Finds","antique_shop","$$","antiques|collectibles","610 S Main St","Springfield","37172",None,None,"","","615-943-7819","","trail","hours|lat|lng",""),
 ("Pappy's Knives and Antiques","antique_shop","$$","antiques|knives","805 S Main St","Springfield","37172",None,None,"","","615-667-1850","","trail","hours|lat|lng",""),
 ("Ms. Rhonda's Antiques & More","antique_shop","$$","antiques","2120 Old Hwy 431","Springfield","37172",None,None,"","https://rhondasantiques.com","615-652-0885","","trail","hours|lat|lng",""),
 ("Uptown Treasures and Consignment","consignment","$$","home|misc","1264 Jackson Felts Rd","Joelton","37080",None,None,"","","615-247-8447","","yp","hours|lat|lng|website",""),
]:
    S(nm,t,p,cats,a,c,z,lat,lng,h,w,ph,tags,src,u,n)

# ---------- East: Mt Juliet / Lebanon / Old Hickory ----------
for nm,t,p,cats,a,c,z,lat,lng,h,w,ph,tags,src,u,n in [
 ("Sugar Pea Fashion Exchange","resale","$$","clothing","3590 N Mt Juliet Rd","Mt. Juliet","37122",36.22013,-86.51537,"","","615-553-4627","","closo","hours|website",""),
 ("Mt. Juliet Help Center","thrift","$","clothing|home","3425B N Mt Juliet Rd","Mt. Juliet","37122",36.21698,-86.51496,"","","615-754-4357","charity","closo","hours|website|types",""),
 ("The Dragonfly Consignment Shop","consignment","$$","clothing|home","3548 N Mt Juliet Rd","Mt. Juliet","37122",36.21961,-86.51543,"Tue-Wed 11am-3pm (intake hours?)","http://www.thedragonflymj.com/","615-758-4700","","atlas","hours",""),
 ("Memories Consignment Shop","consignment","$$","home|furniture","11966 Lebanon Rd","Mt. Juliet","37122",36.23088,-86.52674,"","","615-290-3887","","atlas","hours|website",""),
 ("Children's Trove Consignment","consignment|kids","$","kids","13260 Lebanon Rd","Mt. Juliet","37122",None,None,"","","615-288-3996","","yp","hours|lat|lng|website",""),
 ("Attic Trinkets & Treasures","antique_mall|vintage","$$","collectibles|furniture|vintage","11780 Lebanon Rd","Mt. Juliet","37122",None,None,"","","615-613-2800","multi_vendor","trail+cl","hours|lat|lng","Also sells local honey"),
 ("Simply Vintage Antiques","antique_shop|vintage","$$","furniture|home|books|music","13751 Lebanon Rd","Mt. Juliet","37122",None,None,"","","","","cl","hours|lat|lng|phone|zip","MCM furniture"),
 ("Gargoyles French Door","antique_shop","$$$","furniture|art|architectural_salvage","421 E Main St","Mt. Juliet","",None,None,"By reservation","","","appointment","cl","hours|lat|lng|address","French imports; warehouse by reservation; city on address unconfirmed"),
 ("The Basement Marketplace","vintage|popup_market","$$","handmade|collectibles","14625 Lebanon Rd Ste F","Old Hickory","37138",None,None,"","","","multi_vendor","cl","hours|lat|lng|types","Mix of artisan + vendor finds"),
 ("Haven House Thrift Store","thrift","$","clothing|home","321 N Cumberland St","Lebanon","37087",36.21134,-86.28972,"","","615-965-2548","charity","atlas","hours|website|tags",""),
 ("Twice Is Nice (Lebanon)","resale","$","clothing|home","1649 Murfreesboro Rd","Lebanon","37090",36.1542,-86.30929,"","","615-547-9346","","atlas","hours|website|types",""),
 ("Antiques on 231","antique_mall","$$","antiques|collectibles","106 E Market St","Lebanon","37087",None,None,"","https://antiqueson231.com","615-516-3777","multi_vendor","trail","hours|lat|lng|types",""),
 ("Lebanon Flea Market","flea_market","$","misc|collectibles|vintage","4994 Murfreesboro Rd","Lebanon","37090",None,None,"Weekends; Sat from midnight, Sun until afternoon","","","multi_vendor|weekend","unearth","hours|lat|lng|website|phone",""),
]:
    S(nm,t,p,cats,a,c,z,lat,lng,h,w,ph,tags,src,u,n)

# ---------- South: Franklin / Brentwood / Nolensville / Spring Hill / Columbia ----------
for nm,t,p,cats,a,c,z,lat,lng,h,w,ph,tags,src,u,n in [
 ("GraceWorks Thrift Store","thrift","$","clothing|home|furniture|art|antiques","104 Southeast Pkwy","Franklin","37064",35.89324,-86.87318,"","https://graceworkstn.org","615-794-9055","charity|half_price_days","atlas+vf+closo","hours|address","Half price 2nd Saturday monthly; 'influencer's closet' section"),
 ("Our Thrift Store","thrift","$","clothing|home","1018 Columbia Ave","Franklin","37064",35.91934,-86.87396,"","http://www.ourthriftstore.org","615-591-9612","charity","atlas","hours|tags",""),
 ("Creekside Trading","vintage|antique_shop","$$","home|furniture","4145 Old Hillsboro Rd","Franklin","37064",35.89544,-86.9966,"Mon-Sat 10am-5pm","https://www.creeksidetradingcompany.com","617-628-8139","","atlas","types",""),
 ("Franklin Antique Mall","antique_mall","$$","antiques|collectibles","251 2nd Ave S Ste 100","Franklin","37064",None,None,"Mon-Sat 10am-5pm; Sun 1-5pm","https://thefranklinantiquemall.com","615-790-8593","multi_vendor","amf+vf","lat|lng","60+ dealers in old ice house"),
 ("Winchester Antique Mall","antique_mall","$$$","antiques|furniture|silver|rugs","121 2nd Ave N","Franklin","37064",None,None,"","","615-791-5846","multi_vendor","vf+trail","hours|lat|lng|website",""),
 ("The Find","vintage","$$","clothing|tees|handbags|sports","230 Franklin Rd Ste 11D/E (The Factory)","Franklin","37064",None,None,"","https://instagram.com/thefindfranklin","","curated","notes+vf","hours|lat|lng",""),
 ("The Village Antiques & Gifts","antique_shop","$$","tableware|china|silver","7289 Nolensville Rd","Nolensville","37135",None,None,"","","615-776-1200","","trail+vf","hours|lat|lng|website",""),
 ("Brass Monkey Vintage","vintage","$$","home|furniture","2001 Campbell Station Pkwy","Spring Hill","37174",35.77638,-86.91288,"","https://www.brassmonkeyvintage.com","615-614-1771","","atlas","hours|types",""),
 ("Like New Used Furniture and More","thrift","$","furniture","106 Walnut St","Spring Hill","37174",35.75177,-86.9265,"","","931-486-9943","","atlas","hours|website",""),
 ("Third Stop Thrift Shop","thrift","$","clothing|home","5075 Main St","Spring Hill","37174",35.76634,-86.91944,"","","615-852-6346","","atlas","hours|website",""),
 ("Spring Hill Antique Mall","antique_mall","$$","antiques|collectibles","1213 School St","Spring Hill","37174",None,None,"Mon-Sat 10am-5pm; Sun 1-5pm","https://springhillantiquemall.com","931-489-0022","multi_vendor","shm+trail","hours|lat|lng","Sun hours inferred from site"),
 ("Second Time Around","thrift","$","clothing|home","812 Walker St","Columbia","38401",35.61409,-87.03895,"Mon-Sat 10am-9pm","http://www.secondtimearound.com/","931-381-7222","","atlas","hours|types",""),
 ("Thriftlove","thrift","$","clothing|home","1116 Nashville Hwy","Columbia","38401",35.63983,-87.01393,"Mon-Wed 10-5; Thu 10-6; Fri 10-5; Sat 10-4","http://www.thriftlove.org/","931-374-6754","charity","atlas","tags",""),
 ("Common Threads (Family Center)","thrift","$","clothing","107 Wayne St","Columbia","38401",35.59286,-87.03843,"","http://familycenter.org/","931-398-5658","charity","atlas","hours",""),
 ("Glover's Second Hand and Handmade","vintage|resale","$$","clothing|handmade","101 N James Campbell Blvd (Factory at Columbia)","Columbia","38401",35.62607,-87.03992,"","","205-657-1494","","atlas","hours|website|types",""),
 ("Never Grow Up Consignment","consignment|kids","$","kids","6011 Trotwood Ave","Columbia","38401",35.58661,-87.10098,"","","","","atlas","hours|website|phone|types",""),
 ("Columbia Antique Marketplace","antique_mall","$$","antiques|collectibles|furniture","101 N James Campbell Blvd (Lower Level)","Columbia","38401",None,None,"Tue-Sat 10am-5pm; Sun 11am-5pm; Mon by appt","https://columbiaantiquemarketplace.com","931-982-6400","multi_vendor","amf+trail","hours|lat|lng",""),
 ("Treasure Village","antique_shop","$$","antiques","114 Nashville Hwy","Columbia","38401",None,None,"","","931-548-2333","","trail","hours|lat|lng|website",""),
 ("Carters Creek Station Antiques","antique_shop","$$","antiques","2984 Carters Creek Station Rd","Columbia","38401",None,None,"","https://cartercreekstationantiques.com","931-486-0405","","trail","hours|lat|lng",""),
]:
    S(nm,t,p,cats,a,c,z,lat,lng,h,w,ph,tags,src,u,n)

# ---------- Southeast: Murfreesboro / Smyrna / Readyville / Woodbury / Shelbyville ----------
for nm,t,p,cats,a,c,z,lat,lng,h,w,ph,tags,src,u,n in [
 ("Steered Straight Too Furniture & Thrift","thrift","$","furniture|clothing|home","1007 Dr. Martin Luther King Jr. Blvd","Murfreesboro","37130",35.83666,-86.37558,"Tue-Sat 9am-7pm; Sun 11am-5pm; Mon closed","https://steeredstraightthriftstore.org/","615-896-5730","charity","atlas","",""),
 ("Steered Straight Thrift Store","thrift","$","clothing|home","845 Middle Tennessee Blvd","Murfreesboro","37130",35.82846,-86.39701,"","https://steeredstraightthriftstore.org/","","charity","closo","hours|phone",""),
 ("Garden Patch Thrift Shoppe","thrift","$","clothing|home","309 S Spring St","Murfreesboro","37130",35.84302,-86.39038,"Mon-Fri 9:30am-6pm; Sat 9am-5pm","https://greenhousemin.org/garden-patch/","615-494-0499","charity","atlas","","Greenhouse Ministries"),
 ("Outreach Thrift Store (SE Broad)","thrift","$","clothing|home","338 SE Broad St Ste A","Murfreesboro","37130",35.84026,-86.38837,"","","615-849-8278","","atlas","hours|website",""),
 ("Outreach Thrift (Rutherford Blvd)","thrift","$","clothing|home","1715 S Rutherford Blvd Ste A","Murfreesboro","37130",35.81301,-86.36903,"","","615-904-7755","","atlas","hours|website",""),
 ("All Things Possible Bargain Center (Murfreesboro)","thrift","$","home|misc","1645 Middle Tennessee Blvd","Murfreesboro","37130",35.83382,-86.37647,"","","615-617-3621","","atlas","hours",""),
 ("FunTiques","consignment|vintage","$$","home|furniture|collectibles","118 S Maple St","Murfreesboro","37130",35.84546,-86.39289,"Thu-Sat 10am-5pm","http://www.funtiquesconsignment.com","615-867-2896","","atlas","",""),
 ("The Walk In Closet","resale","$$","clothing","1212 NW Broad St","Murfreesboro","37129",35.86137,-86.40666,"","","615-867-7255","","atlas","hours|website|types",""),
 ("Four Sisters Antiques & Vintage","antique_mall|vintage","$$","antiques|vintage|home","1056 Seals Way Ste G-I","Murfreesboro","37129",None,None,"Mon-Sat 10am-5:30pm; Sun 1-5:30pm","https://foursistersantiques.com","615-624-7285","multi_vendor","amf+trail","lat|lng",""),
 ("Honey Bee Antique Market","antique_mall","$$","antiques|collectibles","220 Veterans Pkwy Ste J","Murfreesboro","37128",None,None,"Tue-Sat 10am-5pm; Sun 1-5pm","https://honeybeeantiquemarket.com","615-624-7239","multi_vendor","amf","hours|lat|lng",""),
 ("Re-Invintage Home","vintage|antique_shop","$$","home|furniture","3781 Franklin Rd","Murfreesboro","37128",None,None,"","https://reinvintagehome.com","615-617-5632","","trail","hours|lat|lng",""),
 ("Over The Hill Antiques","antique_shop","$$","antiques","1388 Bradyville Rd","Readyville","37149",None,None,"","","615-563-8929","","trail","hours|lat|lng|website",""),
 ("Old Feed Store Antique Mall","antique_mall","$$","antiques|collectibles","310 W Water St","Woodbury","37190",None,None,"","https://oldfeedstoreantiquemall.com","615-563-2108","multi_vendor","trail","hours|lat|lng|approx_drive_min_est","Edge of 1-hr range"),
 ("Higgins Flea Market","flea_market","$","misc|collectibles","1061 W Main St","Woodbury","37190",None,None,"","","615-563-2159","multi_vendor","trail","hours|lat|lng|approx_drive_min_est","Edge of 1-hr range"),
 ("The Corner Basket","antique_shop|vintage","$$","antiques|home","25 Paul Harrell Rd","Beechgrove","37018",None,None,"","","615-900-4523","","trail","hours|lat|lng|website",""),
 ("Lay It Up Thrift Store","thrift","$","clothing|home","206 Madison St","Shelbyville","37160",35.4887,-86.45793,"","","931-773-3004","","atlas","hours|website",""),
 ("Bits & Pieces (Shelbyville)","thrift|vintage","$","home|misc","501 N Main St","Shelbyville","37160",35.48572,-86.4599,"","","615-410-8512","","atlas","hours|website|types",""),
 ("Be Mine Kids Consign","consignment|kids","$","kids","511 Madison St","Shelbyville","37160",35.48838,-86.45308,"","","931-492-5411","","atlas","hours|website",""),
 ("Ole Grapevine Antique Shoppe","antique_shop","$$","antiques","437 E Depot St","Shelbyville","37160",None,None,"","","931-580-6134","","trail","hours|lat|lng|website",""),
]:
    S(nm,t,p,cats,a,c,z,lat,lng,h,w,ph,tags,src,u,n)

# ---------- West / Northwest: Dickson / Clarksville / Guthrie KY ----------
for nm,t,p,cats,a,c,z,lat,lng,h,w,ph,tags,src,u,n in [
 ("The Shop Thrift Store","thrift","$","clothing|home","1406 Highway 70 E","Dickson","37055",36.07986,-87.35179,"","","615-939-6347","","atlas","hours|website",""),
 ("LoRita's Open Door","thrift","$","clothing|home","305 S Main St","Dickson","37055",36.07359,-87.39183,"","","615-441-1769","","atlas","hours|website|types",""),
 ("The Good Deal Store","thrift","$","home|misc","100 S Mulberry St","Dickson","37055",36.07662,-87.39075,"","","615-375-1323","","atlas","hours|website|types",""),
 ("Yesterday's Treasures TODAY","antique_shop","$$","antiques|collectibles","517 N Main St","Dickson","37055",None,None,"","","615-441-5840","","trail","hours|lat|lng|website",""),
 ("High Cotton","antique_mall","$$","antiques|home","106 E College St","Dickson","37055",None,None,"","https://highcottondickson.com","615-326-8147","multi_vendor","amf","hours|lat|lng",""),
 ("PDI Thrift Store","thrift","$","clothing|home","312 Madison St","Clarksville","37040",36.52526,-87.3563,"","http://www.progressivedirections.org/","931-905-0900","charity","atlas","hours",""),
 ("BAM Thrift","thrift","$","clothing|home","2012 Wilma Rudolph Blvd","Clarksville","37040",36.55937,-87.31776,"","https://atctn.org/bam-thrift/","931-266-0707","charity","atlas","hours",""),
 ("New Spring Thrift Store","thrift","$","clothing|home","2091 Wilma Rudolph Blvd","Clarksville","37040",None,None,"","","","","clv","hours|lat|lng|phone",""),
 ("Maxx Trash and Treasure","thrift","$","misc","240 Dover Rd","Clarksville","37042",36.55035,-87.40074,"","","931-272-6650","","atlas","hours|website|types",""),
 ("The Novelty Shop","thrift|vintage","$","misc|collectibles","815 Peachers Mill Rd","Clarksville","37042",36.5883,-87.39113,"","","931-266-9472","","atlas","hours|website|types",""),
 ("Patches' Collectibles","antique_shop","$$","collectibles","316 Madison St","Clarksville","37040",36.52492,-87.35586,"","","615-812-3169","","atlas","hours|website",""),
 ("Piggy's Nic Nac Shack","thrift","$","misc|collectibles","305 N Riverside Dr","Clarksville","37040",36.5294,-87.36371,"","","931-896-2345","","atlas","hours|website|types",""),
 ("S and R New and Used Treasures","thrift","$","misc","954 Power St","Clarksville","37042",36.55086,-87.3931,"","","","","atlas","hours|website|phone",""),
 ("Miss Lucille's Marketplace","antique_mall|vintage","$$","antiques|vintage|home","2231-L Madison St","Clarksville","37043",None,None,"Mon-Sat 9am-6pm; Sun 11am-5pm","https://misslucillesmarketplace.com","931-896-1700","multi_vendor|cafe","amf+trail+clv","lat|lng","Has a cafe"),
 ("Out of the Past Antiques & Collectibles","antique_shop","$$","antiques|collectibles","436 Boillin Ln","Clarksville","37040",None,None,"","https://outofthepastantiquesandcollectibles.com","931-645-5612","","clv+trail","hours|lat|lng",""),
 ("Pedigo's Madison Street Antiques","antique_shop","$$","antiques","1461 Madison St","Clarksville","37040",None,None,"","","931-553-0420","","clv+trail","hours|lat|lng|website",""),
 ("Rocking Horse Antiques","antique_shop","$$","antiques","1311 Fort Campbell Blvd","Clarksville","37042",None,None,"","","","","clv","hours|lat|lng|website|phone|zip",""),
 ("Second Chance Antiques & Treasures / The Radical Relic","antique_mall","$$","antiques|collectibles","2448 Hwy 41A Bypass","Clarksville","37043",None,None,"","https://secondchancesantiquesandtreasures.com","931-919-5114","multi_vendor","clv+trail","hours|lat|lng|name","Two listings share this address"),
 ("The Shoppes at Sango","antique_mall|vintage","$$","antiques|home","3470 Hwy 41A S","Clarksville","37043",None,None,"","https://shoppesatsango.com","","multi_vendor","clv","hours|lat|lng|phone|types",""),
 ("Warehouse 41 / This Old Place","vintage|antique_shop","$$","furniture|collectibles","1216 College St","Clarksville","37040",None,None,"","https://warehousefortyonetn.com","","","clv","hours|lat|lng|phone|address","Article also gives 1214 College St"),
 ("The Refinery on the River","antique_mall|vintage","$$","antiques|home","1037 S Riverside Dr","Clarksville","37040",None,None,"","https://refineryontheriver.com","931-553-1003","multi_vendor","trail","hours|lat|lng",""),
 ("Creekside Farm Antiques & Restoration","antique_shop","$$","antiques|furniture","1057 Belmont Rd","Clarksville","37040",None,None,"","https://creeksidefarmantiquesandrestoration.com","931-648-2540","","trail","hours|lat|lng",""),
 ("Shady Pines Vintage Market","vintage|antique_mall","$$","vintage|home","1618 Fort Campbell Blvd","Clarksville","37042",None,None,"","","931-266-4418","multi_vendor","trail","hours|lat|lng|website",""),
 ("Southern Kentucky Flea Market","flea_market","$","misc|collectibles","52 Cypress Ln","Guthrie","42234",None,None,"","","","multi_vendor","clv","hours|lat|lng|phone|zip","Kentucky, just over state line"),
]:
    S(nm,t,p,cats,a,c,z,lat,lng,h,w,ph,tags,src,u,n)


# ---------- Added 2026-12-13 pass 2 (Nivessa antique directory) ----------
for nm,t,p,cats,a,c,z,ph,tags,src,n in [
 ("Antique Archaeology","antique_shop|vintage","$$$","antiques|collectibles|merch","1300 Clinton St (Marathon Village)","Nashville","37203","615-810-9906","curated","nivessa","American Pickers TV store; part merch shop"),
 ("70 South Antiques / Vintage Market Nashville","antique_mall|vintage","$$","antiques|vintage|home","7103 Highway 70 S","Nashville","37221","629-333-5230","multi_vendor","nivessa","Bellevue; also houses The French Den, ReNew II booths"),
 ("Preservation Station / Architectural Salvage","salvage|antique_shop","$$","architectural_salvage|lighting|hardware","1809 8th Ave S","Nashville","37203","615-292-3595","","nivessa",""),
 ("Classic Modern","vintage|antique_shop","$$$","furniture|mcm","2116 8th Ave S","Nashville","37204","615-297-5514","curated","nivessa",""),
 ("Fine Offerings Antiques","antique_shop","$$$","antiques|furniture","2108 8th Ave S","Nashville","37204","615-460-7992","","nivessa",""),
 ("Garden Park Antiques","antique_shop","$$","antiques|garden","7121 Cockrill Bend Blvd","Nashville","37209","615-350-6655","","nivessa",""),
 ("Hollis and Green Antiques","antique_shop","$$","antiques","3990 Dickerson Pike","Nashville","37207","615-507-0179","","nivessa",""),
 ("Marymont Plantation Antiques","antique_shop","$$$","antiques|furniture","4009 Hillsboro Pike","Nashville","37215","615-297-4902","","nivessa",""),
 ("Mill Creek Mercantile","vintage|antique_mall","$$","vintage|home|collectibles","205 McGavock Pike","Nashville","37214","615-760-5617","multi_vendor","nivessa",""),
 ("Polk Place Antiques","antique_shop","$$$","antiques|furniture","5701 Old Harding Pike","Nashville","37205","615-353-1324","","nivessa",""),
 ("The Collective (Woodland St)","vintage","$$","vintage|home","1008 Woodland St","Nashville","37206","615-771-7840","multi_vendor","nivessa","Type unconfirmed"),
 ("Hail, Dark Aesthetics","vintage","$$","oddities|decor","2410 Gallatin Ave","Nashville","37206","615-727-4199","curated","nivessa","Oddities shop; type unconfirmed"),
 ("Phoenix Flea Market","flea_market","$","misc|collectibles","1409 Robinson Rd","Old Hickory","37138","615-847-1044","multi_vendor","nivessa",""),
 ("Antique Corner Mall","antique_mall","$$","antiques|collectibles","128 N Main St","Goodlettsville","37072","615-859-7673","multi_vendor","nivessa_g",""),
 ("Cast and Found Vintiques","vintage|antique_shop","$$","vintage|home","126 N Main St","Goodlettsville","37072","615-448-6586","","nivessa_g",""),
 ("Clairren's Treasures","antique_shop","$$","antiques|collectibles","11907 Lebanon Rd","Mt. Juliet","37122","615-758-7272","","nivessa_mj",""),
]:
    S(nm,t,p,cats,a,c,z,None,None,"","",ph,tags,src,"hours|lat|lng|website|zip",n)

# ---------- finalize ----------
seen=set()
for i,r in enumerate(rows,1):
    key=(r["name"].lower(), r["address"].lower())
    assert key not in seen, key
    seen.add(key)
    r["id"]=f"tn-{i:04d}"
    slug=re.sub(r"[^a-z0-9]+","-",r["name"].lower()).strip("-")
    r["slug"]=slug
    r["needs_geocode"]= r["lat"] is None
    r["uncertain_fields"]="|".join(sorted(set(x for x in r["uncertain_fields"].split("|") if x)))
    r["is_vintage"]= "vintage" in r["types"] or r["price_level"]=="$$$"
    r["is_thrift"]= any(t in r["types"] for t in ["thrift","bins_outlet","charity_resale"])

FIELDS=["id","slug","name","types","is_vintage","is_thrift","price_level","categories","address","city","state","zip",
 "lat","lng","needs_geocode","hours","website","phone","tags","approx_drive_min_est","source","source_url",
 "last_verified","uncertain_fields","notes"]
os.makedirs(OUT,exist_ok=True)
with open(OUT+"stores.csv","w",newline="") as f:
    w=csv.DictWriter(f,fieldnames=FIELDS); w.writeheader()
    for r in rows: w.writerow({k:("" if r[k] is None else r[k]) for k in FIELDS})
with open(OUT+"stores.json","w") as f:
    out=[]
    for r in rows:
        d={k:r[k] for k in FIELDS}
        for k in ["types","categories","tags","uncertain_fields","source"]:
            d[k]=[x for x in r[k].split("|" if k!="source" else "+") if x]
        out.append(d)
    json.dump({"generated":VERIFIED,"count":len(out),"stores":out},f,indent=1)
from collections import Counter
print(len(rows),"stores;",sum(r["needs_geocode"] for r in rows),"need geocode")
print(Counter(t for r in rows for t in r["types"].split("|")))
print(Counter(r["city"] for r in rows).most_common())
