// Fixes for wrong stories, from config/corrections.json: remove a story, or show a correction note at its top.
// A story is named by its address (https://thesimplestnews.com/story/96665c1da439/, an older one: …/old/?s=96665c1da439)
// or just its id.
import fs from "node:fs";
import path from "node:path";
import { ROOT, log } from "./util.mjs";

export const storyId = (x) => (/(?:^|\/story\/|\/old\/\?s=)([A-Za-z0-9_-]{3,40})\/?$/.exec(String(x ?? "").trim()) || [])[1] || "";

// A story also has the addresses of the stories that have become a part of it (aka: scripts/lib/join.mjs)
const idsOf = (s) => [s.id, ...(s.aka || [])];
export const isRemoved = (s, remove) => idsOf(s).some((id) => remove.has(id));
export const noteOf = (s, notes) => idsOf(s).map((id) => notes.get(id)).find(Boolean);

export function readCorrections(cfg) {
  const remove = new Set();
  const notes = new Map();
  for (const c of Array.isArray(cfg?.list) ? cfg.list : []) {
    const id = storyId(c?.story);
    if (!id) continue;
    if (c.remove === true) remove.add(id);
    else if (c.note_en || c.note_hi) {
      const en = String(c.note_en || c.note_hi).trim().slice(0, 500);
      const hi = String(c.note_hi || c.note_en).trim().slice(0, 500);
      notes.set(id, { en, hi, date: String(c.date ?? "").trim().slice(0, 40) });
    }
  }
  return { remove, notes };
}

// The corrections of the file. A mistake in it must not stop the site.
export function loadCorrections() {
  const file = process.env.CORRECTIONS_FILE || path.join(ROOT, "config", "corrections.json");
  if (!fs.existsSync(file)) return readCorrections(null);
  try {
    return readCorrections(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch (e) {
    log("build", `config/corrections.json has a mistake, so no corrections are used: ${e.message}`);
    return readCorrections(null);
  }
}
