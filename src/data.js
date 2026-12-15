// Store data helpers: labels, colors, filtering, distance.

export const DOWNTOWN = { lat: 36.1627, lng: -86.7816 };

// Colors come from the active theme (see themes.js) via setKindColors().
export const KINDS = {
  vintage: { label: "Vintage", color: "#e4572e" },
  thrift: { label: "Thrift", color: "#2a9d8f" },
  both: { label: "Vintage + thrift", color: "#f2b134" },
  antique: { label: "Antique", color: "#8e5572" },
  resale: { label: "Resale & more", color: "#f08aa6" },
};
// Who runs it: used for pin colors in Give and Sell modes, and in filters.
export const ORGS = {
  local_nonprofit: { label: "Local nonprofit", color: "#2a9d8f" },
  national_nonprofit: { label: "National nonprofit", color: "#f2b134" },
  local_business: { label: "Local business", color: "#e4572e" },
  chain_business: { label: "Chain business", color: "#8e5572" },
};
export const DEAL_TAGS = { half_price_days: "Half-price days", by_the_pound: "By the pound", free: "Free" };
export const dealsOf = (s) => Object.keys(DEAL_TAGS).filter((t) => s.tags.includes(t));

export function setKindColors(colors) {
  for (const k in KINDS) if (colors[k]) KINDS[k].color = colors[k];
}

export const TYPE_LABELS = {
  thrift: "Thrift", vintage: "Vintage", resale: "Resale", consignment: "Consignment",
  antique_mall: "Antique mall", antique_shop: "Antique shop", flea_market: "Flea market",
  popup_market: "Pop-up market", bins_outlet: "Bins / outlet", charity_resale: "Charity resale",
  salvage: "Salvage", kids: "Kids", donation_center: "Donation drop-off",
};

// Filter chips group raw types into the buckets people actually think in.
export const TYPE_FILTERS = {
  vintage: { label: "Vintage", test: (s) => s.is_vintage },
  thrift: { label: "Thrift", test: (s) => s.is_thrift },
  antique: { label: "Antique", test: (s) => s.types.some((t) => t.startsWith("antique")) },
  resale: { label: "Resale & consignment", test: (s) => s.types.some((t) => t === "resale" || t === "consignment") },
  market: { label: "Flea & pop-ups", test: (s) => s.types.some((t) => t === "flea_market" || t === "popup_market") },
  kids: { label: "Kids", test: (s) => s.types.includes("kids") || s.categories.includes("kids") },
  charity: { label: "Charity", test: (s) => s.tags.includes("charity") || s.types.includes("charity_resale") },
  bins: { label: "Bins & salvage", test: (s) => s.types.some((t) => t === "bins_outlet" || t === "salvage") },
};

export const TAG_LABELS = {
  charity: "Charity", chain: "Chain", by_the_pound: "By the pound", half_price_days: "Half-price days",
  curated: "Curated", multi_vendor: "Multi-vendor", appointment: "By appointment", seasonal: "Seasonal",
  buys_clothes: "Buys clothes", bar: "Has a bar", free: "Free", cafe: "Café", live_music: "Live music",
  upcycled: "Upcycled", recurring_popup: "Recurring pop-up", monthly: "Monthly", weekend: "Weekends",
};

export const pretty = (s) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export function kindOf(s) {
  if (s.is_vintage && s.is_thrift) return "both";
  if (s.is_vintage) return "vintage";
  if (s.is_thrift) return "thrift";
  if (s.types.some((t) => t.startsWith("antique"))) return "antique";
  return "resale";
}

export function milesBetween(a, b) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export const hasPin = (s) => s.lat != null && s.lng != null;

export const pickupServices = [];
export async function loadStores() {
  const res = await fetch(`${import.meta.env.BASE_URL}data/stores.json`);
  const { stores, pickup_services: pick = [] } = await res.json();
  pickupServices.splice(0, pickupServices.length, ...pick);
  // Closed (or hidden: unverified) shops stay in the data (with a "closed" tag) so their reviews survive, but the app hides them.
  return spreadStacked(stores.filter((s) => !s.closed && !s.hidden).map((s) => ({ ...s, kind: kindOf(s) })));
}

// Categories worth a filter chip: the most common ones in the data.
export function topCategories(stores, n = 16) {
  const counts = {};
  stores.forEach((s) => s.categories.forEach((c) => (counts[c] = (counts[c] || 0) + 1)));
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, n).map(([c]) => c);
}

export function topTags(stores) {
  const counts = {};
  stores.forEach((s) => s.tags.forEach((t) => (counts[t] = (counts[t] || 0) + 1)));
  return Object.entries(counts).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

// Shops in the same building share coordinates; fan them out in a tiny ring (~25 m) so each pin is tappable.
function spreadStacked(stores) {
  const groups = {};
  stores.filter(hasPin).forEach((s) => (groups[`${s.lat},${s.lng}`] ||= []).push(s));
  for (const g of Object.values(groups)) {
    if (g.length < 2) continue;
    g.forEach((s, i) => {
      const a = (2 * Math.PI * i) / g.length;
      s.lat += 0.00022 * Math.sin(a);
      s.lng += 0.00027 * Math.cos(a);
    });
  }
  return stores;
}
