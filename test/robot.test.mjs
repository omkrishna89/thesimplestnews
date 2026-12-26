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
import { ROOT } from "../scripts/lib/util.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsn-robot-"));
const file = path.join(tmp, "db.json.gz");
let bad = 0; // how many of the next answers have broken Hindi (or a list: [true, false, …])
let asked = []; // the headlines of each request for stories
let cloud = []; // … and of each request to Cloudflare's AI, which is not there
const headlines = (prompt) => [...prompt.matchAll(/^Title: (.*)$/gm)].map((m) => m[1]);
const GOOD = "गांव के लोगों ने तालाब बचाने की मांग की";
const BROKEN = ["रहल गांधी पर बरसे रहात कादरी, टिप्णी की आलोचन", "मगध विश्वविद्यलय में शिक्शकों की कर्कशला", "सङृन डरलत ने सतनी की तीन वशूली संचलकों"]; // (real ones)
const PAGES = { "/new1": "खबर new1", "/new4": "भोमसिह ने तालाब बचाया" }; // the articles that can be read; each repeats its headline
const server = http.createServer((q, r) => {
  if (q.method === "GET") return PAGES[q.url] ? r.end(`<html><body><article><h1>${PAGES[q.url]}</h1><p>${PAGES[q.url]}। ${`${GOOD}। `.repeat(8)}</p></article></body></html>`) : r.writeHead(404).end();
  let s = "";
  q.on("data", (d) => (s += d));
  q.on("end", () => {
    if (!q.url.includes(":generateContent")) {
      if (s.includes("Now the real stories.")) cloud.push(headlines(JSON.parse(s).prompt.split("Now the real stories.").at(-1)));
      return r.writeHead(503).end();
    }
    const titles = headlines(JSON.parse(s).contents[0].parts[0].text);
    asked.push(titles);
    const broken = Array.isArray(bad) ? bad.shift() : bad-- > 0;
    const side = (h, text, label) => ({ h, points: [{ label, text }], ...Object.fromEntries(QUESTIONS.map((k, i) => [k, i ? "" : text])) });
    const hindi = (i) => (broken ? BROKEN[i % 3] : /भोमसिह/.test(titles[i]) ? "भोमसिंह ने तालाब बचाने की मांग की" : /राजस्थान/.test(titles[i]) ? "राजास्थान में लोगों की मांग" : /30 लाख/.test(titles[i]) ? `${GOOD}, 30 लाख लोग आए` : GOOD);
    const stories = titles.map((t, i) => /क्रिकेट/.test(t) ? { n: i + 1, groups: ["other"], hi: side("", "", ""), en: side("", "", "") } : ({
      n: i + 1, groups: [/मेला/.test(t) ? "other" : "politics"], hi: side(hindi(i), `${hindi(i)} (${t})`, "क्या हुआ"), en: side(`Pond news ${i}`, /30 लाख/.test(t) ? "Villagers want to save the pond, 30 million people came." : "Villagers want to save the pond.", "What happened"),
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
  [asked, cloud] = [[], []];
  const base = address();
  const env = { ...process.env, MOCK_AI: "", RUN_EVENT: "", GEMINI_BATCH: "", GEMINI_PER_RUN: "", GEMINI_SORT_BATCH: "", DATA_DIR: tmp, OLD_DIR: path.join(tmp, "old"), GEMINI_API_KEY: "test-key", GEMINI_BASE: base, GEMINI_PAUSE_MS: "350", REWRITE_URL: `${base}/worker`, HTTPS_PROXY: "", HTTP_PROXY: "", ...more };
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
    news("sum", { s: "ok", t: "तालाब के लिए 5 करोड़", a: { ...answer("तालाब के लिए 5 करोड़", now - 8 * 3600e3), en: { h: "₹5 million for the pond", q: [] } } }),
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
const leaves = (requests) => ({ [googleDay(now)]: { "gemini-flash-lite-latest": { req: 500 - requests * Math.ceil(msToReset(now) / 1800e3) } } });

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
