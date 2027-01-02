// TEMPORARY, removed before this branch is merged: the real Gemini reads some saved stories once more and compares them with
// the newspapers' articles, and writes some of them with the new instructions. It saves and publishes nothing.
import fs from "node:fs";
import zlib from "node:zlib";
import { readArticle } from "./lib/article.mjs";
import { clip, config, pool, sleep, TZ } from "./lib/util.mjs";

const data = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL("./try-proof.json.gz", import.meta.url))));
const { plan: whole, maxTries } = JSON.parse(fs.readFileSync(new URL("./try-plan.json", import.meta.url), "utf8"));
const also = (job) => whole.some((p) => p.job === job); // (parts that don't ask Gemini)
const plan = whole.filter((p) => p.model);
const STATE_NAMES = config("places.json").states;
const istTime = (t) => {
  const f = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...o }).format(new Date(t));
  return `${f({ weekday: "long" })} ${f({ day: "numeric", month: "long", year: "numeric" })}, ${f({ hour: "numeric", minute: "2-digit", hour12: true })}`;
};

let tries = 0; // never more than agreed, whatever happens
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opt) => {
  if (!/generateContent/.test(String(url))) return realFetch(url, opt);
  if (++tries > maxTries) throw new Error("no tries left");
  const t0 = Date.now();
  const r = await realFetch(url, opt);
  const text = await r.clone().text();
  console.log(`request ${tries} ${/models\/([^:]+)/.exec(String(url))[1]} ${r.status} ${((Date.now() - t0) / 1000).toFixed(0)} s ${r.ok ? `${/"modelVersion": *"([^"]+)"/.exec(text)?.[1]} ${/"finishReason": *"([^"]+)"/.exec(text)?.[1]}` : text.replace(/\s+/g, " ").slice(0, 400)}`);
  return r;
};

{
  const r = await realFetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": process.env.GEMINI_API_KEY } });
  const { models = [] } = await r.json();
  const names = models.filter((m) => m.supportedGenerationMethods?.includes("generateContent")).map((m) => m.name.replace("models/", ""));
  console.log(`models: ${names.join(", ")}`);
  // ("/gemma-4-31/": the first model whose name fits)
  for (const p of plan) if (p.model.startsWith("/")) p.model = names.find((m) => new RegExp(p.model.slice(1, -1)).test(m)) || p.model;
}

// Internet headlines in simple words, by Cloudflare's free AI (no request to Gemini): the live rules with Mistral (run 0), the
// new rules with Gemma 4 (1), the live rules with Gemma 4 (2, only Hindi)
if (fs.existsSync(new URL("./try-heads.json", import.meta.url)) && also("heads")) {
  const { prompt, queryPrompt } = await import("../worker/rewrite.js");
  const { neuronsOf, workerAI } = await import("./lib/worker-ai.mjs");
  const { heads, queries, old } = JSON.parse(fs.readFileSync(new URL("./try-heads.json", import.meta.url), "utf8"));
  const [MISTRAL, GEMMA] = ["@cf/mistralai/mistral-small-3.1-24b-instruct", "@cf/google/gemma-4-26b-a4b-it"];
  const tens = Array.from({ length: Math.ceil(heads.length / 10) }, (_, i) => heads.slice(i * 10, (i + 1) * 10));
  let used = 0;
  const now = whole.find((p) => p.job === "heads").runs || [0, 1, 2];
  const say = async (name, text, model, max) => {
    const t0 = Date.now();
    const r = await workerAI(text, max, { models: [model] }).catch((e) => ({ error: e.message }));
    if (!r.error) used += neuronsOf(r, text);
    console.log(`H:${JSON.stringify({ ...name, ms: Date.now() - t0, out: r.text ?? r.error, usage: r.usage })}`);
  };
  for (const lang of ["hi", "en"]) {
    if (now.includes(0)) for (const [i, text] of old[lang].entries()) await say({ run: 0, lang, from: i * 25 }, text, MISTRAL, 2000);
    await Promise.all(tens.map((part, i) => say({ run: 1, lang, from: i * 10 }, prompt(lang, part), GEMMA, 1024)));
  }
  if (now.includes(2)) await Promise.all(old.hi10.map((text, i) => say({ run: 2, lang: "hi", from: i * 10 }, text, GEMMA, 1024)));
  for (const [i, q] of queries.entries()) await Promise.all([now.includes(0) && say({ run: 0, q }, old.q[i], MISTRAL, 64), say({ run: 1, q }, queryPrompt(q), GEMMA, 64)]);
  console.log(`Cloudflare's AI: about ${Math.round(used)} neurons`);
}

// Do the pages' texts belong to their headlines? (no request to Gemini: only numbers, and for the odd ones the first words)
if (data.pages && also("pages")) {
  const { wordsOf } = await import("./lib/mixed.mjs");
  const count = { read: 0, not: 0 };
  await pool(data.pages, 16, async (s) => {
    const art = await readArticle(s.u).catch((e) => ({ ok: false, reason: e.message }));
    if (!art.ok) return void count.not++;
    count.read++;
    const share = wordsOf(s.t, art.text);
    const now = share < 0.4 ? await readArticle(s.u, { headline: s.t }).catch((e) => ({ ok: false, reason: e.message })) : null;
    console.log(`B:${JSON.stringify({ id: s.id, pub: s.pub, len: art.text.length, share: +share.toFixed(2), ...(now ? { t: s.t.slice(0, 110), has: art.text.slice(0, 110), now: now.ok ? now.text.slice(0, 110) : now.reason } : {}) })}`);
  });
  console.log(`pages: ${JSON.stringify(count)}`);
}

const sets = { K: data.K, R: data.R, K2: (data.K2 || []).map((id) => data.K.find((s) => s.id === id)) };
const used = new Set(plan.flatMap((p) => (p.set === "sort" ? [] : sets[p.set].slice(p.from || 0, p.to || 999))));
if (also("hints")) for (const s of [...data.K, ...data.R]) used.add(s);
await pool([...used], 8, async (s) => {
  const art = await readArticle(s.u).catch((e) => ({ ok: false, reason: e.message }));
  s.text = clip(art.ok ? art.text : [s.t, s.x].filter(Boolean).join(". "), 6000);
  console.log(`article ${s.id} ${art.ok ? `read, ${art.text.length} letters` : `not read: ${String(art.reason).slice(0, 80)}`}`);
});

{
  const { notFound } = await import("./lib/proof.mjs");
  for (const s of used) console.log(`N:${JSON.stringify({ id: s.id, not: notFound({ title: s.t, text: s.text, hi: s.hi, en: s.en }) })}`);
}

const jobs = plan.map((p, i) => async () => {
  process.env.GEMINI_MODEL = p.model;
  process.env.GEMINI_JUDGES = p.model;
  process.env.GEMINI_PROOF_THINK = p.think || "high";
  const g = await import(`./lib/gemini.mjs?run=${i}`); // (each with its own settings)
  const list = p.set === "sort" ? [data.sort] : [];
  const stories = p.set === "sort" ? [] : sets[p.set].slice(p.from || 0, p.to || 999);
  for (let k = 0; k < stories.length; k += p.size) list.push(stories.slice(k, k + p.size));
  for (const [k, part] of list.entries()) {
    if (k) await sleep(8000);
    const t0 = Date.now();
    try {
      if (p.job === "sort") {
        const r = await g.sortHeadlines(part.map((s) => ({ text: `${s.t}${s.x ? ` — ${s.x}` : ""}` })));
        part.forEach((s, j) => console.log(`S:${JSON.stringify({ run: i, id: s.id, g: r.groups[j] })}`));
      } else if (p.job === "write") {
        const r = await g.summarize(part.map((s) => ({ sourceName: s.pub.en, stateHint: s.st ? STATE_NAMES[s.st]?.en : "", districtHint: s.d || "", tehsilHint: s.th || "", publishedIST: istTime(s.p), published: s.p, title: s.t, text: s.text, always: true })));
        part.forEach((s, j) => console.log(`W:${JSON.stringify({ run: i, id: s.id, r: r.results[j] && { hi: r.results[j].hi, en: r.results[j].en, groups: r.results[j].groups } })}`));
        console.log(`U:${JSON.stringify({ run: i, part: k, ms: Date.now() - t0, usage: r.usage, variant: r.variant, unwritten: r.unwritten })}`);
      } else {
        const r = await g.proofread(part.map((s) => ({ title: s.t, text: s.text, published: s.p, hi: s.hi, en: s.en })), [p.model]);
        part.forEach((s, j) => console.log(`P:${JSON.stringify({ run: i, id: s.id, r: r.results[j] && { fits: r.results[j].fits, mistakes: r.results[j].mistakes.map((m) => ({ ...m, article: String(m.article || "").slice(0, 120) })) } })}`));
        console.log(`U:${JSON.stringify({ run: i, part: k, ms: Date.now() - t0, usage: r.usage })}`);
      }
    } catch (e) {
      console.log(`run ${i} part ${k}: ${String(e.message).slice(0, 300)}`);
    }
  }
});
// (jobs of the same model one after the other, different models at the same time)
const byModel = Map.groupBy(plan.map((p, i) => i), (i) => plan[i].model);
await Promise.all([...byModel.values()].map(async (list) => { for (const i of list) if (!plan[i].model.startsWith("/")) await jobs[i](); }));
console.log(`tries used: ${tries}`);
process.exit(0);
