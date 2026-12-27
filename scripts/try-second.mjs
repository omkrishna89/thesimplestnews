// TEMPORARY, removed before this branch is merged: asks the real Gemini which reports tell the same news, several times about
// the same groups. The answers can be compared with the sorting of independent readers. It saves and publishes nothing.
import fs from "node:fs";
import { loadDB } from "./lib/db.mjs";
import { hash, sleep } from "./lib/util.mjs";

const plan = JSON.parse(fs.readFileSync(new URL("./try-second.json", import.meta.url), "utf8"));
let tries = 0; // never more than the plan allows, whatever happens
const seen = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opt) => {
  if (/generateContent/.test(String(url)) && ++tries > plan.maxTries) throw new Error("no tries left");
  const r = await realFetch(url, opt);
  if (/generativelanguage/.test(String(url))) {
    const text = await r.clone().text();
    seen.push(`${/models\/([^:]+)/.exec(String(url))[1]} ${r.status} ${r.ok ? `real model: ${/"modelVersion": *"([^"]+)"/.exec(text)?.[1]}` : text.replace(/\s+/g, " ").slice(0, 700)}`);
  }
  return r;
};
const { sortReports } = await import("./lib/gemini.mjs");
const by = new Map(loadDB().stories.filter((s) => s.a?.en?.h).map((s) => [hash(s.u), s]));

for (let turn = 0; turn < plan.turns; turn++)
  for (const [n, list] of plan.questions.entries()) {
    const groups = list.map((g) => g.map((h) => by.get(h)).filter(Boolean).sort((a, b) => (turn % 2 ? b.p - a.p : a.p - b.p)));
    for (let attempt = 1; attempt <= 2; attempt++) {
      const t0 = Date.now();
      try {
        const r = await sortReports(groups);
        console.log(`U:${JSON.stringify({ step: turn, question: n, groups: groups.length, texts: groups.flat().length, ms: Date.now() - t0, usage: r.usage, none: r.answers.filter((a) => !a).length })}`);
        groups.forEach((g, i) => console.log(`Q:${JSON.stringify({ step: turn, r: g.map((s) => hash(s.u)), of: r.answers[i], raw: (r.list.find((x) => Number(x?.g) === i + 1)?.reports || []).map((x) => [x.n, x.news, x.kind, x.as]) })}`));
        break;
      } catch (e) {
        console.log(`turn ${turn}, question ${n}, try ${attempt}: ${String(e.message).slice(0, 300)} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
        if (/free limit|no tries left/.test(e.message)) break;
        await sleep((plan.wait ?? 60) * 1000);
      }
    }
    await sleep((plan.pause ?? 5) * 1000);
  }
console.log(`tries: ${tries}, answers: ${seen.length}\n${seen.join("\n")}`);
