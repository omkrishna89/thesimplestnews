// Texts with letters of the wrong language. The AI sometimes leaves an answer of the Hindi version in English
// ("Congress leader Rahul Gandhi") or mixes two alphabets inside a word ("रामayan", "Bिक्सल"). At the end of a run
// Cloudflare's free AI writes these few texts again, all in one small request; what comes back is checked, and a text
// that fails the check stays as it was.
import { isNotSaid, mixedUp, QUESTIONS, WHERE } from "./answers.mjs";

const DEVA = /\p{Script=Devanagari}/u;
// (short forms stay in English letters in Hindi too: "NASA", "UPI", "GST 2.0")
export const badHindi = (s) => mixedUp(s) || (!DEVA.test(s) && /[a-z]{2}/.test(s));
export const badEnglish = (s) => mixedUp(s) || DEVA.test(s);

const ASK = { what: "What?", who: "Who?", whom: "Whom?", whose: "Whose?", where: "Where?", when: "When?", why: "Why?", which: "Which?", how: "How?", how_many: "How many?", how_much: "How much?", how_long: "How long?", how_often: "How often?", how_far: "How far?", how_old: "How old?" };

// The texts of one story (its `a`: { hi, en }) that have to be written again: [{ lang, at, kind, text, twin }].
// at: where the text stands (["h"], ["q", 3] or ["p", 0, 1]); twin: the same text in the other language, when that is fine
export function wrongTexts(a) {
  const out = [];
  const { hi, en } = a || {};
  if (!hi?.q || !en?.q) return out;
  const look = (at, h = "", e = "", kind) => {
    const [hSaid, eSaid] = [!isNotSaid(h), !isNotSaid(e)];
    const [hBad, eBad] = [hSaid && badHindi(h), eSaid && badEnglish(e)];
    // (an answer that only the English version has: the Hindi one was in English and had to be left out)
    if (hBad || (!hSaid && eSaid && !eBad)) out.push({ lang: "hi", at, kind, text: hBad ? h : e, twin: hBad && eSaid && !eBad ? e : "" });
    if (eBad) out.push({ lang: "en", at, kind, text: e, twin: hSaid && !hBad ? h : "" });
  };
  look(["h"], hi.h, en.h, "headline");
  // ("Where?" is put together from the names of the places when the website is built, in Hindi letters)
  hi.q.forEach((h, i) => i !== WHERE && i < en.q.length && look(["q", i], h, en.q[i], `answer to "${ASK[QUESTIONS[i]]}"`));
  if (hi.p?.length && hi.p.length === en.p?.length) {
    hi.p.forEach(([label, text], i) => {
      look(["p", i, 0], label, en.p[i][0], "short heading");
      look(["p", i, 1], text, en.p[i][1], "sentence");
    });
  }
  return out;
}

const one = (s) => String(s).replace(/\s+/g, " ").trim();
export const lettersPrompt = (items) => `Some short texts of an Indian news website have letters of the wrong language in them. Write each one again, correctly, in the language that is named in front of it.
- Hindi: simple spoken Hindi, everything in Devanagari letters. Names of people, places, parties, companies, products and schemes too, as Hindi newspapers write them: "Bharatiya Janata Party (BJP)" = "भारतीय जनता पार्टी (BJP)", "OpenAI" = "ओपनएआई", "Delhi Fire Services" = "दिल्ली फायर सर्विस", "Constitution of India" = "भारत का संविधान". Only short forms in capital letters stay as they are: BJP, UPI, NASA.
- English: plain English, only English letters.
- Say exactly the same: nothing more, nothing less, the same names and the same numbers. No explanations. Marks like ** stay.
- "Same text in the other language" is there to help you with names and broken words.

Answer with one line for each text: its number, a full stop, and the text in the right language. Nothing else.

${items.map((x, i) => `${i + 1}. ${x.lang === "hi" ? "Hindi" : "English"}, ${x.kind}: ${one(x.text)}${x.twin ? ` | Same text in the other language: ${one(x.twin)}` : ""}`).join("\n")}`;

const numbers = (s) => (String(s).replace(/[०-९]/g, (d) => "०१२३४५६७८९".indexOf(d)).match(/\d[\d,.]*/g) || []).map((n) => n.replace(/[,.]+$/, "").replace(/,/g, "")).sort().join(" ");
// Is `s` a good new version of the text? (right letters, about as long, the same numbers)
export function goodText(s, x) {
  if (!s || isNotSaid(s)) return false;
  if (x.lang === "hi" ? !DEVA.test(s) || mixedUp(s) : badEnglish(s) || !/[A-Za-z]/.test(s)) return false;
  const [was, now] = [Math.max(one(x.text).length, one(x.twin || "").length), s.length];
  if (now > was * 1.8 + 15 || now < was * 0.3) return false;
  return numbers(s) === numbers(x.text) || (!!x.twin && numbers(s) === numbers(x.twin));
}

// The AI's lines, in the order of `items`: the new text, or null where it is missing or no good
export function readLetters(text, items) {
  const lines = new Map();
  for (const l of String(text || "").split("\n")) {
    const m = /^\s*(\d{1,3})\s*[.):]\s*(.+?)\s*$/.exec(l);
    if (m && !lines.has(Number(m[1]))) lines.set(Number(m[1]), one(m[2]));
  }
  return items.map((x, i) => {
    let s = lines.get(i + 1) || "";
    // (the words in front of the text, or the help behind it, written again)
    s = s.replace(/^(?:Hindi|English), (?:headline|short heading|sentence|answer to "[^"]*"): */i, "").replace(/ *\| *Same text in the other language:.*$/i, "").replace(/^(["“])(.*)(["”])$/, "$2");
    return goodText(s, x) ? s : null;
  });
}

// Puts a new text in its place in the story
export function putText(a, x, s) {
  const side = a[x.lang];
  if (x.at[0] === "h") side.h = s;
  else if (x.at[0] === "q") side.q[x.at[1]] = s;
  else side.p[x.at[1]][x.at[2]] = s;
}
