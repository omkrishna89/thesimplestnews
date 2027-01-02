// The same news from several newspapers is one story (scripts/lib/same.mjs finds it, scripts/lib/join.mjs makes it one).
import assert from "node:assert/strict";
import { test } from "node:test";
import { QUESTIONS } from "../scripts/lib/answers.mjs";
import { areasOf, filledAnswers, groupsOf, joinNews, otherPapers } from "../scripts/lib/join.mjs";
import { AGREE, ANYWHERE, SURE, dayOf, finder, groupsText, howFitting, readGroups } from "../scripts/lib/same.mjs";
import { hash } from "../scripts/lib/util.mjs";
import { HOUR, NONE, PAPERS, reports } from "./fixtures/reports.mjs";

const NOW = Date.parse("2026-12-26T12:00:00+05:30");
const report = reports(NOW);
const q = (name) => QUESTIONS.indexOf(name);

// The reports of a test stand among 60 stories about other matters, so that the words mean something
const others = (n = 60) => Array.from({ length: n }, (_, i) => report(`other${i}`, Object.keys(PAPERS)[i % 4], 1 + (i % 40), `matter ${i}`, { ck: 2 }));
const database = (...stories) => ({ stories: [...stories, ...others()] });
const get = (db, id) => db.stories.find((s) => s.id === id);
const ids = (...list) => new Set(list);
const nobody = async () => assert.fail("nobody needs to be asked");
const silent = async () => null; // Gemini can't be asked now: the words decide alone, when they are sure
// Gemini's answer, made of the news that every report tells. (A report is named by its link: records exchange their texts)
const nameOf = (s) => s.u.split("/").at(-1);
const answer = (newsOf) => (g) => g.map(nameOf).map(newsOf).map((x, _, all) => all.indexOf(x));
const judge = (newsOf) => async (groups) => groups.map(answer(newsOf));
const allSame = judge(() => "the same");
const allNew = judge((id) => id);

test("two newspapers with the same news: one story with the newest text and time, at the first address, with both links", async () => {
  const [old, young] = [report("first", "mint", 5, "bank"), report("second", "ndtv", 1, "bank")];
  const [oldText, youngText] = [structuredClone(old), structuredClone(young)];
  const db = database(old, young);
  const count = await joinNews(db, { onSite: ids("first"), ask: silent });
  assert.deepEqual(count, { compared: 2, asked: 0, sure: 1, joined: 1, left: 0, waiting: 0 });
  const story = get(db, "first");
  assert.deepEqual([story.s, story.u, story.pub.en, story.p, story.p0, story.a.en.h], ["ok", youngText.u, "NDTV", youngText.p, oldText.p, youngText.a.en.h]);
  const bold = (v) => v.p[0][1].split("**")[1];
  const names = [oldText.a.hi.q[1], bold(oldText.a.hi), oldText.a.en.q[1], bold(oldText.a.en)].join(" · ");
  assert.deepEqual(story.also, [{ u: oldText.u, pub: oldText.pub, p: oldText.p, h: { hi: oldText.a.hi.h, en: oldText.a.en.h }, g: ["business"], m: 5, sc: "country", loc: { c: "in" }, w: names }]);
  assert.equal(story.aka, undefined, "the second one had no page yet: no address is given up");
  assert.deepEqual([get(db, "second").s, get(db, "second").dup, get(db, "second").u, get(db, "second").a.en.h], ["dup", "first", oldText.u, oldText.a.en.h], "the older text is kept, but not shown");
  // nothing is compared a second time
  assert.deepEqual(await joinNews(db, { onSite: ids("first"), ask: nobody }), { compared: 0, asked: 0, sure: 0, joined: 0, left: 0, waiting: 0 });
});

test("the two records exchange all that belongs to a newspaper's text", async () => {
  const more = ["lv", "st", "d", "th", "gh", "pr", "sg", "rd", "tr", "cfx"];
  const own = (id) => Object.fromEntries(more.map((k) => [k, `${k} of ${id}`]));
  const db = database(
    report("a", "mint", 5, "bank", { ...own("a"), loc: { c: "in", s: "up" }, sc: "state", x: "Old" }),
    report("b", "ndtv", 1, "bank", { ...own("b"), loc: { c: "in", s: "up", d: "agra" }, sc: "district", l: "hi", x: "Young", img: "https://ndtv.example/b.jpg" }),
  );
  const [old, young] = ["a", "b"].map((id) => structuredClone(get(db, id)));
  await joinNews(db, { ask: silent });
  for (const k of ["u", "src", "pub", "p", "l", "t", "x", "img", "loc", "sc", "a", ...more]) assert.deepEqual([get(db, "a")[k], get(db, "b")[k]], [young[k], old[k]], k);
  // the mark of a text that was compared, too: b is shown now, but it still waits for an answer about x
  const wait = database(report("a", "mint", 9, "bank", { ck: 2 }), report("b", "ndtv", 1, "bank"), report("x", "tv9", 5, "bank", { share: 0.6, ck: 2 }));
  const { waiting } = await joinNews(wait, { onSite: ids("a", "x"), ask: silent });
  assert.deepEqual([nameOf(get(wait, "a")), get(wait, "a").ck, get(wait, "b").ck, waiting], ["b", undefined, 2, 2]);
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
  await joinNews(db, { onSite: ids("a", "b", "x", "y"), ask: allSame });
  assert.deepEqual([get(db, "a").aka, get(db, "x").aka], [["b"], ["y", "older"]]);
  assert.deepEqual([get(db, "y").aka, get(db, "y").p0], [undefined, undefined]);
});

test("two stories that have several newspapers each become one: every report points to it", async () => {
  const db = database(report("a", "mint", 9, "bank"), report("b", "ndtv", 8, "bank"), report("x", "tv9", 7, "bank", { ck: 2 }), report("y", "toi", 6, "bank", { s: "dup", dup: "x", ck: 2 }));
  Object.assign(get(db, "x"), { also: [{ u: "https://toi.example/y", pub: PAPERS.toi, p: NOW - 6 * HOUR }], p0: NOW - 30 * HOUR });
  await joinNews(db, { ask: silent });
  assert.deepEqual(["b", "x", "y"].map((id) => [get(db, id).s, get(db, id).dup]), [["dup", "a"], ["dup", "a"], ["dup", "a"]]);
  assert.deepEqual([get(db, "a").pub.en, get(db, "a").also.map((r) => r.pub.en), get(db, "a").p0], ["Times of India", ["TV9 Bharatvarsh", "NDTV", "Mint"], NOW - 30 * HOUR]);
});

test("what the shown newspaper leaves open is filled in from another one that says it, with its name", async () => {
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

test("the report that is most like the shown one fills in the answers, not the newest; one that isn't like it fills in nothing", async () => {
  const parts = { s: "dup", dup: "a" };
  const [age, ages, days] = [["79 साल", "79 years old"], ["60 साल", "60 years old"], ["दो दिन", "Two days"]];
  const db = database(
    report("a", "ndtv", 1, "bank"),
    report("b", "mint", 2, "bank", { ...parts, share: 0.8, answers: { how_old: ages } }),
    report("c", "tv9", 5, "bank", { ...parts, answers: { how_old: age } }),
    report("d", "toi", 3, "bank", { ...parts, share: 0.4, answers: { how_long: days }, img: "https://toi.example/d.jpg" }),
  );
  const { like } = finder(db.stories);
  const [b, c, d] = ["b", "c", "d"].map((id) => like(get(db, "a"), get(db, id)));
  assert.ok(c > b && b > AGREE && AGREE > d, `${c} > ${b} > ${d}`);
  await joinNews(db, { onSite: ids("a"), ask: nobody });
  assert.deepEqual([get(db, "a").fill, get(db, "a").also.map(nameOf)], [{ q: { [q("how_old")]: { hi: age[0], en: age[1], pub: PAPERS.tv9 } } }, ["b", "d", "c"]]);
});

test("'When?' is filled in with a date rather than with a weekday or 'today', which say nothing a few days later", async () => {
  const filled = async (...whens) => {
    const parts = whens.map((when, i) => report(`r${i}`, ["mint", "tv9", "toi"][i], 3 + i, "bank", { share: 0.95 - i / 20, s: "dup", dup: "a", answers: { when: ["कब", when] } }));
    const db = database(report("a", "ndtv", 1, "bank"), ...parts);
    await joinNews(db, { onSite: ids("a"), ask: nobody });
    return get(db, "a").fill?.q[q("when")]?.en;
  };
  assert.equal(await filled("Thursday, 10:30 am", "Counting today", "25 December 2026"), "25 December 2026");
  assert.equal(await filled("Thursday", "24 **Dec** and 25", "25 December 2026"), "24 **Dec** and 25", "of two dates, that of the report that is most like the shown one");
  assert.equal(await filled("Thursday", "Today", "This week"), "Thursday", "no report has a date");
  // (for the other questions a date in "When?" says nothing)
  const age = (n, when) => ({ s: "dup", dup: "a", answers: { how_old: [`${n} साल`, `${n} years`], when: ["कब", when] } });
  const db = database(report("a", "ndtv", 1, "bank"), report("b", "mint", 3, "bank", { share: 0.95, ...age(26, "Thursday") }), report("c", "tv9", 4, "bank", { share: 0.9, ...age(27, "25 December 2026") }));
  await joinNews(db, { onSite: ids("a"), ask: nobody });
  assert.deepEqual(["when", "how_old"].map((x) => get(db, "a").fill.q[q(x)].pub.en), ["TV9 Bharatvarsh", "Mint"]);
});

test("'Where?' is not filled in from a report about another country than the one that the shown text names", async () => {
  const [INDIA, USA, NONE] = [["India", "in"], ["United States", "world"], ["", "world"]];
  const filled = async ([country, c], [other, there], before) => {
    const a = report("a", "ndtv", 1, "bank", { loc: { c }, ...(before && { fill: { q: before } }) });
    a.a.place = { country };
    const b = report("b", "mint", 3, "bank", { s: "dup", dup: "a", loc: { c: there }, answers: { where: ["यहां", "Here"] } });
    b.a.place = { country: other, local: "Here" };
    const db = database(a, b);
    await joinNews(db, { onSite: ids("a"), ask: nobody });
    return Object.values(get(db, "a").fill?.q || {}).map((x) => x.en).join();
  };
  assert.deepEqual([await filled(USA, INDIA), await filled(INDIA, USA), await filled(USA, USA), await filled(NONE, INDIA)], ["", "", "Here", "Here"]);
  // what was filled in before (another text was shown then) goes, too, but not when its report has left the database
  const before = (paper, question) => ({ [q(question)]: { hi: "पहले", en: "Before", pub: PAPERS[paper] } });
  assert.deepEqual([await filled(USA, INDIA, before("mint", "where")), await filled(USA, INDIA, before("toi", "where"))], ["", "Before"]);
  assert.equal(await filled(USA, INDIA, before("mint", "how_old")), "Before", "(only 'Where?')");
});

test("an answer that doesn't answer its question is not filled in: the next newspaper's answer is, else the gap stays", async () => {
  const [power, way] = [["45 एचपी", "45 HP"], ["594 किमी", "594 km"]];
  const part = (id, paper, share, how_far) => report(id, paper, 3, "bank", { share, s: "dup", dup: "a", answers: { how_far } });
  const entry = ([hi, en], paper) => ({ [q("how_far")]: { hi, en, pub: PAPERS[paper] } });
  const filled = async (before, ...parts) => {
    const db = database(report("a", "ndtv", 1, "bank", { fill: { q: before } }), ...parts);
    await joinNews(db, { onSite: ids("a"), ask: nobody });
    return get(db, "a").fill?.q;
  };
  assert.deepEqual(await filled({}, part("b", "mint", 0.95, power), part("c", "tv9", 0.9, way)), entry(way, "tv9"));
  assert.equal(await filled({}, part("b", "mint", 0.95, power)), undefined);
  // the same for what was filled in until now by a report that has left the database
  const silentPart = part("b", "mint", 0.95);
  assert.deepEqual([await filled(entry(power, "toi"), silentPart), await filled(entry(way, "toi"), silentPart)], [undefined, entry(way, "toi")]);
});

test("what a report has filled in goes when this report isn't like the shown one", async () => {
  const odd = report("d", "toi", 3, "bank", { s: "dup", dup: "a", share: 0.3, answers: { how_long: ["दो दिन", "Two days"] }, img: "https://toi.example/d.jpg" });
  const fill = { q: { [q("how_long")]: { hi: "दो दिन", en: "Two days", pub: PAPERS.toi } }, img: { u: odd.img, pub: PAPERS.toi } };
  const db = database(report("a", "ndtv", 1, "bank", { fill }), odd);
  await joinNews(db, { onSite: ids("a"), ask: nobody });
  assert.deepEqual([get(db, "a").fill, get(db, "a").also.map(nameOf)], [undefined, ["d"]]);
});

test("a story with a report from a day that has left the 7 newest days: what this report filled in stays", async () => {
  const [age, days] = [["79 साल", "79 years old"], ["दो दिन", "Two days"]];
  const parts = { s: "dup", dup: "a" };
  const fill = { q: { [q("how_old")]: { hi: age[0], en: age[1], pub: PAPERS.mint } }, img: { u: "https://mint.example/b.jpg", pub: PAPERS.mint } };
  const db = database(
    report("a", "ndtv", 1, "bank", { fill: structuredClone(fill), p0: NOW - 30 * HOUR }),
    report("b", "mint", 30, "bank", { ...parts, answers: { how_old: age }, img: fill.img.u }),
    report("c", "tv9", 5, "bank", { ...parts, answers: { how_long: days } }),
  );
  await joinNews(db, { onSite: ids("a"), since: NOW - 24 * HOUR, ask: nobody });
  assert.deepEqual([get(db, "a").fill, get(db, "a").also.map(nameOf)], [{ q: { ...fill.q, [q("how_long")]: { hi: days[0], en: days[1], pub: PAPERS.tv9 } }, img: fill.img }, ["c", "b"]]);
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
  await joinNews(two, { onSite: ids("a", "x"), ask: silent });
  assert.deepEqual(get(two, "a").fill, { q: { [q("how_long")]: long, [q("how_old")]: age }, img: photo });
});

test("the names in another newspaper's text stay with its link: the search and the Stocks box find the story by them", async () => {
  const names = async (more) => {
    const db = database(report("a", "mint", 9, "bank", more), report("b", "ndtv", 6, "bank"));
    const { hi, en } = structuredClone(get(db, "a").a);
    await joinNews(db, { ask: allSame });
    return { w: get(db, "a").also[0].w.split(" · "), hi, en };
  };
  const answers = { who: ["एसके करहले", "SK Karhale and 2 others"], whose: ["जानकारी नहीं", "Tata Steel's plant, and the Bank of India"], where: ["आगरा", "Agra"], when: ["शुक्रवार", "On Friday"], how: ["जानकारी नहीं", "By road"] };
  const now = await names({ answers });
  for (const x of ["एसके करहले", "SK Karhale and 2 others", "Tata Steel's", "Bank", "India", now.en.p[0][1].split("**")[1], now.hi.p[0][1].split("**")[1]]) assert.ok(now.w.includes(x), x);
  assert.doesNotMatch(now.w.join(), /Agra|Friday|जानकारी|Not mentioned/, "place and day are not names");
  assert.doesNotMatch((await names({ answers: { ...answers, who: [NONE.hi, NONE.en] } })).w.join(), /जानकारी|Not mentioned/);
  const before = await names({ answers, points: 0 });
  assert.ok(before.w.includes(before.hi.q[0]) && before.w.includes(before.en.q[0]), "a story in the old form has no bold words: its answer to What?");
});

test("a newer report in the old form (without the paragraph) or with unreadable Hindi does not replace the text", async () => {
  const db = database(report("a", "mint", 9, "bank"), report("b", "ndtv", 6, "bank", { points: 0 }));
  await joinNews(db, { ask: silent });
  assert.deepEqual([get(db, "a").pub.en, get(db, "a").also.map((r) => r.pub.en)], ["Mint", ["NDTV"]]);
  const bad = database(report("a", "mint", 9, "bank"), report("b", "ndtv", 6, "bank", { bad: 1 }));
  assert.equal((await joinNews(bad, { ask: nobody })).joined, 0, "(it is written again first)");
  assert.equal(get(bad, "b").ck, undefined);
});

test("nobody can read the Hindi of the shown report: another newspaper's text goes in front, and the link to this one stays", async () => {
  // a is the newest, and it is shown with broken Hindi; b and c tell the same news
  const make = (...goods) => {
    const a = report("a", "toi", 1, "bank", { bad: 1, tr: 3, ck: 2 });
    const parts = goods.map(([id, paper, ago]) => report(id, paper, ago, "bank", { s: "dup", dup: "a", ck: 2 }));
    Object.assign(a, { p0: Math.min(...[a, ...parts].map((s) => s.p)), also: parts.map(({ u, pub, p }) => ({ u, pub, p })) });
    return database(a, ...parts);
  };
  const [b, c] = [["b", "mint", 9], ["c", "ndtv", 5]];
  const db = make(b, c);
  const broken = structuredClone(get(db, "a"));
  await joinNews(db, { onSite: ids("a"), ask: nobody });
  const story = get(db, "a");
  assert.deepEqual([nameOf(story), story.bad, story.tr, story.also.map(nameOf)], ["c", undefined, 1, ["a", "b"]], "the newest of those that can be read");
  assert.deepEqual([get(db, "c").u, get(db, "c").bad, get(db, "c").dup], [broken.u, 1, "a"]);
  // the search finds the story by this report, too, but not by letters that nobody can read
  const { h, w } = story.also[0];
  assert.deepEqual(h, { hi: broken.a.en.h, en: broken.a.en.h });
  assert.ok(w.includes(broken.a.en.q[1]) && !w.includes(broken.a.hi.q[1]), w);
  const before = structuredClone(db.stories);
  await joinNews(db, { onSite: ids("a"), ask: nobody });
  assert.deepEqual(db.stories, before);
  // one other text is enough, and the next report finds the story by it
  const next = make(b);
  next.stories.push(report("n", "tv9", 0.5, "bank"));
  await joinNews(next, { onSite: ids("a"), ask: allSame });
  assert.deepEqual([get(next, "n").dup, nameOf(get(next, "a"))], ["a", "n"]);
  // without one it stays (the robot writes it again), and so do the stories of the editor and the older days
  const shown = async (x, more) => (await joinNews(x, { onSite: ids("a"), ask: nobody, ...more }), nameOf(get(x, "a")));
  assert.deepEqual([await shown(make(b)), await shown(make()), await shown(make(b), { leave: ids("a") }), await shown(make(b), { gone: ids("a") })], ["b", "a", "a", "a"]);
  const old = make(["b", "mint", 2]);
  get(old, "a").p = NOW - 30 * HOUR;
  assert.equal(await shown(old, { since: NOW - 24 * HOUR }), "a");
});

test("Gemini decides: only the same news is joined, the next step of the matter stays a story of its own", async () => {
  const db = database(report("theft", "mint", 9, "theft", { share: 0.6 }), report("again", "ndtv", 8, "theft", { share: 0.6 }), report("arrest", "tv9", 2, "theft", { share: 0.6 }));
  const { like } = finder(db.stories);
  const sure = like(get(db, "again"), get(db, "theft"));
  assert.ok(sure > AGREE && sure < SURE, `a doubtful pair (${sure})`);
  const asked = [];
  const count = await joinNews(db, { ask: async (groups) => (asked.push(groups.map((g) => g.map(nameOf))), groups.map(answer((id) => (id === "arrest" ? "arrest" : "theft")))) });
  assert.deepEqual(asked, [[["theft", "again", "arrest"]], [["arrest", "again", "theft"]]], "all three in one group, first in the order of time, then the other way round");
  assert.deepEqual([count, get(db, "theft").s, get(db, "again").s, get(db, "arrest").s], [{ compared: 3, asked: 2, sure: 0, joined: 1, left: 0, waiting: 0 }, "ok", "dup", "ok"]);
  assert.equal(get(db, "theft").pub.en, "NDTV");
  assert.deepEqual(await joinNews(db, { ask: nobody }), { compared: 0, asked: 0, sure: 0, joined: 0, left: 0, waiting: 0 }, "nobody is asked a second time");
});

test("nearly the same words, but another piece of news: Gemini is asked about the sure ones, too, and it decides", async () => {
  const make = () => database(report("bjp", "mint", 9, "manifesto"), report("congress", "ndtv", 6, "manifesto"));
  const db = make();
  const count = await joinNews(db, { onSite: ids("bjp"), ask: allNew });
  assert.deepEqual([count.sure, count.asked, count.joined, get(db, "congress").s, get(db, "congress").ck], [0, 2, 0, "ok", 2]);
  // the words count as one opinion for the same news: one answer more is enough
  assert.deepEqual([await joinNews(make(), { ask: allSame })].map((c) => [c.asked, c.joined, c.sure]), [[1, 1, 0]]);
  // no answer: the words alone, when they are sure
  assert.equal((await joinNews(make(), { onSite: ids("bjp", "congress"), ask: silent })).sure, 1);
  // Google refuses this question for ever: the words decide, and it is never asked again
  const [sure, doubt] = [make(), database(report("a", "mint", 9, "bank", { share: 0.6 }), report("b", "ndtv", 8, "bank", { share: 0.6 }))];
  for (const [x, joined] of [[sure, 1], [doubt, 0]]) {
    const { waiting, ...done } = await joinNews(x, { ask: async (groups) => groups.map(() => "words") });
    assert.deepEqual([done.asked, done.joined, waiting], [1, joined, 0]);
    assert.equal((await joinNews(x, { ask: nobody })).joined, 0);
  }
});

test("nearly the same words, and Gemini's only answer was 'another news': the words don't join them against it", async () => {
  const db = database(report("bjp", "mint", 9, "manifesto"), report("congress", "ndtv", 6, "manifesto"));
  let left = 1; // (then the time or the limit is over)
  const count = await joinNews(db, { onSite: ids("bjp"), ask: async (groups) => (left-- > 0 ? allNew(groups) : null) });
  assert.deepEqual([count.asked, count.sure, count.joined, count.waiting, get(db, "congress").s], [1, 0, 0, 2, "ok"]);
});

test("very many stories are alike: the 40 that are most alike are looked at", () => {
  const crowd = Array.from({ length: 60 }, (_, i) => report(`c${i}`, Object.keys(PAPERS)[i % 4], 2 + i / 10, "bank", { share: 0.5 }));
  const list = [report("a", "mint", 5, "bank", { share: 0.9 }), ...crowd, report("b", "ndtv", 1, "bank", { share: 0.9 }), ...others(500)];
  const found = finder(list).closest(list.find((s) => s.id === "b"));
  assert.deepEqual([found.length, found[0].story.id], [40, "a"]);
});

test("the words are far apart: nobody is asked for their sake", async () => {
  const [a, b, c] = [report("a", "mint", 9, "bank", { share: 0.3 }), report("b", "ndtv", 8, "bank", { share: 0.3 }), report("c", "tv9", 7, "bank", { share: 0.6 })];
  const { like } = finder(database(a, b, c).stories);
  for (const x of [like(a, b), like(a, c)]) assert.ok(x > 0 && x < AGREE, `${x}`);
  const count = await joinNews(database(a, b), { ask: nobody });
  assert.deepEqual([count.compared, count.waiting, count.joined, b.ck], [2, 0, 0, 2]);
});

test("the same news on the pages of two districts: Gemini is asked when only the places differ, and the words never join them alone", async () => {
  // Amar Ujala, 2 January 2027: "FIR against VDO and fireman in disproportionate assets case" (Prayagraj) and, five minutes
  // before, "Cases against VDO and firefighter for disproportionate assets" (Kaushambi): 0.41 alike, 0.88 without the places
  const make = (share) => ["prayagraj", "kaushambi"].map((d, i) => report("ab"[i], "mint", 9 - i, "bank", { share, loc: { c: "in", s: "up", d }, sc: "district" }));
  const run = async (share, ask) => {
    const db = database(...make(share));
    const { asked, sure, waiting } = await joinNews(db, { ask });
    return [asked, sure, waiting, get(db, "b").s].join();
  };
  const [a, b] = make(0.65);
  const { like } = finder(database(a, b).stories);
  assert.ok(like(a, b) < AGREE && like(a, b, true) > ANYWHERE, `${like(a, b)}, ${like(a, b, true)}`);
  assert.deepEqual([await run(0.65, allSame), await run(0.65, allNew)], ["2,0,0,dup", "2,0,0,ok"]);
  assert.deepEqual([await run(0.65, silent), await run(0.65, async (groups) => groups.map(() => "words"))], ["0,0,2,ok", "1,0,0,ok"]);
  // "Congress celebrates 141st foundation day" in Jamtara and in Jawali: 0.78 without the places
  assert.equal(await run(0.6, nobody), "0,0,0,ok");
});

test("no answer: the story waits for the next run, and the new ones go first then", async () => {
  const db = database(report("a", "mint", 9, "bank", { share: 0.6 }), report("b", "ndtv", 8, "bank", { share: 0.6 }), report("x", "mint", 3, "flood", { share: 0.6 }), report("y", "ndtv", 2, "flood", { share: 0.6 }));
  assert.equal((await joinNews(db, { ask: silent })).waiting, 4);
  assert.deepEqual(["a", "b", "x", "y"].map((id) => get(db, id).ck), [undefined, undefined, undefined, undefined]);
  // one of the two groups gets no answer: it is not asked about again in this run (the other one is, for the second answer)
  const seen = [];
  const count = await joinNews(db, { onSite: ids("a", "x", "y"), ask: async (groups, isSaved) => (seen.push([groups.map((g) => g.map(nameOf).join()), isSaved]), groups.map((g) => (g.some((s) => nameOf(s) === "a") ? [0, 0] : null))) });
  assert.deepEqual(seen, [[["a,b", "x,y"], false], [["b,a"], false]], "b is new, x and y are on the website already");
  assert.deepEqual([count.joined, count.waiting, get(db, "b").dup, get(db, "y").ck], [1, 2, "a", undefined]);
  const last = [];
  await joinNews(db, { onSite: ids("a", "x", "y"), ask: async (groups, isSaved) => (last.push(isSaved), groups.map(answer((id) => id))) });
  assert.deepEqual([last, get(db, "y").s, get(db, "y").ck], [[true, true], "ok", 2]);
});

test("no time is left for the saved stories: the new ones are asked about to the end", async () => {
  const pairs = Array.from({ length: 120 }, (_, i) => [report(`s${i}`, "mint", 9, `old ${i}`, { share: 0.6 }), report(`t${i}`, "ndtv", 6, `old ${i}`, { share: 0.6 })]).flat();
  const db = database(...pairs, report("a", "mint", 5, "bank", { share: 0.6 }), report("b", "ndtv", 1, "bank", { share: 0.6 }));
  const asked = [];
  const ask = async (groups, isSaved) => {
    asked.push(isSaved);
    return isSaved ? null : allSame(groups);
  };
  const { waiting } = await joinNews(db, { onSite: ids("a", ...pairs.map((s) => s.id)), ask });
  assert.deepEqual([get(db, "b").dup, asked], ["a", [false, true, false]]);
  assert.equal(waiting, 240, "the saved ones wait for the next run");
});

test("the questions about saved stories: the day that leaves next goes first, then the biggest", async () => {
  const pair = (topic, ago) => [report(`${topic}1`, "mint", ago + 1, topic, { share: 0.6 }), report(`${topic}2`, "ndtv", ago, topic, { share: 0.6 })];
  const db = database(...pair("bank", 40), ...pair("vote", 3), report("vote3", "tv9", 4, "vote", { share: 0.6 }), ...pair("fair", 9), ...pair("game", 12));
  const seen = [];
  const onSite = ids(...db.stories.map((s) => s.id).filter((id) => id !== "fair2")); // (fair2 is new)
  await joinNews(db, { onSite, since: NOW - 50 * HOUR, ask: async (groups) => (seen.push(...groups.map((g) => nameOf(g[0]))), null) });
  assert.deepEqual(seen, ["fair1", "bank1", "vote1", "game1"]);
});

test("small groups: a big one makes Gemini careless. What doesn't fit in is asked about in the next round", async () => {
  // 20 reports of the same news come in at once
  const db = { stories: [...Array.from({ length: 20 }, (_, i) => report(`r${i}`, Object.keys(PAPERS)[i % 4], 1 + i / 4, "bank", { share: 0.8 })), ...others(200)] };
  const rounds = [];
  const count = await joinNews(db, { ask: async (groups) => (rounds.push(groups.map((g) => g.length)), groups.map(answer(() => "the same"))) });
  assert.ok(rounds.flat().every((n) => n > 1 && n <= 16), JSON.stringify(rounds));
  assert.deepEqual([rounds[0].length > 1, rounds.length > 1, count.joined, count.waiting, db.stories.filter((s) => s.s === "ok").length], [true, true, 19, 0, 201], JSON.stringify(rounds));
  // a new report: a few reports of the big story are enough
  const seen = [];
  db.stories.push(report("late", "mint", 0.5, "bank", { share: 0.8 }));
  await joinNews(db, { ask: async (groups) => (seen.push(...groups.map((g) => g.map(nameOf))), groups.map(answer(() => "the same"))) });
  assert.deepEqual([seen.length, ...seen.map((g) => [g.length, g.includes("late")]), db.stories.filter((s) => s.s === "ok").length], [2, [6, true], [6, true], 201]);
});

test("many groups: at most 50 reports in one question, and no more questions than necessary", async () => {
  const pairs = Array.from({ length: 60 }, (_, i) => [report(`x${i}`, "mint", 5, `topic ${i}`, { share: 0.6 }), report(`y${i}`, "ndtv", 1, `topic ${i}`, { share: 0.6 })]).flat();
  const sizes = [];
  await joinNews(database(...pairs), { ask: async (groups) => (sizes.push(groups.flat().length), groups.map(() => null)) });
  assert.deepEqual(sizes, [50, 50, 20]);
});

test("two stories with several reports: that of most of its reports is a story's news, in doubt that of its middle", async () => {
  const run = async (news) => {
    const make = (id, paper, ago, more) => report(id, paper, ago, "bank", { share: 0.7, ck: 2, ...more });
    const db = database(make("a", "mint", 9), make("b", "ndtv", 8, { s: "dup", dup: "a" }), make("c", "tv9", 7, { s: "dup", dup: "a" }), make("x", "toi", 5), report("y", "mint", 4, "bank", { share: 0.7, s: "dup", dup: "x" }));
    await joinNews(db, { onSite: ids("a", "x"), ask: judge((id) => news[id]) });
    return get(db, "x").s;
  };
  assert.equal(await run({ a: "theft", b: "theft", c: "arrest", x: "theft", y: "theft" }), "dup");
  assert.equal(await run({ a: "arrest", b: "arrest", c: "theft", x: "theft", y: "theft" }), "ok");
  // one says so, one does not: the shown one of the two (y, the newest)
  assert.equal(await run({ a: "theft", b: "theft", c: "theft", x: "theft", y: "arrest" }), "ok");
  assert.equal(await run({ a: "theft", b: "theft", c: "theft", x: "arrest", y: "theft" }), "dup");
  // the one in the middle says something else than both others: the two decide, whichever of the three is the oldest
  for (const [m, b, c] of [[9, 8, 7], [8, 9, 7], [7, 9, 8]]) {
    const part = { share: 0.6, s: "dup", dup: "m", ck: 2 };
    const db = database(report("m", "mint", m, "bank", { share: 0.9, ck: 2 }), report("b", "ndtv", b, "bank", part), report("c", "tv9", c, "bank", part), report("x", "toi", 5, "bank", { share: 0.7 }));
    await joinNews(db, { onSite: ids("m"), ask: judge((id) => (id === "m" ? "arrest" : "theft")) });
    assert.equal(get(db, "x").dup, "m", `the one in the middle came out ${m} hours ago`);
  }
});

test("one answer alone is often wrong: two that agree decide, else a third one", async () => {
  const run = async (...said) => {
    const db = database(report("a", "mint", 9, "bank", { share: 0.6 }), report("b", "ndtv", 8, "bank", { share: 0.6 }));
    let n = 0;
    await joinNews(db, { ask: async (groups) => groups.map(answer((id) => (said[n] === "same" ? "one" : id))).map((x, _, all) => (n += 1 / all.length, x)) });
    return [n, get(db, "b").s, get(db, "b").ck];
  };
  assert.deepEqual(await run("same", "same"), [2, "dup", 2]);
  assert.deepEqual(await run("other", "other"), [2, "ok", 2]);
  assert.deepEqual(await run("other", "same", "same"), [3, "dup", 2]);
  assert.deepEqual(await run("same", "other", "other"), [3, "ok", 2]);
  // Google's limit is reached after the first answer: it is kept, and the next run needs only one more
  const db = database(report("a", "mint", 9, "bank", { share: 0.6 }), report("b", "ndtv", 8, "bank", { share: 0.6 }));
  let left = 1;
  assert.equal((await joinNews(db, { ask: async (groups) => (left-- > 0 ? allSame(groups) : null) })).waiting, 2);
  left = 1;
  assert.equal((await joinNews(db, { ask: async (groups) => (left-- > 0 ? allSame(groups) : null) })).joined, 1);
});

test("big news: three answers for the same are enough, also against more others, when the reports of both came out side by side", async () => {
  // two stories with reports of so many hours ago, and how often Gemini has called them the same news and another one until now
  const run = async (mine, theirs, same, other) => {
    const story = (id, hours, seen) => hours.map((ago, i) => report(`${id}${i || ""}`, Object.keys(PAPERS)[i], ago, "bank", { share: 0.7, ck: 2, ...(i ? { s: "dup", dup: id } : { seen }) }));
    const db = database(...story("a", mine, { x: [4, same, other] }), ...story("x", theirs, {}));
    const count = await joinNews(db, { onSite: ids("a", "x"), ask: nobody });
    return [count.joined, count.sure, get(db, "x").s].join();
  };
  // "Opposition questions new Delimitation Commission head", "Delimitation panel sparks political storm over picks"
  assert.equal(await run([20, 16, 12], [19, 15, 11], 8, 18), "1,0,dup");
  assert.equal(await run([20, 16, 12], [19, 15, 11], 3, 18), "1,0,dup");
  assert.equal(await run([20, 16, 12], [19, 15, 11], 2, 9), "0,0,ok", "two answers are not enough against more others");
  // "Ex-judge Satish Chandra Sharma heads Delimitation Commission" and "Opposition questions …" (1 and 35): one in seven at least
  assert.equal(await run([20, 16, 12], [19, 15, 11], 3, 19), "0,0,ok", "after many answers a few are wrong by chance");
  // "Ex-judge Satish Chandra Sharma heads Delimitation Commission", and later "Satish Sharma takes charge of Delimitation Commission"
  for (const [first, then] of [[[20, 18, 16], [14, 12, 10]], [[14, 12, 10], [20, 18, 16]]]) assert.equal(await run(first, then, 6, 18), "0,0,ok", "the next step of the matter");
  // of two reports each: three of four pairs in the same order are still side by side. More are not (here 7 of 9)
  assert.deepEqual([await run([20, 12], [19, 11], 3, 9), await run([20, 16, 12], [19, 11, 10], 3, 9)], ["1,0,dup", "0,0,ok"]);
});

test("two stories stand in one group only because of a third one: when Gemini calls them the same, this counts, too", async () => {
  // "a" and "c" have one headline in common ("hi": 0.18 alike, "en": 0.10, that is hardly anything), "b" has something of both
  for (const [l, together] of [["hi", true], ["en", false]]) {
    const [a, b, c] = [report("a", "mint", 9, "bank"), report("b", "ndtv", 7, "bank"), report("c", "tv9", 5, "loan")];
    c.a[l].h = a.a[l].h;
    for (const k of ["hi", "en"]) Object.assign(b.a[k], { h: c.a[k].h, q: c.a[k].q });
    const db = database(a, b, c);
    const { like } = finder(db.stories);
    assert.ok(like(a, b) > AGREE && like(b, c) > AGREE && like(a, c) < AGREE);
    assert.equal(like(a, c) > 0.15, together);
    const asked = [];
    const ask = async (groups) => {
      asked.push(...groups.map((g) => g.map(nameOf).sort().join("")));
      return judge((id) => (id === "b" ? "the next step" : "the theft"))(groups);
    };
    await joinNews(db, { onSite: ids("a", "b", "c"), ask });
    assert.deepEqual([asked, get(db, "b").s, get(db, "c").s, nameOf(get(db, "a"))], [["abc", "abc"], "ok", together ? "dup" : "ok", together ? "c" : "a"]);
    // (Gemini never answers about this group: then the words decide, but only about those that are alike)
    const other = database(...[a, b, c].map((s) => structuredClone(Object.assign(s, { s: "ok" }))));
    for (const s of other.stories) for (const k of ["also", "fill", "aka", "p0", "seen", "dup", "ck"]) delete s[k];
    await joinNews(other, { onSite: ids("a", "b", "c"), ask: async (groups) => groups.map(() => "words") });
    const compared = other.stories.flatMap((s) => Object.keys(s.seen || {}).map((id) => [nameOf(s), nameOf(other.stories.find((x) => x.id === id))].sort().join("")));
    assert.ok(!compared.includes("ac"), String(compared));
  }
});

test("two stories that were told apart: every later answer counts, too, and when they have doubled (and have three reports more), all starts anew", async () => {
  const make = (id, ago) => report(id, "mint", ago, "bank", { share: 0.7 });
  const start = async () => {
    const db = database(make("a", 20), make("x", 19));
    await joinNews(db, { ask: allNew });
    assert.deepEqual([get(db, "a").seen || {}, get(db, "x").seen || {}].map((s) => Object.values(s)).flat(), [[2, 0, 2]], "two reports, no answer for the same news, two for another one");
    assert.equal((await joinNews(db, { ask: nobody })).asked, 0);
    return db;
  };
  const mine = judge((id) => id[0]);
  const run = async (db, ask, ...more) => {
    let n = 0;
    db.stories.push(...more);
    await joinNews(db, { onSite: ids("a", "x"), ask: async (groups) => (n++, ask(groups, n)) });
    return [n, db.stories.filter((s) => s.s === "ok" && /^[ax]/.test(s.id)).length];
  };
  // a third report is compared with both. Its two answers say that all three are the same: two against two about the old ones
  const one = await start();
  assert.deepEqual(await run(one, allSame, make("a2", 18)), [2, 2]);
  assert.deepEqual(await run(one, allSame), [0, 2], "nobody is asked for the sake of the two");
  assert.deepEqual(await run(one, allSame, make("a3", 17)), [2, 1], "the next report: one more answer for them puts it right");
  // when Gemini goes on telling them apart, they stay apart
  const two = await start();
  assert.deepEqual([await run(two, mine, make("a2", 18)), await run(two, mine, make("a3", 17))], [[2, 2], [2, 2]]);
  // three more reports at once (five in all: the two stories have doubled): then the old answers count no more
  const three = await start();
  assert.deepEqual(await run(three, (groups, n) => (n > 2 ? allSame : mine)(groups), make("a2", 18), make("a3", 17), make("a4", 16)), [4, 1]);
  // four reports when they were told apart: seven are not enough, but eight are
  const grown = async (n) => {
    const parts = Array.from({ length: n - 2 }, (_, i) => report(`a${i}`, "tv9", 19 - i / 2, "bank", { share: 0.7, ck: 2, s: "dup", dup: "a" }));
    const db = database(report("a", "mint", 20, "bank", { share: 0.7, ck: 2, seen: { x: [4, 0, 2] } }), report("x", "ndtv", 12, "bank", { share: 0.7, ck: 2 }), ...parts);
    return (await joinNews(db, { onSite: ids("a", "x"), ask: allNew })).asked > 0;
  };
  assert.deepEqual([await grown(7), await grown(8)], [false, true]);
  // … also when the others came in one by one: it counts how many they had when they were told apart
  const slow = await start();
  assert.deepEqual([await run(slow, mine, make("a2", 18)), await run(slow, mine, make("a3", 17)), await run(slow, (groups, n) => (n > 2 ? allSame : mine)(groups), make("a4", 16))], [[2, 2], [2, 2], [4, 1]]);
  // a story that has left the database is forgotten
  const old = database(report("a", "mint", 9, "bank", { seen: { gone: [4, 0, 2] } }));
  await joinNews(old, { ask: nobody });
  assert.deepEqual(get(old, "a").seen, {});
});

test("what a story was compared with is still known when it becomes a part of another one", async () => {
  // b and x were told apart by two answers, and one of the two remembers it
  for (const seen of [{ b: { x: [2, 0, 2] } }, { x: { b: [2, 0, 2] } }]) {
    const db = database(report("a", "mint", 9, "bank"), report("b", "ndtv", 8, "bank", { seen: seen.b || {} }), report("x", "tv9", 7, "bank", { share: 0.6, seen: seen.x || {}, ck: 2 }));
    await joinNews(db, { onSite: ids("a", "b", "x"), ask: silent }); // (a and b have the same words)
    await joinNews(db, { onSite: ids("a", "b", "x"), ask: nobody });
    assert.deepEqual([get(db, "b").dup, get(db, "x").s], ["a", "ok"]);
  }
});

test("stories that the editor corrected, and those that leave the last 7 days, stay as they are", async () => {
  const db = database(report("a", "mint", 9, "bank"), report("b", "ndtv", 6, "bank"), report("x", "mint", 30, "flood"), report("y", "ndtv", 20, "flood"));
  const count = await joinNews(db, { leave: ids("a"), since: NOW - 24 * HOUR, ask: nobody });
  assert.equal(count.joined, 0);
  assert.deepEqual(["a", "b", "x", "y"].map((id) => get(db, id).s), ["ok", "ok", "ok", "ok"]);
  // … also when Gemini has called it the same news before
  for (const more of [{ leave: ids("x") }, { since: NOW - 7 * HOUR }]) {
    const known = database(report("a", "mint", 5, "bank", { share: 0.6, seen: { x: [2, 1, 0] } }), report("x", "ndtv", 8, "bank", { share: 0.6 }));
    await joinNews(known, { onSite: ids("a", "x"), ask: nobody, ...more });
    assert.deepEqual(["a", "x"].map((id) => get(known, id).s), ["ok", "ok"], Object.keys(more).join());
  }
});

test("a story is written again because its text told other news: it keeps its address, and the reports of the other news leave it", async () => {
  // a's text told the news of the polls until now, like b and c. Its newspaper's article is about a fraud
  const old = { s: "dup", dup: "a", ck: 2 };
  const wrong = () => {
    const [a, b, c] = [report("a", "mint", 9, "fraud", { alone: 1, seen: { x: [3, 1, 0] } }), report("b", "ndtv", 7, "polls", old), report("c", "tv9", 6, "polls", old)];
    const fill = { q: { [q("how_old")]: { hi: "79", en: "79", pub: b.pub } } };
    return [Object.assign(a, { p0: a.p, aka: ["b"], fill, also: [c, b].map((s) => ({ u: s.u, pub: s.pub, p: s.p })) }), b, c];
  };
  const x = () => report("x", "toi", 5, "polls", { share: 0.6, ck: 2, seen: { a: [3, 1, 0], other1: [2, 0, 1] } });
  for (const leave of [ids(), ids("a")]) {
    const db = database(...wrong(), x());
    await joinNews(db, { onSite: ids("a", "x"), leave, ask: silent });
    const [a, b, c] = ["a", "b", "c"].map((id) => get(db, id));
    assert.deepEqual([a.s, nameOf(a), a.also, a.p0, a.aka, a.fill, a.seen, a.alone], ["ok", "a", undefined, undefined, undefined, undefined, undefined, undefined], "nothing of the polls is left in it");
    assert.deepEqual([b.s, c.s, c.dup, nameOf(b), b.also.map(nameOf)], ["ok", "dup", "b", "c", ["b"]], "the two reports about the polls are one story at the address of the first one");
    assert.deepEqual(get(db, "x").seen, { other1: [2, 0, 1] }, "the answers about the wrong text are forgotten");
  }
  // alone in its story: only the answers go
  const [a] = wrong();
  for (const k of ["p0", "aka", "fill", "also"]) delete a[k];
  const single = database(a, x());
  await joinNews(single, { onSite: ids("a", "x"), ask: silent });
  assert.deepEqual([nameOf(a), a.seen, a.alone, get(single, "x").seen], ["a", undefined, undefined, { other1: [2, 0, 1] }]);
  // the new text tells the same news as another report there: this one stays
  const db = database(...wrong().slice(0, 2), report("c", "tv9", 6, "fraud", old));
  await joinNews(db, { onSite: ids("a"), leave: ids("a"), ask: silent });
  const polls = db.stories.find((s) => nameOf(s) === "b");
  assert.deepEqual([nameOf(get(db, "a")), get(db, "a").also.map(nameOf), polls.s, polls.also], ["c", ["a"], "ok", undefined], "(the newer one is shown, as always)");
});

test("a report that was never written, because it had the same title, is a part of its story, too", async () => {
  const twin = report("twin", "toi", 4, "bank", { s: "dup", dup: "a" });
  delete twin.a;
  const db = database(report("a", "mint", 5, "bank"), twin, report("b", "ndtv", 1, "bank"));
  assert.equal((await joinNews(db, { onSite: ids("a"), ask: silent })).joined, 1);
  assert.deepEqual([get(db, "a").pub.en, get(db, "a").also.map(nameOf)], ["NDTV", ["a"]]);
});

test("news that the editor removed: a new report of it stays away, too; what is on the website stays there", async () => {
  const run = async (news, ...stories) => {
    const db = database(report("bad", "mint", 9, "bank", { share: 0.6 }), ...stories);
    const before = structuredClone(get(db, "bad"));
    const asked = [];
    await joinNews(db, { onSite: ids("bad", "saved"), gone: ids("bad"), ask: async (groups) => (asked.push(...groups.map((g) => g.map(nameOf).sort().join())), groups.map(answer((id) => news[id]))) });
    assert.deepEqual(get(db, "bad"), before, "the removed story stays as it is");
    return [asked[0], ...stories.map(({ id }) => (get(db, id).s === "dup" ? get(db, id).dup : "own"))];
  };
  const make = () => [report("saved", "ndtv", 8, "bank", { share: 0.6, ck: 2 }), report("late", "tv9", 1, "bank", { share: 0.6 }), report("later", "toi", 0.5, "bank", { share: 0.6 })];
  const all = "bad,late,later,saved";
  assert.deepEqual(await run({ bad: 1, late: 1, later: 1, saved: 2 }, ...make()), [all, "own", "bad", "bad"], "the same news as the removed one");
  assert.deepEqual(await run({ bad: 1, late: 1, later: 2, saved: 3 }, ...make()), [all, "own", "bad", "own"], "the next step after the removed news is news of its own");
  assert.deepEqual(await run({ bad: 1, late: 2, later: 3, saved: 4 }, ...make()), [all, "own", "own", "own"]);
  assert.deepEqual(await run({ bad: 1, late: 1, later: 1, saved: 1 }, ...make()), [all, "own", "saved", "saved"], "the editor has left another story with this news: they are a part of that one");
  // two new ones that are one story already
  const [first, second] = [report("first", "tv9", 2, "bank", { share: 0.6 }), report("second", "toi", 1, "bank", { share: 0.6, s: "dup", dup: "first", ck: 2 })];
  Object.assign(first, { also: [{ u: second.u, pub: second.pub, p: second.p }], p0: first.p });
  assert.deepEqual([await run({ bad: 1, first: 1, second: 1 }, first, second), first.also, first.p0], [["bad,first,second", "bad", "bad"], undefined, undefined]);
  // both are on the website, and the editor has removed one of them: the other one stays, and nobody is asked
  for (const bad of ["bad", "zbad"]) {
    const db = database(report(bad, "mint", 9, "bank"), report("saved", "ndtv", 8, "bank"));
    await joinNews(db, { onSite: ids(bad, "saved"), gone: ids(bad), ask: nobody });
    assert.deepEqual([get(db, "saved").s, get(db, bad).s], ["ok", "ok"], "whatever their addresses are");
  }
  // Gemini can't be asked: the words hide it, when they are sure
  const sure = database(report("bad", "mint", 9, "bank"), report("late", "tv9", 1, "bank"));
  await joinNews(sure, { onSite: ids("bad"), gone: ids("bad"), ask: silent });
  assert.deepEqual([get(sure, "late").s, get(sure, "late").dup, get(sure, "bad").also], ["dup", "bad", undefined]);
});

test("a new report of removed news gets no answer in its first run: it is hidden in a later one, but not what was on the website before", async () => {
  const make = () => database(report("bad", "mint", 9, "bank", { share: 0.6, ck: 2 }), report("saved", "toi", 8, "bank", { share: 0.6 }), report("late", "ndtv", 1, "bank", { share: 0.6 }));
  const run = async (db, onSite, ask) => {
    await joinNews(db, { onSite: ids(...onSite), gone: ids("bad"), ask });
    return ["late", "saved"].map((id) => get(db, id).dup || "own");
  };
  const theSame = judge((id) => (id === "saved" ? "another news" : "the same"));
  const once = (n = 1) => async (groups) => (n-- > 0 ? theSame(groups) : null); // (one answer is not enough)
  for (const ask of [silent, once(), async (groups) => groups.map(() => null)]) {
    const db = make();
    assert.deepEqual(await run(db, ["bad", "saved"], ask), ["own", "own"]);
    assert.deepEqual(await run(db, ["bad", "saved", "late"], silent), ["own", "own"], "no answer again");
    const asked = [];
    assert.deepEqual(await run(db, ["bad", "saved", "late"], (groups, isSaved) => (asked.push(isSaved), theSame(groups))), ["bad", "own"]);
    assert.ok(asked.length && !asked.includes(true), "it goes first, like a new one");
    assert.ok(!db.stories.some((s) => s.late), "the mark goes");
  }
  // Gemini calls it another news: it stays, and nobody is asked again
  const other = make();
  await run(other, ["bad", "saved"], silent);
  assert.deepEqual(await run(other, ["bad", "saved", "late"], allNew), ["own", "own"]);
  assert.deepEqual([await run(other, ["bad", "saved", "late"], nobody), get(other, "late").late], [["own", "own"], undefined]);
  // Gemini calls all three the same news: it belongs to the story that was on the website before, and both stay there
  const both = make();
  await run(both, ["bad", "saved"], silent);
  get(both, "late").f = NOW - 30 * HOUR; // (found before the saved one: the story keeps its address)
  assert.deepEqual(await run(both, ["bad", "saved", "late"], allSame), ["own", "late"]);
  assert.deepEqual([await run(both, ["bad", "late"], allSame), get(both, "late").late], [["own", "late"], undefined]);
  // another new report comes while the first one still waits: both are hidden. The first one had a page: when the editor takes
  // the removal back, its address leads to the story
  const two = make();
  await run(two, ["bad", "saved"], silent);
  two.stories.push(report("young", "tv9", 0.5, "bank", { share: 0.6 }));
  assert.deepEqual([await run(two, ["bad", "saved", "late"], theSame), get(two, "young").dup], [["bad", "own"], "bad"]);
  await joinNews(two, { onSite: ids("bad", "saved"), ask: allNew });
  assert.deepEqual([get(two, "bad").aka, get(two, "bad").also.map(nameOf).sort()], [["late"], ["bad", "late"]]);
});

test("the same event a week later, or in another state, is another news story", () => {
  const all = [report("a", "mint", 100, "bank"), report("b", "ndtv", 1, "bank"), report("c", "mint", 3, "fair", { loc: { c: "in", s: "up", d: "agra" }, share: 0.7 }), report("d", "tv9", 2, "fair", { loc: { c: "in", s: "br", d: "gaya" }, share: 0.7 }), ...others()];
  const { closest, like } = finder(all);
  assert.deepEqual(closest(all[1]), [], "more than two days apart");
  assert.ok(like(all[3], all[2]) < like(all[3], { ...all[2], loc: all[3].loc }), "far apart counts against it");
});

test("a text that is written again is compared again", async () => {
  const db = database(report("a", "mint", 9, "bank", { ck: 2 }), report("b", "ndtv", 6, "bank", { ck: 2 }));
  assert.equal((await joinNews(db, { ask: nobody })).compared, 0);
  delete get(db, "b").ck;
  assert.equal((await joinNews(db, { ask: silent })).joined, 1);
});

// ---------- without a question ----------
test("prices, markets, weather: another day's report is another news, however alike the words are", () => {
  const make = (id, h, when, ago = 5) => {
    const s = report(id, "mint", ago, "gold", { answers: { when: ["कब", when] } });
    s.a.en.h = h;
    return s;
  };
  const gold = (when, ago) => make(`g ${when} ${ago}`, "Gold and silver prices drop again", when, ago);
  const like = (a, b) => finder([a, b, ...others()]).like(a, b);
  assert.equal(like(gold("On 25 December 2026"), gold("On December 24")), 0);
  assert.ok(like(gold("On 25 December 2026"), gold("Friday, 25th December")) > SURE);
  assert.ok(like(gold("On 25 December 2026"), gold("Not mentioned")) > SURE, "one names no day");
  assert.ok(like(make("a", "Bank robbed in Agra", "On 25 December"), make("b", "Bank robbed in Agra", "On 24 December")) > SURE, "only the news of a day");
  const twoDays = (h1, h2) => like(make("a", h1, "On 24 December"), make("b", h2, "On 25 December"));
  assert.equal(twoDays("Fresh prices of grains in Nagaur mandi", "Fresh prices of grains in Nagaur mandi"), 0, "the price before the goods");
  assert.equal(twoDays("Oil prices fall after Trump's remarks", "Oil prices fall as Trump rules out action"), 0, "with a capital letter");
  assert.equal(twoDays("Suzlon Energy shares face continuous decline", "Suzlon Energy shares rebound from low"), 0, "with words in between");
  assert.equal(twoDays("Fog in Delhi, snowfall in the hills", "Snowfall warning in Himachal"), 0, "the weather");
  assert.ok(twoDays("Bank of Maharashtra shares drop after cyber fraud", "Cyber fraud of Rs 92 crore in Bank of Maharashtra") > SURE, "only one of them is the news of a day");
  // the days (the reports came out on Saturday, 26 December 2026, at 7 in the morning)
  for (const [when, day] of [["On 25 December 2026", "12-25"], ["December 3", "12-03"], ["1st Jan", "01-01"], ["On Friday", "12-25"], ["Saturday morning", "12-26"], ["last Sunday", "12-20"], ["In March 2025", ""], ["Not mentioned", ""], ["at 11 am", ""]]) assert.equal(dayOf(make("x", "h", when)), day, when);
  // shares, at half past five in the morning: nobody trades at night, so "today" means the trading of the day before
  const night = (h, when, ago = 6.5) => dayOf(make("x", h, when, ago));
  assert.deepEqual([night("US stocks end higher", "Saturday, 26 December"), night("US stocks end higher", "On 25 December"), night("Gold prices rise", "On 26 December"), night("US stocks end higher", "On 26 December", 5.5)], ["", "12-25", "12-26", "12-26"]);
});

test("prices: what a report of another day says is not filled in", async () => {
  const answers = { when: ["24 दिसंबर", "24 December"], how_much: ["₹5", "₹5"] };
  const make = (h, ago) => {
    const db = database(report("a", "ndtv", 1, "gold"), report("b", "mint", ago, "gold", { s: "dup", dup: "a", answers }));
    for (const id of ["a", "b"]) get(db, id).a.en.h = h;
    return db;
  };
  const filled = async (h, ago) => {
    const db = make(h, ago);
    await joinNews(db, { onSite: ids("a"), ask: nobody });
    return Object.keys(get(db, "a").fill?.q || {}).map(Number);
  };
  const all = [q("when"), q("how_much")];
  assert.deepEqual([await filled("Jute trade strong, check rates", 20), await filled("Jute trade strong, check rates", 5), await filled("Bank robbed in Agra", 20)], [[], all, all]);
});

test("the prices of two days in one story: those of the other day are a story of their own again, at their own address", async () => {
  const gold = (paper, day, ago, more) => {
    const s = report("x", paper, ago, "gold", { answers: { when: ["कब", `On ${day} December`] }, ...more });
    s.a.en.h = "Gold and silver prices drop again";
    s.u = `https://${paper}.example/gold-${day}`;
    return Object.assign(s, { id: hash(s.u) });
  };
  const [a, b, c, d, e] = [gold("mint", 24, 40), gold("ndtv", 24, 39), gold("tv9", 24, 38), gold("mint", 25, 20, { answers: { when: ["कब", "On 25 December"], how_much: ["₹5", "₹5"] } }), gold("toi", 25, 19)];
  const [first, ndtv24, tv924, mint25, toi25] = [a, b, c, d, e].map((s) => ({ id: s.id, u: s.u }));
  // one story, that shows the newest report of all
  const db = database(a);
  for (const s of [b, c, d, e]) Object.assign(s, { s: "dup", dup: a.id });
  const u = a.u;
  for (const k of ["u", "pub", "p", "a"]) [a[k], e[k]] = [e[k], a[k]];
  db.stories.push(b, c, d, e);
  Object.assign(a, { p0: NOW - 40 * HOUR, aka: [mint25.id], also: [{ u: mint25.u, pub: PAPERS.mint, p: d.p }, { u: tv924.u, pub: PAPERS.tv9, p: c.p }, { u: ndtv24.u, pub: PAPERS.ndtv, p: b.p }, { u, pub: PAPERS.mint, p: e.p }], fill: { q: { [q("how_much")]: { hi: "₹5", en: "₹5", pub: PAPERS.mint } } } });
  const count = await joinNews(db, { onSite: ids(first.id), ask: nobody });
  assert.equal(count.left, 2);
  const story = get(db, first.id);
  assert.deepEqual([story.s, story.u, story.also.map((r) => r.u), story.p0, story.fill, story.aka], ["ok", tv924.u, [ndtv24.u, first.u], NOW - 40 * HOUR, undefined, undefined], "the first address keeps its news: the prices of the 24th");
  const other = get(db, mint25.id);
  assert.deepEqual([other.s, other.u, other.also.map((r) => r.u), other.p0], ["ok", toi25.u, [mint25.u], NOW - 20 * HOUR], "the two of the 25th are one story");
  assert.deepEqual(db.stories.filter((s) => s.dup === mint25.id).length, 1);
  assert.equal((await joinNews(db, { onSite: ids(first.id, mint25.id), ask: nobody })).left, 0, "and it stays so");
});

// A report about the gold price of a day in December, at its own address
const goldPrice = (paper, day, ago, more) => {
  const s = report("x", paper, ago, "gold", { answers: { when: ["कब", `On ${day} December`] }, ...more });
  s.a.en.h = "Gold and silver prices drop again";
  s.u = `https://${paper}.example/gold-${day}`;
  return Object.assign(s, { id: hash(s.u) });
};
const swap = (a, b) => ["u", "pub", "p", "a"].forEach((k) => ([a[k], b[k]] = [b[k], a[k]]));

test("the prices of two days in a story of two reports: both stand at their own addresses again", async () => {
  const [a, b] = [goldPrice("mint", 24, 30), goldPrice("ndtv", 25, 6)];
  const [first, second] = [a, b].map(({ id, u }) => ({ id, u }));
  swap(a, b); // (the story shows the newer report at the first address)
  Object.assign(a, { aka: [b.id], p0: b.p, also: [{ u: b.u, pub: b.pub, p: b.p }] });
  const db = database(a, Object.assign(b, { s: "dup", dup: a.id }));
  await joinNews(db, { onSite: ids(first.id), ask: nobody });
  for (const { id, u } of [first, second]) assert.deepEqual([get(db, id).s, get(db, id).u, get(db, id).aka, get(db, id).also, get(db, id).p0], ["ok", u, undefined, undefined, undefined]);
});

test("prices: a report that names no day held two days together. When the middle of the story changes, the other day leaves", async () => {
  const none = report("none", "ndtv", 28, "gold", { share: 0.5 });
  none.a.en.h = "Gold and silver prices drop again";
  const list = [goldPrice("tv9", 25, 6), goldPrice("mint", 24, 30), none, goldPrice("toi", 25, 8), goldPrice("ndtv", 25, 9)];
  const [a, ...parts] = list.map((s) => Object.assign(s, { ck: 2 })); // (all of them were compared, nothing is new)
  for (const s of parts) Object.assign(s, { s: "dup", dup: a.id });
  Object.assign(a, { p0: parts[0].p, also: parts.map((s) => ({ u: s.u, pub: s.pub, p: s.p })) });
  const db = database(a, ...parts);
  assert.equal((await joinNews(db, { onSite: ids(a.id), ask: nobody })).left, 1);
  assert.deepEqual([parts[0].s, a.also.map((r) => r.u).includes(parts[0].u), a.p0], ["ok", false, none.p]);
});

test("prices: the report in the middle of a story names no day: the day that most of the others name stays, another one leaves", async () => {
  const none = report("none", "ndtv", 28, "gold");
  none.a.en.h = "Gold and silver prices drop again";
  const list = [goldPrice("mint", 24, 30), none, goldPrice("tv9", 25, 6), goldPrice("toi", 25, 8)];
  const [other, a, ...parts] = list.map((s) => Object.assign(s, { ck: 2 }));
  for (const s of [other, ...parts]) Object.assign(s, { s: "dup", dup: a.id });
  const db = database(other, a, ...parts);
  assert.equal((await joinNews(db, { onSite: ids(a.id), ask: nobody })).left, 1);
  assert.deepEqual([other, a, ...parts].map((s) => s.s), ["ok", "ok", "dup", "dup"]);
  assert.equal((await joinNews(db, { onSite: ids(a.id, other.id), ask: allSame })).joined, 0, "and it stays away");
});

test("prices: a story and a report of the next day stay apart, whichever report of the story is shown", async () => {
  const day = (id, paper, when, ago, more) => {
    const s = report(id, paper, ago, "gold", { answers: { when: ["कब", when] }, ck: 2, ...more });
    s.a.en.h = "Gold and silver prices drop again";
    return s;
  };
  const part = { s: "dup", dup: "a" };
  const stories = [
    // the shown report (the newest) names no day, the one in the middle does
    [day("a", "tv9", "Not mentioned", 27), day("b", "ndtv", "On 24 December", 29, part), day("c", "mint", "On 24 December", 31, part)],
    // the other way round, with two reports
    [day("a", "mint", "On 24 December", 30), day("b", "ndtv", "Not mentioned", 31, part)],
    // only a report that is neither shown nor in the middle names a day
    [day("a", "mint", "Not mentioned", 30), day("b", "ndtv", "On 24 December", 31, part)],
    [day("a", "mint", "Not mentioned", 30), day("b", "ndtv", "Not mentioned", 31, part), day("c", "tv9", "On 24 December", 40, part)],
  ];
  for (const story of stories) {
    const db = database(...story, day("next", "toi", "On 25 December", 20, { ck: undefined }));
    const count = await joinNews(db, { onSite: ids("a"), ask: allSame });
    assert.deepEqual([count.asked, count.joined, get(db, "next").s], [0, 0, "ok"], `${story.length} reports`);
  }
});

test("only reports about prices, markets or the weather belong to one day: those of other news stay together", async () => {
  const say = (id, paper, headline, when, ago, more) => {
    const s = report(id, paper, ago, "the robbery", { answers: { when: ["कब", when] }, ck: 2, ...more });
    s.a.en.h = headline;
    return s;
  };
  const [NEWS, SHARES] = ["Bank robbed in Agra", "Bank shares fall after robbery"];
  const part = { s: "dup", dup: "a" };
  const stories = {
    "the report in the middle isn't about shares": [say("a", "mint", NEWS, "On 24 December", 20), say("b", "ndtv", SHARES, "On 24 December", 8, part), say("c", "tv9", SHARES, "On 25 December", 26, part)],
    "only the report in the middle is about shares": [say("a", "mint", SHARES, "On 25 December", 24), say("b", "ndtv", NEWS, "On 24 December", 3, part), say("c", "tv9", NEWS, "On 24 December", 45, part)],
  };
  for (const [name, story] of Object.entries(stories)) assert.equal((await joinNews(database(...story), { onSite: ids("a"), ask: nobody })).left, 0, name);
});

test("the prices of two days in a story that the editor removed or corrected: all of it stays as it is", async () => {
  for (const how of ["gone", "leave"]) {
    const list = [goldPrice("mint", 24, 40), goldPrice("ndtv", 24, 39), goldPrice("tv9", 24, 38), goldPrice("toi", 25, 20)];
    for (const s of list.slice(1)) Object.assign(s, { s: "dup", dup: list[0].id });
    const before = structuredClone(list);
    assert.equal((await joinNews(database(...list), { onSite: ids(list[0].id), [how]: ids(list[0].id), ask: nobody })).left, 0, how);
    assert.deepEqual(list, before, how);
  }
});

test("the prices of three days in one story become three stories", async () => {
  const [a, ...parts] = [goldPrice("mint", 24, 40), goldPrice("ndtv", 24, 39), goldPrice("tv9", 24, 38), goldPrice("toi", 23, 60), goldPrice("ndtv", 25, 20)];
  for (const s of parts) Object.assign(s, { s: "dup", dup: a.id });
  const db = database(a, ...parts);
  assert.equal((await joinNews(db, { onSite: ids(a.id), ask: nobody })).left, 2);
  assert.deepEqual([a, ...parts].map((s) => s.s), ["ok", "dup", "dup", "ok", "ok"]);
});

test("prices: a report that has left its story is compared with the story of its own day", async () => {
  for (const ck of [undefined, 2]) {
    const [a, b, c, d, own] = [goldPrice("mint", 24, 40), goldPrice("ndtv", 24, 39), goldPrice("tv9", 24, 38), goldPrice("toi", 25, 20), goldPrice("mint", 25, 19)];
    for (const s of [b, c, d]) Object.assign(s, { s: "dup", dup: a.id });
    const [first, toi25, mint25] = [a.id, d.id, own.id];
    swap(a, d); // (the story shows its newest report: that of the 25th)
    if (ck) for (const s of [a, b, d, own]) s.ck = ck; // (only one report of the 24th was written again)
    const db = database(a, b, c, d, own);
    const count = await joinNews(db, { onSite: ids(first, mint25), ask: allSame });
    assert.deepEqual([count.left, count.joined, [first, mint25, toi25].map((id) => get(db, id).s)], [1, 1, ["ok", "ok", "dup"]], `compared before: ${!!ck}`);
  }
});

test("another day's prices never get an address that has led to this story", async () => {
  // the story has the address of its first report (of the 23rd), whose text is held by a record that had a page of its own
  const [t23, t24a, t24b, t24c] = [goldPrice("mint", 23, 60), goldPrice("ndtv", 24, 40), goldPrice("tv9", 24, 39), goldPrice("toi", 24, 38)];
  const [story, had, x, y] = [{ ...t24c, id: t23.id }, { ...t23, id: t24a.id }, { ...t24a, id: t24b.id }, { ...t24b, id: t24c.id }];
  for (const s of [had, x, y]) Object.assign(s, { s: "dup", dup: story.id });
  Object.assign(story, { aka: [had.id], p0: t23.p });
  const db = database(story, had, x, y);
  await joinNews(db, { onSite: ids(story.id), ask: nobody });
  const free = db.stories.filter((s) => s.s === "ok" && s.u === t23.u);
  assert.equal(free.length, 1);
  assert.notEqual(free[0].id, had.id, "this address leads to the prices of the 24th");
  assert.deepEqual([get(db, story.id).u, get(db, story.id).aka], [t24c.u, [had.id]]);
});

test("every run puts the saved stories in order, without a question, and the next run changes nothing", async () => {
  const [a, b] = [report("a", "mint", 9, "bank", { ck: 2 }), report("b", "ndtv", 7, "bank", { s: "dup", dup: "a", ck: 2 })];
  const db = database(Object.assign(a, { p0: a.p, also: [{ u: b.u, pub: b.pub, p: b.p }] }), b);
  await joinNews(db, { onSite: ids("a"), ask: nobody });
  assert.deepEqual([nameOf(get(db, "a")), get(db, "a").also.map(nameOf)], ["b", ["a"]]);
  const before = structuredClone(db.stories);
  await joinNews(db, { onSite: ids("a"), ask: nobody });
  assert.deepEqual(db.stories, before);
});

test("the first of very many reports leaves its story: the time of the first one is that of the next oldest", async () => {
  const list = [goldPrice("tv9", 25, 5), goldPrice("mint", 24, 40), ...Array.from({ length: 30 }, (_, i) => Object.assign(goldPrice("toi", 25, 8 + i / 2), { id: `p${i}`, u: `https://toi.example/p${i}` }))];
  const [a, ...parts] = list;
  for (const s of parts) Object.assign(s, { s: "dup", dup: a.id });
  // (until 27 December 2026 only the 20 newest links were kept)
  Object.assign(a, { p0: parts[0].p, also: parts.slice(1, 21).map((s) => ({ u: s.u, pub: s.pub, p: s.p })) });
  const db = database(a, ...parts);
  assert.equal((await joinNews(db, { onSite: ids(a.id), ask: nobody })).left, 1);
  assert.deepEqual([a.p0, a.also.length], [parts.at(-1).p, 30]);
});

test("a report leaves its story and becomes a part of another one in the same run: its address leads there", async () => {
  const [a, b, c] = [goldPrice("mint", 24, 30), goldPrice("ndtv", 25, 6), goldPrice("toi", 25, 8)];
  Object.assign(a, { aka: [b.id], p0: a.p, also: [{ u: b.u, pub: b.pub, p: b.p }] });
  const db = database(a, Object.assign(b, { s: "dup", dup: a.id }), c);
  const before = ids(a.id, c.id);
  assert.equal((await joinNews(db, { onSite: before, ask: allSame })).joined, 1);
  assert.deepEqual([a, b, c].map(({ id }) => [get(db, id).s, get(db, id).dup, get(db, id).aka]), [["ok", undefined, undefined], ["dup", c.id, undefined], ["ok", undefined, [b.id]]]);
  assert.deepEqual([...before], [a.id, c.id], "the caller's list stays as it is");
});

test("a report leaves its story, and the free place there holds a text that can't be compared: nothing breaks", async () => {
  // nobody has written the text of a twin (nearly the same headline of the same newspaper), or it is from before the 7 newest days
  for (const more of [{ a: undefined }, { p: NOW - 100 * HOUR }, { bad: 1 }]) {
    const [a, b] = [goldPrice("mint", 24, 30), goldPrice("ndtv", 25, 6)];
    const [old, young] = [a.u, b.u];
    swap(a, b);
    Object.assign(a, { aka: [b.id], p0: b.p, also: [{ u: b.u, pub: b.pub, p: b.p }] });
    const twin = report("twin", "ndtv", 7, "gold", { s: "dup", dup: a.id, ...more });
    const db = database(a, Object.assign(b, { s: "dup", dup: a.id }), twin, report("c", "toi", 5, "bank"), report("d", "tv9", 4, "bank"));
    const links = db.stories.map((s) => s.u).sort();
    assert.deepEqual(await joinNews(db, { onSite: ids(a.id), since: NOW - 72 * HOUR, ask: silent }).then(({ left, joined }) => [left, joined]), [1, 1], "the other stories are joined, too");
    assert.deepEqual([get(db, a.id).u, get(db, "twin").u, get(db, "twin").s, get(db, "twin").dup, db.stories.map((s) => s.u).sort()], [young, old, "ok", undefined, links]);
    assert.equal(db.stories.filter((s) => s.s === "ok" && s.u === old).length, 1);
    assert.deepEqual(db.stories.filter((s) => s.bad).map((s) => s.u), more.bad ? ["https://ndtv.example/twin"] : [], "the mark 'nobody can read its Hindi' goes with its text");
  }
});

test("how well a report tells the news of its story: it is like the others, in its text and in its headline", () => {
  const both = (en, hi) => ({ a: { en: { h: en }, hi: { h: hi } } });
  const list = [both("PM Modi addresses rally in Hapur", "हापुड़ में पीएम मोदी की रैली"), both("Modi's rally in Hapur", "हापुड़ में मोदी की रैली"), both("Farmers listen to Modi in Hapur", "हापुड़ के किसानों से मोदी का संवाद"), both("Noorpur gets national recognition", "नूरपुर को मिली राष्ट्रीय पहचान")];
  const order = (fit) => fit.map((x, i) => [x, i]).sort((x, y) => y[0] - x[0]).map(([, i]) => i);
  const byHeads = howFitting(list, () => 0);
  assert.deepEqual([order(byHeads), byHeads[1], byHeads[3]], [[1, 0, 2, 3], 1, 0]);
  // the texts count as much as the headlines: here the first one's text is not like the others
  assert.deepEqual(order(howFitting(list, (x, y) => (x === list[0] || y === list[0] ? 0 : 1))), [1, 2, 3, 0]);
  // a headline that is like the others only in one language fits half as well
  const half = [...list.slice(0, 3), both("Noorpur gets national recognition", list[1].a.hi.h), both(list[1].a.en.h, "नूरपुर को मिली राष्ट्रीय पहचान")];
  assert.deepEqual(order(howFitting(half, () => 0)).slice(0, 2), [1, 0]);
  // of two reports nobody can say which one is told from the side; and when none is like another one, all fit
  assert.deepEqual(howFitting([list[1], list[3]], () => 0.2), [1, 1]);
  assert.deepEqual(howFitting([list[1], list[3], both("Gold is cheaper", "सोना सस्ता")], () => 0), [1, 1, 1]);
});

test("the shown report is the newest of those that fit well; one that is told from the side only when it is much newer", async () => {
  const main = [["Modi opens long bridge in Hapur", "मोदी हापुड़ लंबा पुल उद्घाटन"], ["PM Modi opens long bridge in Hapur", "पीएम मोदी हापुड़ लंबा पुल उद्घाटन"], ["Long bridge in Hapur: Modi opens it", "हापुड़ लंबा पुल मोदी उद्घाटन"]];
  const shown = async (head, newer, sentences = [3, 3]) => {
    const db = database(...[...main, head].map(([en, hi], i) => {
      const s = report(`r${i}`, Object.keys(PAPERS)[i], i < 3 ? 33 - i : 31 - newer, "bank", { ck: 2, points: sentences[i < 3 ? 0 : 1], ...(i ? { s: "dup", dup: "r0" } : {}) });
      [s.a.en.h, s.a.hi.h] = [en, hi];
      return s;
    }));
    await joinNews(db, { onSite: ids("r0"), ask: nobody });
    return nameOf(get(db, "r0"));
  };
  const [good, half, side] = [["Modi opens new long bridge in Hapur", "मोदी हापुड़ नया लंबा पुल उद्घाटन"], ["Modi in Hapur: no more traffic jams", "मोदी हापुड़ में: अब जाम से राहत"], ["Farmers hope for less traffic", "किसानों को जाम से राहत की उम्मीद"]];
  assert.equal(await shown(good, 0.1), "r3", "nearly as good as the best one, and newer");
  assert.deepEqual([await shown(half, 0.1), await shown(half, 2), await shown(half, 4), await shown(half, 24)], ["r2", "r2", "r3", "r3"]);
  assert.deepEqual([await shown(side, 0.1), await shown(side, 12), await shown(side, 17)], ["r2", "r2", "r3"]);
  // the old form (without the paragraph) counts less than the new one, but a report isn't shown only because it has the new form
  assert.deepEqual([await shown(main[0], 6, [3, 0]), await shown(main[0], 24, [3, 0])], ["r2", "r3"]);
  assert.deepEqual([await shown(half, 0.1, [0, 3]), await shown(side, 0.1, [0, 3])], ["r3", "r2"]);
  // so does one sentence ("Japan's SMBC to take control of Yes Bank", six hours after a report with four); two count less than
  // three, and four as much as three
  assert.deepEqual([await shown(good, 6, [4, 1]), await shown(good, 24, [4, 1])], ["r2", "r3"]);
  assert.deepEqual([await shown(good, 4, [3, 2]), await shown(good, 8, [3, 2]), await shown(good, 1, [4, 3])], ["r2", "r3", "r3"]);
});

test("the shown report stays when another one is hardly better: two reports don't take turns", async () => {
  // both came out at the same time, and they fit equally well
  const pair = database(report("a", "mint", 9, "bank", { ck: 2 }), report("b", "ndtv", 9, "bank", { s: "dup", dup: "a", ck: 2 }));
  Object.assign(get(pair, "a"), { p0: get(pair, "a").p, also: [{ u: get(pair, "b").u, pub: get(pair, "b").pub, p: get(pair, "b").p }] });
  // ten minutes are not enough, 15 are
  for (const [minutes, first] of [[0, "a"], [10, "a"], [15, "b"]]) {
    const db = structuredClone(pair);
    get(db, "b").p += minutes * 60e3;
    for (let run = 0; run < 3; run++) {
      await joinNews(db, { onSite: ids("a"), ask: nobody });
      assert.equal(nameOf(get(db, "a")), first, `${minutes} minutes newer, run ${run}`);
    }
  }
});

test("prices, markets and the weather: the newest report is shown, although the morning's reports are more like each other", async () => {
  // three reports in the morning, and one in the evening that has only a few words in common with them, and only one sentence
  const shown = async (subject, first = "") => {
    const list = ["mint", "ndtv", "toi", "tv9"].map((paper, i) => report(`r${i}`, paper, [9, 8.5, 8, 5][i], "gold", { share: i < 3 ? (first && !i ? 0.5 : 0.9) : 0.2, points: i < 3 ? 3 : 1, ck: 2, ...(i ? { s: "dup", dup: "r0" } : {}) }));
    list.forEach((s, i) => (s.a.en.h = `${subject} ${i < 3 ? s.a.en.h : "end the day higher after all"}`));
    if (first) list[0].a.en.h = first;
    const db = database(...list);
    await joinNews(db, { onSite: ids("r0"), ask: nobody });
    return nameOf(get(db, "r0"));
  };
  assert.deepEqual([await shown("Gold prices"), await shown("Bank unions")], ["r3", "r2"]);
  // (what the story is about is said by most of its reports, not by the one that is shown at the moment)
  assert.deepEqual([await shown("Gold prices", "Jewellers hope for a good season"), await shown("Bank unions", "Gold prices end the day higher")], ["r3", "r2"]);
});

test("the first reports of a story are among the older days: it keeps its text until a new report comes in", async () => {
  const make = (id, paper, ago, share, more) => report(id, paper, ago, "rally", { share, ck: 2, ...more });
  const parts = { s: "dup", dup: "a" };
  // a tells the main news, as b did, whose day has left. Of those that are left, d and e are most like each other
  const build = () => {
    const db = database(make("a", "toi", 12, 0.8), make("d", "mint", 11, 0.3, parts), make("e", "ndtv", 10, 0.3, parts));
    const [a, d, e] = db.stories;
    for (const s of [d, e]) for (const l of ["hi", "en"]) s.a[l].h = d.a[l].h;
    Object.assign(a, { p0: NOW - 30 * HOUR, also: [e, d, { u: "https://tv9.example/b", pub: PAPERS.tv9, p: NOW - 30 * HOUR }].map(({ u, pub, p }) => ({ u, pub, p })) });
    return db;
  };
  const since = NOW - 20 * HOUR;
  const quiet = build();
  await joinNews(quiet, { onSite: ids("a"), since, ask: nobody });
  assert.equal(nameOf(get(quiet, "a")), "a");
  // (when all its reports are there, the best one is shown in every run; and a new report is shown at once)
  const whole = build();
  get(whole, "a").p0 = get(whole, "a").p;
  await joinNews(whole, { onSite: ids("a"), since, ask: nobody });
  assert.notEqual(nameOf(get(whole, "a")), "a");
  const more = build();
  more.stories.push(make("f", "tv9", 1, 0.8, { ck: undefined }));
  await joinNews(more, { onSite: ids("a"), since, ask: allSame });
  assert.deepEqual([get(more, "f").dup, nameOf(get(more, "a"))], ["a", "f"]);
});

test("a report that tells the news from the side is not shown, although it is the newest", async () => {
  const make = (id, paper, ago, share, more) => report(id, paper, ago, "rally", { share, ...more });
  const parts = { s: "dup", dup: "a" };
  // the side story is shown: it was once like the report that was shown before
  const db = database(make("a", "toi", 1, 0.15), make("b", "mint", 5, 0.8, parts), make("c", "ndtv", 4, 0.8, parts), make("d", "tv9", 3, 0.8, parts));
  Object.assign(get(db, "a"), { p0: NOW - 5 * HOUR, also: ["b", "c", "d"].map((id) => ({ u: get(db, id).u, pub: get(db, id).pub, p: get(db, id).p })) });
  const count = await joinNews(db, { onSite: ids("a"), ask: nobody });
  assert.deepEqual([nameOf(get(db, "a")), count.left, get(db, "a").also.map(nameOf)], ["d", 0, ["a", "c", "b"]], "the newest of those whose headline tells the news; the odd one stays a part of the story");
  // … and the next report of the rally finds the story, although it is not like the newest one
  db.stories.push(make("e", "mint", 0.5, 0.8));
  await joinNews(db, { onSite: ids("a"), ask: allSame });
  assert.deepEqual([get(db, "e").dup, nameOf(get(db, "a"))], ["a", "e"]);
});

test("the question to Gemini, and what its answer means", () => {
  const [a, b, c, d] = [report("a", "mint", 9, "bank", { answers: { how_much: ["₹5 करोड़", "₹5 crore"], when: ["शुक्रवार", "On Friday"] } }), report("b", "ndtv", 8, "bank"), report("c", "tv9", 2, "bank"), report("d", "toi", 1, "bank")];
  const groups = [[a, b], [a, c, d], [c, d]];
  const t = groupsText(groups);
  assert.match(t, /^=== GROUP 1 \(2 reports\)\n1\. Sat 26 Dec 03:00 · Mint · India · .*\n {3}.* \(When: On Friday \| How much: ₹5 crore\)\n2\. Sat 26 Dec 04:00 · NDTV · /);
  assert.match(t, /\n\n=== GROUP 2 \(3 reports\)\n3\. .*Mint.*\n.*\n4\. .*TV9.*\n.*\n5\. /, "the numbers go on");
  assert.doesNotMatch(t, /Not mentioned|\*\*|[ऀ-ॿ]/, "short and in English");
  const said = (n, as, kind = "event") => ({ n, news: "x", kind, as });
  const read = (list) => readGroups(list, groups);
  assert.deepEqual(read([{ g: 1, reports: [said(1, 1), said(2, 1)] }, { g: 2, reports: [said(3, 3), said(4, 3), said(5, 4)] }, { g: 3, reports: [said(6, 6), said(7, 7)] }]), [[0, 0], [0, 0, 0], [0, 1]], "a report that names one that names another one");
  assert.deepEqual(read([{ g: "2", reports: [said(3, 3, "plan"), said(4, 3), said("5", "4")] }]), [null, [0, 1, 1], null], "a plan and an event are never the same");
  assert.deepEqual(read([null, { g: 1, reports: [said(1, 1), said(2, 7)] }, { g: 2, reports: [said(3, 3)] }, { g: 3, reports: [said(6, 1), said(7, 9)] }]), [[0, 1], null, [0, 1]], "numbers of another group or a later report count for nothing; too many reports are missing");
  // an answer without the form that was asked for: what can't be understood is no answer, and the others count
  const good = { g: 3, reports: [said(6, 6), said(7, 6)] };
  for (const odd of [{ g: 1, reports: { 1: said(1, 1) } }, { g: 1, reports: "all the same" }, { g: 1 }, { g: 1, reports: [null, 5] }]) assert.deepEqual(read([odd, good]), [null, null, [0, 0]]);
  assert.deepEqual(read([{ g: 1, reports: [said(1, 1), said(2, 1)] }, { g: 1, reports: [said(1, 1), said(2, 2)] }]), [[0, 1], null, null], "the example's own answer came first");
  assert.deepEqual(readGroups([{ g: 1, reports: [said(1, 1), said(2, 1)] }, { g: 2, reports: Array.from({ length: 16 }, (_, i) => said(i + 1, 1)) }], [[a, b], Array.from({ length: 16 }, () => c)]), [[0, 0], null], "the numbers began again: they name other reports");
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

test("a new report is like one that has just moved to another record of its story: they are found", async () => {
  // the newest of four reports tells the news from the side, so the story takes the text of "d". The other two have only their headline in common with it
  const parts = { s: "dup", dup: "a" };
  const db = database(report("a", "toi", 1, "side story"), report("b", "mint", 9, "matter b", parts), report("c", "tv9", 8, "matter c", parts), report("d", "ndtv", 5, "bank", parts), report("new", "mint", 2, "bank"));
  for (const id of ["b", "c"]) for (const l of ["hi", "en"]) get(db, id).a[l].h = get(db, "d").a[l].h;
  await joinNews(db, { onSite: ids("a"), ask: allSame });
  assert.deepEqual([get(db, "new").s, get(db, "new").dup, nameOf(get(db, "a"))], ["dup", "a", "new"]);
});

test("very many reports: a newspaper's second link goes first, so every newspaper keeps one", async () => {
  const links = (paper, n, first) => Array.from({ length: n }, (_, i) => ({ u: `https://${paper}.example/more${i}`, pub: PAPERS[paper], p: NOW - (first + i) * HOUR }));
  const db = database(report("a", "mint", 5, "bank", { also: links("ndtv", 99, 10) }), report("b", "tv9", 3, "bank", { also: links("toi", 1, 400) }));
  await joinNews(db, { ask: silent });
  const { also } = get(db, "a");
  assert.deepEqual([also.length, also[0].pub.en, also.at(-1).pub.en], [100, "Mint", "Times of India"], "the oldest link of all is its newspaper's only one");
  assert.deepEqual(otherPapers(get(db, "a")).map((r) => r.pub.en), ["Mint", "NDTV", "Times of India"]);
});
