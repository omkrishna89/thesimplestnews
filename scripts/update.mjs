// Runs every 30 minutes on GitHub:
//  1. reads all due news feeds and keeps the new stories (last 48 hours), and "Trending now" (Google Trends India)
//  2. Google Gemini sorts the new headlines and trending topics into the site's groups (others are left out)
//  3. reads the full article of the most important new stories (only where robots.txt allows), and Gemini
//     writes them in one short paragraph + the shortest headline + short answers to 15 questions, in Hindi and
//     English — within this run's share of the free limit
//     (when Gemini can't — still busy after waiting, or its free limit for today used up — Cloudflare's free AI
//     writes, within the robot's part of its free daily allowance)
//  4. looks for mistakes: a second reading of the new stories next to their articles by another free Gemini model (proof.mjs),
//     the offices of politicians (offices.mjs), other repairs without AI (repair.mjs), the editor's corrections (corrections.mjs)
//  5. finds the stories of several newspapers that tell the same news, and makes one story of them (join.mjs)
//  6. forgets the days before the 7 newest (written or not, so the search finds a whole week) when they are saved
//     among the older days (scripts/old.mjs), and saves everything in .data/db.json.gz
// Options: --no-fetch (skip feeds), --no-ai (skip Gemini), MOCK_AI=1 (fake answers, for testing the site only)
import { hindiDates, inHindi, isNotSaid } from "./lib/answers.mjs";
import { readArticle, allowedByRobots } from "./lib/article.mjs";
import { againOf, changeTexts, isRemoved, loadCorrections, noteOf } from "./lib/corrections.mjs";
import { loadDB, saveDB, similarity, words } from "./lib/db.mjs";
import { parseFeed } from "./lib/feeds.mjs";
import { JUDGES, NOT_SAID, PRIMARY, QUESTIONS, QuotaError, dailyLimitOf, hasKey, lastLimit, proofread, readSort, readWrite, requestShapes, setDeadline, sortHeadlines, sortPrompt, sortReports, summarize, triesOf, writePrompt } from "./lib/gemini.mjs";
import { groupsOf, joinNews } from "./lib/join.mjs";
import { googleDay, learnLimit, msToReset, runBudget } from "./lib/pace.mjs";
import { daysOf, forgetDays } from "./lib/old-store.mjs";
import { pickForAI } from "./lib/pick.mjs";
import { COVERED, districtSlug, locate, scopeOf } from "./lib/places.mjs";
import { updateTrends } from "./lib/trends.mjs";
import { contradictions } from "./lib/amounts.mjs";
import { fixSmall, isCut, lettersPrompt, putText, readLetters, wrongTexts } from "./lib/letters.mjs";
import { plainWords } from "./lib/plain-words.mjs";
import { ownText, repairTexts, TEXT_CHECK } from "./lib/repair.mjs";
import { mixedUp } from "./lib/mixed.mjs";
import { fixOffices, learnOffices } from "./lib/offices.mjs";
import { correct } from "./lib/proof.mjs";
import { brokenStories, fixWords, HINDI_CHECK, isBrokenAnswer, knownWords, oddWords, settleNames } from "./lib/spelling.mjs";
import { CF_WRITER, cfLeft, cfUse, neuronsOf, workerAI, workerReady } from "./lib/worker-ai.mjs";
import { clip, config, get, hash, istDay, log, plain, pool, sleep, TZ } from "./lib/util.mjs";
import { groupsFromWords } from "./lib/words.mjs";
import { AI_HOURS } from "../src/assets/js/ui.js";

const args = new Set(process.argv.slice(2));
const site = config("site.json");
const FEEDS = config(process.env.SOURCES_FILE || "sources.json").feeds; // (other feeds for testing)
const STATE_NAMES = config("places.json").states;
const NEW_MS = 48 * 3600e3; // stories older than this are not added
const AI_MAX_AGE = AI_HOURS * 3600e3; // older stories are not sent to Gemini any more (they show without a summary)
const MOCK = process.env.MOCK_AI === "1";
const BATCH = Number(process.env.GEMINI_BATCH || site.gemini.batch); // stories a request
const started = Date.now();
const RUN_BUDGET_MS = Number(process.env.RUN_BUDGET_MS || 18 * 60e3);
setDeadline(started + RUN_BUDGET_MS + 3 * 60e3); // (the step on GitHub may take 24 minutes; the database is saved at the very end)

const db = loadDB();
const now = Date.now();
const byId = new Map(db.stories.map((s) => [s.id, s]));
const onSite = new Set(db.stories.filter((s) => s.s === "ok").map((s) => s.id)); // the written stories: they have a page on the website

// ---------- 1. feeds ----------
const cleanTitle = (t) =>
  plain(t)
    .replace(/^[A-Za-z][A-Za-z .&-]{1,40} News\s*[:|]\s*/, "") // "Barabanki News: ..."
    .replace(/\s*[|–-]\s*(Amar Ujala|Patrika|ABP Live|Aaj Tak|Dainik Bhaskar|BBC Hindi|NDTV|India TV)\s*$/i, "")
    .trim();

function addStory(feed, item) {
  const id = hash(item.link);
  if (db.seen[id] || byId.has(id)) return null;
  db.seen[id] = now;
  let published = Number.isFinite(item.published) ? item.published : now;
  if (published > now + 10 * 60e3) published = now; // some feeds send future times
  if (now - published > NEW_MS) return null;
  const title = cleanTitle(item.title);
  if (title.length < 8) return null;
  const snippet = clip(item.text, 300);
  const story = {
    id,
    u: item.link,
    src: feed.id,
    pub: feed.source,
    l: feed.lang,
    t: title,
    ...(snippet && similarity(words(snippet), words(title)) < 0.8 ? { x: snippet } : {}),
    img: item.image || "",
    p: published,
    f: now,
    lv: feed.level,
    ...(feed.state ? { st: feed.state } : {}),
    ...(feed.district ? { d: feed.district } : {}),
    ...(feed.tehsil ? { th: feed.tehsil } : {}),
    ...(feed.groups ? { gh: feed.groups } : {}),
    pr: feed.priority || 5,
    s: "new",
    tr: 0,
  };
  // State feeds whose story addresses name the district: /local/rajasthan/jaipur/...
  if (feed.urlDistrict && !story.d) {
    try {
      const m = new RegExp(feed.urlDistrict).exec(new URL(item.link).pathname);
      if (m && !/^(news|photos?|videos?|live|gallery|web-stories|ampstories|g)$/.test(m[1])) story.d = districtSlug(feed.state, m[1]);
    } catch {}
  }
  db.stories.push(story);
  byId.set(id, story);
  return story;
}

// The server of Dainik Bhaskar refuses about 7 of 10 requests since 27 December 2026 (HTTP 403), each one by chance: not more
// often after a refusal, nor when several feeds are asked for at once. Until 2 January 2027 a feed that failed waited longer
// and longer (up to 6 hours), and newer stories pushed most of the others out of the feeds before the robot saw them: 440 of
// Bhaskar's stories came a day instead of 2,100. Now a feed that answered during the last day is asked again in the next run,
// and when it has been silent for more than an hour, twice in a run. Played with the stories of 21 to 27 December and a server
// that answers 1 of 4 requests: 89 of 100 stories come (24 with the old rule), with 700 requests a day (95 with the old rule,
// 530 when every request is answered)
const DAY = 24 * 3600e3;
const SILENT = 70 * 60e3; // (an hour and a little more: no run is exactly on time)
const FEED_PAUSE_MS = Number(process.env.FEED_PAUSE_MS || 3000); // before every second request
const FEED_WAIT_MS = Number(process.env.FEED_WAIT_MS || 20000); // a server gets 20 seconds for its answer …
const QUIET = 12; // … and after 12 feeds in a row without one its other feeds are left out in this run (Amar Ujala has 245: that was 8 minutes)
const hostOf = (feed) => (URL.canParse(feed.url) ? new URL(feed.url).host : ""); // ("": a slip in config/sources.json. Only this feed fails)
const AGAIN_MS = 12 * FEED_PAUSE_MS; // the last one begins after so long and takes at most 20 seconds: less than a minute more a run

// The feeds of one server, spread over the whole reading: Dainik Bhaskar's stand one after the other in config/sources.json,
// and 10 requests went to its server at the same moment
function spread(feeds) {
  const servers = new Map();
  for (const f of feeds) {
    const host = hostOf(f);
    (servers.get(host) || servers.set(host, []).get(host)).push(f);
  }
  const place = new Map([...servers.values()].flatMap((fs) => fs.map((f, i) => [f, (i + 0.5) / fs.length])));
  return [...feeds].sort((a, b) => place.get(a) - place.get(b));
}

async function readFeeds() {
  for (const st of Object.values(db.feeds)) if (st.newest) st.ok ??= now; // (when a feed answered last is known since 2 January 2027)
  const due = FEEDS.filter((f) => {
    const st = db.feeds[f.id];
    if (!st?.last) return true;
    const every = f.every || 30; // minutes
    // a feed that didn't answer for a day, or that says "too many requests", is tried less and less often (up to once in 6 hours)
    const wait = !st.fail || (now - st.ok < DAY && st.err !== "HTTP 429") ? every : Math.min(6 * 60, every * 2 ** Math.min(st.fail, 4));
    return now - st.last >= (wait - 5) * 60e3;
  });
  log(`[feeds] ${due.length} of ${FEEDS.length} feeds are due`);
  let added = 0;
  const failed = (feeds) => feeds.filter((f) => db.feeds[f.id].fail);
  const late = new Map(); // server -> how many of its feeds in a row got no answer in time
  const isQuiet = (feed) => late.get(hostOf(feed)) >= QUIET;
  const read = async (feed) => {
    const st = (db.feeds[feed.id] ||= {});
    st.last = now;
    try {
      if (isQuiet(feed)) throw new Error("its server doesn't answer");
      if (!(await allowedByRobots(feed.url))) throw new Error("robots.txt says no");
      const headers = {};
      if (st.etag) headers["if-none-match"] = st.etag;
      if (st.lm) headers["if-modified-since"] = st.lm;
      const res = await get(feed.url, { timeout: FEED_WAIT_MS, headers });
      late.delete(hostOf(feed));
      if (res.status === 304) {
        st.fail = 0;
        st.ok = now;
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { items } = parseFeed(res.text);
      st.etag = res.headers.get("etag") || undefined;
      st.lm = res.headers.get("last-modified") || undefined;
      let n = 0;
      for (const item of items) if (addStory(feed, item)) n++;
      added += n;
      st.fail = 0;
      st.ok = now;
      st.items = items.length;
      st.newest = Math.max(...items.map((i) => i.published).filter(Number.isFinite), st.newest || 0);
    } catch (err) {
      if (err.name === "TimeoutError") late.set(hostOf(feed), (late.get(hostOf(feed)) || 0) + 1);
      st.fail = (st.fail || 0) + 1;
      st.err = String(err.message || err).slice(0, 120);
    }
  };
  await pool(spread(due), 12, read);

  // once more, one after the other, the one that has been silent for the longest time first
  const silence = (f) => now - db.feeds[f.id].ok;
  const silent = failed(due).filter((f) => silence(f) > SILENT && silence(f) < DAY && !isQuiet(f)).sort((a, b) => silence(b) - silence(a));
  const until = Date.now() + AGAIN_MS;
  const again = [];
  for (const feed of silent) {
    await sleep(FEED_PAUSE_MS);
    if (Date.now() > until) break;
    again.push(feed);
    await read(feed);
  }
  if (again.length) log(`[feeds] ${again.length} feeds asked once more, ${again.length - failed(again).length} answered`);
  log(`[feeds] ${added} new stories, ${failed(due).length} feeds failed`);
}

// ---------- nearly the same title ----------
const tokenCache = new Map();
const toks = (s, text) => {
  const k = `${s.id}:${text.length}`;
  if (!tokenCache.has(k)) tokenCache.set(k, words(text));
  return tokenCache.get(k);
};

// Before Gemini: a new story with nearly the same title, in the same language and within 36 hours, as
//  - another one of the same newspaper: it is not written (it is the same report in another of the newspaper's feeds). But
//    a report from another district, or of another day with other numbers ("Stocks for 22 December"), is news of its own;
//  - a story that is not news for this site, or that the editor removed (or one of its reports): it is not written either.
// Another newspaper's story is written like all others, and then both become one story (joinReports below).
const numbersIn = (title) => (title.match(/\p{Nd}[\p{Nd}.,]*/gu) || []).map((x) => x.replace(/[.,]+$/, "")).sort().join(" ");
const isOther = (a, b) => (a.d && b.d && a.d !== b.d) || (istDay(a.p) !== istDay(b.p) && numbersIn(a.t) !== numbersIn(b.t));
const removedIds = ({ remove }) => new Set(db.stories.filter((s) => isRemoved(s, remove)).map((s) => s.id));
function dropTwins() {
  const gone = removedIds(loadCorrections());
  const recent = db.stories.filter((s) => (s.s !== "dup" || gone.has(s.dup)) && now - s.p < 36 * 3600e3).sort((a, b) => a.f - b.f || b.pr - a.pr);
  const kept = [];
  let n = 0;
  for (const s of recent) {
    const w = toks(s, s.t);
    const twin = s.s === "new" && kept.find((k) => (k.s === "skip" || (k.pub?.en === s.pub?.en && !isOther(k, s)) || gone.has(k.s === "dup" ? k.dup : k.id)) && k.l === s.l && Math.abs(k.p - s.p) < 36 * 3600e3 && similarity(toks(k, k.t), w) >= 0.6);
    if (!twin) {
      kept.push(s);
      continue;
    }
    s.s = "dup";
    s.dup = twin.s === "dup" ? twin.dup : twin.id;
    if (twin.s === "new" && !twin.d && s.d && (!twin.st || twin.st === s.st)) Object.assign(twin, { st: s.st, d: s.d, ...(s.th ? { th: s.th } : {}) }); // (its feed knows the district)
    n++;
  }
  if (n) log(`[dedupe] ${n} stories have nearly the same title as another one of the same newspaper, or as one that is not on this site`);
}

// Where a story happened, from what is known about it now: in which lists it is
function putPlace(s) {
  s.loc = locate(s);
  s.sc = scopeOf(s, s.loc);
}

// ---------- 2 + 3. read articles and let Gemini write ----------
// "Thursday 24 December 2026, 3:51 pm": with the weekday, so the AI can tell the date of "on Tuesday"
const istTime = (t) => {
  const f = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...o }).format(new Date(t));
  return `${f({ weekday: "long" })} ${f({ day: "numeric", month: "long", year: "numeric" })}, ${f({ hour: "numeric", minute: "2-digit", hour12: true })}`;
};

// The biggest stories first, then a fair share for every group, state and district (scripts/lib/pick.mjs).
// Only stories Gemini has sorted into one of the site's groups are written.
// (forCf: Cloudflare's AI writes: without the ones it could not write before, these wait for Gemini)
const CF_FAILS = 2;
const onceMore = (s) => !!(s.bad || s.redo); // it is on the site already, and gets a new text
function candidates(perRun, forCf = false) {
  const waiting = db.stories.filter((s) => s.s === "new" && s.tr < 3 && now - s.p < AI_MAX_AGE && s.sg?.length && !(forCf && s.cfx >= CF_FAILS));
  const picked = pickForAI(waiting, {
    now,
    perRun: Math.min(perRun, Number(process.env.GEMINI_PER_RUN || site.gemini.perRun)),
    topFirst: site.gemini.topFirst ?? 24,
    perFeed: site.gemini.perFeed ?? 4,
  });
  // Stories whose Hindi nobody can read (see repairSaved), and before them those that the editor wants to have written again,
  // the oldest news first: with the second request of a run (a busy Gemini often gives only one answer: that is for new
  // stories), and with those that are left at the end
  if (forCf) return picked;
  const bad = db.stories.filter((s) => onceMore(s) && s.s === "ok" && s.tr < 3).sort((a, b) => !!b.redo - !!a.redo || a.p - b.p);
  return [...picked.slice(0, BATCH), ...bad.slice(0, BATCH), ...picked.slice(BATCH), ...bad.slice(BATCH)].slice(0, perRun);
}

function mockAnswer(s) {
  const some = { what: clip(s.x || s.t, 120), where: s.d, when: istTime(s.p) };
  const mk = (lang) => ({
    h: clip(s.t, 70),
    p: [[lang === "hi" ? "क्या हुआ" : "What happened", clip(s.x || s.t, 200)]],
    q: QUESTIONS.map((q) => some[q] || NOT_SAID[lang]),
  });
  return { hi: mk("hi"), en: mk("en"), groups: s.sg || s.gh || [], imp: s.pr, scope: "", place: { country: s.lv === "world" ? "World" : "India", state: s.st || "", district: s.d || "", tehsil: s.th || "", local: "", local_hi: "", district_hi: "" } };
}

// News for none of the site's groups: only its headline stays (to spot the same story again), so the database stays small
function leaveOut(story) {
  story.s = "skip";
  for (const k of ["a", "x", "img", "also", "rd"]) delete story[k];
}

// The site's groups only (config/groups.json)
const GROUP_SLUGS = new Set(config("groups.json").list.map((g) => g.slug));
const ours = (groups = []) => groups.filter((g) => GROUP_SLUGS.has(g));
// All scam and fraud news is in Scams & Fraud only (not also in Bank & Money, Business, Politics…)
const onlyScams = (groups = []) => (groups.includes("scams") ? ["scams"] : groups);

function apply(story, r, model) {
  // Gemini's groups, plus the news feed's own group (a Business feed's story is Business news, but not its weather report)
  const all = r.groups?.length ? [...new Set([...r.groups, ...ours(story.gh)])].slice(0, 4) : [];
  const groups = onlyScams(all);
  story.a = { hi: r.hi, en: r.en, g: groups, imp: r.imp, scope: r.scope, place: r.place, m: model, at: Date.now() };
  putPlace(story);
  // Having read the whole story, Gemini can find it is not news for this site after all
  if (!groups.length) return leaveOut(story);
  story.s = "ok";
  if (story.redo) {
    db.followed = { ...db.followed, ...againOf(story, loadCorrections(db.followed).again) };
    story.alone = 1; // (the reports that tell the news of its wrong text leave it: join.mjs)
  }
  for (const k of ["bad", "redo"]) delete story[k];
  delete story.ck; // (a new text: it is compared with the other newspapers' stories once more)
  // learn Hindi names of places, for the location bar and for the complete "Where?" answer
  if (story.loc.d && r.place.district_hi) db.names[`${story.loc.s}/${story.loc.d}`] ||= r.place.district_hi;
  if (story.loc.l && r.place.local_hi) db.names[`${story.loc.s}/${story.loc.d}/${story.loc.l}`] ||= r.place.local_hi;
  if (story.loc.t && r.place.tehsil_hi) db.names[`${story.loc.s}/${story.loc.d}/${story.loc.t}`] ||= r.place.tehsil_hi;
}

// Requests and tokens Gemini used, per model and Google day (its free limits restart at midnight in California).
// Google bills a paid plan by tokens, so they show exactly what writing every story would cost. Kept 2 weeks.
const n0 = (v) => Math.round(v).toLocaleString("en-IN");
const today = () => (db.aiUsage ||= {})[googleDay(Date.now())] ||= {};
const usageOf = (model, day = today()) => (day[model] ||= { req: 0, stories: 0, sorted: 0, in: 0, out: 0, think: 0 });
// The free limit is planned for the main model; the stand-in models have their own (small) limits
// today's use of the free limit: every try, answered or not (Google counts both); days before tries were counted: answers
const usedToday = () => Math.max(today()[PRIMARY]?.req || 0, today()[PRIMARY]?.tries || 0);
let usedAtStart = 0; // today's tries before this run, and the Google day they belong to (both set by ai())
let dayAtStart = "";
// (into the day this run started: a run that goes on after midnight in California must not carry yesterday's count over)
function saveTries() {
  const d = usageOf(PRIMARY, ((db.aiUsage ||= {})[dayAtStart || googleDay(now)] ||= {}));
  d.tries = Math.max(d.tries || 0, usedAtStart + triesOf(PRIMARY), d.req || 0);
}
const MAX_BUSY = 3; // writing: at most 3 waits for a busy Gemini in one run (each new try counts against the free limit)
function countTokens(model, u, { stories = 0, sorted = 0 } = {}) {
  const days = (db.aiUsage ||= {});
  const d = usageOf(model);
  d.req++;
  d.stories += stories;
  d.sorted = (d.sorted || 0) + sorted;
  d.in += u.in;
  d.out += u.out;
  d.think += u.think;
  for (const k of Object.keys(days).sort().slice(0, -14)) delete days[k];
}
// The main model said "free limit for today reached": Google's own number is the limit (or, without one, the
// requests made today). A stand-in model at its own small limit changes nothing.
function noteLimit() {
  const hit = dailyLimitOf(PRIMARY);
  if (!hit) return;
  // without Google's number, never below half the first guess (a day can start with requests this robot didn't count)
  const floor = Math.round((site.gemini.dailyRequests || 420) / 2);
  db.aiLimit = hit.value ? { req: hit.value, day: googleDay(Date.now()), from: "google" } : { req: Math.max(floor, usedToday()), day: googleDay(Date.now()), from: "count" };
  today()._hit = true;
}

// "Govt Schemes" has a clearer rule since 2 January 2027: only what people can get (gemini.mjs). The stories that were in this
// group before are sorted again, once, in the places that are free in a question about new headlines: this costs no request
// more. (When Gemini is busy, the smaller questions are only about the new headlines.)
const SCHEMES = "govt-schemes";
function schemesAgain(n) {
  db.resort ||= db.stories.filter((s) => s.s === "ok" && s.a && groupsOf(s).includes(SCHEMES)).map((s) => s.id);
  const shown = new Map(db.stories.filter((s) => s.s === "ok" && s.a).map((s) => [s.id, s]));
  db.resort = db.resort.filter((id) => shown.has(id));
  return db.resort.slice(0, n).map((id) => shown.get(id));
}
// (fits it none of the groups, it stays where it is: its address must go on working)
function putElsewhere(s, groups) {
  db.resort = db.resort.filter((id) => id !== s.id);
  if (!groups.length || groups.includes(SCHEMES)) return 0;
  const reports = [s.a, ...db.stories.filter((x) => x.dup === s.id && x.a).map((x) => x.a), ...(s.also || [])].filter((r) => r.g?.includes(SCHEMES));
  for (const r of reports) r.g = r.g.length > 1 ? r.g.filter((g) => g !== SCHEMES) : groups;
  return 1;
}

// ---------- 2. Gemini sorts new headlines (and trending topics) into the site's groups ----------
// Many headlines in one request, so this costs little of the free limit. "other" = not news for this site:
// the story is left out and never written.
// What each run did (kept in the database as db.runLog): requests, stories written, and how often Gemini was busy
const runStats = { sortReq: 0, sortBusy: 0, sortCf: 0, writeReq: 0, wrote: 0, cut: 0, busy: 0, cfReq: 0, cfWrote: 0, why: "", limit: "", lastErr: "", cfErr: "", letters: 0, broken: 0, mixed: 0, words: 0, amounts: 0, proof: 0, facts: 0, joined: 0, left: 0, joinReq: 0, joinWait: 0, joinErr: "" };
let runTries = Infinity; // set by ai(): this run's share of the free limit, in tries
const SORT_SMALL = 50; // a busy Gemini takes small requests more easily
const CF_BATCH = 100; // headlines in one request to Cloudflare's AI (headlines only: its free daily allowance is small)
const CF_MAX = 4; // requests to Cloudflare's AI in one run
// geminiOff: Gemini's free limit for today is used up, so Cloudflare's AI sorts at once
async function sortNew(maxRequests, geminiOff = false) {
  const fresh = db.stories.filter((s) => s.s === "new" && !s.sg && now - s.p < AI_MAX_AGE);
  // a news feed of one of the site's groups needs no sorting
  for (const s of fresh) if (ours(s.gh).length) s.sg = ours(s.gh);
  const stories = fresh.filter((s) => !s.sg).sort((a, b) => b.p - a.p);
  const topics = (db.trends?.list || []).filter((t) => !t.g);
  const textOf = (s) => `${s.t}${s.x ? ` — ${clip(s.x, 300)}` : ""}`;
  const items = [
    // (not "its news": Google shows headlines for every word. "Tamil" came with three about a drought, and was sorted into Farming)
    ...topics.map((t) => ({ t, text: `Trending Google search in India: "${t.t}". Google's headlines for it: ${t.news.map((n) => n.h).join(" | ")}` })),
    ...stories.map((s) => ({ s, text: textOf(s) })),
  ];
  if (!items.length || (maxRequests <= 0 && !geminiOff)) return 0;
  const size = Number(process.env.GEMINI_SORT_BATCH || site.gemini.sortBatch || 150);
  let requests = 0;
  let kept = 0;
  let other = 0;
  // Gemini first, in parts of 150; when it is busy, parts of 50; when even those fail, Cloudflare's free AI sorts
  // the headlines (headline only, 100 at a time, at most 4 requests a run, within sorting's part of the robot's
  // part of Cloudflare's free daily allowance)
  const queue = [];
  for (let i = 0; i < items.length; i += size) queue.push(items.slice(i, i + size));
  const again = schemesAgain(size - queue.at(-1).length);
  queue.at(-1).push(...again.map((s) => ({ again: s, text: textOf(s) })));
  let moved = 0;
  let geminiDown = geminiOff;
  while (queue.length && (requests < maxRequests || geminiDown)) {
    let part = queue.shift();
    let r = null;
    if (!geminiDown) {
      try {
        if (MOCK) r = { model: "mock", groups: part.map((it) => it.again?.a.g || (it.s ? ours(groupsFromWords(it.s.t)) : ["business"])) };
        else {
          if (requests > 0 || runStats.sortBusy) await sleep(Number(process.env.GEMINI_PAUSE_MS || site.gemini.pauseMs));
          r = await sortHeadlines(part.map((it) => ({ text: it.text })));
        }
        requests++;
        runStats.sortReq++;
      } catch (err) {
        if (err instanceof QuotaError) {
          noteLimit();
          runStats.limit ||= lastLimit;
        } else runStats.sortBusy++;
        log(`[sort] Gemini: ${String(err.message).slice(0, 160)}`);
        part = part.filter((it) => !it.again); // (the saved stories wait for a better day)
        if (!(err instanceof QuotaError) && part.length > SORT_SMALL && Date.now() - started < RUN_BUDGET_MS / 2) {
          // a busy Gemini takes small requests more easily: the same headlines again, 50 at a time
          const small = [];
          for (let j = 0; j < part.length; j += SORT_SMALL) small.push(part.slice(j, j + SORT_SMALL));
          queue.unshift(...small);
          log(`[sort] trying again with ${small.length} smaller requests of ${SORT_SMALL}`);
          await sleep(BUSY_WAIT_MS / 4);
          continue;
        }
        geminiDown = true; // even a small request failed: Cloudflare's AI for the rest of this run
      }
    }
    if (!r) {
      if (!workerReady() || runStats.sortCf >= CF_MAX) {
        queue.unshift(part);
        break;
      }
      // Cloudflare's AI: a bigger part (100), headlines only
      const rest = queue.flat();
      queue.length = 0;
      const all = [...part, ...rest].filter((it) => !it.again);
      if (!all.length) break;
      part = all.slice(0, CF_BATCH);
      for (let j = CF_BATCH; j < all.length; j += CF_BATCH) queue.push(all.slice(j, j + CF_BATCH));
      const text = sortPrompt(part.map((it) => ({ text: it.s ? it.s.t : it.text })));
      // (an answer is about 15 tokens a headline)
      if (cfLeft(db, "sort") < neuronsOf({ usage: { completion_tokens: 15 * part.length } }, text)) {
        log("[sort] sorting's part of Cloudflare's free allowance for today is used; the rest waits for Gemini");
        queue.unshift(part);
        break;
      }
      try {
        const out = await workerAI(text, 3000);
        const use = cfUse(db);
        use.sort += neuronsOf(out, text);
        use.req++;
        use.sorted += part.length;
        r = { model: out.model, groups: readSort(out.text, part.length) };
        runStats.sortCf++;
        log(`[sort] Cloudflare's AI (${out.model}) sorted ${r.groups.filter(Boolean).length} of ${part.length} headlines`);
      } catch (err) {
        log(`[sort] ${String(err.message).slice(0, 160)} — the rest is sorted next time`);
        queue.unshift(part);
        break;
      }
    }
    if (r.usage) countTokens(r.model, r.usage, { sorted: part.length });
    part.forEach((it, j) => {
      const g = r.groups[j] && onlyScams(r.groups[j]);
      if (!g) return; // skipped by Gemini: sorted again next time
      if (it.again) return (moved += putElsewhere(it.again, g));
      if (it.t) it.t.g = g;
      else {
        it.s.sg = g;
        if (!g.length) leaveOut(it.s);
      }
      if (g.length) kept++;
      else other++;
    });
  }
  const left = items.length - kept - other;
  log(`[sort] ${requests} Gemini requests${runStats.sortCf ? ` + ${runStats.sortCf} by Cloudflare's AI` : ""}: ${kept} in the site's groups, ${other} other (left out)${left ? `, ${left} wait for the next run` : ""}`);
  const done = again.filter((s) => !db.resort.includes(s.id)).length;
  if (done) log(`[sort] ${done} saved stories of Govt Schemes sorted again: ${moved} are in other groups now, ${db.resort.length} wait for the next run`);
  return requests;
}

// ---------- 3. read articles and let Gemini write ----------
// When Gemini can't write (still busy after waiting 1, 2 and 3 minutes, or its free limit for today is used up),
// Cloudflare's free AI writes the rest of the run: one model only (config/site.json > rewrite.writer: Google's Gemma 4),
// 2 stories a request (a story is long, and the Worker gives one request 75 seconds), at most 6 requests a run,
// within the robot's part of Cloudflare's free daily allowance.
const CF_WRITE_BATCH = Number(site.rewrite?.writeBatch || 2);
const CF_WRITE_MAX = 6; // Cloudflare's AI: requests a run
const CF_TOKENS = 1500; // Cloudflare's AI: an answer is about this many tokens a story
const BUSY_WAIT_MS = Number(process.env.GEMINI_BUSY_WAIT_MS || 60e3); // Gemini busy: wait 1, 2, 3 minutes
// maxChars: how much of the article the AI reads (what is sent costs nothing extra with Gemini's free limit, which counts
// requests; Cloudflare's free allowance counts every word)
const storyInput = (maxChars) => (s) => ({
  sourceName: s.pub.en,
  stateHint: s.st ? STATE_NAMES[s.st]?.en : "",
  districtHint: s.d || "",
  tehsilHint: s.th || "",
  publishedIST: istTime(s.p),
  published: s.p,
  title: s.t,
  text: clip(s._text, maxChars),
  always: onceMore(s), // on the site already: it stays there in any case
});
// the story in the source's own words, to compare the AI's Hindi with (a page repeats its headline and description, but a
// slip in them must not count twice)
const ownWords = (s) => [s.t, s.x, s.rd ? clip(s._text, 6000).replaceAll(s.t, " ").replaceAll(s.x || " ", " ") : ""].filter(Boolean).join(" ");
const cfCanWrite = () => !MOCK && workerReady() && runStats.cfReq < CF_WRITE_MAX && cfLeft(db, "write") > 0;
// Cloudflare's AI writes a batch: { model, results, cf } like Gemini's summarize(), or throws
async function cfWrite(batch) {
  // (all of them are sorted into a group already; this smaller AI is not asked whether they are news for this site)
  const stories = batch.map(storyInput(3000)).map((s) => ({ ...s, always: true }));
  const prompt = writePrompt(stories);
  if (cfLeft(db, "write") < neuronsOf({ model: CF_WRITER, usage: { completion_tokens: CF_TOKENS * batch.length } }, prompt)) {
    throw new Error("the robot's part of Cloudflare's free allowance for today is used");
  }
  runStats.cfReq++;
  const out = await workerAI(prompt, (CF_TOKENS + 500) * batch.length + 500, { models: [CF_WRITER], timeoutMs: 100000 });
  const use = cfUse(db);
  use.write += neuronsOf(out, prompt);
  use.req++;
  const results = readWrite(out.text, stories);
  use.stories += results.filter((r) => r && !r.other).length;
  return { model: out.model, results, cf: true };
}

// geminiOff: Gemini's free limit for today is used up, so Cloudflare's AI writes at once
async function writeStories(maxRequests, geminiOff = false) {
  let cf = geminiOff && cfCanWrite(); // true = Cloudflare's AI writes (Gemini can't any more in this run)
  if (geminiOff && !cf) return log("[ai] Gemini's free limit for today is used up and Cloudflare's AI can't write now");
  let list = candidates(cf ? CF_WRITE_MAX * CF_WRITE_BATCH : Math.max(0, maxRequests) * BATCH, cf);
  log(`[ai] ${list.length} stories to write (${cf ? `by Cloudflare's AI, ${CF_WRITE_BATCH} a request` : `${maxRequests} requests of ${BATCH}`})`);
  const run = { stories: 0, in: 0, out: 0, think: 0 };
  let calls = 0;
  let failedInARow = 0;
  let i = 0; // the next story of the list
  let size = BATCH; // smaller after an answer that can't be used: one odd story must not hold up all the others
  let oddBefore = 0; // … it is somewhere before this place in the list
  let brokenInARow = 0; // answers with broken Hindi, one after the other
  let twice = []; // … and the stories of the second one
  const toCloudflare = (why) => {
    if (!cfCanWrite()) return false;
    list = [...list.slice(0, i), ...list.slice(i).filter((s) => !onceMore(s) && !(s.cfx >= CF_FAILS))];
    log(`[ai] ${why}: Cloudflare's AI (${CF_WRITER.split("/").pop()}) writes the rest of this run`);
    cf = true;
    return true;
  };
  while (i < list.length) {
    if (!cf && !MOCK && triesOf(PRIMARY) >= runTries) {
      log(`[ai] this run's share of the free limit is used (${triesOf(PRIMARY)} tries); the rest waits for the next run`);
      runStats.why ||= "share";
      break;
    }
    if (cf && runStats.cfReq >= CF_WRITE_MAX) {
      log(`[ai] Cloudflare's AI has written its ${CF_WRITE_MAX} requests for this run; the rest waits for the next run`);
      break;
    }
    if (Date.now() - started > RUN_BUDGET_MS - (cf ? 110e3 : 0)) {
      log("[ai] time is up for this run; the rest waits for the next run");
      runStats.why ||= "time";
      break;
    }
    const batch = list.slice(i, i + (cf ? CF_WRITE_BATCH : size));
    // read the full articles (only where the website allows robots)
    await pool(batch, 8, async (s) => {
      if (s._text) return; // already read (the same stories again after Gemini was busy)
      const art = await readArticle(s.u, { headline: s.t }).catch((e) => ({ ok: false, reason: e.message }));
      const feed = [s.t, s.x].filter(Boolean).join(". ");
      s._text = !art.ok ? feed : art.text.length < (s.x || "").length ? `${feed} ${art.text}` : art.text; // (some pages have fewer words than the feed)
      if (!s.img && art.image) s.img = art.image;
      s.rd = art.ok ? 1 : 0;
    });
    for (const s of batch) s.tr++;
    let out;
    try {
      if (MOCK) out = { model: "mock", results: batch.map(mockAnswer) };
      else if (cf) out = await cfWrite(batch);
      else {
        if (calls++ > 0) await sleep(Number(process.env.GEMINI_PAUSE_MS || site.gemini.pauseMs));
        out = await summarize(batch.map(storyInput(6000)));
      }
    } catch (err) {
      for (const s of batch) s.tr--; // no answer: not these stories' fault
      if (cf) {
        log(`[ai] Cloudflare's AI: ${String(err.message).slice(0, 160)} — the rest waits for the next run`);
        runStats.cfErr = String(err.message).slice(0, 160);
        break;
      }
      if (err instanceof QuotaError) {
        log(`[ai] free limit reached: ${err.message.slice(0, 120)}`);
        noteLimit();
        runStats.why = "limit";
        runStats.limit = lastLimit;
        if (toCloudflare("Gemini's free limit for today is used up")) continue; // the same stories
        log("[ai] the rest waits for the next run");
        break;
      }
      log(`[ai] batch failed: ${String(err.message).slice(0, 160)}`);
      // Google refuses to write about one of the stories, or the answer is broken: half of the stories next, until the
      // odd one stands alone; that one is left out
      if (err.unreadable) {
        runStats.lastErr = String(err.message).slice(0, 160);
        if (batch.length > 1) {
          size = Math.ceil(batch.length / 2);
          oddBefore = i + batch.length;
        } else {
          log(`[ai] Gemini can't write this story: ${batch[0].t.slice(0, 100)}`);
          batch[0].tr = 3;
          delete batch[0]._text;
          i++;
          size = BATCH;
          oddBefore = 0;
        }
        continue;
      }
      // Google's free service is busy ("high demand"): wait a little longer each time (1, 2, 3 minutes) and try the
      // same stories again while this run has time and tries left (every try counts against the free limit; the
      // robot's time on GitHub is free for this public repository). Still busy: Cloudflare's AI writes.
      failedInARow++;
      runStats.busy++;
      runStats.lastErr = String(err.message).slice(0, 160);
      const wait = Math.min(3 * BUSY_WAIT_MS, BUSY_WAIT_MS * failedInARow);
      if (failedInARow > MAX_BUSY || triesOf(PRIMARY) >= runTries || Date.now() - started + wait > RUN_BUDGET_MS - 60e3) {
        runStats.why = "busy";
        if (toCloudflare("Gemini is still busy")) continue; // the same stories
        log("[ai] Gemini is still busy and this run's time or share is used; the rest waits for the next run");
        break;
      }
      log(`[ai] Gemini is busy: the same stories again in ${wait / 1000} s`);
      await sleep(wait);
      continue; // the same batch again
    }
    failedInARow = 0;
    // the answer stopped too early: the stories without an entry are asked again with the next request
    const missing = Math.min(out.unwritten || 0, batch.length - 1);
    if (missing) {
      for (const s of batch.splice(-missing)) s.tr--; // (not their fault)
      runStats.cut += missing;
      log(`[ai] the answer stopped after ${batch.length} stories: ${missing} are asked again`);
    }
    // The Hindi of the whole answer is broken (scripts/lib/spelling.mjs): it is not used. Gemini is asked for the same
    // stories once more at once; after a second broken answer, and with Cloudflare's AI, they wait for the next run. When
    // the answer for the next stories is broken, too, Gemini has a bad day: Cloudflare's AI writes.
    // (one or two stories, asked alone, that look broken twice are only about something rare)
    const answered = out.results.slice(0, batch.length);
    const odd = wordsKnown().enough ? answered.flatMap((r, j) => (r && !r.other ? [oddWords(r, ownWords(batch[j]), wordsKnown())] : [])) : [];
    if (isBrokenAnswer(odd) && !(!cf && !missing && batch.length < 3 && brokenInARow === 1)) {
      log(`[ai] the Hindi of this answer by ${out.model} is broken, it is not used: ${odd.flatMap((x) => x.odd).slice(0, 8).join(", ")}…`);
      runStats.broken++;
      if (out.usage) countTokens(out.model, out.usage);
      brokenInARow++;
      // (only the second broken answer for the same stories counts as a try of theirs, and not when the next one is broken, too)
      if (!cf && brokenInARow === 2) twice = batch;
      else for (const s of batch) s.tr--;
      if (cf) for (const s of batch) s.cfx = (s.cfx || 0) + 1;
      if (cf || brokenInARow === 2) i += batch.length;
      if (cf || brokenInARow < 3) continue;
      for (const s of twice) s.tr--;
      runStats.why = "broken";
      if (toCloudflare("Gemini's Hindi is broken again and again")) continue;
      log("[ai] Gemini's Hindi is broken again and again; the rest waits for the next run");
      break;
    }
    brokenInARow = 0;
    i += batch.length;
    size = oddBefore > i ? Math.ceil((oddBefore - i) / 2) : BATCH;
    // A text about another story of the request (scripts/lib/mixed.mjs) is not used: its story is asked about again in the next
    // run. With the third text, the headline may simply not tell what the article is about
    const mixed = mixedUp(batch.map((s) => s.t), answered).filter((j) => batch[j].tr < 3);
    if (mixed.length) log(`[ai] ${mixed.length} texts are about another story of the request: ${mixed.map((j) => `"${answered[j].en.h}" (${batch[j].id})`).join(", ")}`);
    for (const j of mixed) answered[j] = null;
    runStats.mixed += mixed.length;
    const better = []; // single wrong words that were replaced by the article's own
    const sums = []; // … and wrong amounts
    const unsure = []; // what can't be used: an amount that is said in two ways, or a sentence that stops in the middle
    const fresh = []; // the stories with a new text, each with its article
    answered.forEach((r, j) => {
      const s = batch[j];
      const own = ownWords(s);
      const article = clip(s._text, 6000);
      const isNew = !onceMore(s);
      delete s._text;
      // Cloudflare's AI could not write it: no try of Gemini's is counted, and after the second time only Gemini writes it
      if (out.cf && (!r || r.other)) {
        s.tr--;
        s.cfx = (s.cfx || 0) + 1;
        return;
      }
      if (!r) return;
      // read in full, it is news for none of the site's groups, also when it came from the feed of one of them: a farmers'
      // newspaper tells the weather, too (only Gemini decides that)
      if (r.other && !onceMore(s)) return leaveOut(s);
      if (r.other) return; // (it should have been written: once more next time)
      if (!r.groups.length && (out.cf || onceMore(s))) r.groups = s.a?.g || s.sg || []; // (none given: those it had, or those from Gemini's sorting)
      delete s.cfx;
      better.push(...said(s, fixWords(r, own, wordsKnown())));
      sums.push(...said(s, repairTexts({ a: r, p: s.p }, own)));
      const two = contradictions(r, own).map((x) => `${x.join(" <> ")} (${s.id})`);
      if (isCut(r)) two.push(`half a sentence (${s.id})`);
      unsure.push(...two);
      if (two.length && s.tr < 2) return; // (written once more; the second answer is taken as it is)
      apply(s, r, out.model);
      if (s.s === "ok") fresh.push({ s, article, isNew });
    });
    secondReading(fresh);
    if (better.length) log(`[ai] ${better.length} damaged words put right: ${better.join(", ")}`);
    if (sums.length) log(`[ai] ${sums.length} wrong amounts put right: ${sums.join(", ")}`);
    if (unsure.length) log(`[ai] amounts said in two ways, and half sentences: ${unsure.join(", ")}`);
    runStats.words += better.length;
    runStats.amounts += sums.length;
    const written = answered.filter((r) => r && !r.other).length;
    const other = answered.filter((r) => r?.other).length;
    runStats.wrote += written;
    if (out.cf) runStats.cfWrote += written;
    const u = out.usage;
    if (u) {
      countTokens(out.model, u, { stories: written });
      run.stories += written;
      run.in += u.in;
      run.out += u.out;
      run.think += u.think;
    }
    log(`[ai] ${written}/${batch.length} written${other ? `, ${other} not news for this site,` : ""} by ${out.model}${out.variant ? ` (request shape ${out.variant})` : ""}${u ? ` · tokens: ${n0(u.in)} in, ${n0(u.out)} out, ${n0(u.think)} thinking` : ""}`);
  }
  for (const s of db.stories) delete s._text; // the articles' text is never saved
  secondReading([], true);
  await reading;
  for (const s of db.stories) if (s.s === "new" && s.tr >= 3) s.s = "fail";
  runStats.writeReq = calls;
  if (run.stories) {
    const per = (v) => n0(v / run.stories);
    log(`[ai] tokens this run: ${n0(run.in)} in, ${n0(run.out)} out, ${n0(run.think)} thinking for ${run.stories} stories (each: ${per(run.in)} in, ${per(run.out)} out, ${per(run.think)} thinking)`);
  }
}

// ---------- the second reading (scripts/lib/proof.mjs) ----------
// The model that compares the newspapers' reports (gemini.judges) also reads every new story once more, next to its article,
// while the next stories are being written. Its own free limit is enough for both; the question about the same news comes
// first. A story that it can't read (too busy, no time, limit) stays as it is.
const PROOF_BATCH = 9; // (of 36 stories with a mistake it found 14 when it got 16 stories at a time, and 18 when it got 9)
const PROOF_BUSY = 2; // after so many failures the rest of this run is not read a second time
const unread = [];
let reading = Promise.resolve();
let proofFailed = 0;
function secondReading(fresh, isEnd = false) {
  if (MOCK || !JUDGES.length) return;
  unread.push(...fresh);
  while (unread.length >= (isEnd ? 1 : PROOF_BATCH)) {
    const part = unread.splice(0, Math.ceil(unread.length / Math.ceil(unread.length / PROOF_BATCH))); // (13 left: 7 and 6)
    reading = reading.then(() => readAgain(part)).catch((err) => log(`[proof] ${err.stack || err}`));
  }
}
async function readAgain(fresh) {
  const why = proofFailed >= PROOF_BUSY ? "the second model failed twice" : Date.now() - started > RUN_BUDGET_MS ? "no time left" : judgeSpare() <= 0 ? "the rest of its free limit is for the same news" : "";
  if (why) return log(`[proof] ${fresh.length} stories are not read a second time: ${why}`);
  let r;
  try {
    r = await proofread(fresh.map(({ s, article }) => ({ title: s.t, text: article, published: s.p, hi: s.a.hi, en: s.a.en })));
  } catch (err) {
    proofFailed++;
    log(`[proof] no second reading of ${fresh.length} stories: ${String(err.message).slice(0, 160)}`);
    return;
  }
  countTokens(r.model, r.usage);
  const [changed, left, others] = [[], [], []];
  // (when it finds another event in most of the texts, it is wrong itself: exchanged texts were taken away before, and are rare)
  const odd = r.results.filter((p) => p && !p.fits).length;
  const sure = odd < 3 || odd * 2 <= fresh.length;
  if (!sure) log(`[proof] not believed: ${odd} of ${fresh.length} texts are about something else`);
  fresh.forEach(({ s, article, isNew }, i) => {
    const p = r.results[i];
    if (!p) return;
    runStats.proof++;
    // (a text about another event than its article: written again in the next run. What was on the site before stays there)
    if (!p.fits && sure && isNew && s.tr < 3) {
      others.push(`"${s.a.en.h}" (${s.id})`);
      s.s = "new";
      delete s.a;
      putPlace(s); // (that was the other event's place)
      return;
    }
    const facts = correct(s.a, p.mistakes);
    // (an amount that is right now in one language puts the other one right, too)
    if (facts.length) facts.push(...repairTexts(s, `${ownText(s)} . ${article}`));
    changed.push(...said(s, facts));
    left.push(...p.mistakes.filter((m) => m.why).map((m) => `${m.ours} → ${m.right} (${s.id}: ${m.why})`));
  });
  runStats.facts += changed.length;
  log(`[proof] ${r.results.filter(Boolean).length} stories read a second time by ${r.model}`);
  if (others.length) log(`[proof] ${others.length} texts are not about their article, they are written again: ${others.join(", ")}`);
  if (changed.length) log(`[proof] ${changed.length} facts as in the article: ${changed.join(", ")}`);
  if (left.length) log(`[proof] ${left.length} corrections not used: ${left.join("; ").slice(0, 1500)}`);
}

// ---------- repairs without AI: damaged Hindi (scripts/lib/spelling.mjs), and all others (scripts/lib/repair.mjs) ----------
const said = (s, changes) => changes.map((x) => `${x.join(" → ")} (${s.id})`); // (every change is in the log: nothing else remembers the old word)
let known = null; // the words of the whole database: collected when they are needed for the first time
const wordsKnown = () => (known ||= knownWords(db.stories));
// The stories that were saved before this was noticed are looked through once. Those of a broken answer get the mark "bad":
// the website shows only their English text until they are written again. Single wrong words are put right.
function repairSaved() {
  if (db.hindiCheck === HINDI_CHECK || !wordsKnown().enough) return;
  const broken = brokenStories(db.stories, wordsKnown());
  for (const s of broken) {
    const p = s.a.place || {};
    // no Hindi names of places are learned from it
    for (const [k, place] of [["tehsil_hi", s.loc?.t], ["local_hi", s.loc?.l]]) {
      const key = `${s.loc?.s}/${s.loc?.d}/${place}`;
      if (p[k] && db.names[key] === p[k]) delete db.names[key];
    }
    for (const k of ["local_hi", "tehsil_hi", "district_hi"]) delete p[k];
    Object.assign(s, { bad: 1, tr: 0 });
  }
  if (broken.length) known = null; // (without their words)
  const good = db.stories.filter((s) => s.a && !s.bad);
  const better = good.flatMap((s) => said(s, fixWords(s.a, `${s.t} ${s.x || ""}`, wordsKnown())));
  db.hindiCheck = HINDI_CHECK;
  log(`[check] saved stories: ${broken.length} with broken Hindi are written again`);
  log(`[check] ${better.length} damaged words put right: ${better.join(", ")}`);
}
// (a damaged record is never a reason to lose the stories of a run)
function guard(check) {
  try {
    check();
  } catch (err) {
    log(`[check] ${err.stack || err}`);
  }
}
// The same for the other repairs, behind the editor's corrections (which name the wrong words as they stood there). What says an
// amount in two ways is only in the log: only the editor can tell what is right
function repairOlder() {
  if (db.textCheck === TEXT_CHECK) return;
  const list = db.stories.filter((s) => s.a);
  const textOf = (s) => JSON.stringify([s.a, s.fill]);
  const before = list.map(textOf);
  const sums = list.flatMap((s) => said(s, repairTexts(s)));
  const unsure = list.filter((s) => !s.bad).flatMap((s) => contradictions(s.a, ownText(s)).map((x) => `${x.join(" <> ")} (${s.id})`));
  db.textCheck = TEXT_CHECK;
  log(`[check] ${list.filter((s, i) => textOf(s) !== before[i]).length} saved stories have better texts`);
  log(`[check] ${sums.length} wrong amounts put right: ${sums.join(", ")}`);
  if (unsure.length) log(`[check] amounts said in two ways (please look at them): ${unsure.join(", ")}`);
}

// ---------- the editor's corrections (config/corrections.json) and the offices of politicians (scripts/lib/offices.mjs) ----------
// Other words are put into a story at once. One that should be written again keeps its text until Gemini has written the new
// one (redo), and then db.followed remembers it
function followCorrections() {
  const { changes, again } = loadCorrections(db.followed);
  let words = 0;
  // (the words for a story are put into all its reports: each of them can be the shown one tomorrow)
  const shown = new Map(db.stories.filter((s) => s.s === "ok").map((s) => [s.id, [s.id, ...(s.aka || [])]]));
  for (const s of db.stories) {
    if (!s.a) continue;
    if (changeTexts(s, changes, s.s === "dup" ? shown.get(s.dup) : [])) {
      words++;
      putPlace(s); // (the right words can be those of its place)
    }
    const asked = s.s === "ok" && Object.values(againOf(s, again)).join();
    if (!asked) delete s.redo;
    else if (s.redo !== asked) Object.assign(s, { redo: asked, tr: 0 });
  }
  const waiting = db.stories.filter((s) => s.redo).length;
  if (words || waiting) log(`[check] the editor's corrections: other words in ${words} stories, ${waiting} are written again`);
}
function checkOffices() {
  const learned = learnOffices(db.stories);
  const changes = db.stories.filter((s) => s.a).flatMap((s) => said(s, fixOffices(s, learned)));
  if (changes.length) log(`[check] ${changes.length} offices as the newspapers write them: ${changes.join(", ")}`);
}

// ---------- texts with letters of the wrong language ----------
// (scripts/lib/letters.mjs) The new stories' texts are written again at once. Older stories wait for the last hour of
// Cloudflare's day (it ends at midnight UTC, 5:30 in India): what is then left of the robot's part would be lost.
const LETTERS_BATCH = 40; // texts a request: about 35 neurons
const LETTERS_MAX = 15; // requests a run
const LETTERS_SPARE = 600; // neurons that older stories leave at 23:00 for writing new ones at 23:30 (13 stories)
async function fixLetters() {
  if (MOCK || !workerReady()) return;
  const [fresh, older] = [[], []];
  for (const s of db.stories) {
    if (s.s !== "ok" || !s.a || s.bad || s.a.lt >= 2) continue; // (lt: how often its texts were asked for already)
    for (const x of wrongTexts(s.a)) (s.a.at > now - 3 * 3600e3 ? fresh : older).push({ s, x });
  }
  older.sort((a, b) => b.s.p - a.s.p);
  const lastHour = () => new Date().getUTCHours() === 23;
  const parts = (list, old) => Array.from({ length: Math.ceil(list.length / LETTERS_BATCH) }, (_, i) => ({ old, part: list.slice(i * LETTERS_BATCH, (i + 1) * LETTERS_BATCH) }));
  const asked = new Set();
  let good = 0;
  for (const { old, part } of [...parts(fresh, false), ...parts(older, true)].slice(0, LETTERS_MAX)) {
    if (Date.now() - started > RUN_BUDGET_MS - 60e3 || (old && !lastHour())) break;
    const texts = part.map(({ x }) => x);
    const prompt = lettersPrompt(texts);
    const cost = neuronsOf({ model: CF_WRITER, usage: { completion_tokens: 30 * part.length } }, prompt);
    if (cfLeft(db, "write") - (old && new Date().getUTCMinutes() < 30 ? LETTERS_SPARE : 0) < cost) break;
    const asking = Date.now();
    try {
      const out = await workerAI(prompt, 80 * part.length + 300, { models: [CF_WRITER], timeoutMs: 80000 });
      cfUse(db).write += neuronsOf(out, prompt);
      for (const { s } of part) asked.add(s);
      readLetters(out.text, texts).forEach((t, j) => {
        if (!t) return;
        const { s, x } = part[j];
        putText(s.a, x, plainWords(x.lang === "hi" ? hindiDates(t) : t, x.lang));
        good++;
      });
    } catch (err) {
      log(`[letters] ${String(err.message).slice(0, 160)}`);
      if (Date.now() - asking > 3000) cfUse(db).write += cost; // (the AI has worked, only its answer is lost)
      for (const s of new Set(part.map((x) => x.s))) s.a.lt = (s.a.lt || 0) + 0.4; // (given up after 5 requests without an answer)
      break;
    }
  }
  for (const s of asked) {
    fixSmall(s.a);
    s.a.lt = (s.a.lt || 0) + 1;
  }
  runStats.letters = good;
  if (fresh.length || asked.size) log(`[letters] ${good} texts with letters of the wrong language written again (${fresh.length} in new stories, ${older.length} in older ones)`);
}

// ---------- 4. the same news from several newspapers becomes one story (scripts/lib/join.mjs) ----------
// Which of the stories that are alike tell the same news is decided by a model of Gemini that writes nothing
// (config/site.json > gemini.judges): its free limit is its own. When it can't answer, the writing model is asked about the
// new stories, if it isn't busy, too, and this run's share has a try left. The stories that are saved already are only asked
// about when there is time, and when the free limit is enough for the new ones of all runs that are still to come today.
const JOIN_NEW_MS = 2 * 60e3; // new stories: asked until 2 minutes after the time for writing (one request takes at most 1 minute, or 2 with a second try)
const JOIN_NEW_REQ = 5; // requests about the new stories of one run (December 2026: 3 to 5 on average)
// What the judge's free limit has left for the second reading and for the saved stories, when the new stories of this run and
// of all that are still to come today are compared with the others
let judge; // (also for a run that goes on after midnight in California: the new day begins with 0)
function judgeSpare() {
  const day = judge?.day || today();
  judge ||= { day, before: Math.max(day[JUDGES[0]]?.tries || 0, day[JUDGES[0]]?.req || 0) - triesOf(JUDGES[0]) }; // (every try counts for Google, answered or not)
  return (site.gemini.judgeRequests || 500) - judge.before - JOIN_NEW_REQ * Math.ceil(msToReset(now) / (30 * 60e3)) - triesOf(JUDGES[0]);
}
const JOIN_SAVED_MS = 5 * 60e3; // saved stories: at most this long in one run (the new news waits for the end of the run)
const JOIN_WAITS = 2; // the judge is busy: so many times a pause and another try
const JOIN_FAILED = 12; // refused or unreadable questions in one run that are asked again in two halves (one group of 8 is found with the 4th)
async function joinReports(geminiOff) {
  const fix = loadCorrections();
  const gone = removedIds(fix);
  const leave = new Set(db.stories.filter((s) => s.redo || noteOf(s, fix.notes)).map((s) => s.id)); // (redo: it still has the wrong text)
  const since = Date.parse(`${daysOf(db.stories, site).first}T00:00:00+05:30`); // (the days before are among the older days)
  const begun = Date.now();
  let [asked, answered, failed, waits] = [0, 0, 0, 0];
  const lone = new Set(); // groups that got no readable answer, although nothing else was in the question
  judgeSpare(); // (before the first request: it counts what other runs have used today)
  const isTimeForSaved = () => Date.now() - begun < JOIN_SAVED_MS && Date.now() - started < RUN_BUDGET_MS - JOIN_SAVED_MS && judgeSpare() > 0;
  const question = async (groups, isSaved) => {
    if (MOCK) return null;
    for (;;) {
      if (isSaved ? !isTimeForSaved() : Date.now() - started > RUN_BUDGET_MS + JOIN_NEW_MS) return null;
      if (asked++) await sleep(Number(process.env.GEMINI_PAUSE_MS || site.gemini.pauseMs));
      const models = [...JUDGES, ...(isSaved || geminiOff || runStats.why === "busy" || triesOf(PRIMARY) >= runTries ? [] : [PRIMARY])];
      try {
        const r = await sortReports(groups, models);
        answered++;
        countTokens(r.model, r.usage);
        return r.answers;
      } catch (err) {
        runStats.joinErr = String(err.message).slice(0, 160);
        if (err instanceof QuotaError) {
          noteLimit();
          return null;
        }
        // Because of one of these groups Google refuses the question, or its answer is empty or broken, and so it would be
        // in every run: the others are asked about without it, and its words alone decide. (When Google refuses many of
        // them, the words decide for all the others, too; when many answers can't be read, the others wait.)
        if (err.unreadable) {
          if (++failed > JOIN_FAILED) return err.refused ? groups.map(() => "words") : null;
          if (groups.length === 1) {
            if (err.refused) return ["words"];
            lone.add(groups[0]);
            return [null];
          }
          const half = Math.ceil(groups.length / 2);
          const first = await question(groups.slice(0, half), isSaved);
          const rest = first && (await question(groups.slice(half), isSaved));
          return first && [...first, ...(rest || groups.slice(half).map(() => null))];
        }
        if (err.late || waits++ >= JOIN_WAITS) return null;
        await sleep(BUSY_WAIT_MS);
      }
    }
  };
  // (nothing else in the same question can be read: then it may not be because of the lone group, which waits for another run)
  const ask = async (groups, isSaved) => {
    const before = answered;
    return (await question(groups, isSaved))?.map((a, i) => a || (answered > before && lone.has(groups[i]) ? "words" : null));
  };
  const models = [...JUDGES, PRIMARY];
  const sentBefore = models.map(triesOf);
  const r = await joinNews(db, { onSite, leave, gone, since, ask });
  const sent = models.map((m, i) => [triesOf(m) - sentBefore[i], m]).filter(([n]) => n); // (every request, answered or not)
  runStats.joinReq = sent.reduce((sum, [n]) => sum + n, 0);
  if (triesOf(JUDGES[0])) usageOf(JUDGES[0], judge.day).tries = judge.before + triesOf(JUDGES[0]);
  runStats.joined = r.joined;
  runStats.left = r.left;
  runStats.joinWait = r.waiting;
  log(`[join] ${r.compared} reports compared with all others; ${r.asked} groups of stories that are alike (${sent.map(([n, m]) => `${n} requests to ${m}`).join(", ") || "no request"}): ${r.joined} tell the same news as another one${r.left ? `, ${r.left} reports of another day left their story` : ""}${r.waiting ? `; ${r.waiting} wait for the next run` : ""}${runStats.joinErr ? ` (${runStats.joinErr})` : ""}`);
}

// Sorting first (new news can only be shown once it is sorted), then writing — together never more than this
// run's share of today's free limit (scripts/lib/pace.mjs)
const SORT_MAX = 4; // requests per run; a big pile of unsorted headlines is sorted over several runs
async function ai() {
  if (args.has("--no-ai")) return log("[ai] skipped (--no-ai)");
  if (!hasKey() && !MOCK) return log("[ai] no GEMINI_API_KEY: nothing is sorted or written");
  const day = googleDay(now);
  if (db.aiShape && now - db.aiShape.at < 7 * 86400e3) requestShapes.set(db.aiShape.v); // a week, then all shapes are tried again
  else db.aiShape = { at: now, v: {} };
  // A limit learned by the first version counted the stand-in models too (one of them allows only 20 requests a
  // day): start again from the first guess
  if (!db.aiLimit?.from) {
    db.aiLimit = { req: site.gemini.dailyRequests || 420, day, from: "guess" };
    for (const d of Object.values(db.aiUsage || {})) delete d._hit;
  }
  if (db.aiLimit.day !== day) {
    // Google's own number stays; a guess is checked against yesterday
    if (db.aiLimit.from !== "google") {
      const prev = Object.keys(db.aiUsage || {}).filter((d) => d < day).sort().pop();
      const y = prev && db.aiUsage[prev];
      db.aiLimit.req = Math.max(Math.round((site.gemini.dailyRequests || 420) / 2), learnLimit(db.aiLimit.req, y && { hit: !!y._hit, req: y[PRIMARY]?.req || 0 }));
    }
    db.aiLimit.day = day;
  }
  const budget = runBudget({ limit: db.aiLimit.req, used: usedToday(), msLeft: msToReset(now) });
  log(`[ai] free limit ${db.aiLimit.from === "google" ? "" : "~"}${db.aiLimit.req} requests a day for ${PRIMARY}${db.aiLimit.from === "google" ? " (Google's number)" : ""}, ${usedToday()} used today; this run may use ${budget}`);
  runTries = budget; // this run's share of the free limit, counted in tries (answered or not)
  dayAtStart = googleDay(Date.now());
  usedAtStart = usedToday();
  // Gemini's free limit for today is used up (by the robot's count, or Google said so): Cloudflare's AI sorts and
  // writes at once, within the robot's part of its free daily allowance
  const geminiOff = !MOCK && (usedToday() >= db.aiLimit.req || !!today()._hit);
  if (geminiOff) {
    log("[ai] Gemini's free limit for today is used up: Cloudflare's free AI sorts and writes");
    runStats.why = "limit";
  }
  const sorted = await sortNew(Math.min(SORT_MAX, budget), geminiOff);
  await writeStories(budget - sorted, geminiOff);
  await fixLetters().catch((err) => log(`[letters] ${err.stack || err}`)); // (never a reason to lose the stories of this run)
  guard(checkOffices);
  await joinReports(geminiOff).catch((err) => log(`[join] ${err.stack || err}`));
  saveTries();
  db.aiShape.v = requestShapes.get();
  if (db.cfUse) {
    const u = cfUse(db);
    log(`[ai] Cloudflare's free AI today (UTC): the robot used ${Math.round(u.sort + u.write)} neurons (${Math.round(u.sort)} sorting ${u.sorted} headlines, ${Math.round(u.write)} writing ${u.stories} stories); ${cfLeft(db, "write")} left`);
  }
  // this run in a few numbers (the last 200 runs, about 4 days)
  const { sortReq, sortBusy, sortCf, writeReq, wrote, cut, busy, cfReq, cfWrote, why, limit, lastErr, cfErr, letters, broken, mixed, words, amounts, proof, facts, joined, left, joinReq, joinWait, joinErr } = runStats;
  db.runLog = [...(db.runLog || []), { at: now, budget, tries: triesOf(PRIMARY), sortReq, sortBusy, sortCf, writeReq, wrote, ...(cut ? { cut } : {}), busy, cfReq, cfWrote, ...(letters ? { letters } : {}), ...(broken ? { broken } : {}), ...(mixed ? { mixed } : {}), ...(words ? { words } : {}), ...(amounts ? { amounts } : {}), ...(proof ? { proof } : {}), ...(facts ? { facts } : {}), ...(joined ? { joined } : {}), ...(left ? { left } : {}), ...(joinReq ? { joinReq } : {}), ...(joinWait ? { joinWait } : {}), ...(joinErr ? { joinErr } : {}), why: why || "done", ...(limit ? { limit } : {}), ...(lastErr ? { lastErr } : {}), ...(cfErr ? { cfErr } : {}) }].slice(-200);
}

// "Trending now": what India searches on Google (sorted into the site's groups in step 2)
async function trends() {
  if (args.has("--no-fetch")) return;
  try {
    const r = await updateTrends(db.trends?.list || []);
    db.trends = { at: now, list: r.list };
    log(`[trends] ${r.fresh} topics from Google Trends, ${r.list.length} kept`);
  } catch (err) {
    log(`[trends] ${err.message} — the last topics stay`);
  }
}

// ---------- 4. extras ----------
async function extras() {
  if (args.has("--no-fetch")) return;
  // trailers & songs and the gold & silver rates are not on the site any more (no Movies or Gold & Silver group)
  delete db.videos;
  delete db.videosAt;
  delete db.metals;
}

// ---------- 5. forget old stories ----------
function prune() {
  const before = db.stories.length;
  const days = forgetDays(db);
  for (const s of db.stories) if (s.s === "skip" && (s.a || s.x || s.img)) leaveOut(s); // (left out by an earlier version)
  for (const [k, t] of Object.entries(db.seen)) if (now - t > (site.keepDays + 1) * 86400e3) delete db.seen[k];
  log(`[prune] ${before - db.stories.length} old stories removed${days.length ? ` (${days.join(", ")})` : ""}, ${db.stories.length} kept`);
}

// Gemini sometimes wrote "Not mentioned" where a place's name should be, or a Hindi name in other letters (such
// names are now dropped when its answer comes in). Stories and learned names saved earlier are put right here.
function fixPlaces() {
  let stories = 0;
  for (const s of db.stories) {
    const p = s.a?.place;
    if (!p) continue;
    let moved = false;
    for (const [k, v] of Object.entries(p)) {
      if (!v || (k.endsWith("_hi") ? inHindi(v) : !isNotSaid(v))) continue;
      p[k] = "";
      if (!k.endsWith("_hi")) moved = true;
    }
    if (!moved) continue;
    putPlace(s);
    stories++;
  }
  let learned = 0;
  for (const [k, v] of Object.entries(db.names)) {
    if (inHindi(v) && !k.includes("not-mentioned")) continue;
    delete db.names[k];
    learned++;
  }
  if (stories || learned) log(`[places] "not mentioned" was saved as a place name in ${stories} stories and ${learned} learned names: put right`);
  const same = settleNames(db, wordsKnown());
  if (same.names || same.stories) log(`[places] ${same.names} learned Hindi names and the names in ${same.stories} stories now as most stories write them`);
}

// unsummarized stories still need a place
function locateAll() {
  for (const s of db.stories) if (!s.loc) putPlace(s);
}

// Two timers can start this: the outside timer (cron-job.org, every 30 minutes) and GitHub's own timer (backup).
// When GitHub's timer fires right after another run, there is nothing new to do: skip, and save Gemini's free limit.
const RECENT_MIN = 20;
if (process.env.RUN_EVENT === "schedule" && db.saved && Date.now() - db.saved < RECENT_MIN * 60e3) {
  log(`[update] the news was updated ${Math.round((Date.now() - db.saved) / 60e3)} min ago by another run — nothing to do`);
  process.exit(0);
}

if (!args.has("--no-fetch")) await readFeeds();
await trends();
dropTwins();
repairSaved();
followCorrections();
guard(repairOlder);
locateAll();
await ai();
fixPlaces(); // (the new stories' places, too)
await extras();
prune();
const size = saveDB(db);
const count = (st) => db.stories.filter((s) => s.s === st).length;
log(`[done] ${count("ok")} written, ${count("new")} waiting, ${count("skip")} not in the site's groups, ${count("dup")} duplicates, ${count("fail")} failed · db ${(size / 1e6).toFixed(1)} MB · ${((Date.now() - started) / 1000).toFixed(0)} s`);
if (COVERED.length === 0) log("warning: no covered states in config/places.json");
