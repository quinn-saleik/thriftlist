import { test } from "node:test";
import assert from "node:assert/strict";
import { agenda, occurrences } from "./events.js";

const tue = new Date(2026, 11, 15); // Tue Dec 15 2026
const evs = [
  { id: "wed", title: "Senior Wed", kind: "deal", weekly_day: 3 },
  { id: "flea", title: "Flea", kind: "flea", starts_on: "2026-12-18", ends_on: "2026-12-20" },
  { id: "jan", title: "Jan flea", kind: "flea", starts_on: "2027-01-08", ends_on: "2027-01-10" },
];

test("weekly deals repeat, multi-day events list once", () => {
  const occ = occurrences(evs, tue, 30);
  assert.equal(occ.filter((o) => o.e.id === "wed").length, 5);
  assert.equal(occ.filter((o) => o.e.id === "flea").length, 1);
});

test("agenda sections", () => {
  const a = agenda(evs, tue);
  assert.deepEqual(a.map((s) => s.name), ["Tomorrow · Wed", "Later this week", "Coming up"]);
  assert.equal(a[2].items[0].e.id, "jan"); // weekly deals only in the first week
  assert.equal(agenda(evs, tue, "flea").flatMap((s) => s.items).length, 2);
});

test("an event already underway shows today", () => {
  const sat = new Date(2026, 11, 19);
  assert.equal(agenda(evs, sat)[0].items[0].e.id, "flea");
});
