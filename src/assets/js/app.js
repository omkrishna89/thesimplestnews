// The Simplest News — everything that happens in the browser. Small and without frameworks, so it stays fast.
import { T, TABS, PLACE_TABS, ago, districtKey, esc, istDay, itemHTML, slug, stockFile, storyHTML, thumb } from "./ui.js";
import { foldText, gdeltItems, gdeltQuery, gdeltUrl, googleNewsUrl, parseQuery, rank } from "./search.js";
import { placePanel, placeText } from "./panel.js";

const D = document;
const H = D.documentElement;
const B = D.body;
const base = B.dataset.base || "";
const view = JSON.parse(B.dataset.view || "null");
const PROXY = "https://wsrv.nl/?url={url}&w={w}&h={h}&fit=cover&a=attention&output=webp&q=70";
const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
let lang = H.dataset.lang === "en" ? "en" : "hi";

// ---------- small helpers ----------
const raw = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const store = { get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => raw.set(k, JSON.stringify(v)) };
const $ = (s, el = D) => el.querySelector(s);
const $$ = (s, el = D) => [...el.querySelectorAll(s)];
const jsonCache = new Map();
const getJSON = (p) => {
  // (no internet just now: not remembered, so it is asked for again the next time)
  if (!jsonCache.has(p)) jsonCache.set(p, fetch(base + p).then((r) => (r.ok ? r.json() : null)).catch(() => (jsonCache.delete(p), null)));
  return jsonCache.get(p);
};
const index = () => getJSON("/data/index.json");
const placesData = () => getJSON("/data/districts.json");
const icons = {};
$$(".gnav .chip").forEach((a) => {
  const m = /\/([a-z-]+)\/$/.exec(a.getAttribute("href") || "");
  if (m) icons[m[1]] = a.firstElementChild?.textContent || "";
});
icons._web = "🌐"; // news from other websites (in search results)
const rctx = () => ({ base, proxy: PROXY, now: Date.now(), icon: (g) => icons[g] || "📰" });

// ---------- language and light/dark ----------
function setLang(l) {
  lang = l;
  H.dataset.lang = l;
  H.lang = l;
  raw.set("lang", l);
  $$("[data-set-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.setLang === l)));
  closePop();
  $$(".it.is-open").forEach((a) => {
    a.classList.remove("is-open");
    $(".it__qa", a)?.remove();
  });
  if (list.dynamic) loadAndRender();
  else seeMore();
  showPlace();
  drawWatch();
  searchBox();
  // the buttons' words have another width in the other language
  fitGroups();
  showTrends();
}
$$("[data-set-lang]").forEach((b) => {
  b.setAttribute("aria-pressed", String(b.dataset.setLang === lang));
  b.addEventListener("click", () => b.dataset.setLang !== lang && setLang(b.dataset.setLang));
});
$("[data-toggle-theme]")?.addEventListener("click", () => {
  const t = H.dataset.theme === "light" ? "dark" : "light";
  H.dataset.theme = t;
  raw.set("theme", t);
  $('meta[name="theme-color"]')?.setAttribute("content", t === "light" ? "#ffffff" : "#0f1115");
});
if (H.dataset.theme === "light") $('meta[name="theme-color"]')?.setAttribute("content", "#ffffff");

// keep the active group chip in view, and open groups on the reader's favourite tab
// (the Local and Tehsil tabs are gone: a reader who had one of them gets District)
const favTab = ((t) => (["local", "tehsil"].includes(t) ? "district" : TABS.includes(t) ? t : "country"))(store.get("tab", "country"));
if (favTab !== "country") {
  $$(".gnav .chip").forEach((a) => {
    const href = a.getAttribute("href");
    a.setAttribute("href", href === `${base}/` ? `${base}/all/${favTab}/` : `${href}${favTab}/`);
  });
}

// fresh "5 min ago" times (the page itself may be a few minutes old)
function refreshTimes(el = D) {
  const now = Date.now();
  $$("time[datetime]", el).forEach((t) => {
    if (t.closest(".st__meta")) return;
    t.textContent = ago(Date.parse(t.getAttribute("datetime")) / 1000, t.closest("[lang]")?.getAttribute("lang") === "en" ? "en" : "hi", now);
  });
}
refreshTimes();

// ---------- the reader's place ----------
// "loc" on this phone = their own place: typed, tapped or found with GPS (panel.js). Until there is one, "locGuess" is a
// rough guess from their internet address (approx). It is shown as a question ("Jaipur?"), looked up again after a day
// (so it changes when the answer changes) and forgotten after 7 days. It never replaces the reader's own place.
const PLACE_V = 3; // the version of a saved place: one from before is repaired once
const DAY = 86400e3;
let own = store.get("loc", null);
if (own?.approx) store.set("loc", (own = null)); // (before, a guess was kept there for ever: now it is asked for again)
let guess = store.get("locGuess", null);
const guessDays = () => (Date.now() - (guess?.at || 0)) / DAY;
let loc = own || (guessDays() < 7 ? guess : null);
const placeKey = (l) => [l?.c, l?.s, l?.d, l?.t, l?.l].join("/");

const clean = (n = "") => String(n).replace(/\b(district|tehsil|block|taluk|taluka|subdivision)\b/gi, "").replace(/\s+/g, " ").trim();

// BigDataCloud's answer for an internet address -> a place like the ones of place.js
async function fromBDC(d) {
  const P = await placesData();
  if (!d || !P) return null;
  const town = d.city || d.locality || "";
  if (d.countryCode && d.countryCode !== "IN") return { c: "world", approx: true, names: { l: town || d.countryName }, at: Date.now() };
  let s = P.iso[d.principalSubdivisionCode] || "";
  if (!s) for (const [code, st] of Object.entries(P.states)) if (slug(st.en) === slug(d.principalSubdivision)) s = code;
  if (!s) return null;
  const adm = d.localityInfo?.administrative || [];
  const dist = adm.find((a) => a.adminLevel === 5 && /district/i.test(a.name || "")) || adm.find((a) => a.adminLevel === 5);
  const teh = adm.find((a) => a.adminLevel === 6 && /tehsil|taluk|block|subdivision|mandal/i.test(a.name || ""));
  return {
    c: "in",
    s,
    d: districtKey(P, s, dist?.name) || districtKey(P, s, town), // (its answer for Kolkata names no district)
    t: teh ? slug(teh.name) : "",
    l: town ? slug(town) : "",
    approx: true,
    names: { d: clean(dist?.name), t: clean(teh?.name), l: town },
    at: Date.now(),
  };
}

let asking = null; // (one request at a time: the top bar and the District tab may both need it)
function guessFromInternet() {
  if (own || guessDays() < 1) return Promise.resolve();
  return (asking ||= (async () => {
    try {
      const r = await fetch("https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en", { signal: AbortSignal.timeout?.(8000) });
      let l = await fromBDC(await r.json());
      // (it puts Makrana in the district Nagaur, where it was before: place.js knows the new district and its names)
      if (l?.d && (await placesData()).moved[l.s]?.[`${l.d}/${l.t || l.l}`]) l = (await (await placeModule())?.fixLoc(l).catch(() => null)) || l;
      if (l && !own) store.set("locGuess", (guess = l));
    } catch {}
    if (!own) loc = guessDays() < 7 ? guess : null;
    asking = null;
  })());
}

// place.js: names, PIN codes and maps. Loaded only when it is needed; null when it can't be. Then it is asked for again the
// next time, with "#1", "#2" …, because some browsers remember that an address did not work
let placeJob = null;
let placeTries = 0;
const placeModule = () => (placeJob ||= import("./place.js" + (placeTries ? `#${placeTries}` : "")).catch(() => (placeTries++, (placeJob = null))));

function setPlace(l) {
  store.set("loc", (loc = own = { ...l, approx: false, at: Date.now(), v: PLACE_V }));
  store.set("locGuess", (guess = null));
  showPlace();
  reloadPlace();
}
const reloadPlace = () => view?.tab && PLACE_TABS.has(list.tab) && loadAndRender();

// A place saved before this version: its district gets today's spelling, once
async function repairPlace() {
  const was = own;
  const l = (await placesData()) && (await (await placeModule())?.fixLoc(was).catch(() => null));
  if (!l || own !== was) return; // (no internet just now, or a new place was chosen meanwhile)
  store.set("loc", (loc = own = { by: "gps", ...l, v: PLACE_V }));
  showPlace();
  if (placeKey(own) !== placeKey(was)) reloadPlace();
}
// The place was changed on another page, and "Back" shows this page as it was left
addEventListener("pageshow", (e) => {
  const l = e.persisted && store.get("loc", null);
  if (!l || placeKey(l) === placeKey(own)) return;
  loc = own = l;
  showPlace();
  reloadPlace();
});

// The panel "Your place": opened by the button in the top bar, and by the buttons in an empty District or State tab
const panel = placePanel({
  lang: () => lang,
  fine,
  page: placesData,
  place: placeModule,
  loc: () => loc,
  save: setPlace,
  news(l) {
    const tab = l.d ? "district" : "state";
    if (!view?.tab) return (location.href = `${base}/all/${tab}/`);
    runSearch(""); // (a search ends: all news from there)
    if (list.tab !== tab) setTab(tab);
  },
});
D.addEventListener("click", (e) => {
  const b = e.target.closest("[data-loc-chip], [data-set-place]");
  if (!b) return;
  closePop();
  panel.open(b);
});

// The reader's place in the top bar: "📍 Sanganer" on phones, "📍 Sanganer, Jaipur, Rajasthan" on computers,
// "📍 Jaipur?" while it is only a guess
async function showPlace() {
  const chip = $("[data-loc-chip]");
  if (!chip) return;
  chip.hidden = false;
  const P = loc && (await placesData());
  const L = T[lang].place;
  const t = loc && placeText(loc, lang, P);
  const name = t?.short && (loc.approx ? `${t.short}?` : t.bar);
  $("[data-loc-short]", chip).innerHTML = !name ? esc(L.set) : `<span>${esc(t.short)}</span>${loc.approx ? "?" : ""}`;
  $("[data-loc-full]", chip).textContent = name || L.setYours;
  chip.classList.toggle("is-approx", !name || !!loc.approx);
  chip.title = name && loc.approx ? L.guess(t.short) : name || L.setYours;
  chip.setAttribute("aria-label", !name ? L.setYours : `${L.title}: ${name}${loc.approx ? "" : lang === "hi" ? "।" : "."} ${L.change}`);
}

// ---------- lists: which stories, in what order ----------
const list = { ready: false, dynamic: false, loading: 0, tab: view?.tab, groups: [], q: "", query: null, rank: null, sort: store.get("sort", "newest"), day: "all", date: "", from: "", to: "", keys: [], loaded: [], ids: new Set(), ofStock: new Set(), days: [], next: 0, fill: null, shown: 30, items: [] };
const PLACE_KEY_TABS = new Set(["district"]); // this tab reads the district's list and filters it here

// The groups shown: one or more, picked with the group buttons (remembered on this phone). None = all news.
const chipEls = $$(".gnav .chip[data-g]");
const GROUP_OK = new Set(chipEls.map((a) => a.dataset.g).filter((g) => g !== "all"));
const cleanGroups = (arr) => [...new Set((Array.isArray(arr) ? arr : []).filter((g) => GROUP_OK.has(g)))];
const pageGroups = view?.group && view.group !== "all" ? [view.group] : [];
{
  const params = new URLSearchParams(location.search);
  const fromUrl = params.get("g");
  list.groups = fromUrl !== null ? cleanGroups(fromUrl.split(",")) : view?.group === "all" ? cleanGroups(store.get("groups", [])) : pageGroups;
  // a search address: /?q=cockroach%20janta%20party
  const q = (params.get("q") || "").trim().slice(0, 80);
  if (q && view?.tab) {
    list.groupsBefore = list.groups;
    list.groups = [];
    list.q = q;
  }
}

// The Stocks box: the reader's own stocks, e.g. [{ s: "RELIANCE" }, { t: "Suzlon" }] (kept only on this phone)
let watch = store.get("stocks", []).filter((w) => w && (w.s || w.t));
const watching = () => !list.q && list.groups.length === 1 && list.groups[0] === "stock-market" && watch.length > 0;
// Search (the box on Home, or 🔍 in the top bar): every story of the last days, by words in its headline and
// summary. Spellings are forgiven and rare words count most (src/assets/js/search.js).
const searching = () => !!list.q;
const found = (it) => !!list.rank?.tiers.has(it);
const reRank = () => {
  list.rank = rank(list.loaded.filter((it) => !it.old), list.query || (list.query = parseQuery(list.q)));
  // older stories are weighed by old.js; those that the reader asked for at the end of the list stay below the others
  for (const it of list.loaded) if (it.old) list.rank.tiers.set(it, olderNow().below ? it.tier / 100 : it.tier);
};
// company news is often in Business, so the Stocks box looks there too
const loadGroups = () => (watching() ? ["stock-market", "business"] : list.groups);

function keyFor(tab, group) {
  if (tab === "world") return `world/${group}`;
  if (tab === "country") return `in/${group}`;
  if (!loc || loc.c !== "in") return null;
  if (tab === "state") return `s-${loc.s}/${group}`;
  return loc.d ? `d/${loc.s}/${loc.d}` : null;
}
function keysFor(tab) {
  if (searching()) return ["search"]; // data/<lang>/search/<day>.json: all stories of a day
  if (PLACE_KEY_TABS.has(tab)) {
    const k = keyFor(tab, "all");
    return k ? [k] : [];
  }
  const gs = loadGroups();
  return [...new Set((gs.length ? gs : ["all"]).map((g) => keyFor(tab, g)).filter(Boolean))];
}
const inGroups = (it) => {
  const gs = loadGroups();
  return !gs.length || gs.some((g) => it.g?.includes(g));
};

// Search results by tab: World = all news, Country = all of India, State/District = the reader's area
function inTab(it, tab) {
  if (tab === "world") return true;
  if (tab === "country") return it.sc !== "world";
  if (!loc || loc.c !== "in") return false;
  return tab === "state" ? ofState(it) : ofDistrict(it);
}
// ps: the other districts of a story about several, and the places that only other newspapers with the same news name
const placesOf = (it) => [it.p, ...(it.ps || []).map((x) => x.split("/"))];
const ofState = (it) => placesOf(it).some(([s]) => s === loc.s);
const ofDistrict = (it) => !!loc.d && placesOf(it).some(([s, d]) => s === loc.s && d === loc.d);

function keep(it) {
  const { tab } = list;
  if (searching()) return found(it) && inTab(it, tab);
  if (watching()) {
    // the reader's own stocks: news from every group; Country and World both show India + world news,
    // the place tabs only news from the reader's state / district
    if (!dayWanted(istDay(it.t * 1000))) return false;
    if (PLACE_TABS.has(tab) && !(loc?.c === "in" && ofState(it))) return false;
    if (PLACE_KEY_TABS.has(tab) && !ofDistrict(it)) return false;
  } else if (PLACE_KEY_TABS.has(tab)) {
    if (!inGroups(it)) return false;
  }
  return !watching() || list.ofStock.has(it.i) || matchesWatch(it);
}

// All news about the reader's stocks at once: one small file per listed company (made by the build from every word of
// the stories), and for names typed by the reader that aren't in the list, the search files (all stories of a day).
async function loadWatch(my) {
  const idx = await index();
  Object.assign(list, { keys: [], loaded: [], ids: new Set(), ofStock: new Set(), next: 0, days: [], fill: null });
  if (!idx) return;
  const have = idx.stocks?.[lang] || {};
  const listed = watch.filter((w) => w.s && have[w.s]).map((w) => getJSON(`/data/${lang}/stock/${stockFile(w.s)}.json`));
  const typed = watch.some((w) => !w.s) ? (idx.days.search || []).filter(dayWanted).map((d) => getJSON(`/data/${lang}/search/${d}.json`)) : [];
  for (const [i, f] of (await Promise.all([...listed, ...typed])).entries()) {
    if (my !== gen) return;
    for (const it of f || []) {
      if (i < listed.length) list.ofStock.add(it.i);
      if (list.ids.has(it.i)) continue;
      list.ids.add(it.i);
      list.loaded.push(it);
    }
  }
}

// Stock names must stand on their own ("Tata" is not found inside "Tatanagar").
// Words in CAPITALS (TCS, ITC, SBI) must match exactly. No look-behind, so older iPhones work too.
const EDGE = "[^\\p{L}\\p{M}\\p{N}]";
const reEsc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function wordTests(words) {
  const exact = words.filter((w) => /[A-Z]/.test(w) && !/[a-z]/.test(w));
  const loose = words.filter((w) => !exact.includes(w));
  const mk = (ws, flags) => {
    try {
      // in front: not a letter, digit or hyphen ("self-reliance" is not Reliance); after: not a letter or digit
      return new RegExp(`(?:^|[^\\p{L}\\p{M}\\p{N}-])(?:${ws.join("|")})(?=$|${EDGE})`, flags);
    } catch {
      return null;
    }
  };
  return [loose.length ? mk(loose, "iu") : null, exact.length ? mk(exact, "u") : null].filter(Boolean);
}
let stocksList = null;
const stocksData = async () => (stocksList ||= (await getJSON("/data/stocks.json")) || []);
async function watchEntries() {
  const all = await stocksData();
  const own = (t) => ({ en: t, hi: t, k: [reEsc(t)] });
  return watch.map((w) => (w.s ? all.find((x) => x.s === w.s) || own(w.s) : own(w.t)));
}
let watchTests = [];
const matchesWatch = (it) => {
  const text = [it.h, it.x || "", it.s || ""].join(" \n ");
  return watchTests.some((r) => r.test(text));
};

// what the reader opens most (kept only on their own phone)
const profile = store.get("prof", { g: {}, w: {}, at: Date.now() });
const STOP = new Set("the and for with from that this have has are was were will after over into about news what when where which बाद लिए में से की का के को पर और है हैं था थी थे ने एक यह वह भी तो ही".split(" "));
const tokens = (s) => String(s).toLowerCase().replace(/[^a-z0-9ऀ-ॿ\s]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
function learn(it) {
  if (!it) return;
  const days = (Date.now() - profile.at) / 86400e3;
  if (days > 1) {
    const f = 0.97 ** days;
    for (const m of [profile.g, profile.w]) for (const k in m) if ((m[k] *= f) < 0.2) delete m[k];
    profile.at = Date.now();
  }
  for (const g of it.g || []) profile.g[g] = (profile.g[g] || 0) + 1;
  for (const w of tokens(it.h)) profile.w[w] = (profile.w[w] || 0) + 1;
  const words = Object.entries(profile.w).sort((a, b) => b[1] - a[1]).slice(0, 400);
  profile.w = Object.fromEntries(words);
  store.set("prof", profile);
}
const relevance = (it, now) => (it.g || []).reduce((n, g) => n + (profile.g[g] || 0) * 2, 0) + tokens(it.h).reduce((n, w) => n + (profile.w[w] || 0), 0) + Math.max(0, 3 - (now - it.t * 1000) / 8 / 3600e3);

function order(items) {
  const arr = [...items];
  const now = Date.now();
  arr.forEach((it) => delete it.big);
  switch (list.sort) {
    case "important":
      return arr.sort((a, b) => b.m - a.m || b.t - a.t);
    case "relevant":
      return arr.sort((a, b) => relevance(b, now) - relevance(a, now) || b.t - a.t);
    case "big": {
      arr.sort((a, b) => b.t - a.t);
      const newest = arr[0]?.t || 0;
      const top = arr.filter((it) => it.m >= 6 && newest - it.t < 6 * 3600).sort((a, b) => b.m - a.m || b.t - a.t).slice(0, 3);
      top.forEach((it) => (it.big = true));
      return [...top, ...arr.filter((it) => !top.includes(it))];
    }
    default:
      return arr.sort((a, b) => b.t - a.t);
  }
}
// A search: the stories with more of the words first, each part in the reader's order (newest first, …).
// Other websites' news (found for the same words) joins the first part, by time.
function arrange(items) {
  // a district with little news: its own stories first, then its state's
  if (list.fill) return [...order(items.filter(ofDistrict)), ...order(items.filter((it) => !ofDistrict(it)))];
  const ext = extItems(items);
  if (!searching() || !list.rank) return order([...items, ...ext]);
  const by = new Map();
  for (const it of items) {
    const t = list.rank.tiers.get(it) || 0;
    if (!by.has(t)) by.set(t, []);
    by.get(t).push(it);
  }
  if (ext.length) {
    const top = by.size ? Math.max(...by.keys()) : 0;
    (by.get(top) || by.set(top, []).get(top)).push(...ext);
  }
  return [...by.keys()].sort((a, b) => b - a).flatMap((t) => order(by.get(t)));
}

// ---------- older days: the ones before the last 7 ----------
// The website keeps them in small compressed files, and old.js reads these. It is loaded only when the reader picks an
// old day, taps "Older news" at the end of a list, or searches. In list.days an older day is a function that reads it.
let oldDays = []; // the older days the website has, newest first
let firstDay = ""; // the first day it has news of
let allDays = 0; // how many days it has in all
function knowDays(idx) {
  if (!idx || idx.old === oldDays) return;
  oldDays = idx.old || [];
  const days = [...(idx.days.search || []), ...oldDays];
  allDays = days.length;
  firstDay = days[days.length - 1] || "";
  syncControls();
}
let oldJs = null;
const oldNews = () =>
  (oldJs ||= import("./old.js")
    .catch(() => import(`./old.js?${Date.now()}`)) // (a browser may remember that it could not be loaded)
    .then((old) => (old.start(base), old))
    .catch((e) => {
      oldJs = null;
      throw e;
    }));
const picked = () => list.day === "pick" || list.day === "range";
const finding = () => searching() || watching(); // older news is found by words, not day by day

// What the button "Older news" does in the open list. left: the older days it can still go on with, asked: a search
// has looked for older news (below: with the button), failed: what could not be read (no internet), none: it looked back
// to this day in vain
const older = { of: null };
function olderNow() {
  if (older.of !== list.days) Object.assign(older, { of: list.days, left: list.day === "all" && !finding() ? [...oldDays] : [], asked: false, below: false, busy: false, failed: [], none: "" });
  return older;
}
function olderStep(read) {
  return async function step() {
    const { days } = list;
    if (!list.loaded.length && !older.busy) $("[data-lists]")?.classList.add("is-busy");
    try {
      return await read(await oldNews());
    } catch {
      if (days === list.days) olderNow().failed.push(step);
      return [];
    }
  };
}
// (the District tab reads the district's list; its stories in the chosen groups are those that are also in these lists)
const olderRows = (old, day, keys) => old.dayRows(day, keys, lang, PLACE_KEY_TABS.has(list.tab) ? list.groups.map((g) => keyFor("state", g)) : []);
const olderDay = (day, keys) => olderStep((old) => olderRows(old, day, keys));
function pickedOlder(idx, keys) {
  knowDays(idx);
  return picked() && !finding() && keys.length ? oldDays.filter(dayWanted).map((d) => olderDay(d, keys)) : [];
}
// finds the older stories for a search or for the reader's own stocks; they are read some at a time
function findOlder() {
  const { days, ofStock } = list;
  return olderStep(async (old) => {
    const place = PLACE_TABS.has(list.tab) ? (list.tab === "state" ? loc.s : `${loc.s}/${loc.d}`) : "";
    const found = searching() ? await old.search(list.query, place, dayWanted) : await old.stocks(watch.filter((w) => w.s).map((w) => stockFile(w.s)), watch.filter((w) => !w.s).map((w) => parseQuery(w.t)), dayWanted);
    if (days !== list.days) return []; // the reader has opened another list meanwhile
    const read = (some) => async () => {
      const its = await some(lang);
      its.forEach((it) => ofStock.add(it.i));
      return its;
    };
    days.splice(list.next, 0, ...found.map((some) => olderStep(read(some))));
    list.span = period(true);
    return [];
  });
}
// The days of the open list, for "No news about … in the last 7 days"
function period(withOlder) {
  if (list.day === "all") return allDays - (withOlder ? 0 : oldDays.length);
  const [a, b] = { today: [today(), today()], yesterday: [shiftDay(today(), -1), shiftDay(today(), -1)], pick: [list.date, list.date], range: fromTo() }[list.day];
  return T[lang].onDays(a, b);
}

// The button at the end of the list
function showOlder() {
  const more = $("[data-more]");
  if (!more) return;
  let box = $("[data-older]");
  if (!box) {
    box = D.createElement("div");
    box.dataset.older = "";
    box.innerHTML = `<p class="empty"></p><button type="button" class="btn btn--more"></button>`;
    $("button", box).addEventListener("click", goOlder);
    more.before(box);
  }
  const L = T[lang];
  const o = olderNow();
  const btn = $("button", box);
  $("[data-lists]").classList.remove("is-busy");
  if (o.busy || o.failed.length) more.hidden = true;
  if (o.failed.length && !list.items.length) $("[data-lists] .empty")?.remove(); // (not "No news": it could not be read)
  const next = finding() ? !o.asked && oldDays.some(dayWanted) && keyFor(list.tab, "all") : o.left.length && list.keys.length;
  box.hidden = !list.ready || !!list.loading || !more.hidden || !(o.busy || o.failed.length || next);
  btn.disabled = o.busy;
  btn.textContent = o.busy ? (searching() ? L.searching : L.loading) : o.failed.length ? L.retry : searching() && !picked() ? L.searchOlder(allDays) : L.older;
  $("p", box).textContent = o.busy ? "" : o.failed.length ? L.olderFail : o.none ? L.olderNone(o.none) : "";
}
async function goOlder(tap) {
  const o = olderNow();
  const { days } = list;
  if (o.busy) return;
  const had = list.items.length;
  o.busy = true;
  o.none = "";
  showOlder();
  if (o.failed.length) days.splice(list.next, 0, ...o.failed.splice(0));
  else if (finding()) {
    o.asked = true;
    o.below = !!tap && had > 0;
    days.push(findOlder());
  }
  // days without news for this list are skipped, but not more than 10 at once
  for (let i = 0; i < 10 && list.items.length === had && !o.failed.length; i++) {
    if (list.next === days.length) {
      if (!o.left.length) break;
      o.none = o.left.shift();
      days.push(olderDay(o.none, list.keys));
    }
    await more();
    if (days !== list.days) return; // the reader has opened another list meanwhile
  }
  if (list.items.length > had || o.failed.length || !o.left.length) o.none = "";
  o.busy = false;
  redraw();
  if (searching()) drawOx();
}
// By itself: a search that finds little in the last 7 days, and the reader's own stocks on an old day
const wantsOlder = () => finding() && (searching() || picked()) && !olderNow().asked && oldDays.some(dayWanted) && keyFor(list.tab, "all") && list.items.filter((it) => !it.web).length < 10;
// (key) => how many stories a list has on the older days that are open
async function olderCounts() {
  const days = picked() ? oldDays.filter(dayWanted) : [];
  const counts = days.length ? await oldNews().then((old) => Promise.all(days.map(old.counts))).catch(() => []) : [];
  return (key) => counts.reduce((n, count) => n + count(key), 0);
}

const today = () => istDay(Date.now());
const shiftDay = (day, n) => istDay(Date.parse(`${day}T12:00:00+05:30`) + n * 86400e3);

const fromTo = () => [list.from, list.to].sort(); // "Pick dates…" (they may be chosen the wrong way round)

function dayWanted(d) {
  if (list.day === "today") return d === today();
  if (list.day === "yesterday") return d === shiftDay(today(), -1);
  if (list.day === "pick") return d === list.date;
  if (list.day === "range") return d >= fromTo()[0] && d <= fromTo()[1];
  return true;
}

const daysOf = (idx, keys) => [...new Set(keys.flatMap((k) => idx.days[k] || []))].sort().reverse().filter(dayWanted).concat(pickedOlder(idx, keys));
async function loadDays(my = gen) {
  const idx = await index();
  if (my !== gen) return; // (the reader was faster than the network, and wants another list now)
  const keys = keysFor(list.tab);
  Object.assign(list, { keys, loaded: [], ids: new Set(), next: 0, days: [], fill: null });
  if (!idx) return;
  list.days = daysOf(idx, keys);
  // one day first (small and fast); a second one only when the first is nearly empty.
  // For the reader's own stocks: older days too, until enough news about them is found.
  await loadMore(1);
  if (my !== gen) return;
  if (searching()) {
    // a search keeps reading older days until it has a page of results (the words are weighed again each time)
    for (reRank(); my === gen && list.loaded.filter(keep).length < 30 && list.next < list.days.length; reRank()) await loadMore(1);
    return;
  }
  const want = watching() ? 15 : 40;
  while (list.loaded.filter(keep).length < want && list.next < list.days.length && (watching() || list.next < 2)) await loadMore(1);
  if (list.tab === "district" && loc?.c === "in" && keys === list.keys) await fillFromState(idx);
}

// The District tab when the district has little news (fewer than 5 stories for the chosen days and groups): its state's
// newest stories follow below its own, under "More from Rajasthan", and the button "More news" goes on with the state's.
async function fillFromState(idx) {
  const { keys } = list;
  const few = (n) => list.loaded.filter(keep).length < n;
  if (few(5)) await loadMore(list.days.length); // first the district's other days
  const P = await placesData();
  if (keys !== list.keys || !few(5)) return; // (another list was opened meanwhile, or enough news after all)
  const more = keysFor("state");
  Object.assign(list, { keys: more, days: daysOf(idx, more), next: 0, fill: P?.states?.[loc.s] || {} });
  while (more === list.keys && few(40) && list.next < Math.min(2, list.days.length)) await loadMore(1);
}

async function loadMore(n = 1) {
  const idx = await index();
  const keys = list.keys;
  // (never two older days at once: they are bigger)
  const take = list.days.slice(list.next, list.next + n).filter((d, i, all) => typeof all[i - 1] !== "function");
  list.next += take.length;
  const read = async (d) => {
    if (typeof d === "function") return [await d()];
    const got = await Promise.all(keys.filter((k) => idx?.days[k]?.includes(d)).map((k) => getJSON(`/data/${lang}/${k}/${d}.json`)));
    // (gone: this page was open over midnight, and the day is one of the older days now)
    return got.some(Boolean) ? got : [await oldNews().then((old) => olderRows(old, d, keys)).catch(() => null)];
  };
  const files = (await Promise.all(take.map(read))).flat();
  if (keys !== list.keys) return; // the reader switched to other groups meanwhile
  // a story in two picked groups is shown once
  for (const f of files) {
    for (const it of f || []) {
      if (list.ids.has(it.i)) continue;
      list.ids.add(it.i);
      list.loaded.push(it);
    }
  }
}

function emptyHTML() {
  const L = T[lang].place;
  const ask = (text, btn) => `${esc(text)}<br><button type="button" class="btn" data-set-place aria-haspopup="dialog">${esc(btn)}</button>`;
  if (list.loading) return esc(T[lang].searching);
  if (PLACE_TABS.has(list.tab)) {
    if (!loc) return asking ? esc(L.finding) : ask(L.unknown, L.setYours);
    if (loc.c !== "in") return ask(L.abroad, L.setIndia);
    if (!loc.d && list.tab === "district") return ask(L.noDistrict, L.setDistrict);
  }
  if (searching()) return esc(T[lang].noResults(list.q, list.span || 1));
  // "No news about TCS in the last 3 days."
  if (watching()) return esc(list.watchNames && list.span ? T[lang].noStockNewsDays(list.watchNames, list.span) : T[lang].noStockNews);
  return esc(T[lang].empty);
}

function adSlot() {
  const client = B.dataset.adClient;
  const slot = B.dataset.adInfeed;
  const div = D.createElement("div");
  div.className = "ad ad--feed";
  if (client && slot) {
    div.innerHTML = `<span class="ad__label">${esc(T[lang].adLabel)}</span><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(client)}" data-ad-slot="${esc(slot)}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
  } else {
    div.classList.add("ad--empty");
    div.hidden = !previewAds;
  }
  return div;
}

function ensureDynamicList() {
  const box = $("[data-lists]");
  let el = $(".list[data-dyn]", box);
  if (!el) {
    box.innerHTML = "";
    el = D.createElement("div");
    el.className = "list";
    el.dataset.dyn = "1";
    // chunks of stories with ad spots between them; re-sorting fills the chunks again but keeps the ads
    el.append(D.createElement("div"), adSlot(), D.createElement("div"), adSlot(), D.createElement("div"));
    [...el.children].filter((c) => !c.classList.contains("ad")).forEach((c) => (c.className = "list__chunk"));
    box.append(el);
    pushAds();
  }
  list.dynamic = true;
  return el;
}

function render() {
  const el = ensureDynamicList();
  el.lang = lang;
  const chunks = $$(".list__chunk", el);
  // while a search reads its files: "Searching…" (not the old stories, and not "No news" yet)
  const shown = list.loading ? [] : list.items.slice(0, list.shown);
  const ctx = rctx();
  // "More from Rajasthan" stands before the first story that is not from the reader's district (see fillFromState)
  const cut = list.fill ? shown.findIndex((it) => !ofDistrict(it)) : -1;
  const heading = `<h2 class="list__more">${esc(T[lang].place.moreFrom(list.fill?.[lang] || T[lang].tabs.state))}</h2>`;
  const html = (from, to) => shown.slice(from, to).map((it, i) => (from + i === cut ? heading : "") + itemHTML(it, lang, ctx)).join("");
  chunks[0].innerHTML = (shown.length && cut ? "" : `<p class="empty">${emptyHTML()}</p>`) + html(0, 6);
  chunks[1].innerHTML = html(6, 18);
  chunks[2].innerHTML = html(18);
  $$(".ad", el).forEach((a, i) => (a.style.display = shown.length > (i === 0 ? 6 : 18) ? "" : "none"));
  const more = $("[data-more]");
  if (more) more.hidden = !!list.loading || (searching() && !shown.length) || !(list.items.length > list.shown || list.next < list.days.length);
  seeMore();
}

let gen = 0; // only the newest request draws the list (taps on group buttons can be quick)
async function loadAndRender() {
  if (!view?.tab) return;
  const my = ++gen;
  if (PLACE_TABS.has(list.tab) && !loc) {
    const guessed = guessFromInternet();
    render();
    await guessed;
    showPlace();
    if (my !== gen) return;
  }
  outside(); // other news websites (slow), at the same time as our own files; hidden when not searching
  if (searching()) {
    list.query = parseQuery(list.q);
    list.rank = null;
    watchTests = [];
    list.loading = my;
    render();
    knowDays(await index());
    list.span = period();
    await loadDays(my);
    if (list.loading === my) list.loading = 0;
  } else if (watching()) {
    const entries = await watchEntries();
    watchTests = wordTests(entries.flatMap((w) => w.k));
    list.watchNames = entries.map((w) => (lang === "hi" ? w.hi || w.en : w.en || w.hi)).join(", ");
    knowDays(await index());
    list.span = period();
    await loadWatch(my);
  } else {
    watchTests = [];
    await loadDays(my);
  }
  if (my !== gen) return;
  list.loading = 0;
  list.items = arrange(list.loaded.filter(keep));
  list.shown = 30;
  list.ready = true;
  list.loadedFor = searching() ? list.q : null;
  listSig = sigOf(list.items);
  render();
  if (searching()) drawOx(); // other websites' news that arrived meanwhile: its simple headlines
  if (wantsOlder()) goOlder();
}

// A nearly empty tab points to the tab with the most stories for the same groups:
// "See 94 stories in Country →"
async function seeMore() {
  showOlder();
  let el = $("[data-seemore]");
  if (!el) {
    const box = $("[data-lists]");
    if (!box) return;
    el = D.createElement("p");
    el.className = "seemore";
    el.dataset.seemore = "";
    box.after(el);
  }
  el.hidden = true;
  if (!list.ready || watching() || list.items.length >= 5 || list.next < list.days.length) return;
  if (PLACE_TABS.has(list.tab) && !loc) return;
  let count;
  if (searching()) {
    // the search results of the other tabs are already here
    count = (tab) => list.loaded.filter((it) => found(it) && inTab(it, tab)).length;
  } else {
    const idx = await index();
    const n = idx?.n?.[lang];
    if (!n) return;
    const gs = list.groups.length ? list.groups : ["all"];
    const olderIn = await olderCounts();
    count = (tab) =>
      gs
        .map((g) => keyFor(tab, g))
        .filter(Boolean)
        .reduce((sum, k) => sum + olderIn(k) + (idx.days[k] || []).reduce((s, d, i) => s + (dayWanted(d) ? n[k]?.[i] || 0 : 0), 0), 0);
  }
  let best = null;
  for (const tab of ["state", "country", "world"]) {
    if (tab === list.tab || (tab === "state" && loc?.c !== "in")) continue;
    const c = count(tab);
    if (c > list.items.length && (!best || c > best.c)) best = { tab, c };
  }
  if (!best) return;
  el.lang = lang;
  el.innerHTML = `<a href="${esc(pathFor(best.tab))}" data-tab-link="${best.tab}">${esc(T[lang].seeMore(best.c, T[lang].tabs[best.tab]))}</a>`;
  el.hidden = false;
}
D.addEventListener("click", (e) => {
  const a = e.target.closest("[data-tab-link]");
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  setTab(a.dataset.tabLink);
});

async function more() {
  const { days } = list;
  const had = list.items.length;
  // days that have nothing for this list are skipped, but not more than 10 at once
  for (let i = 0; i < 10 && list.items.length === had && had <= list.shown && list.next < list.days.length && !olderNow().failed.length; i++) {
    await loadMore(1);
    if (days !== list.days) return; // the reader has opened another list meanwhile
    if (searching()) reRank();
    // newly loaded (older) stories go below the ones already shown
    const known = new Set(list.items.map((i) => i.i));
    list.items.push(...arrange(list.loaded.filter((it) => !known.has(it.i) && keep(it))).filter((it) => !known.has(it.i)));
  }
  list.shown += 30;
  redraw();
}
// the list drawn again, with its open stories still open (so nothing on the screen jumps)
function redraw() {
  const open = $$(".it.is-open").map((a) => a.dataset.id);
  render();
  for (const id of open) {
    const art = $$(".it").find((a) => a.dataset.id === id);
    if (art) openItem(art, false);
  }
}
let busy = null; // the list (its days) that is loading more stories just now
async function onMore() {
  const { days } = list;
  if (busy === days || list.loading) return;
  busy = days;
  if (!list.dynamic) {
    // the page's own list becomes a list drawn from the data files, then grows
    list.items = arrange(list.loaded.filter(keep));
    list.shown = 30;
    redraw();
  }
  await more();
  if (busy === days) busy = null;
}
$("[data-more]")?.addEventListener("click", async () => {
  await onMore();
  if (searching()) drawOx(); // more of the other websites' news now shows: write its headlines simply too
});
if ("IntersectionObserver" in window && $("[data-more]")) {
  new IntersectionObserver((e) => e[0].isIntersecting && !$("[data-more]").hidden && list.ready && onMore(), { rootMargin: "300px" }).observe($("[data-more]"));
}

// sort and day menus (one set per language; keep both in step)
function syncControls() {
  $$("[data-sort]").forEach((s) => (s.value = list.sort));
  $$("[data-day]").forEach((s) => (s.value = list.day));
  const max = today();
  const min = firstDay || shiftDay(max, -6);
  if (picked() && oldDays.length) oldNews().catch(() => {}); // (ready when the reader has chosen the day)
  $$("[data-date]").forEach((i) => (i.hidden = list.day !== "pick"));
  $$("[data-range]").forEach((r) => (r.hidden = list.day !== "range"));
  for (const [sel, key] of [["[data-date]", "date"], ["[data-from]", "from"], ["[data-to]", "to"]]) {
    $$(sel).forEach((i) => {
      // (only what is new: a date that is just being typed with a keyboard would be lost)
      for (const [k, v] of [["max", max], ["min", min], ["value", list[key]]]) if (v && i[k] !== v) i[k] = v;
    });
  }
}
$$("[data-sort]").forEach((s) =>
  s.addEventListener("change", () => {
    list.sort = s.value;
    store.set("sort", list.sort);
    syncControls();
    list.items = arrange(list.loaded.filter(keep));
    list.shown = 30;
    render();
  }),
);
$$("[data-day]").forEach((s) =>
  s.addEventListener("change", () => {
    list.day = s.value;
    if (list.day === "pick" && !list.date) list.date = today();
    if (list.day === "range" && !list.from) {
      list.from = shiftDay(today(), -2);
      list.to = today();
    }
    syncControls();
    loadAndRender();
  }),
);
// one day, or a range of days: From … To
$$("[data-date], [data-from], [data-to]").forEach((i) =>
  i.addEventListener("change", () => {
    if (i.validity.badInput || i.value.startsWith("0")) return; // only half typed (the year 0002)
    const key = i.hasAttribute("data-from") ? "from" : i.hasAttribute("data-to") ? "to" : "date";
    list[key] = i.value || list[key]; // (a field that was emptied gets its day back)
    syncControls();
    loadAndRender();
  }),
);

// The web address of a list: /cricket/world/, or /all/world/?g=cricket,business for several groups
function pagePath(gs, tab) {
  if (gs.length === 1) return tab === "country" ? `${base}/${gs[0]}/` : `${base}/${gs[0]}/${tab}/`;
  const p = tab === "country" ? `${base}/` : `${base}/all/${tab}/`;
  return gs.length > 1 ? `${p}?g=${gs.map(encodeURIComponent).join(",")}` : p;
}
// tabs switch without loading a new page
function setTab(tab, push = true) {
  list.tab = tab;
  store.set("tab", tab);
  $$(".tab").forEach((t) => {
    const on = t.dataset.tab === tab;
    t.classList.toggle("is-on", on);
    on ? t.setAttribute("aria-current", "page") : t.removeAttribute("aria-current");
  });
  if (push) history.pushState({ tab, groups: list.groups, q: list.q }, "", pathFor(tab));
  loadAndRender();
}
$$(".tab").forEach((t) =>
  t.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    if (t.dataset.tab !== list.tab) setTab(t.dataset.tab);
  }),
);
addEventListener("popstate", (e) => {
  if (!e.state?.tab) return;
  if (Array.isArray(e.state.groups)) {
    list.groups = cleanGroups(e.state.groups);
    list.q = e.state.q || "";
    showGroups();
  }
  setTab(e.state.tab, false);
});

// ---------- group buttons: tap to add a group, tap again to remove it; Home = all news ----------
function chipLabel(g) {
  const a = chipEls.find((x) => x.dataset.g === g);
  if (!a) return "";
  const [icon, ...names] = [...a.children];
  return `${icon.outerHTML} ${names.map((n) => n.outerHTML).join("")}`;
}
function showGroups() {
  const on = new Set(list.groups);
  for (const a of chipEls) {
    const pressed = a.dataset.g === "all" ? on.size === 0 : on.has(a.dataset.g);
    a.classList.toggle("is-on", pressed);
    a.setAttribute("aria-pressed", String(pressed));
    a.removeAttribute("aria-current");
  }
  // the heading: "🏏 Cricket + 💼 Business", or "🔍 News about “…”" for a search
  const same = !searching() && list.groups.join() === pageGroups.join();
  const h1 = $(".pagehead h1");
  if (h1) {
    h1.dataset.orig ??= h1.innerHTML;
    h1.innerHTML = searching()
      ? `🔍 <span class="l-hi" lang="hi">${esc(T.hi.searchTitle(list.q))}</span><span class="l-en" lang="en">${esc(T.en.searchTitle(list.q))}</span>`
      : same
        ? h1.dataset.orig
        : list.groups.length
          ? list.groups.map(chipLabel).join(" + ")
          : `<span class="l-hi" lang="hi">${esc(T.hi.all)}</span><span class="l-en" lang="en">${esc(T.en.all)}</span>`;
  }
  const about = $(".pagehead__about");
  if (about) about.hidden = !same;
  $$(".tab").forEach((t) => t.setAttribute("href", pathFor(t.dataset.tab)));
  stockBox();
  searchBox();
  fitGroups();
  showTrends();
}
// the address of a list, or of a search: /?q=cockroach%20janta%20party
const pathFor = (tab) => (searching() ? `${pagePath([], tab)}?q=${encodeURIComponent(list.q)}` : pagePath(list.groups, tab));
if (view?.tab) {
  for (const a of chipEls) {
    a.setAttribute("role", "button");
    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault();
      const g = a.dataset.g;
      if (searching()) {
        // a group button during a search: leave the search and show that group
        list.q = "";
        list.groupsBefore = null;
        list.groups = [];
      }
      list.groups = g === "all" ? [] : list.groups.includes(g) ? list.groups.filter((x) => x !== g) : [...list.groups, g];
      store.set("groups", list.groups);
      showGroups();
      history.replaceState({ tab: list.tab, groups: list.groups }, "", pagePath(list.groups, list.tab));
      closePop();
      loadAndRender();
    });
  }
}

// One line of buttons; "More" shows all of them, "Less" one line again. Picked buttons always show.
// Used for the group buttons and for the "Trending" topics. `fixed`: things on the line that always stay.
function fitRow(row, chips, btn, open, fixed = []) {
  if (!row || !btn || !chips.length) return;
  chips.forEach((a) => (a.hidden = false));
  btn.hidden = false;
  btn.setAttribute("aria-expanded", String(open));
  row.classList.toggle("is-open", open);
  if (open) return;
  const cs = getComputedStyle(row);
  const gap = parseFloat(cs.columnGap) || 6;
  const room0 = row.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - fixed.reduce((s, f) => s + (f?.offsetWidth || 0) + gap, 0);
  const w = new Map(chips.map((a) => [a, a.offsetWidth]));
  if (chips.reduce((s, a) => s + w.get(a) + gap, -gap) <= room0) {
    btn.hidden = true; // all of them fit on one line
    return;
  }
  let room = room0 - btn.offsetWidth - gap;
  const show = new Set(chips.filter((a) => a.classList.contains("is-on")));
  for (const a of show) room -= w.get(a) + gap;
  for (const a of chips) {
    if (show.has(a)) continue;
    if (w.get(a) + gap > room) break;
    room -= w.get(a) + gap;
    show.add(a);
  }
  chips.forEach((a) => (a.hidden = !show.has(a)));
}
const gnav = $(".gnav__in");
const moreGroupsBtn = $("[data-more-groups]");
let groupsOpen = false;
const fitGroups = () => fitRow(gnav, chipEls, moreGroupsBtn, groupsOpen);
moreGroupsBtn?.addEventListener("click", () => {
  groupsOpen = !groupsOpen;
  fitGroups();
});

// "🔥 Trending": what India searches on Google right now (from the build); a tap searches our news for it
const trendRow = $(".trend__in");
const trendChips = $$("[data-trend]");
const moreTrendsBtn = $("[data-more-trends]");
let trendsOpen = false;
function showTrends() {
  if (!trendChips.length) return;
  const q = list.q ? foldText(list.q) : "";
  for (const a of trendChips) {
    const on = !!q && foldText(a.dataset.trend) === q;
    a.classList.toggle("is-on", on);
    on ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current");
  }
  fitRow(trendRow, trendChips, moreTrendsBtn, trendsOpen, [$(".trend__label", trendRow)]);
}
for (const a of trendChips) {
  a.addEventListener("click", (e) => {
    if (!view?.tab || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    runSearch(a.dataset.trend);
  });
}
moreTrendsBtn?.addEventListener("click", () => {
  trendsOpen = !trendsOpen;
  showTrends();
});

let fitFrame = 0;
addEventListener("resize", () => {
  cancelAnimationFrame(fitFrame);
  fitFrame = requestAnimationFrame(() => {
    fitGroups();
    showTrends();
  });
});
D.fonts?.ready.then(() => {
  fitGroups();
  showTrends();
});

// ---------- the Stocks box (when Stocks is the only group picked) ----------
// One search bar: on the Stocks page the news search box also suggests stock names; picking one follows that stock.
const stockView = () => !!view?.tab && !searching() && list.groups.length === 1 && list.groups[0] === "stock-market";
function stockBox() {
  const show = stockView();
  let box = $("[data-stocks]");
  if (!show) {
    if (box) box.hidden = true;
    closeSuggest();
    return;
  }
  const sb = searchBox(true);
  if (sb) sb.hidden = false;
  if (!box) {
    box = D.createElement("div");
    box.className = "stk";
    box.dataset.stocks = "";
    box.innerHTML = `<div class="stk__list" data-stk-list></div>`;
    ((sb && !sb.hidden && sb) || $(".tabs") || $("[data-lists]"))?.[sb ? "after" : "before"](box);
    wireStockBox(box);
  }
  box.hidden = false;
  drawWatch();
}
async function drawWatch() {
  const box = $("[data-stocks]");
  if (!box || box.hidden) return;
  const L = T[lang];
  const entries = watch.length ? await watchEntries() : [];
  const name = (w) => (lang === "hi" ? w.hi || w.en : w.en || w.hi);
  $("[data-stk-list]", box).innerHTML = entries.length
    ? `<span class="stk__only">${esc(L.stockOnly)}</span>${entries
        .map((w, i) => `<span class="stk__pill">${esc(name(w))}<button type="button" data-stk-x="${i}" aria-label="${esc(`${L.stockRemove}: ${name(w)}`)}">✕</button></span>`)
        .join("")}${entries.length > 1 ? `<button type="button" class="stk__clear" data-stk-clear>${esc(L.stockClear)}</button>` : ""}`
    : "";
}
function setWatch(next) {
  watch = next;
  store.set("stocks", watch);
  drawWatch();
  loadAndRender();
}
// the stock suggestions under the search box
function suggestList() {
  const form = $("[data-search]");
  if (!form) return null;
  let ul = $("[data-stk-sug]", form);
  if (!ul) {
    ul = D.createElement("ul");
    ul.className = "stk__sug";
    ul.id = "stk-sug";
    ul.setAttribute("role", "listbox");
    ul.dataset.stkSug = "";
    ul.hidden = true;
    form.append(ul);
  }
  return ul;
}
function closeSuggest() {
  const ul = $("[data-stk-sug]");
  if (ul) ul.hidden = true;
  $("[data-search-in]")?.setAttribute("aria-expanded", "false");
}
async function suggest(q) {
  const ul = suggestList();
  const input = $("[data-search-in]");
  if (!ul || !input) return;
  q = q.trim();
  if (!q || !stockView()) return closeSuggest();
  const lq = q.toLowerCase();
  const have = new Set(watch.map((w) => w.s).filter(Boolean));
  const score = (s) => {
    const names = [s.en, s.hi, s.s, ...s.k].map((x) => String(x).toLowerCase());
    return names.some((x) => x.startsWith(lq)) ? 2 : names.some((x) => x.includes(lq)) ? 1 : 0;
  };
  const hits = (await stocksData())
    .filter((s) => !have.has(s.s))
    .map((s) => [s, score(s)])
    .filter(([, n]) => n)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([s]) => s);
  if (input.value.trim() !== q) return; // the reader kept typing
  const L = T[lang];
  ul.innerHTML =
    hits.map((s) => `<li role="option"><button type="button" data-stk-add="${esc(s.s)}">${esc(lang === "hi" ? s.hi : s.en)}<small>${esc(lang === "hi" ? s.en : s.hi)}</small></button></li>`).join("") +
    `<li role="option"><button type="button" data-stk-free>“${esc(q)}” · ${esc(L.stockAdd)}</button></li>`;
  ul.hidden = false;
  input.setAttribute("aria-expanded", "true");
}
function wireStockBox(box) {
  // the followed stocks: remove one, or all
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.stkX !== undefined) setWatch(watch.filter((_, i) => i !== Number(b.dataset.stkX)));
    else if (b.hasAttribute("data-stk-clear")) setWatch([]);
  });
  // the search box: typing on the Stocks page suggests stocks (Enter still searches the news)
  const form = $("[data-search]");
  const input = $("[data-search-in]");
  if (!form || !input || form.dataset.stocksWired) return;
  form.dataset.stocksWired = "1";
  input.setAttribute("aria-controls", "stk-sug");
  const add = (w) => {
    if (!watch.some((x) => (w.s ? x.s === w.s : x.t?.toLowerCase() === w.t.toLowerCase()))) setWatch([...watch, w]);
    input.value = "";
    closeSuggest();
  };
  input.addEventListener("input", () => stockView() && suggest(input.value));
  input.addEventListener("focus", () => {
    if (!stockView()) return;
    stocksData();
    if (input.value) suggest(input.value);
  });
  input.addEventListener("keydown", (e) => e.key === "Escape" && closeSuggest());
  form.addEventListener("submit", closeSuggest);
  form.addEventListener("click", (e) => {
    const b = e.target.closest("[data-stk-sug] button");
    if (!b) return;
    if (b.dataset.stkAdd) add({ s: b.dataset.stkAdd });
    else if (b.hasAttribute("data-stk-free")) input.value.trim() && add({ t: input.value.trim().slice(0, 40) });
  });
  D.addEventListener("click", (e) => !form.contains(e.target) && closeSuggest());
}

// ---------- the search box (always on Home; on other pages after 🔍 in the top bar) ----------
function searchBox(show = false) {
  if (!view?.tab) return null;
  let box = $("[data-search]");
  if (!box) {
    box = D.createElement("form");
    box.className = "srch";
    box.dataset.search = "";
    box.setAttribute("role", "search");
    box.innerHTML = `<span class="srch__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></span><input type="search" name="q" class="srch__in" data-search-in autocomplete="off" enterkeyhint="search" maxlength="80"><button type="submit" class="srch__go" data-search-go></button>`;
    const head = $(".pagehead");
    if (head) head.after(box);
    else ($(".tabs") || $("[data-lists]"))?.before(box);
    box.addEventListener("submit", (e) => {
      e.preventDefault();
      runSearch($("[data-search-in]", box).value);
    });
    // the ✕ inside the box (or an emptied box) ends the search
    $("[data-search-in]", box).addEventListener("search", (e) => !e.target.value && searching() && runSearch(""));
  }
  const L = T[lang];
  const input = $("[data-search-in]", box);
  input.placeholder = stockView() ? L.stockSearchPh : L.searchPh;
  input.setAttribute("aria-label", L.search);
  $("[data-search-go]", box).textContent = L.search;
  if (D.activeElement !== input) input.value = list.q;
  box.hidden = !(show || searching() || view.group === "all" || !box.hidden);
  return box;
}
function runSearch(q) {
  q = String(q || "").trim().slice(0, 80);
  if (q === list.q) return;
  if (q && !searching()) {
    list.groupsBefore = list.groups; // back to these when the search ends
    list.groups = [];
  }
  if (!q) {
    list.groups = cleanGroups(list.groupsBefore || []);
    list.groupsBefore = null;
  }
  list.q = q;
  showGroups();
  history.replaceState({ tab: list.tab, groups: list.groups, q }, "", pathFor(list.tab));
  closePop();
  loadAndRender();
}
$("[data-search-open]")?.addEventListener("click", (e) => {
  if (!view?.tab || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; // other pages: the link opens Home's search
  e.preventDefault();
  const box = searchBox(true);
  box.hidden = false;
  scrollTo({ top: 0, behavior: "smooth" });
  $("[data-search-in]", box).focus();
});

// ---------- a search on other news websites (below our own results) ----------
// 1. the topic's own news links when it is in "Trending" (Google Trends), 2. headlines from the GDELT Project
// (a free, open news database; slow, and only for English words), 3. a link to the same search on Google News.
const ox = { key: "", state: "", items: [], trend: null, ctrl: null, last: 0, cache: new Map() };
const trendsData = () => getJSON("/data/trends.json");

// The other websites' headlines in the shortest, simplest words: the site's free Cloudflare Worker (worker/rewrite.js)
// asks Google's free Gemma model. Until it answers (or when it can't), the websites' own headlines show.
const REWRITE = B.dataset.rewrite || "";
const SIMPLE_DAYS = 3;
const simple = { got: new Map(), wait: new Set(), pause: 0 };
for (const e of store.get("oxSimple", [])) if (Array.isArray(e) && Date.now() - e[2] < SIMPLE_DAYS * 86400e3) simple.got.set(e[0], [e[1], e[2]]);
const simpleKey = (h, l = lang) => `${l}|${h}`;
const simpleOf = (h) => simple.got.get(simpleKey(h))?.[0] || "";
async function simplify(news) {
  if (!REWRITE || Date.now() < simple.pause) return;
  const l = lang;
  const todo = [...new Set(news.map((n) => n.h).filter((h) => h && !simple.got.has(simpleKey(h, l)) && !simple.wait.has(simpleKey(h, l))))].slice(0, 30);
  if (!todo.length) return;
  todo.forEach((h) => simple.wait.add(simpleKey(h, l)));
  try {
    // text/plain: a "simple" request, so the browser doesn't first ask the Worker for permission
    const r = await fetch(REWRITE, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ lang: l, items: todo }), signal: AbortSignal.timeout?.(25000) });
    const data = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(data?.items)) throw new Error(String(r.status));
    const at = Date.now();
    // "" = keep the website's own; false = no AI had time for it: once more in a minute
    todo.forEach((h, i) => data.items[i] === false || simple.got.set(simpleKey(h, l), [typeof data.items[i] === "string" ? data.items[i] : "", at]));
    if (data.items.includes(false)) simple.pause = at + 60e3;
    store.set("oxSimple", [...simple.got].slice(-400).map(([k, [v, t]]) => [k, v, t]));
  } catch {
    simple.pause = Date.now() + 60e3; // the Worker is busy or away: the websites' own headlines, and again in a minute
  } finally {
    todo.forEach((h) => simple.wait.delete(simpleKey(h, l)));
  }
  if (searching()) drawOx();
}
// Hindi search words in English, for the internet search (the free AI; kept on this phone)
const english = new Map(store.get("oxQ", []));
async function englishFor(q) {
  if (english.has(q)) return english.get(q);
  try {
    const r = await fetch(REWRITE, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ mode: "query", q }), signal: AbortSignal.timeout?.(15000) });
    const data = await r.json().catch(() => null);
    if (!r.ok || typeof data?.q !== "string") return "";
    english.set(q, data.q);
    store.set("oxQ", [...english].slice(-100));
    return data.q;
  } catch {
    return "";
  }
}
// A story from the internet: its paragraph and short answers, written by the free AI from the article when it is opened
const webAnswers = new Map(store.get("oxStory2", []).filter((e) => Array.isArray(e) && Date.now() - e[2] < 3 * 86400e3).map(([k, v, t]) => [k, [v, t]]));
// Being written just now: show(part) is called with every part that is ready, and a second look at the same story
// follows the same answer
const webAsked = new Map();
function webStory(it, show) {
  const k = `${lang}|${it.u}`;
  if (webAnswers.has(k)) return webAnswers.get(k)[0];
  if (!REWRITE) return null;
  let w = webAsked.get(k);
  if (!w) {
    webAsked.set(k, (w = { see: [] }));
    w.job = askStory(it, k, (part) => {
      w.part = part;
      w.see.forEach((f) => f(part));
    }).finally(() => webAsked.delete(k));
  }
  w.see.push(show);
  if (w.part) show(w.part);
  return w.job;
}
// The Worker's answer: one line of JSON for each part of the story while it is written; the last line is the whole story
async function readLines(r, onPart) {
  if (!r.body?.getReader || !/ndjson/.test(r.headers.get("content-type") || "")) return r.json().catch(() => null);
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let rest = "";
  let data = null;
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? "" : dec.decode(value, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop();
    for (const line of lines) {
      data = JSON.parse(line);
      if (data.part) onPart(data.part);
    }
    if (done) return rest.trim() ? JSON.parse(rest) : data; // (the last line may come without its end)
  }
}
async function askStory(it, k, onPart) {
  try {
    const r = await fetch(REWRITE, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ mode: "story", v: 2, s: 1, lang, url: it.u, title: it.h0, ...(it.t0 ? { t: it.t0 } : {}) }), signal: AbortSignal.timeout?.(45000) });
    const data = await readLines(r, onPart);
    if (!r.ok || !Array.isArray(data?.story?.q)) return null;
    webAnswers.set(k, [data.story, Date.now()]);
    store.set("oxStory2", [...webAnswers].slice(-150).map(([key, [v, t]]) => [key, v, t]));
    return data.story;
  } catch {
    return null;
  }
}
async function openWeb(art) {
  const a = $(".it__link", art);
  const it = (list.items || []).find((x) => x.i === art.dataset.id);
  const L = T[lang];
  art.classList.add("is-open");
  a?.setAttribute("aria-expanded", "true");
  const box = D.createElement("div");
  box.className = "it__qa";
  const wait = `<p class="qa__wait">${esc(L.webWriting)}</p>`;
  box.innerHTML = wait;
  box.setAttribute("aria-busy", "true");
  art.append(box);
  // the parts that are ready are shown while the rest is still being written (and stay when the answer breaks off)
  let got = null;
  const show = (x) => storyHTML({ b: x.p, q: x.q }, lang);
  const st = it && (await webStory(it, (part) => (box.innerHTML = show((got = part)) + wait)));
  box.removeAttribute("aria-busy");
  if (!box.isConnected) return; // closed again meanwhile
  const go = `<div class="it__go"><a class="btn btn--go" href="${esc(it?.u || a?.href)}" target="_blank" rel="noopener nofollow">${esc(L.readAt)}${it?.src ? ` ${esc(it.src)}` : ""} ↗</a></div>`;
  const text = st || got;
  box.innerHTML = `${text ? show(text) : ""}${st ? "" : `<p class="qa__coming">${esc(got ? L.webCut : L.webFail)}</p>`}${text ? `<p class="ox__credit">${esc(L.webNote)}</p>` : ""}${go}`;
}
function oxBox() {
  let el = $("[data-ox]");
  if (!el) {
    const after = $("[data-more]") || $("[data-lists]");
    if (!after) return null;
    el = D.createElement("section");
    el.className = "ox";
    el.dataset.ox = "";
    el.hidden = true;
    after.after(el);
  }
  return el;
}
// GDELT's dates: all days = the last 3 months; Today, Yesterday, a day or a range = those days (India time)
function gdeltSpan() {
  const at = (day, add = 0) => new Date(Date.parse(`${day}T00:00:00+05:30`) + add * 86400e3).toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const range = (from, to) => `&startdatetime=${at(from)}&enddatetime=${at(to, 1)}`;
  if (list.day === "today") return range(today(), today());
  if (list.day === "yesterday") return range(shiftDay(today(), -1), shiftDay(today(), -1));
  if (list.day === "pick" && list.date) return range(list.date, list.date);
  if (list.day === "range") return range(...fromTo());
  return "&timespan=3m";
}
async function outside(again = false) {
  const box = oxBox();
  if (!box) return;
  if (!searching()) {
    box.hidden = true;
    ox.ctrl?.abort();
    ox.key = "";
    return;
  }
  let query = parseQuery(list.q);
  let gq = gdeltQuery(query, lang);
  const span = gdeltSpan();
  const key = `${lang}|${list.q}|${span}`;
  if (key === ox.key && !again) return drawOx(); // the same search (another tab): nothing new to fetch
  ox.key = key;
  ox.ctrl?.abort();
  ox.items = [];
  if (!gq && REWRITE) {
    // Hindi letters: the internet search needs English words; the free AI gives them (kept on this phone)
    ox.state = "wait";
    drawOx();
    const en = await englishFor(list.q);
    if (key !== ox.key) return;
    if (en) {
      query = parseQuery(en);
      gq = gdeltQuery(query, lang);
    }
  }
  ox.state = gq ? "wait" : "hindi";
  if (gq && ox.cache.has(key)) {
    ox.items = ox.cache.get(key);
    ox.state = "done";
  }
  const tq = foldText(list.q);
  ox.trend = ((await trendsData()) || []).find((t) => foldText(t.q) === tq) || null;
  if (key !== ox.key) return;
  drawOx();
  if (ox.state !== "wait") return;
  const ctrl = (ox.ctrl = new AbortController()); // aborted when the reader searches something else
  for (let tries = 0; tries < 2; tries++) {
    // GDELT asks for at most one search every 5 seconds from one computer. Its "too many" answer can't be
    // read by the browser (no CORS header), so any failure is tried once more, 5 seconds later.
    const wait = ox.last + 5500 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (ctrl.signal.aborted) return;
    ox.last = Date.now();
    const one = new AbortController();
    const stop = () => one.abort();
    ctrl.signal.addEventListener("abort", stop);
    const timer = setTimeout(stop, 25000);
    try {
      const r = await fetch(gdeltUrl(gq, span), { signal: one.signal });
      if (!r.ok) continue;
      const items = gdeltItems(JSON.parse(await r.text()), query);
      if (ctrl.signal.aborted) return;
      ox.cache.set(key, items);
      ox.items = items;
      ox.state = "done";
      return drawOx();
    } catch {
      if (ctrl.signal.aborted) return;
    } finally {
      clearTimeout(timer);
      ctrl.signal.removeEventListener("abort", stop);
    }
  }
  if (ctrl.signal.aborted) return;
  ox.state = "fail";
  drawOx();
}
// Other websites' news as list items (search only, World and Country tabs: it has no state or district). items: our own
// stories in the list. When the news of a topic's link is on our site, our story is shown, not the link
const extId = (u) => `x${[...u].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;
function extItems(items) {
  if (!searching() || PLACE_TABS.has(list.tab)) return [];
  const ours = new Set(list.loaded.map((it) => it.u).filter(Boolean)); // already on our site, with its answers
  const shown = new Set(items.map((it) => it.i));
  // Google doesn't say when a topic's news came out. Where we know it, it was 1 to 69 hours ago, and half of the news was more
  // than 12 hours old. So news without a time stands below our stories of the last 12 hours, and above the older ones
  const unknown = Math.round(Date.now() / 1000) - 12 * 3600;
  const times = new Map(ox.items.map((n) => [n.u, n.t])); // (GDELT may know the time of a topic's link)
  const seen = new Set();
  const out = [];
  for (const n of [...(ox.trend?.news || []).map((n) => ({ t: times.get(n.u), ...n, tr: 1 })), ...ox.items]) {
    if (!n.u || seen.has(n.u)) continue;
    seen.add(n.u);
    const own = n.our?.[lang];
    if (own ? shown.has(own.i) : ours.has(n.u)) continue;
    const t = (own || n).t || 0;
    if (t ? !dayWanted(istDay(t * 1000)) : list.day !== "all") continue;
    if (own) {
      shown.add(own.i);
      out.push(own);
      continue;
    }
    const s = simpleOf(n.h); // the headline in simple words (the website's own one is the tooltip)
    out.push({ web: 1, tr: n.tr, i: extId(n.u), u: n.u, src: n.src, t: t || unknown, t0: t, h: s || n.h, h0: n.h, ho: s ? n.h : "", g: ["_web"], m: 0, p: [] });
  }
  return out;
}
// The search list drawn again when other websites' news (or its simple headlines) arrives; open stories stay open
let listSig = "";
const sigOf = (items) => items.slice(0, list.shown).map((it) => (it.web ? `${it.i}:${it.h}` : it.i)).join("|");
function refreshList() {
  if (!searching() || list.loading || !list.ready || list.loadedFor !== list.q) return;
  const items = arrange(list.loaded.filter(keep));
  list.items = items;
  const sig = sigOf(items);
  if (sig === listSig) return;
  listSig = sig;
  redraw();
}
function drawOx() {
  const box = oxBox();
  if (!box) return;
  refreshList();
  box.hidden = !searching();
  if (box.hidden) return;
  const L = T[lang];
  const placeTab = PLACE_TABS.has(list.tab);
  const shown = placeTab ? [] : (list.items || []).slice(0, list.shown).filter((it) => it.web);
  if (shown.length) simplify(shown.map((it) => ({ h: it.h0 }))); // asks the Worker for the ones it hasn't written yet
  const simpler = shown.some((it) => simpleOf(it.h0));
  const writing = REWRITE && shown.some((it) => simple.wait.has(simpleKey(it.h0)));
  const msg = placeTab
    ? ""
    : {
        wait: `<p class="ox__msg ox__msg--wait">${esc(L.oxWait)}</p>`,
        fail: `<p class="ox__msg">${esc(L.oxFail)} <button type="button" class="btn btn--small" data-ox-retry>${esc(L.retry)}</button></p>`,
        hindi: `<p class="ox__msg">${esc(L.oxHindi)}</p>`,
      }[ox.state] || "";
  box.lang = lang;
  box.innerHTML = `${msg}
${writing ? `<p class="ox__msg ox__msg--wait">${esc(L.oxSimpleWait)}</p>` : ""}
${simpler ? `<p class="ox__credit">${esc(L.oxSimpleBy)}</p>` : ""}
${shown.some((it) => !it.tr) ? `<p class="ox__credit">${L.oxCredit('<a href="https://www.gdeltproject.org/" target="_blank" rel="noopener">GDELT Project</a>')}</p>` : ""}
<p class="ox__gn"><a class="btn" href="${esc(googleNewsUrl(list.q, lang))}" target="_blank" rel="noopener">${esc(L.googleNews(list.q))}</a></p>`;
}
D.addEventListener("click", (e) => e.target.closest("[data-ox-retry]") && outside(true));

// ---------- one story: its paragraph and answers ----------
// A story the AI has written: they are on its own page, in both languages (the lists carry only what a list shows).
// Returns { id, hi, en: the page's HTML of them, links: [{ u, hi, en }]: every newspaper's own page, g }, or null when it
// can't be read. (id: a story of a list that was loaded before an update may have become a part of another one, which tells
// the same news: then its page only says which one that is, see scripts/build.mjs)
const ownPage = (art) => $(".it__link", art)?.getAttribute("href") === `${base}/story/${art.dataset.id}/`;
const storyPages = new Map();
function storyOf(id) {
  if (!storyPages.has(id)) {
    const read = async (opt) => {
      const r = await fetch(`${base}/story/${id}/`, { signal: AbortSignal.timeout?.(20000), ...opt });
      const doc = new DOMParser().parseFromString(r.ok ? await r.text() : "", "text/html");
      const to = doc.body?.dataset.story;
      if (to && to !== id) return storyOf(to);
      const part = (l) => $(`.st__ans.l-${l}`, doc)?.innerHTML || "";
      const fix = (l) => $(`.st__fix.l-${l}`, doc)?.outerHTML || ""; // the editor's correction, if there is one
      const links = $$(".st__src a", doc).map((a) => ({ u: a.getAttribute("href"), hi: $(".l-hi", a)?.textContent || "", en: $(".l-en", a)?.textContent || "" }));
      const g = $$(".st__groups a", doc).map((x) => x.getAttribute("href").split("/").filter(Boolean).pop());
      return part("hi") && part("en") && links.length ? { id, hi: fix("hi") + part("hi"), en: fix("en") + part("en"), links, g } : null;
    };
    // (the browser may still have the page as it was before an update: then it is asked for a new copy)
    const at = list.loaded.find((x) => x.i === id)?.old; // an older story: from its file (old.js)
    const job = (at ? oldNews().then((old) => old.open(id, at)) : read())
      .then((st) => st || read({ cache: "reload" }))
      .catch(() => null)
      .then((st) => st || oldNews().then((old) => old.open(id)).catch(() => null)) // (its page is gone: an older story now)
      .then((st) => {
        if (!st) storyPages.delete(id); // (no internet just now: asked again next time)
        return st;
      });
    storyPages.set(id, job);
  }
  return storyPages.get(id);
}
// (on a place's or a story's page there are no lists loaded: what "Relevant" learns from is on the page itself)
const fromPage = (art, st) => st && { h: $(".it__h", art)?.textContent || "", g: st.g };
// A story the AI has not written yet: its first words are in the lists
async function findItem(id, art) {
  let it = list.loaded.find((x) => x.i === id);
  if (it) return it;
  const dt = art && $("time", art)?.getAttribute("datetime");
  const day = dt ? istDay(Date.parse(dt)) : today();
  const idx = await index();
  const keys = [...new Set([...keysFor(list.tab), ...(view?.keys || []), "in/all", "world/all"].filter((k) => k && k !== "search"))];
  for (const k of keys) {
    if (idx && !idx.days[k]?.includes(day)) continue;
    const f = await getJSON(`/data/${lang}/${k}/${day}.json`);
    it = f?.find((x) => x.i === id);
    if (it) return it;
  }
  return null;
}

// ---------- a click on a headline opens the story in the list; another click closes it again ----------
// The button at the bottom of the open story goes to its news page (or to the news website, while the AI hasn't
// written it yet). Ctrl/⌘-click on a headline still opens that page in a new tab.
const siteBtn = (u, src) => `<div class="it__go"><a class="btn btn--go" href="${esc(u)}" target="_blank" rel="noopener nofollow">${esc(T[lang].readAt)}${src ? ` ${esc(src)}` : ""} ↗</a></div>`;
// The links to the newspapers: from the story's page or, when that can't be read just now, from the list (it has only the
// one whose text is shown)
function newspapers(st, it) {
  const L = T[lang];
  const all = st ? st.links.map((x) => [x.u, x[lang]]) : it?.u ? [[it.u, it.src]] : [];
  const link = ([u, name], before = "") => `<a class="it__src" href="${esc(u)}" target="_blank" rel="noopener nofollow">${before}${esc(name)} ↗</a>`;
  if (all.length < 2) return all.map((x) => link(x, `${esc(L.readAt)} `)).join("");
  return `<p class="it__all"><b>${esc(L.readAll)}</b>${all.map((x) => link(x)).join(" ")}</p>`;
}
const pageBtn = (id, st, it) => `<div class="it__go"><a class="btn btn--go" href="${base}/story/${st?.id || id}/">${esc(T[lang].openPage)} →</a>${newspapers(st, it)}</div>`;
// Lifting the finger after a hold can make a click, wherever the finger is by then (the headline, the box that has just
// opened, its ✕ or the dark layer): that click does nothing
let held = false;
D.addEventListener(
  "click",
  (e) => {
    if (!held) return;
    held = false;
    e.preventDefault();
    e.stopPropagation();
  },
  true,
);
D.addEventListener("click", async (e) => {
  const a = e.target.closest(".it__link");
  if (!a) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  const art = a.closest(".it");
  e.preventDefault();
  if (art.classList.contains("is-open")) {
    art.classList.remove("is-open");
    $(".it__qa", art)?.remove();
    a.setAttribute("aria-expanded", "false");
    return;
  }
  closePop();
  openItem(art, true);
});
// one story, under its headline (again after the list was drawn anew: learnIt = false)
async function openItem(art, learnIt) {
  if (art.hasAttribute("data-web")) return openWeb(art);
  const a = $(".it__link", art);
  const id = art.dataset.id;
  art.classList.add("is-open");
  a?.setAttribute("aria-expanded", "true");
  const box = D.createElement("div");
  box.className = "it__qa";
  box.innerHTML = `<p class="qa__wait">${esc(T[lang].loading)}</p>`;
  art.append(box);
  const written = ownPage(art);
  const known = list.loaded.find((x) => x.i === id);
  // a slow connection: after 3 seconds the buttons are there while the story is still loading
  const slow = written && setTimeout(() => box.insertAdjacentHTML("beforeend", pageBtn(id, null, known)), 3000);
  const st = written ? await storyOf(id) : null;
  const it = written ? known : await findItem(id, art);
  clearTimeout(slow);
  if (!box.isConnected) return; // closed again while it was loading
  if (learnIt) learn(it || fromPage(art, st));
  if (written) box.innerHTML = `${st ? st[lang] : `<p class="qa__coming">${esc(T[lang].openFail)}</p>`}${pageBtn(id, st, it)}`;
  else box.innerHTML = `${it ? storyHTML(it, lang) : `<p class="qa__coming">${esc(T[lang].coming)}</p>`}${siteBtn(it?.u || a?.href, it?.src)}`;
}
// a computer: the mouse rests on a headline for a moment → its page is fetched, so a click opens the story at once
if (fine) {
  let near = 0;
  D.addEventListener("mouseover", (e) => {
    const art = e.target.closest(".it:not([data-web])");
    clearTimeout(near);
    if (art && ownPage(art)) near = setTimeout(() => storyOf(art.dataset.id), 120);
  });
}

// ---------- pop-up box: hover 1 second (computer) or hold 1 second (phone) ----------
const pop = $("#pop");
let popFor = null;
let hoverTimer = 0;
let leaveTimer = 0;
let backdrop = null;
let popAsk = 0; // on a slow connection the story comes later: only the newest hold (or hover) may still open the box

function closePop() {
  popAsk++;
  if (!pop || pop.hidden) return;
  pop.hidden = true;
  pop.classList.remove("pop--sheet");
  popFor = null;
  backdrop?.remove();
  backdrop = null;
}

async function openPop(art, sheet) {
  const id = art.dataset.id;
  const written = ownPage(art);
  const known = list.loaded.find((x) => x.i === id);
  const my = ++popAsk;
  // held on a phone with a slow connection: the box opens at once and says that the story is loading
  const slow = sheet && written && setTimeout(() => my === popAsk && drawPop(art, sheet, null, known, true), 400);
  const st = written ? await storyOf(id) : null;
  const it = known || (written ? null : await findItem(id, art));
  clearTimeout(slow);
  if (my !== popAsk) return; // closed again, or another headline was held meanwhile
  // (held on a phone without internet: the box says so)
  if ((written ? !st && !sheet : !it) || (fine && !sheet && (art.classList.contains("is-open") || !art.matches(":hover")))) return;
  if (st || !written) learn(it || fromPage(art, st));
  drawPop(art, sheet, st, it);
}
// st: the story from its page (null = not there), it: the story in the list, wait: st is still loading
function drawPop(art, sheet, st, it, wait) {
  const id = art.dataset.id;
  const written = ownPage(art);
  const L = T[lang];
  // the photo, headline, source, time and place: from the list, or (its data not loaded yet) from the page itself
  const photo = it ? it.img : $(".it__img", art)?.dataset.full;
  const head = $(".it__h", art).cloneNode(true);
  $(".badge", head)?.remove();
  const meta = $(".it__meta", art).cloneNode(true);
  $$(".badge", meta).forEach((b) => b.remove());
  const img = photo ? `<img class="pop__img" src="${esc(thumb(photo, 640, 360, PROXY.replace("&a=attention", "")))}" alt="" width="640" height="360">` : "";
  const page = written ? `<a href="${base}/story/${st?.id || id}/">${esc(L.openPage)} →</a>` : "";
  const links = newspapers(st, it);
  pop.innerHTML = `<button type="button" class="pop__x" data-close aria-label="${esc(L.close)}">✕</button>
${img}<h3 class="pop__h">${esc(head.textContent)}</h3>
<p class="pop__meta">${esc(meta.textContent.replace(/\s+/g, " ").trim())}</p>
${st ? st[lang] : wait ? `<p class="qa__wait">${esc(L.loading)}</p>` : written ? `<p class="qa__coming">${esc(L.openFail)}</p>` : storyHTML(it, lang)}
${st?.links.length > 1 ? `<p class="it__links">${page}</p>${links}` : `<p class="it__links">${[page, links].filter(Boolean).join(" · ")}</p>`}`;
  pop.lang = lang;
  popFor = art;
  pop.hidden = false;
  pop.scrollTop = 0; // (not where the last story was left)
  backdrop?.remove();
  backdrop = null;
  if (sheet) {
    pop.classList.add("pop--sheet");
    pop.style.left = pop.style.top = "";
    backdrop = D.createElement("div");
    backdrop.className = "pop-bg";
    backdrop.addEventListener("click", closePop);
    D.body.append(backdrop);
  } else {
    const r = art.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const left = Math.min(Math.max(8, r.left + 40), innerWidth - w - 8);
    const below = r.bottom + 6;
    const header = $(".hd")?.offsetHeight || 0;
    const top = below + h < innerHeight - 8 ? below : r.top - h - 6 > header + 8 ? r.top - h - 6 : Math.max(header + 8, (innerHeight - h) / 2);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }
}

if (pop) {
  pop.addEventListener("click", (e) => e.target.closest("[data-close]") && closePop());
  addEventListener("keydown", (e) => e.key === "Escape" && closePop());
  if (fine) {
    D.addEventListener("mouseover", (e) => {
      const art = e.target.closest(".it:not([data-web])");
      if (art && art !== popFor && !art.classList.contains("is-open")) {
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(() => openPop(art, false), 1000);
      }
      if (art || e.target.closest("#pop")) clearTimeout(leaveTimer);
    });
    D.addEventListener("mouseout", (e) => {
      const from = e.target.closest(".it, #pop");
      const to = e.relatedTarget?.closest?.(".it, #pop");
      if (from && from !== to) {
        if (from.classList.contains("it") && to !== pop) clearTimeout(hoverTimer);
        if (!pop.hidden && to !== pop && to !== popFor) leaveTimer = setTimeout(closePop, 250);
      }
    });
    D.addEventListener("mousedown", (e) => e.target.closest(".it__link") && clearTimeout(hoverTimer));
    addEventListener("scroll", () => !pop.hidden && !pop.classList.contains("pop--sheet") && closePop(), { passive: true });
  }
  // phones: press and hold a headline for 1 second
  let pressTimer = 0;
  let start = null;
  D.addEventListener(
    "touchstart",
    (e) => {
      held = false; // (a new touch: its click counts)
      const a = e.target.closest(".it__link");
      if (!a || a.closest("[data-web]")) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, a };
      popAsk++; // (a box still waiting for its story must not open over this one)
      pressTimer = setTimeout(() => {
        held = true;
        navigator.vibrate?.(15);
        openPop(a.closest(".it"), true);
      }, 1000);
    },
    { passive: true },
  );
  const cancel = () => clearTimeout(pressTimer);
  D.addEventListener("touchmove", (e) => start && (Math.abs(e.touches[0].clientX - start.x) > 10 || Math.abs(e.touches[0].clientY - start.y) > 10) && cancel(), { passive: true });
  const lifted = () => {
    cancel();
    if (held) setTimeout(() => (held = false), 400); // (the click comes at once, or not at all)
  };
  D.addEventListener("touchend", lifted, { passive: true });
  D.addEventListener("touchcancel", lifted, { passive: true });
  D.addEventListener("contextmenu", (e) => e.target.closest(".it__link") && e.preventDefault());
}

// ---------- copy link, ads ----------
D.addEventListener("click", (e) => {
  const c = e.target.closest("[data-copy]");
  if (c) {
    navigator.clipboard?.writeText(c.dataset.copy).then(() => {
      const old = (c.dataset.label ??= c.innerHTML); // (both languages; also after two quick taps)
      c.textContent = T[lang].copied;
      setTimeout(() => (c.innerHTML = old), 1500);
    });
  }
});

const previewAds = /[?&]ads=preview\b/.test(location.search);
function pushAds() {
  if (previewAds) $$(".ad--empty").forEach((a) => (a.hidden = false));
  $$("ins.adsbygoogle:not([data-pushed])").forEach((ins) => {
    ins.dataset.pushed = "1";
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {}
  });
}
pushAds();
// remember AdSense ids for ad spots added later (in lists drawn in the browser)
const firstIns = $("ins.adsbygoogle");
if (firstIns) {
  B.dataset.adClient = firstIns.dataset.adClient;
  const feed = $('.ad[data-ad="infeed"] ins.adsbygoogle');
  if (feed) B.dataset.adInfeed = feed.dataset.adSlot;
}

// photos that fail through the small-photo service: try the original once, then hide
D.addEventListener(
  "error",
  (e) => {
    const img = e.target;
    if (img.className === "pop__img") return img.remove(); // (photos of old news are often gone)
    if (img.tagName !== "IMG" || !img.dataset.full) return;
    if (img.src !== img.dataset.full) img.src = img.dataset.full;
    else img.style.visibility = "hidden";
  },
  true,
);

// ---------- start ----------
syncControls();
if (view?.tab) {
  showGroups();
  const samePage = list.groups.join() === pageGroups.join();
  if (!samePage || PLACE_TABS.has(list.tab) || list.sort !== "newest" || watching() || searching()) loadAndRender();
  else
    (window.requestIdleCallback || setTimeout)(async () => {
      // the page already shows the newest stories; get their answers ready so the first click is instant
      const my = gen;
      await loadDays();
      if (my !== gen) return;
      list.items = order(list.loaded.filter(keep));
      list.ready = true;
      const more_ = $("[data-more]");
      if (more_) more_.hidden = !(list.items.length > 30 || list.next < list.days.length);
      seeMore();
    });
  history.replaceState({ tab: list.tab, groups: list.groups, q: list.q }, "");
  // 🔍 on another page opens Home with the cursor in the search box (/?s=1)
  if (new URLSearchParams(location.search).has("s")) {
    const box = searchBox(true);
    $("[data-search-in]", box)?.focus();
    history.replaceState(history.state, "", pathFor(list.tab));
  }
} else fitGroups();
showPlace();
if (!own) {
  const before = loc;
  guessFromInternet().then(() => {
    if (placeKey(loc) === placeKey(before)) return;
    showPlace();
    if (before) reloadPlace(); // (without any place the list has waited for the answer itself)
  });
} else if (own.v !== PLACE_V) (window.requestIdleCallback || setTimeout)(repairPlace);
panel.resume($("[data-loc-chip]"));
