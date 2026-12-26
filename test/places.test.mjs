import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { ALIASES, COVERED, DISTRICTS, STATES, districtName, districtSlug, districtsForBrowser, repairPlaces, stateCode } from "../scripts/lib/places.mjs";
import { districtKey, slug } from "../src/assets/js/ui.js";

test("state names and codes", () => {
  assert.equal(stateCode("IN-UP"), "up");
  assert.equal(stateCode("Uttar Pradesh"), "up");
  assert.equal(stateCode("IN-CT"), "cg");
  assert.equal(stateCode("Uttaranchal"), "uk");
  assert.equal(stateCode("Atlantis"), "");
});

test("one spelling for every district", () => {
  assert.equal(districtSlug("up", "Kanpur Nagar District"), "kanpur-nagar");
  assert.equal(districtSlug("up", "Kanpur"), "kanpur-nagar");
  assert.equal(districtSlug("up", "Allahabad"), "prayagraj");
  assert.equal(districtSlug("up", "Barabanki district"), "barabanki");
  assert.equal(districtSlug("hr", "Gurgaon"), "gurugram");
  assert.equal(districtSlug("dl", "South Delhi"), "delhi");
  assert.equal(districtSlug("br", "Purnea"), "purnia");
  assert.equal(districtSlug("jh", "Purbi Singhbhum district"), "east-singhbhum");
});

test("the list of districts: clean keys, and every other spelling leads to one of them", () => {
  assert.deepEqual(Object.keys(DISTRICTS).sort(), Object.keys(STATES).sort(), "every state has its districts");
  assert.equal(Object.values(DISTRICTS).flatMap((list) => Object.keys(list)).length, 778);
  for (const [s, list] of Object.entries(DISTRICTS))
    for (const [k, n] of Object.entries(list)) {
      assert.match(k, /^[a-z0-9-]+$/);
      assert.ok(n.en && /^[\u0900-\u097f 0-9.()-]+$/.test(n.hi), `${s}/${k} has both names`);
      for (const name of [k, n.en, n.hi]) assert.equal(districtSlug(s, name), k, `${s}: ${name}`);
    }
  for (const [s, list] of Object.entries(ALIASES))
    for (const [k, d] of Object.entries(list)) {
      if (k === "*") continue;
      assert.equal(slug(k), k, `${s}/${k}: slug() makes "${slug(k)}" of it, so it would never be found`);
      assert.ok(!DISTRICTS[s][k], `${s}/${k} is a district itself`);
      assert.ok(d === "" || DISTRICTS[s][d], `${s}/${k} -> ${d}`);
    }
  assert.ok(COVERED.every((s) => DISTRICTS[s]));
  const P = districtsForBrowser();
  for (const k of Object.keys(P.names)) assert.ok(DISTRICTS[k.split("/")[0]][k.split("/")[1]], `${k}: a big town of a district of today`);
  for (const [s, list] of Object.entries(P.moved)) for (const [k, d] of Object.entries(list)) assert.ok(DISTRICTS[s][d] && DISTRICTS[s][k.split("/")[0]], `${s}/${k} -> ${d}`);
  // the page finds the same keys for the reader's place ("" for a district that is not in this state)
  for (const [s, name, d] of [["up", "Kanpur Nagar", "kanpur-nagar"], ["up", "Allahabad", "prayagraj"], ["dl", "South Delhi", "delhi"], ["hr", "Chandigarh", ""], ["up", "New Delhi", ""], ["up", undefined, ""]]) assert.equal(districtKey(P, s, name), d, name);
  const { feeds } = JSON.parse(fs.readFileSync(new URL("../config/sources.json", import.meta.url), "utf8"));
  assert.deepEqual(feeds.filter((f) => f.district && !DISTRICTS[f.state]?.[f.district]).map((f) => f.id), [], "the news feeds of districts use these keys too");
  assert.deepEqual([districtName("up", "maharajganj", "hi"), districtName("up", "raebareli", "en"), districtName("up", "x", "en")], ["महराजगंज", "Rae Bareli", ""]);
});

test("only real districts of the state get a key", () => {
  // names with "and": first the whole name, then the first district in it
  assert.equal(districtSlug("hp", "Lahaul and Spiti"), "lahaul-and-spiti");
  assert.equal(districtSlug("an", "North and Middle Andaman"), "north-and-middle-andaman");
  assert.equal(districtSlug("mp", "Bhopal and Indore"), "bhopal");
  assert.equal(districtSlug("rj", "Churu, Deeg, Karauli"), "churu");
  assert.equal(districtSlug("up", "Allahabad and Varanasi"), "prayagraj");
  // Hindi names, older names
  assert.equal(districtSlug("rj", "जयपुर"), "jaipur");
  assert.equal(districtSlug("up", "इलाहाबाद"), "prayagraj");
  assert.equal(districtSlug("br", "Bhojpur (Arrah)"), "bhojpur");
  // news from Chandigarh or New Delhi about a state stays news of the state
  for (const [s, name] of [["hr", "Chandigarh"], ["pb", "Chandigarh"], ["up", "New Delhi"], ["rj", "Atlantis"], ["up", ""]]) assert.equal(districtSlug(s, name), "", name);
});

test("saved stories, feeds' hints and learned names with another spelling are put right", () => {
  const story = (s, d, more = {}) => ({ st: s, d, sc: "district", loc: { c: "in", s, d, ...more } });
  const db = {
    stories: [
      story("up", "gautam-buddha-nagar", { l: "noida" }),
      story("hr", "chandigarh", { t: "x", l: "y" }),
      story("hr", "hisar", { t: "hansi" }),
      story("rj", "jaipur"),
      { st: "up", d: "", sc: "country", loc: { c: "in", s: "up" } },
      { sc: "world", loc: { c: "world" } },
      { s: "new" },
    ],
    names: { "up/bulandshahar": "बुलन्दशहर", "up/bulandshahar/khurja": "खुर्जा", "up/jaipur-nagar": "?", "hr/hisar/hansi": "हांसी" },
  };
  assert.equal(repairPlaces(db), 3);
  const [noida, chandigarh, hansi, jaipur] = db.stories;
  assert.deepEqual([noida.loc, noida.d, noida.sc], [{ c: "in", s: "up", d: "gautam-buddh-nagar", l: "noida" }, "gautam-buddh-nagar", "district"]);
  assert.deepEqual([chandigarh.loc, chandigarh.d, chandigarh.sc], [{ c: "in", s: "hr" }, undefined, "state"], "it stays news of Haryana");
  assert.equal(hansi.loc.d, "hansi", "a tehsil that is in a new district now");
  assert.equal(jaipur.loc.d, "jaipur");
  assert.deepEqual(db.names, { "up/bulandshahr": "बुलंदशहर", "up/bulandshahr/khurja": "खुर्जा", "hr/hansi/hansi": "हांसी" });
  assert.equal(repairPlaces(db), 0, "nothing left to do");
  // the places in the other newspapers' reports of the same news
  const many = { ...story("up", "agra"), also: [{ sc: "district", loc: { c: "in", s: "up", d: "gautam-buddha-nagar" } }, { sc: "district", loc: { c: "in", s: "hr", d: "chandigarh" } }, { sc: "country", loc: { c: "in" } }, { u: "x" }] };
  assert.equal(repairPlaces({ stories: [many], names: {} }), 2);
  assert.deepEqual(many.also.map((r) => [r.loc?.d, r.sc]), [["gautam-buddh-nagar", "district"], [undefined, "state"], [undefined, "country"], [undefined, undefined]]);
  assert.equal(many.loc.d, "agra");
});
