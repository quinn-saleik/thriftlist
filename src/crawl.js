// "Thrift crawl" route planning: order stops to minimise driving, then hand off to Google Maps.
import { milesBetween } from "./data.js";

// Nearest-neighbour start, then 2-opt clean-up. Fine for the ~10 stops a crawl will have.
export function optimizeOrder(stops, origin) {
  if (stops.length < 3 && !origin) return stops.slice();
  const left = stops.slice();
  const route = [];
  let cur = origin || left.shift();
  if (!origin) route.push(cur);
  while (left.length) {
    let best = 0;
    left.forEach((s, i) => { if (milesBetween(cur, s) < milesBetween(cur, left[best])) best = i; });
    cur = left.splice(best, 1)[0];
    route.push(cur);
  }
  const pts = origin ? [origin, ...route] : route;
  const d = (i, j) => milesBetween(pts[i], pts[j]);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < pts.length - 2; i++) {
      for (let j = i + 2; j < pts.length - 1; j++) {
        if (d(i, j) + d(i + 1, j + 1) < d(i, i + 1) + d(j, j + 1) - 1e-9) {
          pts.splice(i + 1, j - i, ...pts.slice(i + 1, j + 1).reverse());
          improved = true;
        }
      }
    }
  }
  return origin ? pts.slice(1) : pts;
}

export function routeMiles(stops, origin) {
  const pts = origin ? [origin, ...stops] : stops;
  let m = 0;
  for (let i = 1; i < pts.length; i++) m += milesBetween(pts[i - 1], pts[i]);
  return m;
}

const place = (s) => `${s.name}, ${s.address}, ${s.city}, ${s.state} ${s.zip || ""}`.trim();

// Google Maps directions link. Google caps waypoints (9 on desktop/app, fewer in some mobile browsers).
export const MAX_STOPS = 10;
export function googleMapsUrl(stops, origin) {
  const p = new URLSearchParams({ api: "1", travelmode: "driving" });
  const list = stops.slice(0, MAX_STOPS);
  if (origin) p.set("origin", `${origin.lat},${origin.lng}`);
  p.set("destination", place(list[list.length - 1]));
  const mid = list.slice(0, -1);
  if (mid.length) p.set("waypoints", mid.map(place).join("|"));
  return `https://www.google.com/maps/dir/?${p}`;
}

export function directionsUrl(s) {
  const q = encodeURIComponent(place(s));
  return /iPhone|iPad|Macintosh/.test(navigator.userAgent)
    ? `https://maps.apple.com/?daddr=${q}`
    : `https://www.google.com/maps/dir/?api=1&destination=${q}`;
}
