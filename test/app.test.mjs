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

test("a topic's news links in a search: our own story instead of a link, once, and news without a time after our newest stories", () => {
  const code = [part("function order(items)", "// A search: the stories with more"), part("function arrange(items)", "// ---------- older days"), part("const extId =", "// The search list drawn again")].join("\n");
  const show = new Function("list", "ox", "lang", `const searching = () => true, PLACE_TABS = new Set(["state", "district"]), dayWanted = (d) => list.day === "all" || d === list.day, istDay = (ms) => new Date(ms).toISOString().slice(0, 10), simpleOf = () => "";\n${code}\nreturn arrange(list.loaded.filter((it) => list.rank.tiers.has(it)));`);
  const now = Math.round(Date.now() / 1000);
  const ago = (hours) => now - hours * 3600;
  const story = (i, hours) => ({ i, h: `EPFO ${i}`, t: ago(hours), m: 5, k: 1 });
  const loaded = [story("new", 2), story("noon", 11), story("old", 13), story("older", 50), { ...story("unwritten", 60), k: undefined, u: "https://news.example/unwritten" }];
  const link = (u, more) => ({ h: `News ${u}`, u: `https://news.example/${u}`, src: "Mint", ...more });
  const both = (it) => ({ hi: it, en: it });
  const trend = {
    news: [
      link("a", { t: ago(50), our: both(story("older", 50)) }), // the words of the topic find this story, too
      link("b"), // Google doesn't say when, and the robot doesn't know it
      link("h"), // … but GDELT does
      link("c", { t: ago(30), our: both(story("linked", 20)) }), // the words don't find it
      link("d", { t: ago(25), our: both(story("linked", 20)) }), // another newspaper's report of the same story
      link("e", { t: ago(5) }), // read by the robot, but not on our site
      link("f", { t: ago(40), our: { en: story("f-en", 40) } }), // (its Hindi can't be read)
      link("unwritten", { t: ago(60) }),
    ],
  };
  const list = { tab: "country", day: "all", sort: "newest", loaded, rank: { tiers: new Map(loaded.map((it) => [it, 2])) } };
  const ox = { trend, items: [link("g", { t: ago(1) }), link("h", { t: ago(9) })] }; // (found by GDELT)
  const names = (items) => items.map((it) => (it.web ? it.u.split("/").pop() : it.i));
  const shown = show(list, ox, "en");
  assert.deepEqual(names(shown), ["g", "new", "e", "h", "noon", "b", "old", "linked", "f-en", "older", "unwritten"]);
  assert.deepEqual(shown.filter((it) => it.web).map((it) => it.t0), [ago(1), ago(5), ago(9), 0], "0: nobody knows when");
  assert.deepEqual(names(show(list, ox, "hi")), ["g", "new", "e", "h", "noon", "b", "old", "linked", "f", "older", "unwritten"]);
  // a picked day: only what came out on this day
  const dayOf = (it) => new Date(it.t * 1000).toISOString().slice(0, 10);
  const day = dayOf({ t: ago(20) });
  const picked = show({ ...list, day, loaded: loaded.filter((it) => dayOf(it) === day) }, ox, "en");
  assert.ok(names(picked).includes("linked") && !names(picked).includes("b"));
  assert.deepEqual([...new Set(picked.map(dayOf))], [day]);
  // the State and District tabs: the links name no place
  assert.deepEqual(names(show({ ...list, tab: "state" }, ox, "en")), ["new", "noon", "old", "older", "unwritten"]);
  // no topic, only a search: what GDELT found, by its time
  assert.deepEqual(names(show(list, { trend: null, items: ox.items }, "en")), ["g", "new", "h", "noon", "old", "older", "unwritten"]);
});
