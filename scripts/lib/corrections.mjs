// Fixes for wrong stories, from config/corrections.json: remove a story, put other words in the place of wrong ones, have
// it written again, or show a correction note at its top.
// A story is named by its address (https://thesimplestnews.com/story/96665c1da439/, an older one: …/old/?s=96665c1da439)
// or just its id.
import fs from "node:fs";
import path from "node:path";
import { isNotSaid } from "./answers.mjs";
import { ROOT, log } from "./util.mjs";

export const storyId = (x) => (/(?:^|\/story\/|\/old\/\?s=)([A-Za-z0-9_-]{3,40})\/?$/.exec(String(x ?? "").trim()) || [])[1] || "";

// A story also has the addresses of the stories that have become a part of it (aka: scripts/lib/join.mjs)
const idsOf = (s) => [s.id, ...(s.aka || [])];
export const isRemoved = (s, remove) => idsOf(s).some((id) => remove.has(id));
export const noteOf = (s, notes) => idsOf(s).map((id) => notes.get(id)).find(Boolean);
// "again": the corrections that ask for a new text of this story, each with its date: { id: date }
export const againOf = (s, again) => Object.fromEntries(idsOf(s).filter((id) => again.has(id)).map((id) => [id, again.get(id)]));
export const isAgain = (s, again) => idsOf(s).some((id) => again.has(id));

// "change": { "wrong words": "right words" }, everywhere in the story's texts, in both languages. The **marks** of bold
// words don't matter. Returns whether something changed.
const MARK = "(?:\\*\\*)?";
const LETTER = "[\\p{L}\\p{M}\\p{N}]";
const literal = (words) => [...words].map((c) => c.replace(/[\\^$.*+?()[\]{}|/]/, "\\$&")).join(MARK);
function changer([from, to]) {
  // (NFC: "ज़" is one letter in some texts, and ज with a dot in others)
  const clean = (t) => t.replaceAll("**", "").normalize("NFC");
  const [wrong, right] = [from, to].map(clean);
  // ("Not mentioned" is a whole answer, never a part of a sentence)
  if (right && isNotSaid(right)) return (before) => (clean(before) === wrong ? to : before);
  // (never a part of a word, and a number never a part of another one: "12" is not in "₹12,500" or "3.12 km")
  const isLetter = (c) => new RegExp(LETTER, "u").test(c);
  const isDigit = (c) => /\d/.test(c);
  const [first, last] = [[...wrong][0], [...wrong].at(-1)];
  const whole = (isLetter(first) ? `(?<!${LETTER}${isDigit(first) ? "|\\d[.,]" : ""})` : "") + literal(wrong) + (isLetter(last) ? `(?!${LETTER}${isDigit(last) ? "|[.,]\\d" : ""})` : "");
  // (the right words can contain the wrong ones, and the robot comes here with every run: "Yadav" -> "Akhilesh Yadav")
  const re = new RegExp(right.includes(wrong) ? `(?<done>${literal(right)})|${whole}` : whole, "gu");
  const isBold = (part) => part.split("**").length % 2 === 0;
  return (before) => {
    const text = before.normalize("NFC");
    let out = "";
    let at = 0;
    for (const m of text.matchAll(re)) {
      if (m.groups?.done) continue;
      const end = m.index + m[0].length;
      // (bold before it, and bold behind it: so each mark keeps its second one)
      const [a, b] = [text.slice(0, m.index), text.slice(0, end)].map(isBold);
      out += text.slice(at, m.index) + (to.includes("**") ? (a ? "**" : "") + to + (b ? "**" : "") : to + (a === b ? "" : "**"));
      at = end;
    }
    return at ? (out + text.slice(at)).replaceAll("****", "") : before;
  };
}
// … in one text { h, p, q }: [[wrong, right], …]
export function putWords(v, list) {
  const before = JSON.stringify(v);
  for (const put of list.map(changer)) {
    v.h = put(v.h);
    v.q = v.q.map(put);
    if (v.p) v.p = v.p.map((part) => part.map(put));
  }
  return JSON.stringify(v) !== before;
}
// … and in everything else that a reader sees of a story: the answers from other newspapers (fill) and the names of its place.
// more: the addresses of the story that this report is a part of
export function changeTexts(s, changes, more = []) {
  const list = [...idsOf(s), ...more].flatMap((id) => changes.get(id) || []);
  if (!list.length || !s.a) return false;
  const before = JSON.stringify([s.a, s.fill]);
  const puts = list.map(changer);
  for (const v of [s.a.hi, s.a.en]) putWords(v, list);
  for (const o of [s.a.place, ...Object.values(s.fill?.q || {})]) for (const [k, x] of Object.entries(o || {})) if (typeof x === "string") o[k] = puts.reduce((text, put) => put(text), x);
  // ("Not mentioned" in the place of a wrong answer from another newspaper: then there is none)
  for (const [i, x] of Object.entries(s.fill?.q || {})) if (isNotSaid(x.hi) && isNotSaid(x.en)) delete s.fill.q[i];
  return JSON.stringify([s.a, s.fill]) !== before;
}

// followed: { id: date } of the stories that have been written again since (the database keeps them: db.followed)
export function readCorrections(cfg, followed = {}) {
  const remove = new Set();
  const notes = new Map();
  const changes = new Map();
  const again = new Map();
  for (const c of Array.isArray(cfg?.list) ? cfg.list : []) {
    const id = storyId(c?.story);
    if (!id) continue;
    const date = String(c.date ?? "").trim().slice(0, 40);
    if (c.remove === true) {
      remove.add(id);
      continue;
    }
    if (c.note_en || c.note_hi) {
      const en = String(c.note_en || c.note_hi).trim().slice(0, 500);
      const hi = String(c.note_hi || c.note_en).trim().slice(0, 500);
      notes.set(id, { en, hi, date });
    }
    const words = Object.entries(c.change && typeof c.change === "object" ? c.change : {}).filter(([wrong, right]) => /[\p{L}\p{N}]/u.test(wrong) && typeof right === "string" && right.trim());
    if (words.length) changes.set(id, [...(changes.get(id) || []), ...words.map((x) => x.map((t) => t.trim()))]);
    if (c.again === true && followed[id] !== (date || "once")) again.set(id, date || "once");
  }
  return { remove, notes, changes, again };
}

// The corrections of the file. A mistake in it must not stop the site.
export function loadCorrections(followed) {
  const file = process.env.CORRECTIONS_FILE || path.join(ROOT, "config", "corrections.json");
  if (!fs.existsSync(file)) return readCorrections(null);
  try {
    return readCorrections(JSON.parse(fs.readFileSync(file, "utf8")), followed);
  } catch (e) {
    log("build", `config/corrections.json has a mistake, so no corrections are used: ${e.message}`);
    return readCorrections(null);
  }
}
