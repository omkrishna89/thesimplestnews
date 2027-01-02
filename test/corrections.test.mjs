// The editor's fixes for wrong stories (config/corrections.json).
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { againOf, changeTexts, isAgain, isRemoved, noteOf, readCorrections, storyId } from "../scripts/lib/corrections.mjs";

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

const text = (h, p, q) => ({ h, p: [["What happened", p]], q });
const story = () => ({
  id: "sss1",
  aka: ["before"],
  a: {
    hi: text("इंदौर में सुशीला वर्मा से ठगी", "ठगों ने **सुशीला वर्मा** नाम की 68 साल की महिला से **₹5 लाख** लिए।", ["सुशीला वर्मा", "68 साल"]),
    en: text("Woman cheated in Sonapur", "Cheats took **₹5 lakh** from **Sushila Verma**, a 68-year-old woman from Sonapur.", ["Sushila Verma", "68 years old"]),
  },
});
const changed = (change, s = story(), id = "sss1") => (changeTexts(s, readCorrections({ list: [{ story: id, change }] }).changes) ? s.a : null);

test("corrections: other words for wrong ones, in all texts of the story; bold marks don't matter and stay in pairs", () => {
  const a = changed({ "Sushila Verma, a 68-year-old woman": "a woman", "Sushila Verma": "A woman", "68 years old": "Not mentioned", "सुशीला वर्मा नाम की 68 साल की महिला": "एक महिला", "सुशीला वर्मा": "महिला", "68 साल": "जानकारी नहीं", Sonapur: "Indore" });
  assert.deepEqual(a.en, text("Woman cheated in Indore", "Cheats took **₹5 lakh** from **a woman** from Indore.", ["A woman", "Not mentioned"]));
  assert.deepEqual(a.hi, text("इंदौर में महिला से ठगी", "ठगों ने **एक महिला** से **₹5 लाख** लिए।", ["महिला", "जानकारी नहीं"]));
  assert.equal(changed({ "₹5 lakh from Sushila": "**₹6 lakh** from Sushila" }).en.p[0][1], "Cheats took **₹6 lakh** from Sushila Verma, a 68-year-old woman from Sonapur.".replace("Sushila Verma", "Sushila** Verma**"));
  assert.ok(changed({ "Sushila Verma": "Meera" }, story(), "before"), "also by a former address of the story");
  assert.equal(changed({ "Sushila Verma": "Meera" }, story(), "other"), null, "not in other stories");
  assert.equal(changed({ Sona: "Gold", "Verm": "Warm", "8 साल": "9 साल" }), null, "never a part of a word");
});

test("corrections: other words also in the answers from other newspapers, in the names of the place, and in the reports of a story", () => {
  const all = { ...story(), fill: { q: { 14: { hi: "79 साल", en: "79 years old", pub: { en: "NDTV", hi: "एनडीटीवी" } } } } };
  all.a.place = { country: "India", local: "Sonapur", spot: "" };
  const change = { Sonapur: "Sonpur", "79 years old": "78 years old", "79 साल": "78 साल" };
  assert.deepEqual(changed(change, all).place, { country: "India", local: "Sonpur", spot: "" });
  assert.deepEqual(all.fill.q[14], { hi: "78 साल", en: "78 years old", pub: { en: "NDTV", hi: "एनडीटीवी" } });
  assert.equal(changed(change, all), null, "the next run: nothing to do");
  changed({ "78 years old": "Not mentioned", "78 साल": "जानकारी नहीं" }, all);
  assert.deepEqual(all.fill.q, {}, "a wrong answer from another newspaper can be taken out");
  const none = changed({ "68 years old": "Not mentioned", "Sushila Verma": "Not mentioned" });
  assert.deepEqual([none.en.q, none.en.p], [["Not mentioned", "Not mentioned"], story().a.en.p], "(as a whole answer, never inside a sentence)");
  const { changes } = readCorrections({ list: [{ story: "sss1", change }] });
  const report = { ...story(), id: "other", aka: undefined, s: "dup", dup: "sss1" };
  assert.deepEqual([changeTexts(report, changes), changeTexts(report, changes, ["sss1"]), report.a.en.h], [false, true, "Woman cheated in Sonpur"]);
});

test("corrections: a number is never changed inside another one", () => {
  const s = { id: "sss1", a: { hi: text("12 घायल", "12 लोग घायल, 12,500 रुपये मिले", ["3.12 किमी"]), en: text("12 hurt", "12 people were hurt and get ₹12,500 each, or ₹12.5 a day.", ["₹5,12", "3.12 km"]) } };
  const a = changed({ 12: "15" }, s);
  assert.deepEqual([a.hi, a.en], [text("15 घायल", "15 लोग घायल, 12,500 रुपये मिले", ["3.12 किमी"]), text("15 hurt", "15 people were hurt and get ₹12,500 each, or ₹12.5 a day.", ["₹5,12", "3.12 km"])]);
});

test("corrections: the same words are not put in twice, and odd entries do nothing", () => {
  const s = story();
  const change = { "Sushila Verma": "Mrs Sushila Verma", "a 68-year-old": "a 68-year-old ($1, 50%)" };
  assert.equal(changed(change, s).en.q[0], "Mrs Sushila Verma");
  assert.equal(s.a.en.p[0][1], "Cheats took **₹5 lakh** from **Mrs Sushila Verma**, a 68-year-old ($1, 50%) woman from Sonapur.");
  assert.equal(changed(change, s), null, "the next run: nothing to do");
  s.a.en.p[0][1] = "**Mrs** Sushila Verma lost ₹5 lakh.";
  assert.equal(changed(change, s), null, "… also when only a part of the right words is bold");
  for (const odd of [{ "": "x" }, { "**": "x" }, { "Sushila Verma": "" }, { "Sushila Verma": 5 }, "Sushila Verma", ["Sushila Verma"], null]) assert.equal(changed(odd), null, JSON.stringify(odd));
  assert.equal(changeTexts({ id: "sss1" }, readCorrections({ list: [{ story: "sss1", change }] }).changes), false, "a story without a text");
});

test("corrections: a story is written again once for each date; words, note and a new text go together", () => {
  const list = [{ story: "sss1", again: true, date: "2 Jan 2027", note_en: "New text.", change: { ab: "cd" } }, { story: "sss2", again: true }, { story: "sss3", again: "yes" }];
  const { again, notes, changes } = readCorrections({ list });
  assert.deepEqual([...again], [["sss1", "2 Jan 2027"], ["sss2", "once"]]);
  assert.deepEqual([notes.get("sss1").en, changes.get("sss1")], ["New text.", [["ab", "cd"]]]);
  assert.deepEqual([story(), { id: "x", aka: ["y", "sss2"] }, { id: "x" }].map((s) => [isAgain(s, again), againOf(s, again)]), [[true, { sss1: "2 Jan 2027" }], [true, { sss2: "once" }], [false, {}]]);
  // the robot remembers what it has done
  const then = (followed) => [...readCorrections({ list }, followed).again.keys()];
  assert.deepEqual(then({ sss1: "2 Jan 2027" }), ["sss2"]);
  assert.deepEqual(then({ sss1: "1 Jan 2027", sss2: "once" }), ["sss1"], "a second correction of the same story");
  assert.equal(readCorrections({ list }, { sss1: "2 Jan 2027" }).notes.get("sss1").en, "New text.", "the note stays");
});

test("corrections: two lines for the same story: the words of both are put in", () => {
  const { changes } = readCorrections({ list: [{ story: "sss1", change: { Sonapur: "Indore" } }, { story: "sss1", change: { "Sushila Verma": "A woman" } }] });
  assert.deepEqual(changes.get("sss1"), [["Sonapur", "Indore"], ["Sushila Verma", "A woman"]]);
});

test("corrections: the site's own file is valid", () => {
  const { list } = JSON.parse(fs.readFileSync(new URL("../config/corrections.json", import.meta.url), "utf8"));
  const { remove, notes, changes, again } = readCorrections({ list });
  const used = new Set([...remove, ...notes.keys(), ...changes.keys(), ...again.keys()]);
  for (const c of list) assert.ok(used.has(storyId(c.story)) && c.date, `this line does nothing: ${JSON.stringify(c)}`);
});

test("a letter with a dot is found in both of its spellings", () => {
  const s = { id: "936382456c67", a: { en: { h: "", p: [], q: [] }, hi: { h: "", p: [["क्या हुआ", "\u095bमीन के **का\u0917\u093c\u095b** मिले"]], q: [] } } }; // (ज़, ग़: one letter, or two)
  assert.equal(changeTexts(s, new Map([[s.id, [["\u091c\u093cमीन के का\u095a\u091c\u093c", "खेत के कागज"]]]])), true);
  assert.equal(s.a.hi.p[0][1].replaceAll("**", ""), "खेत के कागज मिले");
});
