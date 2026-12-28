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
