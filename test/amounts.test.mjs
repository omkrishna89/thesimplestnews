// Wrong amounts (scripts/lib/amounts.mjs). Most examples are real ones from December 2026, the others are real ones with a small change.
import assert from "node:assert/strict";
import { test } from "node:test";
import { amounts, contradictions, fixAmounts } from "../scripts/lib/amounts.mjs";

test("amounts are read in both languages, as newspapers write them", () => {
  const values = (t) => amounts(t).map((x) => x.v);
  for (const [text, ...v] of [
    ["23 लाख नौकरियां", 23e5], ["1,31,500 करोड़ रुपये", 1.315e12], ["8 लाख करोड़ डूबे", 8e12], ["डेढ़ करोड़ लोग", 1.5e7], ["साढ़े तीन लाख", 3.5e5], ["पांच सौ करोड़", 5e9], ["दो हज़ार करोड़ की संपत्ति", 2e10], ["साढ़े 3 लाख", 3.5e5],
    ["Rs 1 lakh cr", 1e12], ["₹15k-cr fighter project", 1.5e11], ["Rs15 lakh", 15e5], ["$1.5m prize", 1.5e6], ["82L members", 82e5], ["one million women", 1e6], ["two thousand crores", 2e10], ["**1.2 million** customers", 1.2e6], ["**30** lakh jobs", 30e5], ["36,95,000 voters", 3695000], ["तीन साल में7.25 करोड़ का लाभ", 7.25e7],
    // one amount in two parts: the sum and both parts
    ["1 लाख 20 हजार रुपये", 1.2e5, 1e5, 2e4], ["Rs 1 crore 82 lakh", 1.82e7, 1e7, 82e5], ["**2 करोड़** 50 लाख", 2.5e7, 2e7, 5e6],
    // the unit belongs to both numbers of a range (or not)
    ["12,000 से 15,000 करोड़ रुपये", 1.2e11, 1.5e11, 12000], ["between Rs 12,000 and Rs 15,000 crore", 1.2e11, 1.5e11, 12000], ["Rs 1.5 lakh-15 lakh", 1.5e5, 15e5], ["10-15 लाख", 10e5, 15e5], ["एक-एक लाख", 1e5, 1e5], ["3 से 3.5 करोड़ डॉलर", 3e7, 3.5e7], ["चार-पांच लाख", 4e5, 5e5], ["50,000 से 1 लाख", 1e5, 5e4],
    ["5 करो\u095c", 5e7], // (ड़ as one sign)
    // the करोड़ belongs to both parts; million tonnes, and metric tonnes; small amounts of money
    ["1 लाख 11 हजार करोड़ रुपये", 1.11e12, 1e5, 1.1e11], ["Output rose to 44.07 MT", 44.07e6], ["44 एमटी लौह अयस्क", 44e6],
    ["76,004 MT of wheat", 76004], ["₹5,000 each for 300 women", 5000], ["1000 रु और गिफ्ट", 1000], ["$30 (about ₹2,500)", 30, 2500],
    // no amounts, and numbers that are only half read
    ["लाखों लोग"], ["a B grade"], ["the A320 m"], ["5G"], ["25 दिसंबर 2026"], ["2 L&T workers"], ["5 B.Tech students"], ["100 m race"], ["6 अरब देशों ने कहा"], ["सवा दो करोड़"], ["दो सौ पचास करोड़"], ["twenty-five lakh"], [""], [undefined], [null], [5],
  ]) assert.deepEqual(values(text), v, text);
});

test("the currency of an amount is known, before or behind it", () => {
  for (const [text, currency, ...said] of [
    ["forfeit **$5.64 million** and", "डॉलर", "$5.64 million"], ["कुल **56.4 लाख डॉलर** (करीब", "डॉलर", "56.4 लाख डॉलर"],
    ["US$ 20 million", "डॉलर", "US$ 20 million"], ["nears USD 862.8 billion", "डॉलर", "USD 862.8 billion"],
    ["132.93 करोड़ रु. और", "रुपये", "132.93 करोड़ रु"], ["up to INR 1,500 Cr fresh shares", "रुपये", "INR 1,500 Cr"],
    ["**₹15,000** crore", "रुपये", "₹15,000 crore"], ["nearly £60m", "पाउंड", "£60m"], ["**10 million euros**", "यूरो", "10 million euros"], ["5.4 करोड़ वॉन (करीब", "वॉन", "5.4 करोड़ वॉन"],
    ["3 से 3.5 करोड़ डॉलर", "डॉलर", "3", "3.5 करोड़ डॉलर"], ["**$3 to 3.5 million**", "डॉलर", "$3", "3.5 million", "$3"], // (it stands only once)
    // dollars of other countries, and no currency
    ["S$227,000", undefined, "227,000"], ["Aus$1 billion", undefined, "1 billion"], ["1 अरब ऑस्ट्रेलियाई डॉलर", undefined, "1 अरब"], ["2 करोड़ रुके हुए", undefined, "2 करोड़"],
  ]) assert.deepEqual(amounts(text).map((x) => [x.said, x.currency?.name]), said.map((t) => [t, currency]), text);
});

const story = (hi, en) => ({ hi: { h: "", q: [], ...hi }, en: { h: "", q: [], ...en } });
// [Hindi, English, the article, Hindi after it, English after it]
const repaired = (cases, changes = 1) => {
  for (const [hi, en, own, hi2 = hi, en2 = en] of cases) {
    const a = story({ q: ["", hi] }, { q: ["", en] });
    assert.equal(fixAmounts(a, own).length, changes, en);
    assert.deepEqual([a.hi.q[1], a.en.q[1]], [hi2, en2]);
    assert.deepEqual([fixAmounts(a, own), contradictions(a, own)], [[], []], "once is enough");
  }
};
test("an amount that is ten or a hundred times wrong in one language is put right", () => {
  repaired([
    ["भारत में 30 लाख नौकरियां खतरे में", "30 million jobs at risk in India", "भारत में 30 लाख नौकरियां खतरे में: अमेरिकी कंपनियों के 2500 ऑफिस की जांच", , "30 lakh jobs at risk in India"],
    ["AI से ढूंढीं डेढ़ करोड़ चीज़ें", "Teen finds 1.5m space objects, wins $250k", "Teen used AI to flag 1.5m possible new space objects, wins $250k", "AI से ढूंढीं 15 लाख चीज़ें"],
    ["मेटा के 1.68 अरब डॉलर के समझौते पर बहस", "Debate over Meta's $16.8 billion settlement", "Meta's $16.8 billion settlement", "मेटा के 16.8 अरब डॉलर के समझौते पर बहस"],
    ["निवेशकों के 8 लाख डूबे", "Investors lose Rs 8 lakh crore", "4 घंटे में निवेशकों के 8 लाख करोड़ रुपये डूबे", "निवेशकों के 8 लाख करोड़ डूबे"],
    ["11.55 करोड़ डॉलर में खरीदी हिस्सेदारी", "Stake bought for $11.55 million", "$11.55 करोड़ में खरीदी हिस्सेदारी", , "Stake bought for $115.5 million"],
    ["कुल 32.13 लाख मतदाता कम हो गए", "32.13 million (32.13 lakh) voters fewer", "SIR के बाद 32.13 लाख वोटर घटे", , "32.13 lakh voters fewer"],
    ["कुल 32.13 लाख मतदाता कम हो गए", "32.13 lakh (32.13 million) voters fewer", "SIR के बाद 32.13 लाख वोटर घटे", , "32.13 lakh voters fewer"],
    ["36.95 लाख राशन कार्ड", "36.95 million (lakh) ration cards", "37 लाख राशन कार्डों पर खतरा", , "36.95 lakh ration cards"],
    ["**23 लाख नौकरियों** पर संकट", "around **23 million (23 lakh) jobs** in India", "23 लाख नौकरियों पर खतरा?", , "around **23 lakh jobs** in India"],
    ["**12 लाख** लोग", "**12** million people", "12 लाख लोग", , "**12** lakh people"],
    ["8.5 लाख की ठगी", "Cheated of ₹8.5 million (₹8.5 lakh)", "8.5 लाख रुपये ठगे", , "Cheated of ₹8.5 lakh"],
    ["10-15 लाख नौकरियां", "10-15 million jobs", "10-15 लाख नौकरियां", , "10-15 lakh jobs"],
    ["10-15 लाख नौकरियां", "15 million or fewer jobs", "10-15 लाख नौकरियां", , "15 lakh or fewer jobs"],
    ["**1 लाख 20 हजार** रुपये मिलेंगे", "**₹1.2 million** each", "हर परिवार को 1.20 लाख रुपये", , "**₹1.2 lakh** each"],
    ["1 लाख से ज्यादा लोग", "more than 1 million people", "1 लाख 20 हजार लोग", , "more than 1 lakh people"],
    // one of them is rounded: the writer's own figures stay when they are right ("74.4" and "74.5" for 74,49,957)
    ["वोटर लिस्ट से कटे 74.5 लाख नाम", "Telangana: 74.4M voters deleted", "As many as 74,49,957 voters have been removed", , "Telangana: 74.4 lakh voters deleted"],
    ["**74.5 लाख नाम** हटाए गए", "Over **74.4 million voters** were removed", "As many as 74,49,957 voters have been removed", , "Over **74.4 lakh voters** were removed"],
    ["**44 लाख टन** लौह अयस्क", "**44.07 million tonnes** of iron ore", "NMDC iron ore output rose 19.5% to 44 MT upto Q3", "**4.4 करोड़ टन** लौह अयस्क"],
    ["1.14 अरब डॉलर (15.1 ट्रिलियन वॉन)", "$11.34 billion (15.1 trillion won)", "Announced at 15.1 trillion won ($11.34 billion)", "11.34 अरब डॉलर (15.1 ट्रिलियन वॉन)"], // (figures of its own)
    ["**25 लाख से ज्यादा किसानों** से", "from over **25 million (25 lakh) farmers** in 2025-26", "25 लाख किसानों से खरीदा धान", , "from over **25 lakh farmers** in 2025-26"],
    // (34.18 million are 341.8 lakh, and not the 335.90 lakh that the article has, too)
    ["गेहूं के रकबे में 34.18 लाख हेक्टेयर की कमी", "wheat area dropping by 34.18 million (lakh) hectares",
      "गेहूं के रकबे में 34.18 लाख हेक्टेयर की बड़ी कमी, पिछले साल का रकबा 335.90 लाख हेक्टेयर था", , "wheat area dropping by 34.18 lakh hectares"],
    // both numbers of a range
    ["यह इलाका **6 से 7 करोड़ साल** पुराना", "dating back **6 to 7 million years**", "The site is 6 to 7 million years old", "यह इलाका **60 से 70 लाख साल** पुराना"],
    ["दोनों को 10-10 हजार मिले", "Both got 1-1 lakh", "10-10 हजार रुपये मिले", , "Both got 10-10 thousand"],
    ["30 से 35 लाख डॉलर", "$3 to 3.5 crore", "$3 million to $3.5 million", , "$3 to 3.5 million"],
  ]);
});

test("without the article two others have to agree: the bracket, another sentence, the price of the currency", () => {
  const own = "Trump welcomed 2027 by praising his administration’s record";
  repaired([
    ["**70 अरब डॉलर** (700 अरब डॉलर) खर्च किए हैं", "spending **$700 billion** to build plants", own, "**700 अरब डॉलर** खर्च किए हैं"],
    ["सीतापुर की **55 लाख महिलाओं** को", "**55 million women** (55 lakh) in Sitapur", own, , "**55 lakh women** in Sitapur"],
    ["**18.47 करोड़ डॉलर** (करीब 1,847 मिलियन डॉलर) की फंडिंग", "a total of $184.7 million", own, "**18.47 करोड़ डॉलर** की फंडिंग"],
    // 2.25 लाख वॉन would be 0.67 rupees for a won, 9.08 million euros 991 for a euro
    ["हर महीने **2.25 लाख वॉन** (करीब 1.5 लाख रुपये)", "up to **2.25 million won** (about ₹1.5 lakh) every month", own, "हर महीने **22.5 लाख वॉन** (करीब 1.5 लाख रुपये)"],
    ["लगभग 900 करोड़ रुपये (9.08 करोड़ यूरो) में", "for about 900 crore rupees (9.08 million euros)", own, , "for about 900 crore rupees (90.8 million euros)"],
  ]);
  // another sentence of the same language has the right one
  const a = story({ q: ["5.57 करोड़ नाम हटे", "5.57 करोड़ नाम"] }, { q: ["about 5.57 million names removed", "5.57 crore names"] });
  assert.deepEqual([fixAmounts(a, own), a.en.q[0]], [[["5.57 million", "5.57 crore"]], "about 5.57 crore names removed"]);
  // who made the mistake once made it again
  const b = story({ q: ["**44 लाख टन** लौह अयस्क", "अकेले दिसंबर में **5.7 लाख टन**", "बिक्री 3.1 लाख"] },
    { q: ["**44.07 million tonnes** of iron ore", "**5.74 million tonnes** in December alone", "sales of 31 lakh"] });
  assert.deepEqual(fixAmounts(b, "NMDC iron ore output rose 19.5% to 44 MT upto Q3"), [["44 लाख", "4.4 करोड़"], ["5.7 लाख", "57 लाख"]]);
  assert.deepEqual(contradictions(b, ""), [["3.1 लाख", "31 lakh"]]); // (this one is another mistake: ten times more, and lakhs)
  // what stands there twice is no slip: only the price of the currency can decide it
  const c = story({ q: ["सीतापुर की 55 लाख महिलाएं", "55 लाख महिलाएं"] }, { q: ["55 million women (55 lakh) in Sitapur", "55 million women"] });
  assert.deepEqual([fixAmounts(c, own), contradictions(c, own)], [[], [["55 लाख", "55 million"]]]);
  const d = story({ q: ["हर महीने **2.25 लाख वॉन** (करीब 1.5 लाख रुपये)", "हर महीने अधिकतम 2.25 लाख वॉन"] }, { q: ["up to **2.25 million won** (about ₹1.5 lakh)", "monthly payments"] });
  assert.deepEqual([fixAmounts(d, own).length, d.hi.q], [2, ["हर महीने **22.5 लाख वॉन** (करीब 1.5 लाख रुपये)", "हर महीने अधिकतम 22.5 लाख वॉन"]]);
  // a round amount of another sentence tells nothing: ₹10 lakh for women are not 10 lakh youths
  const e = story({ q: ["**10 लाख युवाओं** को नौकरी", "10 हजार से 10 लाख रुपये तक की मदद"] }, { q: ["jobs to **1 lakh youths**", "help from ₹10,000 to ₹10 lakh for women"] });
  assert.deepEqual([fixAmounts(e, own), contradictions(e, own)], [[], [["1 lakh", "10 लाख"]]]);
});

test("a headline's amount that stands nowhere in the story becomes the one that does", () => {
  const tradomate = (inside) => story({ h: "ट्रेडोमेट ने ब्रोकिंग कारोबार के लिए 2.34 करोड़ जुटाए", p: [["क्या हुआ", `**2.5 मिलियन डॉलर** (करीब **${inside} करोड़ रुपये**) जुटाए हैं।`]] },
    { h: "Tradomate raises $2.5 Mn", p: [["What happened", "Tradomate has raised **$2.5 Mn** in funding."]] });
  const own = "Tradomate has raised $2.5 Mn (about ₹23.4 Cr) in a funding round";
  const a = tradomate("23.4");
  assert.deepEqual([fixAmounts(a, own), a.hi.h], [[["2.34 करोड़", "23.4 करोड़"]], "ट्रेडोमेट ने ब्रोकिंग कारोबार के लिए 23.4 करोड़ जुटाए"]);
  assert.deepEqual(fixAmounts(a, own), []);
  // not when the article has it, too, nor when it fits two amounts of the story, nor when it is another number
  for (const [b, article] of [[tradomate("23.4"), `${own}, 2.34 करोड़`], [tradomate("23.4 करोड़ रुपये, 234"), own], [tradomate("23.9"), "about ₹23.9 Cr"]]) {
    assert.deepEqual(fixAmounts(b, article), []);
  }
  // another sentence can have an amount of its own: 15 lakh every day, 1.5 crore in ten days
  const c = story({ h: "सरस मेले में महिलाओं ने बेचे 1.5 करोड़ के उत्पाद", q: ["रोज़ाना 15 लाख रुपये से ज़्यादा का सामान"] }, { h: "Women sell goods worth ₹1.5 crore", q: ["Sales started slow"] });
  const fair = "सरस मेले में महिलाओं के उत्पादों की धूम, दस दिनों में 1.5 करोड़ की बिक्री";
  assert.deepEqual([fixAmounts(c, fair), contradictions(c, fair)], [[], []]);
});

test("rupees that the AI worked out itself with an old dollar price are taken away", () => {
  const own = "Adani Group bets $100 billion on AI data centres, energy and manufacturing";
  repaired([
    ["**100 अरब डॉलर** (करीब 8.3 लाख करोड़ रुपये) AI डेटा सेंटर पर", "**$100 billion** on AI data centres", own, "**100 अरब डॉलर** AI डेटा सेंटर पर"],
    ["उन्हें **$54,562** (करीब 45 लाख रुपये) दिलाने का आदेश", "the award of **$54,562**", own, "उन्हें **$54,562** दिलाने का आदेश"],
    ["वालों को **3,000 डॉलर** (करीब ढाई लाख रुपये) का बोनस", "a **$3,000** bonus", own, "वालों को **3,000 डॉलर** का बोनस"],
    // a price that can't be true: 10 rupees for a pound, 1,070 for a euro
    ["**7.2 करोड़ पाउंड** (₹72 करोड़ से ज्यादा) का भारी चंदा", "over **£72 million** in funding", own, "**7.2 करोड़ पाउंड** का भारी चंदा"],
    ["**10,000 यूरो (1.07 करोड़ रुपये)** से लेकर 1 करोड़ यूरो तक", "a maximum of **10 million euros** ($10.7 million)", own, "**10,000 यूरो** से लेकर 1 करोड़ यूरो तक"],
  ]);
  repaired([["**8 अरब डॉलर** (करीब 66,000 करोड़ रुपये) से ज़्यादा", "more than **$8 billion** (over ₹66,000 crore).", own, "**8 अरब डॉलर** से ज़्यादा", "more than **$8 billion**."]], 2);
  // the headline has the same rupees, and the English one the dollars
  const ceo = (h, english = "Indian-origin CEO admits to $5.6M H-1B visa and loan fraud") =>
    story({ h, p: [["सज़ा", "कुल **56.4 लाख डॉलर** (करीब 4.7 करोड़ रुपये) सरकार को लौटाने होंगे"]] }, { h: english, p: [["Punishment", "must forfeit **$5.64 million**"]] });
  const a = ceo("H-1B वीज़ा और लोन में किया 4.7 करोड़ का फर्जीवाड़ा");
  fixAmounts(a, "Indian-origin CEO turns fake H-1B job offers into $5.6 million racket");
  assert.deepEqual([a.hi.h, a.hi.p[0][1]], ["H-1B वीज़ा और लोन में किया 56.4 लाख डॉलर का फर्जीवाड़ा", "कुल **56.4 लाख डॉलर** सरकार को लौटाने होंगे"]);
  // (the article has these rupees itself: they stay, in both places; the English headline has no dollars: the Hindi one stays)
  const b = ceo("लोन में किया 4.7 करोड़ का फर्जीवाड़ा");
  assert.deepEqual([fixAmounts(b, "5.6 मिलियन डॉलर (4.7 करोड़ रुपये) का घोटाला"), b.hi.h], [[], "लोन में किया 4.7 करोड़ का फर्जीवाड़ा"]);
  const c = ceo("लोन में किया 4.7 करोड़ का फर्जीवाड़ा", "Indian-origin CEO admits to visa and loan fraud");
  assert.deepEqual([fixAmounts(c, "").length, c.hi.h], [1, "लोन में किया 4.7 करोड़ का फर्जीवाड़ा"]);
});

test("a Hindi amount gets its lost currency back", () => {
  const musk = "US judge closes $40 million fund linked to Elon Musk's 2018 SEC case";
  repaired([
    ["एलन मस्क के पुराने मामले का 4 करोड़ का फंड बंद", "US judge closes $40M fund from Musk's case", musk, "एलन मस्क के पुराने मामले का 4 करोड़ डॉलर का फंड बंद"],
    ["ओरेकल ने ओपनएआई चिप्स के लिए लिया 15.7 अरब का कर्ज", "Oracle arranges $15.7b loan for OpenAI AI chips", "Oracle arranges $15.7 billion Broadcom loan",
      "ओरेकल ने ओपनएआई चिप्स के लिए लिया 15.7 अरब डॉलर का कर्ज"],
    ["अमेरिकी भाइयों ने 30M ठुकराकर पुश्तैनी खेत बचाया", "US brothers reject $30M to save family farm", "New Jersey brothers reject over $30m",
      "अमेरिकी भाइयों ने 3 करोड़ डॉलर ठुकराकर पुश्तैनी खेत बचाया"],
    ["ब्रिटेन के अमीर परिवार को दिए 6 करोड़", "Home Bargains pays £60m to family", "Home Bargains pays out nearly £60m", "ब्रिटेन के अमीर परिवार को दिए 6 करोड़ पाउंड"],
    ["3 से 3.5 करोड़ का फंड", "a fund of $30 to 35 million", "$30 million to $35 million", "3 से 3.5 करोड़ डॉलर का फंड"],
    ["1 करोड़ 5 लाख का फंड", "$10.5 million fund", "a fund of $10.5 million", "1 करोड़ 5 लाख डॉलर का फंड"],
    // rupees instead of it
    ["पार्टनर पर किए गए **1 करोड़ रुपये** के मुकदमे को", "a company's **$10 million** lawsuit", "sued owner's ex over alleged $10m loan", "पार्टनर पर किए गए **1 करोड़ डॉलर** के मुकदमे को"],
    ["पार्टनर पर किए गए **1 करोड़** रुपये के मुकदमे को", "a company's **$10 million** lawsuit", "sued owner's ex over alleged $10m loan", "पार्टनर पर किए गए **1 करोड़ डॉलर** के मुकदमे को"],
    ["बिक्री लगभग **90 कोटी पाउंड** (₹90 करोड़ से ज्यादा)", "sales of over **£900 million**", "sales passed £900m", "बिक्री लगभग **90 कोटी पाउंड** (90 करोड़ पाउंड से ज्यादा)"],
  ]);
  // another Hindi sentence has the amount with its currency (the article is not known)
  const a = story({ h: "जैविक खोजों के परीक्षण के लिए 10 करोड़ दिए", q: ["10 करोड़ डॉलर दिए", "₹3.43 अरब डॉलर की डील", "3.43 अरब डॉलर"] },
    { h: "Anthropic gives $100 million", q: ["It gave $100 million", "$3.43 billion deal", "$3.43 billion"] });
  assert.deepEqual(fixAmounts(a, ""), [["10 करोड़", "10 करोड़ डॉलर"], ["₹3.43 अरब डॉलर", "3.43 अरब डॉलर"]]);
  assert.deepEqual([a.hi.h, a.hi.q[1]], ["जैविक खोजों के परीक्षण के लिए 10 करोड़ डॉलर दिए", "3.43 अरब डॉलर की डील"]);
  // wrong size and no currency
  const b = story({ h: "अमीर परिवार को दिए 60 करोड़" }, { h: "Home Bargains pays £60m to family" });
  assert.deepEqual([fixAmounts(b, "Home Bargains pays out nearly £60m").length, b.hi.h], [2, "अमीर परिवार को दिए 6 करोड़ पाउंड"]);
});

test("the same wrong amount is put right in the headline and the points, too", () => {
  // (also where its currency is missing)
  const b = story({ h: "मेटा के 1.68 अरब के समझौते पर बहस", q: ["1.68 अरब डॉलर का समझौता"] }, { h: "Debate over Meta's settlement", q: ["$16.8 billion settlement"] });
  fixAmounts(b, "Meta's $16.8 billion settlement");
  assert.deepEqual([b.hi.h, b.hi.q[0]], ["मेटा के 16.8 अरब के समझौते पर बहस", "16.8 अरब डॉलर का समझौता"]);
  // (but not another amount with the same round figure)
  const c = story({ h: "बलिया में महिलाओं के खातों में पहुंची पहली किस्त", q: ["बलिया की 1 लाख महिलाएं"] },
    { h: "First installment of ₹10k sent to women in Ballia", q: ["10 thousand women in Ballia"] });
  fixAmounts(c, "कमल योजना : 1 लाख महिलाओं के खाते में पहुंची पहली किस्त");
  assert.deepEqual([c.en.h, c.en.q[0]], ["First installment of ₹10k sent to women in Ballia", "1 lakh women in Ballia"]);
  // (nor where both languages say it)
  const d = story({ q: ["1.2 लाख महिलाओं को पैसे", "12 हजार स्कूल"] }, { q: ["12 thousand women got money", "12 thousand schools"] });
  assert.deepEqual([fixAmounts(d, "1.2 लाख महिलाओं को पैसे मिले"), d.en.q], [[["12 thousand", "1.2 lakh"]], ["1.2 lakh women got money", "12 thousand schools"]]);
  const a = story({ h: "1 करोड़ महिलाओं को पैसे", p: [["क्या हुआ", "**1 करोड़** महिलाओं को पैसे मिले।"]], q: ["पैसे मिले"] }, { h: "Money for 1 million women", p: [["What happened", "The money reached **1 million** women."]], q: ["A million women got money"] });
  assert.equal(fixAmounts(a, "एक करोड़ महिलाओं के खाते में आए 10-10 हजार").length, 3);
  assert.deepEqual(a.en, { h: "Money for 1 crore women", p: [["What happened", "The money reached **1 crore** women."]], q: ["1 crore women got money"] });
});

test("nothing is changed when the article does not decide it, or when there is no contradiction", () => {
  for (const [hi, en, own] of [
    ["5 लाख लोग", "5 million people", "कई लोग आए"], // the article says no number
    ["5 लाख लोग", "5 million people", "3 करोड़ रुपये मिले"], // … or another one
    ["5 लाख लोग", "5 crore rupees", "5 लाख लोगों को 5 करोड़ रुपये"], // … or both
    ["630 करोड़ रुपये का कर्ज", "a loan of $66 million", "630 करोड़ रुपये"], // rupees and dollars
    ["37 लाख राशन कार्ड", "36.95 lakh ration cards", "36.95 लाख राशन कार्ड"],
    ["30 लाख नौकरियां", "3 million jobs", "30 लाख नौकरियां"],
    ["10 लाख लोग", "Many people", "10 करोड़ रुपये"], // the other language has no such amount
    ["2 लाख लोगों को 2 करोड़ रुपये", "Money for 2 lakh people", "2 लाख लोगों को पैसे"], // a second amount, not a wrong one
    // a range with one unit; its ends one after the other; small amounts, which the article has in digits
    ["सरकार ने **12,000 से 15,000 करोड़ रुपये** बचाए", "It saved between **₹12,000 crore and ₹15,000 crore**", "Rs 12,000-15,000 crore was saved. 12,000 letters were sent"],
    ["**1 हजार से 10 हजार रुपये** का जुर्माना", "A fine of **₹1,000 to ₹10,000**", "Fines of Rs 1,000 to Rs 10,000"],
    ["हर महिला को 5 हजार रुपये", "₹5,000 each for 5 lakh women", "Rs 5,000 each to 5 lakh women"],
    ["15,000 और 25,000 करोड़ रुपये", "₹15k and ₹25,000 crore", "15,000 and 25,000 crore rupees"],
    ["15 लाख लोगों को 1 लाख 50 हजार रुपये", "₹1.5 lakh each", "15 लाख लोगों को 1 लाख 50 हजार रुपये मिलेंगे"],
    ["दो लाख से ज्यादा महिलाओं को पैसे मिले", "Women got ₹20,000 each", "2 लाख 45 हजार महिलाओं को 20-20 हजार रुपये मिले"],
    ["**2 करोड़** 50 लाख लोग", "2.5 million people", "25 लाख लोग"],
    ["एच-1बी वीजा के लिए देने होंगे 1 लाख डॉलर", "H-1B visa gets much more expensive", "एच-1बी वीजा की फीस अब 1 लाख डॉलर"],
    ["12 हजार से 15 हजार करोड़ रुपये", "₹12,000 crore to ₹15,000 crore", "12 हजार से 15 हजार करोड़ रुपये बचे, 12,000 पत्र बांटे"],
    ["1 लाख से 5 लाख करोड़ रुपये", "₹1 lakh crore to ₹5 lakh crore", "1 लाख से 5 लाख करोड़ रुपये"],
    ["हर परिवार को 1 लाख 20 हजार रुपये", "₹1.2 lakh each for 1 crore families", "1 करोड़ परिवारों को 1.20 लाख रुपये"],
    ["1 लाख 20 हजार रुपये लौटाए", "A part of the ₹2 lakh was returned", "2 लाख रुपये लिए, 1.20 लाख लौटाए"], // (the 20 हजार are no amount of their own)
    // one letter can mean something else
    ["4 लाख की मदद", "Bus falls into 400m-deep gorge", "400 मीटर गहरी खाई में गिरी बस, 4 लाख की मदद"],
    ["सोना 2.2 लाख रुपये", "22K gold costs a lot", "22 कैरेट सोना 2.2 लाख रुपये"],
    // one of the languages says it in round figures
    ["1 लाख से ज्यादा महिलाओं को पैसे", "1.2 lakh women get ₹10,000 each", "1.2 लाख महिलाओं को 10,000 रुपये"],
    // only one other tells it, or an amount that is just similar
    ["यह इलाका 6 से 7 करोड़ साल पुराना", "dating back 6 to 7 million years", "unearthed rhino fossils in 1984"],
    ["कुल 1.9 अरब डॉलर जुटाए", "startups raised $190 million", "vibe coding startup Emergent raised $200 Mn"],
    // (2026 is not the first number of a range)
    ["एडटेक की फंडिंग 39% घटकर 9.1 करोड़ डॉलर", "edtech funding falls 39% in 2026 to $9,100 mn", "funding falls to $91 mn"],
    // the newspaper's own rupees stay, whatever the price; also rupees at today's price, and those that come first
    ["350 मिलियन डॉलर (लगभग 3,000 करोड़ रुपये)", "$350 million", "350 मिलियन डॉलर (3 हजार करोड़ रुपये) की रकम भरेगा"],
    ["24 लाख डॉलर (लगभग 26 करोड़ रुपये) जुटाए", "raised $2.4 million", "has raised $2.4 Mn (about ₹26 Cr) in a seed funding round"],
    ["5.9 अरब डॉलर (करीब 55,000 करोड़ रुपये)", "$5.9 billion", "a $5.9 billion deal"],
    ["£2,166 (लगभग 2.3 लाख रुपये)", "£2,166", "the equivalent of £2,166"],
    ["करीब 70,000 डॉलर (69.6 लाख रुपये) खर्च किए", "about $70,000 (roughly ₹69.6 lakh)", "2.3 करोड़ रुपये वाली जॉब"],
    ["हर महीने ₹2,500 ($30)", "₹2,500 ($30) a month", "AI tools"],
    // nothing is missing here: people, two currencies, dollars of another country, a currency that stands only once
    ["3 करोड़ लोगों को मदद", "$30 million for 30 million people", "$30 million in aid"],
    ["3 करोड़ की मदद", "$30 million in aid", "30 million people get $30 million"],
    ["3 करोड़ की मदद", "$30 million in aid", "a large sum in aid"],
    ["3 से 3.5 करोड़ का फंड", "a fund of $30 to 35 million", "a fund of $30 million"],
    ["1 लाख 20 हजार लोगों की मदद", "$100,000 in aid", "$100,000 in aid"],
    ["कुल 20,000 से 30,000 डॉलर का खर्च", "between $20,000 and $30,000", "startup costs reached $20,000 to $30,000"],
    ["1 अरब ऑस्ट्रेलियाई डॉलर", "$1 billion", "a loss of $1 billion"],
    ["5 लाख करोड़ रुपये", "₹5 lakh crore", "₹5 lakh crore"],
  ]) {
    const a = story({ h: hi }, { h: en });
    assert.deepEqual([fixAmounts(a, own), a.hi.h, a.en.h], [[], hi, en]);
  }
  assert.deepEqual(fixAmounts(undefined, "5 लाख"), []);
  assert.deepEqual(fixAmounts({ hi: { h: "5 लाख" } }, "5 लाख"), []);
});

test("contradictions: what a story says in two ways, when nothing decides it", () => {
  for (const [hi, en, own, ...pairs] of [
    ["**6 से 7 करोड़ साल** पुराना", "dating back **6 to 7 million years**", "unearthed rhino fossils in 1984", ["7 करोड़", "7 million"]],
    ["2034 तक 1 खरब डॉलर की अर्थव्यवस्था", "a $1 trillion economy by 2034", "Telangana stays on course", ["1 खरब डॉलर", "$1 trillion"]],
    ["**8 से 8.5 लाख** ऑर्डर्स", "their 8-8.5 million orders", "delivery platforms see order surge", ["8.5 लाख", "8.5 million"]],
    ["**44 लाख टन** लौह अयस्क", "**44.07 million tonnes** of iron ore", "We remain focused on our robust production momentum", ["44 लाख", "44.07 million"]],
    ["**70 अरब डॉलर** (700 अरब डॉलर) खर्च किए हैं", "companies are building plants in the US", "Trump wishes Americans a Happy New Year", ["70 अरब डॉलर", "700 अरब डॉलर"]],
    // 10 rupees for a pound, 5.8 for a dollar (5 lakh crore are only the farm exports), and pounds that became rupees
    ["**7.2 करोड़ पाउंड** (₹72 करोड़ से ज्यादा)", "**£72 million** (over ₹72 crore)", "Reform UK reported to watchdog", ["7.2 करोड़ पाउंड", "₹72 करोड़"]],
    ["निर्यात 5 लाख करोड़ रुपये (860 अरब डॉलर)", "Exports of ₹5 lakh crore ($860 billion)", "कृषि निर्यात", ["860 अरब डॉलर", "5 लाख करोड़ रुपये"]],
    ["₹123,543 की मुआवजा सीमा", "Compensation cap of £123,543", "Employment Rights Act", ["₹123,543", "£123,543"]],
    // right stories: amounts with the same figures that are not the same thing
    ["एक करोड़ महिलाओं को 10-10 हजार रुपये", "Rs 10,000 each to 1 crore women", ""],
    ["₹350 करोड़ कुल खर्च, ₹35,000 प्रति प्लांट", "₹350 crore total, ₹35,000 per plant", ""],
    ["2 करोड़ समर्थक और 2 हजार नेता", "2 crore supporters and 2,000 leaders", ""],
    ["10-10 हजार रुपये देने का दूसरा चरण", "₹10,000 each to another 1 crore women", ""],
    ["860 अरब डॉलर निर्यात, 5 लाख करोड़ रुपये के कृषि उत्पाद", "$860 billion exports, ₹5 lakh crore of farm products", ""],
    ["24 लाख डॉलर (लगभग 26 करोड़ रुपये)", "$2.4 million (about ₹26 crore)", ""],
    ["एक हजार टन खाद", "1,000 tons of fertilizer, an annual turnover of ₹1 crore", ""],
    ["1,000 टन खाद", "an annual turnover of ₹1 crore", ""],
    ["1.84 करोड़ रुपये टैक्स", "₹1.84 crore tax and ₹18.43 lakh penalty", ""],
    ["सीप की संख्या **6 करोड़** हो गई है", "oyster numbers jump from 6 million to **60 million**", ""],
    ["पहले दिन 29,000 किलो चावल जमा", "29 MT of rice on day one", ""],
  ]) assert.deepEqual(contradictions(story({ h: hi }, { h: en }), own), pairs, hi);
  const b = story({ h: "एक करोड़ महिलाओं के खातों में आए पैसे", q: ["एक करोड़ महिलाओं को 10-10 हजार रुपये"] }, { h: "Rs 10,000 sent to women's accounts", q: ["Rs 10,000 each to 1 crore women"] });
  assert.deepEqual([contradictions(b, ""), fixAmounts(b, "हर महिला को 10-10 हजार")], [[], []]);
  // told once, also when it stands in several sentences; not when the article has both
  const a = story({ h: "6 से 7 करोड़ साल पुराने", q: ["6 से 7 करोड़ साल"] }, { h: "6 to 7 million years old", q: ["6 to 7 million years"] });
  assert.deepEqual(contradictions(a, ""), [["7 करोड़", "7 million"]]);
  assert.deepEqual(contradictions(a, "7 करोड़ साल पुराने जीवाश्म, 7 million"), []);
  assert.deepEqual([contradictions(undefined, ""), contradictions({ hi: { h: "5 लाख" } }, "")], [[], []]);
});
