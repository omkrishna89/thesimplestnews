// The second reading. In the check of 2 January 2027, 1 of 15 stories had a wrong detail: an office from Gemini's memory,
// a plan told as if it had happened, "₹2.34 crore" instead of 23.4. So another free model (config: gemini.judges) reads every
// new story once more, next to the newspaper's article, and lists the mistakes. The robot puts the right words in, but only
// when everything can be checked without an AI: the wrong words stand in our text, the proof stands in the article, and every
// number and every name of the new words, too.
import { amounts } from "./amounts.mjs";
import { isDayOf, isNotSaid, QUESTIONS, WHERE } from "./answers.mjs";
import { putWords } from "./corrections.mjs";
import { officesIn } from "./offices.mjs";
import { STATES } from "./places.mjs";
import { config } from "./util.mjs";
import { sound } from "../../src/assets/js/place.js";

const LANGS = { en: "English", hi: "Hindi" };
const KINDS = ["number", "day", "name", "office", "place", "who", "headline", "invented", "other"];
const plain = (text) => String(text ?? "").replaceAll("**", "").replace(/\s+/g, " ").trim();

const PROOF_RULES = `You are the proofreader of a news website. For every story you get the newspaper's ARTICLE and OUR TEXT about it, which a writer made from it in English and in Hindi, in simple words. Compare OUR TEXT with the ARTICLE, statement by statement, in both languages, and list the mistakes. Look first at every amount and its unit (1 lakh लाख = 100,000; 1 million मिलियन = 10 लाख; 1 crore करोड़ = 10 million; 1 billion = 1 अरब = 100 करोड़; "44 MT" of ore or grain = 44 million tonnes = 4.4 करोड़ टन), then at the days and dates, then at every name and office, then at who did what to whom, and then at the headline.

The line CHECK names numbers and names of our text that a program did not find in the article. Look at each of them first: it can be a mistake, or the same thing in another unit, in words or in another spelling.

Only the article counts. It is always right, also when you remember something else: offices, parties, prices and laws have changed since you learned them. Never correct our text from your own knowledge.

A mistake is a statement in our text that the article contradicts, or that stands nowhere in it:
- "number": another number, amount, unit or currency; a number that counts something else;
- "day": another day, date or time;
- "name": another person, party, company, law or scheme; "office": another office or title than the article gives ("Deputy CM" or "minister" for a CM, "CM" for a former CM); "place": another town, district, state or country;
- "who": somebody else did it, said it, or suffers from it; a claim of one side told as a fact;
- "headline": the headline says more than the article: a plan, hope, demand, question or warning told as if it had happened, one case told as the rule, a deal or a decision that nobody has made;
- "invented": a reason, a result or a detail that the article does not tell.

These are no mistakes: simpler or shorter words; something left out; a rounded number ("₹1,214 crore" for 1,214.33 crore); the same amount in other units ("15 lakh" for 1.5 million); another spelling of a name; a short explanation in brackets; a date that follows from the day of the article ("on Tuesday" in an article of Thursday 31 December is 29 December). Our text may not be as exact as the article, but it must not be wrong. When you are not sure, it is no mistake. Most stories have none.

Answer for EVERY story: "n" (its number), "fits" (false only when our text is about another event than the article) and "mistakes" (mostly []).
For each mistake, once for English and once for Hindi when both texts have it:
- "lang": "en" or "hi";
- "ours": the wrong words of our text, copied exactly, as few as possible (1 to 8 words), but so many that they mean only this: with an office always the name, too ("minister Arun Rao", not "minister");
- "article": the words of the article that show what is right, copied exactly (3 to 20 words), or "" when the article says nothing about it;
- "right": the words that we put exactly in the place of "ours", in the same language and as simple as our text, so that the sentence is right and complete. Amounts in Hindi are in लाख, करोड़ and अरब, never in मिलियन or बिलियन. For an invented detail, "right" is our sentence part without it ("a 45-year-old man, Ramesh," → "a man");
- "kind": number, day, name, office, place, who, headline, invented or other.`;

// An invented story with two mistakes, and one without any
const EXAMPLE = `=== STORY 1
Published: Thursday 5 March 2026
ARTICLE: Ratanvan to get 120 electric buses by June. Ratanvan: Chief Minister Tarulata Bijlani said on Tuesday that the city will get 120 electric buses by June. The tender will be floated next week. The project is estimated at Rs 1.84 crore.
OUR TEXT (English)
headline: Ratanvan gets 120 electric buses
text: Deputy Chief Minister Tarulata Bijlani said the city will have 120 electric buses by June. The project costs about ₹1.8 crore.
when: Tuesday, 3 March
how_much: About ₹1.8 crore
OUR TEXT (Hindi)
headline: रतनवन को जून तक मिलेंगी 120 इलेक्ट्रिक बसें
text: उपमुख्यमंत्री तरुलता बिजलानी ने कहा कि शहर में जून तक 120 इलेक्ट्रिक बसें आएंगी। इस पर करीब 18 करोड़ रुपये खर्च होंगे।
when: मंगलवार, 3 मार्च
CHECK: 18 करोड़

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
        { lang: "en", ours: "Deputy Chief Minister Tarulata Bijlani", article: "Chief Minister Tarulata Bijlani said on Tuesday", right: "Chief Minister Tarulata Bijlani", kind: "office" },
        { lang: "hi", ours: "उपमुख्यमंत्री तरुलता बिजलानी", article: "Chief Minister Tarulata Bijlani said on Tuesday", right: "मुख्यमंत्री तरुलता बिजलानी", kind: "office" },
        { lang: "hi", ours: "करीब 18 करोड़ रुपये खर्च होंगे", article: "The project is estimated at Rs 1.84 crore", right: "करीब 1.84 करोड़ रुपये खर्च होंगे", kind: "number" },
      ],
    },
    { n: 2, fits: true, mistakes: [] },
  ],
};

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" });
// (without "where": that answer also names the district and the state, which the article often leaves out)
function ours(v, l) {
  const answers = QUESTIONS.flatMap((k, i) => (i === WHERE || isNotSaid(v.q[i]) ? [] : [`${k}: ${plain(v.q[i])}`]));
  return [`OUR TEXT (${LANGS[l]})`, `headline: ${plain(v.h)}`, ...(v.p?.length ? [`text: ${v.p.map(([, text]) => plain(text)).join(" ")}`] : []), ...answers].join("\n");
}
const hint = (words) => (words.length ? `\nCHECK: ${words.slice(0, 12).join("; ")}` : "");
// stories: [{ title, text, published, hi, en }]
const INTRO = `${PROOF_RULES}\nReply with JSON only. An example (it is not a part of the question):\n\n${EXAMPLE}\n\nIts answer: ${JSON.stringify(ANSWER)}\n\n`;
export const proofText = (stories) =>
  `${INTRO}Now the real stories, ${stories.length} of them:\n\n` +
  stories.map((s, i) => `=== STORY ${i + 1}\nPublished: ${DAY.format(s.published)}\nARTICLE: ${plain(s.title)}. ${plain(s.text)}\n${ours(s.en, "en")}\n${ours(s.hi, "hi")}${hint(notFound(s))}`).join("\n\n");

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
// (words with a capital letter that are no names of their own: an English text about a Hindi article has them, too)
const TITLES = new Set(
  ("Chief Deputy Prime Vice Former Union State Minister President Governor Secretary Commissioner Collector Magistrate Justice Judge Speaker Mayor Chairman Director Officer Inspector Superintendent Doctor " +
    "Home Finance Health Education Agriculture Defence Railway External Affairs Lok Sabha Rajya Assembly Parliament High Supreme Court Police Station Central Government Party Leader Opposition District Block " +
    "North South East West New Old University College School Hospital Bank Board Commission Corporation Council Committee Department Ministry Scheme " +
    "January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday").split(" "),
);
const namesIn = (t) => (plain(t).match(/(?<![.!?।] |^)\p{Lu}[\p{L}'’-]{2,}/gu) || []).filter((w) => !TITLES.has(w));
const isDeva = (t) => /[\u0900-\u097f]/.test(t);
const near = (a, b) => Math.abs(a - b) <= 0.01 * Math.max(a, b); // ("7.45 million" for 74,49,957)
// The numbers of a text by what they are worth: { amounts: of "7.45 million", "60 से 70 लाख" and "₹5,000", small: the others,
// rest: the words without them, all: every number that can be meant ("15,000 और 25,000 करोड़": 15,000 crore or just 15,000) }
function worth(t) {
  const s = digits(t);
  let [rest, end] = ["", 0];
  const big = [];
  const list = amounts(s);
  for (const x of [...list].sort((p, q) => p.at - q.at || q.as.length - p.as.length)) {
    if (x.at < end) continue; // ("1 लाख 20 हजार": its two parts)
    rest += `${s.slice(end, x.at)} # `;
    end = x.at + x.as.length;
    big.push(x.v);
  }
  rest += s.slice(end);
  const small = numbersIn(rest);
  return { amounts: big, small, rest: letters(rest.replace(/[₹$€£]|\bRs\.?/g, " ")), all: [...list.map((x) => x.v), ...small] };
}
// "6 से 7 मिलियन साल" → "60 से 70 लाख साल", "900 मिलियन डॉलर" → "90 करोड़ डॉलर"
const INDIAN = { "मिलियन": 1e6, "बिलियन": 1e9, "ट्रिलियन": 1e12 };
const inIndianUnits = (t) =>
  digits(t).replace(/(?:(\d[\d,]*(?:\.\d+)?)(\s*(?:से|-|–)\s*))?(\d[\d,]*(?:\.\d+)?)\s*(मिलियन|बिलियन|ट्रिलियन)/g, (_, first, to = "", last, unit) => {
    const [a, b] = [first, last].map((n) => Number(String(n || "").replaceAll(",", "")) * INDIAN[unit]);
    const [size, word] = b >= 1e12 ? [1e12, "लाख करोड़"] : b >= 1e9 && unit === "बिलियन" ? [1e9, "अरब"] : b >= 1e7 ? [1e7, "करोड़"] : [1e5, "लाख"];
    const say = (v) => Number((v / size).toPrecision(6)).toLocaleString("en-IN", { maximumFractionDigits: 3 });
    return `${first ? say(a) + to : ""}${say(b)} ${word}`;
  });
// "former SDM" → "SDM" is right only when the article nowhere says that somebody is no longer in office
const FORMER = /(?<![\p{L}\p{M}])(?:former|ex|erstwhile|then|late|पूर्व|तत्कालीन|निवर्तमान|भूतपूर्व|रिटायर्ड|सेवानिवृत्त|retired)(?![\p{L}\p{M}])/iu;
const SMALL = new Set("a an the of in on at to for and or one some his her its their एक कुछ के का की को से ने में पर और वाले वाली वाला".split(" "));

// The numbers and the people of our text that the article doesn't have: the proofreader looks at them first
const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*|जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर";
const DATES = new RegExp(`\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTH})(?:,?\\s+\\d{4})?|(?:${MONTH})\\s+\\d{1,2}(?:,?\\s+\\d{4})?|\\b20\\d\\d\\b|\\d{1,2}:\\d{2}`, "g");
const PERSON = /(?<![\p{L}\p{M}])\p{Lu}[\p{L}.'’-]+(?: \p{Lu}[\p{L}.'’-]+){1,3}/gu;
const SAID_IN_WORDS = 12; // ("दो लोग", "three people": a small number often stands there in words)
const MONTHS = "January जनवरी|February फरवरी|March मार्च|April अप्रैल|May मई|June जून|July जुलाई|August अगस्त|September सितंबर|October अक्टूबर|November नवंबर|December दिसंबर".split("|").map((m) => m.split(" "));
const monthsIn = (t) => MONTHS.flatMap((names, i) => (names.some((m) => new RegExp(`(?<![\\p{L}\\p{M}])${m}(?![\\p{L}\\p{M}])`, "u").test(t)) ? [i] : []));
const PLACES = new Set([...Object.values(STATES).map((s) => s.en), ...Object.keys(config("countries.json").hi)]); // ("Uttar Pradesh": our text names the state for a reader far away)
export function notFound(s) {
  const source = `${s.title} ${s.text}`;
  const values = worth(source).all;
  const text = letters(source);
  const heard = new Set(text.split(" ").map(sound));
  const isThere = (w) => text.includes(letters(w)) || heard.has(sound(w));
  const found = [];
  for (const v of [s.en, s.hi]) {
    for (const t of [v.h, ...(v.p || []).map(([, x]) => x), ...v.q.filter((_, i) => i !== WHERE)].map((x) => digits(x).replace(DATES, " "))) {
      let rest = t;
      const list = amounts(t).filter((x) => !x.part);
      for (const x of list) {
        if (!list.some((y) => y.at === x.at && values.some((v) => near(y.v, v)))) found.push(x.as.trim());
        rest = rest.replace(x.as, " ");
      }
      for (const m of rest.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
        const n = Number(m[0].replaceAll(",", ""));
        if (n > SAID_IN_WORDS && !values.includes(n)) found.push(m[0]);
      }
      if (v === s.en) for (const name of (t.match(PERSON) || []).map((x) => x.replace(/^The |['’]s?$/g, ""))) if (!PLACES.has(name) && name.split(" ").every((w) => !TITLES.has(w) && w.length > 2 && !isThere(w))) found.push(name);
    }
  }
  return [...new Set(found)];
}

// Is the new office of a person the one that the article gives, in whichever language ("CM सम्राट चौधरी")? And not ours, too
function officeFits(from, to, source) {
  const [was, is, there] = [from, to, source].map(officesIn);
  const isSame = (a, b) => (a[0] === b[0] && Boolean(a[1] && b[1]) && (a[1].startsWith(b[1]) || b[1].startsWith(a[1]))); // ("Vishnu Deo" = "विष्णु देव")
  const isIn = (x) => x.who && there.some((y) => y.office === x.office && isSame(y.who.split(" "), x.who.split(" ")));
  return is.length > 0 && is.every(isIn) && !was.some(isIn);
}

const NOT = /(?:^| )(?:not|no|never|without|नहीं|न|ना|बिना)(?= |$)/;
const TITLE_HI = /मंत्री|^(?:सीएम|पीएम|डिप्टी|पूर्व|नेता)$/;
// Why a correction is not used, or "" when it may be. story: { title, text, published, … }, v: our text in its language
export function whyNot({ lang, ours: wrong, article, right, kind }, story, v) {
  const source = `${story.title} ${story.text}`;
  const [from, to] = [plain(wrong), plain(right)];
  const own = [v.h, ...(v.p || []).map(([, t]) => t), ...v.q].map(plain);
  const [said, now, there] = [from, to, source].map(worth);
  const inBrackets = /^\(.*\)$/.test(from);
  if (from.length < 2 || (!to && !inBrackets)) return "nothing to change";
  // "90 करोड़ डॉलर" → "900 मिलियन डॉलर", "Deputy CM" → "deputy CM"
  if (said.rest === now.rest && `${said.small}` === `${now.small}` && said.amounts.length === now.amounts.length && said.amounts.every((x, i) => near(x, now.amounts[i]))) return "nothing to change";
  if (!own.some((t) => t.includes(from))) return "these words are not in our text";
  // "Atrauli, Aligarh" → "Atrauli": the article names only the town, and our text helps a reader who doesn't know it
  if (kind === "place" && letters(from).includes(letters(to))) return "the same place, told less exactly";
  const text = letters(source);
  const heard = new Set(text.split(" ").map(sound));
  const isThere = (w) => text.includes(w) || heard.has(sound(w));
  // (the article's words are sometimes given in the other language: "25.24 lakh" for "25.24 लाख", "Chief Minister …" for "CM …")
  const quoted = worth(article);
  const byValue = kind === "number" && quoted.amounts.length + quoted.small.length > 0 && [...quoted.amounts, ...quoted.small].every((x) => there.all.some((y) => near(x, y)));
  const byOffice = kind === "office" && officeFits(from, to, source);
  if (kind === "invented" || !((article && text.includes(letters(article))) || byValue || byOffice)) {
    // An invented detail has no words of the article as its proof. It may go when nothing new comes in its place, and when the
    // article doesn't have what goes: "Sushila Verma, a 68-year-old woman" → "a woman"
    const words = (t) => letters(t).split(" ").filter((w) => w && !SMALL.has(w));
    const gone = words(from).filter((w) => !words(to).includes(w));
    const strange = gone.filter((w) => /\p{L}/u.test(w) && !isThere(w));
    const others = [...said.amounts, ...said.small].filter((n) => ![...now.all, ...there.all].some((x) => near(n, x)));
    const known = [...said.amounts, ...said.small].some((n) => !now.all.includes(n) && there.all.some((x) => near(n, x)));
    if (NOT.test(letters(from)) && !NOT.test(letters(to))) return "a \"not\" would go";
    if (kind !== "invented" || words(to).some((w) => !words(from).includes(w)) || known || !(strange.length || others.length)) return "the proof is not in the article";
  }
  // Another number than ours (not ours with a lost zero or another unit) can be the article's number for something else: "25.85
  // billion transactions in December" is not its "25.47 अरब", which it tells about October. So the proof must say what it counts
  const isShifted = said.all.some((x) => now.all.some((y) => Math.round(Math.log10(y / x)) && Math.abs(Math.log10(y / x) - Math.round(Math.log10(y / x))) < 0.06));
  // (whatever the answer calls the mistake: the same exchange can come as "who", "headline" or "other")
  const isOther = kind !== "day" && now.all.some((x) => !said.all.some((y) => near(x, y)));
  if ((kind === "number" || isOther) && !isShifted) {
    if (quoted.rest.split(" ").filter((w) => /[\p{L}\p{M}]{2}/u.test(w)).length < 2) return "the proof is only a number";
    const months = own.filter((t) => t.includes(from)).flatMap(monthsIn);
    if (months.length && !monthsIn(article).some((m) => months.includes(m))) return "the proof is about another time";
  }
  if (isDeva(to) !== (lang === "hi") && /\p{L}/u.test(to)) return "the wrong language";
  if (kind === "office") {
    if (FORMER.test(from) && !FORMER.test(to) && FORMER.test(source)) return "the article has a former office, too";
    if (officeFits(to, from, source)) return "the article gives this person our office";
    // ("Samrat Choudhary" → "CM Samrat Choudhary", and our text says "Bihar minister Samrat Choudhary")
    const named = (t) => officesIn(t).filter((x) => x.who);
    if (!officesIn(from).length && named(to).some((x) => own.flatMap(named).some((y) => y.who === x.who))) return "the name has an office already";
  }
  if (to.length > 2 * from.length + 40) return "too long";
  // one word that stands here for several ("minister" → "chief minister")
  const times = own.join("\n").toLowerCase().split(from.toLowerCase()).length - 1;
  if (times > 1 && !/[\s\d]/.test(from) && (kind === "office" || (!/^\p{Lu}/u.test(from) && ["who", "name"].includes(kind)))) return "it could mean several";
  // every new amount is worth as much as one of the article, or as one that we have already; the other numbers stand there
  const values = [...there.all, ...said.amounts];
  if (now.amounts.some((x) => !values.some((y) => near(x, y)))) return "an amount that is not in the article";
  const known = new Set([...numbersIn(source), ...numbersIn(from)]);
  // (or the date is the day that the article calls "on Tuesday")
  if (now.small.some((n) => !known.has(n)) && !(kind === "day" && isDayOf(to, article, story.published))) return "a number that is not in the article";
  // … and every new name, in the article's spelling or by its sound (an English text about a Hindi article). The first word is
  // one, too, when it is followed by another one: "Nitish Kumar"
  const isName = ["name", "who", "office", "place"].includes(kind);
  const strange = namesIn(isName && /^\p{Lu}[\p{L}.'’-]+ \p{Lu}/u.test(to) ? `x ${to}` : to).filter((w) => !isThere(letters(w)) && !letters(from).includes(letters(w)));
  // (Hindi has no capital letters: of the new words of a name one must stand there)
  const added = isName && lang === "hi" && isDeva(source) ? letters(to).split(" ").filter((w) => w.length > 2 && !letters(from).split(" ").includes(w) && !TITLE_HI.test(w)) : [];
  if (strange.length || (added.length && !added.some(isThere))) return `a name that is not in the article: ${(strange.length ? strange : added).join(", ")}`;
  return "";
}

// Hindi texts get Hindi units, and a bracket goes as a whole: "(₹72 करोड़ से ज्यादा)"
function ready(m, v) {
  const right = m.lang === "hi" ? inIndianUnits(m.right) : m.right;
  const bracket = `(${plain(m.ours)})`;
  return { ...m, right, ...(!plain(right) && [v.h, ...(v.p || []).map(([, t]) => t), ...v.q].some((t) => plain(t).includes(bracket)) ? { ours: bracket } : {}) };
}

// list: the answer's "texts". Returns for each story { fits, mistakes: [{ lang, ours, article, right, kind, why }] }, or null (no
// answer about it)
export const readProof = (list, stories) =>
  stories.map((s, i) => {
    const a = list.find((x) => Number(x?.n) === i + 1);
    if (!a) return null;
    const mistakes = (Array.isArray(a.mistakes) ? a.mistakes : []).filter((m) => m && LANGS[m.lang]).map((m) => ready(m, s[m.lang])).map((m) => ({ ...m, why: whyNot(m, s, s[m.lang]) }));
    // ("12 people" → "5 people" and "5 people" → "12 people", one after the other: both would be 12)
    const used = mistakes.filter((m) => !m.why);
    const isIn = (x, t) => plain(t).includes(plain(x.ours));
    for (const m of used.filter((m) => used.some((x) => x !== m && x.lang === m.lang && isIn(x, m.right) && !isIn(x, m.ours)))) m.why = "another correction changes these words, too";
    return { fits: a.fits !== false, mistakes };
  });

// Puts the right words into a text { hi, en }. Returns the changes: [["Deputy Chief Minister", "Chief Minister"], …]
const tidy = (before, t) => {
  if (t === before) return t;
  const s = t.replace(/ {2,}/g, " ").replace(/ (?=[.,;।])/g, "").trim();
  return /^\**\p{Lu}/u.test(before) ? s.replace(/^\**\p{Ll}/u, (c) => c.toUpperCase()) : s; // (a sentence still begins with a capital letter)
};
export const correct = (a, mistakes) =>
  mistakes.filter((m) => !m.why).flatMap((m) => {
    const v = a[m.lang];
    const [change, old] = [[plain(m.ours), plain(m.right)], structuredClone(v)];
    if (!putWords(v, [change])) return [];
    v.h = tidy(old.h, v.h);
    v.q = v.q.map((t, i) => tidy(old.q[i], t));
    if (v.p) v.p = v.p.map((part, i) => part.map((t, j) => tidy(old.p[i][j], t)));
    return [change];
  });
