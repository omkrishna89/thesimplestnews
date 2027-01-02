// The AI's texts at the wrong stories (scripts/lib/mixed.mjs)
import assert from "node:assert/strict";
import { test } from "node:test";
import { mixedUp } from "../scripts/lib/mixed.mjs";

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

test("a text that fits no headline is no alarm, nor are missing texts, short headlines and two reports of the same news", () => {
  const odd = text("गांव में पुल बना", "A village gets its bridge");
  assert.deepEqual(mixedUp(TITLES, [odd, null, { other: true }, TEXTS[3], TEXTS[0]]), [], "(the last headline has only two words)");
  assert.deepEqual(mixedUp([], []), []);
  const twice = ["सतना नगर निगम संपत्तिकर नहीं चुकाने पर मकानों की कुर्की करेगा", TITLES[1]];
  assert.deepEqual(mixedUp(twice, [TEXTS[1], TEXTS[1]]), []);
});
