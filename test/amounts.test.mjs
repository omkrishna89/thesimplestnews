// Wrong amounts (scripts/lib/amounts.mjs). The examples are real ones from December 2026.
import assert from "node:assert/strict";
import { test } from "node:test";
import { amounts, fixAmounts } from "../scripts/lib/amounts.mjs";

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
    // no amounts, and numbers that are only half read
    ["लाखों लोग"], ["a B grade"], ["the A320 m"], ["5G"], ["25 दिसंबर 2026"], ["2 L&T workers"], ["5 B.Tech students"], ["100 m race"], ["6 अरब देशों ने कहा"], ["सवा दो करोड़"], ["दो सौ पचास करोड़"], ["twenty-five lakh"], [""], [undefined], [null], [5],
  ]) assert.deepEqual(values(text), v, text);
});

const story = (hi, en) => ({ hi: { h: "", q: [], ...hi }, en: { h: "", q: [], ...en } });
test("an amount that is ten or a hundred times wrong in one language is put right", () => {
  const cases = [
    // [Hindi, English, the article, Hindi after it, English after it]
    ["भारत में 30 लाख नौकरियां खतरे में", "30 million jobs at risk in India", "भारत में 30 लाख नौकरियां खतरे में: अमेरिकी कंपनियों के 2500 ऑफिस की जांच", , "30 lakh jobs at risk in India"],
    ["AI से ढूंढीं डेढ़ करोड़ चीज़ें", "Teen finds 1.5m space objects, wins $250k", "Teen used AI to flag 1.5m possible new space objects, wins $250k", "AI से ढूंढीं 15 लाख चीज़ें"],
    ["मेटा के 1.68 अरब डॉलर के समझौते पर बहस", "Debate over Meta's $16.8 billion settlement", "Meta's $16.8 billion settlement", "मेटा के 16.8 अरब डॉलर के समझौते पर बहस"],
    ["अमीर परिवार को दिए 60 करोड़", "Home Bargains pays £60m to family", "Home Bargains pays out nearly £60m", "अमीर परिवार को दिए 6 करोड़"],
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
  ];
  for (const [hi, en, own, hi2 = hi, en2 = en] of cases) {
    const a = story({ q: ["", hi] }, { q: ["", en] });
    assert.equal(fixAmounts(a, own).length, 1, en);
    assert.deepEqual([a.hi.q[1], a.en.q[1]], [hi2, en2]);
    assert.deepEqual(fixAmounts(a, own), [], "once is enough");
  }
});

test("the same wrong amount is put right in the headline and the points, too", () => {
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
    // … and only half of these could be repaired
    ["दोनों को 10-10 हजार मिले", "Both got 1-1 lakh", "10-10 हजार रुपये मिले"],
    ["30 से 35 लाख डॉलर", "$3 to 3.5 crore", "$3 million to $3.5 million"],
  ]) {
    const a = story({ h: hi }, { h: en });
    assert.deepEqual([fixAmounts(a, own), a.hi.h, a.en.h], [[], hi, en]);
  }
  assert.deepEqual(fixAmounts(undefined, "5 लाख"), []);
  assert.deepEqual(fixAmounts({ hi: { h: "5 लाख" } }, "5 लाख"), []);
});
