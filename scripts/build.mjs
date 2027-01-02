// Builds the website into _site/ from the news database (.data/db.json.gz).
// SITE_URL and PATH_PREFIX come from GitHub Pages, so the same files work at
// omkrishna89.github.io/thesimplestnews/ and later at https://thesimplestnews.com
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NOT_SAID, WHEN, WHERE, isNotSaid, siteAnswers } from "./lib/answers.mjs";
import { loadDB } from "./lib/db.mjs";
import { makePages } from "./lib/pages.mjs";
import { ALIASES, STATES, districtName, districtsForBrowser, placesForBrowser } from "./lib/places.mjs";
import { ROOT, config, log } from "./lib/util.mjs";
import { foldText } from "../src/assets/js/search.js";
import { boldWords, esc, istDay, stockFile, unbold } from "../src/assets/js/ui.js";
import { HELP_PAGES } from "./lib/help-pages.mjs";
import { isRemoved, loadCorrections, noteOf } from "./lib/corrections.mjs";
import { areasOf, filledAnswers, groupsOf, otherPapers } from "./lib/join.mjs";
import { dayFiles } from "./lib/old-files.mjs";
import { addOldDays } from "./lib/old-site.mjs";
import { daysOf } from "./lib/old-store.mjs";
import { siteTopics } from "./lib/trends.mjs";
import { groupsFromWords, wordTest } from "./lib/words.mjs";

const OUT = path.resolve(ROOT, process.env.OUT_DIR || "_site");
const site = config("site.json");
const groups = config("groups.json").list;
const COUNTRIES_HI = config("countries.json").hi; // Hindi names of countries, for the "Where?" answer
const SLUGS = new Set(groups.map((g) => g.slug));
const siteUrl = (process.env.SITE_URL || site.url).replace(/\/$/, "");
const base = (process.env.PATH_PREFIX || "").replace(/\/$/, "");
const now = Date.now();
const LIST_CAP = 300; // most stories in one day-file
const STATIC_N = 30; // stories written into the page itself (for Google and slow phones)
const proxy = site.imageProxy ?? "https://wsrv.nl/?url={url}&w={w}&h={h}&fit=cover&a=attention&output=webp&q=70";
const proxyWide = site.imageProxy ?? "https://wsrv.nl/?url={url}&w={w}&h={h}&fit=cover&output=webp&q=75";

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const write = (rel, text) => {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
let jsonBytes = 0;
const writeJSON = (rel, data) => {
  const s = JSON.stringify(data);
  jsonBytes += s.length;
  write(rel, s);
};

// ---------- assets (file names carry a hash, so phones always get the newest version) ----------
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}
copyDir(path.join(ROOT, "src/assets"), path.join(OUT, "assets"));
const sha = (text) => crypto.createHash("sha1").update(text).digest("hex").slice(0, 10);
// place.js loads its data files (assets/geo) only when they are needed: each set of them has its own version
const placeFile = path.join(OUT, "assets/js/place.js");
const setVer = (dir) => sha(fs.readdirSync(dir).sort().map((f) => f + sha(fs.readFileSync(path.join(dir, f)))).join());
fs.writeFileSync(placeFile, fs.readFileSync(placeFile, "utf8").replace(/\b(map|names|pin): ""/g, (m, set) => `${set}: "${setVer(path.join(OUT, "assets/geo", set))}"`));
const ver = (rel) => sha(fs.readFileSync(path.join(ROOT, "src", rel)));
// app.js loads other files (ui.js, search.js, panel.js; place.js only when it is needed), and they load files too. All
// these addresses get a version, so a phone never mixes a new app.js with an old ui.js from its cache (a file's own
// version changes when a file that it loads changes)
const jsVers = new Map();
function jsVer(name) {
  if (jsVers.has(name)) return jsVers.get(name);
  const file = path.join(OUT, "assets/js", name);
  const text = fs.readFileSync(file, "utf8").replace(/\b(from |import\()"\.\/([\w-]+\.js)"/g, (m, how, f) => `${how}"./${f}?v=${jsVer(f)}"`);
  fs.writeFileSync(file, text);
  jsVers.set(name, sha(text));
  return sha(text);
}
const assets = { css: `${base}/assets/css/style.css?v=${ver("assets/css/style.css")}`, js: `${base}/assets/js/app.js?v=${jsVer("app.js")}` };

// ---------- stories ----------
const db = loadDB();
const FIX = loadCorrections(db.followed); // wrong stories the editor removed or corrected (config/corrections.json)
const icons = Object.fromEntries(groups.map((g) => [g.slug, g.icon]));
const hindiNames = { ...districtsForBrowser().names, ...db.names }; // of all districts, and of the towns and tehsils learned so far
const titleCase = (slug) => (slug || "").split("-").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");

function placeName(s, lang) {
  const loc = s.loc || {};
  if (loc.c === "world") {
    const c = s.a?.place?.country;
    return c && lang === "en" ? c : c && /[ऀ-ॿ]/.test(c) ? c : "";
  }
  const p = s.a?.place || {};
  const key = loc.d ? `${loc.s}/${loc.d}` : "";
  if (lang === "hi") {
    const local = loc.l && (p.local_hi || hindiNames[`${key}/${loc.l}`]);
    const district = loc.d && (p.district_hi || hindiNames[key]);
    const parts = [local, district && district !== local ? district : ""].filter(Boolean);
    if (parts.length) return parts.join(", ");
    return loc.s ? STATES[loc.s]?.hi || "" : "";
  }
  const local = loc.l && (p.local || titleCase(loc.l));
  const district = loc.d && (p.district || districtName(loc.s, loc.d, "en"));
  const parts = [local, district && district.toLowerCase() !== String(local).toLowerCase() ? district : ""].filter(Boolean);
  if (parts.length) return parts.join(", ");
  return loc.s ? STATES[loc.s]?.en || "" : "";
}

// Importance for stories Gemini hasn't written yet, from the kind of feed they came from
const guessImp = (s) => Math.max(2, Math.min(6, (s.pr || 5) - 2));

// The site shows ONLY news in its groups (config/groups.json). "skip" = Gemini found a story is in none of them.
// The 7 newest days have pages of their own; the days before them are at the end of this file ("older days").
const { first } = daysOf(db.stories, site);
const masters = db.stories.filter((s) => s.s !== "dup" && s.s !== "skip" && !isRemoved(s, FIX.remove) && istDay(s.p) >= first); // removed by the editor: gone everywhere
const itemOf = (s) => {
  const ok = s.s === "ok" && s.a;
  // The same news from several newspapers is one story (scripts/lib/join.mjs): it is in the lists of all the places they
  // name, and as important as the one that finds it most important
  const others = ok ? otherPapers(s) : [];
  const areas = areasOf(s);
  const own = areas[0].loc;
  const place = own.d ? own : areas.find(({ loc }) => loc.d && (!own.s || loc.s === own.s))?.loc || own;
  const more = areas.filter(({ loc }) => loc.s && (loc.s !== place.s || (loc.d && loc.d !== place.d))).map(({ loc }) => `${loc.s}/${loc.d || ""}`);
  // Groups: the AI's (which already include the news feed's own group). Before the AI has written a story:
  // the groups Gemini sorted its headline into — or, before that, the feed's group plus groups from clear
  // words in the headline (config/words.json).
  const g0 = (ok ? groupsOf(s) : s.sg || [...new Set([...(s.gh || []), ...groupsFromWords(s.t)])]).filter((x) => SLUGS.has(x));
  const g = g0.includes("scams") ? ["scams"] : g0; // all scam and fraud news is in Scams & Fraud only
  const common = {
    i: s.id,
    t: Math.round(s.p / 1000),
    u: s.u,
    img: s.img || s.fill?.img?.u || "",
    g,
    m: ok ? Math.max(...areas.map((a) => a.m || 0)) : guessImp(s),
    sc: areas.find((a) => a.sc !== "world")?.sc || "world",
    p: [place.s || "", place.d || "", place.t || "", place.l || ""],
    ...(more.length ? { ps: [...new Set(more)] } : {}), // the other states and districts that the reports name
    ...(others.length ? { n: others.length } : {}), // how many other newspapers have it
  };
  const answers = (l) => {
    const q = siteAnswers(s, l, { states: STATES, names: hindiNames, countries: COUNTRIES_HI });
    // ("Where?": its own text names no place, so the website knows only the country. Another newspaper names the place)
    if (s.fill?.q?.[WHERE] && isNotSaid(s.a[l].q[WHERE]) && !q[WHERE].includes(",")) q[WHERE] = NOT_SAID[l];
    return filledAnswers(s, l, q);
  };
  const lang = (l) => ({
    ...common,
    h: ok ? s.a[l].h : s.t,
    // b: the story in 3-4 sentences (see paragraphHTML in ui.js); q: the answers ("Where?" is the complete location: place (tehsil, district),
    // state, country); by: the newspapers of the answers that this story's own one doesn't give. They are only on the story's
    // own page (see `light` below).
    ...(ok ? { k: 1, ...(s.a[l].p?.length ? { b: s.a[l].p } : {}), ...answers(l) } : s.x ? { x: s.x } : {}),
    src: s.pub?.[l] || s.pub?.en || "",
    pn: placeName(s, l),
  });
  // langs: the lists it is in. A story that the AI hasn't written yet is shown only in its own language. Nobody can read
  // the Hindi of a "bad" one (scripts/lib/spelling.mjs): it is in the English lists, and its own page has the English text twice
  const langs = !ok ? [s.l] : s.bad ? ["en"] : ["hi", "en"];
  const en = lang("en");
  // For the search and the Stocks box: the headlines of all the other reports (a newspaper can have several), the names in
  // their texts, and for the search their places
  const reports = (ok && s.also) || [];
  const heads = { hi: reports.flatMap((r) => r.h?.hi || []), en: reports.flatMap((r) => r.h?.en || []) };
  const spots = Object.fromEntries(["hi", "en"].map((l) => [l, [...new Set(reports.map((r) => placeName(r, l)).filter(Boolean))]]));
  const named = reports.map((r) => r.w).filter(Boolean);
  return { s, ok, langs, loc: own, areas, others, heads, spots, named, g, m: common.m, p: common.p, t: common.t, day: istDay(s.p), hi: s.bad ? en : lang("hi"), en };
};
const items = masters.map(itemOf).filter((it) => it.g.length); // not in any of the site's groups (yet): left out
items.sort((a, b) => b.t - a.t);
const dups = db.stories.filter((s) => s.s === "dup").length;
log(`[build] ${items.length} stories in the site's groups (${items.filter((i) => i.ok).length} written by AI), ${dups} duplicates merged, ${db.stories.length - dups - items.length} left out (not in the site's groups)`);

// ---------- which list a story belongs to ----------
// World = all news (India's too); Country = news for all of India; State and District = the reader's area
const scopeKeys = (it) => {
  const keysOfArea = ({ loc, sc, lv }) => {
    if (loc.c === "world") return ["world"];
    const keys = ["world"];
    if (sc === "country" || it.m >= 7 || (!loc.s && lv === "country")) keys.push("in");
    if (loc.s) keys.push(`s-${loc.s}`);
    return keys;
  };
  return [...new Set(it.areas.flatMap(keysOfArea))];
};
// Country/world lists hold only summarized stories plus unsummarized ones from national feeds.
const listable = (it, key) => it.ok || key.startsWith("s-") || ["country", "world"].includes(it.s.lv) || it.s.lv === "state";

const keysOf = (it) => [
  ...scopeKeys(it).filter((sk) => listable(it, sk)).flatMap((sk) => [`${sk}/all`, ...it.g.map((g) => `${sk}/${g}`)]),
  ...new Set(it.areas.filter(({ loc }) => loc.s && loc.d).map(({ loc }) => `d/${loc.s}/${loc.d}`)),
];

const lists = new Map(); // "in/cricket" -> Map(day -> [items])
const push = (key, it) => {
  if (!lists.has(key)) lists.set(key, new Map());
  const m = lists.get(key);
  if (!m.has(it.day)) m.set(it.day, []);
  m.get(it.day).push(it);
};
for (const it of items) for (const key of keysOf(it)) push(key, it);

// A story in a list: only what the list shows. The paragraph and answers of a written story ("k") are on its own page,
// which app.js fetches when the reader opens the story. A story is in about 4 lists of each language, so this halves
// what phones load, and keeps the site far below GitHub's limit (1 GB).
// (A page that was opened before 25 December 2026 looks for the first 9 answers here: they stay until 3 January 2027.)
const OLD_PAGES = now < Date.parse("2027-01-03T00:00:00+05:30");
const light = ({ b, q, by, ...v }) => (OLD_PAGES && q ? { ...v, q: q.slice(0, 9) } : v);
// all the words of a story in one language
const wordsOf = (v) => [v.h, v.x || "", ...(v.b || []).map(([, s]) => unbold(s)), ...(v.q || [])].join(" \n ");

// Keep the most important ones when a day has too many, then newest first.
// "all groups" lists: the 150 most important a day (World, which holds all news, 300)
const capOf = (key) => (key.endsWith("/all") && key !== "world/all" ? 150 : LIST_CAP);
const capDay = (arr, cap = LIST_CAP) => (arr.length <= cap ? arr : [...arr].sort((a, b) => b.m - a.m || b.t - a.t).slice(0, cap)).sort((a, b) => b.t - a.t);

// index.days[key] = the days a list has (newest first); index.n[lang][key] = how many stories on each of those days
const index = { built: now, days: {}, n: { hi: {}, en: {} }, base };
for (const [key, days] of lists) {
  const ds = [...days.keys()].sort().reverse();
  index.days[key] = ds;
  index.n.hi[key] = [];
  index.n.en[key] = [];
  for (const day of ds) {
    const capped = capDay(days.get(day), capOf(key));
    for (const lang of ["hi", "en"]) {
      const out = capped.filter((it) => it.langs.includes(lang)).map((it) => light(it[lang]));
      writeJSON(`data/${lang}/${key}/${day}.json`, out);
      index.n[lang][key].push(out.length);
    }
  }
}
// The Stocks box: every story that mentions a listed company (any group, India or world), one small file per
// company, so a phone loads only the news about the reader's own stocks. index.stocks[lang][SYMBOL] = how many.
const STOCKS = config("stocks.json")?.list || [];
const anyStock = wordTest(STOCKS.flatMap((s) => s.k), { names: true }); // quick first look, then company by company
const stockTests = STOCKS.map((s) => [s.s, wordTest(s.k, { names: true })]);
// (another newspaper's report may name a company that the shown one leaves out: its text is in the database for these days)
const textsOf = new Map(); // a story's id -> the texts of its other reports
for (const s of db.stories) if (s.s === "dup" && s.dup && s.a?.en?.h && !s.bad) (textsOf.get(s.dup) || textsOf.set(s.dup, []).get(s.dup)).push(s.a);
const stocksIn = (it, lang) => {
  const reports = (textsOf.get(it.s.id) || []).map((a) => wordsOf({ h: a[lang].h, b: a[lang].p, q: a[lang].q }));
  const text = [wordsOf(it[lang]), ...it.heads[lang], ...it.named, ...reports].join(" \n ");
  return anyStock?.(text) ? stockTests.filter(([, test]) => test?.(text)).map(([sym]) => sym) : [];
};
index.stocks = {};
for (const lang of ["hi", "en"]) {
  const found = new Map();
  for (const it of items) {
    if (!it.langs.includes(lang)) continue;
    for (const sym of stocksIn(it, lang)) (found.get(sym) || found.set(sym, []).get(sym)).push(light(it[lang]));
  }
  index.stocks[lang] = {};
  for (const [sym, arr] of found) {
    writeJSON(`data/${lang}/stock/${stockFile(sym)}.json`, arr.slice(0, 100));
    index.stocks[lang][sym] = Math.min(arr.length, 100);
  }
}

// Search: every story of a day in a small form (data/<lang>/search/<day>.json). "s" = the extra words to search in:
// the other language's headline, both "what happened" and "who" answers, this language's "whose" and "which", the
// names the AI made bold in the paragraph of both languages, the names in the other English answers, and of the other
// newspapers with the same news the headlines, the places and the names (or the feed's own short text). "k" = written: its paragraph and
// answers are on its own page.
// The search takes neighbouring capital words for a name's short form ("BJP" = Bharatiya Janata Party). So the parts are
// set apart by "·", and most of them are in small letters: "Delhi, Mumbai" must not be found as "DM".
const names = (it) => [...new Set(["hi", "en"].flatMap((l) => (it[l].b || []).flatMap(([, d]) => boldWords(d))))];
const small = (w) => w?.replace(/\p{Lu}(?=[\p{Ll}\p{M}])/gu, (c) => c.toLowerCase());
const PLAIN = new Set("a an the to by in on at of for from with and or as if it its he she they this that these those there their his her after before because since when while during under over about more most all no not only both each every new two three four five one some many people".split(" "));
const otherNames = (q) => [...new Set((q || []).filter((a, i) => ![0, 1, WHERE, WHEN].includes(i) && !isNotSaid(a)).flatMap((a) => a.match(/\p{Lu}[\p{L}\p{N}&'’-]*/gu) || []))].map(small).filter((w) => w.length > 1 && !PLAIN.has(w));
// (of the names in the other newspapers' texts only the words that are not there yet)
const newWords = (it, text) => {
  if (!it.named.length) return "";
  const seen = new Set([...PLAIN, ...foldText([it.hi.h, it.en.h, text].join(" ")).split(" ")]);
  const isNew = (w) => foldText(w).trim().split(" ").some((x) => x.length > 1 && !seen.has(x) && seen.add(x));
  return it.named.join(" ").split(/\s+/).filter(isNew).map(small).join(" ");
};
index.days.search = [...new Set(items.map((it) => it.day))].sort().reverse();
const searched = { hi: [], en: [] }; // all of them (for the Trending topics)
for (const day of index.days.search) {
  const ofDay = items.filter((it) => it.day === day);
  for (const lang of ["hi", "en"]) {
    const other = lang === "hi" ? "en" : "hi";
    const out = ofDay
      .filter((it) => it.langs.includes(lang))
      .map((it) => {
        const { b, q, by, x, u, ...v } = it[lang];
        // kept small for phones: a written story's link is its own page, so no original link (u) here
        const o = it[other].q || [];
        const own = [it[other].h, q?.[0], o[0], ...names(it), ...[q?.[1], o[1], q?.[3], q?.[7]].filter((a) => !isNotSaid(a)).map(small), otherNames(it.en.q).join(" ")];
        const text = it.ok ? [own.filter((a) => !isNotSaid(a)).join(" · ").slice(0, 700), ...it.heads.hi, ...it.heads.en, ...it.spots.hi, ...it.spots.en.map(small)].join(" · ") : (x || "").slice(0, 80);
        const s = [text, newWords(it, text)].filter(Boolean).join(" · ").replace(/\s+/g, " ");
        return { ...v, ...(it.ok ? {} : { u }), s };
      });
    writeJSON(`data/${lang}/search/${day}.json`, out);
    searched[lang].push(...out);
  }
}
writeJSON("data/index.json", index);
// "Trending" (Google Trends India): the topics of the last hours that Gemini sorted into the site's groups, and their news links
const sorted = (db.trends?.list || []).filter((t) => now - t.p < 12 * 3600e3 && t.g?.some((g) => SLUGS.has(g)));
const trends = siteTopics(sorted, db.stories, searched);
writeJSON("data/trends.json", trends);
log(`[build] Trending: ${trends.length} topics, ${sorted.length - trends.length} left out (too few stories of ours)`);
writeJSON("data/districts.json", districtsForBrowser()); // for the start of every page and for assets/js/place.js
if (OLD_PAGES) writeJSON("data/places.json", placesForBrowser(db.names)); // (15 times bigger: only for pages opened before districts.json came)
writeJSON("data/stocks.json", config("stocks.json")?.list || []); // names for the Stocks box
log(`[build] ${lists.size} lists, ${(jsonBytes / 1e6).toFixed(1)} MB of data files`);

// ---------- pages ----------
const ctx = {
  site,
  groups,
  base,
  siteUrl: `${siteUrl}${base}`,
  assets,
  proxyWide,
  render: { base, proxy, now, icon: (g) => icons[g] || "📰" },
};
const P = makePages(ctx);

// The newest stories of a list, enough for n in each language
const latest = (key, n = STATIC_N) => {
  const days = lists.get(key);
  if (!days) return [];
  const out = [];
  const have = { hi: 0, en: 0 };
  for (const d of [...days.keys()].sort().reverse()) {
    for (const it of capDay(days.get(d), capOf(key))) { // (the same stories as in the list's data files)
      out.push(it);
      for (const l of it.langs) have[l]++;
      if (have.hi >= n && have.en >= n) return out;
    }
  }
  return out;
};

let pages = 0;
const sitemap = [];
const emit = (rel, html, { inSitemap = true, prio = "0.7", lastmod } = {}) => {
  write(rel, html);
  pages++;
  if (inSitemap) sitemap.push({ loc: `${ctx.siteUrl}/${rel.replace(/index\.html$/, "")}`, prio, lastmod });
};

const nameOf = (slug) => (slug === "all" ? { hi: "सारी खबरें", en: "All news" } : groups.find((g) => g.slug === slug));
const TAB_EN = { local: "Local", tehsil: "Tehsil", district: "District", state: "State", country: "India", world: "World" };
const TAB_HI = { local: "आसपास", tehsil: "तहसील", district: "ज़िला", state: "राज्य", country: "देश", world: "दुनिया" };

for (const slug of ["all", ...groups.map((g) => g.slug)]) {
  const n = nameOf(slug);
  // the Trending row only on Home
  const extraTop = slug === "all" ? P.trendsRow(trends) : "";
  for (const tab of ["country", "world", "state", "district"]) {
    const key = tab === "world" ? `world/${slug}` : `in/${slug}`;
    const rel = slug === "all" ? (tab === "country" ? "index.html" : `all/${tab}/index.html`) : tab === "country" ? `${slug}/index.html` : `${slug}/${tab}/index.html`;
    const placeTab = !["country", "world"].includes(tab);
    const title =
      slug === "all" && tab === "country"
        ? `The Simplest News — ${site.tagline.hi} | ${site.tagline.en}`
        : `${n.hi} (${TAB_HI[tab]}) · ${n.en} news (${TAB_EN[tab]}) — The Simplest News`;
    const description = slug === "all" ? `${site.tagline.hi}. ${site.tagline.en}.` : `${n.about_hi || ""} ${n.about_en || ""}`.trim();
    emit(
      rel,
      P.listPage({ group: slug, tab, items: placeTab ? [] : latest(key), path: "/" + rel.replace(/index\.html$/, ""), title, description, extraTop, noindex: placeTab }),
      { inSitemap: !placeTab, prio: slug === "all" && tab === "country" ? "1.0" : "0.8" },
    );
  }
}

// story pages (only stories Gemini has written)
const byGroupRecent = new Map();
for (const it of items) if (it.ok) for (const g of it.g) (byGroupRecent.get(g) || byGroupRecent.set(g, []).get(g)).push(it);
let storyPages = 0;
for (const it of items) {
  if (!it.ok) continue;
  const s = it.s;
  const related = (byGroupRecent.get(it.g[0]) || []).filter((r) => r !== it && Math.abs(r.t - it.t) < 2 * 86400).slice(0, 5);
  // (t0: when the first newspaper told this news)
  const view = { ...it.hi, i: s.id, hi: it.hi, en: it.en, g: it.g, u: s.u, pub: s.pub, also: it.others, photo: s.img ? null : s.fill?.img?.pub, t: it.t, t0: Math.round((s.p0 || s.p) / 1000), at: s.a?.at, fix: noteOf(s, FIX.notes) };
  const [st, d] = it.p;
  const keys = [`in/${it.g[0] || "all"}`, st ? `s-${st}/all` : "", st && d ? `d/${st}/${d}` : ""].filter(Boolean);
  emit(`story/${s.id}/index.html`, P.storyPage(view, related, keys), { prio: "0.6", lastmod: new Date(s.a?.at || s.p).toISOString() });
  storyPages++;
}

// place pages: every state and district that has news (good for "Barabanki news" searches)
let placePages = 0;
for (const [key] of lists) {
  if (key.startsWith("s-") && key.endsWith("/all")) {
    const st = key.slice(2, -4);
    const S = STATES[st];
    if (!S) continue;
    emit(`place/${st}/index.html`, P.placePage({ title: `${S.hi} की ताज़ा खबरें · ${S.en} news — The Simplest News`, h1: P.bi(`📍 ${S.hi} की खबरें`, `📍 ${S.en} news`), path: `/place/${st}/`, items: latest(key, 40), keys: [key] }), { prio: "0.7" });
    placePages++;
  }
  if (key.startsWith("d/")) {
    const [, st, d] = key.split("/");
    const S = STATES[st];
    const hiName = districtName(st, d, "hi");
    const enName = districtName(st, d, "en");
    emit(
      `place/${st}/${d}/index.html`,
      P.placePage({ title: `${hiName} की ताज़ा खबरें · ${enName} news (${S?.en || ""}) — The Simplest News`, h1: P.bi(`📍 ${hiName} की खबरें`, `📍 ${enName} news`), path: `/place/${st}/${d}/`, items: latest(key, 40), about: P.bi(S?.hi || "", S?.en || ""), keys: [key] }),
      { prio: "0.7" },
    );
    placePages++;
  }
}

// A page that only sends readers and search engines to another one. data: for app.js
const movedPage = (rel, to, name, data = "") =>
  write(rel, `<!DOCTYPE html>
<html lang="hi">
<head>
<meta charset="utf-8">
<title>${name} — The Simplest News</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, follow">
<link rel="canonical" href="${ctx.siteUrl}${to}">
<meta http-equiv="refresh" content="0; url=${base}${to}">
</head>
<body${data}><p><a href="${base}${to}">${name}</a></p></body>
</html>
`);
// The address of a story that has become a part of another one, because both tell the same news (scripts/lib/join.mjs)
let movedStories = 0;
const storyIds = new Set(items.map((it) => it.s.id));
for (const it of items)
  for (const id of (it.ok && it.s.aka) || []) {
    if (storyIds.has(id)) continue; // (it has a page of its own)
    movedPage(`story/${id}/index.html`, `/story/${it.s.id}/`, `${esc(it.hi.h)} | ${esc(it.en.h)}`, ` data-story="${it.s.id}"`);
    movedStories++;
  }
if (movedStories) log(`[build] ${items.filter((it) => it.others.length).length} stories from several newspapers; ${movedStories} former addresses lead to them`);

// Another spelling of a district had its own page before (/place/br/shekhapura/ and /place/br/sheikhpura/): its address
// leads to the district's page of today ("" = no district there: to the state's page)
let oldPlaces = 0;
for (const [st, list] of Object.entries(ALIASES))
  for (const [old, d] of Object.entries(list)) {
    if (!/^[a-z0-9-]+$/.test(old) || !lists.has(d ? `d/${st}/${d}` : `s-${st}/all`)) continue;
    const to = d ? `/place/${st}/${d}/` : `/place/${st}/`;
    movedPage(`place/${st}/${old}/index.html`, to, d ? `${districtName(st, d, "hi")} · ${districtName(st, d, "en")}` : `${STATES[st].hi} · ${STATES[st].en}`);
    oldPlaces++;
  }
if (oldPlaces) log(`[build] ${oldPlaces} other spellings of districts lead to the district's page`);

// help pages (about, contact, privacy, terms, disclaimer) and 404
if (FIX.remove.size || FIX.notes.size) log("build", `corrections: ${FIX.remove.size} stories removed, ${FIX.notes.size} with a correction note`);
for (const hp of HELP_PAGES(site, { groups, base })) emit(`${hp.slug}/index.html`, P.textPage({ path: `/${hp.slug}/`, title: `${hp.title} — The Simplest News`, hi: hp.hi, en: hp.en }), { prio: "0.3" });
// Links to a story that has no page of its own any more: GitHub Pages shows 404.html for them, which finds the story among
// the older days (src/assets/js/old-page.js). /old/?s=<id> is the same page, for sharing an older story.
const scripts = ["old-page.js", "old.js", "story.js", "search.js", "ui.js"].map((f) => `${base}/assets/js/${f}?v=${jsVer(f)}`);
write("404.html", P.oldPage({ path: "/404.html", title: "404 — The Simplest News", scripts }));
write("old/index.html", P.oldPage({ path: "/old/", title: "पुरानी खबर · Older news — The Simplest News", scripts }));

// ---------- robots, sitemaps, ads.txt, app manifest ----------
write("robots.txt", `User-agent: *\nAllow: /\nDisallow: /data/\n\nSitemap: ${ctx.siteUrl}/sitemap.xml\nSitemap: ${ctx.siteUrl}/news-sitemap.xml\n`);
const xmlEsc = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]);
write(
  "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap
    .map((u) => `<url><loc>${xmlEsc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}<priority>${u.prio}</priority></url>`)
    .join("\n")}\n</urlset>\n`,
);
// (the time of a story from several newspapers: the first one's, because Google asks for the day the news came out)
const recent = items.filter((it) => it.ok && now - (it.s.p0 || it.s.p) < 48 * 3600e3).slice(0, 1000);
write(
  "news-sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${recent
    .map(
      (it) =>
        `<url><loc>${xmlEsc(`${ctx.siteUrl}/story/${it.s.id}/`)}</loc><news:news><news:publication><news:name>The Simplest News</news:name><news:language>hi</news:language></news:publication><news:publication_date>${new Date(it.s.p0 || it.s.p).toISOString()}</news:publication_date><news:title>${xmlEsc(it.hi.h)}</news:title></news:news></url>`,
    )
    .join("\n")}\n</urlset>\n`,
);
if (site.adsense?.client) write("ads.txt", `google.com, ${site.adsense.client.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n`);

// IndexNow: the key file proves the site is ours; the list of story pages written in this run is sent to
// Bing, Yahoo, Yandex and others after the site is published (see .github/workflows/update.yml).
const indexNowKey = site.indexNow?.key || "";
if (/^[A-Za-z0-9-]{8,128}$/.test(indexNowKey)) {
  write(`${indexNowKey}.txt`, indexNowKey);
  const host = new URL(siteUrl).host;
  const fresh = items.filter((it) => it.ok && it.s.a?.at && now - it.s.a.at < 40 * 60e3).map((it) => `${ctx.siteUrl}/story/${it.s.id}/`);
  const listFile = process.env.INDEXNOW_OUT || path.join(ROOT, ".cache", "indexnow.json");
  fs.rmSync(listFile, { force: true });
  if (fresh.length && !/^(localhost|127\.)/.test(host)) {
    fs.mkdirSync(path.dirname(listFile), { recursive: true });
    fs.writeFileSync(listFile, JSON.stringify({ host, key: indexNowKey, keyLocation: `${ctx.siteUrl}/${indexNowKey}.txt`, urlList: fresh.slice(0, 10000) }));
    log(`[build] IndexNow: ${fresh.length} new story pages listed`);
  }
}
write(
  "manifest.webmanifest",
  JSON.stringify({ name: site.name.en, short_name: "Simplest News", start_url: `${base}/`, display: "standalone", background_color: "#0f1115", theme_color: "#0f1115", icons: [{ src: `${base}/assets/img/icon-192.png`, sizes: "192x192", type: "image/png" }, { src: `${base}/assets/img/icon-512.png`, sizes: "512x512", type: "image/png" }, { src: `${base}/assets/img/icon.svg`, sizes: "any", type: "image/svg+xml" }] }),
);
write(".nojekyll", "");

// ---------- older days ----------
// The days before the 7 newest, up to `oldDays` in all, as long as the site stays under `maxSiteMB` (config/site.json).
// (a problem here never stops the website: then it has only the newest days)
const size = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).size), 0);
const newest = size(OUT);
try {
  const make = (day) => {
    for (const [k, v] of Object.entries(day.names)) hindiNames[k] ||= v; // (of places the database doesn't know any more)
    return dayFiles(day.stories.map((s) => itemOf({ ...s, s: "ok" })).filter((it) => it.g.length), {
      keysOf,
      cap: (list, key) => capDay(list, capOf(key)),
      stocksOf: (it) => [...new Set(["hi", "en"].flatMap((l) => stocksIn(it, l)))].map(stockFile),
      notes: FIX.notes,
    });
  };
  index.old = addOldDays({ out: OUT, stories: db.stories, make, fix: FIX, room: (site.maxSiteMB || 900) * 1e6 - newest });
} catch (e) {
  log(`[old] no older days on the website in this run: ${e.stack}`);
  index.old = [];
}
writeJSON("data/index.json", index);

const bytes = size(OUT);
log(`[build] ${pages} pages (${storyPages} stories, ${placePages} places) · site ${(bytes / 1e6).toFixed(1)} MB${index.old.length ? ` (${((bytes - newest) / 1e6).toFixed(1)} MB of it older days)` : ""}, ${index.days.search.length + index.old.length} days of news · ${((Date.now() - now) / 1000).toFixed(1)} s`);
