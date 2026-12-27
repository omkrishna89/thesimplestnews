// TEMPORARY, removed before this branch is merged: real reports come in step by step, as in the robot's runs, and the real
// Gemini says which of them tell the same news. The result can be compared with the sorting of independent readers.
// It saves and publishes nothing.
import fs from "node:fs";
import { loadDB } from "./lib/db.mjs";
import { joinNews } from "./lib/join.mjs";
import { hash, sleep } from "./lib/util.mjs";

const plan = JSON.parse(fs.readFileSync(new URL("./try-second.json", import.meta.url), "utf8"));
let tries = 0; // never more than the plan allows, whatever happens
let level = plan.level || ""; // (another thinking level than the robot's)
const seen = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opt) => {
  if (/generateContent/.test(String(url)) && ++tries > plan.maxTries) throw new Error("no tries left");
  if (level && opt?.body) opt = { ...opt, body: opt.body.replace(/"thinkingLevel":"\w+"/, `"thinkingLevel":"${level}"`) };
  const r = await realFetch(url, opt);
  if (/generativelanguage/.test(String(url))) {
    const text = await r.clone().text();
    seen.push(`${/models\/([^:]+)/.exec(String(url))[1]} ${r.status} ${r.ok ? `real model: ${/"modelVersion": *"([^"]+)"/.exec(text)?.[1]}` : text.replace(/\s+/g, " ").slice(0, 700)}`);
  }
  return r;
};
const { sortReports } = await import("./lib/gemini.mjs");

// Every report is a record of its own again; all other stories only help to weigh the words
const own = (s) => {
  const r = structuredClone(s);
  for (const k of ["also", "fill", "aka", "p0", "seen", "dup", "ck"]) delete r[k];
  return Object.assign(r, { id: hash(s.u), s: "ok" });
};
const all = loadDB().stories.filter((s) => s.a?.en?.h && s.a?.hi?.h && !s.bad).map(own);
const mine = new Set(plan.groups ? plan.groups.flatMap((g) => g.r) : plan.questions.flatMap((q) => q.groups.flat()));
const texts = all.filter((s) => mine.has(s.id)).sort((a, b) => a.p - b.p);
const rest = all.filter((s) => !mine.has(s.id));
const db = { stories: rest };
const leave = new Set(rest.map((s) => s.id));
const onSite = new Set(leave);
console.log(`${texts.length} of ${mine.size} reports`);

let step = 0;
let asked = 0; // questions in this step
async function ask(groups) {
  if (asked >= plan.requests[step]) return null;
  asked++;
  for (let attempt = 1; ; attempt++) {
    const t0 = Date.now();
    try {
      const r = await sortReports(groups);
      console.log(`U:${JSON.stringify({ step, level, groups: groups.length, texts: groups.flat().length, ms: Date.now() - t0, usage: r.usage, none: r.answers.filter((a) => !a).length })}`);
      groups.forEach((g, i) => console.log(`Q:${JSON.stringify({ step, r: g.map((s) => hash(s.u)), of: r.answers[i], raw: (r.list.find((x) => Number(x?.g) === i + 1)?.reports || []).map((x) => [x.n, x.news, x.kind, x.as]) })}`));
      await sleep(plan.pause ?? 5000);
      return r.answers;
    } catch (e) {
      console.log(`step ${step}, try ${attempt}: ${String(e.message).slice(0, 300)} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      if (attempt > 1 || /free limit|no tries left/.test(e.message)) return null;
      await sleep((plan.wait ?? 60) * 1000);
    }
  }
}
const byLink = new Map(all.map((s) => [s.id, s]));
for (const q of plan.questions || []) {
  level = q.level || "";
  plan.requests = [99];
  await ask(q.groups.map((g) => g.map((h) => byLink.get(h))));
}
// (a normal day: the older reports are combined already, as the readers sorted them)
const pieceOf = new Map((plan.base || []).flatMap((list, i) => list.map((h) => [h, i])));
if (plan.base) {
  const old = texts.filter((s) => pieceOf.has(s.id));
  for (const s of old) texts.splice(texts.indexOf(s), 1);
  db.stories.push(...old);
  const known = async (groups) => groups.map((g) => g.map((s) => pieceOf.get(hash(s.u))));
  for (let i = 0; i < 4; i++) {
    const count = await joinNews(db, { onSite, leave, ask: known });
    for (const s of old) onSite.add(s.id);
    console.log(`B:${JSON.stringify(count)}`);
  }
  console.log(`E0:${JSON.stringify(Object.fromEntries(db.stories.filter((s) => pieceOf.has(hash(s.u))).map((s) => [hash(s.u), s.s === "dup" ? s.dup : s.id])))}`);
}
for (; !plan.questions && step < plan.requests.length; step++) {
  const n = plan.requests.length;
  const part = texts.slice(Math.round((step * texts.length) / n), Math.round(((step + 1) * texts.length) / n));
  db.stories.push(...part);
  asked = 0;
  const count = await joinNews(db, { onSite, leave, ask });
  for (const s of part) onSite.add(s.id);
  console.log(`S:${JSON.stringify({ step, reports: part.length, count })}`);
  console.log(`E:${JSON.stringify(Object.fromEntries(db.stories.filter((s) => mine.has(hash(s.u))).map((s) => [hash(s.u), s.s === "dup" ? s.dup : s.id])))}`);
}
console.log(`tries: ${tries}, answers: ${seen.length}\n${seen.join("\n")}`);
