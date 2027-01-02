// The store of older days: the branch "old" of this repository. When a day leaves the last 7 days, the robot saves its
// written stories there once, as <day>.json.gz. The branch has only one commit, which is replaced each time (as in the
// "data" branch), so the repository doesn't grow without end; only the new files are sent.
//
// A day must never get lost:
//  - the news database forgets a day only when the robot has seen its file in the branch, at the start of a later run;
//  - when GitHub doesn't answer, nothing is saved and nothing is forgotten: the next run does it;
//  - a save is refused when the branch was changed meanwhile, or when a day would be missing after it;
//  - when somebody deletes the branch, the next run puts it back.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { DATA_DIR } from "./db.mjs";
import { changeTexts, isAgain, isRemoved, readCorrections } from "./corrections.mjs";
import * as places from "./places.mjs";
import { repairTexts, TEXT_CHECK } from "./repair.mjs";
import { brokenStories, HINDI_CHECK, knownWords } from "./spelling.mjs";
import { ROOT, config, hash, istDay, log, sleep } from "./util.mjs";

export const OLD_DIR = path.resolve(ROOT, process.env.OLD_DIR || ".old"); // this run's copy: list.json, and the files it needs
const REPO = process.env.OLD_REPO || ROOT; // (the tests use a repository of their own)
const BRANCH = "refs/heads/old";
const TIP = "refs/old/tip";
const ABOUT = `# Older news

Every file here is one day of news of the website that is more than 7 days old. The robot saves and reads them
(\`scripts/lib/old-store.mjs\` in the main branch). **Please don't delete this branch: the old days are only here.**
`;
const DAY_FILE = /^\d{4}-\d\d-\d\d\.json\.gz$/;
const fileOf = (day) => path.join(OLD_DIR, `${day}.json.gz`);
const listFile = path.join(OLD_DIR, "list.json");
const lastFile = path.join(DATA_DIR, "old.txt"); // the branch's last commit; it is saved with the news database

function git(args, { input, encoding = "utf8" } = {}) {
  const r = spawnSync("git", args, { cwd: REPO, input, encoding, timeout: 5 * 60e3, maxBuffer: 1e9 });
  return { code: r.status ?? 1, out: encoding === "utf8" ? String(r.stdout || "").trim() : r.stdout, err: String(r.stderr || r.error || "").trim() };
}
function must(args, opt) {
  const r = git(args, opt);
  if (r.code) throw new Error(`git ${args.find((a) => !/^-|=/.test(a))}: ${(r.err.match(/^.*(?:rejected|fatal|error).*$/m) || [r.err])[0].trim()}`);
  return r.out;
}

// ---------- which days ----------
export const shiftDay = (day, n) => istDay(Date.parse(`${day}T12:00:00+05:30`) + n * 86400e3);
// first: the first of the newest 7 days (keepDays), counted from the newest story. They have pages of their own and stay
// in the news database. oldest: the first day the website still shows (oldDays in all).
export function daysOf(stories, { keepDays = 7, oldDays = 90 } = config("site.json")) {
  const newest = istDay(Math.min(Date.now(), stories.reduce((t, s) => Math.max(t, s.p), 0)));
  return { first: shiftDay(newest, 1 - keepDays), oldest: shiftDay(newest, 1 - Math.max(oldDays, keepDays)) };
}
// The list of the branch from the start of this run: { sha, days: { "2026-12-18": its file's number in git }, fix },
// or null when GitHub did not answer
export function readList() {
  try {
    return JSON.parse(fs.readFileSync(listFile, "utf8"));
  } catch {
    return null;
  }
}
// Takes the days out of the news database that have left the 7 newest AND are in the branch. Returns these days.
export function forgetDays(db, limits) {
  const list = readList();
  const { first, oldest } = daysOf(db.stories, limits);
  const gone = new Set([...new Set(db.stories.map((s) => istDay(s.p)))].filter((d) => d < first && (d < oldest || list?.days[d])));
  if (!gone.size) return [];
  const saved = new Set(); // the written stories among them: they are older news now
  const ids = new Set();
  db.stories = db.stories.filter((s) => {
    const keep = !gone.has(istDay(s.p));
    if (keep) ids.add(s.id);
    else if (s.s === "ok") saved.add(s.id);
    return keep;
  });
  // the same news from another website: its story is among the older days now, or it takes that story's place
  for (const s of db.stories) {
    if (s.s !== "dup" || !s.dup || ids.has(s.dup)) continue;
    if (saved.has(s.dup)) s.dup = "";
    else s.s = s.a ? "ok" : "new";
  }
  return [...gone].sort();
}

// The list of the saved days in a commit on GitHub, without the files. null: GitHub did not give it
function listOf(commit) {
  if (git(["fetch", "-q", "--depth=1", "--no-tags", "--filter=blob:none", "origin", `+${commit}:${TIP}`]).code) return null;
  const files = must(["ls-tree", TIP]).split("\n").map((l) => /^\d+ blob (\w+)\t(\d{4}-\d\d-\d\d)\.json\.gz$/.exec(l)).filter(Boolean);
  return { sha: must(["rev-parse", TIP]), days: Object.fromEntries(files.map(([, id, day]) => [day, id])), fix: /^fix: (\w+)$/m.exec(must(["log", "-1", "--format=%B", TIP]))?.[1] || "" };
}
// GitHub says that there is no such branch: this is the first run ever, or somebody has deleted it. GitHub still has the
// last commit of a deleted branch for some time, so the branch is put back.
function noBranch() {
  const begin = { sha: "", days: {}, fix: "" };
  const last = fs.existsSync(lastFile) && fs.readFileSync(lastFile, "utf8").trim();
  if (!last) return begin;
  const asked = git(["fetch", "-q", "--no-tags", "--filter=blob:none", "origin", last]); // (not with a depth: such a commit can't be pushed)
  if (/not our ref|unadvertised object/.test(asked.err)) {
    log('[old] the branch "old" was deleted, and GitHub does not have its days any more: a new one begins');
    return begin;
  }
  if (asked.code || git(["push", "-q", "origin", `${last}:${BRANCH}`]).code) return null;
  log('[old] somebody has deleted the branch "old": it is back now');
  return listOf(BRANCH);
}
// Asks GitHub which days are saved
export async function look({ wait = 5000 } = {}) {
  for (const dir of [OLD_DIR, DATA_DIR]) fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(OLD_DIR)) if (f === "list.json" || DAY_FILE.test(f)) fs.rmSync(path.join(OLD_DIR, f));
  for (let i = 1; i <= 3; i++) {
    const asked = git(["ls-remote", "--exit-code", "--heads", "origin", BRANCH]);
    const list = asked.code === 2 ? noBranch() : asked.code ? null : listOf(BRANCH);
    if (list) {
      fs.writeFileSync(listFile, JSON.stringify(list));
      if (list.sha) fs.writeFileSync(lastFile, list.sha);
      const days = Object.keys(list.days);
      log(`[old] ${days.length} older days are saved${days.length ? ` (${days[0]} to ${days.at(-1)})` : ""}`);
      return list;
    }
    if (i < 3) await sleep(wait * i);
  }
  log("[old] GitHub did not say which older days are saved: in this run no day is saved and none is forgotten");
  return null;
}

// Fetches the files of some days into .old/, all at once
export function fetchDays(days) {
  const list = readList();
  const need = days.filter((d) => list?.days[d] && !fs.existsSync(fileOf(d)));
  if (!need.length) return;
  must(["-c", "fetch.negotiationAlgorithm=noop", "fetch", "-q", "--no-tags", "--no-write-fetch-head", "--filter=blob:none", "origin", "--stdin"], { input: need.map((d) => `${list.days[d]}\n`).join("") });
  for (const d of need) fs.writeFileSync(fileOf(d), must(["cat-file", "blob", list.days[d]], { encoding: "buffer" }));
}
// The days that are here as files: Map(day -> the file's number in git)
export function localDays() {
  const names = fs.existsSync(OLD_DIR) ? fs.readdirSync(OLD_DIR).filter((f) => DAY_FILE.test(f)) : [];
  return new Map(names.map((f) => f.slice(0, 10)).map((d) => [d, must(["hash-object", fileOf(d)])]));
}

// ---------- one day ----------
// Kept of a story: all that a reader sees, and what the robot needs to put its place right later
const KEEP = ["id", "u", "pub", "img", "p", "lv", "st", "d", "th", "loc", "sc", "also", "fill", "aka", "bad"];
const KEEP_AI = ["hi", "en", "g", "imp", "scope", "place", "at"];
const only = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
function packDay(db, day) {
  const stories = db.stories.filter((s) => s.s === "ok" && s.a && istDay(s.p) === day).map((s) => ({ ...only(s, KEEP), a: only(s.a, KEEP_AI) }));
  const names = {}; // the Hindi names of their places that were learned from other stories
  for (const { loc = {} } of stories) {
    const d = `${loc.s}/${loc.d}`;
    for (const k of [d, `${d}/${loc.t}`, `${d}/${loc.l}`]) if (db.names?.[k]) names[k] = db.names[k];
  }
  return { v: 1, day, stories, names, ...(db.hindiCheck ? { hindi: db.hindiCheck } : {}), ...(db.textCheck ? { texts: db.textCheck } : {}) };
}
function writeDay(day) {
  fs.mkdirSync(OLD_DIR, { recursive: true });
  fs.writeFileSync(`${fileOf(day.day)}.tmp`, zlib.gzipSync(JSON.stringify(day), { level: 9 }));
  fs.renameSync(`${fileOf(day.day)}.tmp`, fileOf(day.day));
}
// The corrections that came later (fix: loadCorrections()): stories the editor removed are gone, and so are those that should
// be written again but were not (an old article can't be read again), wrong words are changed, and the districts get today's
// spelling. A day that was saved before the robot made the repairs of scripts/lib/repair.mjs gets them once ("texts" in its file)
const NONE = readCorrections(null);
function corrected(day, fix = NONE) {
  day.stories = day.stories.filter((s) => !isRemoved(s, fix.remove) && !isAgain(s, fix.again));
  for (const s of day.stories) changeTexts(s, fix.changes);
  if (day.texts !== TEXT_CHECK) for (const s of day.stories) repairTexts(s);
  day.texts = TEXT_CHECK;
  places.repairPlaces?.(day);
  return day;
}
const textOf = (day) => zlib.gunzipSync(fs.readFileSync(fileOf(day))).toString();
export const readDay = (day, fix) => corrected(JSON.parse(textOf(day)), fix);

// ---------- saving ----------
// A day that was saved before the robot noticed broken Hindi (scripts/lib/spelling.mjs) is looked through once: "hindi" in
// its file says so. The stories whose Hindi nobody can read get the mark "bad": the website shows only their English text.
// (They can't be written again: the article is not saved with them.) wordsKnown(): all words of the last 7 days
function hideBroken(day, wordsKnown) {
  if (day.hindi === HINDI_CHECK || !wordsKnown().enough) return;
  const broken = brokenStories(day.stories, wordsKnown());
  const tooMany = broken.length > Math.max(24, day.stories.length / 20); // (so many can't be true)
  if (broken.length) log(`[old] ${day.day}: ${broken.length} of ${day.stories.length} stories ${tooMany ? "seem to have broken Hindi: too many to be true, so nothing is changed" : "have broken Hindi: only their English text is shown now"}`);
  if (!tooMany) for (const s of broken) s.bad = 1;
  day.hindi = HINDI_CHECK;
}
// Puts today's corrections into the days that are saved already. Returns the days that changed.
function correctSaved(days, fix, wordsKnown) {
  fetchDays(days);
  return days.filter((d) => {
    try {
      const before = textOf(d);
      const after = corrected(JSON.parse(before), fix);
      hideBroken(after, wordsKnown);
      if (JSON.stringify(after) === before) return false;
      writeDay(after);
      return true;
    } catch (e) {
      log(`[old] the saved file of ${d} is broken, so it stays as it is: ${e.message}`);
      return false;
    }
  });
}
// Saves the days that have left the last 7 and are not in the branch yet, and the corrections in the older ones.
// { remove, changes, again }: loadCorrections()
export function save(db, { limits, ...given } = {}) {
  const corrections = { ...NONE, ...given };
  const list = readList();
  const { first, oldest } = daysOf(db.stories, limits);
  const left = [...new Set(db.stories.map((s) => istDay(s.p)))].filter((d) => d < first && d >= oldest && !list?.days[d]).sort();
  let words;
  const wordsKnown = () => (words ||= knownWords(db.stories));
  for (const d of left) {
    const day = corrected(packDay(db, d), corrections);
    hideBroken(day, wordsKnown); // (only when this run's update.mjs did not finish: else it has done that already)
    writeDay(day); // (the website shows them even when the push fails)
  }
  if (!list) {
    if (left.length) log(`[old] not saved, the next run tries again: ${left.join(", ")}`);
    return;
  }
  const kept = Object.keys(list.days).filter((d) => d >= oldest);
  const dropped = Object.keys(list.days).filter((d) => d < oldest); // on purpose: too old even for the older days

  // the state of the corrections; when it is new, all saved days are read once
  const rules = ["config/places.json", "scripts/lib/places.mjs"].map((f) => fs.readFileSync(path.join(ROOT, f), "utf8"));
  const { remove, changes, again } = corrections;
  const lists = changes.size || again.size ? [JSON.stringify([[...changes], [...again]])] : [];
  let fix = hash([...remove].sort().concat(rules, `hindi ${HINDI_CHECK}`, `texts ${TEXT_CHECK}`, lists).join("\n"), 16);
  let better = [];
  if (kept.length && list.fix !== fix) {
    try {
      better = correctSaved(kept, corrections, wordsKnown);
    } catch (e) {
      log(`[old] the corrections wait for the next run: ${e.message}`);
      fix = list.fix;
    }
  }
  if (!left.length && !dropped.length && (list.fix === fix || !kept.length)) return;

  const days = Object.fromEntries(kept.map((d) => [d, list.days[d]]));
  for (const d of [...left, ...better]) days[d] = must(["hash-object", "-w", fileOf(d)]);
  push(list, days, dropped, fix);
  log(`[old] ${left.length} days saved${left.length ? ` (${left.join(", ")})` : ""}, ${better.length} corrected, ${dropped.length} forgotten; ${Object.keys(days).length} older days are saved now`);
}
// Replaces the branch's commit by one with these days: { "2026-12-18": the file's number in git }
export function push(list, days, dropped, fix) {
  const lost = Object.keys(list.days).filter((d) => !days[d] && !dropped.includes(d));
  if (lost.length || !Object.keys(days).length) throw new Error(`not saved: ${lost.join(", ") || "all days"} would be missing`);
  const names = Object.keys(days).sort();
  const about = must(["hash-object", "-w", "--stdin"], { input: ABOUT });
  // (--missing: the files that stay are only on GitHub, not here)
  const tree = must(["mktree", "--missing"], { input: [...names.map((d) => `100644 blob ${days[d]}\t${d}.json.gz\n`), `100644 blob ${about}\tREADME.md\n`].join("") });
  const bot = ["-c", "user.name=The Simplest News bot", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com"];
  const commit = must([...bot, "commit-tree", tree, "-m", `Older days: ${names[0]} to ${names.at(-1)}`, "-m", `fix: ${fix}`]);
  // GitHub refuses this when the branch is not the one from the start of this run any more
  must(["push", "-q", `--force-with-lease=${BRANCH}:${list.sha}`, "origin", `${commit}:${BRANCH}`]);
  fs.writeFileSync(listFile, JSON.stringify({ sha: commit, days, fix }));
}
