// The reader's place: src/assets/js/place.js and its data files (src/assets/geo). No network: the files come from the disk.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import zlib from "node:zlib";
import { mock, test } from "node:test";
import { districtsForBrowser } from "../scripts/lib/places.mjs";
import { byPin, districts, findMe, fixLoc, placeAt, places, states, suggest } from "../src/assets/js/place.js";
import { districtKey, slug } from "../src/assets/js/ui.js";

const GEO = fileURLToPath(new URL("../src/assets/geo/", import.meta.url));
const P = districtsForBrowser();
const ALL = Object.keys(P.names).filter((k) => k.split("/").length === 2); // (the other names are big towns)
const districtSet = new Set(ALL);
const isDistrict = (k) => districtSet.has(k);
const readJSON = (rel) => JSON.parse(fs.readFileSync(path.join(GEO, rel), "utf8"));

let asked = []; // every address that the module asked for
let offline = false;
let gone = ""; // a file that is missing on the server
let dataFile = ""; // the built site has its own list of districts
globalThis.fetch = async (url) => {
  asked.push(String(url));
  if (offline) throw new TypeError("fetch failed");
  const file = fileURLToPath(String(url).split("?")[0]);
  if (path.basename(file) === gone) return new Response("", { status: 404 });
  if (file.endsWith(path.join("data", "districts.json")) && file !== dataFile) return Response.json(P);
  return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response("", { status: 404 });
};

// ---------- data files ----------
test("place data: the map, the names and the PIN codes only use the site's own district keys", () => {
  const onMap = new Set();
  const squares = readJSON("map/squares.json").map((x) => `${x}.json`);
  assert.deepEqual(fs.readdirSync(path.join(GEO, "map")).sort(), [...squares, "squares.json", "LICENSE.txt"].sort());
  for (const f of squares) {
    const m = readJSON(`map/${f}`);
    assert.match(f, /^\d+_\d+\.json$/);
    assert.equal(m.u.length, m.p.length, f);
    assert.ok(m.p.flat().every((ring) => ring.length % 2 === 0 && ring.length >= 6), `${f}: every border has at least 3 points`);
    const parts = Object.entries(m.x).flatMap(([i, list]) => (assert.ok(m.u[i], f), list));
    // (d is empty where India's list has no district: beyond the line of control)
    for (const [s, d] of [...m.u, ...parts]) if (d || !/^(jk|la)$/.test(s)) assert.ok(isDistrict(`${s}/${d}`), `${f}: ${s}/${d}`) ?? onMap.add(`${s}/${d}`);
    // (the middle of a town can lie a little outside the square)
    for (const [name, , unit, x, y, size] of m.t) assert.ok(name && m.u[unit]?.[1] && [x, y].every((v) => v > -300 && v < 2300) && size > 0, `${f}: ${name}`);
  }
  assert.deepEqual(ALL.filter((k) => !onMap.has(k)), [], "every district is on the map");

  const inLists = new Set();
  for (const s of Object.keys(P.states)) {
    for (const [d, list] of Object.entries(readJSON(`names/state-${s}.json`))) {
      assert.ok(isDistrict(`${s}/${d}`), `${s}/${d}`) ?? inLists.add(`${s}/${d}`);
      for (const [en, hi, kind] of list) assert.ok(/^[A-Z]/.test(en) && (!hi || /^[\u0900-\u097f .-]+$/.test(hi)) && [1, 2, 3].includes(kind), `${s}/${d}: ${en} ${hi}`);
    }
  }
  assert.equal(inLists.size, ALL.length, "every district has places to choose from");
  // the big towns in the page's own small list have the same names here (Mumbai and Bengaluru are found as districts)
  for (const [k, hi] of Object.entries(P.names).filter(([k]) => !isDistrict(k) && !/mumbai$|bengaluru$/.test(k))) {
    const [s, d, town] = k.split("/");
    assert.equal(readJSON(`names/state-${s}.json`)[d]?.find(([en]) => slug(en) === town)?.[1], hi, k);
  }
  for (const f of fs.readdirSync(path.join(GEO, "names")).filter((x) => /^\w\.json$/.test(x))) {
    const { d, p, big } = readJSON(`names/${f}`);
    assert.deepEqual(d.filter((k) => !isDistrict(k)), [], f);
    assert.ok(p.every(([en, , no]) => en && d[no]) && Object.keys(big).every((no) => d[no]), f);
  }
  let pins = 0;
  for (let n = 1; n <= 8; n++) {
    const { d, p } = readJSON(`pin/${n}.json`);
    assert.deepEqual(d.filter((k) => !isDistrict(k)), []);
    let at = 0;
    for (let i = 0; i < p.length; i += 2, pins++) {
      at += p[i];
      assert.ok(String(at).startsWith(n) && at < (n + 1) * 1e5 && [p[i + 1]].flat().every((no) => d[no]), String(at));
    }
  }
  assert.ok(pins > 19500, `${pins} PIN codes`);
  for (const dir of ["map", "names", "pin"]) assert.match(fs.readFileSync(path.join(GEO, dir, "LICENSE.txt"), "utf8"), dir === "pin" ? /India Post/ : /Open Database License[^]*© OpenStreetMap contributors|ODbL[^]*GeoNames|GeoNames[^]*ODbL/);
});

// ---------- position -> place ----------
const POSITIONS = `
Osian 26.7256,72.9086 rj/jodhpur; Mathania 26.523,72.983 rj/jodhpur; Bapini 27.05,72.70 rj/phalodi; Phalodi 27.131,72.368 rj/phalodi; Balotra 25.832,72.24 rj/balotra;
Beawar 26.101,74.32 rj/beawar; Deeg 27.472,77.323 rj/deeg; Salumbar 24.134,74.044 rj/salumber; Didwana 27.401,74.575 rj/didwana-kuchaman; Khairthal 27.80,76.635 rj/khairthal-tijara;
Kotputli 27.702,76.199 rj/kotputli-behror; Behror 27.888,76.286 rj/kotputli-behror; Neem ka Thana 27.737,75.784 rj/sikar; Shahpura 25.629,74.927 rj/bhilwara; Dudu 26.68,75.233 rj/jaipur;
Anupgarh 29.189,73.207 rj/sri-ganganagar; Sanchore 24.754,71.77 rj/jalore; Gangapur City 26.472,76.717 rj/sawai-madhopur; Bhiwadi 28.21,76.86 rj/khairthal-tijara; Dharuhera 28.206,76.796 hr/rewari;
Noida Sector 62 28.628,77.3649 up/gautam-buddh-nagar; Sector 62 east 28.6282,77.3748 up/gautam-buddh-nagar; Sector 63 28.623,77.385 up/gautam-buddh-nagar; Sector 18 28.5706,77.3261 up/gautam-buddh-nagar;
Gaur City 28.6145,77.424 up/gautam-buddh-nagar; Khora 28.622,77.343 up/ghaziabad; Indirapuram 28.641,77.371 up/ghaziabad; Vaishali 28.645,77.34 up/ghaziabad; Mayur Vihar 28.6078,77.2978 dl/delhi;
Delhi 28.6139,77.209 dl/delhi; Gurugram 28.495,77.089 hr/gurugram; Hansi 29.102,75.962 hr/hansi; Chandigarh 30.741,76.78 ch/chandigarh; Mohali 30.7046,76.7179 pb/sahibzada-ajit-singh-nagar;
Panchkula 30.6942,76.8606 hr/panchkula; Raxaul 26.981,84.851 br/purba-champaran; Maihar 24.262,80.76 mp/maihar; Mauganj 24.68,81.88 mp/mauganj; Pandhurna 21.595,78.524 mp/pandhurna;
Khairagarh 21.418,80.979 cg/khairagarh-chhuikhadan-gandai; Mohla 20.596,80.745 cg/mohla-manpur-ambagarh-chowki; Tharad 24.395,71.625 gj/vav-tharad; Mettur 11.7863,77.8008 tn/salem;
Bhadrachalam 17.669,80.894 tg/bhadradri-kothagudem; Mumbai Fort 18.9322,72.8347 mh/mumbai; Bandra 19.0544,72.8402 mh/mumbai-suburban; Kolkata 22.5626,88.363 wb/kolkata; Salt Lake 22.5867,88.4171 wb/north-24-parganas;
Howrah 22.5958,88.2636 wb/howrah; Ranchi 23.3441,85.3096 jh/ranchi; Prayagraj 25.4358,81.8463 up/prayagraj; Ayodhya 26.7991,82.2047 up/ayodhya; Leh 34.1526,77.5771 la/leh; Port Blair 11.6234,92.7265 an/south-andaman;
Kathmandu 27.7172,85.324 -; Birgunj in Nepal 27.0104,84.877 -; Lahore 31.52,74.3587 -; Dhaka 23.81,90.41 -; the sea near Mumbai 18.9,72.3 -; London 51.5,-0.12 -`;

test("place: a position gives the right district, also at borders, in new districts and outside India", async () => {
  const list = [...POSITIONS.matchAll(/\s*(.+?) ([-\d.]+),([-\d.]+) ([\w/-]+)(?:;|$)/g)];
  assert.equal(list.length, 60);
  for (const [, name, lat, lon, want] of list) {
    const r = await placeAt(+lat, +lon);
    assert.equal(r ? `${r.s}/${r.d}` : "-", want, name);
  }
});

// ---------- the GPS button ----------
// A faked browser. state: what it says about the permission; calls: what the page asked it
const turn = () => new Promise((r) => setImmediate(r));
function browser({ state = "prompt", desktop = false, permissions = true, geolocation = true } = {}) {
  const calls = [];
  const permission = Object.assign(new EventTarget(), { state });
  const value = {
    userAgent: desktop ? "Mozilla/5.0 (Windows NT 10.0)" : "Mozilla/5.0 (Linux; Android 14)",
    maxTouchPoints: desktop ? 0 : 5,
    userAgentData: {},
    ...(permissions ? { permissions: { query: async () => permission } } : {}),
    ...(geolocation ? { geolocation: { getCurrentPosition: (ok, no, options) => calls.push({ ok, no, options }) } } : {}),
  };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value });
  return {
    calls,
    say(s) {
      permission.state = s;
      permission.dispatchEvent(new Event("change"));
    },
    at: (latitude, longitude, accuracy = 20) => calls[0].ok({ coords: { latitude, longitude, accuracy } }),
    fails: (code) => calls[0].no({ code }),
  };
}
// One tap on the button: what happens after it is in "then"
async function tap(options, then = () => {}, signal) {
  const b = browser(options);
  const steps = [];
  const answer = findMe({ onStep: (x) => steps.push(x), signal });
  await turn();
  await then(b, steps);
  return { ...(await answer), steps, calls: b.calls };
}

test("place: the GPS button gives the place to save", async () => {
  asked = [];
  const r = await tap({}, (b) => b.at(26.81362, 75.79771, 25));
  assert.deepEqual([r.ok, r.acc, r.near, r.steps], [true, 25, [], ["ask", "place"]]);
  const { at, ...loc } = r.loc;
  assert.deepEqual(loc, { c: "in", s: "rj", d: "jaipur", t: "sanganer", l: "", approx: false, names: { d: "Jaipur", t: "Sanganer", l: "", hi: { d: "जयपुर", t: "सांगानेर", l: "" } }, by: "gps" });
  assert.ok(Math.abs(at - Date.now()) < 5000);
  assert.deepEqual([r.calls.length, r.calls[0].options], [1, { enableHighAccuracy: true, maximumAge: 0 }], "one question, and no time limit for the browser");
  assert.ok(asked.length > 0 && asked.every((u) => /\/(assets\/geo\/map\/\d+_\d+|data\/districts)\.json/.test(u) && !u.includes("26.8")), "only the site's own files are asked, never with the position");
  const code = fs.readFileSync(new URL("../src/assets/js/place.js", import.meta.url), "utf8");
  assert.doesNotMatch(code, /https?:\/\/|bigdatacloud|nominatim/i, "no other website gets the position");
  assert.doesNotMatch(code, /\(\?<[=!]/, "iPhones before iOS 16.4 can't read a file with such a search pattern");

  const noida = await tap({}, (b) => b.at(28.628, 77.3649, 15));
  assert.deepEqual([noida.loc.d, noida.loc.l, noida.loc.names.hi.l, noida.near.map((n) => n.d)], ["gautam-buddh-nagar", "noida", "नोएडा", []]);
  // a rough position: other districts that are possible; a very rough one is only good for the state
  const rough = await tap({}, (b) => b.at(28.6, 77.35, 3000));
  assert.deepEqual([rough.loc.d, rough.loc.t, rough.near.map((n) => `${n.s}/${n.d}`)], ["gautam-buddh-nagar", "", ["dl/delhi", "up/ghaziabad"]]);
  assert.deepEqual([rough.near[0].by, rough.near[0].names.d, rough.near[0].approx], ["gps", "Delhi", false]);
  const very = await tap({}, (b) => b.at(26.9, 75.8, 60000));
  assert.deepEqual([very.loc.s, very.loc.d, very.near.map((n) => n.d)], ["rj", "", ["jaipur"]]);
  // on a pier, 300 m from the land; outside India
  assert.equal((await tap({}, (b) => b.at(18.9217, 72.8375, 10))).loc.d, "mumbai");
  const abroad = await tap({}, (b) => b.at(27.7172, 85.324, 30));
  assert.deepEqual([abroad.ok, abroad.loc.c, abroad.near], [true, "world", []]);
});

test("place: every way in which the GPS button can fail", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const why = async (...a) => (({ why, steps, calls }) => (assert.equal(calls.length <= 1, true, "never a second question"), [why, ...steps]))(await tap(...a));
    // refused or location switched off: a page can't tell which. "Closed, try again" only where that is sure
    assert.deepEqual(await why({}, (b) => b.fails(1)), ["off", "ask"]);
    assert.deepEqual(await why({ state: "denied" }, (b) => b.fails(1)), ["off"]);
    assert.deepEqual(await why({ permissions: false }, (b) => b.fails(1)), ["off", "ask"]);
    assert.deepEqual(await why({ desktop: true }, (b) => b.fails(1)), ["dismissed", "ask"]);
    assert.deepEqual(await why({ desktop: true }, (b) => (b.say("denied"), b.fails(1))), ["off", "ask"]);
    // allowed, but the phone finds nothing
    for (const code of [2, 3]) assert.deepEqual(await why({ state: "granted" }, (b) => b.fails(code)), ["nopos", "find"]);
    assert.deepEqual(await why({ state: "granted" }, () => mock.timers.tick(40000)), ["nopos", "find", "slow"]);
    // the question stays open for a minute, then the reader allows it: it still works, and our clock starts only then
    const late = await tap({}, async (b, steps) => {
      mock.timers.tick(60000);
      b.say("granted");
      mock.timers.tick(9000);
      assert.deepEqual(steps, ["ask", "find"]);
      mock.timers.tick(1000);
      assert.deepEqual(steps, ["ask", "find", "slow"]);
      b.at(26.8136, 75.7977);
    });
    assert.deepEqual([late.ok, late.loc.d, late.steps], [true, "jaipur", ["ask", "find", "slow", "place"]]);
    // nothing comes back at all, for example inside another app
    assert.deepEqual(await why({}, () => mock.timers.tick(120000)), ["noanswer", "ask"]);
    // no location in this browser, or a page without https
    assert.deepEqual(await why({ geolocation: false }), ["none"]);
    globalThis.isSecureContext = false;
    assert.deepEqual(await why({}), ["none"]);
    delete globalThis.isSecureContext;
    // the page stops it: before, during and after the question; a late answer changes nothing
    assert.deepEqual(await why({}, undefined, AbortSignal.abort()), ["aborted"]);
    const stop = new AbortController();
    assert.deepEqual(await why({}, (b) => (stop.abort(), b.at(26.8, 75.8)), stop.signal), ["aborted", "ask"]);
    // no internet for the map file (a square that was not loaded before); the next tap works again
    offline = true;
    assert.deepEqual(await why({}, (b) => b.at(21.1458, 79.0882)), ["nomap", "ask", "place"]);
    offline = false;
    assert.equal((await tap({}, (b) => b.at(21.1458, 79.0882))).loc.d, "nagpur");
    // a map file is missing on the server: that is not “outside India”
    gone = "80_13.json";
    assert.deepEqual(await why({}, (b) => b.at(13.0827, 80.2707)), ["nomap", "ask", "place"]);
    gone = "";
    assert.equal((await tap({}, (b) => b.at(13.0827, 80.2707))).loc.d, "chennai");
  } finally {
    offline = false;
    gone = "";
    mock.timers.reset();
  }
});

test("place: a file that can't be loaded is asked for again the next time", async () => {
  const fresh = await import("../src/assets/js/place.js?fresh"); // (one that has loaded nothing yet)
  const ask = {
    "districts.json": () => fresh.states("en"),
    "s.json": () => fresh.suggest("sanganer"),
    "3.json": async () => (await fresh.byPin("302029")).entries,
    "state-rj.json": () => fresh.places("rj", "jaipur"),
  };
  try {
    for (const [file, does] of Object.entries(ask)) {
      gone = file;
      await assert.rejects(does, (e) => e.message.includes(file));
      gone = "";
      assert.ok((await does()).length > 0, file);
    }
  } finally {
    gone = "";
  }
});

// ---------- typing ----------
test("place: typing finds the place, in Hindi, in English and misspelled", async () => {
  // typed -> the first answer: its name, state/district/town
  const first = `
jai = Jaipur rj/jaipur/; Jaipur = Jaipur rj/jaipur/; सांगानेर = सांगानेर rj/jaipur/sanganer; sanganer = Sanganer rj/jaipur/sanganer; jaypur = Jaipur rj/jaipur/; bareli = Bareilly up/bareilly/; patana = Patna br/patna/; jaypur rajasthan = Jaipur rj/jaipur/; kanpr = Kanpur up/kanpur-nagar/kanpur;
कानपुर = कानपुर up/kanpur-nagar/kanpur; allahabad = Prayagraj up/prayagraj/; इलाहाबाद = प्रयागराज up/prayagraj/; gurgaon = Gurugram hr/gurugram/; बनारस = वाराणसी up/varanasi/; bombay = Mumbai City mh/mumbai/;
barabanki = Barabanki up/barabanki/; बाराबंकी जिला = बाराबंकी up/barabanki/; लखनउ = लखनऊ up/lucknow/; lucknow district = Lucknow up/lucknow/; noida = Noida up/gautam-buddh-nagar/noida; sector 62 noida = Noida up/gautam-buddh-nagar/noida;
vaishali nagar, jaipur, rajasthan = Jaipur rj/jaipur/; delhi = Delhi dl/delhi/; दिल्ली = दिल्ली dl/delhi/; chandigarh = Chandigarh ch/chandigarh/; rajasthan = Rajasthan rj//; उत्तर प्रदेश = उत्तर प्रदेश up//; up = Uttar Pradesh up//;
स्वार = स्वार up/rampur/suar; brindavan = Vrindavan up/mathura/vrindavan; मुरेना = मुरैना mp/morena/; jamshedpur = Jamshedpur jh/east-singhbhum/jamshedpur; sikar rajasthan = Sikar rj/sikar/; aurangabad maharashtra = Aurangabad mh/chhatrapati-sambhajinagar/aurangabad`;
  const list = [...first.matchAll(/\s*(.+?) = (.+?) (\w\w)\/([\w-]*)\/([\w-]*)(?:;|$)/g)];
  assert.equal(list.length, 34);
  for (const [, typed, name, s, d, l] of list) {
    const r = await suggest(typed, /[\u0900-\u097f]/.test(typed) ? "hi" : "en");
    assert.ok(r.length > 0 && r.length <= 8, typed);
    assert.deepEqual([r[0].name, r[0].loc.s, r[0].loc.d, r[0].loc.l], [name, s, d, l], typed);
  }
  const [jaipur] = await suggest("jaipur", "en");
  const { at, ...loc } = jaipur.loc;
  assert.deepEqual([jaipur.sub, jaipur.hit, loc], ["district, Rajasthan", [0, 6], { c: "in", s: "rj", d: "jaipur", t: "", l: "", approx: false, names: { d: "Jaipur", t: "", l: "", hi: { d: "जयपुर", t: "", l: "" } }, by: "hand" }]);
  const line = async (typed, lang, i = 0) => (({ name, sub, hit }) => `${name} · ${sub} · ${name.slice(...hit)}`)((await suggest(typed, lang))[i]);
  assert.equal(await line("sang", "en"), "Sangli · district, Maharashtra · Sang");
  assert.equal(await line("sangan", "hi"), "सांगानेर · जयपुर जिला, राजस्थान · सांगाने", "typed in English, shown in Hindi: a letter keeps its sign");
  assert.equal(await line("sanganer", "en"), "Sanganer · Jaipur district, Rajasthan · Sanganer");
  assert.equal(await line("तेलंगाना", "hi"), "तेलंगाना · राज्य · तेलंगाना");
  assert.equal(await line("दिल्ली", "hi"), "दिल्ली · राज्य · दिल्ली");
  // places with the same name: all of them, a district first
  const where = async (typed, lang) => (await suggest(typed, lang)).map((x) => `${x.loc.s}/${x.loc.d}/${x.loc.l}`);
  assert.deepEqual((await where("औरंगाबाद", "hi")).slice(0, 3), ["br/aurangabad/", "mh/chhatrapati-sambhajinagar/aurangabad", "up/bulandshahr/aurangabad"]);
  assert.deepEqual((await where("प्रतापगढ़", "hi")).slice(0, 3), ["up/pratapgarh/", "rj/pratapgarh/", "rj/alwar/pratapgarh"]);
  assert.deepEqual((await suggest("aurangabad bihar")).map((x) => x.loc.s), ["br"], "the last word says where");
  // a side of a town ("West" was the name of a district in Sikkim), or the town's district is the next one
  const parts = { "andheri west": "mh/mumbai-suburban/andheri", "अंधेरी वेस्ट": "mh/mumbai-suburban/andheri", "andheri, mumbai": "mh/mumbai-suburban/andheri", "greater noida west": "up/gautam-buddh-nagar/greater-noida", "sector 5 bhilai": "cg/durg/bhilai", "west sikkim": "sk/gyalshing/", "vaishali nagar jaipur": "rj/jaipur/" };
  for (const [typed, want] of Object.entries(parts)) assert.equal((await where(typed))[0], want, typed);
  // heard and written differently: a dot, a sign or a letter is missing or too much. Big places come first
  const heard = `राची jh/ranchi/; झासी up/jhansi/; छपड़ा br/saran/chapra; चित्तोड़गढ़ rj/chittorgarh/; मोठ up/jhansi/moth; indaur mp/indore/; devriya up/deoria/; dharmsala hp/kangra/dharamshala;
तहसील फागी rj/jaipur/phagi; chittod rj/chittorgarh/; laxmangarh sikar rj/sikar/laxmangarh; jp nagar up/amroha/`;
  for (const [, typed, want] of heard.matchAll(/\s*(.+?) (\w\w\/[\w-]*\/[\w-]*)(?:;|$)/g)) assert.equal((await where(typed, "hi"))[0], want, typed);
  // towns for which the official list says no district, or a wrong one
  const small = { banki: "up/barabanki", kachhauna: "up/hardoi", pipiganj: "up/gorakhpur", mandrela: "rj/jhunjhunu", "madhusudangarh": "mp/guna", jamhor: "br/aurangabad", nowrozabad: "mp/umaria" };
  for (const [typed, want] of Object.entries(small)) assert.equal((await where(typed))[0], `${want}/${typed}`);
  // "like": no place has this name, these only sound like it or have a part of it (the page says so)
  for (const [typed, like] of [["masauli", true], ["gomti nagar", true], ["barabanki", undefined], ["barab", undefined], ["sultanpur", undefined], ["sector 62 noida", undefined]]) assert.equal((await suggest(typed))[0].like, like, typed);
  // nothing typed, nothing found, no internet
  for (const typed of ["", "  ", "x", "12", "qqqqqqqq", "<b>"]) assert.ok(Array.isArray(await suggest(typed)), typed);
  assert.deepEqual([await suggest(""), await suggest("qwrtpsdfgh")], [[], []]);
  offline = true;
  await assert.rejects(suggest("hodal"), "a file is missing: that is not “no such place”").finally(() => (offline = false));
  assert.equal((await suggest("hodal"))[0].loc.d, "palwal");
});

test("place: PIN codes", async () => {
  const pin = async (n, lang) => (({ entries, guess }) => [guess, ...entries.map((e) => `${e.name}, ${e.sub}`)])(await byPin(n, lang));
  assert.deepEqual(await pin("302029"), [false, "Jaipur, district, Rajasthan"]);
  assert.deepEqual(await pin("२२५ ००१", "hi"), [false, "बाराबंकी, जिला, उत्तर प्रदेश"], "Hindi digits and spaces");
  const known = { 110001: "dl/delhi", 400001: "mh/mumbai", 700001: "wb/kolkata", 160017: "ch/chandigarh", 560001: "ka/bengaluru-urban", 834001: "jh/ranchi", 122001: "hr/gurugram", 201301: "up/gautam-buddh-nagar", 342303: "rj/jodhpur", 480334: "mp/pandhurna", 125033: "hr/hansi", 744101: "an/south-andaman", 800025: "br/patna", 492012: "cg/raipur", 205265: "up/mainpuri" };
  for (const [n, want] of Object.entries(known)) assert.equal((({ loc }) => `${loc.s}/${loc.d}`)((await byPin(n)).entries[0]), want, n);
  assert.equal((await byPin("302029")).entries[0].loc.by, "hand");
  assert.deepEqual((await byPin("205268")).entries.map((e) => e.loc.d), ["mainpuri", "firozabad"], "a PIN code of two districts: only neighbours");
  // not in the list: the districts of its neighbours, as a guess; no Indian PIN code
  assert.deepEqual(await pin("302099"), [true, "Jaipur, district, Rajasthan"]);
  for (const n of ["", "12345", "012345", "900001", "abcdef", "3020291"]) assert.deepEqual(await byPin(n), { entries: [], guess: false }, n);
});

test("place: lists for choosing by tapping", async () => {
  const all = await states("hi");
  assert.equal(all.length, 36);
  assert.deepEqual([all[0].name, (await states("en"))[0]], ["अंडमान-निकोबार", { s: "an", name: "Andaman & Nicobar" }]);
  const up = await districts("up", "en");
  assert.deepEqual([up.length, up[0].d, up[0].name, up[0].loc.d, up[0].loc.by], [75, "agra", "Agra", "agra", "hand"]);
  const names = (await places("rj", "jaipur", "hi")).map((p) => p.name);
  for (const n of ["जयपुर", "सांगानेर", "चाकसू", "फुलेरा"]) assert.ok(names.includes(n), n);
  const [chaksu] = (await places("rj", "jaipur", "en")).filter((p) => p.name === "Chaksu");
  assert.deepEqual([chaksu.loc.d, chaksu.loc.t, chaksu.loc.l, chaksu.loc.names.hi.l], ["jaipur", "chaksu", "chaksu", "चाकसू"]);
  assert.deepEqual(await places("rj", "no-such-district"), []);
});

test("place: a place saved earlier is put right, and stays as it is when nothing is wrong", async () => {
  const saved = (s, d, more = {}) => ({ c: "in", s, d, t: "", l: "", approx: false, names: { d: "Old", t: "", l: "" }, at: 5, ...more });
  const hi = (d = "", t = "", l = "") => ({ hi: { d, t, l } });
  assert.deepEqual(await fixLoc(saved("up", "gautam-buddha-nagar")), saved("up", "gautam-buddh-nagar", { names: { d: "Gautam Buddha Nagar", t: "", l: "", ...hi("गौतम बुद्ध नगर") } }));
  assert.deepEqual(await fixLoc(saved("dl", "south-delhi")), saved("dl", "delhi", { names: { d: "Delhi", t: "", l: "", ...hi("दिल्ली") } }));
  // before, the Hindi names were not saved: they come from the lists (a village is not in them)
  const old = (t, l) => saved("rj", "jaipur", { t: slug(t), l: slug(l), names: { d: "Jaipur", t, l } });
  assert.deepEqual((await fixLoc(old("Chaksu", "Sanganer"))).names, { d: "Jaipur", t: "Chaksu", l: "Sanganer", ...hi("जयपुर", "चाकसू", "सांगानेर") });
  assert.deepEqual((await fixLoc(old("Chaksu", "Some Village"))).names, { d: "Jaipur", t: "Chaksu", l: "Some Village", ...hi("जयपुर", "चाकसू") });
  assert.deepEqual((await fixLoc(saved("hr", "hisar", { t: "hansi" }))).d, "hansi", "a new district");
  assert.deepEqual(await fixLoc(saved("hr", "chandigarh", { names: { d: "Chandigarh", t: "", l: "", hi: { d: "चंडीगढ़", t: "", l: "" } } })), saved("hr", "", { names: { d: "", t: "", l: "", hi: { d: "", t: "", l: "" } } }), "no such district there: only the state");
  for (const ok of [saved("rj", "jaipur"), saved("rj", ""), old("", "Some Village"), (await suggest("sanganer"))[0].loc, { c: "world" }, null, undefined]) assert.equal(await fixLoc(ok), ok);
});

test("place: a town that the site only guesses is in today's district, too, with its names", async () => {
  const app = fs.readFileSync("src/assets/js/app.js", "utf8");
  const code = app.slice(app.indexOf('const clean = (n = "")'), app.indexOf("// place.js: names, PIN codes and maps."));
  const guess = async (town, district, state, module = { fixLoc }) => {
    const kept = {};
    const answer = { countryCode: "IN", principalSubdivision: state, city: town, localityInfo: { administrative: [{ adminLevel: 5, name: `${district} District` }] } };
    const world = { slug, districtKey, store: { set: (k, v) => (kept[k] = v) }, placesData: async () => P, placeModule: async () => module, fetch: async () => Response.json(answer), DAY: 86400e3 };
    await new Function(...Object.keys(world), `let own = null, loc = null, guess = null; const guessDays = () => (Date.now() - (guess?.at || 0)) / DAY;\n${code}\nreturn guessFromInternet();`)(...Object.values(world));
    const { s, d, l, approx, names } = kept.locGuess;
    return [`${s}/${d}/${l}`, approx, names.d, names.hi?.d, names.hi?.l];
  };
  assert.deepEqual(await guess("Makrana", "Nagaur", "Rajasthan"), ["rj/didwana-kuchaman/makrana", true, "Didwana-Kuchaman", "डीडवाना-कुचामन", "मकराना"]);
  assert.deepEqual(await guess("Merta", "Nagaur", "Rajasthan"), ["rj/nagaur/merta", true, "Nagaur", undefined, undefined]);
  assert.deepEqual(await guess("Makrana", "Nagaur", "Rajasthan", null), ["rj/nagaur/makrana", true, "Nagaur", undefined, undefined], "(place.js could not be loaded: the next day again)");
});

// ---------- the build ----------
test("place: the built site has the small list, versions for the data files, and the old addresses of districts", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsn-place-"));
  try {
    const now = Date.now();
    const story = (id, st, d) => ({
      id, u: `https://news.example/${id}`, src: "f", pub: { en: "News" }, l: "en", t: id, img: "", p: now - 3600e3, f: now, lv: "district", st, d, pr: 4, s: "ok", sc: "district", loc: { c: "in", s: st, d },
      a: { hi: { h: "खबर", q: Array(9).fill("जवाब") }, en: { h: "News", q: Array(9).fill("answer") }, g: ["politics"], imp: 5, scope: "district", place: {}, at: now },
    });
    fs.mkdirSync(path.join(tmp, "data"));
    fs.writeFileSync(path.join(tmp, "data", "db.json.gz"), zlib.gzipSync(JSON.stringify({ v: 1, seen: {}, feeds: {}, names: { "br/shekhapura": "शेखपूरा" }, stories: [story("aaa111", "br", "shekhapura"), story("bbb222", "pb", "chandigarh")] })));
    const out = path.join(tmp, "site");
    execFileSync(process.execPath, ["scripts/build.mjs"], { env: { ...process.env, DATA_DIR: path.join(tmp, "data"), OUT_DIR: out, PATH_PREFIX: "/base", SITE_URL: "https://news.example", INDEXNOW_OUT: path.join(tmp, "indexnow.json") } });
    const read = (rel) => fs.readFileSync(path.join(out, rel), "utf8");

    // a story saved with an old spelling is in the list and on the page of today's district
    assert.equal(fs.readdirSync(path.join(out, "data/en/d/br")).join(), "sheikhpura");
    assert.match(read("place/br/sheikhpura/index.html"), /<title>शेखपुरा की ताज़ा खबरें · Sheikhpura news \(Bihar\)/);
    // its old address leads there; a district that is not in the state leads to the state
    for (const [old, to] of [["br/shekhapura", "br/sheikhpura"], ["pb/chandigarh", "pb"]]) {
      const page = read(`place/${old}/index.html`);
      assert.match(page, /<meta name="robots" content="noindex, follow">/);
      assert.ok(page.includes(`<link rel="canonical" href="https://news.example/base/place/${to}/">`) && page.includes(`content="0; url=/base/place/${to}/"`), page);
      assert.ok(!read("sitemap.xml").includes(`/place/${old}/`));
    }
    // the small file for the start of every page
    assert.deepEqual(JSON.parse(read("data/districts.json")), JSON.parse(JSON.stringify(P)));
    assert.ok(zlib.gzipSync(read("data/districts.json"), { level: 9 }).length < 18000, "small enough for the start of every page");

    // the module finds its files next to itself, with their versions
    dataFile = path.join(out, "data", "districts.json");
    asked = [];
    const built = await import(pathToFileURL(path.join(out, "assets/js/place.js")));
    assert.equal((await built.suggest("jaipur"))[0].loc.d, "jaipur");
    assert.equal((await built.byPin("302029")).entries[0].loc.d, "jaipur");
    assert.equal((await built.placeAt(26.8136, 75.7977)).d, "jaipur");
    const urls = asked.map((u) => u.slice(pathToFileURL(out).href.length));
    assert.equal(urls[0], "/data/districts.json");
    for (const what of ["names/j", "pin/3", "map/75_26"]) assert.ok(urls.some((u) => new RegExp(`^/assets/geo/${what}\\.json\\?v=[0-9a-f]{10}$`).test(u)), `${what} in ${urls}`);
    // when app.js loads the module, both share one ui.js
    const ui = (f) => /from "(\.\/ui\.js[^"]*)"/.exec(read(`assets/js/${f}`))[1];
    if (read("assets/js/app.js").includes('import("./place.js')) assert.equal(ui("place.js"), ui("app.js"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
