// Builds the whole website from a tiny news database and checks the important pages.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { test } from "node:test";

test("the website builds and has the key pages", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsn-"));
  const now = Date.now();
  // a story from before 25 December 2026: 9 answers; the 5th is "where" (Gemini's own short answer: the website completes it)
  const nine = (p, where) => Array.from({ length: 9 }, (_, i) => (i === 4 && where ? where : `${p} ${i}`));
  const story = (id, extra) => ({ id, u: `https://news.example/${id}`, src: "f", pub: { en: "Amar Ujala", hi: "अमर उजाला" }, l: "hi", t: `Title ${id}`, img: "", p: now - 3600e3, f: now, lv: "district", st: "up", d: "barabanki", pr: 4, s: "new", tr: 0, loc: { c: "in", s: "up", d: "barabanki" }, sc: "district", ...extra });
  const db = {
    v: 1, seen: {}, feeds: {}, names: { "up/barabanki": "बाराबंकी" }, metals: null,
    trends: null,
    stories: [
      story("aaa111", { s: "ok", a: { hi: { h: "हिंदी शीर्षक", q: nine("जवाब", "जैदपुर") }, en: { h: "English headline", q: nine("answer", "Zaidpur") }, g: ["politics"], imp: 8, scope: "country", place: { country: "India", state: "Uttar Pradesh", district: "Barabanki", local: "Zaidpur", local_hi: "जैदपुर" }, at: now - 60e3 }, loc: { c: "in", s: "up", d: "barabanki", l: "zaidpur" }, sc: "country" }),
      story("bbb222", { sg: ["business"] }), // Gemini sorted its headline into Business
      story("ccc333", { t: "सेंसेक्स 500 अंक चढ़ा, निफ्टी भी उछला" }), // not sorted yet, but clear words: Stock Market
      story("ddd444", { t: "रिलायंस के शेयर 3% चढ़े, टीसीएस में गिरावट", sg: ["stock-market"] }),
      // left out: sorted as "other", found "other" by the writer, and not sorted yet without clear words
      story("eee555", { t: "कोहली का शतक, भारत जीता", s: "skip", sg: [] }),
      story("iii999", { s: "ok", a: { hi: { h: "हटाई गई खबर", q: nine("x") }, en: { h: "Removed story", q: nine("x") }, g: ["politics"], imp: 9, scope: "country", place: {}, at: now - 60e3 }, sc: "country" }), // removed by the editor
      story("fff666", { s: "skip", a: { hi: { h: "क्रिकेट", q: nine("x") }, en: { h: "Cricket match", q: nine("x") }, g: [], imp: 5, scope: "country", place: {}, at: now - 60e3 } }),
      story("ggg777"),
      // the new format: 3-4 sentences (with labels that readers don't see), and answers to 15 questions
      story("jjj000", {
        s: "ok", p: now - 3600e3 - 1, st: "", d: "", sc: "world", loc: { c: "world" }, // (a moment before the first one, so on the same day)
        a: {
          hi: { h: "नई पार्टी बनी", p: [["क्या हुआ", "पेरिस में **नई पार्टी (NP)** बनी।"], ["आगे क्या", "मार्च में **पहला चुनाव** होगा।"]], q: [...nine("जवाब", "पेरिस"), "40 लोग", "जानकारी नहीं", "जानकारी नहीं", "जानकारी नहीं", "जानकारी नहीं", "जानकारी नहीं"] },
          en: { h: "New party starts", p: [["What happened", "A **New Party (NP)** started in Paris."], ["What Wipro does next", "Its **first election** is in March, paid by Infosys."]], q: [...nine("answer", "Paris"), "40 people", "Not mentioned", "Not mentioned", "Not mentioned", "Not mentioned", "Not mentioned"] },
          g: ["politics"], imp: 7, scope: "world", place: { country: "France", local: "Paris", local_hi: "पेरिस", country_hi: "फ़्रांस" }, at: now - 30 * 60e3,
        },
      }),
      story("hhh888", { t: "UPI से 2 लाख की ठगी", sg: ["scams", "money"] }), // scam news: only in Scams & Fraud
    ],
  };
  fs.mkdirSync(path.join(tmp, "data"));
  fs.writeFileSync(path.join(tmp, "data", "db.json.gz"), zlib.gzipSync(JSON.stringify(db)));
  const out = path.join(tmp, "site");
  const indexNowOut = path.join(tmp, "indexnow.json");
  const corrections = path.join(tmp, "corrections.json");
  fs.writeFileSync(corrections, JSON.stringify({ list: [{ story: "https://thesimplestnews.com/story/iii999/", remove: true }, { story: "aaa111", note_en: "The district was wrong.", note_hi: "ज़िला गलत था।", date: "17 Nov 2026" }] }));
  execFileSync(process.execPath, ["scripts/build.mjs"], { env: { ...process.env, DATA_DIR: path.join(tmp, "data"), OUT_DIR: out, OLD_DIR: path.join(tmp, "old"), OLD_CACHE: path.join(tmp, "cache"), PATH_PREFIX: "/thesimplestnews", SITE_URL: "https://omkrishna89.github.io", INDEXNOW_OUT: indexNowOut, CORRECTIONS_FILE: corrections }, stdio: "pipe" });
  const read = (p) => fs.readFileSync(path.join(out, p), "utf8");
  const home = read("index.html");
  assert.match(home, /English headline/);
  assert.match(home, /href="\/thesimplestnews\/story\/aaa111\/"/, "links carry the GitHub Pages path");
  assert.match(home, /<link rel="canonical" href="https:\/\/omkrishna89.github.io\/thesimplestnews\/">/);
  for (const p of ["politics/index.html", "politics/world/index.html", "politics/district/index.html", "story/aaa111/index.html", "place/up/barabanki/index.html", "privacy/index.html", "about/index.html", "contact/index.html", "terms/index.html", "disclaimer/index.html", "404.html", "robots.txt", "sitemap.xml", "news-sitemap.xml", "data/index.json", "data/districts.json", "manifest.webmanifest"]) {
    assert.ok(fs.existsSync(path.join(out, p)), `${p} exists`);
  }
  const storyPage = read("story/aaa111/index.html");
  assert.match(storyPage, /answer 0/);
  assert.match(storyPage, /"@type":"NewsArticle"/);
  // "Where?" is the complete location, in both languages (the district's Hindi name was learned from an earlier story)
  assert.match(storyPage, /<dd>Zaidpur \(district Barabanki\), Uttar Pradesh, India<\/dd>/);
  assert.match(storyPage, /<dd>जैदपुर \(ज़िला बाराबंकी\), उत्तर प्रदेश, भारत<\/dd>/);
  assert.equal((storyPage.match(/<dt>/g) || []).length, 18, "9 questions in each language");
  // the new format on the story's page: the paragraph and all 15 questions, in both languages
  const newPage = read("story/jjj000/index.html");
  assert.match(newPage, /<div class="st__ans l-en" lang="en"><p class="sum">A <b>New Party \(NP\)<\/b> started in Paris\. Its <b>first election<\/b> is in March, paid by Infosys\.<\/p><dl class="qa">/);
  assert.match(newPage, /<div class="st__ans l-hi" lang="hi"><p class="sum">पेरिस में <b>नई पार्टी \(NP\)<\/b> बनी। /);
  assert.equal((newPage.match(/<dt>/g) || []).length, 30, "15 questions in each language");
  assert.match(newPage, /<dt>How many\?<\/dt><dd>40 people<\/dd>/);
  assert.equal((newPage.match(/<dd>Not mentioned<\/dd>/g) || []).length, 5);
  assert.match(newPage, /<dd>Paris, France<\/dd>/);
  assert.match(newPage, /"description":"A New Party \(NP\) started in Paris\."/, "search engines get the first sentence…");
  assert.match(newPage, /<meta name="description" content="पेरिस में नई पार्टी \(NP\) बनी। A New Party \(NP\) started in Paris\.">/);
  assert.doesNotMatch(newPage, /\*\*/, "…without the marks for bold");
  assert.match(read("politics/district/index.html"), /noindex/, "personal tabs are not for Google");
  // only the site's 15 groups: no pages, buttons or sitemap entries for the others, and no Local button
  for (const p of ["cricket/index.html", "movies/index.html", "local/index.html", "story/fff666/index.html", "politics/local/index.html", "all/tehsil/index.html"]) assert.ok(!fs.existsSync(path.join(out, p)), `${p} is gone`);
  // the area tabs: District · State · Country · World (World = all news, India's too)
  assert.match(home, /data-tab="district"[\s\S]*data-tab="state"[\s\S]*data-tab="country"[\s\S]*data-tab="world"/);
  assert.doesNotMatch(home, /data-tab="(local|tehsil)"/);
  assert.match(home, /data-g="scams"[\s\S]*data-g="startup"/, "Scams & Fraud right after Home");
  assert.match(home, /data-g="politics"/);
  assert.doesNotMatch(home, /data-g="(cricket|movies|local|good-news|crime)"/);
  assert.doesNotMatch(read("sitemap.xml"), /\/cricket\/|\/local\//);
  const idx = JSON.parse(read("data/index.json"));
  assert.ok(idx.days["d/up/barabanki"].length >= 1);
  const day = idx.days["d/up/barabanki"][0];
  const hi = JSON.parse(read(`data/hi/d/up/barabanki/${day}.json`));
  const en = JSON.parse(read(`data/en/d/up/barabanki/${day}.json`));
  assert.deepEqual(hi.map((s) => s.i).sort(), ["aaa111", "bbb222", "ccc333", "ddd444", "hhh888"], "Hindi list: the stories in the site's groups");
  assert.equal(en.length, 1, "English list: only the summarized one (the others are Hindi stories without their summary yet)");
  assert.deepEqual(idx.n.hi["d/up/barabanki"], [5], "story counts per day, for 'See N stories in …'");
  // the small place under a headline; for news from abroad the country, in the reader's language
  const small = (l, id) => JSON.parse(read(`data/${l}/world/all/${day}.json`)).find((s) => s.i === id).pn;
  assert.deepEqual([small("en", "aaa111"), small("hi", "aaa111"), small("en", "jjj000"), small("hi", "jjj000")], ["Zaidpur, Barabanki", "जैदपुर, बाराबंकी", "France", "फ्रांस"]);
  // the Stocks box: one file per company, found from any group
  assert.deepEqual(JSON.parse(read("data/hi/stock/reliance.json")).map((s) => s.i), ["ddd444"]);
  assert.deepEqual(JSON.parse(read("data/hi/stock/tcs.json")).map((s) => s.i), ["ddd444"]);
  // the lists carry what a list shows; a story's paragraph and answers are on its own page (k = it has one)
  const oldPages = Date.now() < Date.parse("2027-01-03T00:00:00+05:30"); // (until then for pages opened before 25 December 2026)
  for (const l of ["hi", "en"]) {
    for (const f of [`${l}/world/all`, `${l}/in/politics`, `${l}/d/up/barabanki`, `${l}/search`]) {
      for (const s of JSON.parse(read(`data/${f}/${day}.json`))) {
        assert.ok(!("b" in s), `no paragraph in ${f}`);
        assert.equal(s.q?.length, oldPages && s.k && !f.endsWith("/search") ? 9 : undefined, `no answers in ${f}`);
        assert.equal(s.k, ["aaa111", "jjj000"].includes(s.i) ? 1 : undefined, `${s.i} in ${f}`);
      }
    }
  }
  assert.equal(idx.stocks.hi.RELIANCE, 1);
  assert.deepEqual([idx.stocks.en.INFY, idx.stocks.en.WIPRO], [1, undefined], "a company in a story's sentence counts, one in a hidden label does not");
  assert.equal(idx.stocks.en.RELIANCE, undefined, "a Hindi story without its summary yet is not in the English files");
  assert.ok(idx.days.search.length >= 1 && Array.isArray(idx.old), "the days of news the site has");
  // search: every story of the day in a small form; a written story carries "k" and the other language's words
  assert.ok(idx.days.search.includes(day));
  const sHi = JSON.parse(read(`data/hi/search/${day}.json`));
  assert.deepEqual(sHi.map((s) => s.i).sort(), ["aaa111", "bbb222", "ccc333", "ddd444", "hhh888", "jjj000"]);
  assert.match(sHi.find((s) => s.i === "jjj000").s, /New Party \(NP\).*first election/, "the names in bold are found too, in both languages");
  const written = sHi.find((s) => s.i === "aaa111");
  assert.equal(written.k, 1);
  assert.equal(written.q, undefined, "no answers in the search file (they load when a result is opened)");
  assert.match(written.s, /English headline/, "an English search also finds the Hindi version");
  assert.deepEqual(JSON.parse(read(`data/en/search/${day}.json`)).map((s) => s.i), ["aaa111", "jjj000"], "English: only stories that have English");
  assert.ok(idx.days["s-up/stock-market"], "a headline with सेंसेक्स puts the story into Stock Market before the AI has written it");
  assert.deepEqual(JSON.parse(read(`data/hi/s-up/stock-market/${day}.json`)).map((s) => s.i).sort(), ["ccc333", "ddd444"], "by clear words (ccc333) or Gemini's sorting (ddd444)");
  assert.ok(JSON.parse(read("data/stocks.json")).some((s) => s.s === "RELIANCE"), "names for the Stocks box");
  // IndexNow: the key file, and the story written in this run listed for the search engines
  const site = JSON.parse(fs.readFileSync(new URL("../config/site.json", import.meta.url)));
  assert.equal(read(`${site.indexNow.key}.txt`), site.indexNow.key);
  const indexNow = JSON.parse(fs.readFileSync(indexNowOut, "utf8"));
  assert.equal(indexNow.host, "omkrishna89.github.io");
  assert.deepEqual(indexNow.urlList, ["https://omkrishna89.github.io/thesimplestnews/story/aaa111/", "https://omkrishna89.github.io/thesimplestnews/story/jjj000/"]);
  assert.equal(indexNow.keyLocation, `https://omkrishna89.github.io/thesimplestnews/${site.indexNow.key}.txt`);
  if (!site.analytics?.ga4) assert.doesNotMatch(home, /googletagmanager/, "no Google Analytics without a Measurement ID");
  if (site.adsense?.client) {
    assert.equal(read("ads.txt"), `google.com, ${site.adsense.client.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n`, "ads.txt with the publisher ID");
    assert.match(home, new RegExp(`adsbygoogle\\.js\\?client=${site.adsense.client}`), "the AdSense code on every page");
  } else assert.ok(!fs.existsSync(path.join(out, "ads.txt")), "no ads.txt before AdSense is set up");
  // the editor, the Editorial Policy, and Google's news markup
  const editorial = read("editorial-policy/index.html");
  assert.match(editorial, /Editorial Policy/);
  assert.match(editorial, /संपादकीय नीति/);
  if (site.editor?.name) {
    for (const p of ["about/index.html", "contact/index.html", "editorial-policy/index.html"]) assert.ok(read(p).includes(site.editor.name), `${p} names the editor`);
  }
  assert.match(home, /href="\/thesimplestnews\/editorial-policy\/"/, "the footer links the Editorial Policy");
  assert.match(storyPage, /"author":\{"@type":"Organization","name":"The Simplest News Desk"/);
  assert.match(storyPage, /"publishingPrinciples":"https:\/\/omkrishna89\.github\.io\/thesimplestnews\/editorial-policy\/"/);
  // corrections (config/corrections.json): a removed story is gone everywhere; a correction note shows on the story
  assert.ok(!fs.existsSync(path.join(out, "story/iii999/index.html")), "a removed story has no page");
  assert.ok(!read("sitemap.xml").includes("iii999"), "…and is not in the sitemap");
  assert.match(storyPage, /<p class="st__fix l-en" lang="en"><b>Correction \(17 Nov 2026\):<\/b> The district was wrong\.<\/p>/);
  assert.match(storyPage, /<p class="st__fix l-hi" lang="hi"><b>सुधार \(17 Nov 2026\):<\/b> ज़िला गलत था।<\/p>/);
  assert.match(storyPage, /"correction":"17 Nov 2026: The district was wrong\."/);
  assert.deepEqual(JSON.parse(read(`data/hi/s-up/business/${day}.json`)).map((s) => s.i), ["bbb222"], "sorted by Gemini into Business");
  assert.deepEqual(JSON.parse(read(`data/hi/s-up/scams/${day}.json`)).map((s) => s.i), ["hhh888"], "scam news is in Scams & Fraud…");
  assert.ok(!fs.existsSync(path.join(out, `data/hi/s-up/money/${day}.json`)), "…and only there");
  for (const p of ["jobs/index.html", "gold-silver/index.html", "auto/index.html", "health/index.html", "education/index.html"]) assert.ok(!fs.existsSync(path.join(out, p)), `${p} is gone`);
  assert.deepEqual(JSON.parse(read(`data/hi/world/all/${day}.json`)).map((s) => s.i), ["aaa111", "jjj000"], "World holds India's news too");
  // Home, the groups and story pages have nothing but the (empty) ad spot on the right
  for (const page of ["index.html", "all/world/index.html", "business/index.html", "story/aaa111/index.html"]) {
    const html = read(page);
    assert.doesNotMatch(html, /class="vids|class="panel metals/, `no trailers or gold box on ${page}`);
    assert.match(html, /<aside class="side"><div class="ad ad--empty ad--side" data-ad="side" hidden><\/div><\/aside>/, `only the ad spot on the right of ${page}`);
  }
  assert.doesNotMatch(home, /data-trends/, "no Trending row without topics");
  // app.js loads its other files with their versions, so a phone never mixes new and old files
  const app = read("assets/js/app.js");
  assert.match(app, /from "\.\/search\.js\?v=[0-9a-f]{10}"/);
  assert.match(app, /from "\.\/panel\.js\?v=[0-9a-f]{10}"/);
  const ui = /from "\.\/ui\.js\?v=[0-9a-f]{10}"/;
  assert.match(app, ui);
  assert.equal(ui.exec(read("assets/js/panel.js"))[0], ui.exec(app)[0], "the same address in all of them, so ui.js is loaded once");
  assert.match(app, /import\("\.\/place\.js\?v=[0-9a-f]{10}"/, "loaded only when it is needed");
  assert.equal(ui.exec(read("assets/js/place.js"))[0], ui.exec(app)[0]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("Trending on Home: only topics that find our stories, and our own story for a news link that belongs to it", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsn-"));
  const now = Date.now();
  const ago = (hours) => now - hours * 3600e3;
  const side = (h) => ({ h, q: Array.from({ length: 15 }, () => h) });
  const story = (id, hours, more) => ({ id, u: `https://news.example/${id}`, src: "f", pub: { en: "Mint", hi: "मिंट" }, l: "en", t: `Title ${id}`, img: "", p: ago(hours), f: now, lv: "country", pr: 4, s: "ok", tr: 0, loc: { c: "in" }, sc: "country", a: { hi: side(`कॉकरोच जनता पार्टी ${id}`), en: side(`Cockroach Janta Party ${id}`), g: ["politics"], imp: 5, scope: "country", place: { country: "India" }, at: now }, ...more });
  const stories = [story("aaa", 1), story("bbb", 30, { also: [{ u: "https://hindu.example/cjp", pub: { en: "The Hindu", hi: "द हिंदू" }, p: ago(40) }] }), story("ccc", 60), story("ddd", 50, { s: "skip", a: undefined })];
  const topic = (q, more) => ({ q, t: q, n: 5000, p: ago(1), g: ["politics"], news: [{ h: `News about ${q}`, u: "https://news.example/new", src: "The Wire" }], ...more });
  const links = [{ h: "CJP backs rally", u: "https://hindu.example/cjp", src: "The Hindu" }, { h: "Title ddd", u: "https://news.example/ddd", src: "Mint" }, { h: "CJP today", u: "https://wire.example/1", src: "The Wire" }];
  const list = [
    topic("cockroach janta party", { news: links }),
    topic("aot"), // (a game: none of our stories is about it)
    topic("janta party", { p: ago(20) }), // (too old)
    topic("cockroach party", { g: [] }), // (Gemini: none of the site's groups)
    topic("cockroach janta", { g: undefined }), // (not sorted yet)
  ];
  fs.mkdirSync(path.join(tmp, "data"));
  fs.writeFileSync(path.join(tmp, "data", "db.json.gz"), zlib.gzipSync(JSON.stringify({ v: 1, seen: {}, feeds: {}, names: {}, metals: null, trends: { at: now, list }, stories })));
  const out = path.join(tmp, "site");
  execFileSync(process.execPath, ["scripts/build.mjs"], { env: { ...process.env, DATA_DIR: path.join(tmp, "data"), OUT_DIR: out, OLD_DIR: path.join(tmp, "old"), OLD_CACHE: path.join(tmp, "cache"), PATH_PREFIX: "/thesimplestnews", SITE_URL: "https://omkrishna89.github.io", INDEXNOW_OUT: path.join(tmp, "i.json") }, stdio: "pipe" });
  const read = (p) => fs.readFileSync(path.join(out, p), "utf8");
  const home = read("index.html");
  // a tap searches our news
  assert.deepEqual([...home.matchAll(/data-trend="([^"]+)"/g)].map((m) => m[1]), ["cockroach janta party"], "of the last 12 hours, sorted by Gemini into the site's groups, with stories of ours");
  assert.match(home, /href="\/thesimplestnews\/\?q=cockroach%20janta%20party"/);
  assert.doesNotMatch(read("business/index.html"), /data-trends/, "only on Home");
  // … and shows the topic's news links
  const [{ q, t, n, news }, ...more] = JSON.parse(read("data/trends.json"));
  assert.deepEqual([q, t, n, more], ["cockroach janta party", "Cockroach Janta Party", 5000, []]);
  const seconds = (hours) => Math.round(ago(hours) / 1000);
  assert.deepEqual(news.map(({ our, ...link }) => link), [{ ...links[0], t: seconds(40) }, { ...links[1], t: seconds(50) }, links[2]], "with its time, if the robot knows the link");
  const { days } = JSON.parse(read("data/index.json"));
  for (const l of ["hi", "en"]) {
    const { s, ...inSearch } = days.search.flatMap((d) => JSON.parse(read(`data/${l}/search/${d}.json`))).find((it) => it.i === "bbb");
    assert.deepEqual(news[0].our[l], inSearch, "the story as the search shows it, without the words to search in");
  }
  assert.deepEqual(news.slice(1).map((x) => x.our), [undefined, undefined]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("the stories a page shows first are also in the files it loads while the reader scrolls", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsn-"));
  const now = Date.now();
  // more written stories on one day than a list keeps (the 150 most important ones): the newest are the least important
  const noon = Date.parse(`${new Date(now - 86400e3 + 5.5 * 3600e3).toISOString().slice(0, 10)}T12:00:00+05:30`);
  const stories = Array.from({ length: 200 }, (_, i) => {
    const id = `${i.toString(16).padStart(2, "0")}${String(i).padStart(10, "0")}`;
    const side = (h) => ({ h: `${h} ${i}`, q: Array.from({ length: 9 }, () => `${h} ${i}`) });
    return { id, u: `https://news.example/${id}`, src: "f", pub: { en: "PTI", hi: "पीटीआई" }, l: "en", t: `Title ${i}`, img: "", p: noon - i * 60e3, f: noon, lv: "country", pr: 4, s: "ok", tr: 0, loc: { c: "in" }, sc: "country", a: { hi: side("खबर"), en: side("News"), g: ["politics"], imp: i < 40 ? 1 + (i % 2) : 5, scope: "country", place: { country: "India" }, at: noon } };
  });
  fs.mkdirSync(path.join(tmp, "data"));
  fs.writeFileSync(path.join(tmp, "data", "db.json.gz"), zlib.gzipSync(JSON.stringify({ v: 1, seen: {}, feeds: {}, names: {}, metals: null, trends: null, stories })));
  const out = path.join(tmp, "site");
  execFileSync(process.execPath, ["scripts/build.mjs"], { env: { ...process.env, DATA_DIR: path.join(tmp, "data"), OUT_DIR: out, OLD_DIR: path.join(tmp, "old"), OLD_CACHE: path.join(tmp, "cache"), PATH_PREFIX: "", SITE_URL: "https://thesimplestnews.com", INDEXNOW_OUT: path.join(tmp, "i.json") }, stdio: "pipe" });
  const read = (p) => fs.readFileSync(path.join(out, p), "utf8");
  const idx = JSON.parse(read("data/index.json"));
  for (const [page, key, most] of [["index.html", "in/all", 150], ["politics/index.html", "in/politics", 200], ["all/world/index.html", "world/all", 200]]) {
    const later = new Set(idx.days[key].flatMap((d) => JSON.parse(read(`data/en/${key}/${d}.json`))).map((s) => s.i));
    const shown = new Set([...read(page).matchAll(/<article class="it" data-id="(\w+)"/g)].map((m) => m[1]));
    assert.equal(later.size, most, key);
    assert.ok(shown.size >= 30, `${page} shows stories`);
    assert.deepEqual([...shown].filter((i) => !later.has(i)), [], `${page}: none disappears when the list grows`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("the same news from several newspapers is one story: in all their places, with all links, and former addresses lead to it", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsn-"));
  const now = Date.now();
  const noon = Date.parse(`${new Date(now - 86400e3 + 5.5 * 3600e3).toISOString().slice(0, 10)}T12:00:00+05:30`);
  const PAPERS = { mint: { en: "Mint", hi: "मिंट" }, ndtv: { en: "NDTV", hi: "एनडीटीवी" }, tv9: { en: "TV9 Bharatvarsh", hi: "टीवी9 भारतवर्ष" } };
  const answers = (l, more = {}) => Array.from({ length: 15 }, (_, i) => more[i] || (i < 2 ? `${l === "hi" ? "जवाब" : "answer"} ${i}` : l === "hi" ? "जानकारी नहीं" : "Not mentioned"));
  const story = (id, more) => ({
    id, u: `https://mint.example/${id}`, src: "f", pub: PAPERS.mint, l: "en", t: `Title ${id}`, img: "", p: noon, f: noon, lv: "country", pr: 5, s: "ok", tr: 1, loc: { c: "in" }, sc: "country", ck: 1,
    a: { hi: { h: `खबर ${id}`, p: [["", `पहला **वाक्य** ${id}।`]], q: answers("hi") }, en: { h: `News ${id}`, p: [["", `First **sentence** ${id}.`]], q: answers("en") }, g: ["business"], imp: 5, scope: "country", place: { country: "India" }, at: noon + 60e3 },
    ...more,
  });
  const report = (paper, hours, more) => ({ u: `https://${paper}.example/${hours}`, pub: PAPERS[paper], p: noon - hours * 3600e3, h: { hi: `${PAPERS[paper].hi} की हेडलाइन`, en: `Headline of ${PAPERS[paper].en}` }, g: ["business"], m: 5, sc: "country", loc: { c: "in" }, ...more });
  const joined = {
    also: [report("ndtv", 2, { m: 8, g: ["politics", "business"], sc: "district", loc: { c: "in", s: "up", d: "agra" }, h: { hi: "आगरा में बैंक लूट", en: "Agra bank robbery, Wipro says" } }), report("mint", 3, { loc: { c: "in", s: "up", d: "mathura" }, h: { hi: "बैंक की पहली खबर", en: "First report of the bank" }, w: "एसके करहले · SK Karhale · Agra · Bajaj Auto · His Bank" }), report("tv9", 60, { g: ["politics"], sc: "state", loc: { c: "in", s: "br" } })],
    fill: { q: { 14: { hi: "79 साल", en: "79 years old", pub: PAPERS.ndtv }, 9: { hi: "3 लोग", en: "3 people", pub: PAPERS.mint }, 4: { hi: "आगरा का बाज़ार", en: "Agra market", pub: PAPERS.ndtv }, 0: { hi: "नहीं दिखे", en: "never shown", pub: PAPERS.ndtv } }, img: { u: "https://ndtv.example/photo.jpg", pub: PAPERS.ndtv } },
    aka: ["former1", "alone"], p0: noon - 60 * 3600e3,
  };
  const stories = [story("many", joined), story("alone"), story("wrong", { aka: ["former2"] }), story("noted", { aka: ["former3"], p0: noon - 3600e3, loc: { c: "in", s: "up" }, sc: "state", also: [report("ndtv", 5, { sc: "district", loc: { c: "in", s: "br", d: "gaya" } })] })];
  stories[3].a.en.h = "Fewer <b>jobs";
  stories[3].fill = { q: { 4: { hi: "गया का बाज़ार", en: "Gaya market", pub: PAPERS.ndtv } } };
  // (the whole text of another newspaper's report names a company; an unreadable one says nothing)
  const told = (id, dup, word, more) => ({ ...story(id), s: "dup", dup, a: { ...story(id).a, en: { h: "x", p: [["", `The bank asks **${word}** for help.`]], q: answers("en") } }, ...more });
  stories.push(told("part1", "many", "HDFC Bank"), told("part2", "many", "Infosys", { bad: 1 }));
  // (one from before 26 December 2026 has only answers; a company that only its Hindi text names is only in the Hindi list)
  const [part3, base3] = [told("part3", "many", ""), story("part3").a];
  part3.a = { ...base3, en: { h: "x", q: answers("en", { 3: "Tata Steel" }) }, hi: { h: "य", q: answers("hi", { 4: "सुजलॉन" }) } };
  stories.push(part3);
  // one report about two districts of a state: it was saved with the first one only
  const two = story("two", { loc: { c: "in", s: "jh", d: "sahibganj", l: "sahibganj-and-pakur" }, sc: "state" });
  two.a.place = { country: "India", state: "Jharkhand", district: "Sahibganj and Pakur", district_hi: "साहिबगंज और पाकुड़", local: "Sahibganj and Pakur", local_hi: "साहिबगंज और पाकुड़" };
  stories.push(two);
  // (a long story: what the others say is not cut off with its own words)
  stories[0].a.en.q[0] = "a long answer ".repeat(80);
  fs.mkdirSync(path.join(tmp, "data"));
  fs.writeFileSync(path.join(tmp, "data", "db.json.gz"), zlib.gzipSync(JSON.stringify({ v: 1, seen: {}, feeds: {}, names: {}, metals: null, trends: null, stories })));
  // the editor's corrections name the addresses the stories had before
  const corrections = path.join(tmp, "corrections.json");
  fs.writeFileSync(corrections, JSON.stringify({ list: [{ story: "former2", remove: true }, { story: "former3", note_en: "Not in Agra.", note_hi: "आगरा में नहीं।", date: "17 Nov 2026" }] }));
  const out = path.join(tmp, "site");
  execFileSync(process.execPath, ["scripts/build.mjs"], { env: { ...process.env, DATA_DIR: path.join(tmp, "data"), OUT_DIR: out, OLD_DIR: path.join(tmp, "old"), OLD_CACHE: path.join(tmp, "cache"), PATH_PREFIX: "", SITE_URL: "https://thesimplestnews.com", INDEXNOW_OUT: path.join(tmp, "indexnow.json"), CORRECTIONS_FILE: corrections } });
  const read = (p) => fs.readFileSync(path.join(out, p), "utf8");
  const day = JSON.parse(read("data/index.json")).days["in/all"][0];
  const list = (key, l = "en") => (fs.existsSync(path.join(out, `data/${l}/${key}/${day}.json`)) ? JSON.parse(read(`data/${l}/${key}/${day}.json`)) : []);
  const has = (key) => list(key).some((it) => it.i === "many");
  // it is in the lists of all the places that the newspapers name, and as important as the one that finds it most important
  for (const key of ["world/all", "in/all", "in/business", "s-up/all", "s-br/all", "d/up/agra", "d/up/mathura"]) assert.ok(has(key), key);
  assert.ok(!has("s-up/politics") || list("s-up/politics").find((it) => it.i === "many").g.includes("politics"));
  const card = list("in/all").find((it) => it.i === "many");
  assert.deepEqual([card.n, card.m, card.sc, card.p.slice(0, 2), card.g, card.by], [2, 8, "country", ["up", "agra"], ["business", "politics"], undefined], "two other newspapers (Mint has two reports)");
  assert.equal(card.img, "https://ndtv.example/photo.jpg", "a photo from another newspaper, when its own one has none");
  const alone = list("in/all").find((it) => it.i === "alone");
  assert.deepEqual([alone.n, alone.ps], [undefined, undefined]);
  // the State and District tabs look for the reader's place among those of all the reports (in the search, too)
  const noted = list("s-br/all").find((it) => it.i === "noted");
  assert.deepEqual([card.ps, noted.p.slice(0, 2), noted.ps], [["up/mathura", "br/"], ["up", ""], ["br/gaya"]], "a district of another state is not its place");
  for (const key of ["s-jh/all", "d/jh/sahibganj", "d/jh/pakur"]) assert.deepEqual(list(key).map((it) => [it.i, it.p.slice(0, 2), it.ps, it.pn]), [["two", ["jh", "sahibganj"], ["jh/pakur"], "Sahibganj and Pakur"]], key);
  assert.match(read("place/jh/pakur/index.html"), /News two/);
  assert.ok(!list("in/all").some((it) => it.i === "wrong"), "removed under its former address");
  // its page
  const page = read("story/many/index.html");
  assert.match(page, /News many<\/h1><p class="st__meta">Mint · .*? · <span class="it__also">\+2 more newspapers<\/span><\/p>/);
  assert.match(page, /खबर many<\/h1><p class="st__meta">मिंट · .*? · <span class="it__also">\+2 और अखबार<\/span><\/p>/);
  assert.match(page, /<dt>How old\?<\/dt><dd>79 years old <small>\(NDTV\)<\/small><\/dd>/);
  assert.match(page, /<dd>79 साल <small>\(एनडीटीवी\)<\/small><\/dd>/);
  assert.match(page, /<dd>3 people<\/dd>/, "from another report of the same newspaper: no name");
  assert.match(page, /<dt>Where\?<\/dt><dd>Agra market <small>\(NDTV\)<\/small><\/dd>/, "its own text names no place: more than the country, which the website knows");
  assert.match(page, /<dd>आगरा का बाज़ार <small>\(एनडीटीवी\)<\/small><\/dd>/);
  assert.match(read("story/noted/index.html"), /<dt>Where\?<\/dt><dd>Uttar Pradesh, India<\/dd>/, "the website knows the state");
  assert.match(read("story/alone/index.html"), /<dt>Where\?<\/dt><dd>India<\/dd>/);
  assert.doesNotMatch(page, /never shown|नहीं दिखे/, "its own answers stay");
  assert.deepEqual([...page.matchAll(/<li><a href="([^"]+)"/g)].map((m) => m[1]), ["https://mint.example/many", "https://ndtv.example/2", "https://tv9.example/60"], "one link for each newspaper");
  assert.match(page, /<figcaption>.*NDTV.*<\/figcaption>/);
  assert.match(page, new RegExp(`"datePublished":"${new Date(joined.p0).toISOString()}"`), "when the first newspaper told it");
  assert.match(page, /"isBasedOn":\["https:\/\/mint\.example\/many","https:\/\/ndtv\.example\/2","https:\/\/tv9\.example\/60"\]/);
  assert.match(read("story/noted/index.html"), /Not in Agra\./, "a note under its former address");
  // the former address leads to it, for readers, search engines and app.js; a story that is on the site again keeps its own page
  const former = read("story/former1/index.html");
  assert.match(former, /<body data-story="many">/);
  assert.match(former, /<link rel="canonical" href="https:\/\/thesimplestnews\.com\/story\/many\/">\n<meta http-equiv="refresh" content="0; url=\/story\/many\/">/);
  assert.match(former, /noindex/);
  assert.match(read("story/alone/index.html"), /News alone<\/h1>/);
  assert.ok(!fs.existsSync(path.join(out, "story/former2/index.html")));
  assert.match(read("story/former3/index.html"), /Fewer &lt;b/);
  assert.doesNotMatch(read("sitemap.xml"), /former|wrong/);
  const recent = [...read("news-sitemap.xml").matchAll(/story\/(\w+)\/<\/loc>.*?<news:publication_date>([^<]+)</g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(recent.sort(), [["alone", new Date(noon).toISOString()], ["noted", new Date(noon - 3600e3).toISOString()], ["two", new Date(noon).toISOString()]], "Google's news sitemap: only news that came out in the last 2 days");
  // the search knows the headlines and places of all the other reports, also of a newspaper's second one
  const found = list("search").find((it) => it.i === "many");
  assert.match(found.s, /आगरा में बैंक लूट · बैंक की पहली खबर · .*Agra bank robbery.* · First report of the bank · /);
  assert.match(found.s, / · बिहार · agra · mathura · bihar · एसके करहले SK karhale bajaj auto$/, "(in small letters: \"Agra Bihar\" is no name with the short form AB); the names in the others' texts, each word once");
  assert.deepEqual([found.n, found.by, found.ps], [2, undefined, ["up/mathura", "br/"]]);
  // … and the Stocks box what is in their headlines and texts
  const stock = (f, l = "en") => (fs.existsSync(path.join(out, `data/${l}/stock/${f}.json`)) ? JSON.parse(read(`data/${l}/stock/${f}.json`)).map((it) => it.i) : []);
  assert.deepEqual(["wipro", "hdfcbank", "infy", "tatasteel", "suzlon", "bajaj-auto"].map((f) => stock(f)), [["many"], ["many"], [], ["many"], [], ["many"]]);
  assert.deepEqual(["tatasteel", "suzlon"].map((f) => stock(f, "hi")), [[], ["many"]]);
  fs.rmSync(tmp, { recursive: true, force: true });
});
