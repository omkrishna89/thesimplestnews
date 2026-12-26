import assert from "node:assert/strict";
import { test } from "node:test";
import { NOT_SAID, QUESTIONS } from "../scripts/lib/answers.mjs";
import { clean } from "../scripts/lib/gemini.mjs";
import { Q_ORDER, T, boldWords, esc, itemHTML, paragraphHTML, qaHTML, storyHTML, unbold } from "../src/assets/js/ui.js";

const ctx = { base: "/x", proxy: "", now: Date.parse("2026-11-03T12:00:00Z"), icon: () => "📰" };
const nine = (w) => Array.from({ length: 9 }, (_, i) => (i === 6 ? w : `answer ${i}`));

test("Gemini's answer is checked and tidied", () => {
  const r = clean({
    n: 1,
    hi: { h: "जैदपुर का तालाब नीलाम", what: "क्या हुआ", who: "", whom: "x", whose: "x", where: "x", when: "x", why: "x", which: "x", how: "x" },
    en: { h: "Zaidpur pond auctioned", what: "It was sold", who: "Town panchayat", whom: "x", whose: "x", where: "x", when: "x", why: "x", which: "x", how: "x" },
    groups: ["business", "not-a-group"],
    good: false,
    importance: 42,
    scope: "local",
    country: "India", state: "Uttar Pradesh", district: "Barabanki", tehsil: "", place: "Zaidpur", place_hi: "जैदपुर", district_hi: "बाराबंकी", same_as: 0,
  });
  assert.equal(r.hi.q[1], "जानकारी नहीं", "an empty answer becomes 'not mentioned'");
  assert.deepEqual(r.groups, ["business"], "unknown groups are dropped");
  assert.equal(r.imp, 10, "importance is kept within 1-10");
  assert.equal(clean({ hi: { h: "" }, en: { h: "ok ok" } }), null, "no headline, no story");
});

const dts = (html) => [...html.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1]);
const dds = (html) => [...html.matchAll(/<dd>(.*?)<\/dd>/g)].map((m) => m[1]);

test("all 15 questions show, in the reader's order; what the story does not say is 'Not mentioned'", () => {
  // the answers in the database's order, each one naming its question
  const q = (l, none) => QUESTIONS.map((k) => (none.includes(k) ? NOT_SAID[l] : `${k}!`));
  const en = qaHTML({ q: q("en", ["how_far", "how_old"]) }, "en");
  assert.deepEqual(dts(en), ["What?", "Who?", "Whom?", "Whose?", "When?", "Why?", "Which?", "Where?", "How?", "How many?", "How much?", "How long?", "How often?", "How far?", "How old?"]);
  assert.deepEqual(dds(en), ["what!", "who!", "whom!", "whose!", "when!", "why!", "which!", "where!", "how!", "how_many!", "how_much!", "how_long!", "how_often!", "Not mentioned", "Not mentioned"], "every answer next to its own question");
  assert.equal((en.match(/qa__row--no/g) || []).length, 2, "the ones without an answer are marked (shown in grey)");
  const hi = dts(qaHTML({ q: q("hi", ["how_far", "how_old"]) }, "hi"));
  assert.equal(hi.length, 15);
  assert.deepEqual([hi[0], hi[4], hi[7], hi[14]], ["क्या?", "कब?", "कहां?", "कितना पुराना?"]);
  // Hindi has two words for "How old?"
  const old = (a) => dts(qaHTML({ q: [...q("hi", []).slice(0, 14), a] }, "hi"))[14];
  assert.equal(old("24 साल"), "कितनी उम्र?");
  assert.equal(old("100 साल पुराना पुल"), "कितना पुराना?");
  // the order holds every question once, and every question has a label in both languages
  assert.deepEqual([...Q_ORDER].sort((a, b) => a - b), QUESTIONS.map((_, i) => i));
  for (const l of ["hi", "en"]) assert.equal(new Set(T[l].q).size, QUESTIONS.length);
});

test("an answer from another newspaper has its name in small letters; the line under a headline counts the newspapers", () => {
  const q = QUESTIONS.map((k) => `${k}!`);
  const html = qaHTML({ q, by: { 14: "NDTV", 1: "A <b>" } }, "en");
  assert.deepEqual([dds(html)[14], dds(html)[1], dds(html)[0]], ["how_old! <small>(NDTV)</small>", "who! <small>(A &lt;b&gt;)</small>", "what!"]);
  assert.doesNotMatch(qaHTML({ q }, "en"), /<small>/);
  const card = (n, l) => itemHTML({ i: "abc", t: 1, u: "https://news.example/a", img: "", g: [], h: "Head", src: "Mint", pn: "", m: 5, k: 1, n }, l, ctx);
  assert.match(card(2, "en"), /<span class="it__also">\+2 more newspapers<\/span>/);
  assert.match(card(1, "en"), /\+1 more newspaper</);
  assert.match(card(2, "hi"), /\+2 और अखबार</);
  assert.doesNotMatch(card(undefined, "en") + card(0, "en"), /it__also/);
});

test("a story from before the last 6 questions shows the 9 it was asked", () => {
  const html = storyHTML({ q: nine("Not mentioned") }, "en");
  assert.deepEqual(dts(html), ["What?", "Who?", "Whom?", "Whose?", "When?", "Why?", "Which?", "Where?", "How?"]);
  assert.doesNotMatch(html, /class="sum"/, "and it has no paragraph");
  assert.match(storyHTML({ x: "snip" }, "hi"), /छोटा सार जल्द आएगा/, "not written yet");
});

test("the story is one paragraph: no labels, key names in bold, everything else as plain text", () => {
  const b = [["What happened", 'Voters <chose> **"A & B" party**.'], ["The catch", "A mark without its partner** is dropped."]];
  const html = storyHTML({ b, q: nine("x") }, "en");
  assert.match(html, /^<p class="sum">Voters &lt;chose&gt; <b>&quot;A &amp; B&quot; party<\/b>\. A mark without its partner is dropped\.<\/p><dl class="qa">/, "then the answers");
  // a sentence without its end mark gets one, so that two never run into each other
  const joined = (lang, ...list) => paragraphHTML({ b: list.map((s) => ["", s]) }, lang);
  assert.equal(joined("en", "They said **“we will win”**", "Is it true?", "It ends (soon.)", "On **31 March**"), '<p class="sum">They said <b>“we will win”</b>. Is it true? It ends (soon.) On <b>31 March</b>.</p>');
  assert.equal(joined("en", "He said:", "“And so on …”", "One;", "A mark without** its partner", "**Two** words"), '<p class="sum">He said: “And so on …” One; A mark without its partner. <b>Two</b> words.</p>');
  assert.equal(joined("hi", "पहली बात", "दूसरी बात।"), '<p class="sum">पहली बात। दूसरी बात।</p>');
  assert.match(storyHTML({ b: [["", "पहली बात"]], q: nine("x") }, "hi"), /^<p class="sum">पहली बात।<\/p>/, "a Hindi sentence ends with a danda");
  assert.equal(paragraphHTML({}, "en") + joined("en"), "", "a story from before 25 December 2026 has none");
  assert.deepEqual(boldWords("**One** and **Two**"), ["One", "Two"]);
  assert.equal(unbold("**One** and **Two**"), "One and Two");
});

test("a story links to our page once summarized, else to the original website", () => {
  const base = { i: "abc", t: Date.parse("2026-11-03T11:00:00Z") / 1000, u: "https://news.example/a", img: "", g: ["cricket"], h: "Head <b>", src: "Src", pn: "Delhi", m: 5 };
  const done = itemHTML({ ...base, q: nine("x") }, "en", ctx);
  assert.match(done, /href="\/x\/story\/abc\/"/);
  assert.match(done, /Head &lt;b&gt;/, "headline is escaped");
  assert.match(done, /1h ago/);
  const waiting = itemHTML(base, "hi", ctx);
  assert.match(waiting, /href="https:\/\/news.example\/a" target="_blank"/);
  assert.match(waiting, /छोटा सार जल्द आएगा/);
  assert.equal(esc(`"'<>&`), "&quot;&#39;&lt;&gt;&amp;");
});
