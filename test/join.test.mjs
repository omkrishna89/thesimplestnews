// The same news from several newspapers is one story (scripts/lib/same.mjs finds it, scripts/lib/join.mjs makes it one).
import assert from "node:assert/strict";
import { test } from "node:test";
import { QUESTIONS } from "../scripts/lib/answers.mjs";
import { areasOf, filledAnswers, groupsOf, joinNews, otherPapers, rejoin } from "../scripts/lib/join.mjs";
import { AGREE, ASK, SURE, asksText, finder, readAsks } from "../scripts/lib/same.mjs";
import { HOUR, NONE, PAPERS, reports } from "./fixtures/reports.mjs";

const NOW = Date.parse("2026-12-26T12:00:00+05:30");
const report = reports(NOW);
const q = (name) => QUESTIONS.indexOf(name);

// The reports of a test stand among 60 stories about other matters, so that the words mean something
const others = () => Array.from({ length: 60 }, (_, i) => report(`other${i}`, Object.keys(PAPERS)[i % 4], 1 + (i % 40), `matter ${i}`, { ck: 1 }));
const database = (...stories) => ({ stories: [...stories, ...others()] });
const get = (db, id) => db.stories.find((s) => s.id === id);
const ids = (...list) => new Set(list);
const nobody = async () => assert.fail("nobody needs to be asked");
const silent = async () => null; // Gemini can't be asked now: the words decide alone, when they are sure

test("two newspapers with the same news: one story with the newest text and time, at the first address, with both links", async () => {
  const [old, young] = [report("first", "mint", 5, "bank"), report("second", "ndtv", 1, "bank")];
  const [oldText, youngText] = [structuredClone(old), structuredClone(young)];
  const db = database(old, young);
  const count = await joinNews(db, { onSite: ids("first"), ask: silent });
  assert.deepEqual([count.sure, count.asked, count.joined, count.waiting], [1, 0, 1, 0]);
  const story = get(db, "first");
  assert.deepEqual([story.s, story.u, story.pub.en, story.p, story.p0, story.a.en.h], ["ok", youngText.u, "NDTV", youngText.p, oldText.p, youngText.a.en.h]);
  const bold = (v) => v.p[0][1].split("**")[1];
  const names = [oldText.a.hi.q[1], bold(oldText.a.hi), oldText.a.en.q[1], bold(oldText.a.en)].join(" · ");
  assert.deepEqual(story.also, [{ u: oldText.u, pub: oldText.pub, p: oldText.p, h: { hi: oldText.a.hi.h, en: oldText.a.en.h }, g: ["business"], m: 5, sc: "country", loc: { c: "in" }, w: names }]);
  assert.equal(story.aka, undefined, "the second one had no page yet: no address is given up");
  assert.deepEqual([get(db, "second").s, get(db, "second").dup, get(db, "second").u, get(db, "second").a.en.h], ["dup", "first", oldText.u, oldText.a.en.h], "the older text is kept, but not shown");
  // nothing is compared a second time
  assert.deepEqual(await joinNews(db, { onSite: ids("first"), ask: nobody }), { compared: 0, sure: 0, asked: 0, joined: 0, waiting: 0 });
});

test("the two records exchange all that belongs to a newspaper's text", async () => {
  const db = database(
    report("a", "mint", 5, "bank", { loc: { c: "in", s: "up" }, sc: "state", x: "Old" }),
    report("b", "ndtv", 1, "bank", { loc: { c: "in", s: "up", d: "agra" }, sc: "district", l: "hi", x: "Young", img: "https://ndtv.example/b.jpg" }),
  );
  const [old, young] = ["a", "b"].map((id) => structuredClone(get(db, id)));
  await joinNews(db, { ask: silent });
  for (const k of ["u", "src", "pub", "p", "l", "t", "x", "img", "loc", "sc", "a"]) assert.deepEqual([get(db, "a")[k], get(db, "b")[k]], [young[k], old[k]], k);
});

test("a third report joins: its links are in the order of time; an older one that comes in late changes no text", async () => {
  const db = database(report("a", "mint", 9, "bank"), report("b", "ndtv", 6, "bank"));
  await joinNews(db, { ask: silent });
  db.stories.push(report("c", "tv9", 7.5, "bank"), report("d", "toi", 2, "bank"));
  await joinNews(db, { onSite: ids("a"), ask: silent });
  const story = get(db, "a");
  assert.deepEqual([story.pub.en, story.also.map((r) => r.pub.en), story.p0], ["Times of India", ["NDTV", "TV9 Bharatvarsh", "Mint"], NOW - 9 * HOUR]);
  assert.deepEqual(["b", "c", "d"].map((id) => [get(db, id).s, get(db, id).dup]), [["dup", "a"], ["dup", "a"], ["dup", "a"]]);
  assert.deepEqual(otherPapers(story).map((r) => r.pub.en), ["NDTV", "TV9 Bharatvarsh", "Mint"]);
});

test("both had a page: the first address stays, the other one is remembered; so is every address it had taken over", async () => {
  const db = database(report("a", "mint", 9, "bank"), report("b", "ndtv", 6, "bank"), report("x", "tv9", 5, "flood"), report("y", "toi", 4, "flood", { aka: ["older"] }));
  await joinNews(db, { onSite: ids("a", "b", "x", "y"), ask: nobody });
  assert.deepEqual([get(db, "a").aka, get(db, "x").aka], [["b"], ["y", "older"]]);
  assert.deepEqual([get(db, "y").aka, get(db, "y").p0], [undefined, undefined]);
});

test("two stories that have several newspapers each become one: every report points to it", async () => {
  const db = database(report("a", "mint", 9, "bank"), report("b", "ndtv", 8, "bank"), report("x", "tv9", 7, "bank", { ck: 1 }), report("y", "toi", 6, "bank", { s: "dup", dup: "x", ck: 1 }));
  Object.assign(get(db, "x"), { also: [{ u: "https://toi.example/y", pub: PAPERS.toi, p: NOW - 6 * HOUR }], p0: NOW - 30 * HOUR });
  await joinNews(db, { ask: silent });
  assert.deepEqual(["b", "x", "y"].map((id) => [get(db, id).s, get(db, id).dup]), [["dup", "a"], ["dup", "a"], ["dup", "a"]]);
  assert.deepEqual([get(db, "a").pub.en, get(db, "a").also.map((r) => r.pub.en), get(db, "a").p0], ["TV9 Bharatvarsh", ["Times of India", "NDTV", "Mint"], NOW - 30 * HOUR]);
});

test("what the shown newspaper leaves open is filled in from the newest other one that says it, with its name", async () => {
  const mint = { how_old: ["79 साल", "79 years old"], how_much: ["₹5 करोड़", "₹5 crore"], where: ["दिल्ली", "Delhi"], why: ["पैसा नहीं", "No money"], whose: ["स्पाइसजेट की", "SpiceJet's"] };
  const tv9 = { how_much: ["₹6 करोड़", "₹6 crore"], how_long: ["दो दिन", "Two days"], how_far: ["विदisha तक", "To Vidisha"], whose: ["SpiceJet airline", "SpiceJet airline"], where: ["भारत में", "In India"] };
  const ndtv = { why: ["कर्ज", "Too much debt"] };
  const db = database(report("a", "mint", 9, "bank", { answers: mint, img: "https://mint.example/a.jpg" }), report("b", "tv9", 6, "bank", { answers: tv9 }), report("c", "ndtv", 3, "bank", { answers: ndtv }));
  get(db, "a").a.place.state = "Delhi";
  await joinNews(db, { ask: silent });
  const story = get(db, "a");
  assert.equal(story.pub.en, "NDTV");
  assert.deepEqual(story.fill.q, {
    [q("how_much")]: { hi: "₹6 करोड़", en: "₹6 crore", pub: PAPERS.tv9 },
    [q("how_long")]: { hi: "दो दिन", en: "Two days", pub: PAPERS.tv9 },
    [q("whose")]: { hi: "स्पाइसजेट की", en: "SpiceJet's", pub: PAPERS.mint }, // (TV9's Hindi answer is in English letters)
    [q("where")]: { hi: "दिल्ली", en: "Delhi", pub: PAPERS.mint }, // (TV9 names only the country, which the website knows anyway)
    [q("how_old")]: { hi: "79 साल", en: "79 years old", pub: PAPERS.mint },
  }, "no answer in letters of the wrong language, or with two kinds of letters in one word");
  assert.deepEqual(story.fill.img, { u: "https://mint.example/a.jpg", pub: PAPERS.mint });
  // on the website: its own answers stay, the names stand only at the others
  const { q: answers, by } = filledAnswers(story, "hi", [...story.a.hi.q]);
  assert.deepEqual([answers[q("why")], answers[q("how_old")], answers[q("how_far")]], ["कर्ज", "79 साल", NONE.hi]);
  assert.deepEqual(by, { [q("how_much")]: "टीवी9 भारतवर्ष", [q("how_long")]: "टीवी9 भारतवर्ष", [q("whose")]: "मिंट", [q("where")]: "मिंट", [q("how_old")]: "मिंट" });
  // (the website knows the place from the names of the state and the district: that is its own answer)
  assert.equal(filledAnswers(story, "en", story.a.en.q.map((a, i) => (i === q("where") ? "Agra, Uttar Pradesh, India" : a))).by[q("where")], undefined);
  // a story from before the last 6 questions were asked has 9 answers: they are not mixed
  assert.equal(filledAnswers(story, "en", Array.from({ length: 9 }, () => "said")).by, undefined);
  // an own answer of the same newspaper's other report needs no name
  assert.equal(filledAnswers({ ...story, pub: PAPERS.mint }, "en", [...story.a.en.q]).by[q("how_old")], undefined);
  assert.equal(filledAnswers({ a: story.a }, "en", ["x"]).by, undefined);
});

test("filled answers and a photo stay when their reports have left the database", async () => {
  const db = database(report("a", "mint", 9, "bank", { answers: { how_old: ["79 साल", "79 years old"] }, img: "https://mint.example/a.jpg" }), report("b", "tv9", 6, "bank"));
  await joinNews(db, { ask: silent });
  db.stories = db.stories.filter((s) => s.id !== "b"); // (it has Mint's text now)
  db.stories.push(report("c", "ndtv", 3, "bank"));
  await joinNews(db, { onSite: ids("a"), ask: silent });
  const [age, photo] = [{ hi: "79 साल", en: "79 years old", pub: PAPERS.mint }, { u: "https://mint.example/a.jpg", pub: PAPERS.mint }];
  assert.deepEqual([get(db, "a").pub.en, get(db, "a").fill], ["NDTV", { q: { [q("how_old")]: age }, img: photo }]);
  // … also those of a story that becomes a part of another one
  const long = { hi: "दो दिन", en: "Two days", pub: PAPERS.toi };
  const two = database(report("a", "ndtv", 9, "bank", { fill: { q: { [q("how_old")]: age } } }), report("x", "tv9", 6, "bank", { fill: { q: { [q("how_long")]: long }, img: photo } }));
  await joinNews(two, { onSite: ids("a", "x"), ask: nobody });
  assert.deepEqual(get(two, "a").fill, { q: { [q("how_long")]: long, [q("how_old")]: age }, img: photo });
});

test("the names in another newspaper's text stay with its link: the search and the Stocks box find the story by them", async () => {
  const names = async (more) => {
    const db = database(report("a", "mint", 9, "bank", more), report("b", "ndtv", 6, "bank"));
    const { hi, en } = structuredClone(get(db, "a").a);
    await joinNews(db, { ask: async () => [["same"]] });
    return { w: get(db, "a").also[0].w.split(" · "), hi, en };
  };
  const answers = { who: ["एसके करहले", "SK Karhale and 2 others"], whose: ["जानकारी नहीं", "Tata Steel's plant, and the Bank of India"], where: ["आगरा", "Agra"], when: ["शुक्रवार", "On Friday"], how: ["जानकारी नहीं", "By road"] };
  const now = await names({ answers });
  for (const x of ["एसके करहले", "SK Karhale and 2 others", "Tata Steel's", "Bank", "India", now.en.p[0][1].split("**")[1], now.hi.p[0][1].split("**")[1]]) assert.ok(now.w.includes(x), x);
  assert.doesNotMatch(now.w.join(), /Agra|Friday|जानकारी|Not mentioned/, "place and day are not names");
  assert.doesNotMatch((await names({ answers: { ...answers, who: [NONE.hi, NONE.en] } })).w.join(), /जानकारी|Not mentioned/);
  const before = await names({ answers, points: false });
  assert.ok(before.w.includes(before.hi.q[0]) && before.w.includes(before.en.q[0]), "a story in the old form has no bold words: its answer to What?");
});

test("a newer report in the old form (without the paragraph) or with unreadable Hindi does not replace the text", async () => {
  const db = database(report("a", "mint", 9, "bank"), report("b", "ndtv", 6, "bank", { points: false }));
  await joinNews(db, { ask: silent });
  assert.deepEqual([get(db, "a").pub.en, get(db, "a").also.map((r) => r.pub.en)], ["Mint", ["NDTV"]]);
  const bad = database(report("a", "mint", 9, "bank"), report("b", "ndtv", 6, "bank", { bad: 1 }));
  assert.equal((await joinNews(bad, { ask: nobody })).joined, 0, "(it is written again first)");
  assert.equal(get(bad, "b").ck, undefined);
});

test("in doubt Gemini decides: only the same news is joined, the next step of the matter stays a story of its own", async () => {
  const db = database(report("theft", "mint", 9, "theft", { share: 0.6 }), report("again", "ndtv", 8, "theft", { share: 0.6 }), report("arrest", "tv9", 2, "theft", { share: 0.6 }));
  const { like } = finder(db.stories);
  const sure = like(get(db, "again"), get(db, "theft"));
  assert.ok(sure > AGREE && sure < SURE, `a doubtful pair (${sure})`);
  const asked = [];
  const ask = async (asks) => {
    asked.push(asks.map((a) => `${a.story.id}: ${a.near.map((o) => o.story.id).sort()}`));
    return asks.map(({ story, near }) => near.map((o) => (story.id === "again" && o.story.id === "theft" ? "same" : "next")));
  };
  const count = await joinNews(db, { ask });
  assert.deepEqual(asked, [["arrest: again,theft", "again: theft"]], "every pair once, the newer one with the older one");
  assert.deepEqual([count.joined, get(db, "theft").s, get(db, "again").s, get(db, "arrest").s], [1, "ok", "dup", "ok"]);
  assert.equal(get(db, "theft").pub.en, "NDTV");
});

test("nearly the same words, but another piece of news: Gemini is asked about every new story, and it decides", async () => {
  const make = () => database(report("bjp", "mint", 9, "manifesto"), report("congress", "ndtv", 6, "manifesto"));
  const db = make();
  const count = await joinNews(db, { onSite: ids("bjp"), ask: async (asks) => asks.map(() => ["next"]) });
  assert.deepEqual([count.sure, count.asked, count.joined, get(db, "congress").s, get(db, "congress").ck], [0, 1, 0, "ok", 1]);
  // both are on the website already: the sure ones at once, without a question
  assert.equal((await joinNews(make(), { onSite: ids("bjp", "congress"), ask: nobody })).joined, 1);
});

test("the words are far apart: Gemini's 'same' was wrong too often then, so it doesn't count, and nobody is asked for it alone", async () => {
  const [a, b, c] = [report("a", "mint", 9, "bank", { share: 0.3 }), report("b", "ndtv", 8, "bank", { share: 0.3 }), report("c", "tv9", 7, "bank", { share: 0.6 })];
  const { like } = finder(database(a, b, c).stories);
  for (const x of [like(a, b), like(a, c)]) assert.ok(x > ASK && x < AGREE, `${x}`);
  const count = await joinNews(database(a, b), { ask: nobody });
  assert.deepEqual([count.compared, count.waiting, count.joined, b.ck], [2, 0, 0, 1]);
  // with a closer one it stands in the question, too
  const d = report("d", "toi", 6, "bank", { share: 0.6 });
  const db = database({ ...structuredClone(a), ck: 1 }, { ...structuredClone(c), ck: 1 }, d);
  const seen = [];
  await joinNews(db, { ask: async (asks) => (seen.push(asks.map((x) => x.near.map((o) => o.story.id))), asks.map((x) => x.near.map((o) => (o.story.id === "a" ? "same" : "next")))) });
  assert.deepEqual([seen, get(db, "d").s, get(db, "a").s], [[[["c", "a"]]], "ok", "ok"]);
});

test("no answer: the story waits for the next run, and the new ones go first then", async () => {
  const db = database(report("a", "mint", 9, "bank", { share: 0.6 }), report("b", "ndtv", 8, "bank", { share: 0.6 }), report("x", "mint", 3, "flood", { share: 0.6 }), report("y", "ndtv", 2, "flood", { share: 0.6 }));
  assert.equal((await joinNews(db, { ask: async () => null })).waiting, 2);
  assert.deepEqual(["a", "b", "x", "y"].map((id) => get(db, id).ck), [1, undefined, 1, undefined]);
  // one of the two gets no answer
  const seen = [];
  const count = await joinNews(db, { onSite: ids("a", "x", "y"), ask: async (asks, isSaved) => (seen.push([asks.map((a) => a.story.id), isSaved]), asks.map((a) => (a.story.id === "b" ? ["same"] : null))) });
  assert.deepEqual(seen, [[["b", "y"], false]], "b is new, y is on the website already");
  assert.deepEqual([count.joined, count.waiting, get(db, "b").dup, get(db, "y").ck], [1, 1, "a", undefined]);
  const last = [];
  await joinNews(db, { onSite: ids("a", "x", "y"), ask: async (asks, isSaved) => (last.push(isSaved), asks.map(() => ["next"])) });
  assert.deepEqual([last, get(db, "y").s, get(db, "y").ck], [[true], "ok", 1]);
});

test("the questions about saved stories: the day that leaves next goes first, then the newest", async () => {
  const pair = (topic, ago) => [report(`${topic}1`, "mint", ago + 1, topic, { share: 0.6, ck: 1 }), report(`${topic}2`, "ndtv", ago, topic, { share: 0.6 })];
  const db = database(...pair("bank", 40), ...pair("flood", 30), ...pair("vote", 3), ...pair("fair", 9));
  const seen = [];
  const onSite = ids("bank2", "flood2", "vote2"); // (fair2 is new)
  await joinNews(db, { onSite, since: NOW - 50 * HOUR, ask: async (asks) => (seen.push(...asks.map((a) => a.story.id)), null) });
  assert.deepEqual(seen, ["fair2", "flood2", "bank2", "vote2"]);
});

test("two stories are not joined through a third one: the text that is shown must be the same news, too", async () => {
  // "a" and "b" are one story, "b" is shown. Then "c" is the same as "a", but the next step after "b"
  const db = database(report("a", "mint", 9, "bank", { share: 0.6 }), report("b", "ndtv", 8, "bank", { share: 0.6 }));
  await joinNews(db, { ask: async (asks) => asks.map(() => ["same"]) });
  assert.equal(get(db, "a").pub.en, "NDTV");
  db.stories.push(report("c", "tv9", 1, "bank", { share: 0.6 }));
  const near = [];
  await joinNews(db, { ask: async (asks) => (near.push(...asks[0].near.map((o) => o.story.u)), asks.map((a) => a.near.map(() => "next"))) });
  assert.deepEqual(near, ["https://ndtv.example/b"], "only what the website shows is compared");
  assert.equal(get(db, "c").s, "ok");
});

test("… also when all three come in the same run", async () => {
  const run = async (answers, share = 0.6) => {
    const db = database(report("a", "mint", 9, "bank", { share }), report("b", "ndtv", 8, "bank", { share }), report("c", "tv9", 1, "bank", { share }));
    await joinNews(db, { ask: async (asks) => asks.map((x) => x.near.map((o) => answers[`${x.story.id}${o.story.id}`])) });
    return ["a", "b", "c"].map((id) => get(db, id).s);
  };
  assert.deepEqual(await run({ ba: "same", ca: "same", cb: "next" }), ["ok", "dup", "ok"], "c is the same news as a, but the next step after b, which the website shows now");
  assert.deepEqual(await run({ ba: "same", ca: "same", cb: "same" }), ["ok", "dup", "dup"]);
  // the shown text was not among the ones in the question: then it must be alike
  const db = database(report("a", "mint", 9, "bank", { share: 0.6 }), report("b", "ndtv", 8, "bank", { share: 0.6 }), report("c", "tv9", 1, "bank", { share: 0.6 }));
  Object.assign(get(db, "b").a, report("b", "ndtv", 8, "flood").a);
  await joinNews(db, { ask: async (asks) => (db.asked = asks.map((x) => x.near.map((o) => o.story.id)), asks.map((x) => x.near.map(() => "same"))) });
  assert.deepEqual([db.asked, ["a", "b", "c"].map((id) => get(db, id).s)], [[["a"]], ["ok", "ok", "dup"]]);
});

test("stories that the editor corrected, and those that leave the last 7 days, stay as they are", async () => {
  const db = database(report("a", "mint", 9, "bank"), report("b", "ndtv", 6, "bank"), report("x", "mint", 30, "flood"), report("y", "ndtv", 20, "flood"));
  const count = await joinNews(db, { leave: ids("a"), since: NOW - 24 * HOUR, ask: nobody });
  assert.equal(count.joined, 0);
  assert.deepEqual(["a", "b", "x", "y"].map((id) => get(db, id).s), ["ok", "ok", "ok", "ok"]);
});

test("news that the editor removed: a new report of it stays away, too; what is on the website stays there", async () => {
  const run = async (answer, ...stories) => {
    const db = database(report("bad", "mint", 9, "bank", { share: 0.6 }), ...stories);
    const before = structuredClone(get(db, "bad"));
    const asked = [];
    await joinNews(db, { onSite: ids("bad", "saved"), gone: ids("bad"), ask: async (asks) => (asked.push(...asks.map((x) => `${x.story.id}: ${x.near.map((o) => o.story.id).sort()}`)), asks.map((x) => x.near.map((o) => answer(x.story.id, o.story.id)))) });
    assert.deepEqual(get(db, "bad"), before, "the removed story stays as it is");
    return [asked.sort().join(" | "), ...stories.map(({ id }) => (get(db, id).s === "dup" ? get(db, id).dup : "own"))];
  };
  const make = () => [report("saved", "ndtv", 8, "bank", { share: 0.6, ck: 1 }), report("late", "tv9", 1, "bank", { share: 0.6 }), report("later", "toi", 0.5, "bank", { share: 0.6 })];
  const questions = "late: bad,saved | later: bad,late,saved";
  assert.deepEqual(await run((id, old) => (old === "bad" ? "same" : "next"), ...make()), [questions, "own", "bad", "bad"], "the same news as the removed one");
  assert.deepEqual(await run((id, old) => (old === "saved" ? "next" : "same"), ...make()), [questions, "own", "bad", "bad"]);
  assert.deepEqual(await run((id, old) => (id + old === "latebad" || id + old === "laterlate" ? "same" : "next"), ...make()), [questions, "own", "bad", "own"], "not through a third one: it is the next step after the removed news");
  assert.deepEqual(await run(() => "next", ...make()), [questions, "own", "own", "own"], "the next step is news of its own");
  assert.deepEqual(await run(() => "same", ...make()), [questions, "own", "saved", "saved"], "the editor has left another story with this news: they are a part of that one");
  assert.deepEqual(await run(() => "same", report("saved", "ndtv", 11, "bank", { share: 0.6, ck: 1 }), report("late", "tv9", 1, "bank", { share: 0.6 })), ["late: bad,saved", "own", "saved"], "… also when the removed one is more alike");
  // two new ones that are one story already
  const [first, second] = [report("first", "tv9", 2, "bank", { share: 0.6 }), report("second", "toi", 1, "bank", { share: 0.6, s: "dup", dup: "first", ck: 1 })];
  Object.assign(first, { also: [{ u: second.u, pub: second.pub, p: second.p }], p0: first.p });
  assert.deepEqual([await run(() => "same", first, second), first.also, first.p0], [["first: bad", "bad", "bad"], undefined, undefined]);
  // a report that comes in late: it goes behind the removed one, but the story of the website that tells the same does not
  assert.deepEqual(await run(() => "same", report("saved", "ndtv", 6, "bank", { share: 0.6 }), report("late", "tv9", 7, "bank", { share: 0.6 })), ["late: bad | saved: late", "own", "bad"]);
});

test("the same event a week later, or in another state, is another news story", () => {
  const all = [report("a", "mint", 100, "bank"), report("b", "ndtv", 1, "bank"), report("c", "mint", 3, "fair", { loc: { c: "in", s: "up", d: "agra" }, share: 0.7 }), report("d", "tv9", 2, "fair", { loc: { c: "in", s: "br", d: "gaya" }, share: 0.7 }), ...others()];
  const { closest, like } = finder(all);
  assert.deepEqual(closest(all[1]), [], "more than two days apart");
  assert.ok(like(all[3], all[2]) < like(all[3], { ...all[2], loc: all[3].loc }), "far apart counts against it");
});

test("a text that is written again is compared again", async () => {
  const db = database(report("a", "mint", 9, "bank", { ck: 1 }), report("b", "ndtv", 6, "bank", { ck: 1 }));
  assert.equal((await joinNews(db, { ask: nobody })).compared, 0);
  delete get(db, "b").ck;
  assert.equal((await joinNews(db, { ask: silent })).joined, 1);
});

test("the question to Gemini, and what its answer means", () => {
  const [a, b, c] = [report("a", "mint", 9, "bank", { answers: { how_much: ["₹5 करोड़", "₹5 crore"] } }), report("b", "ndtv", 8, "bank"), report("c", "tv9", 2, "bank")];
  const asks = [{ story: c, near: [{ story: b }, { story: a }] }, { story: b, near: [{ story: a }] }, { story: b, near: [{ story: a }] }];
  const t = asksText(asks);
  assert.match(t, /^### 1\nNEW: Sat 26 Dec 10:00 · TV9 Bharatvarsh · India · /);
  assert.match(t, /\nA: Sat 26 Dec 04:00 · NDTV · .*\n.*\nB: Sat 26 Dec 03:00 · Mint · .*\n.*How much: ₹5 crore\n\n### 2\n/);
  assert.doesNotMatch(t, /Not mentioned|\*\*|[ऀ-ॿ]/, "short and in English");
  assert.deepEqual(readAsks([{ n: 1, same: ["B"], next: ["A"] }, { n: 3, same: ["A"], next: ["A"] }], asks), [["next", "same"], null, ["next"]], "in doubt two stories");
  assert.deepEqual(readAsks([{ n: "2", same: [] }, { n: 1 }, null, { n: 3, same: ["B"] }], asks), [null, ["other"], ["other"]]);
});

test("groups, importance and places of all the reports", () => {
  const story = report("a", "mint", 1, "bank", { loc: { c: "in", s: "up" }, sc: "state", lv: "state" });
  const also = (g, loc, sc = "district") => ({ u: "x", pub: PAPERS.ndtv, p: 1, g, m: 7, sc, loc });
  story.also = [also(["business", "politics"], { c: "in", s: "up", d: "agra" }), also(["politics"], { c: "world" }, "world"), { u: "y", pub: PAPERS.tv9 }];
  assert.deepEqual(groupsOf(story), ["business", "politics"], "its own, and those of at least half of the reports");
  assert.deepEqual(areasOf(story).map(({ loc, sc, m, lv }) => [loc.d || loc.s || loc.c, sc, m, lv]), [["up", "state", 5, "state"], ["agra", "district", 7, undefined], ["world", "world", 7, undefined]]);
  assert.deepEqual(groupsOf({ a: { g: ["scams"] }, also: [also(["business"])] }), ["scams"], "one says so and one does not: its own text decides");
  assert.deepEqual(groupsOf({ a: { g: ["business"] }, also: [also(["scams"])] }), ["business"]);
  assert.deepEqual(groupsOf({ a: { g: ["business"] }, also: [also(["scams"]), also(["scams"])] }), ["scams"], "scam news is in no other group");
  assert.deepEqual(groupsOf({ a: { g: ["tech"] } }), ["tech"]);
});

test("one link for each newspaper, and none for a second report of the shown one", () => {
  const also = ["ndtv", "mint", "ndtv", "tv9"].map((k, i) => ({ u: `https://${k}.example/${i}`, pub: PAPERS[k] }));
  assert.deepEqual(otherPapers({ pub: PAPERS.mint, also }).map((r) => r.u), ["https://ndtv.example/0", "https://tv9.example/3"]);
  assert.deepEqual(otherPapers({ pub: PAPERS.mint }), []);
});

test("once: the stories that were joined by their headlines before get today's form; what is not the same is free again", () => {
  const dup = (id, paper, ago, topic, of, more) => report(id, paper, ago, topic, { s: "dup", dup: of, ...more });
  const link = (s) => ({ u: s.u, pub: s.pub });
  const a = report("a", "mint", 9, "bank");
  const b = dup("b", "ndtv", 6, "bank", "a");
  const c = dup("c", "tv9", 5, "flood", "a"); // (only its headline was alike)
  const never = { ...dup("never", "toi", 4, "bank", "a"), a: undefined }; // never written: only its link is known
  const early = { ...dup("early", "toi", 12, "bank", "e"), a: undefined }; // … and the first one of all
  a.also = [link(b), link(c), link(never)];
  const apart = dup("apart", "toi", 6, "polo", "f"); // (it hangs on "f", and only its headline was alike)
  const chain = [report("e", "mint", 8, "fair", { also: [link(early)] }), dup("f", "ndtv", 7, "fair", "e", { also: [link(apart)] }), dup("g", "tv9", 6, "fair", "f")];
  const circle = [dup("h", "mint", 5, "match", "i"), dup("i", "ndtv", 4, "match", "h")];
  const lost = dup("k", "ndtv", 4, "strike", "gone");
  const left = [{ ...report("l", "mint", 5, "cricket"), s: "skip", a: undefined }, dup("m", "ndtv", 4, "cricket", "l")];
  const old = [report("n", "mint", 40, "vote"), dup("o", "ndtv", 20, "vote", "n")]; // its story leaves the 7 days
  const db = database(a, b, c, never, early, apart, ...chain, ...circle, lost, ...left, ...old);
  const count = rejoin(db, { since: NOW - 30 * HOUR });
  const story = get(db, "a");
  assert.deepEqual([story.pub.en, story.also.map((r) => r.pub.en), story.p0], ["NDTV", ["Times of India", "Mint"], NOW - 9 * HOUR]);
  assert.deepEqual([get(db, "b").dup, get(db, "never").s, get(db, "never").dup], ["a", "dup", "a"]);
  assert.deepEqual([get(db, "c").s, get(db, "c").dup, get(db, "c").ck], ["ok", undefined, undefined], "it is compared like a new one");
  assert.deepEqual([get(db, "e").pub.en, get(db, "f").dup, get(db, "g").dup, get(db, "e").also.map((r) => r.pub.en), get(db, "e").p0], ["TV9 Bharatvarsh", "e", "e", ["NDTV", "Mint", "Times of India"], NOW - 12 * HOUR]);
  assert.deepEqual([get(db, "apart").s, get(db, "apart").also, get(db, "f").also], ["ok", undefined, undefined], "its link has left the story, too");
  assert.deepEqual(["h", "i", "m"].map((id) => get(db, id).s), ["ok", "ok", "ok"], "nobody could see them");
  assert.deepEqual([get(db, "k").s, get(db, "k").dup], ["dup", "gone"], "its story is not known any more");
  assert.deepEqual([get(db, "n").s, get(db, "o").s, get(db, "o").dup], ["ok", "dup", "n"]);
  assert.deepEqual(count, { joined: 3, free: 5 });
});

test("the order of the runs makes no difference: all at once or one after the other", async () => {
  const make = () => [report("a", "mint", 9, "bank"), report("b", "ndtv", 7, "bank"), report("c", "tv9", 5, "bank"), report("d", "toi", 3, "bank")];
  const once = database(...make());
  await joinNews(once, { ask: silent });
  const steps = database();
  for (const s of make()) {
    steps.stories.push(s);
    await joinNews(steps, { onSite: ids("a"), ask: silent });
  }
  const view = (db) => [get(db, "a").pub.en, get(db, "a").also.map((r) => r.u), get(db, "a").p, get(db, "a").p0];
  assert.deepEqual(view(once), view(steps));
});

test("very many reports: a newspaper's second link goes first, so every newspaper keeps one", async () => {
  const links = (paper, n, first) => Array.from({ length: n }, (_, i) => ({ u: `https://${paper}.example/more${i}`, pub: PAPERS[paper], p: NOW - (first + i) * HOUR }));
  const db = database(report("a", "mint", 5, "bank", { also: links("ndtv", 19, 10) }), report("b", "tv9", 3, "bank", { also: links("toi", 1, 40) }));
  await joinNews(db, { ask: silent });
  const { also } = get(db, "a");
  assert.deepEqual([also.length, also[0].pub.en, also.at(-1).pub.en], [20, "Mint", "Times of India"], "the oldest link of all is its newspaper's only one");
  assert.deepEqual(otherPapers(get(db, "a")).map((r) => r.pub.en), ["Mint", "NDTV", "Times of India"]);
});
