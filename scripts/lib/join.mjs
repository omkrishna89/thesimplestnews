// One story for the same news from several newspapers. (Which reports tell the same news: same.mjs.)
//
// Every newspaper's report is a record of its own in the news database. Of those that tell the same news, one is the story
// on the website (s: "ok"), and the others point to it (s: "dup", dup: its id). The story
//   - shows the text, the photo and the time of one newspaper: the newest that tells the news well, not one that tells it only
//     from the side or in one sentence (GOOD, NEWER, PARAGRAPH; howFitting in same.mjs);
//   - keeps its address: when another text is shown, the two records exchange what belongs to a newspaper's text (TEXT);
//   - also: the other newspapers' reports, the newest first, with what the website needs of them;
//   - fill: answers that its own text leaves open, each from the report that is most like it, with its newspaper;
//   - aka: the former addresses of stories that had a page of their own before they became a part of this one;
//   - p0: when the first of all these reports came out;
//   - seen: what Gemini said about other stories that are alike: { id: [reports, same, other] }: the number of reports that
//     both had, how many answers called them the same news, and how many another news.
//
// The middle of a story is the report that is most like its others. It speaks for the story when stories are compared.
// (When the shown text did, until 27 December 2026, a report that told the news from the side led the story away, and the
// next report of the same news became a second story.)
import { boldWords } from "../../src/assets/js/ui.js";
import { WHEN, WHERE, isNotSaid, misfits } from "./answers.mjs";
import { badEnglish, badHindi } from "./letters.mjs";
import { AGREE, ANYWHERE, SURE, dateOf, dayOf, finder, howFitting, isDaily, namesDate } from "./same.mjs";
import { hash } from "./util.mjs";

const JOINED = ["also", "fill", "aka", "p0", "seen"];
const TEXT = ["u", "src", "pub", "l", "t", "x", "img", "p", "lv", "st", "d", "th", "gh", "pr", "sg", "a", "loc", "sc", "rd", "tr", "cfx", "ck", "bad"];
const MOST_LINKS = 100; // (the lists of the places and the search need them all; the biggest news of a week had 69 reports)
// Which report a story shows: the one that is worth the most.
//   GOOD: how well it tells the news (howFitting: the best one 1); from here on, better doesn't matter
//   NEWER: for every day that it came out later. So the newest of the good ones is shown, and one that tells the news from
//     the side only when it is much newer
//   PARAGRAPH: when it has one of 3 sentences or more (LONG), and less for a shorter one: some feeds tell hardly more than the
//     headline. (The newest report about "Japan's SMBC to take control of Yes Bank" has one sentence, The Hindu's from six
//     hours before has four. Stories from before 25 December 2026 have only answers)
//   STAYS: for the one that is shown already. How alike two texts are depends on the other news, too, and changes a little
//     with every run: without this, two reports would take turns
// Of prices, markets and the weather simply the newest with a paragraph is shown, however short: it has the latest numbers.
// Measured on 28 December 2026 with the 218 biggest stories (two judges had said of every headline whether it tells the main
// news), while their 1,894 reports came in one after the other: the newest report tells the main news in 88 of 100 steps, the
// newest one with most of the common words in its headline (the rule until then) in 91, and this one in 95 (stories with 8
// reports and more: 96 instead of 88). In return, it came out 38 minutes before the newest one on average, instead of 29.
// (The length of the paragraph counts since 2 January 2027: 95 of 100 as before, and of 1,329 stories from several newspapers
// 23 show another report because of it: 21 times a better one, and never a worse one)
const [GOOD, NEWER, PARAGRAPH, LONG, STAYS] = [0.85, 0.6, 0.4, 3, 0.005];
const LOOKED = 2; // a text's mark `ck`: it was compared with all texts that are alike (1: before 27 December 2026, with the shown ones)

const hasText = (s) => !!(s.a?.hi?.h && s.a?.en?.h);
const isWritten = (s) => hasText(s) && !s.bad; // (bad: nobody can read its Hindi)
const remember = (story, id, known) => ((story.seen ||= {})[id] = known.map((n, i) => Math.max(n, story.seen[id]?.[i] || 0)));
const isOlder = (a, b) => a.p < b.p || (a.p === b.p && a.id < b.id);
// The reports of two stories: 1 when all those of one came out before those of the other, 0 when they came out side by side
// (0.5: of all pairs of a report here and one there, three of four have the same order)
function apart(a, b) {
  const [x, y] = [a, b].map((s) => [s, ...(s.also || [])].map((r) => r.p));
  const order = x.flatMap((p) => y.map((q) => Math.sign(q - p)));
  return Math.abs(order.reduce((n, k) => n + k, 0)) / order.length;
}

// ---------- the reports of a story ----------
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
// (nobody can read the Hindi of a "bad" text: its English stands for it)
function report(s) {
  const [hi, en] = [s.bad ? s.a.en : s.a.hi, s.a.en];
  return { u: s.u, pub: s.pub, p: s.p, h: { hi: hi.h, en: en.h }, g: s.a.g, m: s.a.imp, sc: s.sc, loc: s.loc, w: namesIn({ hi, en }) };
}

function exchange(a, b) {
  for (const k of TEXT) {
    const [x, y] = [a[k], b[k]];
    if (y === undefined) delete a[k];
    else a[k] = y;
    if (x === undefined) delete b[k];
    else b[k] = x;
  }
}

// The answers (and the photo) that a story's own text leaves open. others: the reports that may fill them, those that are
// most like it first. before: what was filled in until now. It stays when its report has left the database, but not when
// the report is still there and may not fill it any more: it isn't like the shown text (odd: the newspapers of such
// reports), or its "Where?" is in another country. An answer that doesn't answer its question (misfits in answers.mjs)
// fills nothing: the next report's is taken
function fillGaps(story, others, before = {}, odd = new Set()) {
  const isBad = { hi: badHindi, en: badEnglish }; // (letters of the wrong language: only a story's own answers are written again)
  // ("Where?": the website knows the country anyway, so only a report that names a state, a district or a town says more,
  // and not one from another country than the one that the shown text names)
  const namesPlace = ({ a: { place = {} } }) => ["state", "district", "tehsil", "local"].some((k) => !isNotSaid(place[k]));
  const country = (s) => s.loc?.c || "in";
  const isElsewhere = (s) => !isNotSaid(story.a.place?.country) && country(s) !== country(story);
  const says = (s, i) => (i !== WHERE || (namesPlace(s) && !isElsewhere(s))) && ["hi", "en"].every((l) => !isNotSaid(s.a[l].q[i]) && !isBad[l](s.a[l].q[i])) && !misfits(i, s.a.hi.q[i], s.a.en.q[i]);
  const stays = (x, i) => x && !odd.has(x.pub?.en) && !(i === WHERE && others.some((s) => s.pub?.en === x.pub?.en && isElsewhere(s)));
  const q = {};
  story.a.en.q.forEach((_, i) => {
    if (["hi", "en"].some((l) => !isNotSaid(story.a[l].q[i]))) return;
    // ("When?": rather a date than "today" or "Wednesday", which say nothing a few days later)
    const from = (i === WHEN && others.find((s) => says(s, i) && namesDate(s))) || others.find((s) => says(s, i));
    if (from) q[i] = { hi: from.a.hi.q[i], en: from.a.en.q[i], pub: from.pub };
    else if (stays(before.q?.[i], i) && !misfits(i, before.q[i].hi, before.q[i].en)) q[i] = before.q[i];
  });
  const photo = others.find((s) => s.img);
  const img = story.img ? null : photo ? { u: photo.img, pub: photo.pub } : stays(before.img) ? before.img : null;
  delete story.fill;
  if (Object.keys(q).length || img) story.fill = { ...(Object.keys(q).length ? { q } : {}), ...(img ? { img } : {}) };
}

// The stories of the database with their reports.
//   like, has: the likeness of two texts, and whether a record's text can be compared (finder in same.mjs)
//   onSite: the ids of stories that are on the website already: when two stories become one, their address goes first, and
//     the address that is given up leads to the story from now on
function families(db, { like, has }, onSite) {
  const byId = new Map(db.stories.map((s) => [s.id, s]));
  const parts = new Map(); // a story's id -> the records that point to it
  for (const s of db.stories) if (s.s === "dup" && s.dup) (parts.get(s.dup) || parts.set(s.dup, []).get(s.dup)).push(s);
  const partsOf = (s) => parts.get(s.id) || [];
  const textsOf = (s) => [s, ...partsOf(s)].filter(has);
  const middles = new Map(); // a story's id -> the link of its middle
  // (of two reports: the shown one)
  function middleOf(s) {
    const all = textsOf(s);
    if (all.length < 3) return s;
    if (!middles.has(s.id)) {
      const sums = all.map((x) => all.reduce((n, y) => n + (x === y ? 0 : like(x, y)), 0));
      middles.set(s.id, all[sums.indexOf(Math.max(...sums))].u);
    }
    return all.find((x) => x.u === middles.get(s.id));
  }
  // The story shows the text that is worth the most (GOOD, NEWER, PARAGRAPH, STAYS), and links to all the others.
  // textStays: only the links and the filled answers are put in order
  function arrange(story, textStays = false) {
    const texts = textStays ? [story] : textsOf(story);
    const isDay = isDaily(middleOf(story));
    const fit = isDay ? texts.map(() => 1) : howFitting(texts, like);
    const length = (s) => Math.min(1, (s.a.en.p?.length || 0) / (isDay ? 1 : LONG));
    const worth = texts.map((s, i) => Math.min(fit[i], GOOD) + (NEWER * (s.p - story.p)) / (24 * 3600e3) + PARAGRAPH * length(s) + (s === story ? STAYS : 0));
    const best = texts[worth.indexOf(Math.max(...worth))];
    if (best !== story) exchange(story, best);

    const others = partsOf(story).filter(hasText);
    const urls = new Set([story.u]);
    const newest = (x, y) => (y.p || 0) - (x.p || 0);
    const also = [...others.map(report), ...(story.also || [])].filter((r) => !urls.has(r.u) && urls.add(r.u)).sort(newest);
    // (too many: a newspaper's second link goes first, because the website shows only one of each)
    const once = otherPapers({ pub: story.pub, also });
    story.also = [...once, ...also.filter((r) => !once.includes(r))].slice(0, MOST_LINKS).sort(newest);
    // (a report from before the 7 newest days can't be compared any more: what it filled in stays. Prices, markets and the
    // weather: yesterday's report has no answers for today)
    const known = others.filter(has);
    const near = known
      .filter((s) => like(s, story) >= AGREE && (!isDaily(story) || dateOf(s) === dateOf(story)))
      .sort((x, y) => like(y, story) - like(x, story) || newest(x, y));
    fillGaps(story, near, story.fill, new Set(known.filter((s) => !near.includes(s)).map((s) => s.pub?.en)));
    if (!story.also.length) for (const k of ["also", "p0"]) delete story[k];
  }

  // The address of the other one, and those that led to it, lead to this story from now on
  function leadTo(story, other) {
    const aka = new Set([...(story.aka || []), ...(onSite.has(other.id) ? [other.id] : []), ...(other.aka || [])]);
    if (aka.size) story.aka = [...aka];
  }

  // Makes one story of two that tell the same news, and returns it
  function join(a, b) {
    const first = Math.min(a.p0 ?? a.p, b.p0 ?? b.p);
    const later = Number(onSite.has(b.id)) - Number(onSite.has(a.id)) || a.f - b.f || (a.id < b.id ? -1 : 1);
    const [story, other] = later < 0 ? [a, b] : [b, a];
    const all = [...partsOf(story), other, ...partsOf(other)];
    other.s = "dup";
    for (const s of all) s.dup = story.id;
    parts.set(story.id, all);
    parts.delete(other.id);
    middles.delete(story.id);
    story.also = [...(story.also || []), ...(other.also || [])];
    story.fill = { q: { ...other.fill?.q, ...story.fill?.q }, img: story.fill?.img || other.fill?.img };
    leadTo(story, other);
    // (what was another news than one of them is another news than this story)
    for (const [id, known] of Object.entries(other.seen || {})) remember(story, id, known);
    for (const s of db.stories)
      if (s.seen?.[other.id]) {
        remember(s, story.id, s.seen[other.id]);
        delete s.seen[other.id];
      }
    for (const id of [story.id, other.id]) if (story.seen) delete story.seen[id];
    story.p0 = first;
    for (const k of JOINED) delete other[k];
    arrange(story);
    return story;
  }

  // Reports that tell something else leave the story: they are stories of their own again. Returns them (those that are
  // alike stay together)
  function release(story, texts) {
    const out = new Set(texts.map((s) => s.u));
    const papers = new Set(texts.map((s) => s.pub?.en));
    const isFirst = texts.some((s) => s.p === story.p0);
    if (out.has(story.u)) exchange(story, textsOf(story).find((s) => !out.has(s.u)));
    // Each at its own address (the id is made of the link), else at one that nobody knows yet. The story keeps its address
    const own = (u) => partsOf(story).find((s) => s.id === hash(u));
    const at = (u) => partsOf(story).find((s) => s.u === u);
    const isNew = (s) => !story.aka?.includes(s.id);
    const free = [...out].sort((u, v) => !!own(v) - !!own(u)).map((u) => {
      const old = at(u);
      const s = own(u) || (isNew(old) ? old : partsOf(story).find(isNew) || old);
      if (s !== old) exchange(s, old);
      parts.set(story.id, partsOf(story).filter((x) => x !== s));
      // (an address that led to this story until now: when it joins another story at once, it must lead there)
      if (!isNew(s)) onSite.add(s.id);
      story.aka = story.aka?.filter((id) => id !== s.id);
      for (const k of ["dup", "ck"]) delete s[k];
      return Object.assign(s, { s: "ok", seen: { [story.id]: [textsOf(story).length + 1, 0, ENOUGH] } });
    });
    middles.delete(story.id);
    if (!story.aka?.length) delete story.aka;
    story.also = (story.also || []).filter((r) => !out.has(r.u));
    if (isFirst) story.p0 = Math.min(...[...textsOf(story), ...story.also].map((r) => r.p || story.p));
    const fill = story.fill || {};
    for (const [i, x] of Object.entries(fill.q || {})) if (papers.has(x.pub?.en)) delete fill.q[i];
    if (papers.has(fill.img?.pub?.en)) delete fill.img;
    arrange(story);
    // (only two were left, each at the other's address: now each goes to its own)
    if (!story.also) for (const s of free) if (hash(s.u) === story.id && hash(story.u) === s.id) exchange(s, story);
    return free.sort((a, b) => a.p - b.p).reduce((list, s) => {
      const near = list.findIndex((x) => like(middleOf(x), s) >= AGREE);
      if (near < 0) list.push(s);
      else list[near] = join(list[near], s);
      return list;
    }, []);
  }
  return { byId, partsOf, textsOf, middleOf, arrange, leadTo, join, release };
}

// ---------- finding and joining the same news ----------
// Two stories may tell the same news when a report of one is like a report of the other (AGREE, ANYWHERE). Gemini decides about
// them: it gets small groups of such stories, each shown by a few of its reports, and sorts the reports into pieces of news
// (same.mjs). What was measured with the real Gemini on 27 December 2026 (1,700 reports, sorted by hand):
//   - Small questions and little thinking are best. In questions of 200 reports Gemini has moods: in one it takes nearly
//     everything about a matter for the same news, in the next one hardly anything. When it thinks long about a few
//     reports, it finds a difference everywhere. The same 167 reports in four questions with little thinking: what it
//     called the same was right in 98 of 100 cases, and it missed 9 of 100 (in one big question: 94, and 13).
//   - In a big group (30 reports about one matter) it takes too much for the same news, so the groups are small, too. What
//     doesn't fit in is asked about in the next round, or in the next run.
//   - It never takes a story apart again (see below), so two answers must agree, and fewer must say the opposite. When
//     the words are nearly the same (CLEAR), they count as one of the two.
//   - Big news is asked about again and again, and when two stories tell it, most answers find a difference. Three that say
//     "the same" (OFTEN) are enough, even against more others, but only when the reports of both came out side by side
//     (MIXED). On 2 January 2027 40 pairs of stories had three such answers. 27 were the same news, and 13 another step of it,
//     whose reports come out later: "Ex-judge Satish Chandra Sharma heads Delimitation Commission", then "Satish Sharma takes
//     charge of Delimitation Commission" (6 and 18). Of the 17 that came out side by side 16 were the same news: "Opposition
//     questions new Delimitation Commission head", "Delimitation panel sparks political storm over picks" (8 and 18).
//     There may be at most 6 others for each of them (AGAINST): after many answers a few are wrong by chance. (The opposition's
//     questions came out side by side with the news about the ex-judge, too: 1 and 35.)
//   - "The same" is right nearly as often for reports with quite different words (NEAR), so it counts for them, too.
//   - Every answer counts, also about stories that were compared before and are in a group again because of a new report.
//     So a wrong decision is put right. Nobody is asked about them for their own sake, unless both together have at least
//     doubled and have three reports more: then everything starts anew, because then other reports speak for them.
//   - Gemini only joins stories. When it finds that a report tells something else than its story, it is wrong more often
//     than right, so the report stays. Only the reports of another day's prices leave their story, without a question: a
//     story about prices, markets or the weather has the one day that most of its reports name.
const ENOUGH = 2;
const OFTEN = 3;
const AGAINST = 6;
const MIXED = 0.5;
const CLEAR = 0.9;
const NEAR = 0.15; // "the same" also counts for two stories that nobody asked about (below), when some of their words are the same
const LINES = 16; // reports in one group
const MANY = 50; // … and in all groups of one question
const [FEW, SOME] = [3, 5]; // so many reports show a story that has more of them (SOME: when the group has room)
const ROUNDS = 4;

//   onSite: the ids of the stories that were on the website before this run (the others are new)
//   leave: ids of stories that stay as they are (the editor corrected them)
//   gone: ids of stories that the editor removed. A new report of the same news is hidden behind them, and they stay as
//     they are, too. What is on the website already stays there (but late: a new report that got no answer about removed
//     news in its first run counts as new until it gets one; its address leads to the removed story then)
//   since: stories that came out before this time stay as they are, too (they leave the 7 newest days)
//   ask(groups, isSaved): groups: [[text, …], …]. Gemini's answers: for each group the piece of news (a number) that every
//     text tells; "words" (it will never answer: the words decide); or null (no answer this time). Or null instead of all
//     answers: it can't be asked now. isSaved: no story in these groups is new
// The new stories go first, then the saved ones: those of the first day (it leaves the 7 newest days next, and after that
// nothing can be joined any more), then the biggest. What isn't decided waits for the next run, but the words join two
// stories alone when they are very sure (SURE) and no answer says the opposite.
export async function joinNews(db, { onSite: before = [], leave = new Set(), gone = new Set(), since = 0, ask }) {
  const count = { compared: 0, asked: 0, sure: 0, joined: 0, left: 0, waiting: 0 };
  const onSite = new Set(before); // (the addresses of reports that leave their story are added)
  const all = db.stories.filter((s) => isWritten(s) && (s.s === "ok" || s.s === "dup") && s.p >= since);
  // Texts are named by their links (records exchange their texts). holder: the record that has a text now
  const holder = new Map(all.map((s) => [s.u, s]));
  const texts = () => [...holder.values()];
  const found = finder(all, (u) => holder.get(u));
  const { like, closest } = found;
  const news = families(db, found, onSite);
  const { textsOf, middleOf } = news;
  const isShown = (s) => s?.s === "ok" && found.has(s) && !leave.has(s.id);
  const isGone = (s) => isShown(s) && gone.has(s.id);
  const isStory = (s) => isShown(s) && !gone.has(s.id);
  const isNew = (s) => !onSite.has(s.id) || !!s.late;
  const storyWith = (u) => {
    const s = holder.get(u);
    return s.s === "dup" ? news.byId.get(s.dup) : s;
  };
  const moved = (...list) => list.forEach((story) => textsOf(story).forEach((s) => holder.set(s.u, s)));
  const isOpen = (s) => s.ck !== LOOKED && isStory(storyWith(s.u));
  // A story about prices, markets or the weather has one day: the one that most of its reports name
  const dayOfStory = (story) => {
    if (!isDaily(middleOf(story))) return "";
    const days = textsOf(story).filter(isDaily).map(dayOf).filter(Boolean);
    const times = (day) => days.filter((x) => x === day).length;
    return days.reduce((best, day) => (times(day) > times(best) ? day : best), "");
  };

  // 0. A story that was written again because its text told other news (alone: an editor's correction, or the second reading)
  // keeps its address and its new text. The reports of the other news leave it, and the answers about the old text are forgotten
  for (const story of all.filter((s) => s.alone)) {
    delete story.alone;
    if (story.s !== "ok") continue;
    const free = news.release(story, textsOf(story).filter((s) => s !== story && like(s, story) < AGREE));
    for (const s of [story, ...free]) delete s.seen;
    for (const s of db.stories) if (s.seen) delete s.seen[story.id];
    moved(story, ...free);
  }

  // 1. Without a question: another day's prices leave their story (also later: a new report may have changed its day), and
  // every story shows its best report. (When its first reports are among the older days already, its text stays until a new
  // report joins it: only those that are left could be compared, and one that tells the news from the side might fit them best)
  // (First of all: a text whose Hindi nobody can read goes behind another newspaper's. Then it needn't be written again)
  const isBroken = (s) => s.s === "ok" && s.bad && s.p >= since && !leave.has(s.id) && !gone.has(s.id);
  for (const story of db.stories.filter((s) => isBroken(s) && textsOf(s).length)) {
    news.arrange(story);
    moved(story);
  }
  for (const story of new Set(texts().map((s) => storyWith(s.u)).filter(isStory))) {
    const reports = textsOf(story);
    if (reports.length < 2) continue;
    const day = dayOfStory(story);
    const far = day ? reports.filter((s) => isDaily(s) && dayOf(s) && dayOf(s) !== day) : [];
    const free = far.length ? news.release(story, far) : [];
    if (!free.length) news.arrange(story, story.p0 < since);
    count.left += far.length;
    moved(story, ...free);
  }

  // 2. All pairs of texts that are alike and belong to two stories. Have these stories still to be compared?
  const sizeOf = (a, b) => textsOf(a).length + textsOf(b).length;
  const known = (a, b) => [0, 1, 2].map((i) => Math.max(a.seen?.[b.id]?.[i] || 0, b.seen?.[a.id]?.[i] || 0));
  const alike = (a, b) => like(middleOf(a), middleOf(b));
  const verdict = (a, b) => {
    const [size, answers, other] = known(a, b);
    const same = answers + (alike(a, b) >= CLEAR ? 1 : 0);
    if ((same >= ENOUGH && same > other) || (same >= OFTEN && other <= AGAINST * same && apart(a, b) <= MIXED)) return "same";
    const hasGrown = sizeOf(a, b) >= Math.max(2 * size, size + 3);
    return other >= ENOUGH && other >= same ? (hasGrown ? "anew" : "other") : "open";
  };
  const mayJoin = (a, b) => {
    if (a === b || ![a, b].every(isShown) || (isGone(a) && isGone(b)) || (isGone(a) && !isNew(b)) || (isGone(b) && !isNew(a))) return false;
    const [day, other] = [a, b].map(dayOfStory);
    return (!day || !other || day === other) && verdict(a, b) !== "other";
  };
  const pairs = new Map(); // two links -> { u, v, like }
  const note = (s, e, x) => (x >= AGREE || like(s, e, true) >= ANYWHERE) && pairs.set([s.u, e.u].sort().join(" "), { u: s.u, v: e.u, like: x });
  for (const s of texts().filter(isOpen)) {
    const story = storyWith(s.u);
    for (const x of closest(s, (e) => storyWith(e.u) !== story && isShown(storyWith(e.u)))) note(s, x.story, x.like);
  }
  for (const story of texts().filter((s) => isStory(s) && s.seen))
    for (const id of Object.keys(story.seen)) {
      const other = news.byId.get(id);
      if (!other) delete story.seen[id]; // (it has left the database)
      else if (mayJoin(story, other)) for (const s of textsOf(story)) for (const e of textsOf(other)) note(s, e, like(s, e));
    }
  // The stories that have still to be compared: [{ a, b, pairs }], those that are most alike first
  const relations = () => {
    const list = new Map();
    for (const p of [...pairs.values()].sort((x, y) => y.like - x.like)) {
      const [a, b] = [storyWith(p.u), storyWith(p.v)].sort((x, y) => (x.id < y.id ? -1 : 1));
      const key = `${a.id} ${b.id}`;
      if (!list.has(key)) list.set(key, mayJoin(a, b) && { a, b, pairs: [] });
      if (list.get(key)) list.get(key).pairs.push(p);
    }
    return [...list.values()].filter(Boolean);
  };

  // 3. Small groups of them: [{ stories, relations, texts: those that Gemini sees, in the order of time }]
  const smallGroups = (list) => {
    const groups = new Map(); // a story -> the stories of its group
    for (const { a, b } of list) {
      const both = new Set([...(groups.get(a) || [a]), ...(groups.get(b) || [b])]);
      if ([...both].reduce((n, s) => n + Math.min(FEW, textsOf(s).length), 0) <= LINES) for (const s of both) groups.set(s, both);
    }
    return [...new Set(groups.values())].map((stories) => {
      const own = list.filter((r) => stories.has(r.a) && stories.has(r.b));
      const near = new Map(); // how much a text is like one of the other stories
      for (const p of own.flatMap((r) => r.pairs)) for (const u of [p.u, p.v]) near.set(u, Math.max(near.get(u) || 0, p.like));
      const first = [...stories].map((s) => [middleOf(s), ...textsOf(s).filter((x) => x !== middleOf(s)).sort((x, y) => (near.get(y.u) || 0) - (near.get(x.u) || 0) || y.p - x.p)]);
      const texts = Array.from({ length: SOME }, (_, i) => first.map((list) => list[i]).filter(Boolean)).flat().slice(0, LINES);
      // The order of time, for the second answer the other way round: so it is an opinion of its own
      const answers = Math.min(...own.map(({ a, b }) => (([, same, other]) => same + other)(known(a, b))));
      return { stories, relations: own, texts: texts.sort((a, b) => (isOlder(a, b) === (answers % 2 === 0) ? -1 : 1)) };
    });
  };
  const hasNew = ({ stories }) => [...stories].some((s) => isStory(s) && isNew(s));
  const leavesNext = ({ stories }) => [...stories].some((s) => s.p < since + 24 * 3600e3);
  const size = ({ stories }) => [...stories].reduce((n, s) => n + textsOf(s).length, 0);

  // 4. What the answers mean
  const unite = (a, b) => {
    count.joined++;
    if (![a, b].every(isNew)) for (const s of [a, b]) delete s.late; // (one of them stays on the website, so both do)
    if (isGone(a) || isGone(b)) {
      const [story, target] = isGone(a) ? [b, a] : [a, b];
      news.leadTo(target, story); // (when it had a page already: the editor may take the removal back)
      for (const s of [story, ...news.partsOf(story)]) Object.assign(s, { s: "dup", dup: target.id });
      for (const k of JOINED) delete story[k];
      return target;
    }
    const story = news.join(a, b);
    moved(story);
    return story;
  };
  const now = ({ pairs: [p] }) => [storyWith(p.u), storyWith(p.v)];
  const settle = ({ stories, relations: own, texts }, answer) => {
    // The piece of news of a story: that of most of its texts, in doubt that of its middle
    const pieceOf = (story) => {
      const said = texts.flatMap((x, i) => (storyWith(x.u) === story ? [answer[i]] : []));
      const middle = answer[texts.indexOf(middleOf(story))];
      const times = (n) => said.filter((x) => x === n).length + (n === middle ? 0.5 : 0);
      return said.reduce((best, n) => (times(n) > times(best) ? n : best));
    };
    const piece = new Map(answer === "words" ? [] : [...stories].map((s) => [s, pieceOf(s)]));
    // Two stories may stand in one group only because both are like a third one. When Gemini calls them the same news, that
    // is an answer like any other
    const isNear = (a, b) => textsOf(a).some((s) => textsOf(b).some((e) => like(s, e) >= NEAR));
    const isAnswer = (a, b) => answer !== "words" && piece.get(a) === piece.get(b) && isNear(a, b);
    const isRelated = (a, b) => known(a, b)[0] || own.some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a)) || isAnswer(a, b);
    const duos = [...stories].flatMap((a, i, list) => list.slice(i + 1).map((b) => [a, b])).filter(([a, b]) => [a, b].some(isStory) && isRelated(a, b));
    for (const [a, b] of duos) {
      const [story, other] = isGone(a) ? [b, a] : [a, b]; // (a removed story stays as it is)
      const state = verdict(a, b);
      const [size, ...said] = state === "anew" ? [0, 0, 0] : known(a, b);
      const isIt = answer === "words" ? alike(a, b) >= SURE : piece.get(a) === piece.get(b);
      said[isIt ? 0 : 1] += answer === "words" ? ENOUGH : 1;
      if (!isGone(other)) delete other.seen?.[story.id];
      story.seen = { ...story.seen, [other.id]: [state === "other" ? size : sizeOf(a, b), ...said] };
    }
    // Those that are most alike go first; what the editor removed comes last (another story of the website may tell this
    // news, too, and the editor left it there)
    const links = new Map([...stories].map((s) => [s, s.u]));
    for (const duo of duos.sort((x, y) => x.some(isGone) - y.some(isGone) || alike(...y) - alike(...x))) {
      const [a, b] = duo.map((s) => storyWith(links.get(s)));
      if (mayJoin(a, b) && verdict(a, b) === "same") unite(a, b);
    }
  };

  // Without a question: all stories of which isIt says that they are the same. Returns how many
  const uniteAll = (isIt) => {
    const before = count.joined;
    for (const r of relations()) {
      const [a, b] = now(r);
      if (mayJoin(a, b) && isIt(a, b)) unite(a, b);
    }
    return count.joined - before;
  };
  uniteAll((a, b) => verdict(a, b) === "same"); // (the answers of earlier runs: since then more reports came out side by side)

  const silent = new Set(); // groups that got no answer in this run
  const isTime = { new: true, saved: true }; // (for the saved ones it is over earlier)
  for (let round = 0; round < ROUNDS && isTime.new; round++) {
    const groups = smallGroups(relations()).filter((g) => !silent.has(g.texts.map((s) => s.u).join()) && (isTime.saved || hasNew(g)));
    groups.sort((a, b) => hasNew(b) - hasNew(a) || leavesNext(b) - leavesNext(a) || size(b) - size(a));
    const questions = [];
    for (const g of groups) {
      const last = questions.at(-1);
      if (last && last.reduce((n, x) => n + x.texts.length, g.texts.length) <= MANY) last.push(g);
      else questions.push([g]);
    }
    if (!questions.length) break;
    for (const list of questions) {
      const isSaved = !list.some(hasNew);
      const answers = await ask(list.map((g) => g.texts), isSaved);
      if (!answers) {
        isTime[isSaved ? "saved" : "new"] = false;
        break;
      }
      list.forEach((g, i) => {
        if (!answers[i]) return silent.add(g.texts.map((s) => s.u).join());
        count.asked++;
        settle(g, answers[i]);
      });
    }
  }
  count.sure = uniteAll((a, b) => alike(a, b) >= SURE && !known(a, b)[2]);

  // 5. The texts that have been compared with all others
  const left = relations();
  for (const s of all) delete s.late;
  for (const { a, b } of left) if (isGone(a) || isGone(b)) (isGone(a) ? b : a).late = 1;
  const waits = new Set(left.flatMap((r) => r.pairs.flatMap((p) => [p.u, p.v])));
  for (const s of texts().filter(isOpen)) if (!waits.has(s.u)) [s.ck, count.compared] = [LOOKED, count.compared + 1];
  count.waiting = new Set(left.flatMap((r) => [r.a, r.b]).filter(isStory)).size;
  return count;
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
