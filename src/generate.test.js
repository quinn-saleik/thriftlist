import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { generateCrawl, schedule, START_POINTS } from "./generate.js";

const { stores } = JSON.parse(readFileSync(new URL("../public/data/stores.json", import.meta.url)));
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sat11 = new Date("2026-12-19T17:00:00Z"); // Saturday 11am Nashville

test("generates a fitting East Nash vintage crawl", () => {
  const a = { origin: START_POINTS.east, kinds: ["vintage"], wants: ["clothing"], prices: [], minutes: 180, stops: [4, 5] };
  const out = generateCrawl(stores, a, { start: sat11, rand });
  assert.ok(out.ids.length >= 4 && out.ids.length <= 5, JSON.stringify(out));
  const route = out.ids.map((id) => stores.find((s) => s.id === id));
  assert.ok(route.every((s) => s.is_vintage));
  const sch = schedule(route, a.origin, sat11);
  assert.ok(sch.minutes <= 180);
  assert.ok(sch.stops.every((x) => x.status.open !== false));
});

test("respects price and says why when nothing fits", () => {
  const out = generateCrawl(stores, { origin: START_POINTS.downtown, kinds: ["market"], prices: ["$$$"], minutes: 90, stops: [2, 3] }, { start: sat11, rand });
  assert.deepStrictEqual(out.ids, []);
  assert.ok(out.reason);
});
