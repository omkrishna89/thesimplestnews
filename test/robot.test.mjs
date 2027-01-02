// One whole run of the robot (scripts/update.mjs) with a pretend Gemini on this computer: what does it do when the Hindi of
// an answer comes back broken or an amount is wrong, and with stories that were saved like that before it was noticed?
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { after, test } from "node:test";
import { QUESTIONS } from "../scripts/lib/gemini.mjs";
import { googleDay, msToReset } from "../scripts/lib/pace.mjs";
import { SURE, finder } from "../scripts/lib/same.mjs";
import { ROOT } from "../scripts/lib/util.mjs";
import { PAPERS, reports } from "./fixtures/reports.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsn-robot-"));
const file = path.join(tmp, "db.json.gz");
let bad = 0; // how many of the next answers have broken Hindi (or a list: [true, false, …])
let asked = []; // the headlines of each request for stories
let cloud = []; // … and of each request to Cloudflare's AI, which is not there
let cloudSorted = []; // … and of each of its requests for the groups of new headlines
let open = Infinity; // so many requests for stories are answered, then Google is too busy
let judge = () => "other"; // "is it the same news?", for the headlines of a group: "same" (all of them), "other" (all are different); or "busy", "gone" (there is no such model), "limit", "refused", "empty" (no answer) or "none" (about no group)
let judged = []; // the model of each request with that question, and the headlines of its groups
let proof = () => []; // the second reading: the mistakes in a story (by its headline), "other" (the text is about something else); or "busy"
let proofs = []; // the headlines of each request for a second reading
let told = ""; // the last request for stories, with the texts of their articles
let sorted = []; // the headlines of each request for the groups of new headlines
let sorter = () => ["politics"]; // … and the groups of a headline
let sortMax = Infinity; // for more headlines than this in one question Google is too busy
const texts = new Map(); // what the pretend Gemini writes for a headline, if not the usual (a saved story's "a")
const headlines = (prompt) => [...prompt.matchAll(/^Title: (.*)$/gm)].map((m) => m[1]);
const GOOD = "गांव के लोगों ने तालाब बचाने की मांग की";
const BROKEN = ["रहल गांधी पर बरसे रहात कादरी, टिप्णी की आलोचन", "मगध विश्वविद्यलय में शिक्शकों की कर्कशला", "सङृन डरलत ने सतनी की तीन वशूली संचलकों"]; // (real ones)
const OVERLOADED = JSON.stringify({ error: { code: 503, message: "The model is overloaded." } });
const PAGES = { "/new1": "खबर new1", "/new4": "भोमसिह ने तालाब बचाया" }; // the articles that can be read; each repeats its headline
const server = http.createServer((q, r) => {
  if (q.method === "GET") return PAGES[q.url] ? r.end(`<html><body><article><h1>${PAGES[q.url]}</h1><p>${PAGES[q.url]}। ${`${GOOD}। `.repeat(8)}</p></article></body></html>`) : r.writeHead(404).end();
  let s = "";
  q.on("data", (d) => (s += d));
  q.on("end", () => {
    if (!q.url.includes(":generateContent")) {
      if (s.includes("Now the real stories.")) cloud.push(headlines(JSON.parse(s).prompt.split("Now the real stories.").at(-1)));
      else if (s.includes("You sort Indian news")) cloudSorted.push(JSON.parse(s).prompt.split("\nItems:\n")[1].split("\n").map((l) => l.replace(/^\d+\. /, "")));
      return r.writeHead(503).end();
    }
    const prompt = JSON.parse(s).contents[0].parts[0].text;
    if (/^You sort Indian news/.test(JSON.parse(s).systemInstruction?.parts[0].text)) {
      const list = prompt.split("\n").map((l) => l.replace(/^\d+\. /, ""));
      sorted.push(list);
      if (list.length > sortMax) return r.writeHead(503).end(OVERLOADED);
      return r.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ items: list.map((t, i) => ({ n: i + 1, g: sorter(t) })) }) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
    }
    if (/^=== GROUP 1 /m.test(prompt)) {
      const groups = prompt.split(/^=== GROUP \d+ .*\n/m).slice(1).map((x) => [...x.matchAll(/^\d+\. .* · (.*)$/gm)].map((m) => m[1]));
      judged.push([q.url.match(/models\/([^:]+):/)[1], ...groups]);
      const same = groups.map((g) => judge(g));
      let n = 0;
      const answers = groups.map((g, i) => ({ g: i + 1, reports: g.map((h, k) => ({ n: ++n, news: h, kind: "event", as: same[i] === "same" ? n - k : n })) }));
      if (same.includes("busy")) return r.writeHead(503).end(OVERLOADED);
      if (same.includes("gone")) return r.writeHead(404).end(JSON.stringify({ error: { code: 404, message: "models/gemini-3.1-flash-lite is not found" } }));
      if (same.includes("limit")) return r.writeHead(429).end(JSON.stringify({ error: { code: 429, message: "You exceeded your current quota", details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "500" }] }] } }));
      if (same.includes("empty")) return r.end(JSON.stringify({ candidates: [{ finishReason: "OTHER" }], usageMetadata: {} }));
      if (same.includes("none")) return r.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"groups":[]}' }] }, finishReason: "STOP" }], usageMetadata: {} }));
      if (same.includes("refused")) return r.end(JSON.stringify({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" }, usageMetadata: {} }));
      return r.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ groups: answers }) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
    }
    if (prompt.startsWith("You are the proofreader")) {
      const titles = prompt.split("Now the real stories").at(-1).split(/^=== STORY \d+\n/m).slice(1).map((x) => x.match(/^ARTICLE: (.*?)\. /m)[1]);
      proofs.push(titles);
      const found = titles.map((t) => proof(t));
      if (found.includes("busy")) return r.writeHead(503).end(OVERLOADED);
      const list = found.map((x, i) => ({ n: i + 1, fits: x !== "other", mistakes: x === "other" ? [] : x }));
      return r.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ texts: list }) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
    }
    const titles = headlines(prompt);
    asked.push(titles);
    told = prompt;
    if (open-- <= 0) return r.writeHead(503).end(OVERLOADED);
    const broken = Array.isArray(bad) ? bad.shift() : bad-- > 0;
    const side = (h, text, label) => ({ h, points: [{ label, text }], ...Object.fromEntries(QUESTIONS.map((k, i) => [k, i ? "" : text])) });
    const hindi = (i) => (broken ? BROKEN[i % 3] : /भोमसिह/.test(titles[i]) ? "भोमसिंह ने तालाब बचाने की मांग की" : /राजस्थान/.test(titles[i]) ? "राजास्थान में लोगों की मांग" : /30 लाख/.test(titles[i]) ? `${GOOD}, 30 लाख लोग आए` : GOOD);
    const own = (v, label) => ({ h: v.h, points: v.p.map(([, text]) => ({ label, text })), ...Object.fromEntries(QUESTIONS.map((k, i) => [k, v.q[i]])) });
    const stories = titles.map((t, i) => texts.has(t) ? { n: i + 1, groups: ["business"], hi: own(texts.get(t).hi, "क्या हुआ"), en: own(texts.get(t).en, "What happened"), importance: 5, scope: "country", country: "India", state: "", district: "", tehsil: "", place: "", spot: "", same_as: 0, left: titles.length - 1 - i } : /क्रिकेट/.test(t) ? { n: i + 1, groups: ["other"], hi: side("", "", ""), en: side("", "", "") } : ({
      n: i + 1, groups: [/मेला/.test(t) ? "other" : "politics"], hi: side(hindi(i), `${hindi(i)} (${t})।`, "क्या हुआ"), en: side(`Pond news ${i}`, /30 लाख/.test(t) ? "Villagers want to save the pond, 30 million people came." : "Villagers want to save the pond.", "What happened"),
      importance: 5, scope: "state", country: "India", state: "Uttar Pradesh", ...(/राजस्थान/.test(t) ? { district: "Sant Kabir Nagar", district_hi: "संतकबीरनगर" } : { district: "" }), tehsil: "", place: "", spot: "", same_as: 0, left: titles.length - 1 - i,
    }));
    r.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ stories }) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 } }));
  });
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
after(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const address = () => `http://127.0.0.1:${server.address().port}`;
const read = () => JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
async function run(db, more) {
  if (db) fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(db)));
  [asked, cloud, cloudSorted, judged, proofs, sorted] = [[], [], [], [], [], []];
  const base = address();
  const env = { ...process.env, MOCK_AI: "", RUN_EVENT: "", GEMINI_BATCH: "", GEMINI_PER_RUN: "", GEMINI_SORT_BATCH: "", DATA_DIR: tmp, OLD_DIR: path.join(tmp, "old"), GEMINI_API_KEY: "test-key", GEMINI_BASE: base, GEMINI_PAUSE_MS: "350", GEMINI_BUSY_WAIT_MS: "50", REWRITE_URL: `${base}/worker`, HTTPS_PROXY: "", HTTP_PROXY: "", ...more };
  const robot = spawn(process.execPath, ["scripts/update.mjs", "--no-fetch"], { cwd: ROOT, env });
  let out = "";
  for (const s of [robot.stdout, robot.stderr]) s.on("data", (d) => (out += d));
  assert.equal(await new Promise((ok) => robot.on("close", ok)), 0, out);
  return { db: read(), out };
}

// 21,000 made-up words in 60 news descriptions: the robot judges Hindi only when it knows enough words
const now = Date.now();
const SYLLABLES = [..."कखगघचछजझटठडढतथदधनपफबभमयरलवशषसह"].flatMap((c) => ["", "ा", "ि", "ी", "ु", "ू", "े", "ै", "ो", "ौ"].map((v) => c + v));
const vocabulary = Array.from({ length: 21000 }, (_, i) => SYLLABLES[Math.floor(i / 300)] + SYLLABLES[i % 300] + "क");
const news = (id, more) => ({ id, u: `${address()}/${id}`, src: "feed", pub: { en: "Paper", hi: "अखबार" }, l: "hi", t: `खबर ${id}`, x: "", img: "", p: now - 3600e3, f: now - 3600e3, lv: "state", st: "up", pr: 4, s: "new", tr: 0, sg: ["politics"], loc: { c: "in", s: "up" }, sc: "state", ...more });
const answer = (h, at) => ({ hi: { h, q: QUESTIONS.map(() => h) }, en: { h: "News", q: QUESTIONS.map(() => "News") }, g: ["politics"], imp: 5, scope: "state", place: { country: "India", state: "Uttar Pradesh" }, m: "gemini", at });
const database = () => ({
  stories: [
    ...Array.from({ length: 60 }, (_, i) => news(`w${i}`, { s: "fail", x: `${GOOD} राजस्थान खबर क्या हुआ ${vocabulary.slice(i * 350, (i + 1) * 350).join(" ")}` })),
    ...[1, 2, 3].map((n) => news(`old${n}`, { s: "ok", p: now - (62 - n) * 3600e3, tr: 3, a: answer(BROKEN[n - 1], now - 50 * 3600e3 + n) })), // (too old for a new story)
    news("slip", { s: "ok", t: "राजस्थान की खबर", x: "राजस्थान से", a: answer("राजास्थान के लोगों ने मांग की", now - 9 * 3600e3) }),
    news("sum", { s: "ok", t: "तालाब के लिए 5 करोड़", a: { ...answer("तालाब के लिए 5 करोड़", now - 8 * 3600e3), en: { h: "₹5 million for the pond", q: QUESTIONS.map(() => "") } } }),
    ...[1, 2].map((n) => news(`new${n}`)),
    news("new3", { t: "तालाब बचाने 30 लाख लोग आए" }),
    news("new4", { t: "भोमसिह ने तालाब बचाया" }),
    news("new5", { t: "राजस्थान में मांग, राजस्थान बंद", src: "feed2" }),
  ],
  seen: {}, names: {}, aiUsage: {}, aiLimit: { req: 500, day: "2000-01-01", from: "google" }, runLog: [],
});
const story = (db, id) => db.stories.find((s) => s.id === id);
const headline = (db, id) => story(db, id).a?.hi.h;
// a day on which Gemini's free limit leaves only so many requests for this run
const leaves = (requests) => ({ [googleDay(Date.now())]: { "gemini-flash-lite-latest": { req: 500 - requests * Math.ceil(msToReset(Date.now()) / 1800e3) } } });

test("a broken answer is not used and asked again; stories saved with broken Hindi are written again, once", async () => {
  bad = 1;
  const start = database();
  // a town's name that was learned from a broken story, and one that two good stories write in another way
  const at = (d, l, local_hi) => ({ loc: { c: "in", s: "up", d, l }, a: { ...answer(GOOD, now - 7 * 3600e3), place: { country: "India", local_hi } } });
  start.names = { "up/mau/ghosi": "रहात", "up/budaun/bisauli": "बिनावर" };
  const old1 = start.stories.find((s) => s.id === "old1");
  Object.assign(old1, { loc: { c: "in", s: "up", d: "mau", l: "ghosi" } }).a.place.local_hi = "रहात";
  for (const n of [1, 2]) start.stories.push(news(`town${n}`, { s: "ok", ...at("budaun", "bisauli", "बिसौली") }));
  const { db, out } = await run(start);
  assert.deepEqual(db.names, { "up/budaun/bisauli": "बिसौली", "up/sant-kabir-nagar": "संतकबीरनगर" });
  assert.equal(asked.length, 2, out);
  assert.deepEqual(asked[0], asked[1], "the same stories once more");
  for (const change of [/राजास्थान → राजस्थान \(slip\)/, /राजास्थान → राजस्थान \(new5\)/, /30 million → 30 lakh \(new3\)/]) assert.match(out, change);
  assert.deepEqual([asked[0].length, ...asked[0].slice(-3)], [8, "खबर old1", "खबर old2", "खबर old3"], "whatever their age, the oldest first, but after the new ones");
  for (const id of ["old1", "old2", "old3", "new1", "new2"]) assert.equal(headline(db, id), GOOD);
  assert.equal(headline(db, "slip"), "राजस्थान के लोगों ने मांग की");
  assert.deepEqual([story(db, "new5").s, story(db, "new5").a.place.district_hi], ["ok", "संत कबीर नगर"], "the name of a place as in the official list, at once");
  assert.deepEqual([story(db, "new4").rd, headline(db, "new4")], [1, "भोमसिंह ने तालाब बचाने की मांग की"], "a slip in the source's own headline is not copied, also when its page repeats it");
  assert.equal(headline(db, "new5"), "राजस्थान में लोगों की मांग", "a damaged word in a new answer");
  assert.equal(db.runLog.at(-1).words, 1);
  assert.equal(db.stories.find((s) => s.id === "sum").a.en.h, "₹5 crore for the pond");
  assert.equal(db.stories.find((s) => s.id === "new3").a.en.p[0][1], "Villagers want to save the pond, 30 lakh people came.");
  assert.equal(db.runLog.at(-1).broken, 1);
  assert.equal(db.runLog.at(-1).amounts, 2, "(in a point and in an answer)");
  assert.ok(!db.stories.some((s) => s._text || s.bad), "the articles' texts are never saved, and nothing is left to do");
  const again = await run();
  assert.equal(asked.length, 0, again.out);
  assert.doesNotMatch(again.out, /\[check\]/);
});

test("a damaged record never stops the robot", async () => {
  bad = 0;
  const start = database();
  delete start.stories.find((s) => s.id === "sum").a.en.q;
  const { db, out } = await run(start);
  assert.deepEqual(["new1", "sum"].map((id) => [story(db, id).s, !!story(db, id).a]), [["ok", true], ["ok", true]], out); // (it is written again at once)
  assert.match(out, /\[check\] the text of sum is damaged/);
  // whatever else a check stumbles over: it is only in the log
  const odd = database();
  odd.stories.find((s) => s.id === "sum").fill = { q: { 3: null } };
  const next = await run(odd);
  assert.equal(story(next.db, "new1").s, "ok", next.out);
  assert.match(next.out, /\[check\] TypeError/);
});

test("a story that says an amount in two ways, or stops in the middle of a sentence, is written once more", async () => {
  bad = 0;
  const two = (hi, en) => ({ hi: { h: "गैंडे के जीवाश्म मिले", p: [["क्या हुआ", hi]], q: QUESTIONS.map(() => "") }, en: { h: "Rhino fossils found", p: [["What happened", en]], q: QUESTIONS.map(() => "") } });
  const wrong = two("यह इलाका 6 से 7 करोड़ साल पुराना है।", "The area dates back 6 to 7 million years.");
  const right = two("यह इलाका 60 से 70 लाख साल पुराना है।", "The area dates back 6 to 7 million years.");
  const half = two("यह इलाका बहुत पुराना है।", "They call it an example of the");
  for (const [id, a] of [["fossil", wrong], ["stays", wrong], ["half", half]]) texts.set(`खबर ${id}`, a);
  const start = database();
  for (const s of start.stories.slice(0, 3)) s.x += ` ${[wrong, right, half].flatMap((a) => [a.hi.h, a.hi.p[0][1]]).join(" ")}`; // (words that the robot knows)
  start.stories = [...start.stories.filter((s) => s.id.startsWith("w")), ...["fossil", "stays", "half"].map((id) => news(id)), news("saved", { s: "ok", p: now - 8 * 3600e3, tr: 1, a: { ...answer("", now - 7 * 3600e3), ...structuredClone(wrong) } })];
  const first = await run(start);
  assert.match(first.out, /amounts said in two ways, and half sentences: .*7 करोड़ <> 7 million \(fossil\), .*half a sentence \(half\)/);
  assert.match(first.out, /\[check\] amounts said in two ways \(please look at them\): .*7 करोड़ <> 7 million \(saved\)/);
  assert.deepEqual(["fossil", "stays", "half", "saved"].map((id) => [story(first.db, id).s, story(first.db, id).tr, !!story(first.db, id).a]), [["new", 1, false], ["new", 1, false], ["new", 1, false], ["ok", 1, true]]);
  texts.set("खबर fossil", right);
  const { db, out } = await run();
  assert.deepEqual(["fossil", "stays", "half"].map((id) => [story(db, id).s, story(db, id).a?.hi.p[0][1]]), [["ok", right.hi.p[0][1]], ["ok", wrong.hi.p[0][1]], ["ok", half.hi.p[0][1]]], out); // (the second answer is taken as it is)
  assert.doesNotMatch(out, /\[check\]/);
  const again = await run();
  assert.equal(asked.length, 0, again.out);
  texts.clear();
});

test("Gemini's Hindi stays broken: nothing of it is saved, and the stories wait for the next run (the saved ones in English)", async () => {
  bad = 99;
  const { db, out } = await run(database());
  assert.equal(asked.length, 2, out);
  const [old1, new1] = ["old1", "new1"].map((id) => db.stories.find((s) => s.id === id));
  assert.deepEqual([new1.s, new1.a, new1._text], ["new", undefined, undefined]);
  assert.deepEqual([old1.s, old1.bad, old1.a.en.h, old1._text], ["ok", 1, "News", undefined]);
  assert.equal(new1.tr, 1, "the second broken answer counts as a try");
  bad = 0;
  const next = await run();
  assert.equal(headline(next.db, "old1"), GOOD);
  assert.equal(headline(next.db, "new1"), GOOD);
});

test("three broken answers in a row are not the stories' fault: they are not given up", async () => {
  bad = 99;
  const { db, out } = await run(database(), { GEMINI_BATCH: "3" });
  assert.equal(asked.length, 3, out);
  assert.ok(!db.stories.some((s) => s._text));
  assert.deepEqual(asked[0], asked[1]);
  assert.ok(!asked[2].some((t) => asked[0].includes(t)), "the next stories");
  assert.match(out, /broken again and again/);
  assert.equal(cloud.length, 1, "Cloudflare's AI is asked");
  assert.ok(!cloud[0].some((t) => /old/.test(t)), "but not for the ones that are written again");
  assert.deepEqual([db.runLog.at(-1).why, Object.values(db.aiUsage)[0]["gemini-flash-lite-latest"].req], ["broken", 3], "each answer counts against the free limit");
  assert.deepEqual(db.stories.filter((s) => s.sg && s.s !== "fail" && s.tr > 0).map((s) => s.id), []);
});

test("good answers in between: every broken one is asked once more", async () => {
  bad = [true, false, true, false];
  const { db, out } = await run(database(), { GEMINI_BATCH: "4" });
  assert.equal(asked.length, 4, out);
  assert.equal(cloud.length, 0);
  assert.ok(!db.stories.some((s) => s.sg && (s.bad || s.s === "new")), "all are written");
});

test("one or two stories that look broken twice are about something rare: they are written", async () => {
  bad = 99;
  const start = database();
  start.stories = start.stories.filter((s) => s.s === "fail" || s.id === "new1").concat(news("stuck", { tr: 3 }));
  const { db, out } = await run(start);
  assert.deepEqual(asked, [["खबर new1"], ["खबर new1"]], out);
  assert.equal(headline(db, "new1"), BROKEN[0]);
  assert.equal(story(db, "stuck").s, "fail", "three tries of earlier runs are enough");
});

test("new stories first: the second request of a run is for the old ones, and what is left over at the end", async () => {
  bad = 0;
  const { db, out } = await run(database(), { GEMINI_BATCH: "2" });
  assert.deepEqual(asked.map((l) => l.filter((t) => /old/.test(t))), [[], ["खबर old1", "खबर old2"], [], ["खबर old3"]], out);
  assert.ok(!db.stories.some((s) => s.sg && (s.bad || s.s === "new")));
  // only one request: it is for new stories
  await run({ ...database(), aiUsage: leaves(1) }, { GEMINI_BATCH: "2" });
  assert.deepEqual([asked.length, asked[0].filter((t) => /old/.test(t))], [1, []]);
  // none: Cloudflare's AI writes, but not the old ones
  const off = await run({ ...database(), aiUsage: leaves(0) });
  assert.equal(asked.length, 0, off.out);
  assert.match(off.out, /\[ai\] 5 stories to write \(by Cloudflare/);
  assert.equal(cloud.length, 1, off.out);
});

test("a story that is on the website stays there, also when Gemini now finds that it is no news for it", async () => {
  bad = 0;
  const start = database();
  const titled = (id, t) => (start.stories.find((s) => s.id === id).t = t);
  titled("old1", "क्रिकेट मैच");
  titled("old2", "गांव का मेला");
  titled("new1", "क्रिकेट मैच आज");
  const { db } = await run(start);
  const get = (id) => db.stories.find((s) => s.id === id);
  assert.equal(get("new1").s, "skip");
  assert.deepEqual([get("old1").s, get("old1").bad, get("old1").a.en.h], ["ok", 1, "News"], "not written: only its English is shown");
  assert.deepEqual([get("old2").s, get("old2").bad, headline(db, "old2"), get("old2").a.g], ["ok", undefined, GOOD, ["politics"]], "written: it keeps its group");
});

test("a farmers' newspaper tells the weather, too: what is no news for the site is left out, whatever feed it came from", async () => {
  bad = 0;
  const start = database();
  for (const [id, t] of [["new1", "किसान मेला"], ["new3", "किसान और क्रिकेट"], ["new2", "तालाब की खबर"]]) Object.assign(start.stories.find((s) => s.id === id), { t, gh: ["farming"] });
  const { db } = await run(start);
  for (const id of ["new1", "new3"]) assert.deepEqual([story(db, id).s, story(db, id).a], ["skip", undefined], id);
  assert.deepEqual([story(db, "new2").s, story(db, "new2").a.g], ["ok", ["politics", "farming"]], "(Gemini's group and the feed's)");
});

test("Gemini is busy: the new headlines again in smaller questions, without the saved stories of Govt Schemes", async () => {
  bad = 0;
  open = 0;
  sortMax = 50;
  const saved = news("road", { s: "ok", t: "सड़क बनेगी", a: { ...answer(GOOD, now - 9 * 3600e3), g: ["govt-schemes"] }, ck: 2 });
  const fresh = Array.from({ length: 51 }, (_, i) => news(`n${i}`, { t: `खबर ${i}`, sg: undefined }));
  const { db, out } = await run({ ...database(), stories: [saved, ...fresh] });
  [open, sortMax] = [Infinity, Infinity];
  const sizes = sorted.map((list) => list.length);
  assert.deepEqual([[...new Set(sizes)], sizes.slice(-2), sorted.slice(-2).flat().includes("सड़क बनेगी")], [[52, 50, 1], [50, 1], false], out);
  assert.deepEqual([db.resort, fresh.filter(({ id }) => story(db, id).sg?.[0] === "politics").length, story(db, "road").a.g], [["road"], 51, ["govt-schemes"]], "it waits for a better day");
});

test("Gemini is too busy to sort: Cloudflare's AI sorts the new headlines, and never the saved stories", async () => {
  bad = 0;
  open = 0;
  sortMax = 0;
  const saved = Array.from({ length: 60 }, (_, i) => news(`road${i}`, { s: "ok", t: `सड़क ${i}`, a: { ...answer(GOOD, now - 9 * 3600e3), g: ["govt-schemes"] }, ck: 2 }));
  const fresh = (n) => Array.from({ length: n }, (_, i) => news(`n${i}`, { t: `खबर ${i}`, sg: undefined }));
  const few = await run({ ...database(), stories: [...saved, ...fresh(1)] });
  assert.deepEqual([[...new Set(sorted.map((x) => x.length))], cloudSorted, few.db.resort.length], [[61], [["खबर 0"]], 60], `(one question to Gemini, not a second one about the same headline)\n${few.out}`);
  // the free places are in the last one of several questions: it is not sent any more, and its saved stories stay at home, too
  const more = await run({ ...database(), stories: [...saved, ...fresh(5)] }, { GEMINI_SORT_BATCH: "4" });
  [open, sortMax] = [Infinity, Infinity];
  assert.deepEqual([cloudSorted.map((x) => x.length), cloudSorted.flat().filter((t) => /सड़क/.test(t)), more.db.resort.length], [[5], [], 60], more.out);
  assert.doesNotMatch(few.out + more.out, /saved stories of Govt Schemes sorted again/);
});

test("the article is used when it tells the news of its headline; a page with few words comes behind the feed's text", async () => {
  bad = 0;
  const x = "जयपुर में मेट्रो का नया स्टेशन सोमवार को खुल गया और पहले ही दिन हजारों लोग वहां पहुंचे। ".repeat(4).trim();
  PAGES["/station"] = "भोपाल में बाघ दिखा";
  PAGES["/short"] = "आगरा में नया पुल बनेगा";
  const fresh = [news("station", { t: "जयपुर में मेट्रो का नया स्टेशन खुला", x }), news("short", { t: PAGES["/short"], x: `आगरा में यमुना पर नया पुल बनेगा। ${"पुल पर चार लेन होंगी और काम मार्च में शुरू होगा। ".repeat(9)}`.trim() })];
  const { db, out } = await run({ ...database(), stories: [...database().stories.slice(0, 60), ...fresh] });
  for (const page of ["/station", "/short"]) delete PAGES[page];
  assert.deepEqual([story(db, "station").rd, story(db, "short").rd], [0, 1], out);
  assert.ok(told.includes(x) && !told.includes("बाघ"), "(a page about something else: only the feed's text)");
  assert.ok(told.includes("चार लेन होंगी") && told.includes(GOOD), "(the feed's text and the page's)");
});

test("the editor's words are put in before the repairs without AI: they name the wrong ones as they stood there", async () => {
  bad = 0;
  const corrections = path.join(tmp, "corrections.json");
  const cheat = { ...answer(GOOD, now - 9 * 3600e3), en: { h: "Man cheated of Rs 5 lakh", q: QUESTIONS.map(() => "Rs 5 lakh") } };
  fs.writeFileSync(corrections, JSON.stringify({ list: [{ story: "cheat", change: { "Man cheated of Rs 5 lakh": "Woman cheated of Rs 6 lakh" } }] }));
  const { db, out } = await run({ ...database(), stories: [...database().stories.slice(0, 60), news("cheat", { s: "ok", a: cheat, ck: 2 })] }, { CORRECTIONS_FILE: corrections });
  assert.deepEqual([story(db, "cheat").a.en.h, story(db, "cheat").a.en.q[11]], ["Woman cheated of ₹6 lakh", "₹5 lakh"], out);
});

test("saved stories of Govt Schemes are sorted again by the clearer rule, in the free places of a question about new headlines", async () => {
  bad = 0;
  sorter = (t) => (/सड़क/.test(t) ? ["politics", "business"] : /पेंशन/.test(t) ? ["govt-schemes"] : ["other"]);
  const old = (id, t, g, more) => news(id, { s: "ok", t, a: { ...answer(GOOD, now - 9 * 3600e3), g }, ck: 2, ...more });
  const saved = [
    old("road", "सड़क बनेगी", ["govt-schemes"], { also: [{ u: "https://x/1", pub: { en: "B" }, p: now, g: ["govt-schemes", "money"] }, { u: "https://x/2", pub: { en: "C" }, p: now, g: ["business"] }] }),
    old("road2", "सड़क का काम", ["govt-schemes"], { s: "dup", dup: "road" }),
    old("toll", "सड़क का टोल", ["money", "govt-schemes"]),
    old("pension", "पेंशन बढ़ी", ["govt-schemes", "money"]),
    old("fair", "गांव का मेला", ["govt-schemes"]),
    old("poll", "सड़क पर चुनाव", ["farming"]),
  ];
  const start = { ...database(), stories: [...database().stories, ...saved, news("fresh", { t: "पेंशन की खबर", sg: undefined })] };
  const first = await run(start, { GEMINI_SORT_BATCH: "4" });
  assert.deepEqual(sorted, [["पेंशन की खबर", "सड़क बनेगी", "सड़क का टोल", "पेंशन बढ़ी"]], first.out);
  const g = (db, id) => story(db, id).a.g;
  assert.deepEqual(["road", "road2", "toll", "pension", "fair", "poll"].map((id) => g(first.db, id)), [["politics", "business"], ["politics", "business"], ["money"], ["govt-schemes", "money"], ["govt-schemes"], ["farming"]]);
  assert.deepEqual(story(first.db, "road").also.map((r) => r.g), [["money"], ["business"], ["politics", "business"]], "the reports of the other newspapers, too");
  assert.deepEqual([story(first.db, "fresh").sg, first.db.resort], [["govt-schemes"], ["fair"]]);
  assert.match(first.out, /3 saved stories of Govt Schemes sorted again: 2 are in other groups now, 1 wait/);
  // no new headline: no question for the saved ones alone
  const second = await run(first.db);
  assert.deepEqual([sorted, second.db.resort], [[], ["fair"]], second.out);
  const again = news("fresh2", { t: "बुजुर्गों को नया पोर्टल मिला", sg: undefined });
  const third = await run({ ...second.db, stories: [...second.db.stories, again, old("late", "सड़क पर काम", ["govt-schemes"])] });
  assert.deepEqual([sorted, third.db.resort, g(third.db, "fair"), g(third.db, "late")], [[["बुजुर्गों को नया पोर्टल मिला", "गांव का मेला"]], [], ["govt-schemes"], ["govt-schemes"]], "no news for any of the groups: it stays; and a story of today is not sorted twice");
  sorter = () => ["politics"];
});

// ---------- the same news from several newspapers ----------
const report = reports(now);
const similar = { share: 0.6 }; // two texts about the same topic: alike, but not surely the same news
// 60 written stories about other matters, the given ones, and new headlines [id, newspaper, topic]
function papers(saved, fresh = [], more = {}) {
  texts.clear();
  const old = Array.from({ length: 60 }, (_, i) => report(`other${i}`, Object.keys(PAPERS)[i % 4], 1 + (i % 40), `matter ${i}`, { ck: 2 }));
  const found = fresh.map(([id, paper, topic, how = similar]) => {
    const { a, ...rest } = report(id, paper, 1, topic, how);
    texts.set(rest.t, a);
    return { ...rest, u: `${address()}/${id}`, s: "new", tr: 0, sg: ["business"], loc: { c: "in" } };
  });
  return { ...database(), stories: [...old, ...saved, ...found], ...more };
}
const doubtful = (a, b) => {
  const { like } = finder([a, b, ...Array.from({ length: 60 }, (_, i) => report(`other${i}`, "mint", 1 + (i % 40), `matter ${i}`))]);
  assert.ok(like(b, a) < SURE, "a doubtful pair");
};

test("another newspaper tells a story that is on the website: it is written, then both are one story in the same run", async () => {
  bad = 0;
  judge = () => "same";
  const saved = report("bank1", "mint", 5, "bank", similar);
  doubtful(saved, report("bank2", "ndtv", 1, "bank", similar));
  const { db, out } = await run(papers([{ ...saved, ck: 2 }], [["bank2", "ndtv", "bank"]]));
  assert.deepEqual(asked, [["Title of bank2"]], out);
  const [first, second] = [saved.a.en.h, texts.get("Title of bank2").en.h];
  assert.deepEqual(judged, [["gemini-3.1-flash-lite", [first, second]], ["gemini-3.1-flash-lite", [second, first]]], "two answers must agree; both from the model with a free limit of its own");
  const [one, two] = ["bank1", "bank2"].map((id) => story(db, id));
  assert.deepEqual([one.s, one.pub.en, one.also.map((r) => r.pub.en), one.a.en.h], ["ok", "NDTV", ["Mint"], texts.get("Title of bank2").en.h]);
  assert.deepEqual([two.s, two.dup, two.pub.en], ["dup", "bank1", "Mint"]);
  assert.match(out, /\[join\] 1 reports compared .*; 2 groups .*\(2 requests to gemini-3\.1-flash-lite\): 1 tell the same news as another one\n/);
  const run1 = db.runLog.at(-1);
  assert.deepEqual([run1.wrote, run1.joined, run1.joinReq, run1.joinWait, run1.joinErr], [1, 1, 2, undefined, undefined]);
  // (the model with its own limit: two answers about the pair, and the second reading of the new story)
  assert.deepEqual([Object.values(db.aiUsage)[0]["gemini-3.1-flash-lite"].req, proofs, Object.values(db.aiUsage)[0]["gemini-flash-lite-latest"].req], [3, [["Title of bank2"]], 1]);
  // nothing is left to do
  const again = await run();
  assert.deepEqual([asked.length, judged.length, story(again.db, "bank1").pub.en], [0, 0, "NDTV"], again.out);
});

test("the same event, but another piece of news: two stories, and they are not compared again", async () => {
  judge = () => "other";
  const { db, out } = await run(papers([report("bank1", "mint", 5, "bank", { ...similar, ck: 2 })], [["bank2", "ndtv", "bank"]]));
  assert.deepEqual([judged.length, story(db, "bank1").s, story(db, "bank2").s, story(db, "bank2").ck, story(db, "bank1").also], [2, "ok", "ok", 2, undefined], out);
  assert.equal(db.runLog.at(-1).joined, undefined);
  await run();
  assert.equal(judged.length, 0);
});

test("Google's model for the question is busy: the main one is asked, within the run's share; else the next run asks", async () => {
  judge = () => "busy";
  const start = () => papers([report("bank1", "mint", 5, "bank", { ...similar, ck: 2 })], [["bank2", "ndtv", "bank"]]);
  const { db, out } = await run(start());
  assert.deepEqual(judged.map(([m]) => m), Array.from({ length: 3 }, () => ["gemini-3.1-flash-lite", "gemini-flash-lite-latest"]).flat(), out);
  assert.deepEqual([story(db, "bank2").s, story(db, "bank2").ck, db.runLog.at(-1).joinWait], ["ok", undefined, 2], "on the website, but the two are not compared yet");
  assert.match(db.runLog.at(-1).joinErr, /503/);
  judge = () => "same";
  const next = await run();
  assert.deepEqual([asked.length, judged.length, story(next.db, "bank1").pub.en, story(next.db, "bank2").dup], [0, 2, "NDTV", "bank1"], next.out);
  assert.deepEqual(story(next.db, "bank1").aka, ["bank2"], "bank2 had a page: its address leads to the story now");
  // this run has no try left for the main model: it is not asked
  judge = () => "busy";
  await run({ ...start(), aiUsage: leaves(1) });
  assert.deepEqual([asked.length, [...new Set(judged.map(([m]) => m))]], [1, ["gemini-3.1-flash-lite"]]);
});

test("Google's model for the question is busy, and the main one answers: its answer counts, and so does every request", async () => {
  bad = 0;
  judge = () => (judged.at(-1)[0] === "gemini-3.1-flash-lite" ? "busy" : "same");
  const { db, out } = await run(papers([report("bank1", "mint", 5, "bank", { ...similar, ck: 2 })], [["bank2", "ndtv", "bank"]]));
  assert.deepEqual([story(db, "bank2").s, story(db, "bank2").dup, db.runLog.at(-1).joinReq], ["dup", "bank1", 4], out);
  assert.match(out, /\(2 requests to gemini-3\.1-flash-lite, 2 requests to gemini-flash-lite-latest\)/);
});

test("Google doesn't have the model for the question any more: the robot doesn't wait for it", async () => {
  bad = 0;
  judge = () => "gone";
  const begun = Date.now();
  const { db, out } = await run(papers([report("fair1", "mint", 5, "fair", similar), report("fair2", "ndtv", 3, "fair", similar)]), { GEMINI_BUSY_WAIT_MS: "60000" });
  assert.deepEqual([judged.length, db.runLog.at(-1).joinWait, Date.now() - begun < 60000], [1, 2, true], out);
  assert.match(db.runLog.at(-1).joinErr, /404/);
});

test("less than 5 minutes are left of the run: the saved stories are not asked about", async () => {
  bad = 0;
  judge = () => "same";
  const saved = () => papers([report("fair1", "mint", 5, "fair", similar), report("fair2", "ndtv", 3, "fair", similar)]);
  const late = await run(saved(), { RUN_BUDGET_MS: "290000" });
  assert.deepEqual([judged.length, late.db.runLog.at(-1).joinWait], [0, 2], late.out);
  const early = await run(saved(), { RUN_BUDGET_MS: "400000" });
  assert.deepEqual([judged.length, early.db.runLog.at(-1).joined], [2, 1], early.out);
});

test("Google is too busy to write: its main model is not asked the question after that, too", async () => {
  bad = 0;
  judge = () => "busy";
  for (const more of [{}, { RUN_BUDGET_MS: "110000" }]) { // (the second time no time is left for Cloudflare's AI)
    open = 1; // (each story is a request of its own)
    const { db, out } = await run(papers(["bank", "fair"].map((t) => report(`${t}1`, "mint", 5, t, { ...similar, ck: 2 })), [["bank2", "ndtv", "bank"], ["fair2", "ndtv", "fair"]]), { GEMINI_BATCH: "1", ...more });
    open = Infinity;
    const { why, wrote, joinWait } = db.runLog.at(-1);
    assert.deepEqual([why, wrote, joinWait, [...new Set(judged.map(([m]) => m))], /time is up/.test(out)], ["busy", 1, 2, ["gemini-3.1-flash-lite"], !!more.RUN_BUDGET_MS], out);
  }
});

test("Google refuses one of the stories: all others are compared, and it is not asked about in every run", async () => {
  bad = 0;
  const names = ["bank", "fair", "flood", "vote", "match"];
  const old = names.map((t) => report(`${t}1`, "mint", 5, t, { ...similar, ck: 2 }));
  const young = names.map((t) => report(`${t}2`, "ndtv", 1, t, similar));
  const odd = young[3].a.en.h;
  judge = (g) => (g.includes(odd) ? "refused" : "same");
  const { db, out } = await run(papers([...old, ...young]));
  assert.deepEqual(names.map((t) => story(db, `${t}2`).s), ["dup", "dup", "dup", "ok", "dup"], out);
  assert.deepEqual([story(db, "vote2").ck, db.runLog.at(-1).joined, db.runLog.at(-1).joinWait], [2, 4, undefined], "it stays a story of its own");
  assert.ok(judged.length <= 8, `${judged.length} questions`);
  assert.equal((await run(), judged.length), 0);
  // the words alone are sure: it is a part of the other story, also without an answer
  const [sure1, sure2] = [report("sure1", "mint", 5, "bank", { ck: 2 }), report("sure2", "ndtv", 1, "bank")];
  texts.set("Title of sure2", sure2.a);
  judge = () => "refused";
  const sure = await run(papers([sure1], [["sure2", "ndtv", "bank", {}]]));
  assert.deepEqual([judged.length, story(sure.db, "sure2").s, story(sure.db, "sure1").pub.en], [1, "dup", "NDTV"], sure.out);
  // it refuses all of them: no endless questions
  const many = Array.from({ length: 30 }, (_, i) => [report(`x${i}`, "mint", 5, `topic ${i}`, { ...similar, ck: 2 }), report(`y${i}`, "ndtv", 1, `topic ${i}`, similar)]).flat();
  const all = await run(papers(many));
  assert.ok(judged.length > 10 && judged.length < 20, `${judged.length} questions`);
  assert.deepEqual([all.db.runLog.at(-1).joinWait, all.db.runLog.at(-1).joined], [undefined, undefined], all.out);
});

test("… and it can't be asked about the second half any more: the answers for the first half count in the next run", async () => {
  bad = 0;
  const names = ["bank", "fair", "flood", "vote"];
  const old = names.map((t) => report(`${t}1`, "mint", 5, t, { ...similar, ck: 2 }));
  const young = names.map((t, i) => report(`${t}2`, "ndtv", 1 + i / 10, t, similar));
  judge = () => (judged.length === 1 ? "refused" : judged.length === 2 ? "same" : "limit");
  const { db, out } = await run(papers([...old, ...young]));
  const known = () => names.map((t) => (story(db, `${t}1`).seen?.[`${t}2`] || story(db, `${t}2`).seen?.[`${t}1`] || []).join()).sort();
  assert.deepEqual([judged.map((x) => x.length - 1), known(), db.runLog.at(-1).joinWait], [[4, 2, 2], ["", "", "2,1,0", "2,1,0"], 8], out);
  judge = () => "same";
  const next = await run();
  assert.deepEqual([judged.map((x) => x.length - 1), names.map((t) => story(next.db, `${t}2`).s)], [[4, 2], ["dup", "dup", "dup", "dup"]], next.out);
});

test("an answer that is empty or says nothing, because of one story: it is found in the same way, and never holds up the others", async () => {
  bad = 0;
  const names = ["bank", "fair", "flood", "vote", "match"];
  const old = names.map((t) => report(`${t}1`, "mint", 5, t, { ...similar, ck: 2 }));
  for (const [kind, odd] of [["empty", 0], ["none", 3]]) {
    const young = names.map((t, i) => report(`${t}2`, "ndtv", 1 + i / 10, t, similar)); // ("bank" is the first one in the question)
    judge = (g) => (g.includes(young[odd].a.en.h) ? kind : "same");
    const { db, out } = await run(papers([...old, ...young]));
    assert.deepEqual(names.map((t) => [story(db, `${t}2`).s, story(db, `${t}2`).ck]), names.map((_, i) => [i === odd ? "ok" : "dup", 2]), out);
    assert.deepEqual([db.runLog.at(-1).joined, db.runLog.at(-1).joinWait], [4, undefined]);
    assert.ok(judged.length <= 8, `${judged.length} questions`);
  }
  // nothing else was in the question: it may be a bad moment, so nothing is decided, and the next run asks again
  judge = () => (judged.length === 1 ? "same" : "empty");
  const alone = await run(papers([old[0]], [["bank2", "ndtv", "bank"]]));
  assert.deepEqual([judged.length, story(alone.db, "bank2").s, alone.db.runLog.at(-1).joinWait], [2, "ok", 2], alone.out);
  judge = () => "same";
  const next = await run();
  assert.deepEqual([judged.length, story(next.db, "bank2").dup], [1, "bank1"], next.out);
  // no answer at all can be read: nothing is decided, all wait for the next run, and the questions have an end
  const many = Array.from({ length: 30 }, (_, i) => [report(`x${i}`, "mint", 5, `topic ${i}`, { ...similar, ck: 2 }), report(`y${i}`, "ndtv", 1, `topic ${i}`, similar)]).flat();
  judge = () => "empty";
  const all = await run(papers(many));
  assert.ok(judged.length > 10 && judged.length < 20, `${judged.length} questions`);
  assert.deepEqual([all.db.runLog.at(-1).joinWait, all.db.stories.filter((s) => /^y/.test(s.id) && s.ck).length], [60, 0], all.out);
});

test("the free limit of the model for the question is kept for the new stories: the saved ones wait", async () => {
  bad = 0;
  judge = () => "same";
  const saved = [report("fair1", "mint", 5, "fair", similar), report("fair2", "ndtv", 3, "fair", similar)];
  const used = (tries) => ({ [googleDay(Date.now())]: { "gemini-3.1-flash-lite": { req: 9, stories: 0, sorted: 0, in: 0, out: 0, think: 0, tries } } });
  const { db, out } = await run({ ...papers(saved), aiUsage: used(494) });
  assert.deepEqual([judged.length, db.runLog.at(-1).joinWait], [0, 2], out);
  const next = await run({ ...db, aiUsage: used(0) });
  assert.deepEqual([judged.length, story(next.db, "fair2").s], [2, "dup"], next.out);
  // a new story is asked about, and those that have room in the same question
  const more = await run({ ...papers([...saved, report("bank1", "mint", 5, "bank", { ...similar, ck: 2 })], [["bank2", "ndtv", "bank"]]), aiUsage: used(494) });
  assert.deepEqual([judged.map((x) => x.length - 1), story(more.db, "bank2").s, story(more.db, "fair2").s], [[2, 2], "dup", "dup"], more.out);
  assert.equal(Object.values(more.db.aiUsage)[0]["gemini-3.1-flash-lite"].tries, 496, "every try is counted, for the next runs of the day");
});

test("the model for the question has used up its own free limit: the main model writes on in the next run", async () => {
  bad = 0;
  judge = () => "limit";
  const { db, out } = await run(papers([report("fair1", "mint", 5, "fair", similar), report("fair2", "ndtv", 3, "fair", similar)]));
  assert.deepEqual([judged.length, db.runLog.at(-1).joinWait, Object.values(db.aiUsage)[0]?._hit], [1, 2, undefined], out);
  const next = await run({ ...db, stories: [...db.stories, news("new1")] });
  assert.deepEqual([asked, cloud], [[["खबर new1"]], []], next.out);
});

test("nearly the same title: a report of the same newspaper is not written, nor one that is no news for this site or that the editor removed; another newspaper's is", async () => {
  bad = 0;
  judge = () => "other";
  const at = (id, paper, t, n, more) => news(id, { l: "en", t, pub: PAPERS[paper], f: now - 3600e3 + n, ...more });
  const [pond, cup, road] = ["Villagers want to save the old pond", "India wins the final by four wickets", "Road to the new airport opens in May"];
  const found = [at("pond1", "mint", pond, 1), at("pond2", "mint", pond, 2, { d: "agra" }), at("pond3", "ndtv", pond, 3), at("cup1", "mint", cup, 4, { s: "skip" }), at("cup2", "ndtv", cup, 5), at("road1", "mint", road, 6, { s: "ok", ck: 2, a: answer(GOOD, now - 1800e3) }), at("road2", "ndtv", road, 7)];
  const corrections = path.join(tmp, "corrections.json");
  fs.writeFileSync(corrections, JSON.stringify({ list: [{ story: "road1", remove: true }] }));
  const start = database();
  const { db, out } = await run({ ...start, stories: [...start.stories.filter((s) => s.s === "fail"), ...found] }, { CORRECTIONS_FILE: corrections });
  assert.deepEqual(asked, [[pond, pond]], out);
  assert.deepEqual(found.map(({ id }) => [story(db, id).s, story(db, id).dup]), [["ok", undefined], ["dup", "pond1"], ["ok", undefined], ["skip", undefined], ["dup", "cup1"], ["ok", undefined], ["dup", "road1"]]);
  assert.equal(story(db, "pond1").d, "agra", "the newspaper's other feed knows the district");
});

test("nearly the same title in the same newspaper, but from another district, or of another day with other numbers: news of its own", async () => {
  bad = 0;
  judge = () => "other";
  const day = 86400e3;
  const midnight = Math.floor((now + 5.5 * 3600e3) / day) * day - 5.5 * 3600e3; // (in India: up to a day ago)
  const yesterday = { p: midnight - 3600e3, f: midnight - 3600e3, s: "ok", ck: 2, a: answer(GOOD, midnight - 1800e3) };
  const women = (n) => `${n} women get the first instalment of the scheme in the district`;
  const stocks = (n) => `Stock market outlook today: five stocks to buy on ${n} December`;
  const pond = ["2 villages want to save the old pond from 1921", "The old pond from 1921, 2 villages want to save it"];
  const [road, rain, city] = [(n) => `Road to the airport opens on ${n} May`, (n) => `Heavy rain: ${n} villages are cut off near the old bridge`, "What to do in the city today: concerts, plays and exhibitions"];
  const list = [
    ["women1", women("88,000"), { d: "agra" }],
    ["women2", women("1.05 lakh"), { d: "mau" }],
    ["women3", women("88,000"), { d: "agra" }], // the same report again
    ["stocks1", stocks(21), yesterday],
    ["stocks2", stocks(22)],
    ["stocks3", stocks(22)],
    ["pond1", pond[0], yesterday],
    ["pond2", pond[1]], // another day, but nothing new
    ["rain1", rain(12)],
    ["rain2", rain(15)], // the same day
    ["road1", road(21), { ...yesterday, d: "agra" }], // the editor has removed it
    ["road2", road(22), { d: "mau" }],
    ["city1", city, { s: "skip", d: "agra" }], // no news for this site, in no district
    ["city2", city, { d: "mau" }],
  ];
  const corrections = path.join(tmp, "corrections.json");
  fs.writeFileSync(corrections, JSON.stringify({ list: [{ story: "road1", remove: true }] }));
  const start = database();
  const found = list.map(([id, t, more], i) => news(id, { l: "en", t, pub: PAPERS.mint, p: midnight, f: midnight + i, ...more }));
  const { db, out } = await run({ ...start, stories: [...start.stories.filter((s) => s.s === "fail"), ...found] }, { CORRECTIONS_FILE: corrections });
  assert.deepEqual(asked.flat().sort(), [women("1.05 lakh"), women("88,000"), stocks(22), rain(12)].sort(), out);
  assert.deepEqual(["women3", "stocks3", "pond2", "rain2", "road2", "city2"].map((id) => [story(db, id).s, story(db, id).dup]), [["dup", "women1"], ["dup", "stocks2"], ["dup", "pond1"], ["dup", "rain1"], ["dup", "road1"], ["dup", "city1"]]);
});

test("the editor has removed a story of several newspapers: a later report with the headline of any of them is not written", async () => {
  bad = 0;
  judge = () => "other";
  const at = (id, paper, t, n, more) => news(id, { l: "en", t, pub: PAPERS[paper], f: now - 3600e3 + n, ...more });
  const [first, second] = ["Road to the new airport opens in May", "Airport: minister promises an early start for its approach"];
  const done = { s: "ok", ck: 2, a: answer(GOOD, now - 1800e3) };
  const found = [at("road1", "mint", second, 2, { ...done, aka: ["road0"] }), at("road0", "tv9", first, 1, { ...done, s: "dup", dup: "road1" }), at("road2", "ndtv", first, 7), at("road3", "toi", second, 8)];
  const corrections = path.join(tmp, "corrections.json");
  const start = database();
  for (const address of ["road1", "road0"]) { // (its address, and the one that a part of it had before)
    fs.writeFileSync(corrections, JSON.stringify({ list: [{ story: address, remove: true }] }));
    const { db, out } = await run({ ...start, stories: [...start.stories.filter((s) => s.s === "fail"), ...found] }, { CORRECTIONS_FILE: corrections });
    assert.deepEqual([asked, ["road2", "road3"].map((id) => [story(db, id).s, story(db, id).dup])], [[], [["dup", "road1"], ["dup", "road1"]]], out);
  }
});

test("the stories that are on the website already are compared, too, never by the main model", async () => {
  judge = () => "same";
  const dup = (id, paper, ago, topic, of) => ({ ...report(id, paper, ago, topic), s: "dup", dup: of });
  const flood = report("flood1", "mint", 9, "flood");
  const start = papers([
    report("bank1", "mint", 5, "bank"), report("bank2", "ndtv", 3, "bank", { ck: 1 }), // nearly the same words (ck: the mark of 26 December 2026)
    report("fair1", "mint", 5, "fair", similar), report("fair2", "ndtv", 3, "fair", similar), // alike
    { ...flood, also: [{ u: "https://tv9.example/flood2", pub: PAPERS.tv9 }] }, dup("flood2", "tv9", 8, "flood", "flood1"), // found by their headlines before
  ]);
  const { db, out } = await run(start);
  assert.deepEqual(["bank1", "fair1", "flood1"].map((id) => [story(db, id).pub.en, story(db, id).also.length, story(db, id).aka]), [["NDTV", 1, ["bank2"]], ["NDTV", 1, ["fair2"]], ["TV9 Bharatvarsh", 1, undefined]], out);
  assert.deepEqual(judged.map(([model, ...groups]) => [model, groups.length]), [["gemini-3.1-flash-lite", 2], ["gemini-3.1-flash-lite", 1]], "the words count as one of the two answers about the bank");
  // busy: they wait, and the main model's tries stay for writing
  judge = () => "busy";
  const busy = await run(papers([report("fair1", "mint", 5, "fair", similar), report("fair2", "ndtv", 3, "fair", similar)]));
  assert.deepEqual([[...new Set(judged.map(([m]) => m))], busy.db.runLog.at(-1).joinWait], [["gemini-3.1-flash-lite"], 2]);
});

test("the prices of two days in one story: those of the other day are a story of their own again, without a question", async () => {
  const gold = (id, paper, day, ago, more) => {
    const x = report(id, paper, ago, "gold", { answers: { when: ["कब", `On ${day} December`] }, ...more });
    x.a.en.h = "Gold and silver prices drop again";
    return x;
  };
  const parts = { s: "dup", dup: "gold1", ck: 1 };
  const start = papers([{ ...gold("gold1", "mint", 24, 30), ck: 1, also: [] }, gold("gold2", "ndtv", 24, 29, parts), gold("gold3", "tv9", 24, 28, parts), gold("gold4", "toi", 25, 6, parts)]);
  const { db, out } = await run(start);
  assert.deepEqual([judged.length, story(db, "gold1").s, story(db, "gold1").pub.en, story(db, "gold1").also.length, story(db, "gold4").s, story(db, "gold4").also, db.runLog.at(-1).left], [0, "ok", "TV9 Bharatvarsh", 2, "ok", undefined, 1], out);
  assert.match(out, /1 reports of another day left their story/);
});

test("what the editor has corrected is not joined; a new report of removed news is written, but nobody sees it", async () => {
  const corrections = path.join(tmp, "corrections.json");
  fs.writeFileSync(corrections, JSON.stringify({ list: [{ story: "https://thesimplestnews.com/story/bank1/", note_en: "The bank is in Agra.", date: "17 Nov 2026" }] }));
  judge = () => "same";
  const { db, out } = await run(papers([report("bank1", "mint", 5, "bank", { ck: 2 })], [["bank2", "ndtv", "bank", {}]]), { CORRECTIONS_FILE: corrections });
  assert.deepEqual([judged.length, story(db, "bank1").s, story(db, "bank1").pub.en, story(db, "bank2").s], [0, "ok", "Mint", "ok"], out);
  // (its headline is another one, so only its text tells that it is the same news)
  fs.writeFileSync(corrections, JSON.stringify({ list: [{ story: "bank1", remove: true }] }));
  const gone = await run(papers([report("bank1", "mint", 5, "bank", { ck: 2 })], [["bank2", "ndtv", "bank", {}]]), { CORRECTIONS_FILE: corrections });
  assert.deepEqual([asked.length, judged.length, story(gone.db, "bank1").pub.en, story(gone.db, "bank1").also, story(gone.db, "bank2").s, story(gone.db, "bank2").dup], [1, 1, "Mint", undefined, "dup", "bank1"], gone.out);
  // what was on the website before stays: only the editor takes it away
  const saved = await run(papers([report("bank1", "mint", 5, "bank", { ck: 2 }), report("bank2", "ndtv", 1, "bank")]), { CORRECTIONS_FILE: corrections });
  assert.deepEqual([judged.length, story(saved.db, "bank2").s, story(saved.db, "bank2").ck], [0, "ok", 2], saved.out);
  // … and what was joined with the removed story before goes with it
  const once = await run(papers([report("bank1", "mint", 5, "bank"), { ...report("fair1", "ndtv", 4, "fair"), s: "dup", dup: "bank1" }]), { CORRECTIONS_FILE: corrections });
  assert.deepEqual([story(once.db, "fair1").s, story(once.db, "fair1").dup], ["dup", "bank1"], once.out);
});

test("the editor's corrections: other words are put in at once, and a story that is wrong as a whole is written again, once", async () => {
  bad = 0;
  judge = () => "other";
  const corrections = path.join(tmp, "corrections.json");
  const polls = report("polls1", "toi", 129, "the text of another report", { ck: 2, tr: 3, s: "dup", dup: "fraud1" }); // (joined with it because of its wrong text)
  const saved = () => [report("bank1", "mint", 5, "bank", { ck: 2 }), report("fraud1", "ndtv", 130, "the text of another report", { ck: 2, tr: 3, t: "Cheats caught in Fatehabad", p0: polls.p - 3600e3, also: [{ u: polls.u, pub: polls.pub, p: polls.p }] }), polls];
  const [wrong, right] = [saved()[0].a.en.h, "Bank opens in Agra"];
  const list = [{ story: "bank1", change: { [wrong]: right }, date: "1 Jan 2027" }, { story: "fraud1", again: true, note_en: "This page showed another story.", date: "2 Jan 2027" }];
  const given = { CORRECTIONS_FILE: corrections };
  fs.writeFileSync(corrections, JSON.stringify({ list }));
  // Gemini is too busy: the story waits, whatever became of it before
  const start = papers(saved());
  const its = report("fraud1", "ndtv", 1, "cheats in Fatehabad").a;
  texts.set("Cheats caught in Fatehabad", its);
  open = 0;
  const busy = await run(start, given);
  assert.deepEqual([story(busy.db, "bank1").a.en.h, asked[0], story(busy.db, "fraud1").a.en.h, story(busy.db, "fraud1").redo, busy.db.followed], [right, ["Cheats caught in Fatehabad"], saved()[1].a.en.h, "2 Jan 2027", undefined], busy.out);
  assert.match(busy.out, /the editor's corrections: other words in 1 stories, 1 are written again/);
  // after 3 tries it is not asked for any more; without its line in the list it is a story like the others
  const tried = structuredClone(busy.db);
  story(tried, "fraud1").tr = 3;
  const over = await run(tried, given);
  assert.deepEqual([asked, story(over.db, "fraud1").tr, story(over.db, "fraud1").redo], [[], 3, "2 Jan 2027"], over.out);
  fs.writeFileSync(corrections, JSON.stringify({ list: list.slice(0, 1) }));
  assert.equal(story((await run(tried, given)).db, "fraud1").redo, undefined);
  fs.writeFileSync(corrections, JSON.stringify({ list }));
  open = Infinity;
  const { db, out } = await run(busy.db, given);
  assert.deepEqual([story(db, "polls1").s, story(db, "fraud1").also], ["ok", undefined], "the other newspaper's report has its own story now");
  assert.deepEqual([asked, story(db, "fraud1").a.en.h, story(db, "fraud1").redo, db.followed, story(db, "fraud1").s], [[["Cheats caught in Fatehabad"]], its.en.h, undefined, { fraud1: "2 Jan 2027" }, "ok"], out);
  const again = await run(undefined, given);
  assert.deepEqual([asked.length, story(again.db, "bank1").a.en.h], [0, right], again.out);
  assert.doesNotMatch(again.out, /\[check\]/);
});

test("the editor's corrections reach everything that the page shows: an answer from another newspaper, and the text of another report", async () => {
  bad = 0;
  judge = () => "other";
  const corrections = path.join(tmp, "corrections.json");
  const one = () => report("bank1", "toi", 5, "bank", { ck: 2, aka: ["before"] });
  const two = () => ({ ...report("bank2", "ndtv", 1, "bank", { ck: 2, answers: { how_old: ["79 साल", "79 years old"] } }), s: "dup", dup: "bank1" });
  const shown = async (list) => {
    fs.writeFileSync(corrections, JSON.stringify({ list }));
    const { db, out } = await run(papers([one(), two()]), { CORRECTIONS_FILE: corrections });
    const s = story(db, "bank1");
    return [s.pub.en, s.a.en.h, s.a.en.q[14], s.fill?.q?.[14]?.en, out];
  };
  // (the newer report is shown from now on, in the same run: the words for the story are right there, too)
  const before = await shown([]);
  const after = await shown([{ story: "bank1", change: { [before[1]]: "Bank opens in Agra", "79 years old": "78 years old" } }]);
  assert.deepEqual([before.slice(0, 1), after.slice(0, 2), [before, after].map((x) => x[2])], [["NDTV"], ["NDTV", "Bank opens in Agra"], ["79 years old", "78 years old"]], after.at(-1));
  assert.equal((await shown([{ story: "before", change: { [before[1]]: "Bank opens in Agra" } }]))[1], "Bank opens in Agra", "(the story's former address)");
});

test("a story that is written again: nothing joins its wrong text, the reports of the other news leave it, and it stays on the website", async () => {
  bad = 0;
  judge = () => "same";
  const corrections = path.join(tmp, "corrections.json");
  fs.writeFileSync(corrections, JSON.stringify({ list: [{ story: "fraud1", again: true, date: "2 Jan 2027" }] }));
  const title = "Cheats caught in Fatehabad";
  const its = report("fraud1", "ndtv", 1, "cheats in Fatehabad").a;
  // (it shows the text of the bank's news. One report of that news is a part of it, another one has just come)
  const start = papers([report("fraud1", "ndtv", 5, "bank", { ck: 2, t: title }), { ...report("bank2", "mint", 4, "bank", { ck: 2 }), s: "dup", dup: "fraud1" }, report("bank3", "toi", 1, "bank")]);
  texts.set(title, its);
  open = 0;
  const busy = await run(start, { CORRECTIONS_FILE: corrections });
  open = Infinity;
  assert.deepEqual(["fraud1", "bank2", "bank3"].map((id) => [story(busy.db, id).s, story(busy.db, id).dup]), [["ok", undefined], ["dup", "fraud1"], ["ok", undefined]], busy.out);
  proof = (t) => (t === title ? "other" : []); // (the second reading is wrong sometimes)
  const { db, out } = await run(undefined, { CORRECTIONS_FILE: corrections });
  proof = () => [];
  assert.deepEqual([story(db, "fraud1").s, story(db, "fraud1").a?.en.h, story(db, "fraud1").also], ["ok", its.en.h, undefined], out);
  assert.deepEqual(["bank2", "bank3"].map((id) => story(db, id).s).sort(), ["dup", "ok"], "the two reports of the bank's news are one story now");
  assert.ok(["bank2", "bank3"].every((id) => story(db, id).dup !== "fraud1"));
});

const JUDGE = "gemini-3.1-flash-lite";
test("the second reading: what the article proves is put right, and a text about something else is written again", async () => {
  bad = 0;
  const pond = { lang: "en", ours: "Villagers", article: "गांव के लोगों ने तालाब बचाने की मांग की", right: "People of the village", kind: "who" };
  proof = (t) => (t === "खबर new1" ? [pond, { ...pond, ours: "pond", right: "pond in Ramnagar", kind: "place" }] : t === "खबर new2" ? "other" : []);
  const { db, out } = await run({ ...database(), stories: [...database().stories.slice(0, 60), news("new1"), news("new2"), news("new5", { t: "राजस्थान में मांग, राजस्थान बंद", src: "feed2" })] });
  assert.deepEqual([asked.length, proofs], [1, [["खबर new1", "खबर new2", "राजस्थान में मांग, राजस्थान बंद"]]], out);
  assert.match(story(db, "new1").a.en.p[0][1], /^People of the village want to save the pond\b/);
  assert.match(out, /\[proof\] 1 facts as in the article: Villagers → People of the village \(new1\)\n/);
  assert.match(out, /1 corrections not used: pond → pond in Ramnagar \(new1: a name that is not in the article: Ramnagar\)/);
  assert.deepEqual([story(db, "new2").s, story(db, "new2").a, story(db, "new2").tr, story(db, "new5").s], ["new", undefined, 1, "ok"]);
  assert.deepEqual([db.runLog.at(-1).proof, db.runLog.at(-1).facts, Object.values(db.aiUsage)[0][JUDGE].req], [3, 1, 1], out);
  proof = (t) => (t === "खबर was" ? "other" : []);
  const kept = await run({ ...database(), stories: [...database().stories.slice(0, 60), news("was", { s: "ok", bad: 1, tr: 0, a: answer(GOOD, now - 9 * 3600e3) })] });
  assert.deepEqual([proofs, story(kept.db, "was").s], [[["खबर was"]], "ok"], "what is on the website stays there");
  // (written again: this time it is about its article)
  proof = () => [];
  const second = await run(db);
  assert.deepEqual([asked, proofs, story(second.db, "new2").s], [[["खबर new2"]], [["खबर new2"]], "ok"], second.out);
});

test("the second reading finds another event: a story of the website keeps its text, and the third text of a new one is taken", async () => {
  bad = 0;
  proof = () => "other";
  const page = news("page", { s: "ok", bad: 1, src: "feed2", a: answer(GOOD, now - 9 * 3600e3) }); // (its Hindi was broken: it is written again)
  const { db, out } = await run({ ...database(), stories: [...database().stories.slice(0, 60), news("third", { tr: 2 }), page] });
  proof = () => [];
  assert.deepEqual([proofs.flat().sort(), story(db, "third").s, story(db, "page").s, !!story(db, "page").a], [["खबर page", "खबर third"], "ok", "ok", true], out);
});

test("the second reading finds another event in most of the texts: it is wrong itself, and they all stay", async () => {
  bad = 0;
  proof = () => "other";
  const many = (n) => Array.from({ length: n }, (_, i) => news(`many${i}`, { src: `feed${i}` }));
  const { db, out } = await run({ ...database(), stories: [...database().stories.slice(0, 60), ...many(6)] });
  assert.deepEqual([proofs.length, db.stories.filter((s) => s.a).length], [1, 6], out);
  assert.match(out, /not believed: 6 of 6 texts are about something else/);
  // three of six: possible
  proof = (t) => (/[024]$/.test(t) ? "other" : []);
  const half = await run({ ...database(), stories: [...database().stories.slice(0, 60), ...many(6)] });
  proof = () => [];
  assert.deepEqual(half.db.stories.filter((s) => s.a).map((s) => s.id), ["many1", "many3", "many5"], half.out);
});

test("a text about something else is taken away with its place: the story stands in its feed's district again", async () => {
  bad = 0;
  proof = (t) => (/राजस्थान/.test(t) ? "other" : []);
  const { db, out } = await run({ ...database(), stories: [...database().stories.slice(0, 60), news("moved", { t: "राजस्थान में मांग, राजस्थान बंद", st: "br", d: "patna", lv: "district" })] });
  proof = () => [];
  assert.deepEqual([story(db, "moved").s, story(db, "moved").a, story(db, "moved").loc, story(db, "moved").sc], ["new", undefined, { c: "in", s: "br", d: "patna" }, "district"], out);
});

test("the second reading puts an amount right in one language: the other language follows", async () => {
  bad = 0;
  const title = "तालाब को 30 लाख रुपये";
  texts.set(title, { hi: { h: "तालाब को मिले पैसे", p: [["क्या हुआ", "तालाब को 3 लाख रुपये मिले।"]], q: QUESTIONS.map(() => "") }, en: { h: "Money for the pond", p: [["What happened", "The pond got ₹3 lakh."]], q: QUESTIONS.map(() => "") } });
  proof = (t) => (t === title ? [{ lang: "en", ours: "₹3 lakh", article: title, right: "₹30 lakh", kind: "number" }] : []);
  const { db, out } = await run({ ...database(), stories: [...database().stories.slice(0, 60), news("money", { t: title })] });
  assert.deepEqual([story(db, "money").a.hi.p[0][1], story(db, "money").a.en.p[0][1]], ["तालाब को 30 लाख रुपये मिले।", "The pond got ₹30 lakh."], out);
  assert.match(out, /\[proof\] 2 facts as in the article: ₹3 lakh → ₹30 lakh \(money\), 3 लाख → 30 लाख \(money\)/);
  // the right amount stands only in the article, not in the newspaper's headline
  const plain = "तालाब के लिए पैसा मिला";
  PAGES["/only"] = `${plain}। सरकार ने 30 लाख रुपये दिए`;
  texts.set(plain, texts.get(title));
  proof = (t) => (t === plain ? [{ lang: "en", ours: "₹3 lakh", article: "सरकार ने 30 लाख रुपये दिए", right: "₹30 lakh", kind: "number" }] : []);
  const more = await run({ ...database(), stories: [...database().stories.slice(0, 60), news("only", { t: plain })] });
  delete PAGES["/only"];
  assert.deepEqual([story(more.db, "only").a.hi.p[0][1], story(more.db, "only").a.en.p[0][1]], ["तालाब को 30 लाख रुपये मिले।", "The pond got ₹30 lakh."], more.out);
  texts.clear();
  proof = () => [];
});

test("no second reading when the second model is busy or its free limit is needed for the new reports: the stories stay as they are", async () => {
  bad = 0;
  proof = () => "busy";
  const start = { ...database(), stories: [...database().stories.slice(0, 60), ...Array.from({ length: 40 }, (_, i) => news(`many${i}`, { src: `feed${i % 10}` }))] };
  const { db, out } = await run(start);
  const written = (x) => x.stories.filter((s) => s.a).length; // (some of them become one story: they are much alike)
  assert.deepEqual([proofs.length, written(db), db.runLog.at(-1).proof], [2, 40, undefined], out);
  assert.match(out, /\[proof\] no second reading of \d+ stories: gemini-3\.1-flash-lite: HTTP 503/);
  assert.match(out, /\[proof\] \d+ stories are not read a second time: the second model failed twice/);
  proof = () => [];
  const full = await run({ ...start, aiUsage: { [googleDay(Date.now())]: { [JUDGE]: { req: 499, tries: 499, stories: 0, in: 0, out: 0, think: 0 } } } });
  assert.deepEqual([proofs, written(full.db)], [[], 40], full.out);
  assert.match(full.out, /\[proof\] \d+ stories are not read a second time: the rest of its free limit is for the same news/);
});

test("Gemini exchanges the texts of two stories: neither is used, and the next run asks about both again", async () => {
  bad = 0;
  const [tax, fraud] = ["सतना नगर निगम संपत्तिकर नहीं चुकाने पर मकानों की कुर्की करेगा", "फतेहाबाद में साइबर ठगी करने वाले तीन आरोपी गिरफ्तार"];
  const text = (h, en) => ({ ...answer(h, now), hi: { h, p: [["क्या हुआ", `${h}।`]], q: QUESTIONS.map(() => h) }, en: { h: en, p: [["What happened", `${en}.`]], q: QUESTIONS.map(() => en) } });
  const [ofTax, ofFraud] = [text("सतना में संपत्तिकर नहीं चुकाने पर मकानों की होगी कुर्की", "Satna to seize homes over unpaid tax"), text("फतेहाबाद में साइबर ठगी के तीन आरोपी गिरफ्तार", "Three caught for cyber fraud in Fatehabad")];
  const stories = (tr) => [...database().stories.slice(0, 60), news("tax", { t: tax, tr }), news("fraud", { t: fraud, src: "feed2", tr }), news("new1")];
  const start = { ...database(), stories: stories(0) };
  [[tax, ofFraud], [fraud, ofTax]].forEach((x) => texts.set(...x));
  const first = await run(start);
  assert.match(first.out, /2 texts are about another story of the request: .*Three caught.* \(tax\)/);
  assert.deepEqual([story(first.db, "tax").s, story(first.db, "fraud").s, story(first.db, "new1").s, first.db.runLog.at(-1).mixed, first.db.runLog.at(-1).wrote], ["new", "new", "ok", 2, 1], first.out);
  [[tax, ofTax], [fraud, ofFraud]].forEach((x) => texts.set(...x));
  const { db, out } = await run();
  assert.deepEqual([headline(db, "tax"), headline(db, "fraud"), db.runLog.at(-1).mixed], [ofTax.hi.h, ofFraud.hi.h, undefined], out);
  // the third time: the two headlines are only much alike for the robot, and the stories are not given up
  [[tax, ofFraud], [fraud, ofTax]].forEach((x) => texts.set(...x));
  const third = await run({ ...start, stories: stories(2) });
  texts.clear();
  assert.deepEqual([story(third.db, "tax").s, story(third.db, "fraud").s], ["ok", "ok"], third.out);
});

test("the editor's corrections: a story with a wrong district moves to the right one", async () => {
  bad = 0;
  const corrections = path.join(tmp, "corrections.json");
  fs.writeFileSync(corrections, JSON.stringify({ list: [{ story: "town", change: { Lucknow: "Barabanki", "लखनऊ": "बाराबंकी" }, date: "3 Jan 2027" }] }));
  const text = { ...answer("लखनऊ में पुल खुला", now - 9 * 3600e3), place: { country: "India", state: "Uttar Pradesh", district: "Lucknow", district_hi: "लखनऊ", tehsil: "", local: "" } };
  const start = { ...database(), stories: [...database().stories.slice(0, 60), news("town", { s: "ok", a: text, loc: { c: "in", s: "up", d: "lucknow" }, sc: "district" })] };
  const { db, out } = await run(start, { CORRECTIONS_FILE: corrections });
  const s = story(db, "town");
  assert.deepEqual([s.a.hi.h, s.a.place.district, s.a.place.district_hi, s.loc], ["बाराबंकी में पुल खुला", "Barabanki", "बाराबंकी", { c: "in", s: "up", d: "barabanki" }], out);
});

test("a politician has the office that the newspapers give, in new stories and in saved ones", async () => {
  bad = 0;
  const start = database();
  const papers = ["Paper", "Daily"];
  const at = (i, more) => ({ p: now - (i + 1) * 3600e3, pub: { en: papers[i % 2], hi: papers[i % 2] }, ...more });
  for (let i = 0; i < 6; i++) start.stories.push(news(`cm${i}`, { s: "fail", ...at(i, { t: `सीएम सम्राट चौधरी ने पटना में योजना ${i} शुरू की` }) }));
  const text = { ...answer("डिप्टी सीएम सम्राट चौधरी पटना गए", now - 9 * 3600e3), en: { h: "Deputy CM Samrat Choudhary visits Patna", q: QUESTIONS.map(() => "Not mentioned") } };
  start.stories.push(news("office", { s: "ok", ...at(2, { t: "सम्राट चौधरी पटना गए" }), a: text }));
  const { db, out } = await run(start);
  assert.deepEqual([story(db, "office").a.en.h, headline(db, "office")], ["CM Samrat Choudhary visits Patna", "सीएम सम्राट चौधरी पटना गए"], out);
  assert.match(out, /offices as the newspapers write them: .*Deputy CM → CM.* \(office\)/);
});

test("Gemini's free limit is used up: the question goes only to the model with its own limit", async () => {
  judge = () => "busy";
  const { db, out } = await run({ ...papers([report("bank1", "mint", 5, "bank", { ...similar, ck: 2 }), report("bank2", "ndtv", 1, "bank", similar)]), aiUsage: leaves(0) });
  assert.deepEqual([...new Set(judged.map(([m]) => m))], ["gemini-3.1-flash-lite"], out);
  assert.equal(story(db, "bank2").ck, undefined);
});

test("a story that is written again, because its Hindi was broken, is compared again", async () => {
  bad = 0;
  judge = () => "same";
  const start = papers([report("bank1", "mint", 5, "bank", { ...similar, ck: 2 }), report("bank2", "ndtv", 3, "bank", { ...similar, ck: 2, bad: 1 })]);
  texts.set("Title of bank2", report("bank2", "ndtv", 3, "bank", similar).a);
  const { db, out } = await run(start);
  assert.deepEqual([asked, judged.length], [[["Title of bank2"]], 2], out);
  assert.deepEqual([story(db, "bank1").pub.en, story(db, "bank2").dup, story(db, "bank1").aka], ["NDTV", "bank1", ["bank2"]]);
});
