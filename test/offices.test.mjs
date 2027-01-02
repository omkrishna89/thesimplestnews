// Offices (scripts/lib/offices.mjs): the AI's memory ("Bihar Deputy CM Samrat Choudhary") against the newspapers of these days.
import test from "node:test";
import assert from "node:assert/strict";
import { fixOffices, learnOffices } from "../scripts/lib/offices.mjs";

const DAY = Date.parse("2027-01-01T12:00:00+05:30");
const H = 3600e3;
const PAPERS = ["Prabhat Khabar", "Dainik Bhaskar", "NDTV"];
// n headlines of different newspapers, one an hour
const papers = (make, n = 6, at = DAY) => Array.from({ length: n }, (_, i) => ({ t: make(i), x: "", p: at - i * H, pub: { en: PAPERS[i % 3] } }));
const story = (hi, en, more = {}) => ({
  id: "s1", t: "", x: "", p: DAY, pub: { en: "NDTV" },
  a: { hi: { h: hi[0], p: [["क्या हुआ", hi[1] || ""]], q: [hi[2] || ""] }, en: { h: en[0], p: [["What happened", en[1] || ""]], q: [en[2] || ""] } },
  ...more,
});
const bihar = papers((i) => [`CM सम्राट चौधरी का ऐलान ${i}`, `मुख्यमंत्री सम्राट चौधरी ने कहा ${i}`, `Bihar CM Samrat Choudhary opens bridge ${i}`][i % 3]);

test("an office from the AI's memory gets the newspapers' office, in both languages, with and without the name", () => {
  const s = story(
    ["बिहार के मंत्री ने अपराधियों को चेतावनी दी", "बिहार के उपमुख्यमंत्री **सम्राट चौधरी** ने कहा।", "सम्राट चौधरी (बिहार के मंत्री)"],
    ["Bihar Deputy CM warns criminals", "Bihar Minister **Samrat Chaudhary** said so.", "Deputy Chief Minister Samrat Choudhary"],
  );
  assert.deepEqual(fixOffices(s, learnOffices(bihar)).slice(0, 2), [["Bihar Deputy CM", "Bihar CM"], ["Deputy Chief Minister", "Chief Minister"]]);
  assert.deepEqual(s.a.hi, { h: "बिहार के मुख्यमंत्री ने अपराधियों को चेतावनी दी", p: [["क्या हुआ", "बिहार के मुख्यमंत्री **सम्राट चौधरी** ने कहा।"]], q: ["सम्राट चौधरी (बिहार के मुख्यमंत्री)"] });
  assert.deepEqual(s.a.en, { h: "Bihar CM warns criminals", p: [["What happened", "Bihar Chief Minister **Samrat Chaudhary** said so."]], q: ["Chief Minister Samrat Choudhary"] });
  assert.deepEqual(fixOffices(s, learnOffices(bihar)), [], "nothing is left to do");
});

test("former offices: put there, or taken away", () => {
  const people = learnOffices([
    ...papers((i) => `Former Bangladesh PM Sheikh Hasina to return ${i}`),
    ...papers((i) => `राष्ट्रपति डोनाल्ड ट्रंप ने कहा ${i}`),
  ]);
  const s = story(["शेख हसीना लौटेंगी", "प्रधानमंत्री शेख हसीना ने पूर्व राष्ट्रपति डोनाल्ड ट्रंप से बात की।"], ["Hasina to return", "Prime Minister Sheikh Hasina spoke to Donald Trump."]);
  assert.ok(fixOffices(s, people).length);
  assert.equal(s.a.hi.p[0][1], "पूर्व प्रधानमंत्री शेख हसीना ने राष्ट्रपति डोनाल्ड ट्रंप से बात की।");
  assert.equal(s.a.en.p[0][1], "Former Prime Minister Sheikh Hasina spoke to Donald Trump.");
  const then = story(["शेख हसीना", "हटाई गई प्रधानमंत्री शेख हसीना ने कहा।"], ["Hasina", "Bangladesh's ousted Prime Minister Sheikh Hasina said so."]);
  assert.deepEqual(fixOffices(then, people), [], "the time is told already");
  const state = story(["", ""], ["", "He met Bihar CM Nitish Kumar."]);
  assert.deepEqual(fixOffices(state, learnOffices(papers((i) => `Former CM Nitish Kumar speaks ${i}`))), [["Bihar CM", "former Bihar CM"]]);
  assert.equal(state.a.en.p[0][1], "He met former Bihar CM Nitish Kumar.");
});

test("what is not sure stays", () => {
  const text = [["", "बिहार के मंत्री सम्राट चौधरी ने कहा।"], ["", "Bihar minister Samrat Choudhary said so."]];
  const stays = (people, s, why) => assert.deepEqual(fixOffices(s, learnOffices(people)), [], why);
  stays(bihar.slice(0, 4), story(...text), "only 4 texts");
  stays(bihar.map((s) => ({ ...s, pub: { en: "NDTV" } })), story(...text), "only one newspaper");
  stays([...bihar, ...papers((i) => `Bihar minister Samrat Choudhary speaks ${i}`, 2)], story(...text), "the newspapers don't agree");
  stays([...papers((i) => `CM सम्राट चौधरी का ऐलान ${i}`, 20), ...papers((i) => `Bihar minister Samrat Choudhary speaks ${i}`, 2)], story(...text), "two of 22 say what our text says");
  stays([...bihar, ...papers((i) => `पूर्व मुख्यमंत्री सम्राट चौधरी ने कहा ${i}`, 1)], story(...text), "6 of 7 agree: not enough");
  stays(papers((i) => `CM सम्राट चौधरी का ऐलान ${i}`, 6, DAY - 5 * 24 * H), story(...text), "said long before the story: offices change");
  stays(bihar, story(...text, { t: "Bihar minister Samrat Choudhary opens school" }), "the story's own newspaper says so");
  // another office that does not exclude the newspapers' one
  stays(papers((i) => `Deputy CM Brajesh Pathak in Lucknow ${i}`), story(["", "स्वास्थ्य मंत्री ब्रजेश पाठक ने कहा।"], ["", "Health Minister Brajesh Pathak said so."]), "a Deputy CM has a ministry, too");
  stays(papers((i) => `Union minister Jayant Chaudhary speaks ${i}`), story(["", ""], ["", "RLD president Jayant Chaudhary said so."]), "a party's president");
  // no person at all
  stays(papers((i) => `सीएम बनने के बाद पहला दौरा ${i}`), story(["", "मंत्री बनने के बाद वे आए।"], ["", "He came after becoming a minister."]), "'बनने के' is nobody");
});

test("the office without a name: only when the story names nobody else with it", () => {
  const people = learnOffices(bihar);
  const two = story(["", ""], ["Bihar minister opens school", "Minister Samrat Choudhary and minister Swatantra Singh came. Several ministers were there, and a former minister, too."]);
  assert.ok(fixOffices(two, people).length);
  assert.equal(two.a.en.h, "Bihar minister opens school", "it may be the other one");
  assert.equal(two.a.en.p[0][1], "Chief Minister Samrat Choudhary and minister Swatantra Singh came. Several ministers were there, and a former minister, too.");
  const one = story(["", "कई मंत्री और मंत्री सम्राट चौधरी आए।"], ["The minister came", "Minister Samrat Choudhary came. He is no home minister."]);
  assert.ok(fixOffices(one, people).length);
  assert.equal(one.a.en.h, "The Chief Minister came");
  assert.equal(one.a.en.p[0][1], "Chief Minister Samrat Choudhary came. He is no home minister.");
  assert.equal(one.a.hi.p[0][1], "कई मंत्री और मुख्यमंत्री सम्राट चौधरी आए।");
});
