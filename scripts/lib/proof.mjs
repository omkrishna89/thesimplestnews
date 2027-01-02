// The second reading. In the check of 2 January 2027, 1 of 15 stories had a wrong detail: an office from Gemini's memory,
// a plan told as if it had happened, "₹2.34 crore" instead of 23.4. So another free model (config: gemini.judges) reads every
// new story once more, next to the newspaper's article, and lists the mistakes. The robot puts the right words in, but only
// when everything can be checked without an AI: the wrong words stand in our text, the proof stands in the article, and every
// number and every name of the new words, too.
import { isNotSaid, QUESTIONS } from "./answers.mjs";
import { putWords } from "./corrections.mjs";
import { sound } from "../../src/assets/js/place.js";

const LANGS = { en: "English", hi: "Hindi" };
const KINDS = ["number", "day", "name", "office", "place", "who", "headline", "invented", "other"];
const plain = (text) => String(text ?? "").replaceAll("**", "").replace(/\s+/g, " ").trim();

export const PROOF_RULES = `You are the proofreader of a news website. For every story you get the newspaper's ARTICLE and OUR TEXT about it, which a writer made from it in English and in Hindi, in simple words. Compare OUR TEXT with the ARTICLE, statement by statement, and list the mistakes.

Only the article counts. It is always right, also when you remember something else: offices, parties, prices and laws have changed since you learned them. Never correct our text from your own knowledge.

A mistake is a statement in our text that the article contradicts, or that stands nowhere in it:
- "number": another number, amount, unit or currency; a number that counts something else;
- "day": another day, date or time;
- "name": another person, party, company, law or scheme; "office": another office or title than the article gives ("Deputy CM" for a CM, "CM" for a former CM); "place": another town, district, state or country;
- "who": somebody else did it, said it, or suffers from it; a claim of one side told as a fact;
- "headline": the headline says more than the article: a plan, hope, demand, question or warning told as if it had happened, one case told as the rule, a deal or a decision that nobody has made;
- "invented": a reason, a result or a detail that the article does not tell.

These are no mistakes: simpler or shorter words; something left out; a rounded number ("₹1,214 crore" for 1,214.33 crore); the same amount in other units ("15 lakh" for 1.5 million); another spelling of a name; a short explanation in brackets; a date that follows from the day of the article ("on Tuesday" in an article of Thursday 31 December is 29 December). Our text may not be as exact as the article, but it must not be wrong. When you are not sure, it is no mistake. Most stories have none.

Answer for EVERY story: "n" (its number), "fits" (false only when our text is about another event than the article) and "mistakes" (mostly []). For each mistake, once for English and once for Hindi when both texts have it:
- "lang": "en" or "hi";
- "ours": the wrong words of our text, copied exactly, as few as possible (1 to 8 words);
- "article": the words of the article that show what is right, copied exactly (3 to 20 words), or "" when the article says nothing about it;
- "right": the words that we put exactly in the place of "ours", in the same language and as simple as our text, so that the sentence is right and complete;
- "kind": number, day, name, office, place, who, headline, invented or other.`;

// An invented story with two mistakes, and one without any
const EXAMPLE = `=== STORY 1
Published: Thursday 5 March 2026
ARTICLE: Ratanvan to get 120 electric buses by June. Ratanvan: Chief Minister Tarulata Bijlani said on Tuesday that the city will get 120 electric buses by June. The tender will be floated next week. The project is estimated at Rs 18.4 crore.
OUR TEXT (English)
headline: Ratanvan gets 120 electric buses
text: Deputy Chief Minister Tarulata Bijlani said the city will have 120 electric buses by June. The project costs about ₹18 crore.
when: Tuesday, 3 March
how_much: About ₹18 crore
OUR TEXT (Hindi)
headline: रतनवन को जून तक मिलेंगी 120 इलेक्ट्रिक बसें
text: उपमुख्यमंत्री तरुलता बिजलानी ने कहा कि शहर में जून तक 120 इलेक्ट्रिक बसें आएंगी। इस पर करीब 18 करोड़ रुपये खर्च होंगे।
when: मंगलवार, 3 मार्च

=== STORY 2
Published: Thursday 5 March 2026
ARTICLE: तेजवन में दो ठग गिरफ्तार. तेजवन पुलिस ने बुधवार को बैंक अधिकारी बनकर ठगी करने वाले दो लोगों को गिरफ्तार किया। उनके पास से 14 मोबाइल फोन मिले।
OUR TEXT (English)
headline: Two fake bank officers caught in Tejvan
text: Tejvan police have caught two people who cheated others by posing as bank officers. They had 14 mobile phones.
OUR TEXT (Hindi)
headline: तेजवन में बैंक अफसर बनकर ठगने वाले दो लोग पकड़े गए
text: पुलिस ने बैंक अफसर बनकर लोगों को ठगने वाले दो लोगों को पकड़ा है। उनके पास 14 मोबाइल मिले।`;
const ANSWER = {
  texts: [
    {
      n: 1,
      fits: true,
      mistakes: [
        { lang: "en", ours: "Ratanvan gets 120 electric buses", article: "the city will get 120 electric buses by June", right: "Ratanvan to get 120 electric buses", kind: "headline" },
        { lang: "en", ours: "Deputy Chief Minister", article: "Chief Minister Tarulata Bijlani said on Tuesday", right: "Chief Minister", kind: "office" },
        { lang: "hi", ours: "उपमुख्यमंत्री", article: "Chief Minister Tarulata Bijlani said on Tuesday", right: "मुख्यमंत्री", kind: "office" },
      ],
    },
    { n: 2, fits: true, mistakes: [] },
  ],
};

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" });
function ours(v, l) {
  const answers = QUESTIONS.flatMap((k, i) => (isNotSaid(v.q[i]) ? [] : [`${k}: ${plain(v.q[i])}`]));
  return [`OUR TEXT (${LANGS[l]})`, `headline: ${plain(v.h)}`, ...(v.p?.length ? [`text: ${v.p.map(([, text]) => plain(text)).join(" ")}`] : []), ...answers].join("\n");
}
// stories: [{ title, text, published, hi, en }]
export const proofText = (stories) =>
  `${PROOF_RULES}\nReply with JSON only. An example (it is not a part of the question):\n\n${EXAMPLE}\n\nIts answer: ${JSON.stringify(ANSWER)}\n\nNow the real stories, ${stories.length} of them:\n\n` +
  stories.map((s, i) => `=== STORY ${i + 1}\nPublished: ${DAY.format(s.published)}\nARTICLE: ${plain(s.title)}. ${plain(s.text)}\n${ours(s.en, "en")}\n${ours(s.hi, "hi")}`).join("\n\n");

const text = { type: "STRING" };
const object = (properties) => ({ type: "OBJECT", properties, required: Object.keys(properties), propertyOrdering: Object.keys(properties) });
export const PROOF_SCHEMA = object({
  texts: {
    type: "ARRAY",
    items: object({
      n: { type: "INTEGER" },
      fits: { type: "BOOLEAN" },
      mistakes: { type: "ARRAY", items: object({ lang: { type: "STRING", enum: Object.keys(LANGS) }, ours: text, article: text, right: text, kind: { type: "STRING", enum: KINDS } }) },
    }),
  },
});

// ---------- what of it can be checked without an AI ----------
const letters = (t) => plain(t).toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const digits = (t) => plain(t).replace(/[०-९]/g, (d) => d.charCodeAt(0) - 0x966);
const numbersIn = (t) => (digits(t).replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) || []).map(Number);
const namesIn = (t) => plain(t).match(/(?<![.!?।] |^)\p{Lu}[\p{L}'’-]{2,}/gu) || [];
const isDeva = (t) => /[\u0900-\u097f]/.test(t);

// Why a correction is not used, or "" when it may be. story: { title, text, … }, v: our text in its language
export function whyNot({ lang, ours: wrong, article, right, kind }, story, v) {
  const source = `${story.title} ${story.text}`;
  const [from, to] = [plain(wrong), plain(right)];
  const own = [v.h, ...(v.p || []).map(([, t]) => t), ...v.q].map(plain);
  if (from.length < 2 || !to || letters(from) === letters(to)) return "nothing to change";
  if (!own.some((t) => t.includes(from))) return "these words are not in our text";
  if (!article || !letters(source).includes(letters(article))) return "the proof is not in the article";
  if (isDeva(to) !== (lang === "hi") && /\p{L}/u.test(to)) return "the wrong language";
  if (to.length > 2 * from.length + 40) return "too long";
  // every new number stands in the article, or in our words already
  const known = new Set([...numbersIn(source), ...numbersIn(from)]);
  if (kind !== "day" && numbersIn(to).some((n) => !known.has(n))) return "a number that is not in the article";
  // … and every new name, in the article's spelling or by its sound (an English text about a Hindi article)
  const heard = new Set(letters(source).split(" ").map(sound));
  const strange = namesIn(to).filter((w) => !letters(source).includes(letters(w)) && !letters(from).includes(letters(w)) && !heard.has(sound(w)));
  if (strange.length) return `a name that is not in the article: ${strange.join(", ")}`;
  return "";
}

// list: the answer's "texts". Returns for each story { fits, mistakes: [{ lang, ours, article, right, kind, why }] }, or null (no
// answer about it)
export const readProof = (list, stories) =>
  stories.map((s, i) => {
    const a = list.find((x) => Number(x?.n) === i + 1);
    if (!a) return null;
    const mistakes = (Array.isArray(a.mistakes) ? a.mistakes : []).filter((m) => m && LANGS[m.lang]).map((m) => ({ ...m, why: whyNot(m, s, s[m.lang]) }));
    return { fits: a.fits !== false, mistakes };
  });

// Puts the right words into a text { hi, en }. Returns the changes: [["Deputy Chief Minister", "Chief Minister"], …]
export const correct = (a, mistakes) => mistakes.filter((m) => !m.why).flatMap((m) => (putWords(a[m.lang], [[plain(m.ours), plain(m.right)]]) ? [[plain(m.ours), plain(m.right)]] : []));
