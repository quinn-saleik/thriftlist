// Neighborhood guides. Shared by the app (Lists tab tiles + guide sheet) and the build
// (static /guides/<id>/ pages for Google). Edit names and blurbs freely; ids end up in URLs.
const NASH = (zips) => (s) => s.city === "Nashville" && zips.includes(s.zip);
const TOWNS = (towns) => (s) => towns.includes(s.city);

export const GUIDES = [
  { id: "east-nashville", name: "East Nashville", color: "#e4572e", ink: "#fffaf0",
    blurb: "Gallatin Ave and Five Points: the city's densest mix of cheap thrift and picked-over-with-love vintage.",
    match: NASH(["37206", "37216", "37207"]) },
  { id: "downtown-midtown", name: "Downtown + Midtown", color: "#f2b134",
    blurb: "Broadway, Germantown and the Vanderbilt side. Vintage-heavy, walkable, and good for a rainy-day loop.",
    match: NASH(["37203", "37219", "37208", "37212", "37201"]) },
  { id: "south-nashville", name: "12South + South Nash", color: "#2a9d8f", ink: "#fffaf0",
    blurb: "12South, Berry Hill, Melrose and Nolensville Pike, from boutique vintage to big-box thrift.",
    match: (s) => NASH(["37204", "37211", "37210", "37013"])(s) || s.city === "Antioch" },
  { id: "west-nashville", name: "West Side + Green Hills", color: "#f08aa6",
    blurb: "The Nations, Sylvan Park, Green Hills and Bellevue. Consignment and resale skew a little higher-end here.",
    match: NASH(["37209", "37205", "37215", "37221"]) },
  { id: "donelson-hermitage", name: "Donelson + Hermitage", color: "#8e5572", ink: "#fffaf0",
    blurb: "Out toward the airport and the lake: antique malls, charity thrift and easy parking.",
    match: (s) => NASH(["37214", "37218", "37217", "37076"])(s) || ["Hermitage", "Old Hickory"].includes(s.city) },
  { id: "madison-goodlettsville", name: "Madison + Goodlettsville", color: "#fffaf0",
    blurb: "North of the river: antique malls stacked along Dickerson and I-65, and some of the cheapest thrift around.",
    match: TOWNS(["Madison", "Goodlettsville", "Joelton"]) },
  { id: "franklin-williamson", name: "Franklin + Williamson Co.", color: "#e4572e", ink: "#fffaf0",
    blurb: "Franklin, Brentwood, Spring Hill and Nolensville. Main Street antiques and upscale consignment.",
    match: TOWNS(["Franklin", "Brentwood", "Spring Hill", "Nolensville", "Thompson's Station"]) },
  { id: "murfreesboro", name: "Murfreesboro + Smyrna", color: "#2a9d8f", ink: "#fffaf0",
    blurb: "A college town's worth of thrift, plus antique stops out toward Readyville and Woodbury.",
    match: TOWNS(["Murfreesboro", "Smyrna", "La Vergne", "Readyville", "Woodbury", "Beechgrove"]) },
  { id: "clarksville", name: "Clarksville", color: "#f2b134",
    blurb: "The biggest cluster outside Nashville: military-town thrift, flea markets and antique malls.",
    match: TOWNS(["Clarksville"]) },
  { id: "sumner", name: "Hendersonville + Gallatin", color: "#f08aa6",
    blurb: "Lakeside towns with church-run thrift, antique shops on the square and a few vintage gems.",
    match: TOWNS(["Hendersonville", "Gallatin", "Portland"]) },
  { id: "wilson", name: "Mt. Juliet + Lebanon", color: "#8e5572", ink: "#fffaf0",
    blurb: "Lebanon's antique square plus Mt. Juliet's newer resale and thrift stores.",
    match: TOWNS(["Mt. Juliet", "Lebanon", "Watertown"]) },
  { id: "robertson", name: "Springfield + White House", color: "#fffaf0",
    blurb: "Small-town thrift and antiques up I-65 and US-41, worth a Saturday drive.",
    match: TOWNS(["Springfield", "White House", "Greenbrier", "Guthrie", "Cross Plains"]) },
  { id: "south-towns", name: "Columbia + South", color: "#f2b134",
    blurb: "Columbia's antique district, Shelbyville and Lewisburg: square-side shops and long aisles.",
    match: TOWNS(["Columbia", "Shelbyville", "Lewisburg", "Mt. Pleasant"]) },
  { id: "dickson", name: "Dickson + West", color: "#2a9d8f", ink: "#fffaf0",
    blurb: "West on I-40: thrift and antique stops in Dickson and around.",
    match: TOWNS(["Dickson", "White Bluff", "Kingston Springs", "Fairview"]) },
];

export const guideById = Object.fromEntries(GUIDES.map((g) => [g.id, g]));
export const shopsIn = (g, stores) => stores.filter((s) => !s.closed && !s.hidden && g.match(s));
