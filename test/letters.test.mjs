import assert from "node:assert/strict";
import { test } from "node:test";
import { englishDates, fullWhere, hindiDates, inHindi, isNotSaid } from "../scripts/lib/answers.mjs";
import { badEnglish, badHindi, fixSmall, goodText, lettersPrompt, putText, readLetters, wrongTexts } from "../scripts/lib/letters.mjs";

const NOT = { hi: "जानकारी नहीं", en: "Not mentioned" };
// a story in the new form; only the given answers differ from "Not mentioned" (order: what who whom whose where when why which how …)
const story = (hi = {}, en = {}, more = {}) => {
  const q = (l, o) => Array.from({ length: 15 }, (_, i) => o[i] ?? NOT[l]);
  return { hi: { h: "राहुल गांधी ने सवाल उठाए", p: [["क्या हुआ", "राहुल गांधी ने सरकार से सवाल पूछे।"]], q: q("hi", hi), ...more.hi }, en: { h: "Rahul Gandhi asks questions", p: [["What happened", "Rahul Gandhi asked the government questions."]], q: q("en", en), ...more.en } };
};

test("a Hindi text in English letters or with a broken word is found; short forms and signs are fine", () => {
  for (const s of ["Congress leader Rahul Gandhi", "Constitution of India", "OpenAI", "रामayan सिंह", "फंडिंग गैپ के कारण", "रेवंत రెడ్డి", "कमrepeat ग्राहक", "शिवब。『ोर सिंह", "Aवयात्री और कर्मचारी"]) assert.ok(badHindi(s), s);
  // a Hindi date or amount that our own code put into an English sentence does not make it Hindi
  for (const s of ["To follow the new rules from 1 जनवरी, 2027.", "For cheating a man of 15 लाख rupees", "By 28 दिसंबर"]) assert.ok(badHindi(s), s);
  for (const s of ["28 दिसंबर", "15 लाख", "100 किमी", "CERT-In", "OMCs"]) assert.ok(!badHindi(s), s);
  for (const s of ["NASA", "UPI", "GST 2.0", "BJP और DMK।", "राहुल गांधी", "Vivo V80 FE स्मार्टफोन", "पीएम-eBus सेवा", "₹5 करोड़", "3डी", "SIR (वोटर लिस्ट की जांच)", "12.5%", "ज़्यादा‍ (10×20 फीट)"]) assert.ok(!badHindi(s), s);
  for (const s of ["MLA Naman Bिक्सल Kongari", "19 दिसंबर 2026", "By joining the party.ானது", "a <i>suo motu</i> statement"]) assert.ok(badEnglish(s), s);
  for (const s of ["Beyoncé’s café – ₹5 crore", "μ-law, 10×20 feet", "“Ranka says” … 50%"]) assert.ok(!badEnglish(s), s);
  assert.equal(inHindi("विदisha"), ""); // (a place's Hindi name with such letters is no name either)
  assert.equal(inHindi("विदिशा"), "विदिशा");
});

test("the wrong texts of a story: with the same text of the other language as a help", () => {
  const a = story({ 1: "Congress leader Rahul Gandhi", 3: "भारत का संविधान", 7: "कांग्रेस" }, { 1: "Rahul Gandhi", 2: "Dalits", 3: "Constitution of India", 7: "Kong्रेस party" });
  assert.deepEqual(wrongTexts(a), [
    { lang: "hi", at: ["q", 1], kind: 'answer to "Who?"', text: "Congress leader Rahul Gandhi", twin: "Rahul Gandhi" },
    { lang: "hi", at: ["q", 2], kind: 'answer to "Whom?"', text: "Dalits", twin: "" }, // only the English version has it
    { lang: "en", at: ["q", 7], kind: 'answer to "Which?"', text: "Kong्रेस party", twin: "कांग्रेस" },
  ]);
  assert.deepEqual(wrongTexts(story()), []);
  // "Where?" is put together by the website (only broken words are repaired); the headline and the points are looked at too
  assert.deepEqual(wrongTexts(story({ 4: "Lucknow" }, { 4: "Lucknow" })), []);
  assert.deepEqual(wrongTexts(story({ 4: "미국 और चीन" }, { 4: "US and China" })).map((x) => [x.at, x.twin]), [[["q", 4], "US and China"]]);
  const b = story({}, {}, { hi: { h: "Cryptography research", p: [["क्या हुआ", "रामayan सिंह ने सवाल पूछे।"]] } });
  assert.deepEqual(wrongTexts(b).map((x) => [x.at, x.kind]), [[["h"], "headline"], [["p", 0, 1], "sentence"]]);
  // one point less in English
  const c = story({}, {}, { hi: { p: [["गैپ", "पहली बात।"], ["कब", "दूसरी बात।"]] }, en: { p: [["When", "Raj ठाकरे spoke."]] } });
  assert.deepEqual(wrongTexts(c).map((x) => [x.lang, x.at, x.twin]), [["hi", ["p", 0, 0], ""], ["en", ["p", 0, 1], ""]]);
  // stories of the first version (9 answers, no points), and nothing at all
  assert.deepEqual(wrongTexts({ hi: { h: "खबर", q: ["कुछ हुआ", "OpenAI"] }, en: { h: "News", q: ["It happened", "OpenAI"] } }).map((x) => x.at), [["q", 1]]);
  assert.deepEqual(wrongTexts(undefined), []);
  assert.deepEqual(wrongTexts({ hi: { h: "x" } }), []);
});

test("the AI's lines are read by their numbers, checked, and put in their places", () => {
  const a = story({ 1: "Congress leader Rahul Gandhi", 3: "Constitution of India", 7: "2027 Uttar Pradesh assembly election", 9: "30,000 voters" }, { 1: "Rahul Gandhi", 3: "Constitution of India", 7: "2027 Uttar Pradesh assembly election", 9: "30,000 voters" });
  const items = wrongTexts(a);
  const p = lettersPrompt(items);
  assert.match(p, /^1\. Hindi, answer to "Who\?": Congress leader Rahul Gandhi \| Same text in the other language: Rahul Gandhi$/m);
  assert.match(p, /^4\. Hindi, answer to "How many\?": 30,000 voters/m);
  const got = readLetters('Here you go:\n2) भारत का संविधान\n1. Hindi, answer to "Who?": कांग्रेस नेता राहुल गांधी\n\n3. 2027 का यूपी विधानसभा चुनाव | Same text in the other language: x\n4. 3,000 मतदाता\n9. कुछ और', items);
  assert.deepEqual(got, ["कांग्रेस नेता राहुल गांधी", "भारत का संविधान", "2027 का यूपी विधानसभा चुनाव", null]); // (another number: not taken)
  got.forEach((t, i) => t && putText(a, items[i], t));
  assert.equal(a.hi.q[1], "कांग्रेस नेता राहुल गांधी");
  assert.deepEqual(wrongTexts(a).map((x) => x.at), [["q", 9]]);
  // the English name behind the Hindi one is left out, a short form stays
  const bank = [{ lang: "hi", at: ["q", 1], kind: "", text: "Yes Bank", twin: "" }, { lang: "hi", at: ["q", 7], kind: "", text: "Bharatiya Janata Party (BJP)", twin: "" }, { lang: "hi", at: ["q", 7], kind: "", text: "Indian Oil", twin: "" }];
  assert.deepEqual(readLetters("1. यस बैंक (Yes Bank)\n2. भारतीय जनता पार्टी (BJP)\n3. इंडियन ऑयल (IOC)", bank), ["यस बैंक", "भारतीय जनता पार्टी (BJP)", "इंडियन ऑयल (IOC)"]);
  // quote marks and stars around a text go, quotes inside it stay
  const quoted = [{ lang: "hi", at: ["q", 1], kind: "", text: "Working professionals", twin: "" }, { lang: "hi", at: ["q", 7], kind: "", text: "'Save girls' and 'Teach girls'", twin: "" }];
  assert.deepEqual(readLetters('1. "**नौकरी करने वाले लोग**"\n2. "बेटी बचाओ" और "बेटी पढ़ाओ"', quoted), ["नौकरी करने वाले लोग", '"बेटी बचाओ" और "बेटी पढ़ाओ"']);
  // one text left out or written twice: the lines behind it belong to other texts, nothing is taken
  assert.deepEqual(readLetters("1. भारतीय जनता पार्टी (BJP)\n2. इंडियन ऑयल", bank), [null, null, null]);
  assert.deepEqual(readLetters("1. यस बैंक\n2. यस बैंक\n3. भारतीय जनता पार्टी (BJP)\n4. इंडियन ऑयल", bank), [null, null, null]);
  assert.deepEqual(readLetters("", items), [null, null, null, null]);
  assert.deepEqual(readLetters(undefined, items), [null, null, null, null]);
});

test("a text is taken only in the right letters, about as long and with the same numbers", () => {
  const hi = { lang: "hi", text: "Delhi Fire Services", twin: "" };
  assert.ok(goodText("दिल्ली फायर सर्विस", hi));
  for (const s of ["Delhi Fire Services", "दिल्ली Fireसेवा", "जानकारी नहीं", "", "दिल्ली फायर सर्विस, जो राजधानी में आग बुझाने का काम करती है और 1942 में बनी थी", "दिल्ली फायर सर्विस 2"]) assert.ok(!goodText(s, hi), s);
  const en = { lang: "en", text: "MLA Naman Bिक्सल Kongari", twin: "विधायक नमन बिक्सल कोंगाड़ी" };
  assert.ok(goodText("MLA Naman Bixal Kongari", en));
  assert.ok(!goodText("विधायक नमन बिक्सल कोंगाड़ी", en));
  // a new name in English must sound like the Hindi one
  const name = { lang: "en", text: "Tikaram जूली meets Raj ठाकरे before the मुखिया term ends", twin: "" };
  assert.ok(goodText("Tikaram Jully meets Raj Thackeray before the village head's term ends", name));
  assert.ok(!goodText("Tikaram Juhi meets Raj Thackeray before the mukhiya term ends", name));
  const mla = { lang: "en", text: "MLA राजेश Singh", twin: "विधायक राजेश सिंह" };
  assert.ok(goodText("MLA Rajesh Singh", mla));
  for (const s of ["MLA Amit Singh", "MLA Rajesh Singh of Rampur"]) assert.ok(!goodText(s, mla), s);
  assert.ok(goodText("Women's scheme Aatmanirbhar", { lang: "en", text: "Women's scheme Aatmनिर्भर", twin: "" }));
  assert.ok(goodText("Kamal Singh Meena", { lang: "en", text: "Kamal ﺔ", twin: "कमल सिंह मीणा" })); // (the name stands in the Hindi text)
  assert.ok(goodText("5 करोड़ रुपये", { lang: "hi", text: "₹5 crore", twin: "" }));
  assert.ok(goodText("५ करोड़ रुपये", { lang: "hi", text: "₹5 crore", twin: "" }));
  for (const s of ["5 लाख रुपये", "Rs 5 crore = 5 करोड़ रुपये", "रकम: 5 करोड़ रुपये"]) assert.ok(!goodText(s, { lang: "hi", text: "₹5 crore", twin: "" }), s);
  assert.ok(goodText("3 लाख करोड़ रुपये", { lang: "hi", text: "₹3 lakh crore", twin: "" }));
  assert.ok(goodText("अरब देशों का गठबंधन", { lang: "hi", text: "Arab alliance", twin: "" })); // (अरब is a billion and Arab)
  // a lost "not" would say the opposite
  const not = { lang: "hi", text: "Akhilesh Yadav will not contest the election", twin: "" };
  assert.ok(goodText("अखिलेश यादव चुनाव नहीं लड़ेंगे", not));
  assert.ok(!goodText("अखिलेश यादव चुनाव लड़ेंगे", not));
});

test("dates and stray signs need no AI; other ways to say \"not mentioned\"", () => {
  const a = story({ 5: "24 Dec 2026", 1: "OpenAI" }, { 5: "शुक्रवार, 25 दिसंबर", 1: "Raj ठाकरे" });
  fixSmall(a);
  assert.deepEqual([a.hi.q[5], a.en.q[5], a.hi.q[1], a.en.q[1]], ["24 दिसंबर 2026", "Friday, 25 December", "OpenAI", "Raj ठाकरे"]);
  const b = story({ 0: "सरकार ने कहा。", 6: "From 1 January 2027" }, { 0: "By speaking at a camp.ﺔ" }, { hi: { p: [["क्या हुआ", "बैठक हुई है。"]] }, en: { p: [["", "Women rush to **fix their documents**. જેવા"]] } });
  fixSmall(b);
  assert.deepEqual([b.hi.q[0], b.hi.q[6], b.en.q[0], b.hi.p[0][1], b.en.p[0][1]], ["सरकार ने कहा।", "From 1 जनवरी 2027", "By speaking at a camp.", "बैठक हुई है।", "Women rush to **fix their documents**."]);
  assert.deepEqual(wrongTexts(b).map((x) => x.at), [["q", 6]]); // (the rest of that sentence is still English)
  // (a Hindi name after "Dr." is for the AI's repair; a loose word and the sentence's own hidden label go)
  const c = story({}, { 1: "Dr. अग्रवाल" }, { hi: { p: [["आरोपी क्या कहते हैं", "पुलिस जांच कर रही है। आरोपी क्या कहते हैं"], ["अब क्या", "सब पूछ रहे हैं कि अब क्या"]] }, en: { p: [["", "He is from **Ratlam**.ecosystem"], ["", "The site is example.com"]] } });
  fixSmall(c);
  assert.deepEqual([c.en.q[1], ...c.hi.p.map((x) => x[1]), ...c.en.p.map((x) => x[1])], ["Dr. अग्रवाल", "पुलिस जांच कर रही है।", "सब पूछ रहे हैं कि अब क्या", "He is from **Ratlam**.", "The site is example.com"]);
  // (a letter or a vowel sign that got stuck behind the full stop goes; the time of day and web addresses stay)
  const d = story({ 0: "लोगों ने प्रदर्शन किया।्" }, { 5: "At 11 a.m" }, { en: { p: [["", "They fight along with **Congress**.g"], ["", "He joined the party.g"], ["", "Apply at pmsuryaghar.gov.in"], ["", "The shop opens at **11 a**.m"]] } });
  fixSmall(d);
  assert.deepEqual([d.hi.q[0], d.en.q[5], ...d.en.p.map((x) => x[1])], ["लोगों ने प्रदर्शन किया।", "At 11 a.m", "They fight along with **Congress**.", "He joined the party.", "Apply at pmsuryaghar.gov.in", "The shop opens at **11 a**.m"]);
  fixSmall(undefined);
  assert.equal(englishDates("23 दिसंबर 2026"), "23 December 2026");
  for (const s of ["Information not available", "जानकारी उपलब्ध नहीं है", "कुछ जानकरी नहीं", "अज्ञात", "नहीं", "पता नहीं", "उल्लेख नहीं किया गया है।", "Not disclosed", "—"]) assert.ok(isNotSaid(s), s);
  for (const s of ["अज्ञात साइबर ठग", "जानकारी देकर", "Unknown attackers", "नहीं रहे अभिनेता", "Not clear water", "-5 degrees"]) assert.ok(!isNotSaid(s), s);
  const want = { "24 Dec 2026": "24 दिसंबर 2026", "Dec. 24, 2026": "24 दिसंबर, 2026", "Monday, 21 Dec 2026": "सोमवार, 21 दिसंबर 2026", "5 Sept": "5 सितंबर", January: "जनवरी", "March 2027": "मार्च 2027", Thursday: "गुरुवार", "शुक्रवार, 25 December": "शुक्रवार, 25 दिसंबर", "Dec 24-25, 2026": "24-25 दिसंबर, 2026", "24 Dec to 2 Jan": "24 दिसंबर to 2 जनवरी" };
  for (const [a, b] of Object.entries(want)) assert.equal(hindiDates(a), b);
  for (const s of ["15 marks", "20 Decent people", "3 Mayors", "2 Augustin Road", "25 दिसंबर", "This week", "2027 may be tough", "75,000 Jan Dhan accounts", "10,000 Jan Aushadhi Kendras"]) assert.equal(hindiDates(s), s);
});

test("\"Where?\" in English leaves out a place name with broken letters", () => {
  const opt = { answer: "Laksar, Haridwar", loc: { c: "in", s: "uk", d: "haridwar" }, lang: "en", states: { uk: { en: "Uttarakhand", hi: "उत्तराखंड" } }, names: {}, countries: {} };
  const place = { country: "India", state: "Uttarakhand", district: "Haridwar", tehsil: "Laksar" };
  assert.equal(fullWhere({ ...opt, place: { ...place, local: "Dhanौरी" } }), "Tehsil Laksar, district Haridwar, Uttarakhand, India");
  assert.match(fullWhere({ ...opt, answer: "Dhanauri, Haridwar", place: { ...place, local: "Dhanauri" } }), /^Dhanauri \(tehsil Laksar, district Haridwar\)/);
});
