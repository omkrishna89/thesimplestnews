// The second reading (scripts/lib/proof.mjs): which corrections may be used, and how the question looks
import assert from "node:assert/strict";
import { test } from "node:test";
import { QUESTIONS } from "../scripts/lib/answers.mjs";
import { PROOF_SCHEMA, correct, notFound, proofText, readProof, whyNot } from "../scripts/lib/proof.mjs";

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
  const t = visit();
  correct(t, [{ ...office, ours: "Bihar Deputy CM", right: "the Bihar CM", why: "" }]);
  assert.equal(t.en.h, "The Bihar CM visits Buxar; three YouTubers held for drone", "a sentence begins with a capital letter");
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

// (real answers of Gemini to the first test, 2 January 2027; the articles are shortened)
const other = (title, article, hi, en = "News") => ({ title, text: article, published: Date.parse("2026-12-31T12:00:00+05:30"), en: text("en", en, []), hi: text("hi", hi, []) });
const use = (s, m) => {
  const [{ mistakes }] = readProof([{ n: 1, fits: true, mistakes: [m] }], [s]);
  return mistakes[0].why || correct(s, mistakes)[0]?.[1];
};
test("amounts are compared by what they are worth, and Hindi texts get Hindi units", () => {
  const apes = () => other("Ancient ape fossils found", "The fossils are between 6 million and 7 million years old, the team said. The dig cost $900 million.", "6 से 7 करोड़ साल पुराने कंकाल मिले, खर्च 90 करोड़ डॉलर");
  const m = { lang: "hi", ours: "6 से 7 करोड़ साल", article: "between 6 million and 7 million years old", kind: "number" };
  assert.equal(use(apes(), { ...m, right: "6 से 7 मिलियन साल" }), "60 से 70 लाख साल");
  assert.match(use(apes(), { ...m, right: "8 से 9 मिलियन साल" }), /an amount that is not in the article/);
  assert.match(use(apes(), { ...m, ours: "90 करोड़ डॉलर", article: "The dig cost $900 million", right: "900 मिलियन डॉलर" }), /nothing to change/, "the same amount");
  const poll = other("Voter list", "The final list has 74,49,957 voters.", "सूची", "74.4 million voters in the final list");
  assert.equal(use(poll, { lang: "en", ours: "74.4 million voters", article: "The final list has 74,49,957 voters", right: "7.45 million voters", kind: "number" }), "7.45 million voters");
});

test("million tonnes in the article's short form (44.07 MT), and a range", () => {
  const ore = () => other("NMDC iron ore output rises", "The company produced 44.07 MT of iron ore, up from 36.9 MT a year earlier. It pays 15,000 to 20,000 crore.", "NMDC ने 44 लाख टन लौह अयस्क निकाला", "NMDC digs 44.07 million tonnes of iron ore, sells 50 million, pays 15,000 to 20,000 crore");
  const m = { lang: "hi", ours: "44 लाख टन", article: "44.07 MT of iron ore", kind: "number" };
  assert.equal(use(ore(), { ...m, right: "440 लाख टन" }), "440 लाख टन");
  assert.match(use(ore(), { ...m, right: "4,400 लाख टन" }), /an amount that is not in the article/);
  assert.match(use(ore(), { ...m, right: "500 लाख टन" }), /an amount that is not in the article/, "(the article has no 50)");
  assert.deepEqual(notFound(ore()), ["50 million", "44 लाख"]);
});

test("an invented detail may go without a proof, but only when the article really doesn't have it, and nothing new comes in its place", () => {
  const fraud = () => other("इंदौर में ठगी", "इंदौर में ठगों ने एक महिला से 2 लाख रुपये के गहने ठग लिए।", "खबर", "Gang cheats Sushila Verma, a 68-year-old woman, in Indore");
  const m = { lang: "en", ours: "Sushila Verma, a 68-year-old woman,", article: "", right: "a woman", kind: "invented" };
  assert.equal(use(fraud(), m), "a woman");
  assert.match(use(fraud(), { ...m, right: "a teacher" }), /proof is not in the article/);
  assert.match(use(fraud(), { ...m, kind: "who" }), /proof is not in the article/);
  assert.match(use(fraud(), { ...m, ours: "in Indore", right: "in" }), /proof is not in the article/, "the article has it");
  const two = other("इंदौर में ठगी", "इंदौर में ठगों ने 2 महिलाओं से गहने ठग लिए।", "खबर", "Gang cheats 2 women in Ratlam");
  assert.match(use(two, { ...m, ours: "2 women in Ratlam", right: "women" }), /proof is not in the article/, "Ratlam is invented, but the article has the number, too");
  const pounds = () => other("UK fraud", "The firm lost 72 million pounds.", "कंपनी को 7.2 करोड़ पाउंड (₹72 करोड़ से ज्यादा) का नुकसान");
  assert.equal(use(pounds(), { lang: "hi", ours: "(₹72 करोड़ से ज्यादा)", article: "", right: "", kind: "invented" }), "");
  const s = pounds();
  correct(s, readProof([{ n: 1, fits: true, mistakes: [{ lang: "hi", ours: "(₹72 करोड़ से ज्यादा)", article: "", right: "", kind: "invented" }] }], [s])[0].mistakes);
  assert.equal(s.hi.h, "कंपनी को 7.2 करोड़ पाउंड का नुकसान", "(no empty place stays)");
  const open = pounds();
  assert.equal(use(open, { lang: "hi", ours: "₹72 करोड़ से ज्यादा", article: "", right: "", kind: "invented" }), "");
  assert.equal(open.hi.h, "कंपनी को 7.2 करोड़ पाउंड का नुकसान", "(nor empty brackets)");
});

test("the proof may be given in the other language: an amount by its value, an office with the person's name", () => {
  const farmers = () => other("धान खरीदी का रिकॉर्ड", "25.24 लाख से अधिक किसानों को पैसा मिला। मुख्यमंत्री विष्णु देव साय ने बधाई दी।", "खबर", "Over 25 million farmers paid, says Deputy Chief Minister Vishnu Deo Sai");
  const m = { lang: "en", ours: "25 million", article: "25.24 lakh farmers", right: "2.5 million", kind: "number" };
  assert.equal(use(farmers(), m), "2.5 million");
  assert.match(use(farmers(), { ...m, article: "26.8 lakh farmers", right: "2.68 million" }), /proof is not in the article/);
  const office = { lang: "en", ours: "Deputy Chief Minister Vishnu Deo Sai", article: "Chief Minister Vishnu Deo Sai congratulated", right: "Chief Minister Vishnu Deo Sai", kind: "office" };
  assert.equal(use(farmers(), office), "Chief Minister Vishnu Deo Sai");
  assert.match(use(farmers(), { ...office, article: "Governor Vishnu Deo Sai", right: "Prime Minister Vishnu Deo Sai" }), /proof is not in the article/);
});

test("a program names the numbers and the people of our text that the article doesn't have", () => {
  const s = other("इंदौर में ठगी", "इंदौर में ठगों ने 31 दिसंबर को एक महिला से 2.5 लाख रुपये के गहने ठग लिए। एसआई राकेश शर्मा जांच कर रहे हैं।", "68 साल की महिला से 25 लाख की ठगी", "Gang cheats Sushila Verma out of ₹2.5 lakh on 31 December 2026, says SI Rakesh Sharma");
  assert.deepEqual(notFound(s), ["Sushila Verma", "25 लाख", "68"]);
  assert.match(proofText([s]).split("Now the real stories")[1], /^CHECK: Sushila Verma; 25 लाख; 68$/m);
  assert.match(proofText([visit()]).split("Now the real stories")[1], /^CHECK: 15$/m);
  assert.deepEqual(notFound(other("ठगी", "तीन लोग पकड़े गए।", "3 लोग पकड़े गए", "3 men caught")), [], "a small number may stand there in words");
});

test("places: our text may say more about them than the article, and the answer to 'Where?' is not shown", () => {
  const s = { title: "अतरौली में जनसभा", text: "मुख्यमंत्री ने अतरौली की जनसभा में युवाओं से बात की। वह मध्य पूर्व के संकट पर भी बोले।", published: Date.parse("2026-12-31T12:00:00+05:30"),
    en: text("en", "CM speaks in Atrauli, Uttar Pradesh", ["He spoke to the youth of Atrauli in Aligarh, in the United States' words."], { where: "Atrauli, Aligarh, Navapur Town" }), hi: text("hi", "अतरौली, अलीगढ़ में जनसभा", ["वह मध्य प्रदेश के संकट पर भी बोले।"], { where: "अतरौली, अलीगढ़" }) };
  assert.deepEqual(notFound(s), [], "the state and the country are no mistake");
  const asked = proofText([s]).split("Now the real stories")[1];
  assert.match(asked, /^headline: अतरौली, अलीगढ़ में जनसभा$/m);
  assert.doesNotMatch(asked, /^where:|^CHECK/m);
  assert.match(use(s, { lang: "hi", ours: "अतरौली, अलीगढ़", article: "अतरौली की जनसभा", right: "अतरौली", kind: "place" }), /less exactly/);
  assert.equal(use(s, { lang: "hi", ours: "मध्य प्रदेश", article: "मध्य पूर्व के संकट पर", right: "मध्य पूर्व", kind: "place" }), "मध्य पूर्व");
});

test("one word that means several people is left alone, and so is a former office when the article has one", () => {
  const s = other("CM and ministers meet", "Chief Minister Omar Abdullah met the ministers. Former SDM Ram Singh was there; SDM Anil Kumar spoke.", "खबर", "The minister met another minister and former SDM Ram Singh");
  assert.match(use(s, { lang: "en", ours: "minister", article: "Chief Minister Omar Abdullah met", right: "chief minister", kind: "office" }), /several/);
  assert.match(use(s, { lang: "en", ours: "former SDM", article: "SDM Anil Kumar spoke", right: "SDM", kind: "office" }), /former office/);
  const now = other("SDM visits", "SDM Anil Kumar visited the village.", "खबर", "Visit of former SDM Anil Kumar");
  assert.equal(use(now, { lang: "en", ours: "former SDM", article: "SDM Anil Kumar visited", right: "SDM", kind: "office" }), "SDM");
});

test("the question shows each story with the article, the day and only the answers that say something", () => {
  const prompt = proofText([visit(), visit()]);
  const real = prompt.split("Now the real stories")[1];
  assert.equal(real.match(/^=== STORY \d/gm).length, 2);
  assert.match(real, /Published: Sunday,? 27 December 2026\nARTICLE: बक्सर के धरौली/);
  assert.match(real, /OUR TEXT \(English\)\nheadline: Bihar Deputy CM visits Buxar; three YouTubers held for drone\ntext: Bihar Deputy CM Samrat Choudhary visited/);
  assert.match(real, /^how_long: 15 मिनट$/m);
  assert.doesNotMatch(real, /Not mentioned|जानकारी नहीं|\*\*/);
  assert.deepEqual(Object.keys(PROOF_SCHEMA.properties), ["texts"]);
});

test("stories without an entry in the answer are left alone, and so is a story when its entry can't be read", () => {
  const list = [{ n: 2, fits: false, mistakes: "none" }, { n: 9, fits: true, mistakes: [office] }, null];
  assert.deepEqual(readProof(list, [visit(), visit()]), [null, { fits: false, mistakes: [] }]);
});
