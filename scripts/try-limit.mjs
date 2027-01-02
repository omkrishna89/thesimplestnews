// TEMPORARY, removed before this branch is merged: never more requests to Gemini than agreed (scripts/try-robot.json: how many
// for each model; a model that isn't named gets none). After the last one, every further request gets the answer that Google
// gives when the day's free limit is used up.
import fs from "node:fs";

const { maxTries } = JSON.parse(fs.readFileSync(new URL("./try-robot.json", import.meta.url), "utf8"));
const realFetch = globalThis.fetch;
const tries = {};
globalThis.fetch = async (url, opt) => {
  if (!/generateContent/.test(String(url))) return realFetch(url, opt);
  const model = /models\/([^:]+)/.exec(String(url))[1];
  const most = maxTries[model] || 0;
  if ((tries[model] || 0) >= most) {
    console.log(`request refused here: ${model}`);
    const details = [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "500" }] }];
    return new Response(JSON.stringify({ error: { code: 429, message: "You exceeded your current quota", details } }), { status: 429 });
  }
  tries[model] = (tries[model] || 0) + 1;
  const n = Object.values(tries).reduce((a, b) => a + b, 0);
  const t0 = Date.now();
  const asked = JSON.parse(opt.body);
  const words = asked.contents[0].parts[0].text;
  const what = /^You sort/.test(asked.systemInstruction?.parts?.[0]?.text || "") ? "sort" : /^You are the proofreader/.test(words) ? "proof" : /^=== GROUP 1 /m.test(words) ? "same" : "write";
  const r = await realFetch(url, opt);
  const text = await r.clone().text();
  console.log(`request ${n} ${what} ${model} ${r.status} ${((Date.now() - t0) / 1000).toFixed(0)} s ${r.ok ? /"finishReason": *"([^"]+)"/.exec(text)?.[1] : text.replace(/\s+/g, " ").slice(0, 300)}`);
  return r;
};
process.on("exit", () => console.log(`tries used: ${JSON.stringify(tries)}`));
