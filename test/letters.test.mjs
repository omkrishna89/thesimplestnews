import assert from "node:assert/strict";
import { test } from "node:test";
import { englishDates, fullWhere, hindiDates, inHindi, isNotSaid } from "../scripts/lib/answers.mjs";
import { badEnglish, badHindi, fixSmall, goodText, isCut, lettersPrompt, putText, readLetters, wrongTexts } from "../scripts/lib/letters.mjs";

const NOT = { hi: "जानकारी नहीं", en: "Not mentioned" };
// a story in the new form; only the given answers differ from "Not mentioned" (order: what who whom whose where when why which how …)
const story = (hi = {}, en = {}, more = {}) => {
  const q = (l, o) => Array.from({ length: 15 }, (_, i) => o[i] ?? NOT[l]);
  return { hi: { h: "राहुल गांधी ने सवाल उठाए", p: [["क्या हुआ", "राहुल गांधी ने सरकार से सवाल पूछे।"]], q: q("hi", hi), ...more.hi }, en: { h: "Rahul Gandhi asks questions", p: [["What happened", "Rahul Gandhi asked the government questions."]], q: q("en", en), ...more.en } };
};
// … and one of its texts after fixSmall (at: "h", "p" or the answer's number). The robot runs every 30 minutes: a second time changes nothing more
const fixed = (lang, at, text, more = {}) => {
  const a = { ...story({}, {}, more), place: more.place };
  const x = a[lang];
  if (at === "h") x.h = text;
  else if (at === "p") x.p = [["", text]];
  else x.q[at] = text;
  fixSmall(a);
  const once = structuredClone(a);
  fixSmall(a);
  assert.deepEqual(a, once, text);
  return at === "h" ? x.h : at === "p" ? x.p[0][1] : x.q[at];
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
  // ("थरूर" once became "Thackeray"; a soft letter may differ, and "सिंह" is "Singh")
  for (const [hindi, right, wrong] of ["थरूर Tharoor Thackeray", "ठाकरे Thackeray Tharoor", "रमेश Ramesh Rajesh", "महेश Mahesh Mukesh", "सिंह Singh Sinha", "दिल्ली Delhi Dilip", "एटा Etah Agra", "लखनऊ Lucknow Lakhimpur", "सिंधिया Scindia Sidhu", "उन्नाव Unnao Unchahar", "तोगड़िया Togadia Tomar", "कानपुर Kanpur Karnataka", "अखिलेश Akhilesh Abhishek", "प्रियंका Priyanka Prakash", "शिवराज Shivraj Shivpuri", "किरोड़ी Kirodi Kiran", "गोवा Goa Gonda", "पुलिस Police Poonam", "वेंस Vance Varun", "स्कूल School Saharanpur", "शुभेंदु Suvendu Surendra", "इजराइल Israel Ireland", "सोनीपत Sonipat Panipat", "वाहिद Wahid Veer", "एसोसिएशन Association Asansol", "स्टेशन Station Sitapur"].map((x) => x.split(" "))) {
    const said = { lang: "en", text: `Leader ${hindi} speaks`, twin: "" };
    assert.ok(goodText(`Leader ${right} speaks`, said), right);
    assert.ok(!goodText(`Leader ${wrong} speaks`, said), wrong);
  }
  // (a name in bold letters is a name, too)
  const bold = { lang: "en", text: "MP **थरूर** praised the government.", twin: "सांसद **थरूर** ने सरकार की तारीफ की।" };
  assert.deepEqual(["Tharoor", "Thackeray"].map((x) => goodText(`MP **${x}** praised the government.`, bold)), [true, false]);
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
  assert.deepEqual([b.hi.q[0], b.hi.q[6], b.en.q[0], b.hi.p[0][1], b.en.p[0][1]], ["सरकार ने कहा", "From 1 जनवरी 2027", "By speaking at a camp", "बैठक हुई है।", "Women rush to **fix their documents**."]);
  assert.deepEqual(wrongTexts(b).map((x) => x.at), [["q", 6]]); // (the rest of that sentence is still English)
  // (a Hindi name after "Dr." is for the AI's repair; a loose word and the sentence's own hidden label go)
  const c = story({}, { 1: "Dr. अग्रवाल" }, { hi: { p: [["आरोपी क्या कहते हैं", "पुलिस जांच कर रही है। आरोपी क्या कहते हैं"], ["अब क्या", "सब पूछ रहे हैं कि अब क्या"]] }, en: { p: [["", "He is from **Ratlam**.ecosystem"], ["", "The site is example.com"]] } });
  fixSmall(c);
  assert.deepEqual([c.en.q[1], ...c.hi.p.map((x) => x[1]), ...c.en.p.map((x) => x[1])], ["Dr. अग्रवाल", "पुलिस जांच कर रही है।", "सब पूछ रहे हैं कि अब क्या", "He is from **Ratlam**.", "The site is example.com"]);
  // (a letter or a vowel sign that got stuck behind the full stop goes; the time of day and web addresses stay)
  const d = story({ 0: "लोगों ने प्रदर्शन किया।्" }, { 5: "At 11 a.m" }, { en: { p: [["", "They fight along with **Congress**.g"], ["", "He joined the party.g"], ["", "Apply at pmsuryaghar.gov.in"], ["", "The shop opens at **11 a**.m"]] } });
  fixSmall(d);
  assert.deepEqual([d.hi.q[0], d.en.q[5], ...d.en.p.map((x) => x[1])], ["लोगों ने प्रदर्शन किया", "At 11 a.m", "They fight along with **Congress**.", "He joined the party.", "Apply at pmsuryaghar.gov.in", "The shop opens at **11 a**.m"]);
  fixSmall(undefined);
  assert.equal(englishDates("23 दिसंबर 2026"), "23 December 2026");
  for (const s of ["Information not available", "जानकारी उपलब्ध नहीं है", "कुछ जानकरी नहीं", "अज्ञात", "नहीं", "पता नहीं", "उल्लेख नहीं किया गया है।", "Not disclosed", "—"]) assert.ok(isNotSaid(s), s);
  for (const s of ["अज्ञात साइबर ठग", "जानकारी देकर", "Unknown attackers", "नहीं रहे अभिनेता", "Not clear water", "-5 degrees"]) assert.ok(!isNotSaid(s), s);
  const want = { "24 Dec 2026": "24 दिसंबर 2026", "Dec. 24, 2026": "24 दिसंबर, 2026", "Monday, 21 Dec 2026": "सोमवार, 21 दिसंबर 2026", "5 Sept": "5 सितंबर", January: "जनवरी", "March 2027": "मार्च 2027", Thursday: "गुरुवार", "शुक्रवार, 25 December": "शुक्रवार, 25 दिसंबर", "Dec 24-25, 2026": "24-25 दिसंबर, 2026", "24 Dec to 2 Jan": "24 दिसंबर to 2 जनवरी" };
  for (const [a, b] of Object.entries(want)) assert.equal(hindiDates(a), b);
  for (const s of ["15 marks", "20 Decent people", "3 Mayors", "2 Augustin Road", "25 दिसंबर", "This week", "2027 may be tough", "75,000 Jan Dhan accounts", "10,000 Jan Aushadhi Kendras"]) assert.equal(hindiDates(s), s);
});

test("pieces of words, the paragraph's topic and the code of a web page go", () => {
  const sentences = {
    "Anti-India talk is back in Dhaka after the developments.es": "Anti-India talk is back in Dhaka after the developments.",
    "He gifted the kids **chocolates and candies**. obce": "He gifted the kids **chocolates and candies**.",
    "Odisha gets **60.74%** and Chhattisgarh **39.26%**.ot": "Odisha gets **60.74%** and Chhattisgarh **39.26%**.",
    "He was a judge until November 29, 2026.l": "He was a judge until November 29, 2026.",
    "Silver traded on the Multi Commodity Exchange (MCX).l": "Silver traded on the Multi Commodity Exchange (MCX).",
    "It is part of the **Ayushman Bharat scheme**.id": "It is part of the **Ayushman Bharat scheme**.",
    "**Bajel Projects** shares jumped **14 percent** on Friday. stock market": "**Bajel Projects** shares jumped **14 percent** on Friday.",
    "**Rahul Patil** is the new CTO of **Anthropic**. artificial intelligence": "**Rahul Patil** is the new CTO of **Anthropic**.",
    ");</text> He accused Chief Minister **Revanth Reddy**.": "He accused Chief Minister **Revanth Reddy**.",
  };
  for (const [was, now] of Object.entries(sentences)) assert.equal(fixed("en", "p", was), now);
  assert.equal(fixed("en", 8, "By hitting a 5 percent upper circuit.jou"), "By hitting a 5 percent upper circuit.");
  for (const s of ["They met U.S. troops", "It opens at 10 a.m. today", "Watch it on Character.ai", "The file is called Happy New Year.apk", "The fake website is pmkisanhelp.top", "50 gyms opened by Cult.fit", "Startup Sugar.fit", "The bot is called Perplexity.bot", "It was made by Agents.inc", "Write to **help@iitk.ac.in**", "He bought an iPhone", "She has passed the B.ed", "It was opened by Prof. Ram Singh"]) assert.equal(fixed("en", "p", s), s);
  assert.equal(fixed("hi", "p", ");</text> इन पैसों से महिलाओं ने **582 बसें** खरीदी हैं।"), "इन पैसों से महिलाओं ने **582 बसें** खरीदी हैं।");
  assert.equal(fixed("hi", "p", "); इस प्रोजेक्ट की लागत **9,596 करोड़ रुपये** है।"), "इस प्रोजेक्ट की लागत **9,596 करोड़ रुपये** है।");
  const a = story({}, {}, { hi: { p: [["स्थिति क्या है}],", "हालात सामान्य हैं।"]] } });
  fixSmall(a);
  assert.equal(a.hi.p[0][0], "स्थिति क्या है");
  for (const s of ["₹15,000 per acre per year (demanded); ₹30,000-crore package (govt)", "Janata Dal (United) [JD(U)]"]) assert.equal(fixed("en", 10, s), s);
});

test("a word begun and then written whole, a word twice, and the AI's own talk", () => {
  const begun = ["ब बजट में रेलवे के लिए प्रस्ताव", "आ आरा में धान खरीद की समीक्षा", "मु मुलायम के गढ़ मैनपुरी में", "हि हिस्सेदारी कितनी बची", "सू सूखे के असर से निपटने के लिए", "शे शेयरों का हाल क्या रहा", "मा मालिक ने क्या किया", "न नए रूटों पर मांग बढ़ने के कारण", "लोक लोकसभा चुनाव में हार के बाद", "सुन सुनवाई की तारीख बदलकर", "कवर कवरेज शुरू करके", "फर फर्म के नाम से खाता खोलकर", "न्यू न्यूयॉर्क", "अ Ankara, तुर्की", "ए Accenture सीईओ जूली स्वीट", "म Malkajgiri पुलिस, हैदराबाद", "ब BSE सेंसेक्स और NSE निफ्टी"];
  for (const s of begun) assert.equal(fixed("hi", 8, s), s.replace(/^\S+ /, ""));
  assert.equal(fixed("hi", 8, "प्रेस नोट और ब बयानों के जरिए"), "प्रेस नोट और बयानों के जरिए");
  assert.equal(fixed("hi", "h", "वाजपेयी की जयंती सुशासन दिवस के रूप में म मनेगी"), "वाजपेयी की जयंती सुशासन दिवस के रूप में मनेगी");
  const twice = {
    "वह पिछले **15 साल** से से सत्ता में हैं": "वह पिछले **15 साल** से सत्ता में हैं",
    "पटना में में बारिश, सरकार ने ने अलर्ट जारी किया": "पटना में बारिश, सरकार ने अलर्ट जारी किया",
    "शेख हसीना का का सबके सामने सामने आना": "शेख हसीना का सबके सामने आना",
    "गगनयान गगनयान जी-1 मिशन ने पूरा किया काम": "गगनयान जी-1 मिशन ने पूरा किया काम",
    "बिजली जैसी बुनियादी **बुनियादी सुविधाओं** की कमी": "बिजली जैसी **बुनियादी सुविधाओं** की कमी",
    "चीफ इंजीनियर इंजीनियर **राहुल नंदा** ने की समीक्षा": "चीफ इंजीनियर **राहुल नंदा** ने की समीक्षा",
    "पेशेवर पेशेवर और कर्मचारी": "पेशेवर और कर्मचारी",
    "बीडीओ अखंडनगर अखंडनगर": "बीडीओ अखंडनगर",
    "पीएम मोदी ने 'मन की बात' में स्टार्टअप चिल्जो की की तारीफ": "पीएम मोदी ने 'मन की बात' में स्टार्टअप चिल्जो की तारीफ की",
  };
  for (const [was, now] of Object.entries(twice)) assert.equal(fixed("hi", "h", was), now);
  const right = ["दो दोस्तों में झगड़ा", "लोकसभा व विधानसभा चुनाव साथ होंगे", "न नए टैक्स, न महंगाई", "न नए टैक्स लगे ना दाम बढ़े", "न नियम, न कानून", "कि किसानों को पैसा मिले", "को को-ऑपरेटिव बैंक में", "शेयर शेयर बाजार में 55% ऊपर खुले", "पूर्व मंत्री **मंत्री प्रसाद नैथानी** बोले", "श्री श्री रविशंकर", "धीरे धीरे सुधरे हालात", "बेटी की शादी के लिए लिए गए कर्ज पर ब्याज", "साथ साथ चुनाव", "बार बार बिजली गुल"];
  for (const s of right) assert.equal(fixed("hi", "h", s), s);
  assert.equal(fixed("en", "p", "The customs department has officially officially announced the new rates."), "The customs department has officially announced the new rates.");
  assert.equal(fixed("en", 3, "Voter voter lists"), "Voter lists");
  assert.equal(fixed("en", "p", "The draft for three seats in **Saharsisganj**... sorry, **Sahibganj** district was released."), "The draft for three seats in **Sahibganj** district was released.");
  for (const s of ["He had had enough.", "She flew from Dum Dum airport.", "Kelly Kelly is a wrestler.", "BJP sets up UP screening panel", "The PM handed over over **71,000** letters.", "Officials launched the Gaon Gaon Chaupal.", "Suresh said sorry, Sahibganj has to wait.", "He told the **Opposition**... sorry, **Parliament** can't wait.", "He wrote: Papa... sorry, Papa.", "Sharma, sorry, Singh won.", "From New Delhi... sorry, Dehradun."]) assert.equal(fixed("en", "p", s), s);
  // the names of a story's places, too
  const a = { ...story(), place: { spot: "White White Marriage Hall and various chowks", spot_hi: "व्हाइट व्हाइट मैरिज हॉल और विभिन्न चौराहे", local: "Aterna", local_hi: "अ अटेरना", tehsil: "", tehsil_hi: null, pin: 814112 } };
  fixSmall(a);
  assert.deepEqual(a.place, { spot: "White Marriage Hall and various chowks", spot_hi: "व्हाइट मैरिज हॉल और विभिन्न चौराहे", local: "Aterna", local_hi: "अटेरना", tehsil: "", tehsil_hi: null, pin: 814112 });
});

test("rupees: a dash instead of the sign, and \"Rs\"", () => {
  const hi = (...p) => ({ hi: { p: p.map((s) => ["", s]) } });
  const pf = hi("इसके लिए कम से कम **500 रुपये महीना** तय किया गया है।", "काम न करने वाली कंपनियों के लिए यह 75 रुपये है।");
  assert.equal(fixed("en", "p", "The minimum charge is set at **–500 per month**, while others must pay –75.", pf), "The minimum charge is set at **₹500 per month**, while others must pay ₹75.");
  assert.equal(fixed("en", 10, "Paytm at –1,700 (up 4.63%)", hi("पेटीएम का भाव ₹1,700 रहा।")), "Paytm at ₹1,700 (up 4.63%)");
  assert.equal(fixed("en", "h", "UP to send –5,000 crore to 50 lakh women", hi("सरकार **5,000 करोड़ रुपये** भेजेगी।")), "UP to send ₹5,000 crore to 50 lakh women");
  for (const [word, sign] of [["पाउंड", "£"], ["डॉलर", "$"], ["यूरो", "€"]]) assert.equal(fixed("en", 10, "About –25bn extra defence spending", hi(`लगभग 25 अरब ${word} रक्षा खर्च होगा।`)), `About ${sign}25bn extra defence spending`);
  // a real minus, a range, and a number that is no money in the Hindi text
  const cold = hi("तापमान 5 डिग्री गिरकर शून्य से 2% नीचे रहा, 15 रुपये, ₹18,000, 1,300 रुपये और 5,000 लोग।");
  for (const s of ["It fell to –5 degrees", "Shares moved –2% on Friday", "In 2026 –15 people came", "The years 2026–15", "A crowd of –5,000", "The party lost –18 seats", "It lost –300 jobs"]) assert.equal(fixed("en", "h", s, cold), s);
  const loss = hi("ठंड में मरने वालों के परिवार को 5 लाख रुपये मिले।", "कंपनी की कमाई -25 करोड़ रुपये रही, पिछले साल माइनस 30 करोड़ रुपये और 2027 में –₹40 करोड़।");
  for (const s of ["It fell to **–5** degrees", "It fell to –5°C", "It fell to –5 C", "It fell to –5 Celsius", "It lost –5%", "It lost –5 per cent", "It lost –5 percent", "It lost –5 points", "A wrong answer gives –5 marks", "It earned –25 crore", "It earned –30 crore", "It earned –40 crore"]) assert.equal(fixed("en", "h", s, loss), s);
  assert.equal(fixed("en", "h", "Each family got –5 lakh", loss), "Each family got ₹5 lakh");

  const rupees = { "Over Rs 25,000 crore": "Over ₹25,000 crore", "Row over bank account blocked for Re 1": "Row over bank account blocked for ₹1", "Rs.100 note, Rs. 200 note, Rs500 note": "₹100 note, ₹200 note, ₹500 note", "A family earns **Rs 22 lakh** (Rs 2 lakh a month)": "A family earns **₹22 lakh** (₹2 lakh a month)" };
  for (const [was, now] of Object.entries(rupees)) assert.equal(fixed("en", "h", was), now);
  for (const s of ["The loss in Rs is small", "TRs 500 and FIRs 500", "Petrol costs Rs 266 in Pakistan", "Fake Nepali currency worth Rs 3.62 lakh", "Petrol costs Rs 58 in Mauritius"]) assert.equal(fixed("en", "h", s), s);
  assert.equal(fixed("en", "h", "Petrol now costs Rs 292", { place: { country: "Sri Lanka" } }), "Petrol now costs Rs 292");
});

test("\"a\" or \"an\": the first sound of the word that follows", () => {
  const an = "honour ceremony, hour-long meeting, honest officer, heir, election ticket, export opportunity, insulting comment, Indian, iPhone, IT firm, e-bus, AI tool, EU country, accused man, offer, elderly woman, upcoming mill, unknown man, unidentified body, unimportant point, uninjured man, uproar, urgent call, ultimatum, umbrella, ugly row, Uttar Pradesh scheme, FIR, MLA's remark, MoU, RLD leader, SP leader, X post, LED torch, NGO, 8-year-old girl, 800-km road, 11-day camp, 18-year-old, ₹8 crore deal, **₹18 lakh** fraud, ₹11.17 lakh fraud";
  const a = "final warning, joint group, tribal conference, yatra, union minister, unique plan, unidirectional road, unanimous vote, used car, user, urea bag, uranium mine, utility, Ukrainian, Ugandan, European, one-day camp, once busy road, ₹3,436.74 crore deal, **₹36,000 crore** auction, 50-year-old, 110-km road, ₹1,18,000 fine, state minister, rally, lathi charge, major plan, national award, farmer";
  const both = (list, right, wrong) => list.split(", ").forEach((w) => [right, wrong].forEach((x) => assert.equal(fixed("en", "p", `He saw ${x} ${w}.`), `He saw ${right} ${w}.`)));
  both(an, "an", "a");
  both(a, "a", "an");
  assert.equal(fixed("en", "p", "A **honour event** was held."), "An **honour event** was held.");
  assert.equal(fixed("en", 6, "Due to the launch of a Rs 800 crore residential project"), "Due to the launch of an ₹800 crore residential project");
  assert.equal(fixed("en", "h", "BJP calls it 'a election stunt'"), "BJP calls it 'an election stunt'");
  // what can be read in two ways, or has no rule
  for (const w of ["SIT team", "1,100 km road", "1,800-crore plan", "1857 coin", "Uzbek man", "Euler scooter", "'AAA' rating", "AA rating", "EUR 5 million deal", "ONE championship", "Xiaomi phone", "house", "UP minister"]) for (const x of ["a", "an"]) assert.equal(fixed("en", "p", `He saw ${x} ${w}.`), `He saw ${x} ${w}.`);
  // the letter A, and names
  const stays = ["A Raja was there.", "A Anbumani was there.", "An Jung spoke.", "Series A and Cyran AI's rounds", "A and B grades", "Model A electric vehicle and Tata Sierra", "Plan A. A new day", "A man held under Section 498-a asks for bail", "A Q&a event"];
  for (const s of stays) assert.equal(fixed("en", "p", s), s);
});

test("an answer of a few words ends without a full stop", () => {
  for (const s of ["योरस्टोरी.", "ED ने छापा मारा.", "ब्याज दर 4.00% से 4.25%.", "24 साल के.", "साइबर पुलिस ने।", "राज्य के सभी स्कूल बंद रहेंगे।"]) assert.equal(fixed("hi", 7, s), s.slice(0, -1));
  assert.equal(fixed("hi", 0, "पुलिस ने आरोपी को गिरफ्तार किया और 15 किलो हेरोइन बरामद की."), "पुलिस ने आरोपी को गिरफ्तार किया और 15 किलो हेरोइन बरामद की");
  for (const s of ["टाटा मोटर्स लि.", "एबीसी प्रा. लि.", "नागेश सी.एल.", "वी.के. शशिकला और पृथ्वी पी.", "विस्मया एम.", "जांच जारी है। दो लोग गिरफ्तार।", "पुलिस ने दो लोगों को गिरफ्तार किया।"]) assert.equal(fixed("hi", 7, s), s);
  for (const s of ["Rural women.", "Prof. Ashok Sen.", "To grab the land.", "By declaring the candidate list.", "Due to weak US demand.", "Through a price drop of Rs 500."]) assert.equal(fixed("en", 8, s), s.slice(0, -1).replace("Rs ", "₹"));
  for (const s of ["Police arrested the accused man.", "After a meeting with the chief minister.", "Washington, D.C.", "Cupid Ltd.", "Snap Inc.", "Workers in the U.S.", "At 11 a.m.", "Milk, rice, etc.", "He came. He won.", "Coming soon..."]) assert.equal(fixed("en", 8, s), s);
  assert.equal(fixed("hi", 7, "देखते रहिए..."), "देखते रहिए...");
  // a sentence of the paragraph has its end sign
  assert.equal(fixed("hi", "p", "पासवर्ड की जगह अब ओटीपी से लॉगिन होता है."), "पासवर्ड की जगह अब ओटीपी से लॉगिन होता है।");
  assert.equal(fixed("hi", "p", "वे छात्रों को **टैबलेट** बांट सकते हैं।."), "वे छात्रों को **टैबलेट** बांट सकते हैं।");
  assert.equal(fixed("hi", "p", "और फिर..."), "और फिर...");
  assert.equal(fixed("en", "p", "To grab the land."), "To grab the land.");
});

test("English words between Hindi ones are found, and the AI may change only these", () => {
  const found = (hi) => wrongTexts(story({ 1: hi }, { 1: "the same in English" })).length > 0;
  for (const s of ["खिड़की और aisle सीट के लिए", "party कार्यकर्ता", "कृषि exports करीब 5 लाख करोड़ रुपये", "खाता **freeze** (बंद) हो गया", "proxy candidate बैठाकर", "लैब में बने 336 qubits", "सब-registrar रिश्वत लेते गिरफ्तार", "3 months severance देकर", "उम्मीदवारों के आवेदन liye"]) assert.ok(found(s), s);
  const right = ["SK hynix के शेयर", "Bank of India की शाखा", "iPhone 18 की कीमत", "e-KYC जरूरी", "Bank of India में 5 kg सोना", ...["kmph", "mph", "fps", "bps", "rpm", "mbps", "kwh", "tmc", "tmcft"].map((w) => `करीब 80 ${w} तक`), ...["realme", "ixigo", "vivo", "itel", "boltt", "curl"].map((w) => `${w} की टीम`), "pmsuryaghar.gov.in पर आवेदन", "help@iitk.ac.in पर लिखें", "https://cmkamal.up.gov.in/status पर", "सटीक हमला (precision strike)", "'bye bye' कहा", "\"totally dumb\" बताया", "“we will win” का नारा", "‘don’t worry’ गाना", "#metoo अभियान", "X पर @narendramodi का पोस्ट"];
  for (const s of right) assert.ok(!found(s), s);
  // also in the headline and the paragraph, but not in the hidden short headings
  const a = story({}, {}, { hi: { h: "नाइजर से हजारों अरब nomads देश छोड़ने पर मजबूर", p: [["rates कब बदलते हैं", "ट्रक और bus मालिकों में भारी गुस्सा है।"]] }, en: { h: "Thousands of Arab nomads forced to leave Niger", p: [["When the rates change", "Truck and bus owners are very angry."]] } });
  const items = wrongTexts(a);
  assert.deepEqual(items.map((x) => [x.at, x.twin]), [[["h"], "Thousands of Arab nomads forced to leave Niger"], [["p", 0, 1], "Truck and bus owners are very angry."]]);
  assert.match(lettersPrompt(items), /change only these words/);
  assert.deepEqual(readLetters("1. नाइजर से हजारों अरब खानाबदोश देश छोड़ने पर मजबूर\n2. ट्रक और बस मालिकों में भारी गुस्सा है।", items), ["नाइजर से हजारों अरब खानाबदोश देश छोड़ने पर मजबूर", "ट्रक और बस मालिकों में भारी गुस्सा है।"]);
  // the English word still there, another word exchanged, one left out, or another order
  for (const s of ["ट्रक और bus मालिकों में भारी गुस्सा है।", "ट्रक और बस चालकों में भारी गुस्सा है।", "बस मालिकों में भारी गुस्सा है।", "ट्रक और बस मालिकों में गुस्सा है।", "मालिकों में भारी गुस्सा है। ट्रक और बस"]) assert.ok(!goodText(s, items[1]), s);
  for (const s of ["सब-रजिस्ट्रार पकड़ा गया", "सब रजिस्ट्रार पकड़ा गया"]) assert.ok(goodText(s, { lang: "hi", text: "सब-registrar पकड़ा गया", twin: "" }), s);
  // (a whole text in English letters is written new: a short form, too)
  for (const [en, s] of [["NASA", "नासा"], ["around 65 years", "करीब 65 साल"], ["NATO allies", "नाटो के साथी देश"]]) assert.ok(goodText(s, { lang: "hi", text: en, twin: "" }), en);
  assert.ok(!goodText("करीब 65 years", { lang: "hi", text: "around 65 years", twin: "" }));
});

test("an answer of the AI that stopped in the middle of a sentence", () => {
  const cut = (lang, ...p) => isCut(story({}, {}, { [lang]: { p: p.map((s) => ["", s]) } }));
  assert.ok(cut("en", "The **Congress** hit back, calling these allegations an example of the Left party's"));
  assert.ok(cut("en", "The harmful tool, named", "Hackers have been testing the code."));
  for (const s of ["The harmful tool is called **FraudGPT**", "The index fell to 25,274", "He met the leaders of the SP,"]) assert.ok(cut("en", s), s);
  assert.ok(cut("hi", "उन्होंने अपने उस बयान को पूरी तरह से", "सबने माफी मांगी।"));
  const whole = ["He called it **\"totally dumb\"**.", "He asked: \"Who was it?\"", "He said: 'We will win'", "Is it safe?", "It rained (for hours.)", "He won again (for the third time)", "It is in **Delhi.**", "And then…", "Stop!"];
  assert.ok(!cut("en", ...whole));
  assert.ok(!cut("hi", "उन्होंने इसे 'राजनीतिक दिवालियापन' बताया है।", "नेता बोले, “हम जीतेंगे”"));
  // a sentence that was begun and then written whole: the piece goes
  const a = story({}, {}, { hi: { p: [["क्या हुआ", "पुणे रिंग रोड का नाम"], ["यह भी", "पुणे रिंग रोड का नाम **अजितदादा पवार** के नाम पर रखने की मांग है।"], ["और", "रोहित पवार ने चेतावनी दी।"]] } });
  assert.ok(isCut(a));
  fixSmall(a);
  assert.deepEqual(a.hi.p, [["यह भी", "पुणे रिंग रोड का नाम **अजितदादा पवार** के नाम पर रखने की मांग है।"], ["और", "रोहित पवार ने चेतावनी दी।"]]);
  assert.ok(!isCut(a));
  // stories of the first version (no paragraph), and nothing at all
  for (const x of [undefined, {}, { hi: { h: "खबर", q: [] }, en: { h: "News", q: [] } }]) assert.ok(!isCut(x));
});

test("a name in an English text: the story's own spelling of it", () => {
  const heads = (hi, en, more = {}) => {
    const a = story(more.hi, more.en, { hi: { h: hi }, en: { h: en } });
    fixSmall(a);
    return a.en.h;
  };
  const tharoor = { hi: { 1: "शशि थरूर" }, en: { 1: "Shashi Tharoor" } };
  assert.equal(heads("शशि थरूर ने सरकार की सराहना की", "Shashi थरूर praises govt", tharoor), "Shashi Tharoor praises govt");
  // the AI had written another name, and it stands nowhere else in the story
  assert.equal(heads("शशि थरूर ने सरकार की सराहना की", "Shashi Thackeray praises govt", tharoor), "Shashi Tharoor praises govt");
  assert.equal(heads("गिरिराज सिंह ने साधा निशाना", "Giridih Singh hits out", { hi: { 1: "गिरिराज सिंह" }, en: { 1: "Giriraj Singh" } }), "Giriraj Singh hits out");
  // … also two of them, or twice the same one
  const two = { hi: { 1: "शशि थरूर, गिरिराज सिंह" }, en: { 1: "Shashi Tharoor, Giriraj Singh" } };
  assert.equal(heads("शशि थरूर और गिरिराज सिंह मिले", "Shashi Thackeray and Giridih Singh meet", two), "Shashi Tharoor and Giriraj Singh meet");
  assert.equal(heads("शशि थरूर बोले, थरूर के बयान पर विवाद", "Shashi Thackeray speaks, row over Thackeray's remark", tharoor), "Shashi Tharoor speaks, row over Tharoor's remark");
  assert.equal(heads("शुक्र मेडटेक ने बोनस शेयर की घोषणा की", "Shruk Medtech announces bonus shares", { hi: { 1: "शुक्र मेडटेक" }, en: { 1: "Shukra Medtech" } }), "Shukra Medtech announces bonus shares");
  // … but not when the story knows that name, too, when no word beside it is the same, or when it is another form of the word
  const both = { hi: { 1: "शशि थरूर और उद्धव ठाकरे" }, en: { 1: "Shashi Tharoor and Uddhav Thackeray" } };
  assert.equal(heads("शशि थरूर और ठाकरे मिले", "Shashi Thackeray meet", both), "Shashi Thackeray meet");
  assert.equal(heads("शशि थरूर और ठाकरे मिले", "Shashi Thackeray meet", tharoor), "Shashi Thackeray meet"); // (only the Hindi headline knows it)
  assert.equal(heads("भारत के लड़ाकू विमान को बढ़ावा", "Boost for fighter jet", { hi: { 1: "भारत" }, en: { 1: "Bharat" } }), "Boost for fighter jet");
  assert.equal(heads("जापानी बैंक खरीदेगा हिस्सेदारी", "Japanese bank may buy stake", { hi: { 4: "जापानी शहर टोक्यो" }, en: { 4: "Tokyo, Japan" } }), "Japanese bank may buy stake");
  // … nor when it sounds quite different, when the word beside it is no name, or when it is no name itself
  const stays = [
    ["शशि थरूर ने सरकार की सराहना की", "Shashi Kapoor praises govt", "शशि थरूर", "Shashi Tharoor"],
    ["पूर्व मंत्री अमरजीत भगत ने कहा, जेल जाने को तैयार हूं", "Former minister Amarjeet Bhagat says ready to go to jail", "पूर्व मंत्री अमरजीत भगत, FIR", "Ex-minister Amarjeet Bhagat, FIR"],
    ["किसान आंदोलन पर कांग्रेस से जवाब मांगा, केंद्र का प्रस्ताव मंजूर", "Farmers accept Centre's proposal, seek answers from party", "कांग्रेस", "Congress"],
    ["तेलंगाना कांग्रेस सरकार और केंद्र में धान पर तकरार", "Telangana, Centre spar over paddy", "तेलंगाना की कांग्रेस सरकार", "Congress government of Telangana"],
    ["ब्रिटेन पीएम स्टार्मर ने दिया इस्तीफा", "British PM Starmer resigns", "ब्रिटेन के पीएम", "PM of Britain"],
    ["कृषि मंत्री शिवराज सिंह चौहान ने दी राहत", "Agriculture Minister Shivraj Singh Chouhan gives relief", "प्रधान मंत्री फसल बीमा योजना", "Pradhan Mantri Fasal Bima Yojana"],
    ["शशि थरूर ने सरकार की सराहना की", "Thackeray praises govt", "शशि थरूर", "Shashi Tharoor"],
    ["थरूर मंत्री ने सरकार की सराहना की", "Thackeray minister praises govt", "शशि थरूर", "Shashi Tharoor"],
    ["39 सरपंच कॉकरोच जनता पार्टी में शामिल", "39 Sarpanches Join CJP in Udaipur", "कॉकरोच जनता पार्टी", "Cockroach Janata Party"],
    ["कोस्ट गार्ड के 40 जवानों को मिलेगी ट्रेनिंग", "Garuda Aerospace to train Coast Guards", "गार्ड के 40 जवान", "40 jawans, Garuda Aerospace"],
    ["गवर्नमेंट पॉलिटेक्निक सीवान और सब्रोस लिमिटेड में समझौता", "Govt Polytechnic Siwan and Sabros Ltd sign agreement", "सब्रोस लिमिटेड", "Sabros Limited"],
    ["सुनील खैरी बने भाजपा युवा मोर्चा के हिसार जिलाध्यक्ष", "Sunil Khairis felicitation as Hisar BJYM district chief", "सुनील खैरी", "Sunil Khairi"],
  ];
  for (const [hi, en, x, y] of stays) assert.equal(heads(hi, en, { hi: { 1: x }, en: { 1: y } }), en);
  // no spelling, or two of them: the AI has to write it. A small letter stays small. Amounts are no names
  assert.equal(heads("मेहता ने दिया बयान", "मेहता speaks"), "मेहता speaks");
  assert.equal(heads("रमा ने दिया बयान", "रमा speaks", { hi: { 2: "राम" }, en: { 2: "Ram" } }), "रमा speaks"); // (another name that sounds like it)
  assert.equal(heads("जूली का बयान", "जूली speaks", { hi: { 1: "जूली", 2: "जूली" }, en: { 1: "Tikaram Jully", 2: "Tikaram Juli" } }), "जूली speaks");
  assert.equal(heads("मखाना केंद्र की मांग", "Demand for mखाना centre", { hi: { 7: "मखाना" }, en: { 7: "Makhana" } }), "Demand for makhana centre");
  assert.equal(heads("लोक सभा में 15 लाख की बात", "Talk of 15 लाख rupees", { hi: { 4: "लोकसभा, 15 लाख" }, en: { 4: "Lok Sabha" } }), "Talk of 15 लाख rupees");
  assert.equal(heads("दिल्ली में बारिश", "Rain in दिल्ली", { hi: { 4: "दिल्ली" }, en: { 4: "Delhi" } }), "Rain in Delhi");
  // … nor little words, a word that sounds like another one of that text, a name that is only nearly the same, or no name
  assert.equal(heads("एयर इंडिया और इंडिगो की उड़ानें रद्द", "Air India और IndiGo cancel flights", { hi: { 1: "एयर इंडिया और इंडिगो" }, en: { 1: "Air India, IndiGo" } }), "Air India और IndiGo cancel flights");
  assert.equal(heads("नेता पर केस दर्ज", "Case पर leader", { hi: { 0: "नेता पर केस दर्ज हुआ।" }, en: { 0: "FIR was lodged." } }), "Case पर leader");
  assert.equal(heads("कंपनी को मिला इनाम", "Award को company", { hi: { 1: "कंपनी को" }, en: { 1: "Kia Motors" } }), "Award को company"); // (only one sound: k)
  assert.equal(heads("राजनाथ सिंह संघ प्रमुख से मिले", "Rajnath Singh meets संघ chief", { hi: { 1: "राजनाथ सिंह, संघ प्रमुख मोहन भागवत" }, en: { 1: "Rajnath Singh, RSS chief Mohan Bhagwat" } }), "Rajnath Singh meets संघ chief");
  assert.equal(heads("रामपुर में बैठक", "Meeting in रामपुर", { hi: { 4: "रामपुर" }, en: { 4: "Rajpur" } }), "Meeting in रामपुर");
  assert.equal(heads("आगरा में काम रुका", "काम stops in Agra", { hi: { 0: "काम रुक गया।" }, en: { 0: "Work came to a halt." } }), "काम stops in Agra");
  // ("ड़" can be one sign or two)
  for (const name of ["किरोड़ी", "किरो\u095cी"]) assert.equal(heads("किरोड़ी लाल मीणा ने उठाए सवाल", `${name} Lal Meena raises questions`, { hi: { 1: "किरोड़ी लाल मीणा" }, en: { 1: "Kirodi Lal Meena" } }), "Kirodi Lal Meena raises questions");
  // the paragraph and the answers, too
  const a = story({ 1: "अतुल प्रधान", 0: "अतुल प्रधान को रोका।" }, { 1: "Atul Pradhan", 0: "MLA Atul प्रधान was stopped." }, { en: { p: [["", "**Atul प्रधान's** supporters protested."]] } });
  fixSmall(a);
  assert.deepEqual([a.en.q[0], a.en.p[0][1]], ["MLA Atul Pradhan was stopped.", "**Atul Pradhan's** supporters protested."]);
  // the spelling stands only in the paragraph: its sentences are compared when both versions have the same number of them
  const inParagraph = (n) => {
    const b = story({}, {}, { hi: { h: "अतुल प्रधान को रोका", p: [["", "**अतुल प्रधान** को पुलिस ने रोका।"]] }, en: { h: "Atul प्रधान stopped", p: [["", "Police stopped **Atul Pradhan**."], ["", "He protested."]].slice(0, n) } });
    fixSmall(b);
    return b.en.h;
  };
  assert.deepEqual([inParagraph(1), inParagraph(2)], ["Atul Pradhan stopped", "Atul प्रधान stopped"]);
});

test("\"Where?\" in English leaves out a place name with broken letters", () => {
  const opt = { answer: "Laksar, Haridwar", loc: { c: "in", s: "uk", d: "haridwar" }, lang: "en", states: { uk: { en: "Uttarakhand", hi: "उत्तराखंड" } }, names: {}, countries: {} };
  const place = { country: "India", state: "Uttarakhand", district: "Haridwar", tehsil: "Laksar" };
  assert.equal(fullWhere({ ...opt, place: { ...place, local: "Dhanौरी" } }), "Tehsil Laksar, district Haridwar, Uttarakhand, India");
  assert.match(fullWhere({ ...opt, answer: "Dhanauri, Haridwar", place: { ...place, local: "Dhanauri" } }), /^Dhanauri \(tehsil Laksar, district Haridwar\)/);
});
