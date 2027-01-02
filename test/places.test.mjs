import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { ALIASES, COVERED, DISTRICTS, STATES, districtName, districtSlug, districtsForBrowser, locate, repairPlaces, scopeOf, stateCode } from "../scripts/lib/places.mjs";
import { knownWords, settleNames } from "../scripts/lib/spelling.mjs";
import { foldText } from "../src/assets/js/search.js";
import { districtKey, slug } from "../src/assets/js/ui.js";

// The AI's place details as they are saved: { local: "Bas/बास" } = English name/Hindi name ("/बैरिया": the AI gave only the Hindi one)
const details = (names) => Object.fromEntries(Object.entries({ country: "India/भारत", ...names }).flatMap(([k, v]) => [[k, v.split("/")[0]], [`${k}_hi`, v.split("/")[1] || ""]]));
// where a story with these details is filed (feed: the news feed's own state and district)
const filed = (names, feed) => locate({ a: { place: details(names) }, ...feed });

test("state names and codes", () => {
  assert.equal(stateCode("IN-UP"), "up");
  assert.equal(stateCode("Uttar Pradesh"), "up");
  assert.equal(stateCode("IN-CT"), "cg");
  assert.equal(stateCode("Uttaranchal"), "uk");
  assert.deepEqual(["Keralam", "केरलम", "जम्मू और कश्मीर", "अंडमान और निकोबार द्वीप समूह", "मध्यप्रदेश", "झारखण्ड", "नई दिल्ली"].map(stateCode), ["kl", "kl", "jk", "an", "mp", "jh", "dl"], "as the AI writes them, too");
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

test("in which lists a story is: the AI's names in English or Hindi, and up to three districts", () => {
  const UP = "Uttar Pradesh/उत्तर प्रदेश";
  assert.deepEqual(filed({ local: "Zaidpur/जैदपुर", tehsil: "Nawabganj/नवाबगंज", district: "Barabanki/बाराबंकी", state: UP }), { c: "in", s: "up", d: "barabanki", t: "nawabganj", l: "zaidpur" });
  assert.deepEqual(filed({ country: "France/फ्रांस", local: "Paris/पेरिस" }, { st: "up", d: "agra" }), { c: "world" });
  // names that the AI gave only in Hindi: the site's own lists know the English ones
  assert.deepEqual(filed({ local: "/बैरिया", tehsil: "/बैरिया", district: "Ballia/बलिया", state: UP }), { c: "in", s: "up", d: "ballia", t: "bairia", l: "bairia" });
  assert.deepEqual(filed({ local: "/कानपुर देहात", district: "/कानपुर देहात", state: "/उत्तर प्रदेश" }, { st: "up", d: "kanpur-nagar" }), { c: "in", s: "up", d: "kanpur-dehat", l: "kanpur-dehat" }, "not the news feed's district");
  // … but "डुमरी" is a town of other districts, and the village in Palamu is in no list
  assert.deepEqual(filed({ local: "/डुमरी", tehsil: "/नौडीहा बाजार", district: "Palamu/पलामू", state: "Jharkhand/झारखंड" }), { c: "in", s: "jh", d: "palamu", t: "nawadiha-bazar" });
  // several districts: in the lists of the first three
  assert.deepEqual(filed({ local: "Sahibganj and Pakur/साहिबगंज और पाकुड़", district: "Sahibganj and Pakur/साहिबगंज और पाकुड़", state: "Jharkhand/झारखंड" }), { c: "in", s: "jh", d: "sahibganj", l: "sahibganj-and-pakur", more: ["pakur"] });
  assert.deepEqual(filed({ local: "/महाराष्ट्र", district: "/सोलापुर, धाराशिव, लातूर, परभणी", state: "Maharashtra/महाराष्ट्र" }), { c: "in", s: "mh", d: "solapur", more: ["dharashiv", "latur"] });
  assert.deepEqual(filed({ district: "Gwalior/ग्वालियर और उज्जैन", state: "Madhya Pradesh/मध्य प्रदेश" }).more, ["ujjain"], "the second one only in Hindi");
  assert.deepEqual(filed({ district: "Mayiladuthurai, Ramanathapuram, Tenkasi/मयिलादुथुराई, रामनाथपुरम, तेनकासी", state: "Tamil Nadu/तमिलनाडु" }), { c: "in", s: "tn", d: "mayiladuthurai", more: ["ramanathapuram", "tenkasi"] }, "a Hindi spelling that the lists don't have");
  assert.equal(filed({ district: "Lahaul and Spiti/लाहौल और स्पीति", state: "Himachal Pradesh/हिमाचल प्रदेश" }).more, undefined, "one district");
  const nicobar = { local: "Andaman and Nicobar Islands/अंडमान और निकोबार द्वीप समूह", district: "/अंडमान और निकोबार", state: "Andaman and Nicobar Islands/अंडमान और निकोबार द्वीप समूह" };
  assert.deepEqual(filed(nicobar), { c: "in", s: "an" }, "the whole state, not its district Nicobar");
  // the news feed's own state, district and tehsil, when the AI names none, or for a story that it hasn't written yet
  const kotdwar = { st: "uk", d: "pauri-garhwal", th: "kotdwar" };
  assert.deepEqual(filed({ state: "Uttarakhand/उत्तराखंड" }, kotdwar), { c: "in", s: "uk", d: "pauri-garhwal", t: "kotdwar" });
  assert.deepEqual(locate({ lv: "district", ...kotdwar }), { c: "in", s: "uk", d: "pauri-garhwal", t: "kotdwar" });
  assert.deepEqual(locate({ lv: "world" }), { c: "world" });
  assert.deepEqual(filed({ local: "Reckong Peo/रिकांगपिओ", district: "Kinnaur/किन्नौर", state: "Himachal Pradesh/हिमाचल प्रदेश" }, { st: "hp", d: "shimla", th: "rampur-bushahar" }), { c: "in", s: "hp", d: "kinnaur", l: "reckong-peo" }, "a tehsil of another district");
  assert.deepEqual(filed({ local: "Ahmedabad and Kolkata/अहमदाबाद और कोलकाता", state: "Gujarat and West Bengal/गुजरात और पश्चिम बंगाल" }, { st: "jh", d: "jamtara" }), { c: "in", s: "jh" }, "a district of another state");
});

test("how big the area of a story is: never smaller than the place that is known", () => {
  const scope = (sc, loc, lv) => scopeOf({ a: sc && { scope: sc }, lv }, { c: "in", ...loc });
  const mathura = { s: "up", d: "mathura" };
  assert.deepEqual(["local", "tehsil", "district", "state", "country", "world"].map((sc) => scope(sc, { ...mathura, t: "govardhan" })), ["tehsil", "tehsil", "district", "state", "country", "country"]);
  assert.deepEqual([scope("local", { ...mathura, l: "aring" }), scope("local", mathura), scope("local", { s: "up" }), scope("local", {})], ["local", "district", "state", "country"]);
  assert.deepEqual([scope("", mathura, "district"), scope("", { ...mathura, t: "govardhan" }, "district"), scope("", { s: "up" }, "state"), scope("", {}, "country")], ["district", "tehsil", "state", "country"], "not written yet: the news feed's area");
  assert.equal(scope("country", { c: "world" }), "world");
});

test("towns and tehsils that belong to another district today", () => {
  const list = (s, district, tehsil, local) => filed({ state: `${STATES[s].en}/`, district: `${district}/`, tehsil: `${tehsil}/`, local: `${local}/` }).d;
  assert.equal(list("rj", "Nagaur", "Makrana", "Makrana"), "didwana-kuchaman");
  assert.equal(list("cg", "Raigarh", "", "Sarangarh"), "sarangarh-bilaigarh");
  assert.equal(list("cg", "Koriya", "", "Chirmiri"), "manendragarh-chirmiri-bharatpur");
  assert.equal(list("hr", "Hisar", "Bas", "Bas"), "hansi", "also spelled Bass");
  assert.equal(list("hr", "Hisar", "Hansi", "Sisai"), "hansi", "a village in such a tehsil");
  assert.deepEqual(filed({ local: "/बालोतरा", district: "/बाड़मेर", state: "/राजस्थान" }), { c: "in", s: "rj", d: "balotra", l: "balotra" });
  // … and only there, also when the AI names the old district in both languages, or the old and the new one
  assert.deepEqual(filed({ local: "Hansi/हांसी", district: "Hisar/हिसार", state: "Haryana/हरियाणा" }), { c: "in", s: "hr", d: "hansi", l: "hansi" });
  assert.deepEqual(filed({ local: "Makrana/मकराना", district: "Nagaur/डीडवाना-कुचामन", state: "Rajasthan/राजस्थान" }), { c: "in", s: "rj", d: "didwana-kuchaman", l: "makrana" });
  // the old district's own town stays, and a village that is called nearly like such a town (Piprarhi, not Piprahi)
  assert.equal(list("hr", "Hisar", "Hansi", "Hisar"), "hisar");
  assert.equal(list("mp", "Shajapur", "Susner", "Shajapur and Susner"), "shajapur");
  assert.equal(list("br", "Sitamarhi", "Sitamarhi", "Piprarhi"), "sitamarhi");
  assert.equal(list("hr", "Hisar", "", "Barwala"), "hisar");

  // config/places.json: the site's own lists have each of them in its new district and not in the old one
  const read = (file) => JSON.parse(fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));
  const bare = (name) => foldText(slug(name)).replace(/ /g, ""); // (slug() makes "kuchaman" of "Kuchaman City")
  for (const [s, moved] of Object.entries(districtsForBrowser().moved)) {
    const towns = read(`src/assets/geo/names/state-${s}.json`);
    const listed = (d, name) => [[DISTRICTS[s][d].en], ...(towns[d] || [])].some(([en]) => bare(en) === bare(name));
    for (const [k, d] of Object.entries(moved)) {
      const [old, name] = k.split("/");
      assert.equal(slug(name), name, `${s}/${k}: slug() makes "${slug(name)}" of it, so the browser would never find it`);
      if (name !== "bahrod") assert.deepEqual([listed(d, name), listed(old, name)], [true, false], `${s}/${k} -> ${d}`); // (Bahrod: another spelling of Behror)
    }
  }
  // … and the capitals in their own state ("Bengaluru Urban"; Bangalore is its old name, which they don't have)
  for (const [s, names] of Object.entries(read("config/places.json").capitals)) {
    const listed = [...Object.values(DISTRICTS[s]).map((d) => [d.en, d.hi]), ...Object.values(read(`src/assets/geo/names/state-${s}.json`)).flat()].flat().filter((x) => typeof x === "string");
    for (const name of names.filter((x) => x !== "Bangalore")) assert.ok(listed.some((x) => foldText(x).startsWith(foldText(name).trimEnd())), `${s}: ${name}`);
  }
});

test("a town of another district today, and the headline names the old one: the story is in the lists of both", () => {
  const names = { state: "Haryana/हरियाणा", district: "Karnal/करनाल", tehsil: "Sadhaura/साढौरा", local: "Sadhaura/साढौरा" };
  const list = (en, hi) => locate({ st: "hr", d: "yamunanagar", a: { place: details(names), en: { h: en }, hi: { h: hi } } });
  const both = { c: "in", s: "hr", d: "yamunanagar", t: "sadhaura", l: "sadhaura", more: ["karnal"] };
  assert.deepEqual(list("Hitesh Chaudhary is BJYM Karnal co-incharge", "हितेश चौधरी बने सह-प्रभारी"), both);
  assert.deepEqual(list("Hitesh Chaudhary is co-incharge", "हितेश चौधरी बने भाजयुमो करनाल के सह-प्रभारी"), both);
  assert.equal(list("Heavy rain in Sadhaura", "साढौरा में भारी बारिश").more, undefined);
});

test("a longer list of moved towns: the places saved on the phones are repaired once more", () => {
  const moved = Object.values(districtsForBrowser().moved).flatMap((list) => Object.keys(list)).length;
  const app = fs.readFileSync(new URL("../src/assets/js/app.js", import.meta.url), "utf8");
  const version = Number(/const PLACE_V = (\d+);/.exec(app)[1]);
  assert.deepEqual({ moved, version }, { moved: 98, version: 3 }, '"moved" in config/places.json has changed: raise PLACE_V in src/assets/js/app.js (a phone repairs a saved place only once), and write both numbers here');
});

test("learned names come to rest: what repairPlaces() takes away, settleNames() does not learn again", () => {
  const story = (s, d, l, names) => ({ id: l, u: l, s: "ok", st: s, d, sc: "local", loc: { c: "in", s, d, l }, a: { scope: "local", place: details(names), en: { h: "", q: [] }, hi: { h: "", q: [] } } });
  const db = { names: {}, stories: [
    story("up", "varanasi", "jayapur", { state: "Uttar Pradesh/उत्तर प्रदेश", district: "Varanasi/वाराणसी", local: "Jayapur/जयपुर" }), // (the village is not Jaipur)
    story("od", "rayagada", "rayagada", { state: "Odisha/ओडिशा", district: "Rayagada/रायगड़ा", local: "Rayagada/रायगढ़" }), // (रायगढ़ is in Chhattisgarh)
  ] };
  settleNames(db, knownWords(db.stories));
  const learned = { ...db.names };
  repairPlaces(db);
  assert.deepEqual(db.names, learned);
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

test("written stories get the lists of today's rules, and another newspaper's report those of its own story", () => {
  const story = (u, names, loc, sc, more) => ({ u, a: { scope: sc, place: details(names) }, loc: { c: "in", ...loc }, sc, ...more });
  const HR = "Haryana/हरियाणा";
  // the news feed of Sonipat had news of Jind
  const sonipat = { s: "hr", d: "sonipat" };
  const march = story("m", { local: "/जींद", tehsil: "/जींद", district: "/जींद", state: HR }, sonipat, "district", { st: "hr", d: "sonipat" });
  const jind = { s: "hr", d: "jind", l: "jind" };
  const shown = story("j", { local: "Jind/जींद", district: "Jind/जींद", state: HR }, jind, "district", { also: [{ u: "m", loc: { c: "in", ...sonipat }, sc: "district" }, { u: "gone", loc: { c: "in", ...sonipat }, sc: "district" }] });
  // a village that no list has: the tehsil is the smallest known area
  const dumri = story("d", { local: "/डुमरी", tehsil: "/नौडीहा बाजार", district: "Palamu/पलामू", state: "Jharkhand/झारखंड" }, { s: "jh", d: "palamu" }, "local");
  // these details name no district, or no state: what was saved stays
  const known = [story("b", { local: "/बिसौली" }, { s: "up", d: "budaun", l: "bisauli" }, "state", { st: "up" }), story("g", {}, { s: "up" }, "state")];
  const before = JSON.stringify(known);
  const db = { stories: [shown, march, dumri, ...known], names: {} };
  assert.equal(repairPlaces(db), 3);
  assert.deepEqual(march.loc, { c: "in", s: "hr", d: "jind", t: "jind", l: "jind" });
  assert.deepEqual(shown.also.map((r) => r.loc), [march.loc, { c: "in", ...sonipat }], "the second one's own story is not here any more");
  assert.deepEqual([dumri.loc, dumri.sc], [{ c: "in", s: "jh", d: "palamu", t: "nawadiha-bazar" }, "tehsil"]);
  assert.equal(JSON.stringify(known), before);
  assert.equal(repairPlaces(db), 0, "nothing left to do");
  // learned Hindi names that are those of another place
  const names = { "tn/madurai/madurai": "मुरैना", "up/varanasi/jayapur": "जयपुर", "rj/nagaur/makrana": "मकराना" };
  const learned = { stories: [], names };
  repairPlaces(learned);
  assert.deepEqual(learned.names, { "tn/madurai/madurai": "मदुरै", "rj/didwana-kuchaman/makrana": "मकराना" });
});
