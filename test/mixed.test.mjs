// The AI's texts at the wrong stories (scripts/lib/mixed.mjs)
import assert from "node:assert/strict";
import { test } from "node:test";
import { isAbout, mixedUp } from "../scripts/lib/mixed.mjs";

// (real headlines and texts of 31 December 2026)
const TITLES = [
  "साइबर ठगों ने लगाया दो लोगों को चूना, डेढ़ लाख रुपये उड़ाए",
  "सतना: नगर निगम सख्त, संपत्तिकर नहीं चुकाने पर आवासीय मकानों की होगी कुर्की; अवैध जल कनेक्शन कटेंगे",
  "Fraud and digital disruptions spotlight rising cybersecurity risks in indian banks",
  "Seven state elections in 2027 set the stage for the 2029 Lok Sabha battle",
  "आज का राशिफल",
];
const text = (hi, en) => ({ hi: { h: hi, p: [["क्या हुआ", `**${hi}** के बारे में।`]], q: ["जानकारी नहीं"] }, en: { h: en, q: ["Not mentioned"] } });
const TEXTS = [
  text("फतेहाबाद में साइबर ठगों ने दो लोगों से डेढ़ लाख रुपये ठगे", "Cheats take ₹1.5 lakh from two people"),
  text("सतना में संपत्तिकर न चुकाने पर मकान कुर्क होंगे, नगर निगम सख्त", "Satna to seize homes of tax defaulters"),
  text("भारतीय बैंकों पर साइबर हमलों का खतरा", "Indian banks face more fraud and digital risks"),
  text("सात राज्यों के चुनाव तय करेंगे 2029 की लड़ाई", "Seven state polls in 2027 will shape the 2029 Lok Sabha battle"),
  text("मेष से मीन तक का हाल", "What the stars say"),
];

test("texts in their place: no alarm; two that are exchanged: both are found", () => {
  assert.deepEqual(mixedUp(TITLES, TEXTS), []);
  const put = (order) => mixedUp(TITLES, order.map((i) => TEXTS[i]));
  assert.deepEqual(put([1, 0, 2, 3, 4]), [0, 1]);
  assert.deepEqual(put([0, 1, 3, 2, 4]), [2, 3], "English headlines");
  assert.deepEqual(put([1, 2, 3, 0, 4]), [0, 1, 2, 3], "four in a circle");
});

test("a word that stands in most headlines of the request says little", () => {
  const news = [["solar plant", "Rewa"], ["river bridge", "Patna"], ["cancer hospital", "Nagpur"], ["metro line", "Surat"], ["steel factory", "Bokaro"], ["farmers market", "Hisar"]];
  const titles = news.map(([what, where]) => `Prime Minister Modi opens ${what} ${where}`);
  const texts = news.map(([what, where]) => text("खबर", `Prime Minister Modi opens the ${what} of ${where}`));
  assert.deepEqual(mixedUp(titles, texts), []);
  assert.deepEqual(mixedUp(titles, [1, 0, 2, 3, 4, 5].map((i) => texts[i])), [0, 1]);
});

test("a text that fits no headline is no alarm, nor are missing texts, short headlines and two reports of the same news", () => {
  const odd = text("गांव में पुल बना", "A village gets its bridge");
  assert.deepEqual(mixedUp(TITLES, [odd, null, { other: true }, TEXTS[3], TEXTS[0]]), [], "(the last headline has only two words)");
  assert.deepEqual(mixedUp([], []), []);
  assert.deepEqual(mixedUp(TITLES.slice(2, 4), [text("गांव में पुल बना", "A village gets its bridge after the battle of 2027"), TEXTS[3]]), [], "two words of another headline are not enough");
  const three = ["Solar plant opens", "River bridge collapses"];
  assert.deepEqual(mixedUp(three, [text("खबर", "A river bridge collapses"), text("खबर", "The solar plant opens")]), [0, 1], "three words are enough");
  const part = ["Farmers block highway near Karnal toll plaza over sugarcane price dues", "Karnal toll plaza staff strike over wages"];
  assert.deepEqual(mixedUp(part, [text("खबर", "Farmers protest about cane money at a Karnal plaza, where the staff is on strike"), text("खबर", "Karnal toll staff strike for more wages")]), [], "a text with a part of its own headline's words");
  const twice = ["सतना नगर निगम संपत्तिकर नहीं चुकाने पर मकानों की कुर्की करेगा", TITLES[1]];
  assert.deepEqual(mixedUp(twice, [TEXTS[1], TEXTS[1]]), []);
});

test("a page's text that is about something else than its headline is noticed", () => {
  // (two real pages of India Today, December 2026 and January 2027: they begin with the words of another video)
  const polls = "Seven state Assembly elections are scheduled for 2027. Journalist Ashutosh calls it a make-or-break moment for the BJP and the Opposition, while Yashwant Deshmukh says that state polls do not predict the Lok Sabha.";
  assert.equal(isAbout("Fraud and digital disruptions spotlight rising cybersecurity risks in indian banks", polls), false);
  assert.equal(isAbout("India expresses concern over US military strike on port facilities in Havana and calls for de-escalation", "Union Minister Kiren Rijiju told the Lok Sabha that redrawing constituency boundaries will not reduce reserved seats."), false);
  assert.equal(isAbout("Seven state polls in 2027: Will they set the stage for the 2029 Lok Sabha battle?", polls), true);
  assert.equal(isAbout("बक्सर के धरौली में पहुंचे मुख्यमंत्री, तीन यूट्यूबर हिरासत में", "बक्सर के धरौली गांव में मुख्यमंत्री के दौरे के दौरान पुलिस ने तीन यूट्यूबरों को हिरासत में लिया।"), true);
  assert.equal(isAbout("Farmers arrested protesting highways", "A farmer's arrest after a protest on the highway"), true, "the same words in another form");
  // what can't be told: another language, or a headline with very few words
  assert.equal(isAbout("बक्सर में तीन यूट्यूबर हिरासत में लिए गए", polls), true);
  assert.equal(isAbout("उर्वरक", "गेहूं की बुवाई शुरू हो गई है।"), true);
});
