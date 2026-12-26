// Small parts of the browser's own file (src/assets/js/app.js), taken out of it as text
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";

const app = fs.readFileSync("src/assets/js/app.js", "utf8");
const part = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));

test("the State and District tabs: the places of all the newspapers count, in a search and in the Stocks box", () => {
  const code = `${part("function inTab(it, tab)", "// All news about the reader's stocks at once")}`;
  const list = { tab: "state", ofStock: new Set(["a"]) };
  const make = new Function("loc", "list", "isSearch", `const PLACE_TABS = new Set(["state", "district"]), PLACE_KEY_TABS = new Set(["district"]), searching = () => isSearch, watching = () => !isSearch, found = () => true, dayWanted = () => true, istDay = () => "", matchesWatch = () => false, inGroups = () => true;\n${code}\nreturn keep;`);
  const many = { i: "a", t: 0, sc: "state", p: ["up", "agra"], ps: ["cg/bilaspur", "br/"] };
  const one = { i: "a", t: 0, sc: "state", p: ["up", "agra"] };
  const tabs = (loc, it) => [true, false].map((isSearch) => ["state", "district"].map((tab) => make(loc, { ...list, tab }, isSearch)(it)).join());
  const both = (x) => [x, x];
  assert.deepEqual(tabs({ c: "in", s: "up", d: "agra" }, many), both("true,true"));
  assert.deepEqual(tabs({ c: "in", s: "up", d: "agra" }, one), both("true,true"), "one newspaper: no ps");
  assert.deepEqual(tabs({ c: "in", s: "up", d: "mathura" }, many), both("true,false"));
  assert.deepEqual(tabs({ c: "in", s: "cg", d: "bilaspur" }, many), both("true,true"), "a place that only another newspaper names");
  assert.deepEqual(tabs({ c: "in", s: "hp", d: "bilaspur" }, many), both("false,false"), "a district of the same name in another state");
  assert.deepEqual(tabs({ c: "in", s: "br", d: "" }, many), both("true,false"), "only the state is known");
  assert.deepEqual(tabs(null, many), both("false,false"));
});
