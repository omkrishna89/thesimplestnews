// The same news from several newspapers is ONE story on the website. It shows the text and the time of the newest newspaper
// that tells this news well, fills the questions that this text leaves open from the others (with their name), and has
// a link to every newspaper. A later step of a news story (the arrest after the crime, the result after the vote) stays a
// story of its own.
//
// Which reports tell the same news is found out in two steps:
//  1. likeness: how sure the words alone are (0 to 1). Every written report has a Hindi and an English text by the same
//     rules, so a Hindi newspaper can be compared with an English one. Words can't tell a repeat from the next step of the
//     same matter, so they decide alone only when they are very sure (SURE) and Gemini gives no answer.
//  2. the robot asks Gemini (RULES) about those that are alike (AGREE): it sorts small groups of reports into pieces of news,
//     and two of its answers must agree (join.mjs). Two districts are a strong sign of another news, but some news is on a
//     newspaper's pages of both ("Cases against VDO and firefighter for disproportionate assets": Prayagraj, Kaushambi). So
//     Gemini is asked about two reports, too, when only their places keep them apart (ANYWHERE). From 27 December 2026 to
//     2 January 2027 these were 7 pairs a day, beside 246 others, and 2 of 5 were the same news.
// Measured in December 2026 with real reports that readers had sorted by hand: the words alone find 28 of 100 repeats, and
// 97 of 100 joined pairs are right. With two answers of gemini-3.1-flash-lite, about 522 reports that came in one after the
// other: 86 of 100 are found, and 93 of 100 are right (with one answer about every pair, until 27 December: 62 and 88). On a
// normal day, when most of the stories are on the website already, two runs find 72 and 96 are right (before: 55 and 91). The
// others are the next step or another side of the same matter.
import { QUESTIONS, WHEN, isNotSaid } from "./answers.mjs";
import { TZ } from "./util.mjs";

const HOUR = 3600e3;
export const WITHIN = 48 * HOUR; // two reports of the same news come out at most this long apart
export const SURE = 0.95; // from here on the words decide alone, when Gemini gives no answer
export const AGREE = 0.5; // from here on Gemini is asked (below, nobody is asked for their own sake: NEAR in join.mjs)
export const ANYWHERE = 0.8; // … and from here on when their places are left out: like(a, b, true)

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
const LANGS = ["en", "hi"];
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
  /\b(prices?|rates?)\b.*\b(gold|silver|bullion|petrol|diesel|lpg|mandi|vegetables?|onions?|tomato(es)?|wheat|jute|grains?)\b/i,
  /\b(gold|silver|bullion|petrol|diesel|crude|oil|lpg|sensex|nifty|markets?|mandi|shares|stocks|rupee|bitcoin|vegetables?|onions?|tomato(es)?|wheat|jute)\b.*\b(prices?|rates?|falls?|fell|drops?|rises?|rose|surges?|jumps?|gains?|crash(es)?|plunges?|tumbles?|slips?|declines?|climbs?|soars?|rall(y|ies)|slides?|higher|lower|flat|low|high|rebounds?|recovers?|opens?|closes?|costlier|cheaper)\b/i,
  /\b(weather|cold ?waves?|fog|rains?|rainfall|snowfall|temperatures?|heat ?waves?|aqi|air quality|horoscope)\b/i,
];
export const isDaily = (s) => DAILY.some((r) => r.test(s.a.en.h));
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const WEEK = "sun mon tue wed thu fri sat".split(" ");
const DATE = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (${MONTHS.join("|")})|\\b(${MONTHS.join("|")})[a-z]* (\\d{1,2})\\b`);
const inIndia = (s) => new Date(s.p + 5.5 * HOUR); // (its UTC numbers are the time in India)
export const dateOf = (s) => inIndia(s).toISOString().slice(0, 10); // the day on which a report came out
const whenOf = (s) => plain(s.a.en.q[WHEN]).toLowerCase();
export const namesDate = (s) => DATE.test(whenOf(s)); // does its answer to "When?" say more than "today" or "Wednesday"?
function namedDay(s) {
  const when = whenOf(s);
  const [date, d1, m1, m2, d2] = DATE.exec(when) || [];
  if (date) return [MONTHS.indexOf(m1 || m2) + 1, d1 || d2].map((n) => String(n).padStart(2, "0")).join("-");
  const week = WEEK.findIndex((d) => new RegExp(`\\b${d}[a-z]*day\\b`).test(when));
  if (week < 0) return "";
  const day = Math.floor(inIndia(s) / (24 * HOUR)); // (day 0 was a Thursday)
  return new Date((day - ((day + 4 - week) % 7)) * 24 * HOUR).toISOString().slice(5, 10);
}
// The day that "When?" names, e.g. "12-25" (a weekday: the last one before the report), or "" when it names none. At night
// nobody trades: a report about shares from before 6 o'clock tells the day before, even when it names the new day
const SHARES = /\b(shares?|stocks?|markets?|sensex|nifty)\b/i;
export function dayOf(s) {
  const day = namedDay(s);
  return day === dateOf(s).slice(5) && inIndia(s).getUTCHours() < 6 && SHARES.test(s.a.en.h) ? "" : day;
}
const isFar = ({ loc: a = {} }, { loc: b = {} }) => (a.c !== "world" && b.c !== "world" && ((a.s && b.s && a.s !== b.s) || (a.d && b.d && a.d !== b.d)) ? 1 : 0);

// stories: written ones. holderOf(link): the record that has this text now (records may exchange their texts, see join.mjs).
// Returns { like(a, b): the likeness, signalsOf(a, b), has(s): can its text be compared?, closest(s, test): the stories
// from two days before s until two days after it that are most like it and pass the test, best first: [{ story, like }] }
export function finder(stories, holderOf) {
  const list = stories.filter((s) => s.a?.en?.h && s.a?.hi?.h).sort((a, b) => a.p - b.p);
  const links = list.map((s) => s.u);
  const storyAt = (i) => (holderOf ? holderOf(links[i]) : list[i]);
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
  // (named by the link, too)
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
  // (anywhere: as if both named the same place)
  const like = (a, b, anywhere = false) => {
    if (isDaily(a) && isDaily(b) && dayOf(a) && dayOf(b) && dayOf(a) !== dayOf(b)) return 0;
    const s = signalsOf(a, b);
    if (anywhere) s.far = 0;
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
  const closest = (s, test = () => true, most = 40) => {
    const [first, end] = [from(times, s.p - WITHIN), from(times, s.p + WITHIN + 1)];
    const sum = new Map();
    for (const l of LANGS)
      for (const [w, x] of vectors.get(s.u)[l]) {
        const { at, x: xs } = places[l].get(w);
        if (at.length > list.length / 8) continue; // (a word of every eighth story says nothing)
        for (let k = from(at, first); k < at.length && at[k] < end; k++) sum.set(at[k], (sum.get(at[k]) || 0) + x * xs[k]);
      }
    return [...sum]
      .filter(([i, x]) => x > 0.15 && links[i] !== s.u && test(storyAt(i)))
      .sort((a, b) => b[1] - a[1])
      .slice(0, most)
      .map(([i]) => ({ story: storyAt(i), like: like(s, storyAt(i)) }))
      .sort((a, b) => b.like - a.like);
  };
  return { like, signalsOf, closest, has: (s) => vectors.has(s.u) };
}

// How well each of these reports of one story tells the news that all of them tell (the best one: 1). A newspaper also tells
// the news from the side: "Noorpur gets national recognition" was the newest of 20 reports about the Prime Minister's rally in
// Hapur. Such a report is less like the others than they are like each other: its whole text (like: the finder's), and the
// words of its headline. (Of two reports nobody can say which one is told from the side: both get the same.)
export function howFitting(reports, like) {
  const heads = reports.map((s) => LANGS.map((l) => new Set(wordsOf(s.a[l].h, l))));
  const shared = (x, y) => (2 * [...x].filter((w) => y.has(w)).length) / (x.size + y.size || 1);
  const sums = reports.map((a, i) => reports.reduce((n, b, k) => n + (i === k ? 0 : like(a, b) + LANGS.reduce((m, _, l) => m + shared(heads[i][l], heads[k][l]), 0) / LANGS.length), 0));
  const most = Math.max(...sums);
  return sums.map((n) => (most ? n / most : 1));
}

// ---------- 2. the question to Gemini ----------
export const RULES = `A news website shows the same news only once, although many newspapers tell it; but every new development is a story of its own. Below are GROUPS of newspaper reports that look alike by their words. Find out for every report which piece of news it tells, and whether a report above it in its group has already told exactly this piece of news. (The reports of a group are sorted by time, the oldest or the newest first.)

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

Answer for every group: "g" (its number) and "reports": for EVERY report of the group, in the same order:
- "n": its number;
- "news": the news that this report tells: who did what, and where, in 5 to 12 words. Be exact: not "news about the bus scheme", but "Chief Minister starts free bus travel for women in Shimla";
- "kind": "plan" = it is still to come when the report is written; "event" = it has happened, was decided or was found out; "reply" = somebody answers, protests, praises or comments; "view" = an opinion, an explanation, advice or a look back; "numbers" = prices, markets, weather or other numbers of a day;
- "as": the number of the FIRST report in the group's list that tells the same piece of news. It is the report's own number when no report above it has told it. A plan and its event, an event and a reply to it are never the same.`;
// An invented group with its answer. (Without it, Gemini found nearly twice as many pieces of news in one request as in
// another one: "launches", "relief for patients" and "nobody should die" are three angles of one event)
const LINES = [
  ["Mon 7 Dec 08:10 · Mint · Jaipur, Rajasthan · Chief Minister to launch free insulin scheme in Jaipur today", "The Chief Minister of Rajasthan will start a scheme for free insulin in government hospitals today. About **4 lakh** patients are to benefit.", "Rajasthan Chief Minister to launch free insulin scheme", "plan", 1],
  ["Mon 7 Dec 13:05 · NDTV · Jaipur, Rajasthan · Rajasthan launches free insulin scheme for 4 lakh patients", "The Chief Minister launched the free insulin scheme at SMS Hospital in Jaipur. Patients get insulin free of charge in 900 government hospitals.", "Rajasthan Chief Minister launches free insulin scheme", "event", 2],
  ["Mon 7 Dec 13:40 · TV9 Bharatvarsh · Rajasthan · Big relief for diabetes patients in Rajasthan", "Diabetes patients no longer have to buy insulin. From today they get it free of charge in government hospitals.", "Free insulin for patients starts in Rajasthan", "event", 2],
  ["Mon 7 Dec 14:20 · Times of India · Jaipur, Rajasthan · 'Nobody should die for want of insulin', says Chief Minister", "At the start of the free insulin scheme in Jaipur, the Chief Minister said that nobody should die for want of insulin.", "Chief Minister speaks at launch of free insulin scheme", "event", 2],
  ["Mon 7 Dec 15:30 · Mint · Jaipur, Rajasthan · Chief Minister promises 10,000 new jobs in hospitals", "At an event in Jaipur, the Chief Minister announced that 10,000 nurses and doctors will be hired by March.", "Chief Minister announces 10,000 hospital jobs in Rajasthan", "event", 5],
  ["Mon 7 Dec 16:00 · Hindustan Times · Rajasthan · Free insulin scheme to cost Rajasthan ₹200 crore a year", "The free insulin scheme that started in Rajasthan on Monday will cost ₹200 crore a year.", "Rajasthan starts free insulin scheme, costs 200 crore a year", "event", 2],
  ["Mon 7 Dec 18:10 · NDTV · Jaipur, Rajasthan · Congress calls free insulin an election trick", "The opposition said that the government starts the scheme only because of the elections.", "Congress calls free insulin scheme an election trick", "reply", 7],
  ["Tue 8 Dec 07:30 · Times of India · Rajasthan · Why now? Opposition asks about free insulin", "Opposition leaders asked why the scheme starts three months before the elections.", "Opposition criticises timing of free insulin scheme", "reply", 7],
  ["Tue 8 Dec 09:00 · Mint · Rajasthan · How to get free insulin: the papers you need", "Patients need a Jan Aadhaar card and a doctor's prescription to get free insulin.", "How patients get free insulin in Rajasthan", "view", 9],
  ["Tue 8 Dec 20:15 · TV9 Bharatvarsh · Udaipur, Rajasthan · Free insulin runs out in Udaipur on second day", "The free insulin was used up in two hospitals in Udaipur on Tuesday. Patients protested.", "Free insulin runs out in Udaipur hospitals", "event", 10],
];
export const EXAMPLE_GROUP = `=== EXAMPLE GROUP (${LINES.length} reports)\n${LINES.map(([head, text], i) => `${i + 1}. ${head}\n   ${plain(text)}`).join("\n")}`;
export const REPLY = JSON.stringify({ groups: [{ g: 1, reports: LINES.map(([, , news, kind, as], i) => ({ n: i + 1, news, kind, as })) }] });
export const KINDS = ["plan", "event", "reply", "view", "numbers"];

const cut = (t, n) => (t.length > n ? `${t.slice(0, n).replace(/\s\S*$/, "")}…` : t);
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const NAMES = { when: "When", how_many: "How many", how_much: "How much" };
const placeOf = ({ a: { place: p = {} } }) => [p.local, p.district, p.state].filter((x) => !isNotSaid(x)).filter((x, i, all) => all.indexOf(x) === i).join(", ") || (isNotSaid(p.country) ? "India" : p.country);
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
    // (the last entry about a group counts: an answer may begin with a copy of the example)
    const entry = list.findLast((x) => Number(x?.g) === i + 1 && Array.isArray(x.reports));
    const said = new Map((entry?.reports || []).map((x) => [Number(x?.n) - start, x]));
    // (a number from before its first report: the numbers began again in this group, so they don't name these reports)
    if (said.has(-1) || reports.filter((_, k) => !said.has(k)).length > reports.length / 4) return null;
    // the first report with this news: the answer may name one that itself names an earlier one
    const of = [];
    reports.forEach((_, k) => {
      const as = Number(said.get(k)?.as) - start;
      const isSame = as >= 0 && as < k && said.has(as) && said.get(as).kind === said.get(k).kind;
      of.push(isSame ? of[as] : k);
    });
    return of;
  });
}
