// Older news: the days before the last 7 (up to 90 days in all). Their stories have no pages of their own: the website
// keeps them in compressed files (made by scripts/lib/old-files.mjs), and this code reads them when a reader wants an
// old day, searches older news or opens an old story. Loaded only then. The build and the tests use it too.
//
//   /old/<day>/l.gz               the day's lists: { "in/crime": the numbers of its stories, "d/up/lucknow": …, … }
//   /old/<day>/hi0.gz, en0.gz …   headlines, ROWS in a file
//   /old/<day>/s0.gz …            whole stories in both languages, STORIES in a file
//   /old/w.json, /old/w/…         every word and the stories that have it (for the search and the Stocks box)
//   /old/id/3f.gz …               stories whose id starts with "3f": their day and number (for links to a story)
//
// A story's number is its place in the files of its day.
import { fixHTML, storyHTML } from "./ui.js";
import { foldText, near } from "./search.js";

export const ROWS = 128;
export const STORIES = 64;
// what a list shows of a story, one column each: id, time, headline, website, place, photo, groups, importance, scope,
// state/district, how many other newspapers, the places that only these name
export const COLUMNS = ["i", "t", "h", "src", "pn", "img", "g", "m", "sc", "p", "n", "ps"];

// Numbers in growing order as a short text, only the steps between them: 3 8 9 40 -> "3 5 1 v"
export const pack = (numbers) => numbers.map((n, i) => (n - (numbers[i - 1] || 0)).toString(36)).join(" ");
export const unpack = (text) => {
  let n = 0;
  return text ? text.split(" ").map((step) => (n += parseInt(step, 36))) : [];
};
// A day and a story's number as one number: 2026-12-18, story 12 -> 208050012
const DAY = 10000;
export const numberOf = (day, n) => Math.round(Date.parse(day) / 86400e3) * DAY + n;
const placeOf = (number) => [new Date(Math.floor(number / DAY) * 86400e3).toISOString().slice(0, 10), number % DAY];

// ---------- reading the files ----------
let base = "";
export const start = (b) => {
  base = b;
};
async function read(path, opt) {
  const r = await fetch(`${base}/old/${path}`, { signal: AbortSignal.timeout?.(20000), ...opt });
  if (!r.ok) throw Object.assign(new Error(`${path}: ${r.status}`), { status: r.status });
  const bytes = new Uint8Array(await r.arrayBuffer());
  // a server or a phone company may have unpacked the file on its way: then gzip's first two bytes are missing
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes);
  if (typeof DecompressionStream === "undefined") return new TextDecoder().decode((await import("./gunzip.js")).gunzip(bytes));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}
const files = new Map();
// (null: it could not be read. It is asked for again next time, and not taken from the browser's own copies.)
function file(path, opt = files.get(path) === null ? { cache: "reload" } : undefined) {
  if (opt || !files.has(path)) {
    const job = read(path, opt).then((text) => (/^[[{]/.test(text) ? JSON.parse(text) : text.split("\n")));
    job.catch(() => files.set(path, null));
    files.set(path, job);
  }
  return files.get(path);
}

// ---------- lists ----------
// Headlines by their numbers, in the form app.js has them in its lists. old: the story's day and number
async function rows(day, numbers, lang) {
  const parts = [...new Set(numbers.map((n) => Math.floor(n / ROWS)))];
  const got = new Map(await Promise.all(parts.map(async (k) => [k, await file(`${day}/${lang}${k}.gz`)])));
  return numbers
    .map((n) => {
      const columns = got.get(Math.floor(n / ROWS));
      const it = Object.fromEntries(COLUMNS.map((c) => [c, columns[c]?.[n % ROWS]])); // (?.: a browser's copy from before an update)
      return { ...it, p: String(it.p).split("/"), k: 1, old: [day, n] };
    })
    .filter((it) => it.i);
}
// The stories of an old day in some lists, the same as on that day. also: only those that are in one of these lists too
export async function dayRows(day, keys, lang, also = []) {
  const lists = await file(`${day}/l.gz`);
  const all = (ks) => new Set(ks.flatMap((k) => unpack(lists[k])));
  const too = all(also);
  return rows(day, [...all(keys)].filter((n) => !also.length || too.has(n)), lang);
}
// How many stories the lists of an old day have: (key) => number
export async function counts(day) {
  const lists = await file(`${day}/l.gz`);
  return (key) => unpack(lists[key]).length;
}

// ---------- one story ----------
// at: its day and number, when they are known. null: there is no such story. (aka: the ids of stories that have become a
// part of this one, because they told the same news: scripts/lib/join.mjs)
export async function story(id, at) {
  const lines = (path, opt) =>
    file(path, opt).catch((e) => {
      if (e.status !== 404) throw e; // no internet just now
      return []; // no such file
    });
  // (the second time with new copies of the files: the browser may still have those from before an update)
  for (const opt of [undefined, { cache: "reload" }]) {
    if (!at || opt) {
      const line = (await lines(`id/${id.slice(0, 2)}.gz`, opt)).find((l) => l.startsWith(`${id.slice(2)} `));
      at = line && placeOf(parseInt(line.split(" ")[1], 36));
    }
    const s = at && (await lines(`${at[0]}/s${Math.floor(at[1] / STORIES)}.gz`, opt)).find((x) => x.i === id || x.aka?.includes(id));
    if (s) return s;
  }
  return null;
}
// What opens under a headline: { id, hi, en: the paragraph and answers, links: every newspaper's own page, g }
export async function open(id, at) {
  const s = await story(id, at);
  if (!s) return null;
  const part = (l) => fixHTML(s.fix, l) + storyHTML(s[l], l);
  const links = [{ u: s.u, pub: s.pub }, ...(s.also || [])].map(({ u, pub }) => ({ u, hi: pub.hi || pub.en, en: pub.en }));
  // (u, src: for pages that were opened before 27 December 2026. They can go in January)
  return { id: s.i, hi: part("hi"), en: part("en"), links, g: s.g, u: s.u, src: { hi: s.hi.src, en: s.en.src } };
}

// ---------- words ----------
// The files of /old/w/ have all words in alphabetical order; w.json has the first word of each file. A line of them:
// "word<TAB>numbers of the stories". Returns the lines of the files where words that start with f are.
const MOST = 4; // files for one word of a search
async function linesNear(f, exact, opt) {
  const { v, at } = await file("w.json", opt);
  const first = Math.max(0, at.filter((w) => w <= f).length - 1);
  const more = exact ? [] : at.slice(first + 1).filter((w) => w.startsWith(f));
  const names = [first, ...more.map((_, i) => first + 1 + i)].slice(0, MOST).map((k) => `w/${v}/${k}.gz`);
  return (await Promise.all(names.map((n) => file(n)))).flat().map((l) => l.split("\t"));
}
// Every story that has a word
async function storiesWith(f, exact = false) {
  // (w.json may be from before an update: then its files are gone, and it is read again)
  const lines = await linesNear(f, exact).catch(() => linesNear(f, exact, { cache: "reload" }));
  const pick = (test) => lines.filter(([w]) => test(w)).flatMap(([, numbers]) => unpack(numbers));
  const found = pick(exact || f.length <= 2 ? (w) => w === f : (w) => w.startsWith(f));
  if (found.length || exact || f.length < 5) return new Set(found);
  // a typing mistake: words that are nearly the same ("cockroch" = "cockroach")
  const alike = lines.map(([w]) => w).filter((w) => w[0] === f[0] && near(f, w, f.length >= 9 ? 2 : 1)).slice(0, 6);
  return new Set(pick((w) => alike.includes(w)));
}
// Some at a time: [(lang) => headlines, …], the newest day first and its biggest news first (the files are in that
// order). One step has about 10 stories, from at most 8 files.
const SOME = 10;
const FILES = 8;
function steps(numbers, wanted, tier) {
  const out = [];
  let n = SOME; // (the first story begins a step)
  let used = new Set();
  let days;
  for (const x of [...numbers].sort((a, b) => Math.floor(b / DAY) - Math.floor(a / DAY) || a - b)) {
    const [day, i] = placeOf(x);
    if (!wanted(day)) continue;
    const f = `${day}/${Math.floor(i / ROWS)}`;
    if (n >= SOME || (used.size >= FILES && !used.has(f))) {
      const its = (days = new Map());
      out.push(async (lang) => (await Promise.all([...its].map(([d, ns]) => rows(d, ns, lang)))).flat().map((it) => ({ ...it, tier })));
      used = new Set();
      n = 0;
    }
    used.add(f);
    n++;
    (days.get(day) || days.set(day, []).get(day)).push(i);
  }
  return out;
}

// Which old stories have the words of a search, by the rules of the search in the last days (search.js): rare words must
// be there, common ones may be missing. Returns Map(story -> how many of the words it has).
async function withWords({ words, initials }) {
  if (!words.length) return new Map();
  const [{ n: total }, ini, ...sets] = await Promise.all([
    file("w.json"),
    initials ? storiesWith(`^${initials}`, true) : new Set(), // "cockroach janta party" also finds "CJP"
    ...words.map((w) => (w.acr ? storiesWith(`^${w.acr}`, true) : storiesWith(w.f))),
  ]);
  const rare = sets.filter((s) => s.size < 5 || s.size < total / 100);
  const must = rare.length ? rare : sets;
  const found = [...must[0]].filter((x) => must.every((s) => s.has(x)));
  return new Map([...found.map((x) => [x, sets.filter((s) => s.has(x)).length]), ...[...ini].map((x) => [x, words.length + 1])]);
}
// The old stories for a search, some at a time: first those with the most words, and those with fewer only when there
// are not enough. place: "up" or "up/lucknow" = only news from there; wanted(day): only these days
export async function search(query, place = "", wanted = () => true) {
  const [found, here] = await Promise.all([withWords(query), place && storiesWith(`@${place}`, true)]);
  const out = [];
  let count = 0;
  for (let tier = query.words.length + 1; tier > 0 && count < SOME; tier--) {
    const some = [...found].filter(([x, n]) => n === tier && (!place || here.has(x)) && wanted(placeOf(x)[0])).map(([x]) => x);
    out.push(...steps(some, wanted, tier));
    count += some.length;
  }
  return out;
}
// The old stories about companies: names = their files in /data/<lang>/stock/, typed = other names (as searches)
export async function stocks(names, typed, wanted = () => true) {
  const sets = await Promise.all([
    ...names.map((s) => storiesWith(`$${s}`, true)),
    ...typed.map(async (q) => [...(await withWords(q))].filter(([, n]) => n >= q.words.length).map(([x]) => x)),
  ]);
  return steps(new Set(sets.flatMap((s) => [...s])), wanted);
}
