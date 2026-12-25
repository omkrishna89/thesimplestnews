// Newspaper words that still slip into the AI's texts, and the everyday words for them: config/words-en.json and
// config/words-hi.json, lists of [regular expression, everyday words], used one after the other on whole words. Only
// pairs that fit into any sentence without harming its grammar, a name or an official term are in them (tested on
// 12,800 real stories). English: mostly words in small letters, so names stay as they are.
import { config } from "./util.mjs";

const WHOLE = { en: ["(?<![A-Za-z'-])(?:", ")(?![A-Za-z'-])"], hi: ["(?<![\\u0900-\\u097f-])(?:", ")(?![\\u0900-\\u097f-])"] };
export const RULES = Object.fromEntries(Object.entries(WHOLE).map(([lang, [a, b]]) => [lang, (config(`words-${lang}.json`) || []).map(([from, to]) => [new RegExp(a + from + b, "g"), to])]));

// What somebody said, in quote marks, stays word for word (the ' in "India's" or "farmers'" opens no quote)
const QUOTE = /("[^"]*"|“[^”]*”|‘[^’]*’|(?<![\p{L}\p{M}\d])'(?:[^']|'(?=\p{L}))*'(?![\p{L}\d]))/u;
export function plainWords(s, lang) {
  return String(s)
    .split(QUOTE)
    .map((part, i) => (i % 2 || !part ? part : RULES[lang].reduce((t, [from, to]) => t.replace(from, to), part)))
    .join("");
}
