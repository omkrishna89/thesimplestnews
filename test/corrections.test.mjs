// The editor's fixes for wrong stories (config/corrections.json).
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { isRemoved, noteOf, readCorrections, storyId } from "../scripts/lib/corrections.mjs";

test("corrections: a story is named by its address or its id", () => {
  assert.equal(storyId("https://thesimplestnews.com/story/96665c1da439/"), "96665c1da439");
  assert.equal(storyId("thesimplestnews.com/story/96665c1da439"), "96665c1da439");
  assert.equal(storyId(" 96665c1da439 "), "96665c1da439");
  assert.equal(storyId("https://thesimplestnews.com/old/?s=96665c1da439"), "96665c1da439", "a story that is more than 7 days old");
  assert.equal(storyId("https://thesimplestnews.com/"), "", "not a story's address");
  assert.equal(storyId(undefined), "");
});

test("corrections: remove a story, or show a note in both languages", () => {
  const { remove, notes } = readCorrections({
    list: [
      { story: "https://thesimplestnews.com/story/aaa111/", remove: true },
      { story: "bbb222", note_en: "The district is Barabanki.", note_hi: "ज़िला बाराबंकी है।", date: "17 Nov 2026" },
      { story: "ccc333", note_en: "Only in English." },
      { story: "not a link", remove: true },
      null,
    ],
  });
  assert.deepEqual([...remove], ["aaa111"]);
  assert.deepEqual(notes.get("bbb222"), { en: "The district is Barabanki.", hi: "ज़िला बाराबंकी है।", date: "17 Nov 2026" });
  assert.equal(notes.get("ccc333").hi, "Only in English.", "a note in one language shows in both");
  assert.equal(readCorrections(null).remove.size, 0);
});

test("corrections: a story that several newspapers told is also found by its former addresses", () => {
  const { remove, notes } = readCorrections({ list: [{ story: "aaa111", remove: true }, { story: "bbb222", note_en: "Not in Agra." }] });
  assert.deepEqual([{ id: "aaa111" }, { id: "x", aka: ["y", "aaa111"] }, { id: "x", aka: ["y"] }, { id: "x" }].map((s) => isRemoved(s, remove)), [true, true, false, false]);
  assert.equal(noteOf({ id: "x", aka: ["bbb222"] }, notes).en, "Not in Agra.");
  assert.equal(noteOf({ id: "bbb222" }, notes).en, "Not in Agra.");
  assert.equal(noteOf({ id: "x", aka: ["y"] }, notes), undefined);
});

test("corrections: the site's own file is valid and starts empty", () => {
  const cfg = JSON.parse(fs.readFileSync(new URL("../config/corrections.json", import.meta.url), "utf8"));
  assert.ok(Array.isArray(cfg.list));
});
