// The same news from several newspapers is ONE story on the website. It shows the text and the time of the newest newspaper,
// fills the questions this text leaves open from the others (with their name), and has a link to every newspaper.
// A later step of a news story (the arrest after the crime, the result after the vote) stays a story of its own.
//
// Which stories tell the same news is found out in two steps:
//  1. likeness: how sure the words alone are (0 to 1). Every written story has a Hindi and an English text by the same
//     rules, so a Hindi newspaper can be compared with an English one. Words can't tell a repeat from the next step of the
//     same affair, so they decide alone only when they are very sure (SURE), and only when Gemini gives no answer or both
//     stories have been on the website before.
//  2. the robot asks Gemini (RULES), about 40 stories in one request.
// Measured on 26 December 2026 with 320 real stories and 1,856 pairs that two readers had compared by hand: the words
// alone find 28 of 100 repeats, and 97 of 100 joined pairs are right. With the answers of gemini-3.1-flash-lite (for 121 of
// these stories) 77 of 100 are found, and 88 of 100 are right: the others were the next step of the same matter, never two
// different ones.
import { QUESTIONS, WHEN, WHERE, isNotSaid } from "./answers.mjs";
import { TZ } from "./util.mjs";

const HOUR = 3600e3;
export const WITHIN = 48 * HOUR; // two reports of the same news come out at most this long apart
export const SURE = 0.95; // from here on the words decide alone
export const AGREE = 0.5; // from here on Gemini decides (below, its "same" was wrong too often)
export const ASK = 0.1; // a question also shows the other older stories that are at least so much alike
export const CLOSEST = 4; // so many older stories are compared with a new one

// ---------- 1. the words ----------
const STOP = {
  en: new Set("the a an of in on at to for and or is are was were be been being with by from as after over into about it its this that these those he she they them his her their our your you we i who whom whose what which when where why how not no nor but if so than then there here has have had do does did will would can could may might must should also more most very just only even still now new says said say told people many much some any all other others such up down out off per one two three first last next day days year years today yesterday india indian government state official officials".split(" ")),
  hi: new Set("का की के में से को पर और है हैं था थे थी ने एक यह वह ये वो भी तो ही लिए बाद साथ अब तक कर किया किए गया गई गए हुआ हुई हुए होगा होगी जा रहा रही रहे नहीं कहा बोले बताया खबर ताज़ा ताजा लाइव अपडेट आज कि जो इस उस इन उन अपने अपनी अपना या द्वारा लेकर करने करना करते होने होना वाले वाली वाला कई सभी कुछ जब तब हो सकता सकती सकते दिया दी दिए ली लिया लिए जाएगा जाएगी जाएंगे पहले दौरान तहत बीच".split(" ")),
};
const number = (w) => w.replace(/[.,]+$/, "").replace(/,/g, "");
// The words of a text without their endings, so that "arrested" = "arrest" and "किसानों" = "किसान"
const WORDS = {
  en: (t) =>
    (t.toLowerCase().replace(/['’]s\b/g, "").match(/[a-z]{2,}|\d[\d.,]*/g) || []).map((w) =>
      /^\d/.test(w) ? number(w) : w.length > 4 ? w.replace(/ies$/, "y").replace(/(ing|ed|es|s)$/, "") : w),
  hi: (t) =>
    (t.normalize("NFC").match(/[ऀ-ॿ]{2,}|[a-z]{2,}|\d[\d.,]*/gi) || [])
      .map((w) => (/^\d/.test(w) ? number(w) : w.replace(/़/g, "").replace(/ँ/g, "ं").toLowerCase()))
      .map((w) => (/^[ऀ-ॿ]{4,}$/.test(w) ? w.replace(/(ियों|ियां|ाओं|ाएं|ों|ें|ीं|े|ी|ा|ि)$/, "") : w)),
};
const wordsOf = (text, lang) => WORDS[lang](text).filter((w) => w.length > 1 && !STOP[lang].has(w));
const plain = (t) => String(t || "").replace(/\*\*/g, "");
// The first lines of a story: its paragraph (stories from before 25 December 2026 have none: their most important answers)
const FIRST = ["what", "who", "when", "why"].map((q) => QUESTIONS.indexOf(q));
const firstLines = (v) => plain(v.p?.length ? v.p.map((x) => x[1]).join(" ") : FIRST.map((i) => v.q[i]).filter((x) => !isNotSaid(x)).map((x) => x.replace(/\.+$/, "")).join(". "));
const allText = (v) => [v.h, v.h, firstLines(v), ...v.q.filter((x) => !isNotSaid(x)).map(plain)].join(" . ");

// How much each signal counts (a logistic regression on the pairs that were compared by hand):
//   en, hi: the whole texts are alike; head: the Hindi headlines are; far: two different districts or states;
//   hours: how far apart they came out (1 = 2 days); paper: both from the same newspaper (its second story about a
//   matter is mostly the next step)
export const WEIGHTS = { start: -3.53, en: 6.78, hi: 1.73, head: 1.87, far: -2.34, hours: -3.33, paper: -1.03 };
// Prices, markets and the weather: every day has its own report, in nearly the same words ("Gold and silver prices drop").
// Two of them are never the same news when their answers to "When?" name different days
const DAILY = [
  /\b(gold|silver|bullion|petrol|diesel|crude|oil|lpg|sensex|nifty|markets?|mandi|shares|stocks|rupee|bitcoin|vegetables?|onions?|tomato(es)?|wheat|jute)\b.*\b(prices?|rates?|falls?|fell|drops?|rises?|rose|surges?|jumps?|gains?|crash(es)?|plunges?|tumbles?|slips?|declines?|climbs?|soars?|rall(y|ies)|slides?|higher|lower|flat|low|high|rebounds?|recovers?|opens?|closes?|costlier|cheaper)\b/i,
  /\b(weather|cold ?waves?|fog|rains?|rainfall|snowfall|temperatures?|heat ?waves?|aqi|air quality|horoscope)\b/i,
];
const isDaily = (s) => DAILY.some((r) => r.test(s.a.en.h));
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const WEEK = "sun mon tue wed thu fri sat".split(" ");
const DATE = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (${MONTHS.join("|")})|\\b(${MONTHS.join("|")})[a-z]* (\\d{1,2})\\b`);
// The day that "When?" names, e.g. "12-25" (a weekday: the last one before the report), or "" when it names none
export function dayOf(s) {
  const when = plain(s.a.en.q[WHEN]).toLowerCase();
  const [date, d1, m1, m2, d2] = DATE.exec(when) || [];
  if (date) return [MONTHS.indexOf(m1 || m2) + 1, d1 || d2].map((n) => String(n).padStart(2, "0")).join("-");
  const week = WEEK.findIndex((d) => new RegExp(`\\b${d}[a-z]*day\\b`).test(when));
  if (week < 0) return "";
  const day = Math.floor((s.p + 5.5 * HOUR) / (24 * HOUR)); // (in India; day 0 was a Thursday)
  return new Date((day - ((day + 4 - week) % 7)) * 24 * HOUR).toISOString().slice(5, 10);
}
const isFar = ({ loc: a = {} }, { loc: b = {} }) => (a.c !== "world" && b.c !== "world" && ((a.s && b.s && a.s !== b.s) || (a.d && b.d && a.d !== b.d)) ? 1 : 0);

// stories: written ones. Returns { like(a, b): the likeness, signalsOf(a, b), closest(s, test): the older stories that are
// most like s and pass the test, best first: [{ story, like }] }
export function finder(stories) {
  const list = stories.filter((s) => s.a?.en?.h && s.a?.hi?.h).sort((a, b) => a.p - b.p);
  const LANGS = ["en", "hi"];
  const texts = list.map((s) => ({ en: wordsOf(allText(s.a.en), "en"), hi: wordsOf(allText(s.a.hi), "hi"), head: wordsOf(s.a.hi.h, "hi") }));
  // in how many stories a word is: a rare word says more than a common one
  const count = { en: new Map(), hi: new Map() };
  for (const t of texts) for (const l of LANGS) for (const w of new Set(t[l])) count[l].set(w, (count[l].get(w) || 0) + 1);
  const rare = (w, l) => Math.log(list.length / (count[l].get(w) || 0.5));
  const vector = (words, l) => {
    const v = new Map();
    for (const w of words) v.set(w, (v.get(w) || 0) + 1);
    let sum = 0;
    for (const [w, n] of v) {
      const x = (1 + Math.log(n)) * rare(w, l);
      v.set(w, x);
      sum += x * x;
    }
    const length = Math.sqrt(sum) || 1;
    for (const [w, x] of v) v.set(w, x / length);
    return v;
  };
  // (named by the link: two records may exchange their texts, see join.mjs)
  const vectors = new Map(list.map((s, i) => [s.u, { en: vector(texts[i].en, "en"), hi: vector(texts[i].hi, "hi"), head: vector(texts[i].head, "hi") }]));
  // word -> the numbers of the stories that have it (in the order of their time) and its weight in each of them
  const places = { en: new Map(), hi: new Map() };
  list.forEach((s, i) => {
    for (const l of LANGS)
      for (const [w, x] of vectors.get(s.u)[l]) {
        if (!places[l].has(w)) places[l].set(w, { at: [], x: [] });
        const at = places[l].get(w);
        at.at.push(i);
        at.x.push(x);
      }
  });
  const alike = (a, b) => {
    if (a.size > b.size) [a, b] = [b, a];
    let sum = 0;
    for (const [w, x] of a) sum += x * (b.get(w) || 0);
    return sum;
  };
  const signalsOf = (a, b) => {
    const [x, y] = [vectors.get(a.u), vectors.get(b.u)];
    return { en: alike(x.en, y.en), hi: alike(x.hi, y.hi), head: alike(x.head, y.head), far: isFar(a, b), hours: Math.min(WITHIN, Math.abs(a.p - b.p)) / WITHIN, paper: a.pub?.en === b.pub?.en ? 1 : 0 };
  };
  const like = (a, b) => {
    if (isDaily(a) && isDaily(b) && dayOf(a) && dayOf(b) && dayOf(a) !== dayOf(b)) return 0;
    const s = signalsOf(a, b);
    return 1 / (1 + Math.exp(-Object.entries(WEIGHTS).reduce((sum, [k, w]) => sum + w * (k === "start" ? 1 : s[k]), 0)));
  };
  // the first place in a growing list of numbers that is not smaller than n
  const from = (numbers, n) => {
    let [lo, hi] = [0, numbers.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (numbers[mid] < n) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const times = list.map((s) => s.p);
  const closest = (s, test = () => true) => {
    const [first, end] = [from(times, s.p - WITHIN), from(times, s.p + WITHIN + 1)];
    const sum = new Map();
    for (const l of LANGS)
      for (const [w, x] of vectors.get(s.u)[l]) {
        const { at, x: xs } = places[l].get(w);
        if (at.length > list.length / 8) continue; // (a word of every eighth story says nothing)
        for (let k = from(at, first); k < at.length && at[k] < end; k++) sum.set(at[k], (sum.get(at[k]) || 0) + x * xs[k]);
      }
    return [...sum]
      .filter(([i, x]) => x > 0.15 && list[i] !== s && test(list[i]))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3 * CLOSEST)
      .map(([i]) => ({ story: list[i], like: like(s, list[i]) }))
      .sort((a, b) => b.like - a.like);
  };
  return { like, signalsOf, closest, has: (s) => vectors.has(s.u) };
}

// ---------- 2. the question to Gemini ----------
export const RULES = `A news website shows the same news only once, although many newspapers tell it. Below are NEW stories. Under each of them are up to ${CLOSEST} OLDER stories (A, B, C, D) that are on the website already and look alike. Decide for every older story what it is to the NEW story above it:

- "same": both tell the same piece of news: the same event, decision, announcement, statement, crime, report or scheme news. A reader who knows one of them learns nothing important from the other, although the newspapers stress different details, use other words or give slightly different numbers. A newspaper's second version of its own report is "same", too.
- "next": the same matter, but another piece of news that readers also want to know: a later step (the arrest after the crime, the result after the vote), the plan before an event and what then happened, somebody else's reply or reaction, another speech or statement of the same person, another day's numbers, an opinion or explanation with its own point.
- "other": another matter. Also the same kind of event in another place or with other people: two towns that celebrate the same birthday, two frauds with different victims.

Between "same" and "next", ask yourself: if the website showed only one of the two, would a reader miss a fact that is news? Yes: "next". No: "same". One story only expects or announces something ("today", "tomorrow", "will visit") and the other one tells that it has happened: "next". Both announce it, or both tell that it happened: "same".
Between "same" and "other", compare the place, the people, the amount and the date.
The texts are short summaries by an AI: small differences in names, dates and numbers are normal.

Answer for every NEW story, in the same order: "n" (its number), "same" (the letters of the older stories that tell the same news) and "next" (the letters of those that are another piece of news about the same matter). A letter in neither list means "other". Both lists can be empty.`;
export const REPLY = '{"answers":[{"n":1,"same":["A"],"next":["C"]},{"n":2,"same":[],"next":[]}]}';

export const LETTERS = ["A", "B", "C", "D"];
const cut = (t, n) => (t.length > n ? `${t.slice(0, n).replace(/\s\S*$/, "")}…` : t);
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const NAMES = { what: "What", who: "Who", whom: "Whom", where: "Where", when: "When", why: "Why", how: "How", how_many: "How many", how_much: "How much" };
const placeOf = ({ a: { place: p = {} } }) => [p.local, p.district, p.state].filter((x) => !isNotSaid(x)).filter((x, i, all) => all.indexOf(x) === i).join(", ") || (isNotSaid(p.country) ? "India" : p.country);
// A story as the question shows it: time, newspaper, place, headline; the paragraph and some answers
function asText(s) {
  const v = s.a.en;
  const answers = v.p?.length ? ["where", "when", "how_many", "how_much"] : Object.keys(NAMES);
  const said = answers.map((q) => [NAMES[q], v.q[QUESTIONS.indexOf(q)]]).filter(([, a]) => a && !isNotSaid(a)).map(([q, a]) => `${q}: ${cut(plain(a), 130)}`);
  return `${clock.format(new Date(s.p)).replace(/,/g, "")} · ${s.pub?.en} · ${placeOf(s)} · ${v.h}\n   ${v.p?.length ? `${cut(firstLines(v), 420)} ` : ""}${said.join(" | ")}`;
}
// ---------- 3. the second question: whole groups of reports ----------
export const SORT_RULES = `A news website shows the same news only once, although many newspapers tell it; but every new development is a story of its own. Below are GROUPS of newspaper reports that look alike by their words, each group in the order of time. Find out for every report which piece of news it tells, and whether an earlier report of its group has already told exactly this piece of news.

Two reports tell the same piece of news when they are about the same event, decision, announcement, statement, crime, report or scheme news. A reader who knows one of them learns nothing important from the other, although the newspapers stress different details, use other words or give slightly different numbers. A newspaper's second version of its own report is the same news, too. Ten newspapers that tell the same event with ten different angles in their headlines tell ONE piece of news.

The same matter is not enough. These are different pieces of news:
- the plan or the announcement before an event ("today", "tomorrow", "to visit", "will launch"), and that it has happened;
- every later step: a bridge falls; the number of the dead rises to 12; two engineers are suspended; the minister visits the families: four pieces of news;
- somebody else's reply or reaction; another speech, or another statement of the same person on another topic;
- the numbers of another day (prices, markets, weather, registrations);
- an opinion, an explanation or advice with its own point;
- the same kind of event in another town or with other people: the same festival in two towns, two frauds with different victims.
Ask yourself: if the website showed only one of the two reports, would a reader miss a fact that is news? Yes: two pieces of news. No: one.
The texts are short summaries by an AI: small differences in names, dates and numbers are normal.

Answer for every group: "g" (its number), "reports" and "join".

"reports": for EVERY report of the group, in the same order:
- "n": its number;
- "news": the news that this report tells: who did what, and where, in 5 to 12 words. Be exact: not "news about the bus scheme", but "Chief Minister starts free bus travel for women in Shimla";
- "kind": "plan" = it is still to come when the report is written; "event" = it has happened, was decided or was found out; "reply" = somebody answers, protests, praises or comments; "view" = an opinion, an explanation, advice or a look back; "numbers" = prices, markets, weather or other numbers of a day;
- "as": the number of the FIRST report of this group that tells the same piece of news. It is the report's own number when no earlier report has told it. A plan and its event, an event and a reply to it are never the same.

"join": when all reports of the group are done, read your notes about them once more. Some of your pieces of news are only other angles or details of one and the same event. A minister visits a town, prays in its temple, opens a museum there and is cheered by the crowd; or a factory burns, twenty fire engines come, and the workers tell how they escaped: that is one visit and one fire, and one story on the website is enough for each. Write the numbers of such pieces of news (the numbers that stand in "as") together in one list, for example [[8,11,15]]. But never join a plan with its event, an event with a later step (another day, new numbers, an arrest, a result) or with a reply to it, or two events of the same kind. When there is nothing to join, write [].`;
export const SORT_REPLY = '{"groups":[{"g":1,"reports":[{"n":1,"news":"Himachal to start free bus travel for women on Monday","kind":"plan","as":1},{"n":2,"news":"Women in Himachal get free bus rides from Monday","kind":"plan","as":1},{"n":3,"news":"Chief Minister starts free bus travel for women in Shimla","kind":"event","as":3},{"n":4,"news":"Opposition calls free bus travel an election trick","kind":"reply","as":4},{"n":5,"news":"Chief Minister takes first free bus ride with women","kind":"event","as":5},{"n":6,"news":"Free bus travel for women starts in Himachal","kind":"event","as":3}],"join":[[3,5]]},{"g":2,"reports":[{"n":7,"news":"…","kind":"event","as":7}],"join":[]}]}';
export const KINDS = ["plan", "event", "reply", "view", "numbers"];
// A report in a group: number, time, newspaper, place, headline; the first lines and the answers about time and numbers
function asLine(s, n) {
  const v = s.a.en;
  const said = [...(v.p?.length ? ["when"] : []), "how_many", "how_much"].map((q) => [NAMES[q], v.q[QUESTIONS.indexOf(q)]]).filter(([, a]) => a && !isNotSaid(a)).map(([q, a]) => `${q}: ${cut(plain(a), 90)}`);
  return `${n}. ${clock.format(new Date(s.p)).replace(/,/g, "")} · ${s.pub?.en} · ${placeOf(s)} · ${v.h}\n   ${cut(firstLines(v), 330)}${said.length ? ` (${said.join(" | ")})` : ""}`;
}
// groups: [[story, …], …]. The numbers go on from group to group, so that every report has a number of its own
export function groupsText(groups) {
  let n = 0;
  return groups.map((list, i) => `=== GROUP ${i + 1} (${list.length} reports)\n${list.map((s) => asLine(s, ++n)).join("\n")}`).join("\n\n");
}
// Gemini's answer for the same groups: for each of them the piece of news (0, 1, …) that each report tells, or null (no
// answer, or one that leaves out more than a few of the reports). A report that it left out is alone
export function readGroups(list, groups) {
  let first = 1;
  return groups.map((reports, i) => {
    const start = first;
    first += reports.length;
    const answer = list.find((x) => Number(x?.g) === i + 1);
    const said = new Map((answer?.reports || []).map((x) => [Number(x?.n) - start, x]));
    if (reports.filter((_, k) => !said.has(k)).length > reports.length / 4) return null;
    // the first report with this news: the answer may name one that itself names an earlier one
    const of = [];
    reports.forEach((_, k) => {
      const as = Number(said.get(k)?.as) - start;
      const isSame = as >= 0 && as < k && said.has(as) && said.get(as).kind === said.get(k).kind;
      of.push(isSame ? of[as] : k);
    });
    // its second thoughts: pieces of news that are only angles of one event
    for (const numbers of Array.isArray(answer.join) ? answer.join : []) {
      const [k, ...others] = [...new Set((Array.isArray(numbers) ? numbers : []).map((n) => of[n - start]))].filter((x) => x !== undefined);
      for (const x of others) if (said.get(x)?.kind === said.get(k)?.kind) of.forEach((y, m) => y === x && (of[m] = k));
    }
    return of;
  });
}

// asks: [{ story, near: [{ story, like }] }]
export const asksText = (asks) =>
  asks.map(({ story, near }, i) => `### ${i + 1}\nNEW: ${asText(story)}\n${near.map((o, k) => `${LETTERS[k]}: ${asText(o.story)}`).join("\n")}`).join("\n\n");
// Gemini's answer for the same asks: for each of them "same", "next" or "other" for each older story, or null (no answer)
export function readAsks(list, asks) {
  return asks.map(({ near }, i) => {
    const a = list.find((x) => Number(x?.n) === i + 1);
    if (!a || !Array.isArray(a.same)) return null;
    const next = Array.isArray(a.next) ? a.next : [];
    // (a letter in both lists: in doubt they stay two stories)
    return near.map((_, k) => (next.includes(LETTERS[k]) ? "next" : a.same.includes(LETTERS[k]) ? "same" : "other"));
  });
}
