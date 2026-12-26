// One story for the same news from several newspapers. (Which reports tell the same news: same.mjs.)
//
// Every newspaper's report is a record of its own in the news database. Of those that tell the same news, one is the story
// on the website (s: "ok"), and the others point to it (s: "dup", dup: its id). The story
//   - shows the text, the photo and the time of the newest newspaper;
//   - keeps its address: when a newer report comes in, the two records exchange what belongs to a newspaper's text (TEXT);
//   - also: the other newspapers' reports, the newest first, with what the website needs of them;
//   - fill: answers that its own text leaves open, each from the newest other report that has it, with its newspaper;
//   - aka: the former addresses of stories that had a page of their own before they became a part of this one;
//   - p0: when the first of all these reports came out.
import { boldWords } from "../../src/assets/js/ui.js";
import { WHEN, WHERE, isNotSaid } from "./answers.mjs";
import { badEnglish, badHindi } from "./letters.mjs";
import { AGREE, ASK, CLOSEST, SURE, finder } from "./same.mjs";

const JOINED = ["also", "fill", "aka", "p0"];
const TEXT = ["u", "src", "pub", "l", "t", "x", "img", "p", "lv", "st", "d", "th", "gh", "pr", "sg", "a", "loc", "sc", "rd", "tr", "cfx", "ck"];
const MOST_LINKS = 20;
export const MANY = 40; // stories in one question to Gemini

const isWritten = (s) => !!(s.a?.hi?.h && s.a?.en?.h) && !s.bad; // (bad: nobody can read its Hindi, it is written again first)
const isOlder = (a, b) => a.p < b.p || (a.p === b.p && a.id < b.id);
// Has a story the paragraph? (stories from before 25 December 2026 have only answers)
const hasParagraph = (s) => !!s.a.en.p?.length;

// ---------- joining two stories ----------
// The names in a report's text: the search and the Stocks box find the story by them, although it shows another newspaper's
// text (also when the report itself has left the database). They are the answers to "Who?", the bold words of the paragraph
// (a story from before 25 December 2026 has none: its answer to "What?"), and the names in the English answers
const [WHAT, WHO] = [0, 1];
const NAMES = /\p{Lu}[\p{L}\p{N}&'’-]*(?:\s+\p{Lu}[\p{L}\p{N}&'’-]*)*/gu;
function namesIn({ hi, en }) {
  const main = [hi, en].flatMap((v) => [v.q[WHO], ...(v.p?.length ? v.p.flatMap(([, text]) => boldWords(text)) : [v.q[WHAT]])]);
  const others = en.q.filter((x, i) => ![WHO, WHERE, WHEN].includes(i) && !isNotSaid(x)).flatMap((x) => x.match(NAMES) || []);
  return [...new Set([...main.filter((x) => !isNotSaid(x)), ...others])].join(" · ");
}
const report = (s) => ({ u: s.u, pub: s.pub, p: s.p, h: { hi: s.a.hi.h, en: s.a.en.h }, g: s.a.g, m: s.a.imp, sc: s.sc, loc: s.loc, w: namesIn(s.a) });

function exchange(a, b) {
  for (const k of TEXT) {
    const [x, y] = [a[k], b[k]];
    if (y === undefined) delete a[k];
    else a[k] = y;
    if (x === undefined) delete b[k];
    else b[k] = x;
  }
}

// The answers (and the photo) that a story's own text leaves open. others: the written reports, the newest first
function fillGaps(story, others, before = {}) {
  const isBad = { hi: badHindi, en: badEnglish }; // (letters of the wrong language: only a story's own answers are written again)
  // ("Where?": the website knows the country anyway, so only a report that names a state, a district or a town says more)
  const namesPlace = ({ a: { place = {} } }) => ["state", "district", "tehsil", "local"].some((k) => !isNotSaid(place[k]));
  const says = (s, i) => (i !== WHERE || namesPlace(s)) && ["hi", "en"].every((l) => !isNotSaid(s.a[l].q[i]) && !isBad[l](s.a[l].q[i]));
  const q = {};
  story.a.en.q.forEach((_, i) => {
    if (["hi", "en"].some((l) => !isNotSaid(story.a[l].q[i]))) return;
    const from = others.find((s) => says(s, i));
    if (from) q[i] = { hi: from.a.hi.q[i], en: from.a.en.q[i], pub: from.pub };
    else if (before.q?.[i]) q[i] = before.q[i]; // (its report has left the database)
  });
  const photo = others.find((s) => s.img);
  const img = story.img ? null : photo ? { u: photo.img, pub: photo.pub } : before.img;
  delete story.fill;
  if (Object.keys(q).length || img) story.fill = { ...(Object.keys(q).length ? { q } : {}), ...(img ? { img } : {}) };
}

// The records of the database, and which of them belong together
function records(db) {
  const byId = new Map(db.stories.map((s) => [s.id, s]));
  const parts = new Map(); // a story's id -> the records that point to it
  for (const s of db.stories) if (s.s === "dup" && s.dup) (parts.get(s.dup) || parts.set(s.dup, []).get(s.dup)).push(s);
  return { byId, parts, partsOf: (s) => parts.get(s.id) || [] };
}

// Makes one story of two that tell the same news, and returns it. onSite: the ids of stories that are on the website
// already: their address goes first, and the address that is given up leads to the story from now on
export function joinTwo(a, b, { parts, partsOf }, onSite = new Set()) {
  const first = Math.min(a.p0 ?? a.p, b.p0 ?? b.p);
  const later = Number(onSite.has(b.id)) - Number(onSite.has(a.id)) || a.f - b.f || (a.id < b.id ? -1 : 1);
  const [story, other] = later < 0 ? [a, b] : [b, a];
  const better = Number(hasParagraph(other)) - Number(hasParagraph(story)) || (isOlder(story, other) ? 1 : -1);
  if (better > 0) exchange(story, other);
  other.s = "dup";
  other.dup = story.id;
  const all = [...partsOf(story), other, ...partsOf(other)];
  for (const s of all) s.dup = story.id;
  parts.set(story.id, all);
  parts.delete(other.id);

  const links = [...(story.also || []), ...(other.also || [])];
  const known = all.filter(isWritten).map(report);
  const urls = new Set([story.u]);
  const newest = (x, y) => (y.p || 0) - (x.p || 0);
  const also = [...known, ...links].filter((r) => !urls.has(r.u) && urls.add(r.u)).sort(newest);
  // (too many: a newspaper's second link goes first, because the website shows only one of each)
  const once = otherPapers({ pub: story.pub, also });
  story.also = [...once, ...also.filter((r) => !once.includes(r))].slice(0, MOST_LINKS).sort(newest);
  fillGaps(story, all.filter(isWritten).sort((x, y) => y.p - x.p), { q: { ...other.fill?.q, ...story.fill?.q }, img: story.fill?.img || other.fill?.img });
  const aka = [...new Set([...(story.aka || []), ...(onSite.has(other.id) ? [other.id] : []), ...(other.aka || [])])];
  if (aka.length) story.aka = aka;
  story.p0 = first;
  for (const k of JOINED) delete other[k];
  return story;
}

// ---------- finding and joining the same news ----------
// Compares every story that has not been compared yet (no mark `ck`) with the older ones, and joins those that tell the
// same news: at once when the words are sure (SURE), or when Gemini says so.
//   onSite: the ids of the stories that were on the website before this run (the others are new)
//   leave: ids of stories that stay as they are (the editor corrected them)
//   gone: ids of stories that the editor removed. A new report of the same news is hidden behind them, and they stay as
//     they are, too. What is on the website already stays there
//   since: stories that came out before this time stay as they are, too (they leave the 7 newest days)
//   ask(asks, isSaved): Gemini's answers for up to MANY stories (readAsks in same.mjs), or null: it can't be asked now.
//     isSaved: none of them is new
// The new stories go first, then the saved ones: those of the first day (it leaves the 7 newest days next, and after that
// nothing can be joined any more), then the newest. A story that Gemini was not asked about, or that got no
// answer, waits for the next run.
export async function joinNews(db, { onSite = new Set(), leave = new Set(), gone = new Set(), since = 0, ask }) {
  const count = { compared: 0, sure: 0, asked: 0, joined: 0, waiting: 0 };
  const all = db.stories.filter((s) => isWritten(s) && (s.s === "ok" || s.s === "dup") && s.p >= since);
  const isStory = (s) => s.s === "ok" && !leave.has(s.id) && !gone.has(s.id);
  const open = all.filter((s) => isStory(s) && !s.ck);
  if (!open.length) return count;
  const { like, closest } = finder(all);
  const checked = new Set(all.filter((s) => s.ck));
  const isNew = (s) => !onSite.has(s.id);
  const decided = []; // [{ story, near, same: those of `near` that tell the same news }]
  const doubt = [];
  const bySure = ({ story, near }) => ({ story, near, same: near.filter((x) => x.like >= SURE) });
  for (const story of open) {
    // (every pair is compared once: the newer one with the older one, or the one that came late with those that were there)
    const isRival = (e) => (gone.has(e.id) ? e.s === "ok" && isNew(story) : isStory(e) && (checked.has(e) || isOlder(e, story)));
    const near = closest(story, isRival).filter((x) => x.like >= ASK).slice(0, CLOSEST);
    // (new stories: Gemini also looks at the sure ones, because now and then the words are wrong. "BJP releases its
    // manifesto for Birgaon" and "Congress releases its manifesto for Birgaon" are nearly the same words)
    // (the closest one is below AGREE: no answer could join them, so nobody is asked)
    if (!near.length || near[0].like < AGREE || (near[0].like >= SURE && !isNew(story))) decided.push(bySure({ story, near }));
    else doubt.push({ story, near });
  }
  const leavesNext = (s) => s.p < since + 24 * 3600e3;
  doubt.sort((a, b) => isNew(b.story) - isNew(a.story) || leavesNext(b.story) - leavesNext(a.story) || b.story.p - a.story.p);
  for (let i = 0; i < doubt.length; i += MANY) {
    const asks = doubt.slice(i, i + MANY);
    const answers = await ask(asks, !asks.some((x) => isNew(x.story)));
    if (!answers) break;
    asks.forEach((x, k) => answers[k] && decided.push({ ...x, answer: answers[k], same: x.near.filter((o, j) => answers[k][j] === "same" && o.like >= AGREE) }));
  }
  // no answer: the words decide alone when they are sure, all others wait for the next run
  const answered = new Set(decided.map((d) => d.story));
  for (const x of doubt) if (!answered.has(x.story) && x.near[0].like >= SURE) decided.push(bySure(x));
  count.sure = decided.filter((d) => !d.answer && d.same.length).length;
  count.compared = decided.length;
  count.asked = decided.filter((d) => d.answer).length;
  count.waiting = open.length - decided.length;

  // The oldest news first. Texts are named by their links (records exchange their texts).
  const db_ = records(db);
  const holder = new Map(all.map((s) => [s.u, s]));
  const storyWith = (u) => {
    const s = holder.get(u);
    return s.s === "dup" ? db_.byId.get(s.dup) : s;
  };
  const said = new Map(); // "link link" -> what two texts are to each other
  for (const d of decided) d.near.forEach((o, j) => said.set(`${d.story.u} ${o.story.u}`, d.answer?.[j] || (o.like >= SURE ? "same" : "")));
  const shownFirst = (a, b) => gone.has(a.story.id) - gone.has(b.story.id); // (the editor has left another story with this news)
  const plan = decided.map((d) => ({ u: d.story.u, p: d.story.p, story: d.story, same: d.same.sort(shownFirst).map((o) => o.story.u) })).sort((a, b) => a.p - b.p);
  for (const d of plan) d.story.ck = 1;
  for (const { u, same } of plan) {
    for (const v of same) {
      const [mine, target] = [storyWith(u), storyWith(v)];
      if (mine === target) break; // (joined already)
      const isHidden = gone.has(target?.id);
      if (!target || (isHidden && onSite.has(mine.id))) continue;
      // the other text is not the one that the website shows any more: then the shown one must be the same news, too
      if (target.u !== v) {
        const known = said.get(`${u} ${target.u}`) || said.get(`${target.u} ${u}`);
        if (known ? known !== "same" : like(mine, target) < AGREE) continue;
      }
      if (isHidden) {
        for (const s of [mine, ...db_.partsOf(mine)]) Object.assign(s, { s: "dup", dup: target.id });
        for (const k of JOINED) delete mine[k];
      } else joinTwo(target, mine, db_, onSite);
      for (const s of [mine, target]) holder.set(s.u, s);
      count.joined++;
      break; // (never two stories by a third one: they were compared with each other before)
    }
  }
  return count;
}

// Once, for the stories that were joined before 27 December 2026 (by their headlines only, and without any of the above).
// Those that are alike enough are joined by today's rules. The others are stories of their own again and are compared as
// above; so are those that point to each other in a circle, or to a story that is not on the website: nobody could see them.
export function rejoin(db, { leave = new Set(), since = 0 } = {}) {
  const LEAST = 0.5;
  const { byId } = records(db);
  const { like } = finder(db.stories.filter((s) => isWritten(s) && (s.s === "ok" || s.s === "dup")));
  // the end of the chain when a story points to one that points to another one …
  const endOf = (s) => {
    const seen = new Set();
    while (s?.s === "dup" && s.dup && !seen.has(s)) {
      seen.add(s);
      s = byId.get(s.dup);
    }
    return s;
  };
  const old = db.stories.filter((s) => s.s === "dup" && s.dup).map((s) => ({ s, story: endOf(s) }));
  const joined = [];
  let free = 0;
  for (const { s, story } of old) {
    if (s.p < since || story?.p < since) continue; // (they leave the 7 newest days)
    if (story?.s === "ok") s.dup = story.id;
    else if (story?.s === "dup" && !story.dup) s.dup = ""; // (its story is among the older days)
    if (!isWritten(s) || !s.dup || leave.has(s.dup)) continue;
    if (story?.s === "ok" && isWritten(story)) {
      story.also = (story.also || []).filter((r) => r.u !== s.u);
      if (like(story, s) >= LEAST) {
        joined.push([story, s]);
        continue;
      }
    } else if (!story) continue;
    s.s = "ok";
    delete s.dup;
    free++;
  }
  for (const [, s] of joined) delete s.dup; // (joinTwo sets it again)
  const all = records(db);
  const onSite = new Set(joined.map(([story]) => story.id));
  for (const [story, s] of joined.sort((a, b) => a[1].p - b[1].p)) joinTwo(story, s, all, onSite);
  // The links: without those of reports that are a story of their own now or belong to another one; and those of reports
  // that were never written with their time, so that they stand in the right place
  const byLink = new Map(db.stories.map((s) => [s.u, s]));
  for (const s of db.stories) {
    if (!s.also) continue;
    s.also = s.also.filter((r) => !byLink.has(r.u) || endOf(byLink.get(r.u)) === s);
    if (!s.also.length) delete s.also;
    if (!s.also) continue;
    for (const r of s.also) r.p ||= byLink.get(r.u)?.p || 0;
    s.also.sort((x, y) => y.p - x.p);
    const first = Math.min(...s.also.map((r) => r.p || s.p));
    if (first < (s.p0 ?? s.p)) s.p0 = first;
  }
  return { joined: joined.length, free };
}

// ---------- what the website shows of the other newspapers ----------
// One link for each newspaper besides the shown one, the newest first
export function otherPapers(s) {
  const seen = new Set([s.pub?.en]);
  return (s.also || []).filter((r) => r.pub?.en && !seen.has(r.pub.en) && seen.add(r.pub.en));
}
// Its answers in one language (q) with those that only another report gives, and the newspaper's name when it is another one:
// { q, by: { 14: "NDTV" } }
export function filledAnswers(s, lang, q) {
  const by = {};
  for (const [i, f] of Object.entries(s.fill?.q || {})) {
    if (i >= q.length || !isNotSaid(q[i])) continue;
    q[i] = f[lang];
    if (f.pub.en !== s.pub.en) by[i] = f.pub[lang] || f.pub.en;
  }
  return Object.keys(by).length ? { q, by } : { q };
}
// The groups of its own text, and those that at least half of the reports have. "Scams & Fraud" stands alone (such news is
// in no other group), so most of them must say so.
export function groupsOf(s) {
  const all = [s.a.g, ...(s.also || []).map((r) => r.g).filter(Boolean)];
  const twice = (g) => 2 * all.filter((x) => x.includes(g)).length;
  if (twice("scams") > all.length || (twice("scams") === all.length && s.a.g.includes("scams"))) return ["scams"];
  const found = [...new Set(all.flat())].filter((g) => g !== "scams");
  const groups = found.filter((g) => s.a.g.includes(g) || twice(g) >= all.length);
  return groups.length ? groups : found.slice(0, 2);
}
// Where it happened, by all the reports: a newspaper often names the district that another one leaves out. The story is in
// the lists of all these places. [{ loc, sc, m, lv }], its own text's first
export const areasOf = (s) => [{ loc: s.loc || { c: "in" }, sc: s.sc || "country", m: s.a?.imp, lv: s.lv }, ...(s.also || []).filter((r) => r.loc).map(({ loc, sc, m }) => ({ loc, sc, m }))];
