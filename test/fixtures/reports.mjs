// Made-up written stories for the tests about the same news from several newspapers (join.test.mjs, robot.test.mjs)
import { QUESTIONS } from "../../scripts/lib/answers.mjs";

export const HOUR = 3600e3;
export const NONE = { hi: "जानकारी नहीं", en: "Not mentioned" };

// Made-up words: number 7 of the topic "bank" is the same word every time
const SYLLABLES = "ba be bi bo bu da de di do du ga ge gi go gu ka ke ki ko ku la le li lo lu ma me mi mo mu na ne ni no nu pa pe pi po pu ra re ri ro ru sa se si so su ta te ti to tu va ve vi vo vu".split(" ");
const HINDI = [..."कखगघचछजझटठडढतथदधनपफबभमयरलवशसह"].flatMap((c) => ["ा", "ि", "ु", "े", "ो"].map((v) => c + v));
const seed = (text) => [...text].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7);
const word = (topic, i, list) => {
  let n = seed(`${topic} ${i}`);
  return Array.from({ length: 4 }, () => list[(n = (n * 48271 + 11) % 2147483647) % list.length]).join("");
};
// A text about a topic. share: how much of it is in the topic's usual words, the rest is this newspaper's own
const text = (topic, name, share, list, from, to) => Array.from({ length: to - from }, (_, i) => (i < share * (to - from) ? word(topic, from + i, list) : word(`${topic} ${name}`, from + i, list))).join(" ");
export const PAPERS = { mint: { en: "Mint", hi: "मिंट" }, ndtv: { en: "NDTV", hi: "एनडीटीवी" }, tv9: { en: "TV9 Bharatvarsh", hi: "टीवी9 भारतवर्ष" }, toi: { en: "Times of India", hi: "टाइम्स ऑफ़ इंडिया" } };

// A written story: hours ago, by a newspaper, about a topic. points: the number of sentences in its paragraph, always with the
// same words (0: it has only answers)
export const reports = (NOW) => function report(id, paper, ago, topic, { share = 1, answers = {}, points = 1, ...more } = {}) {
  const side = (l, list) => {
    const words = text(topic, id, share, list, 12, 40).split(" ");
    const sentence = (_, i) => ["", `${i ? "" : `**${text(topic, id, share, list, 8, 12)}** `}${words.slice((i * 28) / points, ((i + 1) * 28) / points).join(" ")}.`];
    return {
      h: text(topic, id, share, list, 0, 8),
      ...(points ? { p: Array.from({ length: points }, sentence) } : {}),
      q: QUESTIONS.map((name, i) => answers[name]?.[l === "hi" ? 0 : 1] || (i < 2 ? text(topic, id, share, list, 40 + 8 * i, 48 + 8 * i) : NONE[l])),
    };
  };
  return {
    id, u: `https://${paper}.example/${id}`, src: `${paper}-feed`, pub: PAPERS[paper], l: "en", t: `Title of ${id}`, img: "", p: NOW - ago * HOUR, f: NOW - ago * HOUR + 60e3, lv: "country", pr: 5, s: "ok", tr: 1,
    loc: { c: "in" }, sc: "country", a: { hi: side("hi", HINDI), en: side("en", SYLLABLES), g: ["business"], imp: 5, scope: "country", place: { country: "India" }, m: "gemini", at: NOW - ago * HOUR + 120e3 }, ...more,
  };
};
