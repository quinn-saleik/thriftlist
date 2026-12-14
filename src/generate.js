// Crawl generator and timing. Pure functions (no DOM), so they're unit-tested in generate.test.js.
import { milesBetween } from "./data.js";
import { optimizeOrder } from "./crawl.js";
import { openStatus } from "./hours.js";

// Rough drive model: straight-line miles x 1.3 for roads, ~30 mph average, +5 min to park. Guess; tune with real use.
export const driveMinutes = (a, b) => Math.round((milesBetween(a, b) * 1.3 / 30) * 60 + 5);
export const stayMinutes = (s) => (s.types.some((t) => t === "antique_mall" || t === "flea_market") ? 45 : 30);

export const START_POINTS = {
  me: { label: "📍 My location" },
  downtown: { label: "Downtown Nashville", lat: 36.1627, lng: -86.7816 },
  east: { label: "East Nashville", lat: 36.1866, lng: -86.7449 },
  south: { label: "12 South / Berry Hill", lat: 36.1239, lng: -86.7893 },
  franklin: { label: "Franklin", lat: 35.9251, lng: -86.8689 },
  hendersonville: { label: "Hendersonville", lat: 36.3048, lng: -86.6200 },
  murfreesboro: { label: "Murfreesboro", lat: 35.8456, lng: -86.3903 },
};

export const KIND_CHOICES = {
  vintage: { label: "Vintage", sub: "Curated, $$–$$$", test: (s) => s.is_vintage },
  thrift: { label: "Thrift", sub: "Goodwill-style, $", test: (s) => s.is_thrift },
  antique: { label: "Antique malls & shops", sub: "Big browse, multi-vendor", test: (s) => s.types.some((t) => t.startsWith("antique")) },
  resale: { label: "Resale & consignment", sub: "Name brands, gently used", test: (s) => s.types.some((t) => t === "resale" || t === "consignment") },
  market: { label: "Flea & pop-ups", sub: "Weekend markets", test: (s) => s.types.some((t) => t === "flea_market" || t === "popup_market") },
};

export const TIME_CHOICES = { 90: "1–2 hours", 150: "2–3 hours", 240: "Half day", 420: "All day" };
export const STOP_CHOICES = { "2-3": [2, 3], "4-5": [4, 5], "6-8": [6, 8] };

// Arrival times and open/closed status for each stop. start = Date of departure.
export function schedule(stops, origin, start) {
  let t = start.getTime();
  let prev = origin;
  let driveTotal = 0;
  const out = stops.map((s) => {
    const drive = prev ? driveMinutes(prev, s) : 0;
    driveTotal += drive;
    t += drive * 60000;
    const arrive = new Date(t);
    const stay = stayMinutes(s);
    t += stay * 60000;
    prev = s;
    return { s, drive, stay, arrive, status: openStatus(s.hours, arrive) };
  });
  return { stops: out, end: new Date(t), minutes: Math.round((t - start.getTime()) / 60000), driveTotal };
}

// Build a crawl from answers: { origin, kinds[], wants[], prices[], minutes, stops: [min,max] }.
// Tries many random greedy routes and keeps the best. `rand` is injectable for tests.
export function generateCrawl(stores, a, { start = new Date(), ratings = {}, rand = Math.random, avoid = [] } = {}) {
  const kinds = a.kinds?.length ? a.kinds : Object.keys(KIND_CHOICES);
  const wants = a.wants || [];
  const [minStops, maxStops] = a.stops || [4, 5];
  const pool = stores
    .filter((s) => s.lat != null && kinds.some((k) => KIND_CHOICES[k].test(s)))
    .filter((s) => !a.prices?.length || a.prices.includes(s.price_level))
    .filter((s) => !/seasonal|reservation|appointment|monthly/i.test(s.hours || "") && !s.tags.includes("appointment"))
    .map((s) => ({ s, d: milesBetween(a.origin, s), want: wants.filter((w) => s.categories.includes(w) || s.tags.includes(w)).length }))
    .sort((x, y) => x.d - y.d)
    .slice(0, 40);
  if (!pool.length) return { ids: [], reason: "No shops match those answers. Try more kinds or prices." };

  const fits = (route) => schedule(route, a.origin, start).minutes <= a.minutes;
  const closedOnArrival = (route) => schedule(route, a.origin, start).stops.some((x) => x.status.open === false);
  let best = null;
  for (let trial = 0; trial < 80; trial++) {
    const left = pool.slice();
    const seed = left.splice(Math.floor(rand() * Math.min(12, left.length)), 1)[0];
    let route = [seed.s];
    let cur = seed.s;
    while (route.length < maxStops && left.length) {
      left.sort((x, y) => milesBetween(cur, x.s) - x.want * 1.5 + rand() * 1.2 - (milesBetween(cur, y.s) - y.want * 1.5 + rand() * 1.2));
      const i = left.findIndex((c) => fits([...route, c.s]) && !closedOnArrival([...route, c.s]));
      if (i < 0) break;
      cur = left.splice(i, 1)[0].s;
      route.push(cur);
    }
    route = optimizeOrder(route, a.origin);
    if (!fits(route) || closedOnArrival(route)) continue;
    const sch = schedule(route, a.origin, start);
    const wantHits = route.reduce((n, s) => n + wants.filter((w) => s.categories.includes(w) || s.tags.includes(w)).length, 0);
    const stars = route.reduce((n, s) => n + (ratings[s.id]?.overall || 3), 0);
    const repeats = route.filter((s) => avoid.includes(s.id)).length; // "Regenerate" should look different
    const score = Math.min(route.length, maxStops) * 10 - repeats * 6 + wantHits * 4 + stars - sch.driveTotal / 10
      + (route.length >= minStops ? 50 : 0);
    if (!best || score > best.score) best = { score, route };
  }
  if (!best) return { ids: [], reason: "Couldn't fit a crawl in that time. Try more time or fewer stops." };
  const short = best.route.length < minStops;
  return {
    ids: best.route.map((s) => s.id),
    reason: short ? `Only ${best.route.length} matching shops fit in that time.` : "",
  };
}
