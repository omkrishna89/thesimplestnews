// TEMPORARY, removed before this branch is merged: asks the real Gemini to sort groups of real reports into pieces of news,
// so that its answers can be compared with those of independent readers. It saves and publishes nothing.
import fs from "node:fs";
import { loadDB } from "./lib/db.mjs";
import { hash, sleep } from "./lib/util.mjs";

const plan = JSON.parse(fs.readFileSync(new URL("./try-second.json", import.meta.url), "utf8"));
const byLink = new Map(loadDB().stories.filter((s) => s.a?.en?.h && s.a?.hi?.h).map((s) => [hash(s.u), s]));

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
const attempts = plan.attempts || 2;
for (const [k, request] of plan.requests.entries()) {
  if (plan.only && !plan.only.includes(k)) continue;
  const groups = request.map((g) => ({ k: g.k, r: g.r.filter((h) => byLink.has(h)) })).filter((g) => g.r.length > 1);
  console.log(`request ${k}: ${groups.length} of ${request.length} groups, ${groups.reduce((n, g) => n + g.r.length, 0)} of ${request.reduce((n, g) => n + g.r.length, 0)} reports`);
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const t0 = Date.now();
    try {
      const r = await sortReports(groups.map((g) => g.r.map((h) => byLink.get(h))));
      console.log(`U:${JSON.stringify({ request: k, model: r.model, ms: Date.now() - t0, usage: r.usage, none: r.answers.filter((a) => !a).length })}`);
      groups.forEach((g, i) => console.log(`G:${JSON.stringify({ k: g.k, r: g.r, of: r.answers[i], raw: (r.list.find((x) => Number(x?.g) === i + 1)?.reports || []).map((x) => [x.n, x.news, x.kind, x.as]), join: r.list.find((x) => Number(x?.g) === i + 1)?.join })}`));
      break;
    } catch (e) {
      console.log(`request ${k} try ${attempt}: ${String(e.message).slice(0, 300)} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      if (/free limit|no tries left/.test(e.message)) process.exit(0);
      if (attempt < attempts) await sleep((plan.wait || 60) * 1000);
    }
  }
  await sleep((plan.pause || 5) * 1000);
}
console.log(`tries: ${tries}, answers: ${seen.length}\n${seen.join("\n")}`);
