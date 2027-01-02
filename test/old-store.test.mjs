// The store of older days (scripts/lib/old-store.mjs): a day must never get lost. A repository on this computer plays
// GitHub. The same for the older days on the website (scripts/lib/old-site.mjs).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { after, test } from "node:test";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsn-old-"));
const REPO = path.join(tmp, "repo");
Object.assign(process.env, { OLD_REPO: REPO, OLD_DIR: path.join(tmp, "old"), OLD_CACHE: path.join(tmp, "cache"), DATA_DIR: path.join(tmp, "data"), GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: "1", GITHUB_OUTPUT: "" });
const { fetchDays, forgetDays, localDays, look, push, readDay, readList, save, shiftDay } = await import("../scripts/lib/old-store.mjs");
const { addOldDays } = await import("../scripts/lib/old-site.mjs");
const { dayFiles } = await import("../scripts/lib/old-files.mjs");
const { loadDB } = await import("../scripts/lib/db.mjs");
const { readCorrections } = await import("../scripts/lib/corrections.mjs");
const { ROOT, hash } = await import("../scripts/lib/util.mjs");
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const git = (dir, ...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
let hub = "";
const origin = (url) => git(REPO, "remote", "set-url", "origin", url);
// a new, empty "GitHub"
function github() {
  hub = fs.mkdtempSync(path.join(tmp, "hub-"));
  git(hub, "init", "-q", "--bare");
  for (const k of ["allowFilter", "allowAnySHA1InWant"]) git(hub, "config", `uploadpack.${k}`, "true"); // (as on GitHub)
  for (const dir of [process.env.OLD_CACHE, process.env.DATA_DIR]) fs.rmSync(dir, { recursive: true, force: true });
}
// The start of a run of the robot: a new copy of the repository, which has nothing of the branch "old"
async function run({ silent = false } = {}) {
  fs.rmSync(REPO, { recursive: true, force: true });
  fs.rmSync(process.env.OLD_DIR, { recursive: true, force: true });
  fs.mkdirSync(REPO);
  git(REPO, "init", "-q");
  git(REPO, "remote", "add", "origin", silent ? path.join(tmp, "nowhere") : hub);
  return look({ wait: 1 });
}
const branch = () => git(hub, "rev-parse", "refs/heads/old");
const saved = () => git(hub, "ls-tree", "--name-only", "refs/heads/old").split("\n").filter((f) => f !== "README.md").map((f) => f.slice(0, 10));
const dayOn = (day) => JSON.parse(zlib.gunzipSync(execFileSync("git", ["cat-file", "blob", `refs/heads/old:${day}.json.gz`], { cwd: hub })));
const idsOn = (day) => dayOn(day).stories.map((s) => s.id);

const TODAY = "2026-03-20"; // 7 newest days: 14 to 20 March
const answers = (w) => Array.from({ length: 15 }, (_, i) => `${w} ${i}`);
const story = (id, day, more = {}) => {
  const p = Date.parse(`${day}T10:00:00+05:30`);
  return {
    id, u: `https://news.example/${id}`, src: "feed", pub: { en: "Amar Ujala", hi: "अमर उजाला" }, l: "hi", t: "Feed's headline", x: "Feed's text", img: "https://news.example/1.jpg", p, f: p,
    lv: "district", st: "up", d: "barabanki", pr: 4, s: "ok", tr: 1, loc: { c: "in", s: "up", d: "barabanki" }, sc: "district", also: [{ u: "https://other.example/1", pub: { en: "Jagran", hi: "जागरण" } }],
    a: { hi: { h: `तालाब ${id}`, p: [["क्या हुआ", "**तालाब** बिका।"]], q: answers("जवाब") }, en: { h: `Pond ${id}`, p: [["What happened", "A **pond** was sold."]], q: answers("answer") }, g: ["business"], imp: 5, scope: "district", place: { local: "Zaidpur", local_hi: "जैदपुर" }, at: p, by: "x" },
    ...more,
  };
};
// news of the last n days, 2 stories a day: a20, b20, a19, b19, …
const news = (n, last = TODAY) => Array.from({ length: n }, (_, i) => shiftDay(last, -i)).flatMap((d) => ["a", "b"].map((x) => story(x + d.slice(8), d)));
const dbOf = (stories) => ({ stories, names: { "up/barabanki": "बाराबंकी", "up/lucknow": "लखनऊ" } });
const daysIn = (db) => [...new Set(db.stories.map((s) => shiftDay(new Date(s.p + 19800e3).toISOString().slice(0, 10), 0)))].sort();

test("the first run: there is no branch yet; the day that has left the 7 newest is saved, and forgotten one run later", async () => {
  github();
  assert.deepEqual((await run()).days, {}, "GitHub answers that there is no such branch");
  const db = dbOf([...news(8), story("raw", "2026-03-13", { s: "new", a: undefined }), story("twin", "2026-03-13", { s: "dup", dup: "a13" }), story("cricket", "2026-03-13", { s: "skip" })]);
  db.stories.find((s) => s.id === "b13").bad = 1;
  assert.deepEqual(forgetDays(db), [], "not saved yet: nothing is forgotten");
  save(db);
  assert.deepEqual(saved(), ["2026-03-13"]);
  assert.equal(git(hub, "rev-list", "--count", "refs/heads/old"), "1", "one commit");
  const day = dayOn("2026-03-13");
  assert.deepEqual(day.stories.map((s) => [s.id, s.bad]), [["a13", undefined], ["b13", 1]], "only stories that are written; the mark of broken Hindi stays");
  const { hi, en, g, imp, place } = db.stories.find((s) => s.id === "a13").a;
  const { a, also, img, loc, p, pub, u } = day.stories[0];
  assert.deepEqual([a.hi, a.en, a.g, a.imp, a.place], [hi, en, g, imp, place], "all points and answers in both languages, groups, place");
  assert.deepEqual([also.length, img, loc.d, p, pub.hi, u], [1, "https://news.example/1.jpg", "barabanki", db.stories.find((s) => s.id === "a13").p, "अमर उजाला", "https://news.example/a13"]);
  assert.deepEqual(day.names, { "up/barabanki": "बाराबंकी" }, "and the Hindi names of its places");
  assert.equal(daysIn(db).length, 8, "the news database still has the day in this run");

  await run();
  assert.deepEqual(forgetDays(db), ["2026-03-13"]);
  assert.deepEqual(daysIn(db)[0], "2026-03-14");
  save(db);
  assert.deepEqual(saved(), ["2026-03-13"], "and the branch keeps it");
});

test("a run that stops in the middle, two saves in one run, and days without the robot", async () => {
  github();
  await run();
  save(dbOf(news(8)));
  // the next run stops before it saves (the news database is saved before): the day after it, two days are due
  const db = dbOf(news(10, "2026-03-22"));
  await run();
  assert.deepEqual(forgetDays(db), ["2026-03-13"], "only the day that is in the branch");
  assert.equal(daysIn(db)[0], "2026-03-14", "days that are not saved stay, how old they may be");
  await run();
  save(db);
  assert.deepEqual(saved(), ["2026-03-13", "2026-03-14", "2026-03-15"], "several days at once");
  const before = branch();
  save(db);
  assert.equal(branch(), before, "saving again changes nothing");
  // two weeks without the robot: everything the database holds is saved
  const later = dbOf([...db.stories, story("new", "2026-04-05")]);
  await run();
  assert.deepEqual(forgetDays(later), ["2026-03-14", "2026-03-15"]);
  save(later);
  assert.deepEqual(saved(), Array.from({ length: 10 }, (_, i) => shiftDay("2026-03-13", i)));
  assert.equal(git(hub, "rev-list", "--count", "refs/heads/old"), "1");
});

test("GitHub does not answer: nothing is saved and nothing is forgotten, the next run does it", async () => {
  github();
  await run();
  save(dbOf(news(8)));
  const before = branch();
  const db = dbOf(news(9, "2026-03-21"));
  assert.equal(await run({ silent: true }), null);
  assert.equal(readList(), null);
  assert.deepEqual(forgetDays(db), []);
  save(db);
  assert.equal(branch(), before);
  assert.deepEqual([...localDays().keys()], ["2026-03-13", "2026-03-14"], "the website of this run shows them");
  // GitHub is back only after the list was asked for: the same
  origin(hub);
  save(db);
  assert.equal(branch(), before, "without the list nothing is overwritten");
  await run();
  save(db);
  assert.deepEqual(saved(), ["2026-03-13", "2026-03-14"]);
});

test("a save is refused when the branch has changed meanwhile, or when a day would be missing after it", async () => {
  github();
  await run();
  save(dbOf(news(8)));
  await run();
  // another run was faster
  const other = git(hub, "-c", "user.name=x", "-c", "user.email=x@example.invalid", "commit-tree", "-m", "other", "refs/heads/old^{tree}");
  git(hub, "update-ref", "refs/heads/old", other);
  const db = dbOf(news(9, "2026-03-21"));
  assert.throws(() => save(db), /rejected/);
  assert.equal(branch(), other, "the branch is as it was");
  assert.deepEqual(forgetDays(db), ["2026-03-13"], "the new day stays in the news database");

  const list = await run();
  assert.throws(() => push(list, {}, [], "x"), /would be missing/);
  assert.throws(() => push(list, { "2026-03-14": list.days["2026-03-13"] }, [], "x"), /2026-03-13 would be missing/);
  assert.equal(branch(), other);
  save(db);
  assert.deepEqual(saved(), ["2026-03-13", "2026-03-14"], "the next run saves it");
});

test("only days that are too old even for the older days are dropped", async () => {
  github();
  const limits = { keepDays: 7, oldDays: 10 };
  await run();
  save(dbOf(news(10)), { limits });
  assert.deepEqual(saved(), ["2026-03-11", "2026-03-12", "2026-03-13"]);
  await run();
  save(dbOf(news(9, "2026-03-22")), { limits });
  assert.deepEqual(saved(), ["2026-03-13", "2026-03-14", "2026-03-15"]);
  const db = dbOf([story("old", "2026-01-01"), ...news(7)]);
  assert.deepEqual(forgetDays(db, limits), ["2026-01-01"], "the news database does not keep such a day either");
});

test("corrections reach the saved days: a removed story is gone, all others and all other days stay", async () => {
  github();
  await run();
  save(dbOf(news(9)));
  const { days } = await run();
  const remove = new Set(["a13"]);
  save(dbOf(news(7)), { remove });
  assert.deepEqual([idsOn("2026-03-12"), idsOn("2026-03-13")], [["a12", "b12"], ["b13"]]);
  const now = await run();
  assert.equal(now.days["2026-03-12"], days["2026-03-12"], "the file of the other day is the same");
  const before = branch();
  save(dbOf(news(7)), { remove });
  assert.equal(branch(), before, "the same corrections again: nothing to do");
  // GitHub stops answering before the saved days are read: the correction waits, and no day is lost
  origin(path.join(tmp, "nowhere"));
  save(dbOf(news(7)), { remove: new Set(["a13", "a12"]) });
  assert.equal(branch(), before);
  await run();
  save(dbOf(news(7)), { remove: new Set(["a13", "a12"]) });
  assert.deepEqual([idsOn("2026-03-12"), idsOn("2026-03-13")], [["b12"], ["b13"]]);
});

test("the editor's words, and stories that wait for a new text, reach a day when it is saved, and the saved days later", async () => {
  github();
  await run();
  const fixes = (...list) => readCorrections({ list });
  save(dbOf(news(9)), fixes({ story: "a13", change: { Pond: "Lake" } }, { story: "b13", again: true }));
  const headlines = () => dayOn("2026-03-13").stories.map((s) => s.a.en.h);
  assert.deepEqual([headlines(), idsOn("2026-03-12")], [["Lake a13"], ["a12", "b12"]]);
  await run();
  save(dbOf(news(7)), fixes({ story: "a13", change: { Lake: "River" } }));
  assert.deepEqual(headlines(), ["River a13"]);
  await run();
  save(dbOf(news(7)), fixes({ story: "a13", change: { Lake: "River" } }, { story: "b12", again: true }));
  assert.deepEqual([headlines(), idsOn("2026-03-12")], [["River a13"], ["a12"]]);
  // the same on the website, before the saved days have it
  const db = dbOf(news(7));
  site(db.stories);
  for (const [fix, found] of [[fixes({ story: "a13", change: { River: "Canal" } }), "Canal a13"], [fixes({ story: "a12", change: { Pond: "Well" } }, { story: "a13", again: true }), "Well a12"]]) {
    site(db.stories, fix);
    assert.ok(everything().includes(found), found);
  }
  site(db.stories, fixes({ story: "a12", change: { Pond: "Well" } }));
  assert.ok(everything().includes("River a13"), "(it waits no longer)");
});

test("days that were saved before the repairs without AI get them once (scripts/lib/repair.mjs)", async () => {
  github();
  await run();
  save(dbOf(news(9)));
  const { days } = await run();
  assert.equal(dayOn("2026-03-13").texts, 1);
  // the state as the version before these repairs wrote it
  const before = dayOn("2026-03-13");
  delete before.texts;
  const slips = before.stories[0].a;
  // (the newspaper's headline is not saved with a day: here the bracket tells which amount is right)
  Object.assign(slips.en, { h: "Rs 500 for a pond", p: [["Who came", "**55 million women** (55 lakh) came."], ["What happened", "A **pond** was sold. water"]] });
  Object.assign(slips.hi, { h: "तालाब के लिए 500 रुपये", p: [["कौन आया", "**55 लाख महिलाएं** आईं।"], ["क्या हुआ", "**तालाब** से से बिका।"]] });
  const blob = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: hub, input: zlib.gzipSync(JSON.stringify(before)), encoding: "utf8" }).trim();
  const tree = execFileSync("git", ["mktree"], { cwd: hub, input: `100644 blob ${days["2026-03-12"]}\t2026-03-12.json.gz\n100644 blob ${blob}\t2026-03-13.json.gz\n`, encoding: "utf8" }).trim();
  const fix = hash([...["config/places.json", "scripts/lib/places.mjs"].map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")), "hindi 1"].join("\n"), 16);
  git(hub, "update-ref", "refs/heads/old", git(hub, "-c", "user.name=x", "-c", "user.email=x@example.invalid", "commit-tree", "-m", "Older days", "-m", `fix: ${fix}`, tree));
  await run();
  save(dbOf(news(7)));
  const { a } = dayOn("2026-03-13").stories[0];
  assert.deepEqual([a.en.h, a.en.p.map((x) => x[1]), a.hi.p[1][1], dayOn("2026-03-13").texts], ["₹500 for a pond", ["**55 lakh women** came.", "A **pond** was sold."], "**तालाब** से बिका।", 1]);
  assert.deepEqual([idsOn("2026-03-12"), idsOn("2026-03-13")], [["a12", "b12"], ["a13", "b13"]]);
  const after = branch();
  await run();
  save(dbOf(news(7)));
  assert.equal(branch(), after, "and only once");
  // what the editor puts right later is never changed by them: not in a saved day, and not when a day is saved
  const own = dayOn("2026-03-13");
  own.stories[0].a.en.h = "Rs 7 for a pond";
  fs.writeFileSync(path.join(process.env.OLD_DIR, "2026-03-13.json.gz"), zlib.gzipSync(JSON.stringify(own)));
  assert.equal(readDay("2026-03-13").stories[0].a.en.h, "Rs 7 for a pond");
  const later = { ...dbOf(news(8, "2026-03-21")), textCheck: 1 };
  later.stories.find((s) => s.id === "a14").a.en.h = "Rs 8 for a pond";
  save(later);
  assert.equal(dayOn("2026-03-14").stories.find((s) => s.id === "a14").a.en.h, "Rs 8 for a pond");
});

// Stories with broken Hindi, 3 in each answer, and a week of news that has enough different words to notice them
const BROKEN = ["रहल गांधी पर बरसे रहात कादरी, टिप्णी की आलोचन", "मगध विश्वविद्यलय में शिक्शकों की कर्कशला", "सङृन डरलत ने सतनी की तीन वशूली संचलकों"];
const broken = (day, answers = 1) => Array(answers).fill(BROKEN).flat().map((h, i) => story(`${day}bad${i}`, `2026-03-${day}`, { a: { hi: { h, q: [h] }, en: { h: "Pond", q: ["A pond"] }, g: ["politics"], imp: 5, scope: "district", place: {}, at: 1770000000000 + 100000 * day + 400 * Math.floor(i / 3) + i } }));
const syllables = [..."कखगघचछजझटठडढतथदधनपफबभमयरलवशषसह"].flatMap((c) => ["", "ा", "ि", "ी", "ु", "ू", "े", "ै", "ो", "ौ"].map((v) => c + v));
const week = { ...dbOf(news(7)), hindiCheck: 1 };
week.stories[0].x = `${Array.from({ length: 21000 }, (_, i) => syllables[Math.floor(i / 300)] + syllables[i % 300] + "क").join(" ")} तालाब बिका जवाब नया क्या हुआ`;

test("stories that were saved with broken Hindi: their Hindi is hidden, once; no story is lost", async () => {
  github();
  await run();
  const many = Array.from({ length: 70 }, (_, i) => story(`more${i}`, "2026-03-13"));
  save(dbOf([...news(9), ...many, ...broken(12, 9), ...broken(13)])); // (few words are known: nothing is judged)
  const hidden = () => saved().map((d) => dayOn(d).stories.filter((s) => s.bad).length);
  assert.deepEqual(hidden(), [0, 0]);
  // the state as the version before this check wrote it: the saved days are read once, without any new correction
  push(readList(), readList().days, [], hash(["config/places.json", "scripts/lib/places.mjs"].map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n"), 16));
  await run();
  save(week);
  assert.deepEqual(saved().map((d) => dayOn(d).hindi), [1, 1]);
  assert.deepEqual(hidden(), [0, 3], "3 of 75; 27 of 29 can't be true");
  assert.deepEqual([idsOn("2026-03-12").length, idsOn("2026-03-13").length], [29, 75]);
  assert.ok(dayOn("2026-03-13").stories.every((s) => !s.bad === !s.id.includes("bad")));
  // months later the words of the week are other ones: a day is never judged again, also not one that was saved after the check
  await run();
  save({ ...dbOf([...news(8, "2026-03-21"), ...many.map((s) => ({ ...s, p: s.p + 86400e3 })), ...broken(14)]), hindiCheck: 1 });
  await run();
  save(week, { remove: new Set(["none", "more1"]) });
  assert.deepEqual([hidden(), idsOn("2026-03-13").length], [[0, 3, 0], 74]);
});

test("so many stories with broken Hindi can't be true: more than 24 of a day, and more than 1 of 20", async () => {
  for (const [good, answers, hidden] of [[70, 8, 24], [70, 9, 0], [570, 10, 30], [570, 11, 0]]) {
    github();
    await run();
    save(dbOf([...news(7), ...Array.from({ length: good }, (_, i) => story(`good${i}`, "2026-03-13")), ...broken(13, answers)]));
    await run();
    save(week, { remove: new Set(["none"]) }); // (new corrections: the saved days are read)
    assert.equal(dayOn("2026-03-13").stories.filter((s) => s.bad).length, hidden, `${3 * answers} of ${good + 3 * answers}`);
  }
});

test("a saved file that is broken does not stop the corrections of the other days", async () => {
  github();
  await run();
  save(dbOf(news(9)));
  const { days } = await run();
  const broken = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: hub, input: "broken", encoding: "utf8" }).trim();
  const tree = execFileSync("git", ["mktree"], { cwd: hub, input: `100644 blob ${broken}\t2026-03-12.json.gz\n100644 blob ${days["2026-03-13"]}\t2026-03-13.json.gz\n`, encoding: "utf8" }).trim();
  git(hub, "update-ref", "refs/heads/old", git(hub, "-c", "user.name=x", "-c", "user.email=x@example.invalid", "commit-tree", "-m", "by hand", tree));
  await run();
  save(dbOf(news(7)), { remove: new Set(["a13"]) });
  assert.deepEqual(idsOn("2026-03-13"), ["b13"]);
  assert.equal((await run()).days["2026-03-12"], broken, "it stays as it is");
  const before = branch();
  save(dbOf(news(7)), { remove: new Set(["a13"]) });
  assert.deepEqual([branch(), localDays().size], [before, 0], "and the files are not read again in every run");
});

test("somebody deletes the branch: the next run puts it back", async () => {
  github();
  await run();
  save(dbOf(news(9)));
  await run(); // (this run writes down the number of the branch's last commit, for the "data" branch)
  const db = dbOf(news(10, "2026-03-21"));
  save(db); // one day more, which the news database forgets only later
  git(hub, "update-ref", "-d", "refs/heads/old");
  assert.equal(await run({ silent: true }), null, "GitHub does not answer: nothing happens yet");
  await run();
  assert.deepEqual(saved(), ["2026-03-12", "2026-03-13"]);
  assert.deepEqual(forgetDays(db), ["2026-03-12", "2026-03-13"]);
  save(db);
  assert.deepEqual(saved(), ["2026-03-12", "2026-03-13", "2026-03-14"]);
  assert.deepEqual(idsOn("2026-03-12"), ["a12", "b12"]);
  // GitHub has thrown the commit away as well: a new branch begins
  git(hub, "update-ref", "-d", "refs/heads/old");
  git(hub, "gc", "-q", "--prune=now");
  assert.deepEqual((await run()).days, {});
  save(db);
  assert.deepEqual(saved(), ["2026-03-14"]);
});

test("a story from several newspapers: the saved day keeps its answers, links and former addresses; it can be removed under any of them", async () => {
  github();
  await run();
  const more = { fill: { q: { 14: { hi: "79 साल", en: "79 years old", pub: { en: "NDTV", hi: "एनडीटीवी" } } } }, aka: ["former1", "former2"], p0: 5, ck: 1 };
  const many = story("many", "2026-03-13", more);
  many.a.hi.q[14] = "जानकारी नहीं"; // (only what the story itself doesn't tell is filled in)
  many.a.en.q[14] = "Not mentioned";
  save(dbOf([...news(8), many, story("other", "2026-03-13")]));
  const kept = dayOn("2026-03-13").stories.find((s) => s.id === "many");
  assert.deepEqual([kept.fill, kept.aka, kept.also.length, kept.p0, kept.ck], [more.fill, more.aka, 1, undefined, undefined]);
  await run();
  save(dbOf(news(7)), { remove: new Set(["former2"]) });
  assert.deepEqual(idsOn("2026-03-13").sort(), ["a13", "b13", "other"]);
});

test("the same news from another website, when its story has moved to the older days", async () => {
  github();
  await run();
  const db = dbOf([...news(8), story("raw", "2026-03-13", { s: "new", a: undefined })]);
  save(db);
  await run();
  db.stories.push(story("twin", "2026-03-14", { s: "dup", dup: "a13" }), story("twin2", "2026-03-14", { s: "dup", dup: "raw", a: undefined }));
  forgetDays(db);
  const state = (id) => db.stories.find((s) => s.id === id)?.s;
  assert.deepEqual([state("a13"), state("twin"), state("twin2")], [undefined, "dup", "new"], "it is not shown a second time; it takes the place of a story that was never written");
});

test("a news database that is there but broken stops the run; none at all is a new start", () => {
  assert.deepEqual(loadDB().stories, []);
  fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(process.env.DATA_DIR, "db.json.gz"), "broken");
  assert.throws(loadDB, /could not read/);
});

test("a story with a damaged text doesn't stop the run: it is written again, and the others stay", () => {
  const list = ["good", "half", "hole", "part"].map((id) => story(id, "2026-03-15")).concat(["hidden", "plain"].map((id) => story(id, "2026-03-15", { s: "dup", dup: "good" })));
  delete list[1].a.en.q;
  list[2].a.hi.q[4] = null;
  list[3].a.en.p = [null];
  delete list[4].a.hi;
  delete list[5].a; // (most hidden reports have no text of their own)
  fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(process.env.DATA_DIR, "db.json.gz"), zlib.gzipSync(JSON.stringify(dbOf(list))));
  const [good, ...others] = loadDB().stories;
  assert.deepEqual(good.a, list[0].a);
  assert.deepEqual(others.map((s) => [s.s, s.a, s.tr]), [...Array(3).fill(["new", undefined, 0]), ...Array(2).fill(["dup", undefined, 1])]);
});

// ---------- the older days on the website ----------
const out = path.join(tmp, "site");
let made = [];
let corrections = new Map();
const make = (day) => {
  made.push(day.day);
  const v = (s, l) => ({ i: s.id, t: s.p / 1000, h: s.a[l].h, src: s.pub[l], pn: "", img: s.img, g: s.a.g, m: s.a.imp, sc: s.sc, b: s.a[l].p, q: s.a[l].q });
  const items = day.stories.map((s) => ({ s, ok: true, langs: ["hi", "en"], loc: s.loc, areas: [{ loc: s.loc, sc: s.sc }], others: s.also || [], heads: { hi: [], en: [] }, spots: { hi: [], en: [] }, named: [], p: [s.loc.s || "", s.loc.d || "", "", ""], g: s.a.g, m: s.a.imp, t: s.p / 1000, hi: v(s, "hi"), en: v(s, "en") }));
  return dayFiles(items, { keysOf: () => ["in/all"], cap: (x) => x, stocksOf: () => [], notes: corrections });
};
const site = (stories, { room = 1e9, ...given } = {}) => {
  const fix = { ...readCorrections(null), ...given };
  made = [];
  corrections = fix.notes;
  fs.rmSync(out, { recursive: true, force: true });
  return addOldDays({ out, stories, make, fix, room });
};
const textOf = (f) => zlib.gunzipSync(fs.readFileSync(path.join(out, "old", f))).toString();
const everything = () => fs.readdirSync(path.join(out, "old"), { recursive: true }).filter((f) => f.endsWith(".gz")).map(textOf).join("\n");

test("the website: newest days first, finished files are used again, only the newest days when it gets too big", async () => {
  github();
  const db = dbOf(news(10));
  await run();
  save(db);
  const three = ["2026-03-13", "2026-03-12", "2026-03-11"];
  assert.deepEqual(site(db.stories), three);
  assert.deepEqual(made, three);
  const files = everything();
  assert.ok(files.includes("Pond a13") && files.includes("तालाब b11"));

  await run(); // (the next run has only the finished files; those of a new day are made)
  assert.deepEqual(site(db.stories), three);
  assert.deepEqual([made, localDays().size], [[], 0], "nothing is made again, and no saved day is fetched");
  assert.equal(everything(), files);

  const cache = process.env.OLD_CACHE;
  const size = (day) => fs.readdirSync(cache).filter((d) => d.startsWith(day)).flatMap((d) => fs.readdirSync(path.join(cache, d)).map((f) => fs.statSync(path.join(cache, d, f)).size)).reduce((a, b) => a + b, 0);
  const room = size("2026-03-13") + size("2026-03-12");
  assert.deepEqual(site(db.stories, { room: room - 1 }), three.slice(0, 1));
  assert.deepEqual(site(db.stories, { room }), three.slice(0, 2), "no room for the third day");
  assert.ok(!everything().includes("a11"), "nothing of it is on the website, also not in the search");
  await run();
  assert.deepEqual(site(db.stories, { room }), three.slice(0, 2));
  assert.deepEqual([made, localDays().size], [[], 0], "it is not fetched and made again to see that it does not fit");
  assert.deepEqual(site(db.stories, { room: 0 }), []);
  assert.ok(!fs.existsSync(path.join(out, "old")));

  // GitHub's cache is empty: everything is fetched and made again
  fs.rmSync(process.env.OLD_CACHE, { recursive: true });
  assert.deepEqual(site(db.stories), three);
  assert.equal(everything(), files);

  // GitHub does not answer: the older days of the last run stay on the website
  await run({ silent: true });
  assert.deepEqual(site(db.stories), three);
  assert.deepEqual(made, []);
});

test("the website: files that GitHub's cache gives back only in part are made again", async () => {
  github();
  const db = dbOf(news(9));
  await run();
  save(db);
  const cache = process.env.OLD_CACHE;
  const told = path.join(tmp, "output");
  // builds the site, and says whether there is something new to keep for the next run
  const build = () => {
    process.env.GITHUB_OUTPUT = told;
    fs.writeFileSync(told, "");
    site(db.stories);
    process.env.GITHUB_OUTPUT = "";
    return fs.readFileSync(told, "utf8") === "old=new\n";
  };
  assert.equal(build(), true);
  const files = everything();
  assert.equal(build(), false, "nothing new");
  const lose = (start, name) => fs.rmSync(path.join(cache, fs.readdirSync(cache).find((d) => d.startsWith(start)), name));
  for (const [what, days] of [[["2026-03-13", "s0.gz"], ["2026-03-13"]], [["all-", "id/a1.gz"], []], [["2026-03-12", "part.json.gz"], ["2026-03-12"]]]) {
    lose(...what);
    assert.deepEqual([build(), made, everything() === files], [true, days, true], `${what} is there again`);
  }
  fs.writeFileSync(path.join(cache, "sizes.json"), "{");
  assert.deepEqual([build(), made.length, everything() === files], [true, 2, true]);
  await run({ silent: true });
  fs.rmSync(cache, { recursive: true });
  assert.equal(build(), false, "GitHub does not answer: what is here is not kept, the next run would have too little");
});

test("the website: a removed story is gone from the files, lists, words and links of the older days; a note is added", async () => {
  github();
  const db = dbOf(news(9));
  await run();
  save(db);
  site(db.stories);
  assert.ok(["a13", "Pond a13"].every((t) => everything().includes(t)));
  await run();
  const fix = { remove: new Set(["a13"]), notes: new Map([["b13", { hi: "ज़िला गलत था।", en: "The district was wrong." }]]) };
  save(dbOf(news(7)), fix);
  assert.deepEqual(site(db.stories, fix), ["2026-03-13", "2026-03-12"]);
  assert.ok(!everything().includes("a13"));
  assert.match(textOf("2026-03-13/s0.gz"), /The district was wrong/);
  assert.equal(JSON.parse(textOf("2026-03-13/l.gz"))["in/all"], "0", "one story is left in the day's list");
  assert.deepEqual(fs.readdirSync(path.join(out, "old", "id")).sort(), ["a1.gz", "b1.gz"]);
  assert.equal(textOf("id/a1.gz").split("\n").length, 1);

  // the push failed: the removed story is not shown all the same
  await run();
  assert.ok(site(db.stories, { ...fix, remove: new Set(["a13", "a12"]) }).length === 2 && !everything().includes("a12"));

  // other words for wrong ones; a story that should have been written again in time, but was not, is gone
  const more = { ...fix, changes: new Map([["b13", [["Pond", "Big pond"]]], ["a12", [["nothing", "x"]]]]), again: new Map([["b12", "2 Jan 2027"]]) };
  save(dbOf(news(7)), more);
  assert.deepEqual(site(db.stories, more), ["2026-03-13", "2026-03-12"]);
  assert.match(textOf("2026-03-13/s0.gz"), /Big pond b13/);
  assert.ok(everything().includes("Pond a12") && !everything().includes("b12"));
  const before = branch();
  await run();
  save(dbOf(news(7)), more);
  assert.equal(branch(), before, "the same corrections again: nothing to do");
});

test("a saved day that cannot be fetched is left out, the others stay", async () => {
  github();
  const db = dbOf(news(9));
  await run();
  save(db);
  await run();
  fetchDays(["2026-03-12"]);
  origin(path.join(tmp, "nowhere"));
  assert.deepEqual(site(db.stories), ["2026-03-12"]);
});
