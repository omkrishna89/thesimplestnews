// The compressed files of older days for the website (what is in them: src/assets/js/old.js). Every story keeps what a
// reader sees: headline, paragraph and answers in both languages, place, groups, time, photo address, sources with links.
import zlib from "node:zlib";
import { COLUMNS, ROWS, STORIES, numberOf, pack } from "../../src/assets/js/old.js";
import { STOP, foldText, titleCased } from "../../src/assets/js/search.js";
import { LANGS, boldWords } from "../../src/assets/js/ui.js";
import { WHEN, WHERE, isNotSaid } from "./answers.mjs";
import { noteOf } from "./corrections.mjs";

const gz = (data) => zlib.gzipSync(typeof data === "string" ? data : JSON.stringify(data));
const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

// The order of a day's stories in its files. Stories that are read together are neighbours, so a list needs only a few
// files: first the biggest news of the day, then the rest of India's and the world's by group, then each state's by district.
const BIGGEST = 3 * ROWS;
function inOrder(items, keysOf) {
  const byImp = [...items].sort((a, b) => b.m - a.m || b.t - a.t);
  const key = new Map(byImp.map((it, i) => {
    if (i < BIGGEST) return [it, `0 ${String(i).padStart(5, "0")}`];
    const wide = keysOf(it).some((k) => k === "in/all") || it.loc.c === "world";
    return [it, wide ? `1 ${it.g[0]}` : `2 ${it.p[0]} ${it.p[1]}`];
  }));
  return byImp.sort((a, b) => (key.get(a) < key.get(b) ? -1 : key.get(a) > key.get(b) ? 1 : b.t - a.t));
}

// ---------- the words a story is found by ----------
// The same texts as in the search of the last days (scripts/build.mjs), folded in the same way. Besides:
//   ^cjp  a short word exactly as it is written ("AAP" is not "AP"), or the first letters of a name ("Cockroach Janta Party")
//   @up, @up/lucknow  its place        $tcs  a company it is about
const COMMON = new Set(foldText([...STOP].join(" ")).trim().split(" "));
const NAME = /\p{Lu}[\p{Ll}\p{M}'’-]+(?:\s+(?:(?:of|and|the|for|&)\s+)?\p{Lu}[\p{Ll}\p{M}'’-]+)+/gu;
const SHORT = /(?<![\p{L}\p{M}\p{N}])[A-Za-z]{2,5}(?![\p{L}\p{M}\p{N}])/gu;
const says = (texts) => texts.filter((x) => !isNotSaid(x));
function wordsOf(it, stocks) {
  const { hi, en, heads, spots, named } = it;
  const bolds = [hi, en].flatMap((v) => (v.b || []).flatMap(([, text]) => boldWords(text)));
  const answers = [hi, en].flatMap((v) => [0, 1, 3, 7].map((i) => v.q[i]));
  const names = says(en.q.filter((a, i) => i !== WHERE && i !== WHEN)).flatMap((a) => a.match(/\p{Lu}[\p{L}\p{N}&'’-]*/gu) || []);
  const texts = says([hi.h, en.h, ...heads.hi, ...heads.en, hi.pn, en.pn, ...spots.hi, ...spots.en, ...named, ...answers, ...bolds, ...names]);
  const words = foldText(texts.join(" ")).trim().split(" ");
  const own = [...[en.h, ...heads.en].filter((h) => !titleCased(h)), ...says([hi.h, hi.q[0], en.q[0], ...bolds])]; // names in their own capital letters
  const first = own.flatMap((t) => t.match(NAME) || []).map((name) => (name.match(/(?<!\S)\p{Lu}/gu) || []).join("").toLowerCase());
  const short = [
    ...texts.flatMap((t) => t.match(SHORT) || []).filter((w) => w === w.toUpperCase() || !STOP.has(w.toLowerCase())).map((w) => w.toLowerCase()),
    ...first.flatMap((f) => [2, 3, 4, 5].flatMap((n) => Array.from({ length: Math.max(0, f.length - n + 1) }, (_, i) => f.slice(i, i + n)))),
  ];
  return new Set([
    ...words.filter((w) => !COMMON.has(w) && (w.length > 1 || /[ऀ-ॿ]/.test(w))),
    ...short.map((w) => `^${w}`),
    ...it.areas.flatMap(({ loc }) => (loc.s ? [`@${loc.s}`, ...(loc.d ? [`@${loc.s}/${loc.d}`] : [])] : [])),
    ...stocks.map((s) => `$${s}`),
  ]);
}

// ---------- the files of one day ----------
// items: the day's written stories as build.mjs has them; keysOf(it): the lists a story is in; cap(stories, key): the
// ones a list keeps; stocksOf(it): the companies it is about; notes: the editor's corrections
// Returns { files: { "l.gz": …, "hi0.gz": … }, part: what the words and ids of all days are made of }
export function dayFiles(items, { keysOf, cap, stocksOf, notes }) {
  const all = inOrder(items, keysOf);
  const files = {};
  // (nobody can read the Hindi of a few stories: their place in the Hindi files stays empty, see "langs" in build.mjs)
  const row = (it, l) => (it.langs.includes(l) ? { ...it[l], g: it.g, p: `${it.p[0]}/${it.p[1]}`, n: it.others.length } : {});
  for (const l of LANGS) chunks(all, ROWS).forEach((some, i) => (files[`${l}${i}.gz`] = gz(Object.fromEntries(COLUMNS.map((c) => [c, some.map((it) => row(it, l)[c])])))));
  const words = ({ h, src, pn, b, q, by }) => ({ h, src, pn, b, q, by });
  const links = (others) => (others.length ? others.map(({ u, pub }) => ({ u, pub })) : undefined);
  const whole = ({ s, others, g, t, hi, en }) => ({ i: s.id, aka: s.aka, t, u: s.u, pub: s.pub, also: links(others), img: en.img, photo: s.img ? undefined : s.fill?.img?.pub, g, fix: noteOf(s, notes), hi: words(hi), en: words(en) });
  chunks(all, STORIES).forEach((some, i) => (files[`s${i}.gz`] = gz(some.map(whole))));

  const lists = {};
  all.forEach((it) => keysOf(it).forEach((k) => (lists[k] ||= []).push(it)));
  const number = new Map(all.map((it, n) => [it, n]));
  for (const k in lists) lists[k] = pack(cap(lists[k], k).map((it) => number.get(it)).sort((a, b) => a - b));
  files["l.gz"] = gz(lists);

  const found = new Map(); // word -> numbers
  all.forEach((it, n) => wordsOf(it, stocksOf(it)).forEach((w) => (found.get(w) || found.set(w, []).get(w)).push(n)));
  // (aka: the former addresses of stories that are a part of one of these now)
  const aka = all.flatMap((it, n) => (it.s.aka || []).map((id) => [id, n]));
  return { files, part: { ids: all.map((it) => it.s.id), aka, words: [...found].map(([w, ns]) => [w, ns[0], ns[ns.length - 1], pack(ns).split(" ").slice(1).join(" ")]) } };
}

// ---------- the files of all days together ----------
const FILE = 30e3; // letters of text in one file of words (about 14 KB compressed)
// days: [["2026-12-18", part], …]; v: the version (a part of the files' address, so a browser never mixes two of them)
export function sharedFiles(days, v) {
  const files = {};
  const text = new Map(); // word -> its numbers in all days, packed
  const last = new Map();
  const ids = {};
  for (const [day, part] of [...days].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const from = numberOf(day, 0);
    // (a day's own steps stay as they are; only the step from the day before to its first number is new)
    for (const [w, first, end, steps] of part.words) {
      text.set(w, `${text.has(w) ? `${text.get(w)} ` : ""}${(from + first - (last.get(w) || 0)).toString(36)}${steps && ` ${steps}`}`);
      last.set(w, from + end);
    }
    for (const [id, n] of [...part.ids.map((id, n) => [id, n]), ...(part.aka || [])]) (ids[id.slice(0, 2)] ||= []).push(`${id.slice(2)} ${(from + n).toString(36)}`);
  }
  const at = [];
  let lines = [];
  let size = 0;
  const close = () => {
    if (lines.length) files[`w/${v}/${at.length - 1}.gz`] = gz(lines.join("\n"));
    lines = [];
    size = 0;
  };
  for (const w of [...text.keys()].sort()) {
    const line = `${w}\t${text.get(w)}`;
    if (size && size + line.length > FILE) close();
    if (!lines.length) at.push(w);
    lines.push(line);
    size += line.length;
  }
  close();
  files["w.json"] = JSON.stringify({ v, n: days.reduce((n, [, part]) => n + part.ids.length, 0), at });
  for (const [start, list] of Object.entries(ids)) files[`id/${start}.gz`] = gz(list.sort().join("\n"));
  return files;
}
