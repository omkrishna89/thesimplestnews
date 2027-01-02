// Puts the older days on the website (folder /old/), the newest first: as many as config/site.json asks for (oldDays)
// and as fit (maxSiteMB; GitHub allows 1 GB). Called at the end of scripts/build.mjs.
// The finished files of a day are kept in .cache/old for the next run and used again while nothing they are made of has
// changed. The folder may be missing at any time: then they are made again.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { sharedFiles } from "./old-files.mjs";
import { daysOf, fetchDays, localDays, readDay, readList } from "./old-store.mjs";
import { ROOT, hash, log } from "./util.mjs";

const CACHE = path.resolve(ROOT, process.env.OLD_CACHE || ".cache/old");
const inCache = (name) => path.join(CACHE, name);
const PART = "part.json.gz"; // not for the website: what the files of words and ids are made of
const SIZES = "sizes.json"; // how big the folders are; also of days that did not fit: these are not fetched again and again

// Everything that decides how the files look: the code of the build, the settings it uses, and the editor's corrections
function codeOf(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, f] of fs.readFileSync(file, "utf8").matchAll(/from "(\.[^"]+)"/g)) codeOf(path.resolve(path.dirname(file), f), seen);
  return seen;
}
const TOWNS = path.join(ROOT, "src/assets/geo/names"); // (state-up.json …: places.mjs takes the names of towns from them)
export const usedFiles = () => [...codeOf(path.join(ROOT, "scripts/build.mjs")), ...["groups", "places", "countries", "stocks"].map((f) => path.join(ROOT, "config", `${f}.json`)), ...fs.readdirSync(TOWNS).filter((f) => f.startsWith("state-")).sort().map((f) => path.join(TOWNS, f))];
function versionOf(fix) {
  return hash([JSON.stringify([[...fix.remove].sort(), ...[fix.notes, fix.changes, fix.again].map((list) => [...list])]), ...usedFiles().map((f) => fs.readFileSync(f, "utf8"))].join("\n"), 8);
}
const sizeOf = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).reduce((n, e) => n + (e.isFile() ? fs.statSync(path.join(e.parentPath || e.path, e.name)).size : 0), 0);
const sizesOf = () => {
  try {
    return JSON.parse(fs.readFileSync(inCache(SIZES), "utf8"));
  } catch {
    return {}; // no cache, or a broken one: everything is made again
  }
};
// Is a folder there with all its files? (GitHub may stop in the middle of unpacking its cache, and says nothing then)
const isWhole = (name, sizes) => fs.existsSync(inCache(name)) && sizeOf(inCache(name)) === sizes[name];
// A folder of files, complete or not there at all. Returns its size.
function writeAll(name, files) {
  const tmp = inCache(`${name}.tmp`);
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const [f, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
    fs.writeFileSync(path.join(tmp, f), data);
  }
  fs.rmSync(inCache(name), { recursive: true, force: true });
  fs.renameSync(tmp, inCache(name));
  return sizeOf(inCache(name));
}

// stories: the news database's (for "which days"); make(day): the files of a saved day (dayFiles in old-files.mjs);
// fix: the editor's corrections; room: how many bytes the older days may take
// Returns the days that are on the website now: ["2026-12-18", "2026-12-17", …]
export function addOldDays({ out, stories, make, fix, room }) {
  const t0 = Date.now();
  const version = versionOf(fix);
  fs.mkdirSync(CACHE, { recursive: true });
  const cached = () => fs.readdirSync(CACHE).filter((f) => /^\d{4}-\d\d-\d\d-\w+$/.test(f) && f.endsWith(version));
  // the days in the branch, and those that are here (saved in this run, or the push failed)
  const list = readList();
  const days = new Map([...Object.entries(list?.days || {}), ...localDays()].map(([d, id]) => [d, `${d}-${id.slice(0, 10)}${version}`]));
  if (!list) for (const name of cached()) if (!days.has(name.slice(0, 10))) days.set(name.slice(0, 10), name); // GitHub did not answer: as in the last run
  const { first, oldest } = daysOf(stories);
  const names = [...days].filter(([d]) => d < first && d >= oldest).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const sizes = sizesOf();
  let n = 0;
  const fit = names.filter(([, name]) => (n += sizes[name] || 0) <= room);
  const missing = fit.filter(([, name]) => !isWhole(name, sizes)).map(([d]) => d);
  try {
    fetchDays(missing);
  } catch (e) {
    log(`[old] could not fetch ${missing.length} saved days, so this run leaves them out: ${e.message}`);
  }

  // one day after the other, as long as there is room
  const used = [];
  let bytes = 0;
  let made = 0;
  let left = names.length - fit.length; // days that there is no room for
  for (const [i, [day, name]] of fit.entries()) {
    if (missing.includes(day)) {
      try {
        const { files, part } = make(readDay(day, fix));
        // (its size: with the day's part of the words and ids, which is about as big as they are)
        sizes[name] = writeAll(name, { ...files, [PART]: zlib.gzipSync(JSON.stringify(part)) });
        made++;
      } catch (e) {
        log(`[old] ${day} is left out: ${e.message}`); // (its file could not be fetched, or something in it is odd)
        continue;
      }
    }
    if (bytes + sizes[name] > room) {
      left += fit.length - i;
      break;
    }
    bytes += sizes[name];
    used.push([day, name]);
  }
  if (left) log(`[old] ${left} saved days are not on the website: it would get too big (maxSiteMB in config/site.json)`);
  const withNews = used.filter(([, name]) => fs.existsSync(path.join(inCache(name), "hi0.gz")));

  // the words and ids of all of them together
  const v = hash(withNews.map(([, name]) => name).join(), 8);
  const shared = `all-${v}`;
  const isThere = !withNews.length || isWhole(shared, sizes);
  if (!isThere) {
    const part = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(inCache(name), PART))));
    sizes[shared] = writeAll(shared, sharedFiles(withNews.map(([day, name]) => [day, part(name)]), v));
  }
  const known = [shared, ...names.map(([, name]) => name)].filter((name) => sizes[name]);
  fs.writeFileSync(inCache(SIZES), JSON.stringify(Object.fromEntries(known.map((name) => [name, sizes[name]]))));
  if (!withNews.length) return [];

  const to = path.join(out, "old");
  for (const [day, name] of withNews) fs.cpSync(inCache(name), path.join(to, day), { recursive: true, filter: (f) => !f.endsWith(PART) });
  fs.cpSync(inCache(shared), to, { recursive: true });

  // the next run needs only these; the workflow keeps the folder when there is something new (.github/workflows/update.yml)
  if (list) {
    const keep = new Set([shared, SIZES, ...used.map(([, name]) => name)]);
    for (const f of fs.readdirSync(CACHE)) if (!keep.has(f)) fs.rmSync(inCache(f), { recursive: true, force: true });
    if ((made || !isThere) && process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "old=new\n");
  }
  const count = fs.readdirSync(to, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length;
  const total = sizeOf(to);
  log(`[old] ${withNews.length} older days on the website (${withNews.at(-1)[0]} to ${withNews[0][0]}): ${(total / 1e6).toFixed(1)} MB in ${count} files · ${made} days made now · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return withNews.map(([d]) => d);
}
