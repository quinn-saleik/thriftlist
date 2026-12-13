import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { parseHours, openStatus } from "./hours.js";

// Nashville is UTC-6 in December.
const at = (iso) => new Date(iso);

test("chain hours", () => {
  const w = parseHours("Mon-Sat 9am-8pm; Sun 10am-6pm (chain-wide)");
  assert.deepStrictEqual(w[1], [[540, 1200]]);
  assert.deepStrictEqual(w[0], [[600, 1080]]);
});
test("bare numbers", () => {
  const w = parseHours("Sun 10-6; Mon 11-5; Tue closed; Wed-Fri 11-5; Sat 10-6");
  assert.deepStrictEqual(w[0], [[600, 1080]]);
  assert.deepStrictEqual(w[2], []);
  assert.deepStrictEqual(parseHours("Mon-Sat 10am-5pm; Sun 1-5pm")[0], [[780, 1020]]);
  assert.deepStrictEqual(parseHours("Mon-Sat 9am-8pm; Sun 12-6pm")[0], [[720, 1080]]);
  assert.deepStrictEqual(parseHours("Fri 11am-2pm; Sat 9-11am")[6], [[540, 660]]);
});
test("unknowns", () => {
  assert.strictEqual(parseHours("By reservation"), null);
  assert.strictEqual(parseHours("Seasonal sale"), null);
  assert.strictEqual(parseHours(""), null);
});
test("open status", () => {
  const h = "Mon-Sat 9am-8pm; Sun 10am-6pm";
  assert.strictEqual(openStatus(h, at("2026-12-14T16:00:00Z")).open, true); // Mon 10am
  assert.strictEqual(openStatus(h, at("2026-12-14T13:00:00Z")).label, "Opens 9am"); // Mon 7am
  assert.strictEqual(openStatus(h, at("2026-12-15T03:00:00Z")).open, false); // Mon 9pm
  assert.strictEqual(openStatus("Closed Tue-Wed", at("2026-12-16T18:00:00Z")).open, false); // Wed
  assert.strictEqual(openStatus("Closed Tue-Wed", at("2026-12-17T18:00:00Z")).open, null); // Thu unknown
  assert.strictEqual(openStatus("Thu-Sat 10am-5pm", at("2026-12-14T18:00:00Z")).label, "Closed now"); // Mon
});
test("seed data parses or degrades", () => {
  const { stores } = JSON.parse(readFileSync(new URL("../public/data/stores.json", import.meta.url)));
  const withHours = stores.filter((s) => s.hours);
  const parsed = withHours.filter((s) => parseHours(s.hours));
  const failed = withHours.filter((s) => !parseHours(s.hours)).map((s) => s.hours);
  console.log(`parsed ${parsed.length}/${withHours.length}; unparsed:`, failed);
  assert.ok(parsed.length >= withHours.length - 10);
});
