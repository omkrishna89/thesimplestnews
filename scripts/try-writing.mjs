// TEMPORARY, removed before this branch is merged: the real Gemini writes a few real stories with the new
// instructions, so their quality can be judged. It saves and publishes nothing. The result contains the articles' text
// (to check every fact against it), so it is printed encrypted: only the person who runs the test can read it.
import crypto from "node:crypto";
import fs from "node:fs";
import zlib from "node:zlib";
import { readArticle } from "./lib/article.mjs";
import { CF_WRITER, workerAI } from "./lib/worker-ai.mjs";
import { clip, config, pool, sleep, TZ } from "./lib/util.mjs";

const PUB = fs.readFileSync(new URL("./try.pub", import.meta.url), "utf8");
const sets = JSON.parse(fs.readFileSync(new URL("./try-stories.json", import.meta.url), "utf8"));
const plan = JSON.parse(fs.readFileSync(new URL("./try-plan.json", import.meta.url), "utf8"));
const STATE_NAMES = config("places.json").states;
const SLUGS = new Set(config("groups.json").list.map((g) => g.slug));
const istTime = (t) => {
  const f = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...o }).format(new Date(t));
  return `${f({ weekday: "long" })} ${f({ day: "numeric", month: "long", year: "numeric" })}, ${f({ hour: "numeric", minute: "2-digit", hour12: true })}`;
};

const answers = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opt) => {
  const t0 = Date.now();
  const r = await realFetch(url, opt);
  if (/generativelanguage/.test(String(url))) answers.push({ status: r.status, text: await r.clone().text(), ms: Date.now() - t0 });
  return r;
};

const stories = {};
await pool([...new Set(plan.map((p) => p.set))].flatMap((k) => sets[k]), 8, async (s) => {
  if (stories[s.id]) return;
  stories[s.id] = s;
  const art = await readArticle(s.u).catch((e) => ({ ok: false, reason: e.message }));
  Object.assign(s, { read: art.ok ? "yes" : art.reason, text: art.ok ? art.text : [s.t, s.x].filter(Boolean).join(". ") });
});
const input = (max) => (s) => ({
  sourceName: s.pub.en,
  stateHint: s.st ? STATE_NAMES[s.st]?.en : "",
  districtHint: s.d || "",
  tehsilHint: s.th || "",
  publishedIST: istTime(s.p),
  published: s.p,
  title: s.t,
  text: clip(s.text, max),
  always: (s.gh || []).some((g) => SLUGS.has(g)),
});

const runs = [];
for (const [i, p] of plan.entries()) {
  const batch = sets[p.set].slice(p.from || 0, p.to || 99);
  if (p.model) process.env.GEMINI_MODEL = p.model;
  process.env.GEMINI_THINK = p.think || "";
  const { summarize, writePrompt, readWrite, requestShapes } = await import(`./lib/${p.lib || "gemini"}.mjs?run=${i}`);
  if (p.model) requestShapes.set({ [`stories:${p.model}`]: p.think ? 0 : 1 });
  const run = { ...p, ids: batch.map((s) => s.id) };
  for (let attempt = 1; attempt <= (p.attempts || 3); attempt++) {
    const t0 = Date.now();
    answers.length = 0;
    try {
      if (p.cloudflare) {
        const out = await workerAI(writePrompt(batch.map(input(3000))), 2000 * batch.length + 500, { models: [CF_WRITER], timeoutMs: 80000 });
        Object.assign(run, { model: out.model, usage: out.usage, raw: out.text, results: readWrite(out.text, batch.map(input(3000))) });
      } else {
        const out = await summarize(batch.map(input(6000)));
        Object.assign(run, { model: out.model, variant: out.variant, usage: out.usage, raw: answers.at(-1)?.text, results: out.results });
      }
      delete run.error;
    } catch (e) {
      run.error = String(e.message).slice(0, 300);
    }
    run.ms = Date.now() - t0;
    run.tries = (run.tries || 0) + Math.max(1, answers.length);
    if (!run.error) break;
    if (attempt < (p.attempts || 3)) await sleep(60000);
  }
  runs.push(run);
  console.log(`set ${p.set} · ${run.model || p.model} · ${run.error ? `FAILED: ${run.error}` : `${run.results.filter((r) => r && !r.other).length} written, ${run.results.filter((r) => r?.other).length} other, ${run.results.filter((r) => !r).length} missing of ${batch.length}`} · ${(run.ms / 1000).toFixed(1)} s · ${run.tries} tries · ${JSON.stringify(run.usage || {})}`);
}

const key = crypto.randomBytes(32);
const iv = crypto.randomBytes(12);
const c = crypto.createCipheriv("aes-256-gcm", key, iv);
const body = Buffer.concat([c.update(zlib.gzipSync(JSON.stringify({ at: Date.now(), runs, stories }))), c.final()]);
const pack = { k: crypto.publicEncrypt({ key: PUB, oaepHash: "sha256" }, key).toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), b: body.toString("base64") };
console.log("RESULT-BEGIN");
for (const part of JSON.stringify(pack).match(/.{1,4000}/g)) console.log(`R:${part}`);
console.log("RESULT-END");
