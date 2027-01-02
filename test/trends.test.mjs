// "Trending" (Google Trends India): which topics are kept, how they are written, and how they are ordered.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ROOT } from "../scripts/lib/util.mjs";
import { display, isNoNews, mergeTrends, parseTrends, siteTopics, traffic } from "../scripts/lib/trends.mjs";

const item = (title, n, news) => `<item><title>${title}</title><ht:approx_traffic>${n}</ht:approx_traffic><pubDate>Tue, 3 Nov 2026 23:50:00 -0800</pubDate>${news
  .map(([h, u, src]) => `<ht:news_item><ht:news_item_title>${h}</ht:news_item_title><ht:news_item_url>${u}</ht:news_item_url><ht:news_item_source>${src}</ht:news_item_source></ht:news_item>`)
  .join("")}</item>`;
const xml = `<?xml version="1.0" encoding="UTF-8"?><rss xmlns:ht="https://trends.google.com/trending/rss" version="2.0"><channel>
${item("bengal vs maharashtra", "1000+", [["Bengal vs MAH: Bengal vs Maharashtra, Match 60", "https://www.bcci.tv/x?utm_source=rss", "BCCI"]])}
${item("women&apos;s big bash league", "200+", [["Women&apos;s Big Bash League - T20", "https://cricket.example/w", "Cricket World"]])}
${item("వరి", "500+", [["బోరున్నా యాసంగిలో వరి", "https://eenadu.example/a", "Eenadu"]])}
${item("eenadu news", "200+", [["అంతర్జాతీయ నకిలీ కాల్‌సెంటర్‌", "https://eenadu.example/b", "Eenadu"]])}
${item("दिवाली", "20K+", [["दिवाली पर बाज़ार में रौनक", "https://hindi.example/d", "Hindi News"]])}
</channel></rss>`;

test("Google Trends: English and Hindi topics with their news links", () => {
  const t = parseTrends(xml);
  assert.deepEqual(t.map((x) => x.q), ["bengal vs maharashtra", "women's big bash league", "दिवाली"], "Telugu topics, and topics with only Telugu news, are left out");
  assert.equal(t[0].t, "Bengal vs Maharashtra", "written as the news writes it");
  assert.equal(t[1].t, "Women's Big Bash League");
  assert.equal(t[0].n, 1000);
  assert.equal(t[2].n, 20000);
  assert.deepEqual(t[0].news, [{ h: "Bengal vs MAH: Bengal vs Maharashtra, Match 60", u: "https://www.bcci.tv/x", src: "BCCI" }]);
  assert.equal(traffic("2M+"), 2000000);
  assert.equal(display("asteroid", ["Sandia model makes asteroid-deflection simulations faster"]), "Asteroid");
  assert.equal(display("gta vi ps5", ["GTA VI on PS5: release date leaked", "Sony's PS5 price"]), "GTA VI PS5", "word by word when the whole topic isn't in a headline");
});

test("Google Trends: names written properly even when the headlines don't have them", () => {
  assert.equal(display("rajat patidar", ["IND vs PAK: भारत के बाद पाकिस्तान ने भी किया टीम का ऐलान"]), "Rajat Patidar", "every word with a capital letter");
  assert.equal(display("ben vs mah", ["Maharashtra takes the lead against Bengal", "Bengal vs Maharashtra, Ranji Trophy Live"]), "Bengal vs Maharashtra", "short words written in full");
  assert.equal(display("im game", ["From Dulquer Salmaan's 'I'm Game' to more"]), "I'm Game", "the apostrophe the searchers left out");
  assert.equal(display("women's big bash league", ["Last-ball thriller gives Sixers winning start"]), "Women's Big Bash League");
  assert.equal(display("bbl women", ["Women's BBL: Sixers win"]), "BBL Women", "a word as a headline writes it");
  assert.equal(display("8th pay commission news", ["8th Pay Commission: what changes"]), "8th Pay Commission News");
  assert.equal(display("दिवाली", ["दिवाली पर बाज़ार में रौनक"]), "दिवाली");
  const bgmi = ["Krafton unveils BGMI 4.7 update with annual popularity competition", "PUBG MOBILE launches Version 4.7 with the Ancient Beast"];
  assert.equal(display("battlegrounds mobile india", bgmi), "Battlegrounds Mobile India", "a long word in capitals (a brand's styling) is not copied");
  assert.equal(display("bgmi new update", bgmi), "BGMI New Update", "short words in capitals are");
  assert.equal(display("icici bank share price", ["ICICI Bank shares jump 3%"]), "ICICI Bank Share Price");
  assert.equal(display("upi", ["कई बैंकों में सर्वर डाउन"]), "UPI", "a short form that no headline writes");
  assert.equal(display("nse", ["Stock markets closed today"]), "NSE");
  assert.equal(display("ed miliband", ["US strikes against Cuba, Ed Miliband says"]), "Ed Miliband", "as the headline writes it");
  assert.equal(display("ssc ipo and pm kisan", ["pm kisan: money comes on Thursday"]), "SSC IPO and PM Kisan");
  assert.equal(display("up police sir list", ["नई सूची"]), "Up Police Sir List", "not the ones that are a word, too");
});

test("Google Trends: a search for a newspaper, a language or a website is no news", () => {
  const out = ["tamil", "malayalam", "latest news", "bbc news", "आज तक", "cmkamal up gov in portal", "cm kamal.up"]; // (seen from 25 December 2026 to 2 January 2027)
  const more = ["news", "today news", "हिन्दी न्यूज़", "आज की ताज़ा खबर", "aajtak live", "ndtv india", "the hindu", "बीबीसी न्यूज़", "आज की ता\u095Bा खबर", "pm kisan login", "ssc nic in admit card", "www sarkari result", "sarkari result com", "pmkisan gov in", "income tax portal", "ignou.ac.in"]; // (\u095B: ज़ as one letter)
  for (const q of [...out, ...more]) assert.ok(isNoNews(q), q);
  const stay = ["check cm kamal yojana online", "is bank open today", "government of punjab, india", "उत्तर प्रदेश", "किसान", "tamil nadu election", "share market news today", "english premier league", "hindustan zinc share", "telecom tariff hike", "dr.reddy's share price", "gst on ac in india", "no. 1 bank", "commonwealth games", "minton", "amint"];
  for (const q of stay) assert.ok(!isNoNews(q), q);
  const now = Date.parse("2026-11-04T12:00:00Z");
  const topic = (q) => ({ q, t: q, n: 500, p: now - 3600e3, news: [], g: ["politics"] });
  assert.deepEqual(mergeTrends([topic("tamil"), topic("धान")], [topic("latest news"), topic("upi")], now).map((x) => x.q), ["धान", "upi"], "the saved ones go, too");
});

test("Google Trends: topics of the last 8 hours, the most searched first", () => {
  const now = Date.parse("2026-11-04T12:00:00Z");
  const old = [
    { q: "rain delay", t: "Rain delay", n: 200, p: now - 9 * 3600e3, news: [] },
    { q: "asteroid", t: "Asteroid", n: 500, p: now - 2 * 3600e3, news: [{ h: "old" }] },
  ];
  const fresh = [
    { q: "asteroid", t: "Asteroid", n: 200, p: now - 600e3, news: [{ h: "new" }] },
    { q: "suspended", t: "Suspended", n: 1000, p: now - 600e3, news: [] },
  ];
  const m = mergeTrends(old, fresh, now);
  assert.deepEqual(m.map((x) => x.q), ["suspended", "asteroid"], "older than 8 hours: gone");
  assert.equal(m[1].n, 500, "a topic keeps its highest count");
  assert.equal(m[1].news[0].h, "new", "and its newest news links");
});

test("Google Trends: a topic keeps the groups Gemini sorted it into", () => {
  const now = Date.parse("2026-11-04T12:00:00Z");
  const m = mergeTrends([{ q: "sensex live", t: "Sensex live", n: 500, p: now - 3600e3, g: ["stock-market"], news: [] }], [{ q: "sensex live", t: "Sensex live", n: 900, p: now - 600e3, news: [] }], now);
  assert.deepEqual(m[0].g, ["stock-market"]);
  assert.equal(m[0].n, 900);
});

test("Trending on the website: the time of a news link, our own story instead of it, and only topics with 3 stories of ours", () => {
  const hour = 3600e3;
  const p = Date.parse("2026-12-30T07:39:27Z");
  const reports = [
    { id: "pf", s: "ok", u: "https://www.aajtak.in/pf-rule", p },
    { id: "sim", s: "ok", u: "https://paper.example/sim", p: p + hour, also: [{ u: "https://www.thehindu.com/sim-binding", p: p - 9 * hour }] },
    { id: "gone", s: "dup", dup: "sim", u: "https://other.example/sim-rules", p: p - 2 * hour },
    { id: "x1", s: "new", dup: "former", u: "https://paper.example/x1", p }, // (a story of its own again)
    // (the same pages as Google's links: see below)
    { id: "bbc1", s: "skip", u: "https://www.bbc.com/hindi/articles/cvj66ze275wzo?at_medium=RSS&at_campaign=rss", p: p - 5 * hour },
    { id: "bbc2", s: "skip", u: "https://www.bbc.co.uk/news/articles/c6dj1vp210eeo?at_medium=RSS&at_campaign=rss", p: p - 5 * hour },
    { id: "aljazeera", s: "skip", u: "https://www.aljazeera.com/news/2026/12/26/kyiv-power-plant?traffic_source=rss", p: p - 5 * hour },
    { id: "dw", s: "skip", u: "https://www.dw.com/en/india-news/live-80296675?maca=en-rss-en-asia-5133-rdf", p: p - 5 * hour },
    { id: "bad", s: "ok", u: "https://paper.example/bad", p }, // (nobody can read its Hindi: it is only in the English files)
  ];
  const story = (i, h) => ({ i, t: p / 1000, h, k: 1, s: "words for the search" });
  const words = ["pf", "sim", "x1", "x2"].map((i) => story(i, `EPFO ${i}`));
  const stories = { hi: [...words, story("y1", "UPI one"), story("y2", "UPI two")], en: [...words, story("bad", "Bank news"), story("y1", "UPI one")] };
  const link = (u) => ({ h: "Headline", u, src: "Paper" });
  const topic = (q, ...us) => ({ q, t: "", n: 500, p, g: ["money"], news: us.map(link) });
  const [epfo, ...none] = siteTopics([topic("epfo", "https://www.aajtak.in/pf-rule", "https://www.thehindu.com/sim-binding", "https://news.example/new"), topic("aot", "https://news.example/game")], reports, stories);
  assert.deepEqual(none, [], "a topic without any story of ours is left out");
  const ours = (i) => ({ i, t: p / 1000, h: `EPFO ${i}`, k: 1 });
  assert.deepEqual(epfo, {
    q: "epfo", t: "EPFO", n: 500,
    news: [
      { ...link("https://www.aajtak.in/pf-rule"), t: p / 1000, our: { hi: ours("pf"), en: ours("pf") } },
      { ...link("https://www.thehindu.com/sim-binding"), t: (p - 9 * hour) / 1000, our: { hi: ours("sim"), en: ours("sim") } }, // (another newspaper of the same news)
      link("https://news.example/new"), // (the robot doesn't know it)
    ],
  });
  const newsOf = (u) => siteTopics([topic("epfo", u)], reports, stories)[0].news[0];
  assert.equal(newsOf("https://other.example/sim-rules").our.en.i, "sim", "a report that has become a part of our story");
  assert.equal(newsOf("https://paper.example/x1").our.en.i, "x1");
  for (const u of ["https://www.bbc.com/hindi/articles/cvj66ze275wzo", "https://www.bbc.com/news/articles/c6dj1vp210eeo", "https://www.aljazeera.com/news/2026/12/26/kyiv-power-plant", "https://www.dw.com/en/india-news/live-80296675"])
    assert.deepEqual(newsOf(u), { ...link(u), t: p / 1000 - 5 * 3600 }, "read by the robot, but not on our site");
  assert.deepEqual(Object.keys(newsOf("https://paper.example/bad").our), ["en"]);
  // UPI: 2 stories in Hindi, 1 in English. The story of a link counts, although the words don't find it
  assert.equal(siteTopics([topic("upi", "https://www.aajtak.in/pf-rule")], reports, stories).length, 0, "3 in Hindi, 2 in English");
  assert.equal(siteTopics([topic("upi", "https://www.aajtak.in/pf-rule", "https://paper.example/sim")], reports, stories).length, 1);
});

test("a news feed without a Hindi name (or with no name) in config/sources.json stops neither the robot nor the website", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsn-names-"));
  for (const d of ["scripts", "config", "src"]) fs.cpSync(path.join(ROOT, d), path.join(tmp, d), { recursive: true });
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(tmp, "node_modules"));
  const file = path.join(tmp, "config/sources.json");
  const { feeds } = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ feeds: [...feeds, { id: "a", url: "https://news.example.com/a", source: { en: "New Paper" } }, { id: "b", url: "https://news.example.com/b" }] }));
  const out = execFileSync(process.execPath, ["-e", 'import("./scripts/lib/trends.mjs").then((t) => console.log(t.isNoNews("new paper"), t.isNoNews("budget")))'], { cwd: tmp, encoding: "utf8" });
  fs.rmSync(tmp, { recursive: true, force: true });
  assert.equal(out.trim(), "true false");
});
