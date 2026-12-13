import { test } from "node:test";
import assert from "node:assert";
import { optimizeOrder, routeMiles } from "./crawl.js";

test("optimizer never makes a route longer", () => {
  const pts = [
    { lat: 36.17, lng: -86.75 }, { lat: 35.92, lng: -86.87 }, { lat: 36.30, lng: -86.62 },
    { lat: 36.15, lng: -86.80 }, { lat: 35.85, lng: -86.39 }, { lat: 36.07, lng: -86.95 },
  ];
  const origin = { lat: 36.1627, lng: -86.7816 };
  const out = optimizeOrder(pts, origin);
  assert.strictEqual(out.length, pts.length);
  assert.ok(routeMiles(out, origin) <= routeMiles(pts, origin));
});
