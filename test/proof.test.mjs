// The second reading (scripts/lib/proof.mjs): which corrections may be used, and how the question looks
import assert from "node:assert/strict";
import { test } from "node:test";
import { QUESTIONS } from "../scripts/lib/answers.mjs";
import { proofSchema, correct, proofText, readProof, whyNot } from "../scripts/lib/proof.mjs";

const not = { en: "Not mentioned", hi: "जानकारी नहीं" };
const text = (l, h, p, q = {}) => ({ h, p: p.map((t) => ["", t]), q: QUESTIONS.map((k) => q[k] || not[l]) });
// (real news of 27 and 31 December 2026, shortened)
const visit = () => ({
  title: "बक्सर के धरौली में पहुंचे मुख्यमंत्री सम्राट चौधरी, 50 मिनट रहे; संदिग्ध ड्रोन उड़ाने पर तीन यूट्यूबर हिरासत में",
  text: "मुख्यमंत्री सम्राट चौधरी दोपहर करीब 3:10 बजे हेलीकॉप्टर से धरौली पहुंचे और लगभग 50 मिनट तक वहां रहे। पुलिस ने तीन यूट्यूबरों को हिरासत में लिया।",
  published: Date.parse("2026-12-27T18:00:00+05:30"),
  en: text("en", "Bihar Deputy CM visits Buxar; three YouTubers held for drone", ["Bihar Deputy CM **Samrat Choudhary** visited Dhauli village in Buxar."], { who: "Samrat Choudhary and police", how_long: "15 minutes" }),
  hi: text("hi", "बक्सर पहुंचे सम्राट चौधरी, ड्रोन उड़ाने पर तीन यूट्यूबर हिरासत में", ["बिहार के उपमुख्यमंत्री **सम्राट चौधरी** बक्सर के धरौली गांव पहुंचे।"], { how_long: "15 मिनट" }),
});
const office = { lang: "en", ours: "Deputy CM", article: "मुख्यमंत्री सम्राट चौधरी दोपहर करीब 3:10 बजे", right: "CM", kind: "office" };
const minutes = { lang: "hi", ours: "15 मिनट", article: "लगभग 50 मिनट तक वहां रहे", right: "50 मिनट", kind: "number" };

test("a correction is put in everywhere in the text of its language, when the article proves it", () => {
  const s = visit();
  const [{ fits, mistakes }] = readProof([{ n: 1, fits: true, mistakes: [office, minutes] }], [s]);
  assert.deepEqual([fits, mistakes.map((m) => m.why)], [true, ["", ""]]);
  assert.deepEqual(correct(s, mistakes), [["Deputy CM", "CM"], ["15 मिनट", "50 मिनट"]]);
  assert.deepEqual([s.en.h, s.en.p[0][1]], ["Bihar CM visits Buxar; three YouTubers held for drone", "Bihar CM **Samrat Choudhary** visited Dhauli village in Buxar."]);
  assert.deepEqual([s.hi.q[QUESTIONS.indexOf("how_long")], s.en.q[QUESTIONS.indexOf("how_long")]], ["50 मिनट", "15 minutes"], "(each language for itself)");
});

test("what can't be checked without an AI is not used", () => {
  const s = visit();
  const why = (m) => whyNot({ ...office, ...m }, s, s[m.lang || "en"]);
  assert.match(why({ ours: "Chief Secretary" }), /not in our text/);
  assert.match(why({ article: "उपमुख्यमंत्री विजय सिन्हा भी थे" }), /proof is not in the article/);
  assert.match(why({ article: "" }), /proof/);
  assert.match(why({ right: "मुख्यमंत्री" }), /language/);
  assert.match(why({ lang: "hi", ours: "उपमुख्यमंत्री", right: "CM" }), /language/);
  assert.match(why({ right: "deputy CM" }), /nothing to change/);
  assert.match(why({ right: "" }), /nothing to change/);
  assert.match(why({ right: "CM of Bihar, who came from Patna with the helicopter of the state government" }), /too long/);
  assert.match(why({ ...minutes, right: "55 मिनट" }), /a number that is not in the article/);
  assert.match(why({ right: "CM Vijay Sinha" }), /a name that is not in the article: Vijay, Sinha/);
  assert.equal(why({ right: "CM Samrat Chaudhary" }), "", "a name by its sound, whatever its spelling");
});

test("the question shows each story with the article, the day and only the answers that say something", () => {
  const prompt = proofText([visit(), visit()]);
  const real = prompt.split("Now the real stories")[1];
  assert.equal(real.match(/^=== STORY \d/gm).length, 2);
  assert.match(real, /Published: Sunday,? 27 December 2026\nARTICLE: बक्सर के धरौली/);
  assert.match(real, /OUR TEXT \(English\)\nheadline: Bihar Deputy CM visits Buxar; three YouTubers held for drone\ntext: Bihar Deputy CM Samrat Choudhary visited/);
  assert.match(real, /^how_long: 15 मिनट$/m);
  assert.doesNotMatch(real, /Not mentioned|जानकारी नहीं|\*\*/);
  assert.deepEqual(Object.keys(proofSchema().properties), ["texts"]);
});

test("stories without an entry in the answer are left alone, and so is a story when its entry can't be read", () => {
  const list = [{ n: 2, fits: false, mistakes: "none" }, { n: 9, fits: true, mistakes: [office] }, null];
  assert.deepEqual(readProof(list, [visit(), visit()]), [null, { fits: false, mistakes: [] }]);
});
