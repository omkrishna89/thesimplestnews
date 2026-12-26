import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { plainWords, RULES } from "../scripts/lib/plain-words.mjs";

test("newspaper words become everyday words", () => {
  assert.equal(plainWords("The police nabbed two men in order to stop the fraud", "en"), "The police caught two men to stop the fraud");
  assert.equal(plainWords("सर्वोच्च न्यायालय ने उद्देश्य पूछा", "hi"), "सुप्रीम कोर्ट ने मकसद पूछा");
});

test("names, parts of words and what somebody said stay as they are", () => {
  for (const s of ["Halt Station Road", "**Surge Ventures** gave money", "a non-halted train", 'He said "we will commence work in order to win"', "She said ‘we nabbed him’"]) assert.equal(plainWords(s, "en"), s);
  const said = "मंत्री ने कहा, \"हमारा उद्देश्य सेवा है\"";
  assert.equal(plainWords(said, "hi"), said);
  // the ' in "India's" and "farmers'" opens no quote, the one in 'don't' closes none
  assert.equal(plainWords("India's police nabbed the farmers' leader", "en"), "India's police caught the farmers' leader");
  assert.equal(plainWords("He said 'don't let them commence work' and commenced it", "en"), "He said 'don't let them commence work' and started it");
});

test("Hindi: names, titles and fixed terms stay, and the words around a new word still fit it", () => {
  // [sentence, what becomes of it], "=": nothing may change
  for (const [s, want] of JSON.parse(fs.readFileSync(new URL("./fixtures/words-hi.json", import.meta.url), "utf8"))) assert.equal(plainWords(s, "hi"), want === "=" ? s : want);
});

test("the tables are in order", () => {
  for (const lang of ["en", "hi"]) {
    assert.ok(RULES[lang].length > 300, `${lang}: ${RULES[lang].length} rules`);
    for (const [from, to] of RULES[lang]) {
      assert.ok(!from.test(""), `${from} fits an empty text`);
      from.lastIndex = 0;
      assert.ok(typeof to === "string" && !/undefined/.test(to), String(from));
      assert.ok(!/[«»]|undefined/.test(from.source + to), `${from}: a shared part is not written out`);
      // Hindi words in the Hindi table, English words in the English one (short forms like "AI" may stay)
      assert.ok(lang === "hi" ? !/[a-z]{4,}/.test(to) : !/[\u0900-\u097f]/.test(to), `${from} -> ${to}`);
    }
  }
});

test("a text that is already simple does not change, and a second time changes nothing more", () => {
  for (const [s, lang] of [["39 village heads joined a new party in Udaipur", "en"], ["उदयपुर में 39 सरपंच नई पार्टी में शामिल हुए", "hi"], ["Not mentioned", "en"], ["जानकारी नहीं", "hi"]]) assert.equal(plainWords(s, lang), s);
  const once = plainWords("The government hiked the price and commenced procurement of approximately 20 buses", "en");
  assert.equal(plainWords(once, "en"), once);
});
