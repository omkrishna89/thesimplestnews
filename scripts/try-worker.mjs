// TEMPORARY, removed before this branch is merged: Cloudflare's free AI writes a few real stories with the Worker's
// present instructions and with the new ones. It saves and publishes nothing, and asks no Gemini. The result contains
// the articles' text, so it is printed encrypted: only the person who runs the test can read it.
import crypto from "node:crypto";
import fs from "node:fs";
import zlib from "node:zlib";
import { readArticle } from "./lib/article.mjs";
import { CF_WRITER, workerAI } from "./lib/worker-ai.mjs";
import { clip, sleep } from "./lib/util.mjs";

const here = (f) => new URL(f, import.meta.url);
const plan = JSON.parse(fs.readFileSync(here("./try-plan-worker.json"), "utf8"));
const versions = {};
for (const [name, file] of Object.entries(plan.versions)) {
  const copy = here(`./try-${name}.mjs`);
  fs.writeFileSync(copy, `${fs.readFileSync(here(file), "utf8")}\nexport { storyPrompt2, readStory2 };\n`);
  versions[name] = await import(copy);
}
const runs = [];
for (const s of plan.stories) {
  const art = await readArticle(s.u).catch((e) => ({ ok: false, reason: e.message }));
  const text = clip(art.ok ? art.text : s.x || s.t, 6000);
  for (const [name, w] of Object.entries(versions)) {
    const run = { id: s.id, l: s.l, t: s.t, read: art.ok ? "yes" : art.reason, version: name, text };
    const t0 = Date.now();
    try {
      const out = await workerAI(w.storyPrompt2(s.l, s.t, text, s.p), 2800, { models: [CF_WRITER], timeoutMs: 80000 });
      Object.assign(run, { model: out.model, usage: out.usage, raw: out.text, story: w.readStory2(out.text, s.l, s.p, text.length < 350 ? 3 : 4) });
    } catch (e) {
      run.error = String(e.message).slice(0, 300);
    }
    run.ms = Date.now() - t0;
    runs.push(run);
    console.log(s.id, s.l, name, run.error || `${run.story?.p?.length ?? "-"} sentences`, `${run.ms} ms`, run.usage?.neurons ?? "");
    await sleep(500);
  }
}
const key = crypto.randomBytes(32);
const iv = crypto.randomBytes(12);
const c = crypto.createCipheriv("aes-256-gcm", key, iv);
const body = Buffer.concat([c.update(zlib.gzipSync(JSON.stringify({ at: Date.now(), runs, stories: {} }))), c.final()]);
const pack = { k: crypto.publicEncrypt({ key: fs.readFileSync(here("./try.pub"), "utf8"), oaepHash: "sha256" }, key).toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), b: body.toString("base64") };
console.log("RESULT-BEGIN");
for (const part of JSON.stringify(pack).match(/.{1,4000}/g)) console.log(`R:${part}`);
console.log("RESULT-END");
