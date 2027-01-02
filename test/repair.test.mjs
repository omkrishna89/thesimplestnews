// All repairs without AI together (scripts/lib/repair.mjs). Each of them has its own tests: letters, amounts, answers
import assert from "node:assert/strict";
import { test } from "node:test";
import { NOT_SAID, QUESTIONS, WHEN } from "../scripts/lib/answers.mjs";
import { repairTexts } from "../scripts/lib/repair.mjs";

const side = (lang, h, text, said = {}) => ({ h, p: [[lang === "hi" ? "क्या हुआ" : "What happened", text]], q: QUESTIONS.map((q) => said[q] || NOT_SAID[lang]) });
const pond = (more) => ({
  id: "pond", t: "तालाब के लिए 30 लाख रुपये", x: "", p: Date.parse("2026-12-30T10:00:00+05:30"),
  a: {
    hi: side("hi", "तालाब के लिए 30 लाख रुपये", "गांव को से से 30 लाख रुपये मिले।", { when: "बुधवार, 30 दिसंबर" }),
    en: side("en", "Rs 30 million for the pond", "The village got **Rs 30 million**. water", { when: "Monday, 30 December" }),
  },
  ...more,
});

test("a story gets all repairs: amounts, answers, small slips; a second time nothing changes", () => {
  const s = pond();
  s.a.en.q[WHEN] = "Monday, December 30, 2026."; // (so long an answer may be a sentence, and keeps its full stop: "December 30, 2026" is none)
  assert.deepEqual(repairTexts(s), [["30 million", "30 lakh"], ["30 million", "30 lakh"]]);
  assert.deepEqual([s.a.en.h, s.a.en.p[0][1], s.a.en.q[WHEN]], ["₹30 lakh for the pond", "The village got **₹30 lakh**.", "December 30, 2026"], "(it was a Wednesday)");
  assert.deepEqual([s.a.hi.p[0][1], s.a.hi.q[WHEN]], ["गांव को से 30 लाख रुपये मिले।", "बुधवार, 30 दिसंबर"]);
  const once = JSON.stringify(s);
  assert.deepEqual(repairTexts(s), []);
  assert.equal(JSON.stringify(s), once);
});

test("the article decides about an amount; without one the headline and the summary of the newspaper", () => {
  const s = pond({ t: "तालाब की खबर", x: "गांव को 30 लाख रुपये मिले" });
  assert.equal(repairTexts(structuredClone(s)).length, 2, "(the summary)");
  assert.equal(repairTexts({ ...structuredClone(s), x: "" }).length, 0, "nothing tells which one is right");
  assert.equal(repairTexts({ ...structuredClone(s), x: "" }, "तालाब की खबर . सरकार ने 30 लाख रुपये दिए").length, 2, "(the article)");
});

test("the newspaper names only the weekday: the day is counted again", () => {
  const s = pond({ x: "गांव को मंगलवार को 30 लाख रुपये मिले" });
  s.a.hi.q[WHEN] = "मंगलवार, 30 दिसंबर";
  s.a.en.q[WHEN] = "Tuesday, 30 December";
  repairTexts(s);
  assert.deepEqual([s.a.hi.q[WHEN], s.a.en.q[WHEN]], ["मंगलवार, 29 दिसंबर", "Tuesday, 29 December"]);
});

test("a story whose Hindi nobody can read: only small slips", () => {
  const s = pond({ bad: 1 });
  assert.deepEqual([repairTexts(s), s.a.en.h, s.a.en.q[WHEN]], [[], "₹30 million for the pond", "Monday, 30 December"]);
});
