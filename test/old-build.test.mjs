// The whole way of an old day: from the news database into the store, onto the website, and back into a reader's browser.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { after, test } from "node:test";
import { articleHTML } from "../src/assets/js/story.js";
import { itemHTML } from "../src/assets/js/ui.js";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsn-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const out = path.join(tmp, "site");
const read = (p) => fs.readFileSync(path.join(out, p), "utf8");
const has = (p) => fs.existsSync(path.join(out, p));

const DAY = 86400e3;
const now = Date.now();
const story = (id, days, more = {}) => ({
  id, u: `https://news.example/${id}`, src: "f", pub: { en: "Amar Ujala", hi: "अमर उजाला" }, l: "hi", t: `Title ${id}`, img: "https://news.example/photo.jpg", p: now - days * DAY, f: now, lv: "country", st: "up", d: "barabanki", pr: 4, s: "ok", tr: 0,
  loc: { c: "in", s: "up", d: "barabanki", l: "zaidpur" }, sc: "country", also: [{ u: "https://other.example/1", pub: { en: "Jagran", hi: "जागरण" } }],
  a: {
    hi: { h: "टीसीएस ने जैदपुर में दफ्तर खोला", p: [["क्या हुआ", "**टीसीएस (TCS)** ने दफ्तर खोला।"], ["आगे क्या", "**पहला काम** मार्च में होगा।"]], q: Array.from({ length: 15 }, (_, i) => (i === 4 ? "जैदपुर" : `जवाब ${i}`)) },
    en: { h: "TCS opens an office in Zaidpur", p: [["What happened", "**TCS** opened an office."], ["What's next", "The **first work** is in March."]], q: Array.from({ length: 15 }, (_, i) => (i === 4 ? "Zaidpur" : `answer ${i}`)) },
    g: ["politics", "business"], imp: 8, scope: "country", place: { country: "India", state: "Uttar Pradesh", district: "Barabanki", local: "Zaidpur", local_hi: "जैदपुर" }, at: now - days * DAY,
  },
  ...more,
});

test("a day that has left the 7 newest: from the database to the reader", async () => {
  const db = {
    v: 1, seen: {}, feeds: {}, names: { "up/barabanki": "बाराबंकी" }, metals: null, textCheck: 1, followed: { ccc333: "once" }, // (the robot has repaired the texts of all these stories)
    stories: [story("aaa111", 0), story("bbb222", 6), story("ccc333", 7), story("ddd444", 7, { s: "new", a: undefined }), story("eee555", 7), story("fff666", 0, { bad: 1 })],
  };
  fs.mkdirSync(path.join(tmp, "data"));
  fs.writeFileSync(path.join(tmp, "data", "db.json.gz"), zlib.gzipSync(JSON.stringify(db)));
  fs.writeFileSync(path.join(tmp, "corrections.json"), JSON.stringify({ list: [{ story: "eee555", remove: true }, { story: "ccc333", note_en: "The day was wrong.", note_hi: "दिन गलत था।", again: true }] }));
  const env = { ...process.env, DATA_DIR: path.join(tmp, "data"), OUT_DIR: out, OLD_DIR: path.join(tmp, "old"), OLD_CACHE: path.join(tmp, "cache"), CORRECTIONS_FILE: path.join(tmp, "corrections.json"), INDEXNOW_OUT: path.join(tmp, "indexnow.json"), PATH_PREFIX: "/x", SITE_URL: "https://news.example" };
  const run = (...args) => execFileSync(process.execPath, args, { env, encoding: "utf8" });
  run("scripts/old.mjs", "save"); // (GitHub was not asked for its list: the day is only on this computer)
  assert.match(run("scripts/build.mjs"), /1 older days on the website/);

  // the 7 newest days have pages; the day before them has none, and no other trace among the new days
  assert.ok(has("story/aaa111/index.html") && has("story/bbb222/index.html"));
  for (const id of ["ccc333", "ddd444", "eee555"]) assert.ok(!has(`story/${id}/index.html`), `no page for ${id}`);
  assert.doesNotMatch(read("sitemap.xml"), /ccc333|\/old\//);
  const idx = JSON.parse(read("data/index.json"));
  const [day] = idx.old;
  assert.equal(idx.old.length, 1);
  assert.ok(!idx.days["in/all"].includes(day) && idx.days["in/all"].length === 2);

  // nobody can read the Hindi of a story: its page has the English text in both languages, and no Hindi list has it
  assert.match(read("story/fff666/index.html"), /<h1[^>]*>\s*TCS opens an office in Zaidpur/);
  assert.doesNotMatch(/<article[\s\S]*?<\/article>/.exec(read("story/fff666/index.html"))[0], /टीसीएस|जवाब 3/);
  for (const f of ["in/all", "s-up/politics", "d/up/barabanki", "search"]) {
    const idsIn = (l) => JSON.parse(read(`data/${l}/${f}/${idx.days[f][0]}.json`)).map((it) => it.i).sort();
    assert.deepEqual([idsIn("hi"), idsIn("en")], [["aaa111"], ["aaa111", "fff666"]], f);
  }
  assert.deepEqual([idx.n.hi["in/all"], idx.n.en["in/all"]], [[1, 1], [2, 1]]);

  // its story comes from the compressed files, and looks the same as its twin's page
  globalThis.fetch = async (url) => ({ ok: true, arrayBuffer: async () => new Uint8Array(fs.readFileSync(path.join(out, url.slice(3)))).buffer });
  const old = await import("../src/assets/js/old.js");
  old.start("/x");
  const s = await old.story("ccc333");
  assert.deepEqual(s.fix, { en: "The day was wrong.", hi: "दिन गलत था।", date: "" });
  const groups = Object.fromEntries(JSON.parse(fs.readFileSync(new URL("../config/groups.json", import.meta.url))).list.map((g) => [g.slug, g]));
  const page = read("story/bbb222/index.html");
  const proxy = /data-old-story.* data-proxy="([^"]*)"/.exec(read("404.html"))[1].replace(/&amp;/g, "&");
  const twin = articleHTML({ ...s, i: "bbb222", fix: undefined, u: s.u.replace("ccc333", "bbb222"), t: Math.round(db.stories[1].p / 1000) }, { base: "/x", groups, shareUrl: "https://news.example/x/story/bbb222/", proxy });
  assert.ok(page.includes(twin), "the same article as on a page");
  assert.match(twin, /Zaidpur \(district Barabanki\), Uttar Pradesh, India/);
  assert.match(twin, /जैदपुर \(ज़िला बाराबंकी\), उत्तर प्रदेश, भारत/);
  for (const key of ["in/all", "in/politics", "s-up/business", "world/all", "d/up/barabanki"]) {
    const [it, ...more] = await old.dayRows(day, [key], "hi");
    assert.equal(more.length, 0, `${key}: only the written story that was not removed`);
    const [new1] = JSON.parse(read(`data/hi/${key}/${idx.days[key][0]}.json`));
    const ctx = { base: "/x", proxy: "", now, icon: () => "" };
    const card = itemHTML({ ...new1, i: "ccc333", t: it.t }, "hi", ctx);
    assert.equal(itemHTML(it, "hi", ctx), card, `the same card in ${key}`);
  }
  const [found] = await old.stocks(["tcs"], []);
  assert.deepEqual((await found("en")).map((it) => it.i), ["ccc333"], "the Stocks box finds it");

  // links to it: 404.html and /old/ show the story; both are not for search engines
  for (const f of ["404.html", "old/index.html"]) {
    const html = read(f);
    assert.match(html, /<meta name="robots" content="noindex/);
    assert.match(html, /data-old-story data-share="https:\/\/news\.example\/x\/old\/\?s="/);
    assert.match(html, /<script type="module" src="\/x\/assets\/js\/old-page\.js\?v=[0-9a-f]{10}">/);
    assert.match(html, /Page not found/);
    const names = JSON.parse(/data-groups="([^"]*)"/.exec(html)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&"));
    for (const g of Object.values(groups)) assert.deepEqual(names[g.slug], { icon: g.icon, hi: g.hi, en: g.en }, "the full names of the groups");
  }
  assert.match(read("assets/js/app.js"), /import\("\.\/old\.js\?v=[0-9a-f]{10}"\)/, "loaded only when it is needed");
  assert.match(read("assets/js/old.js"), /from "\.\/ui\.js\?v=[0-9a-f]{10}"/);

  assert.match(run("scripts/build.mjs"), /1 older days on the website .* 0 days made now/, "the next run uses the finished files");
});
