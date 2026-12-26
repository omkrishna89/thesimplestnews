// TEMPORARY, removed before this branch is merged: asks the real Gemini which of some real stories tell the same news, so
// that its answers can be compared with those of people. It saves and publishes nothing, and prints only letters.
import fs from "node:fs";
import { loadDB } from "./lib/db.mjs";
import { sleep } from "./lib/util.mjs";

const plan = JSON.parse(fs.readFileSync(new URL("./try-same.json", import.meta.url), "utf8"));
const byId = new Map(loadDB().stories.map((s) => [s.id, s]));
const asks = plan.asks.map(([id, near]) => ({ id, story: byId.get(id), near: near.map((e) => ({ story: byId.get(e) })) })).filter((a) => a.story?.a && a.near.every((o) => o.story?.a));
console.log(`${asks.length} of ${plan.asks.length} questions`);

let answers = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opt) => {
  const r = await realFetch(url, opt);
  if (/generativelanguage/.test(String(url))) answers.push(`${/models\/([^:]+)/.exec(String(url))[1]} ${r.status}${r.ok ? "" : ` ${(await r.clone().text()).replace(/\s+/g, " ").slice(0, 700)}`}`);
  return r;
};

await Promise.all(
  plan.runs.map(async (run, i) => {
    process.env.GEMINI_MODEL = run.model;
    const { sameNews } = await import(`./lib/gemini.mjs?run=${i}`); // (each with its own model)
    const parts = [];
    for (let k = 0; k < asks.length; k += run.size) parts.push(asks.slice(k, k + run.size));
    for (const [k, part] of parts.entries()) {
      if (run.only && !run.only.includes(k)) continue;
      for (let attempt = 1; attempt <= (run.attempts || 2); attempt++) {
        const t0 = Date.now();
        try {
          const r = await sameNews(part, [run.model]);
          console.log(`R:${JSON.stringify({ run: i, model: r.model, k, ms: Date.now() - t0, usage: r.usage, ids: part.map((a) => a.id), answers: r.answers.map((a) => a && a.map((x) => x[0]).join("")) })}`);
          break;
        } catch (e) {
          console.log(`run ${i} ${run.model} part ${k} try ${attempt}: ${String(e.message).slice(0, 300)} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
          if (/limit/.test(e.message)) return;
          if (attempt < (run.attempts || 2)) await sleep(45e3);
        }
      }
      await sleep(8000);
    }
  }),
);
console.log(`requests: ${answers.length}\n${answers.join("\n")}`);
