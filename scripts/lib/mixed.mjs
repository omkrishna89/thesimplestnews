// Did the AI write a text about another story of the same request? It writes up to 12 stories with one answer, and around the
// New Year of 2027 two answers had texts at the wrong places: on 31 December four pages showed each other's news, on 2 January one.
//
// The newspaper's headline tells it: when our text has hardly any of its own headline's words (in the headline's language),
// but many of another story's headline, it belongs to the other one. Measured on 2 January 2027 with 35,420 saved texts:
// 28 alarms, among them all five exchanged texts (the others are two reports of the same news in one request, and headlines
// that don't tell what the article is about); when the texts are exchanged on purpose, 91 of 100 are found.
import { foldText } from "../../src/assets/js/search.js";

const [OWN, OTHER] = [0.2, 0.35];
const FEW = 3; // a headline with fewer words says too little
const SMALL = new Set(
  "the a an of in on at for to and or is are was were be by with from as it its has have had will that this his her he she they not no new up who what how after over into out than then more news में मे के का की को से ने पर और है हैं था थे थी एक यह ये वह वे भी ही तो कर करने किया किए हुए हुआ हुई होगा होगी होंगे गया गई गए रहा रहे रही लिए साथ तक अब बाद कि जो न नहीं या इस उस इन उन अपने अपनी अपना दो लोगों रुपये"
    .split(" ")
    .map((w) => foldText(w).trim()),
);
// Does a page's text tell about its headline? India Today's video pages begin with the words of another video: two stories of
// December 2026 told about that one. (A headline in another language, or with fewer than 3 words, can't tell)
export const isAbout = (headline, text) => wordsOf(headline, text) >= OWN;
// the part of a headline's words that a text has (1: it can't be told)
export function wordsOf(headline, text) {
  const words = [...beginnings(headline)];
  if (words.length < FEW || langOf(headline) !== langOf(String(text).slice(0, 2000))) return 1;
  const has = beginnings(text);
  return words.filter((w) => has.has(w)).length / words.length;
}

// The words of a text in one spelling, only their beginnings ("गिरफ्तार" and "गिरफ्तारी", "farmers" and "farmer")
const beginnings = (text) =>
  new Set(
    foldText(String(text || "").replaceAll("**", ""))
      .split(/\s+/)
      .filter((w) => w.length > 2 && !SMALL.has(w))
      .map((w) => w.slice(0, Math.max(3, Math.min(5, w.length - 1)))),
  );
const langOf = (text) => (/[\u0900-\u097f]/.test(text) ? "hi" : "en");
const allOf = (v) => [v.h, ...(v.p || []).map(([, text]) => text), ...v.q].join(" ");

// titles: the newspapers' headlines of one request; texts: what the AI wrote ({ hi, en }, or nothing). Returns the places of
// the texts that belong to another headline
export function mixedUp(titles, texts) {
  const heads = titles.map((t) => ({ lang: langOf(t), words: [...beginnings(t)] }));
  const times = new Map(); // (a word that stands in several headlines says less)
  for (const { words } of heads) for (const w of words) times.set(w, (times.get(w) || 0) + 1);
  const weight = (words) => words.reduce((n, w) => n + 1 / times.get(w), 0);
  return texts.flatMap((v, i) => {
    if (!v?.hi || !v.en || heads[i].words.length < FEW) return [];
    const has = { hi: beginnings(allOf(v.hi)), en: beginnings(allOf(v.en)) };
    const share = ({ lang, words }) => (words.length < FEW ? 0 : weight(words.filter((w) => has[lang].has(w))) / weight(words));
    return share(heads[i]) < OWN && heads.some((h, j) => j !== i && share(h) >= OTHER) ? [i] : [];
  });
}
