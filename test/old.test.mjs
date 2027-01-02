// Older news: the compressed files (scripts/lib/old-files.mjs) and how the browser reads them (src/assets/js/old.js).
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { test } from "node:test";
import { dayFiles, sharedFiles } from "../scripts/lib/old-files.mjs";
import { usedFiles } from "../scripts/lib/old-site.mjs";
import { gunzip } from "../src/assets/js/gunzip.js";
import { ROWS, STORIES, numberOf, pack, unpack } from "../src/assets/js/old.js";
import { parseQuery, rank } from "../src/assets/js/search.js";
import { articleHTML } from "../src/assets/js/story.js";
import { T, fixHTML, itemHTML, storyHTML } from "../src/assets/js/ui.js";

const NONE = { hi: "जानकारी नहीं", en: "Not mentioned" };
// a written story as scripts/build.mjs has it
let id = 0;
const item = (day, en, { hi = `खबर ${en}`, what = "", m = 5, g = ["politics"], loc = { c: "in" }, pn = {}, sc = "country", stock = [], t = 12, also = [] } = {}) => {
  const i = `${(++id % 40).toString(16).padStart(2, "0")}${String(id).padStart(10, "0")}`;
  const s = { id: i, u: `https://news.example/${i}`, pub: { en: "Amar Ujala", hi: "अमर उजाला" }, img: `https://news.example/${i}.jpg`, also };
  const v = (l, h) => ({ i, t: Date.parse(`${day}T00:00:00+05:30`) / 1000 + t * 3600, h, src: s.pub[l], pn: pn[l] || "", img: s.img, g, m, sc, k: 1, b: [[l === "hi" ? "क्या हुआ" : "What happened", `**${what || h}** ${i}.`]], q: Array.from({ length: 15 }, (_, n) => (n === 0 ? what || h : NONE[l])) });
  return { s, ok: true, langs: ["hi", "en"], loc, areas: [{ loc, sc }], others: also, heads: { hi: [], en: [] }, spots: { hi: [], en: [] }, named: [], p: [loc.s || "", loc.d || "", "", ""], sc, g, m, t: v("en").t, stock, hi: v("hi", hi), en: v("en", en) };
};
const keysOf = (it) => [...(it.loc.c === "world" ? ["world/all"] : it.sc === "country" ? ["in/all", ...it.g.map((x) => `in/${x}`)] : []), ...(it.loc.s ? [`s-${it.loc.s}/all`, `d/${it.loc.s}/${it.loc.d}`] : [])];
const cap = (list, key) => (key === "in/all" ? [...list].sort((a, b) => b.m - a.m || b.t - a.t).slice(0, 150) : list);
const NOTES = new Map();

// Puts days on a website that this computer plays. Returns old.js as a reader has it who opens the website now.
// served: how the files arrive
let site = new Map();
let asked = [];
let served = (body) => body;
globalThis.fetch = async (url, { cache } = {}) => {
  const f = url.replace("/x/old/", "");
  asked.push(cache ? `${f} ${cache}` : f);
  if (served === "offline") throw new TypeError("Failed to fetch");
  const body = site.get(f);
  return { ok: !!body, status: body ? 200 : 404, arrayBuffer: async () => new Uint8Array(served(Buffer.from(body))).buffer };
};
let v = 0;
async function publish(days) {
  site = new Map();
  const parts = Object.entries(days).map(([day, items]) => {
    const { files, part } = dayFiles(items, { keysOf, cap, stocksOf: (it) => it.stock, notes: NOTES });
    for (const f in files) site.set(`${day}/${f}`, files[f]);
    return [day, part];
  });
  const shared = sharedFiles(parts, `v${++v}`);
  for (const f in shared) site.set(f, shared[f]);
  const old = await import(`../src/assets/js/old.js?${v}`);
  old.start("/x");
  return old;
}
const read = async (steps, lang) => (await Promise.all((await steps).map((step) => step(lang)))).flat();

test("the finished older days are made once more when a list of towns has changed", () => {
  assert.ok(usedFiles().some((f) => f.endsWith("src/assets/geo/names/state-up.json")), "scripts/lib/places.mjs takes names from it");
});

test("numbers in growing order as a short text", () => {
  for (const list of [[], [0], [0, 1, 2], [3, 8, 9, 40, 208050012]]) assert.deepEqual(unpack(pack(list)), list);
  assert.deepEqual(unpack(undefined), []);
  assert.equal(numberOf("2026-12-18", 12) - numberOf("2026-12-17", 12), 10000);
});

test("a story in is the same story out, in both languages, and looks like its page did", async () => {
  const day = "2026-01-05";
  const also = [{ u: "https://other.example/1", pub: { en: "Jagran", hi: "जागरण" } }];
  const some = Array.from({ length: 300 }, (_, i) => item(day, `Story number ${i}`, { m: i % 10, t: i % 24, also: i % 3 ? [] : also, pn: { en: "Lucknow", hi: "लखनऊ" } }));
  NOTES.set(some[7].s.id, { hi: "ज़िला गलत था।", en: "The district was wrong.", date: "7 Jan" });
  const { story, open, dayRows, counts } = await publish({ [day]: some });
  assert.equal([...site.keys()].filter((f) => /\/s\d+\.gz$/.test(f)).length, Math.ceil(300 / STORIES));
  for (const it of [some[0], some[7], some[299]]) {
    const s = await story(it.s.id);
    const { u, pub, img } = it.s;
    const { h, src, pn, b, q } = it.hi;
    assert.deepEqual(s, { i: it.s.id, t: it.t, u, pub, ...(it.s.also.length ? { also } : {}), img, g: it.g, hi: { h, src, pn, b, q }, en: { h: it.en.h, src: it.en.src, pn: it.en.pn, b: it.en.b, q: it.en.q }, ...(it === some[7] ? { fix: NOTES.get(it.s.id) } : {}) });
    const page = { base: "", groups: { politics: { icon: "x", hi: "राजनीति", en: "Politics" } }, shareUrl: "https://x.example/", proxy: "" };
    assert.equal(articleHTML(s, page), articleHTML({ i: it.s.id, t: it.t, u, pub, also: it.s.also, img, g: it.g, fix: NOTES.get(it.s.id), hi: it.hi, en: it.en }, page));
    // the same opens under its headline in a list
    const opened = await open(it.s.id);
    for (const l of ["hi", "en"]) assert.equal(opened[l], fixHTML(NOTES.get(it.s.id), l) + storyHTML(it[l], l));
    const links = [{ u, hi: "अमर उजाला", en: "Amar Ujala" }, ...(!it.s.also.length ? [] : [{ u: "https://other.example/1", hi: "जागरण", en: "Jagran" }])];
    assert.deepEqual([opened.id, opened.links, opened.g], [it.s.id, links, ["politics"]]);
  }
  assert.equal(await story("ffffffffffff"), null, "an address that never was");
  assert.equal(await story("zz"), null);

  // the lists show the same cards as on that day
  const ctx = { base: "", proxy: "", now: Date.parse("2026-01-20"), icon: () => "" };
  for (const l of ["hi", "en"]) {
    const rows = await dayRows(day, ["in/all"], l);
    const best = cap(some, "in/all");
    assert.deepEqual(rows.map((r) => r.i).sort(), best.map((it) => it.s.id).sort(), "the 150 most important ones of the day");
    const one = rows.find((r) => r.i === some[9].s.id);
    assert.equal(itemHTML(one, l, ctx), itemHTML({ ...some[9][l], p: ["", ""], n: 1 }, l, ctx));
  }
  assert.equal((await counts(day))("in/all"), 150);
  assert.equal((await counts(day))("in/farming"), 0);
});

test("nobody can read a story's Hindi: it is in the English lists only, and its link opens the English text", async () => {
  const day = "2026-01-05";
  const [one, bad, two] = [item(day, "Pond sold", { m: 8 }), item(day, "Bridge opened", { m: 7 }), item(day, "Road closed", { m: 6 })];
  Object.assign(bad, { langs: ["en"], hi: bad.en });
  const old = await publish({ [day]: [one, bad, two] });
  const ids = async (lang) => (await old.dayRows(day, ["in/all"], lang)).map((it) => it.i);
  assert.deepEqual(await ids("hi"), [one.s.id, two.s.id]);
  assert.deepEqual(await ids("en"), [one.s.id, bad.s.id, two.s.id]);
  const query = parseQuery("bridge opened");
  assert.deepEqual((await read(old.search(query), "hi")).map((it) => it.i), []);
  assert.deepEqual((await read(old.search(query), "en")).map((it) => it.i), [bad.s.id]);
  const opened = await old.open(bad.s.id);
  for (const l of ["hi", "en"]) assert.match(opened[l], /Bridge opened/);
});

test("the same news from several newspapers: under all its addresses, in the places of all of them, with their names and links", async () => {
  const day = "2026-02-05";
  const [agra, gaya] = [{ c: "in", s: "up", d: "agra" }, { c: "in", s: "br", d: "gaya" }];
  const papers = [{ u: "https://ndtv.example/1", pub: { en: "NDTV", hi: "एनडीटीवी" }, p: 1, h: { en: "x" } }, { u: "https://mint.example/2", pub: { en: "Mint", hi: "मिंट" } }];
  const many = item(day, "Bank robbed", { loc: agra, sc: "district" });
  Object.assign(many, { others: papers, areas: [{ loc: agra, sc: "district" }, { loc: gaya, sc: "district" }], heads: { hi: ["गया में डकैती"], en: ["Robbery in Gaya, says RBI chief", "Titan Company Share Price Falls Today"] }, spots: { hi: ["बोधगया"], en: ["Bodh Gaya"] }, named: ["एसके करहले · SK Karhale"], p: ["br", "gaya", "", ""] });
  Object.assign(many.s, { img: "", fill: { img: { u: "https://ndtv.example/1.jpg", pub: papers[0].pub } }, aka: ["ffff01", "abc"] });
  for (const [l, by] of [["hi", "एनडीटीवी"], ["en", "NDTV"]]) Object.assign(many[l], { img: "https://ndtv.example/1.jpg", by: { 14: by }, ps: ["up/agra"] });
  many.en.q[14] = "79 years old";
  const old = await publish({ [day]: [many, item(day, "Pond sold"), item(day, "Road closed", { loc: gaya, sc: "district" })] });
  const s = await old.story(many.s.id);
  assert.deepEqual([(await old.story("ffff01"))?.i, (await old.story("abc"))?.i, await old.story("ffff02")], [s.i, s.i, null], "the addresses of the stories that have become a part of it");
  assert.deepEqual([s.also, s.photo, s.img], [papers.map(({ u, pub }) => ({ u, pub })), papers[0].pub, "https://ndtv.example/1.jpg"], "only what a reader sees");
  const opened = await old.open("ffff01");
  assert.deepEqual([opened.id, opened.links.map((x) => x.en)], [s.i, ["Amar Ujala", "NDTV", "Mint"]]);
  assert.deepEqual([opened.u, opened.src.en], [s.u, s.en.src], "(a page that was opened before the update asks for these)");
  assert.match(opened.en, /79 years old <small>\(NDTV\)<\/small>/);
  assert.equal(await old.open("ffff02"), null);
  const page = articleHTML(s, { base: "", groups: {}, shareUrl: "https://x/", proxy: "" });
  assert.match(page, /\+2 more newspapers/);
  assert.match(page, /<figcaption>.*NDTV/);
  // lists, and the search in the places of both newspapers
  const row = (await old.dayRows(day, ["d/br/gaya"], "en")).find((x) => x.i === s.i) || (await old.dayRows(day, ["d/up/agra"], "en")).find((x) => x.i === s.i);
  assert.deepEqual([row.n, row.p.slice(0, 2), row.ps], [2, ["br", "gaya"], ["up/agra"]]);
  const found = async (words, place) => (await read(old.search(parseQuery(words), place), "en")).map((x) => x.i);
  for (const [words, place] of [["bank", "up/agra"], ["bank", "br/gaya"], ["bank", "br"], ["robbery"], ["RBI"], ["डकैती"], ["bodh"], ["बोधगया"], ["SK Karhale"], ["करहले"]]) assert.deepEqual(await found(words, place), [s.i], `${words} ${place}`);
  assert.deepEqual(await found("bank", "rj"), []);
  assert.deepEqual([await found("titan"), await found("TCS")], [[s.i], []], "Title Case headlines are not read as short forms");
});

test("a browser's own copy from before an update: a list without the newest columns is still read", async () => {
  const day = "2026-02-07";
  const { dayRows } = await publish({ [day]: [item(day, "Pond sold", { pn: { en: "Agra" } })] });
  const file = `${day}/en0.gz`;
  const { n, ps, ...before } = JSON.parse(zlib.gunzipSync(site.get(file)));
  assert.ok(n && ps);
  site.set(file, zlib.gzipSync(JSON.stringify(before)));
  const [row] = await dayRows(day, ["in/all"], "en");
  assert.deepEqual([row.h, row.pn, row.n, row.ps], ["Pond sold", "Agra", undefined, undefined]);
});

test("a day's biggest news is in its first files, and a list reads only the files it needs", async () => {
  const day = "2026-01-06";
  const up = (i) => ({ sc: "district", m: 2, loc: { c: "in", s: "up", d: i % 2 ? "lucknow" : "agra" }, g: [i % 3 ? "farming" : "politics"] });
  const { dayRows } = await publish({ [day]: [...Array.from({ length: 700 }, (_, i) => item(day, `Local ${i}`, up(i))), ...Array.from({ length: 200 }, (_, i) => item(day, `Big ${i}`, { m: 9, t: i / 10 }))] });
  asked = [];
  const rows = await dayRows(day, ["in/all"], "en");
  assert.equal(rows.length, 150);
  assert.ok(rows.every((r) => r.old[0] === day && r.old[1] < 2 * ROWS));
  assert.deepEqual(asked, [`${day}/l.gz`, `${day}/en0.gz`, `${day}/en1.gz`]);
  asked = [];
  const lucknow = await dayRows(day, ["d/up/lucknow"], "en");
  assert.equal(lucknow.length, 350);
  assert.ok(asked.length <= 5, `${asked.length} files for one district`);
  // (the District tab with a group: the stories that are in the district's list and in the state's list of the group)
  assert.equal((await dayRows(day, ["d/up/lucknow"], "en", ["s-up/all"])).length, 350);
  assert.equal((await dayRows(day, ["d/up/lucknow"], "en", ["in/all"])).length, 0);
});

test("the files also work when they arrive unpacked, and in a browser that cannot unpack them itself", async () => {
  const day = "2026-01-07";
  const it = item(day, "Pond auctioned", { hi: "तालाब नीलाम" });
  const old = await publish({ [day]: [it] });
  served = (body) => (body[0] === 0x1f && body[1] === 0x8b ? zlib.gunzipSync(body) : body);
  assert.equal((await old.story(it.s.id)).hi.h, "तालाब नीलाम");
  served = (body) => body;
  const own = globalThis.DecompressionStream;
  delete globalThis.DecompressionStream;
  try {
    const old = await publish({ [day]: [it] });
    assert.equal((await old.story(it.s.id)).hi.h, "तालाब नीलाम");
  } finally {
    globalThis.DecompressionStream = own;
  }
  // our own unpacker gives the same as this computer's, whatever is in the file
  const texts = ["", "a", "खबर ".repeat(5000), JSON.stringify(Array.from({ length: 4000 }, (_, i) => [i, (i * 7919) % 1000, "word" + ((i * 31) % 97)]))];
  for (const text of texts) for (const level of [0, 1, 6, 9]) assert.equal(Buffer.from(gunzip(new Uint8Array(zlib.gzipSync(text, { level })))).toString(), text);
});

test("no internet is not 'Page not found', and the next try works", async () => {
  const day = "2026-01-09";
  const it = item(day, "Bridge opened");
  const old = await publish({ [day]: [it] });
  served = "offline";
  await assert.rejects(old.story(it.s.id));
  await assert.rejects(old.dayRows(day, ["in/all"], "en"));
  served = (body) => body;
  assert.equal((await old.dayRows(day, ["in/all"], "en")).length, 1);
  assert.equal((await old.story(it.s.id)).en.h, "Bridge opened");

  // half a file: the next try does not take the browser's own copy of it again
  served = (body) => body.subarray(0, body.length / 2);
  const next = await publish({ [day]: [it] });
  await assert.rejects(next.dayRows(day, ["in/all"], "en"));
  served = (body) => body;
  asked = [];
  assert.equal((await next.dayRows(day, ["in/all"], "en")).length, 1);
  assert.deepEqual(asked, [`${day}/l.gz reload`, `${day}/en0.gz`]);
});

test("the search in older days finds the same stories as the search in the last days, newest day first", async () => {
  const days = ["2026-02-01", "2026-02-02", "2026-02-03"];
  const texts = [
    ["Cockroach Janta Party backs INDIA bloc's rally", "कॉकरोच जनता पार्टी ने रैली का साथ दिया"],
    ["CJP leaders appear before Delhi court", "सीजेपी नेता दिल्ली कोर्ट में"],
    ["Bharatiya Janata Party wins the ward election", "भाजपा वार्ड चुनाव जीती"],
    ["Cockroach found in sweets in Shimla", "शिमला में मिठाई में कॉकरोच मिला"],
    ["Lithium found in Jammu", "जम्मू में लिथियम मिला"],
    ["Modi opens a bridge in Lucknow", "मोदी ने लखनऊ में पुल का उद्घाटन किया"],
  ];
  const news = Object.fromEntries(days.map((d) => [d, [...texts.map(([en, hi]) => item(d, en, { hi, m: 8 })), ...Array.from({ length: 250 }, (_, i) => item(d, `Party news number ${i}`, { hi: `पार्टी की खबर ${i}`, m: i % 7 }))]]));
  const { search } = await publish(news);
  const all = days.flatMap((d) => news[d]);
  // the search of the last days: over headline, "what happened", … of every story in both languages
  const now = (q) => [...rank(all.map((it) => ({ i: it.s.id, h: it.en.h, s: `${it.hi.h} ${it.hi.q[0]}` })), parseQuery(q)).tiers.keys()].map((x) => x.i).sort();
  for (const q of ["cockroach janta party", "cockroach janata party", "CJP", "cockroch", "लिथियम", "lithium", "modi lucknow", "MODI", "मोदी", "xqzzyk"]) {
    const found = await read(search(parseQuery(q)), "en");
    const words = now(q);
    assert.deepEqual([...new Set(found.map((x) => x.i))].sort(), words, q);
    if (q !== "xqzzyk") assert.ok(words.length, `${q} finds something`);
    const order = found.map((x) => `${9 - x.tier} ${10000 - Number(x.old[0].slice(8))}`);
    assert.deepEqual(order, [...order].sort(), "more words first, then the newest day");
  }
  assert.deepEqual(await read(search(parseQuery("happened")), "en"), [], "nor by the hidden label of a sentence");
  const one = await read(search(parseQuery("lithium"), "", (d) => d === days[1]), "hi");
  assert.deepEqual(one.map((x) => [x.old[0], x.h]), [[days[1], "जम्मू में लिथियम मिला"]], "only the picked days, in the reader's language");
});

test("a search loads little at once, also for a word that is in very many stories", async () => {
  const days = Array.from({ length: 12 }, (_, i) => `2026-03-${String(i + 10)}`);
  const { search } = await publish(Object.fromEntries(days.map((d) => [d, Array.from({ length: 400 }, (_, i) => item(d, `Modi speech ${i}`, { m: i % 9 }))])));
  asked = [];
  const steps = await search(parseQuery("modi"));
  const first = await steps[0]("en");
  assert.equal(first.length, 10);
  assert.ok(asked.length <= 10, `${asked.length} files`);
  assert.ok(first.every((x) => x.old[0] === days[11]));
  const all = (await Promise.all(steps.map((step) => step("en")))).flat();
  assert.equal(new Set(all.map((x) => x.i)).size, 12 * 400, "and with more steps every story comes, once");
});

test("a place, and the reader's own companies", async () => {
  const day = "2026-02-10";
  const lucknow = { c: "in", s: "up", d: "lucknow" };
  const { search, stocks } = await publish({
    [day]: [
      item(day, "Metro work starts", { loc: lucknow, sc: "district" }),
      item(day, "Metro fares rise", { loc: { c: "in", s: "up", d: "agra" }, sc: "district" }),
      item(day, "Metro record", { loc: { c: "in", s: "dl", d: "new-delhi" }, sc: "state" }),
      item(day, "IT shares rise", { stock: ["tcs"] }),
      item(day, "Suzlon wins an order"),
    ],
  });
  const headlines = async (steps) => (await read(steps, "en")).map((x) => x.h).sort();
  assert.deepEqual(await headlines(search(parseQuery("metro"), "up")), ["Metro fares rise", "Metro work starts"]);
  assert.deepEqual(await headlines(search(parseQuery("metro"), "up/lucknow")), ["Metro work starts"]);
  assert.deepEqual(await headlines(stocks(["tcs", "infy"], [])), ["IT shares rise"]);
  assert.deepEqual(await headlines(stocks([], [parseQuery("suzlon")])), ["Suzlon wins an order"]);
  assert.deepEqual(await headlines(stocks(["infy"], [])), []);
});

test("an update of the website while a page is open: the words are asked for again", async () => {
  const day = "2026-02-20";
  const news = { [day]: [item(day, "Zebra seen in Kanpur")] };
  await publish(news);
  // (the browser still has the old w.json: its files are gone)
  const words = site.get("w.json");
  const { search } = await publish(news);
  const fresh = site.get("w.json");
  site.set("w.json", words);
  const real = globalThis.fetch;
  globalThis.fetch = (url, opt) => {
    if (opt?.cache === "reload") site.set("w.json", fresh);
    return real(url, opt);
  };
  try {
    assert.equal((await read(search(parseQuery("zebra")), "en")).length, 1);
  } finally {
    globalThis.fetch = real;
  }
});

test("the texts say which days they are about", () => {
  assert.match(T.en.noResults("gold", 7), /in the last 7 days/);
  assert.match(T.hi.noResults("सोना", 90), /^पिछले 90 दिनों में /);
  assert.match(T.en.noResults("gold", 1), / today\./);
  assert.match(T.en.noResults("gold", T.en.onDays("2026-12-18", "2026-12-18")), /on our site on 18 December\./);
  assert.match(T.hi.noResults("सोना", T.hi.onDays("2026-12-18", "2026-12-18")), /^18 दिसंबर को /);
  assert.equal(T.en.onDays("2026-12-01", "2026-12-03"), "from 1 December to 3 December");
  assert.equal(T.hi.onDays("2026-12-01", "2026-12-03"), "1 दिसंबर से 3 दिसंबर तक");
  assert.equal(T.en.olderNone("2026-12-08"), "Looked back to 8 December: no news found.");
  assert.match(T.en.noStockNewsDays("TCS", "on 18 December"), /^No news about TCS on 18 December\./);
  assert.equal(T.en.searchOlder(34), "Search older news (up to 34 days)", "the days that are really there");
  assert.equal(T.hi.searchOlder(90), "पुरानी खबरों में भी खोजें (90 दिन तक)");
  assert.deepEqual([T.en.older, T.hi.older], ["Older news", "पुरानी खबरें"]);
});
