// TEMPORARY, removed before this branch is merged: Cloudflare's free AI writes a few texts of the website again (texts
// with letters of the wrong language), so that the result can be judged. It saves and publishes nothing.
import fs from "node:fs";
import { lettersPrompt, readLetters } from "./lib/letters.mjs";
import { CF_WRITER, neuronsOf, workerAI } from "./lib/worker-ai.mjs";
const all = JSON.parse(fs.readFileSync(new URL("./try-letters.json", import.meta.url), "utf8"));
for (let i = 0; i < all.length; i += 40) {
  const part = all.slice(i, i + 40);
  const prompt = lettersPrompt(part);
  const t0 = Date.now();
  try {
    const out = await workerAI(prompt, 80 * part.length + 300, { models: [CF_WRITER], timeoutMs: 80000 });
    const got = readLetters(out.text, part);
    console.log(`REQUEST ${i / 40 + 1}: ${out.model}, ${((Date.now() - t0) / 1000).toFixed(1)} s, ${JSON.stringify(out.usage)}, ${neuronsOf(out, prompt).toFixed(1)} neurons, ${got.filter(Boolean).length} of ${part.length} good`);
    const lines = out.text.split("\n");
    part.forEach((x, j) => console.log(`T:${JSON.stringify([x.lang, x.kind, x.text, x.twin, got[j], got[j] ? "" : lines.find((l) => l.trim().startsWith(`${j + 1}.`)) || "(no line)"])}`));
  } catch (e) {
    console.log(`REQUEST ${i / 40 + 1} FAILED after ${Date.now() - t0} ms: ${e.message}`);
  }
}
