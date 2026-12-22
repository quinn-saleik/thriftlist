import test from "node:test";
import assert from "node:assert/strict";
import { encodeNote, readNote } from "./note.js";

test("a note survives the trip through a link", () => {
  const h = `#note=${encodeNote("Hello there! 🎉\nLine one.\nLine two, it's here.")}`;
  assert.match(h, /^#note=[\w-]+$/);
  assert.deepEqual(readNote(h), { title: "Hello there! 🎉", body: "Line one.\nLine two, it's here." });
});

test("missing or broken notes are ignored", () => {
  for (const h of ["", "#", "#access_token=abc", "#note=", "#note=%%%", "#note=_", "#note=__8"]) assert.equal(readNote(h), null);
});
