// The panel "Your place": how a place is written, PIN codes, typed letters in colour, and its texts.
// (Opening it, GPS and the lists need a browser.)
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { markHit, pinDigits, placeText, wholeState } from "../src/assets/js/panel.js";
import { T } from "../src/assets/js/ui.js";

const P = { states: { rj: { en: "Rajasthan", hi: "राजस्थान" }, dl: { en: "Delhi", hi: "दिल्ली" } }, names: { "rj/jaipur": "जयपुर", "dl/delhi": "दिल्ली" } };
const loc = (s, d, t, l, names) => ({ c: "in", s, d, t, l, approx: false, names });

test("a place is written in the reader's language: short in the top bar, one clear line in the panel", () => {
  const sanganer = loc("rj", "jaipur", "sanganer", "", { d: "Jaipur", t: "Sanganer", l: "", hi: { d: "जयपुर", t: "सांगानेर", l: "" } });
  assert.deepEqual(placeText(sanganer, "en", P), { short: "Sanganer", bar: "Sanganer, Jaipur, Rajasthan", line: "Sanganer, Jaipur district, Rajasthan" });
  assert.deepEqual(placeText(sanganer, "hi", P), { short: "सांगानेर", bar: "सांगानेर, जयपुर, राजस्थान", line: "सांगानेर, जयपुर जिला, राजस्थान" });
  // names can also be { en, hi } pairs
  assert.equal(placeText({ ...sanganer, names: { d: { en: "Jaipur", hi: "जयपुर" }, t: { en: "Sanganer", hi: "सांगानेर" }, l: "" } }, "hi", P).line, "सांगानेर, जयपुर जिला, राजस्थान");
  // saved before this panel: only English names; the site's list knows the district in Hindi
  assert.equal(placeText(loc("rj", "jaipur", "sanganer", "sitapura", { d: "Jaipur", t: "Sanganer", l: "Sitapura" }), "hi", P).bar, "Sitapura, जयपुर, राजस्थान");
});

test("no name of a place is written twice", () => {
  assert.equal(placeText(loc("rj", "jaipur", "jaipur", "jaipur", { d: "Jaipur", t: "Jaipur", l: "Jaipur" }), "hi", P).line, "जयपुर, राजस्थान");
  assert.equal(placeText(loc("dl", "delhi", "", "", { d: "Delhi", t: "", l: "" }), "en", P).line, "Delhi");
  assert.equal(placeText(loc("dl", "delhi", "", "karol-bagh", { d: "Delhi", t: "", l: "Karol Bagh" }), "en", P).line, "Karol Bagh, Delhi");
  assert.equal(placeText(loc("rj", "jaipur", "", "", { d: "Jaipur", t: "", l: "" }), "en", P).line, "Jaipur district, Rajasthan");
});

test("a whole state, a place outside India, and a page without its list of states", () => {
  assert.deepEqual(placeText(wholeState("rj"), "hi", P), { short: "राजस्थान", bar: "राजस्थान", line: "राजस्थान" });
  assert.equal(placeText({ c: "world", approx: true, names: { l: "Dubai" } }, "hi", P).short, "Dubai");
  assert.equal(placeText({ c: "world", names: { d: "", t: "", l: "" } }, "en", P).line, "Outside India");
  assert.equal(placeText(loc("rj", "jaipur", "", "", { d: "Jaipur", t: "", l: "" }), "en", null).bar, "Jaipur");
});

test("PIN codes: Hindi digits, spaces and hyphens are fine; a name is not a PIN code", () => {
  assert.equal(pinDigits("३०२ ०२९"), "302029");
  assert.equal(pinDigits(" 302-029 "), "302029");
  assert.equal(pinDigits("3020"), "3020");
  assert.equal(pinDigits("sector 62"), "");
  assert.equal(pinDigits(""), "");
});

test("the typed letters in colour; a Hindi letter keeps its signs", () => {
  assert.equal(markHit("Sanganer", [0, 5]), "<mark>Sanga</mark>ner");
  assert.equal(markHit("सांगानेर", [0, 4]), "<mark>सांगा</mark>नेर");
  assert.equal(markHit("सत्ता", [0, 3]), "<mark>सत्ता</mark>");
  assert.equal(markHit("Sanganer", [0, 0]), "Sanganer");
  assert.equal(markHit("<b>", undefined), "&lt;b&gt;");
});

test("the panel has the same texts in Hindi and English; none is missing, none is left over", () => {
  const keys = (o, at = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" && !Array.isArray(v) ? keys(v, `${at}${k}.`) : `${at}${k}: ${Array.isArray(v) ? v.length : typeof v}`));
  assert.deepEqual(keys(T.hi.place), keys(T.en.place));
  const [panel, app] = ["panel.js", "app.js"].map((f) => fs.readFileSync(`src/assets/js/${f}`, "utf8"));
  for (const [, k] of panel.matchAll(/\bL\.(\w+)/g)) assert.ok(k in T.en.place, `missing: ${k}`);
  for (const k in T.en.place) assert.match(panel + app, new RegExp(`\\.${k}\\b`), `not used: ${k}`);
  // GPS did not work: each reason has its own text
  assert.equal(new Set(Object.values(T.en.place.why)).size, 6);
});

test("the exact position is not sent to another website", () => {
  const code = ["app.js", "panel.js"].map((f) => fs.readFileSync(`src/assets/js/${f}`, "utf8")).join("\n");
  assert.doesNotMatch(code, /latitude|longitude|getCurrentPosition|nominatim/i, "GPS is only in place.js");
  assert.deepEqual(code.match(/https:\/\/api\.bigdatacloud\.net[^"'`]*/g), ["https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en"], "the rough guess: only the internet address");
});
