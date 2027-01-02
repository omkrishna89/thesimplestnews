// The answers to the 15 questions as the website shows them.
//
// "Where?" is always the complete location, built here from the place details Gemini gives with every story
// (and the news feed's own state and district), so it is the same for every story, old or new, in Hindi and English:
//
//   [exact spot,] place (tehsil X, district Y), state, country
//   Sadar Hospital, Supaul (tehsil Supaul, district Supaul), Bihar, India
//   जैदपुर (तहसील नवाबगंज, ज़िला बाराबंकी), उत्तर प्रदेश, भारत
//
// A part that is not known is left out — nothing is guessed. News from outside India has no tehsils and districts:
// "Temple Hills, Maryland, United States". When Gemini's own answer is about several places, or about a wider area
// than one town ("Bihar", "Worldwide"), its words stay and only the missing country is added: "Bihar and Jharkhand, India".
import { foldText } from "../../src/assets/js/search.js";
import { STATES, districtName, isElsewhere, shownPlace } from "./places.mjs";

// In the order the database keeps them: the first 9 have been there from the start, so a story written before the other
// 6 were added has only those 9. The website shows them in its own order (Q_ORDER in src/assets/js/ui.js).
export const QUESTIONS = ["what", "who", "whom", "whose", "where", "when", "why", "which", "how", "how_many", "how_much", "how_long", "how_often", "how_far", "how_old"];
export const WHERE = QUESTIONS.indexOf("where");
export const WHEN = QUESTIONS.indexOf("when");
export const NOT_SAID = { en: "Not mentioned", hi: "जानकारी नहीं" };

const LABEL = { en: { tehsil: "tehsil", district: "district" }, hi: { tehsil: "तहसील", district: "ज़िला" } };
const INDIA = { en: "India", hi: "भारत" };

// "Not mentioned" in either language (Gemini sometimes writes the English words inside its Hindi answers,
// and sometimes writes them where a place's name should be)
const NOT_RE = /^(?:not (?:mentioned|specified|stated|given|available|known|applicable|disclosed|clear|reported|provided)(?: in the (?:story|text|article|news))?|no (?:information|details?)(?: (?:given|available))?|information (?:is )?not available|n\/?a|none|unknown|unclear|[-–—]+|(?:कोई |कुछ |इसकी )?जानका?री (?:उपलब्ध )?नहीं(?: है| दी गई(?: है)?| मिली)?|(?:ज्ञात |पता |स्पष्ट |लागू |उपलब्ध )?नहीं(?: है)?|अज्ञात|उल्लेख नहीं(?: है| किया गया(?: है)?)?|(?:बताया नहीं|नहीं बताया) गया(?: है)?)[.।!]*$/i;
export const isNotSaid = (answer) => !String(answer ?? "").trim() || NOT_RE.test(String(answer).trim());
export const fixNotSaid = (answers, lang) => answers.map((a) => (isNotSaid(a) ? NOT_SAID[lang] : a));

// "When?" always names the date: "On Thursday" -> "On Thursday, 24 December", counted from the day the story came out
// (published, ms). The AI mostly does it itself; this adds the date it left out, and takes away the year of the story and a
// weekday that doesn't belong to its date.
export const MONTHS = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  hi: ["जनवरी", "फरवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"],
};
export const WEEKDAYS = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  hi: ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"],
};
// "Friday, 25 December" inside a Hindi text -> "शुक्रवार, 25 दिसंबर"; "24 Dec 2026" -> "24 दिसंबर 2026"
const EN_MONTH = "Jan(?:uary|\\.)?|Feb(?:ruary|\\.)?|Mar(?:ch|\\.)?|Apr(?:il|\\.)?|May|June?|July?|Aug(?:ust|\\.)?|Sep(?:tember|t\\.?|\\.)?|Oct(?:ober|\\.)?|Nov(?:ember|\\.)?|Dec(?:ember|\\.)?";
export function hindiDates(s) {
  const month = (m) => MONTHS.hi[MONTHS.en.findIndex((x) => x.slice(0, 3).toLowerCase() === m.slice(0, 3).toLowerCase())];
  return String(s)
    .replace(new RegExp(`^(${EN_MONTH})$`), (m) => month(m))
    .replace(new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)? (${EN_MONTH})(?![A-Za-z])`, "gi"), (_, d, m) => `${d} ${month(m)}`) // (not "75,000 Jan Dhan accounts")
    .replace(new RegExp(`\\b(${EN_MONTH}) (\\d{1,2})(?:st|nd|rd|th)?( ?[-–] ?\\d{1,2})?(?!\\d)`, "gi"), (_, m, d, to = "") => `${d}${to} ${month(m)}`)
    .replace(new RegExp(`\\b(${EN_MONTH})(?=,? \\d{4}(?!\\d))`, "gi"), (m) => month(m))
    .replace(/\b(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day\b/g, (d) => WEEKDAYS.hi[WEEKDAYS.en.indexOf(d)]);
}
// … and "23 दिसंबर 2026" inside an English one -> "23 December 2026"
export function englishDates(s) {
  let t = String(s);
  for (const names of [MONTHS, WEEKDAYS]) names.hi.forEach((n, i) => (t = t.replace(new RegExp(`(?<![\\u0900-\\u097f])${n}(?![\\u0900-\\u097f])`, "g"), names.en[i])));
  return t;
}
const MONTH_RE = /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b|(?:जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)(?![\u0900-\u0963\u0966-\u097f])/; // ("22 दिसंबर।" is one, too)
const DAY_RE = /\b(?:sun|mon|tues|wednes|thurs|fri|satur)day\b|रविवार|इतवार|सोमवार|मंगलवार|बुधवार|गुरुवार|गुरूवार|बृहस्पतिवार|वीरवार|शुक्रवार|शनिवार/i;
const DAY_ALIAS = { इतवार: 0, गुरूवार: 4, बृहस्पतिवार: 4, वीरवार: 4 };
const REPEATS = /\b(?:every|each)\b|\b(?:sun|mon|tues|wednes|thurs|fri|satur)days\b|हर |प्रत्येक/i;
const AHEAD = /\b(?:will|to be|next|coming|upcoming|by|until|till|from)\b|अगले|आगामी|आने वाले|तक(?=\s|$)|(?:ेगा|ेगी|ेंगे|ेंगी|होगा|होगी|होंगे)(?=[\s।,.]|$)/i;
const DAY_MS = 86400e3;
const istDate = (ms) => new Date(ms + 5.5 * 3600e3); // read with getUTC…
const dayName = (d, lang) => `${WEEKDAYS[lang][d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]}`;
const weekdayNo = (w) => DAY_ALIAS[w] ?? Math.max(WEEKDAYS.en.findIndex((x) => x.toLowerCase() === w.toLowerCase()), WEEKDAYS.hi.indexOf(w));
// "Dec", "दिसम्बर", "फ़रवरी" -> 11, 11, 1: the first letters of a month are its own in both languages
function monthNo(m) {
  const start = m.normalize("NFD").replace("\u093c", "").toLowerCase().slice(0, /[a-z]/i.test(m) ? 3 : 2);
  return [...MONTHS.en, ...MONTHS.hi].findIndex((x) => x.toLowerCase().startsWith(start)) % 12;
}
// A written date: "31 December", "29 and 30 December 2026", "Dec 6, 1992", "19-20 दिसंबर 2026"
const TO = "(?: ?[-–] ?| to | and | or | से | और | या )";
const MONTH = `(?:${MONTH_RE.source})`;
const DATE = `(?<!\\d)(?:\\d{1,2}(?:${TO}\\d{1,2})? ${MONTH}|${MONTH} \\d{1,2}(?:${TO}\\d{1,2})?(?!\\d))(?:,? (?:19|20)\\d\\d)?`;
const noYear = (date) => date.replace(/,? \d{4}$/, "");
// Its first and its last day, to be read with getUTC… Without a year it is the day that is nearest to the one on which the
// story came out: "1 January" in a story of 31 December is tomorrow
function daysOf(date, published) {
  const [year] = /\d{4}$/.exec(date) || [];
  const days = noYear(date).match(/\d{1,2}/g);
  const month = monthNo(new RegExp(MONTH, "i").exec(date)[0]);
  const thisYear = istDate(published).getUTCFullYear();
  const away = (y) => Math.abs(Date.UTC(y, month, days[0]) - published);
  const y = year || [thisYear, thisYear - 1, thisYear + 1].sort((a, b) => away(a) - away(b))[0];
  return [days[0], days.at(-1)].map((d) => new Date(Date.UTC(y, month, d)));
}
// "Wednesday, 31 December" -> "31 December" when that day was a Thursday. The AI knows last year's calendar best: 55 of 3,006
// dates in "When?" had the weekday of the year before. But when the article names only this weekday and no date (own: its words
// for the day), the date is the AI's own sum, and the day is counted again: the last one of that name or one of the next two,
// whichever is nearest to the AI's date ("Friday, 2 January" -> "Friday, 1 January"). The weekday of a day far away can be that of
// another year: "Monday, 2 March" in a story of December. Of a span one end is enough ("Monday, 21-22 December").
// The forms that occur: "Friday (19 December 2026)", "Thursday night, 24 December", "Saturday and Sunday, 26-27 December",
// "20 December 2026 (Saturday)" and, as a whole answer, "30 दिसंबर, बुधवार को". When only the year is last year's, the year
// goes: "Thursday, 31 December 2025" in a story of 31 December 2026
const SOME_DAYS = `(?:${DAY_RE.source})(?:${TO}(?:${DAY_RE.source}))?`;
const DAY_PART = "(?: late)? (?:morning|afternoon|evening|night)|(?: की)?(?: देर)? (?:सुबह|दोपहर|शाम|रात)";
const DAY_AND_DATE = new RegExp(`${SOME_DAYS}(${DAY_PART})?(?:,? ${DATE}| \\(${DATE}\\))|${DATE}(?:, ${SOME_DAYS}(?=(?: को)?[.।]?$)| \\(${SOME_DAYS}\\))`, "gi");
const FAR_AWAY = 60 * DAY_MS;
const weekdaysIn = (s) => [...new Set((String(s ?? "").match(new RegExp(DAY_RE, "gi")) || []).map(weekdayNo))];
const onlyRightDays = (s, published, own = "") => s.replace(DAY_AND_DATE, (all, part = "") => {
  const date = new RegExp(DATE, "i").exec(all)[0];
  const names = all.match(new RegExp(DAY_RE, "gi"));
  const said = names.map(weekdayNo);
  const fits = (d) => {
    const [first, last] = daysOf(d, published).map((day) => day.getUTCDay());
    return said[0] === first || said.at(-1) === last;
  };
  if (fits(date)) return all;
  const plain = noYear(date);
  if (fits(plain)) return all.replace(date, plain);
  const [sum] = daysOf(plain, published);
  if (plain === date && Math.abs(sum - published) > FAR_AWAY && [-1, 1].some((n) => fits(`${date} ${sum.getUTCFullYear() + n}`))) return all;
  if (said.length === 1 && weekdaysIn(own).join() === `${said[0]}` && !new RegExp(DATE, "i").test(own)) {
    const back = (istDate(published).getUTCDay() - said[0] + 7) % 7;
    const [day] = [0, 7, 14].map((n) => istDate(published + (n - back) * DAY_MS)).sort((a, b) => Math.abs(a - sum) - Math.abs(b - sum));
    return dayName(day, /[a-z]/i.test(names[0]) ? "en" : "hi").replace(",", `${part},`);
  }
  return `${date}${part}`;
});
// Is a date in these words the day that the article calls "on Tuesday"? (29 December, when it came out on Thursday the 31st)
export function isDayOf(words, own, published) {
  const [day, another] = weekdaysIn(own);
  const dates = words.match(new RegExp(DATE, "gi")) || [];
  return day >= 0 && another === undefined && published > 0 && dates.length > 0 && dates.every((d) => daysOf(d, published).every((x) => x.getUTCDay() === day && Math.abs(x - istDate(published)) < 7 * DAY_MS));
}
// "3 January to 4" (made from "January 3 to 4") -> "3 to 4 January"; "29 December and 30, 2026" -> "29 and 30 December 2026".
// Not "28 December to 30 December"
const CUT_SPAN = new RegExp(`(\\d{1,2}) (${MONTHS.en.join("|")})(${TO})(\\d{1,2})(?:,(?= 20\\d\\d)|(?=\\.?$| \\())`, "g");
const wholeSpans = (s) => s.replace(CUT_SPAN, (all, first, month, to, last) => (Number(first) < Number(last) ? `${first}${to}${last} ${month}` : all));
// ("Today, Saturday" had become "Saturday, 2 January, Saturday")
const rightDate = (s, published, own) => (isNotSaid(s) || !(published > 0) ? s : onlyRightDays(wholeSpans(s).replace(/^(\p{L}+), (.+), \1$/u, "$1, $2"), published, own));

// what: the answer to "What?"; own: the article's own words for the day
export function withDate(answer, lang, published, what = "", own = "") {
  let s = String(answer ?? "");
  if (isNotSaid(s) || !(published > 0)) return s;
  const out = istDate(published);
  const year = out.getUTCFullYear();
  // "December 24" -> "24 December"
  s = s.replace(new RegExp(`\\b(${MONTHS.en.join("|")}) (\\d{1,2})(?:st|nd|rd|th)?(?!\\d)`, "gi"), "$2 $1");
  s = rightDate(s, published, own);
  // "24 December 2026" -> "24 December", but "27 January 2026" in December 2026 keeps its year: without it, it would be the next one
  s = s.replace(new RegExp(`(\\d{1,2} (?:${[...MONTHS.en, ...MONTHS.hi].join("|")})),? ${year}(?!\\d)`, "gi"), (all, date) => (daysOf(date, published)[0].getUTCFullYear() === year ? date : all));
  if (MONTH_RE.test(s) || REPEATS.test(s)) return s;
  s = s.replace(/^today(?=\W|$)|^आज(?=\s|$)/i, () => dayName(out, lang));
  if (MONTH_RE.test(s)) return s;
  const said = DAY_RE.exec(s)?.[0];
  if (!said) return s;
  const back = (out.getUTCDay() - weekdayNo(said) + 7) % 7;
  // the day the story came out or the day before: surely that one. Earlier in the week: only when nothing points ahead
  if (back > 1 && AHEAD.test(`${s} ${what}`)) return s;
  const dated = dayName(istDate(published - back * DAY_MS), lang);
  const [weekday, date] = dated.split(", ");
  // "Late Wednesday night" -> "Late Wednesday night, 23 December"
  return s.replace(new RegExp(`${said}( (?:morning|afternoon|evening|night)\\b)?`), (_, part) => (part ? `${weekday}${part}, ${date}` : dated));
}

// "When?" is empty, but our own headlines name the day of the news: "दिल्ली में 10 जनवरी से जनगणना" -> "From Sunday, 10 January".
// heads: the two headlines { hi, en }. Gives back both answers, or null when it isn't sure. It is, when the headlines name one
// single day and say what it is: को, से or तक behind it (not "31 दिसंबर से पहले", "निषाद पार्टी ने 31 दिसंबर की लखनऊ रैली टाली");
// when the Hindi headline names no day, "on", "from", "by" or "until" before it. Not a day that is over ("Aadhaar free email
// update deadline extended to Dec 31" on 1 January), no day behind a comma, which belonged to a second matter in 6 of 9 stories
// ("आरा में राजद जिलाध्यक्ष का स्वागत, 10 जनवरी को सम्मेलन"), and nothing that is only claimed or put off ("NCP (SP) to join NDA
// on January 5, claims Congress leader"). Nor prices, markets and the weather: there the day in "When?" decides which reports
// tell the same news (isDaily in same.mjs). Right in all 69 stories it fills.
// coming: both headlines say that something happens "on" or "from" a day that was still to come when the story came out
const DATES = new RegExp(DATE, "g");
const NOT_SURE = /rumou?r|claim|postpone/i;
const DAILY = /\b(?:prices?|rates?|gold|silver|bullion|petrol|diesel|crude|oil|lpg|sensex|nifty|markets?|mandi|shares|stocks|rupee|bitcoin|vegetables?|onions?|tomato(?:es)?|wheat|jute|weather|cold ?waves?|fog|rains?|rainfall|snowfall|temperatures?|heat ?waves?|aqi|air quality|horoscope)\b/i;
// A day of the past: "2 मार्च को हुई ठगी की FIR 9 महीने बाद", "Bridge closed since April 1 opens". Without a year it would be next year's
const OVER = { hi: /¤ (?:को|से|तक) (?:[^\s,]+ ){0,2}?(?:हुआ|हुई|हुए|था|थी|थे|गया|गई|गए|लापता)(?=[\s,]|$)/, en: /\bsince ¤/i };
const KINDS_OF_DAY = { को: "on", से: "from", तक: "until" };
const AROUND_DAY = { on: ["", ""], from: ["From ", " से"], until: ["Until ", " तक"], by: ["By ", " तक"] };
export function headlineDay(heads, published) {
  const both = [heads.hi, heads.en].map((h) => String(h ?? ""));
  const dates = both.flatMap((h) => h.match(DATES) || []);
  const days = published > 0 ? dates.flatMap((d) => daysOf(d, published)) : [];
  const [hi, en] = both.map((h) => h.replace(DATES, "¤")); // (the day's place in the headline)
  if (new Set(days.map(Number)).size !== 1 || Number(days[0]) + DAY_MS <= Number(istDate(published)) || /,(?!\d).*¤/.test(`${hi}\n${en}`) || NOT_SURE.test(en) || DAILY.test(en)) return null;
  if (days[0] > istDate(published) && (OVER.hi.test(hi) || OVER.en.test(en))) return null;
  const word = hi.includes("¤") ? /¤ (को|से|तक)(?=$|[ ,])(?! पहले)/.exec(hi)?.[1] : /\b(on|from|by|until) ¤/i.exec(en)?.[1].toLowerCase();
  if (!word) return null;
  const kind = KINDS_OF_DAY[word] || word;
  const [before, after] = AROUND_DAY[kind === "until" && /\bby ¤/i.test(en) ? "by" : kind];
  const year = dates.some((d) => d !== noYear(d)) && days[0].getUTCFullYear();
  const name = (lang) => dayName(days[0], lang) + (year && year !== istDate(published).getUTCFullYear() ? ` ${year}` : "");
  const coming = (kind === "on" || kind === "from") && [hi, en].every((h) => h.includes("¤")) && days[0] > istDate(published);
  return { hi: name("hi") + after, en: before + name("en"), coming };
}
// The answer is one date and nothing else, and not one that was still to come: the day on which something was announced
const ONE_DATE = new RegExp(`^(?:(?:announced )?on )?(?:(?:${DAY_RE.source}),? )?(${DATE})(?: को)?[.।]?$`, "i");
const isPast = (answer, published) => {
  const [, date] = ONE_DATE.exec(answer) || [];
  return !!date && daysOf(date, published).every((d) => d <= istDate(published));
};

// ---------- Does an answer answer its question? ----------
// Now and then the AI writes something of another kind than the question asks for: "How far? 45 HP", "How many? ₹10,000",
// "How often? Two days". The kind of the words shows it. Both languages say the same, so an answer goes only when it fails in
// both: one sign of the right kind is enough ("Several major firms | प्रमुख कंपनियां"), and when in doubt, it stays. Of 16,609
// saved answers to the five questions below 290 don't fit; all of these were read.
const bare = (s) => String(s).normalize("NFD").replace(/\u093c/g, "").trim(); // (the dots below Hindi letters are left out at will: हज़ार = हजार)
const word = (list) => `(?<![\\p{L}\\p{M}])(?:${list})(?![\\p{L}\\p{M}])`; // whole words of either language
const any = (...parts) => new RegExp(parts.join("|"), "iu");
const each = (...parts) => new RegExp(parts.join("|"), "giu");

// Amounts in digits and words ("1.5 lakh", "डेढ़ लाख", "Dozens of villages", "कई लोग"), sums of money ("Thousands of crores worth
// of projects"), lengths of time ("Two-day visit", "18 से 60 साल", "aged 5 to 17"), ordinals ("216th", "44वीं") and measures
const DIGIT = "[\\d०-९]";
const SCALE = "(?:hundred|thousand|lakh|crore|million|billion|trillion)s?|(?:सौ|सैकड|हजार|लाख|करोड|अरब|खरब|मिलियन|बिलियन)(?:ों|ो|ा)?";
const AMOUNT =
  `${SCALE}|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|` +
  "(?:ten|dozen|score|pair|group|crowd|number)s?|half|both|dual|twin|double|triple|couple|once|twice|single|several|many|multiple|various|numerous|countless|few|some|all|every|each|entire|whole|total|no|none|zero|most|majority|" +
  "एक|दो|दोनों|(?:तीन|चार|पांच|पाँच|दर्जन)(?:ों|भर)?|छह|छः|छे|सात|आठ|नौ|दस|ग्यारह|बारह|तेरह|चौदह|पंद्रह|पन्द्रह|सोलह|सत्रह|अठारह|उन्नीस|बीस|पच्चीस|तीस|चालीस|पचास|साठ|सत्तर|अस्सी|नब्बे|सवा|डेढ|ढाई|पौने|साढे|आध[ाीे]|\\p{L}*गुन[ाीे]|" +
  "कई|अनेक|अनगिनत|कुछ|सभी|सब|सार[ाीे]|समस्त|तमाम|विभिन्न|अलग-अलग|हर|प्रत्येक|पूर[ाीे]|बहुत|ज्यादा|ज्यादातर|अधिक|अधिकांश|कम|भारी|काफी|भीड|जत्थ[ाे]|समूह|टोली|जोड[ाीे]|संख्या|कुल|अकेल[ाीे]|एकमात्र|कोई|शून्य|जीरो|ड्यु?अल";
const SUM = `(?:${DIGIT}(?:[\\d०-९,.]*${DIGIT})?|${word(AMOUNT)})(?:(?: of)?[ -]?(?:${SCALE})(?![\\p{L}\\p{M}]))*`;
const MORE = "(?: से (?:ज्यादा|अधिक|कम))?"; // "9,500 किलोमीटर से ज्यादा"
const COIN = "rupees?|rs|dollars?|euros?|pounds?|yuan|yen|paise|cents|worth|रुपय(?:े|ा|ों)|रुपए|रूपये|रु|डॉलर|यूरो|पाउंड|युआन|येन|पैस(?:े|ा|ों)";
const MONEY = `(?:[₹$€£] ?|(?<![\\p{L}\\p{M}])(?:rs|inr|usd)\\.? ?)${SUM}|${SUM}[ -]?(?:${COIN})(?![\\p{L}\\p{M}])`;
const SPAN =
  "seconds|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|quarters(?! of)|years?|yrs?|decades?|" +
  "सेकंड|सेकेंड|मिनट|घंट(?:े|ा|ों)|दिन(?:ों)?|दिवसीय|दिवस|हफ्त(?:े|ा|ों)|सप्ताह(?:ों)?|मही?न(?:े|ा|ों)|माह|साल(?:ों)?|वर्ष(?:ों)?|वर्षीय|बरस|दशक(?:ों)?|तिमाही|तिमाहि(?:यां|यों)";
const LENGTH = `${SUM}(?:${TO}${SUM})?${MORE}[ -]?(?:${SPAN})(?![\\p{L}\\p{M}])|${word("aged?")} ${SUM}(?:${TO}${SUM})?`;
const NTH = `${DIGIT}+(?:(?:st|nd|rd|th)| ?(?:वां|वीं|वें|वाँ|वा))(?![\\p{L}\\p{M}])`;
const MEASURE =
  "kms?|kilomet(?:re|er)s?|met(?:re|er)s?|miles?|feet|kgs?|kilos?|kilograms?|grams?|tonnes?|tons?|quintals?|litres?|liters?|acres?|hectares?|bighas?|[mgk]w|units?|gb|" +
  "किमी|किलोमीटर|मीटर|मील|फीट|फुट|किलो|किलोग्राम|ग्राम|टन|क्विंटल|कुंतल|लीटर|एकड|हेक्टेयर|बीघा|मेगावाट|यूनिट";
const [HAS_DIGIT, HAS_AMOUNT, HAS_LENGTH] = [any(DIGIT), any(DIGIT, word(AMOUNT)), any(LENGTH)];

// "How many?" counts people or things. Not "₹10,000", "Two-day visit", "1 January deadline", "216th meeting" or "Extra troops"
const NO_COUNT = each(MONEY, LENGTH, NTH);
const noCount = (s) => !HAS_AMOUNT.test(s.replace(DATES, " ").replace(NO_COUNT, " "));

// "How much?" is a price, a sum, a share or a quantity. Not "Won by 92 votes", "15 tractors" (votes and seats are always counted,
// other things when every number belongs to one), and not "First installment" or "Earrings and mangalsutra"
const PRICE =
  `${COIN}|${MEASURE}|per|percent|percentage|points?|times|share|portion|part|\\p{L}*(?:doubled|tripled|fold)|halved|more(?! than)|less(?! than)|much|large|huge|high|higher|highest|low|lower|lowest|rise|equal|free|prices?|costs?|cheap(?:er)?|expensive|fees?|\\p{L}*fares?|charges?|` +
  "प्रति|प्रतिशत|फीसदी|अंक(?:ों)?|हिस्स(?:े|ा|ों)|बढ\\p{L}*|घट\\p{L}*|बराबर|मात्रा|मुफ्त|फ्री|निःशुल्क|कीमत(?:ों|ें)?|दाम(?:ों)?|मूल्य|लागत|सस्त[ाीे]|महंग[ाीे]|शुल्क|फीस|किराय?[ाेए]|चार्ज";
const THING =
  "people|persons?|women|men|members|farmers|students|employees|workers|beneficiaries|families|applications?|forms?|complaints?|cars?|vehicles?|tractors?|(?:mobile )?phones?|mobiles?|sim cards?|pistols?|cartridges?|houses?|homes?|" +
  "लोग(?:ों)?|आबादी|महिला(?:एं|ओं)?|पुरुष(?:ों)?|सदस्य(?:ों)?|किसान(?:ों)?|छात्र(?:ों)?|कर्मचारी|कर्मचारियों|लाभार्थी|लाभार्थियों|परिवार(?:ों)?|आवेदन(?:ों)?|फॉर्म|शिकायत(?:ें|ों)?|कार(?:ें|ों)|गाडियां|गाडियों|वाहन(?:ों)?|ट्रैक्टर|मोबाइल(?: फोन)?|फोन|सिम(?: कार्ड)?|पिस्तौल|कारतूस|घर(?:ों)?|मकान(?:ों)?";
const HAS_PRICE = any("[₹$€£%]", word(PRICE));
const VOTES = any(word("votes?|voters?|ayes|seats?|वोट(?:ों|र|रों)?|मत(?:ों)?|मतदाता(?:ओं)?|सीट(?:ें|ों)?"));
const COUNTED = each(`(?:${SUM}(?: [^\\s\\d]+)? (?:and|और) )?${SUM}${MORE}(?: [^\\s\\d]+){0,2}? ${word(THING)}`, word("(?:19|20)\\d\\d")); // "1,810 domestic and 1,020 farm applications"
const [THINGS, NUMBERS, NTHS] = [any(word(THING)), any(DIGIT, word(SCALE)), each(NTH)];
const onlyCount = (s) => VOTES.test(s) || (THINGS.test(s) && !NUMBERS.test(s.replace(COUNTED, " ")));
const noPrice = (s) => !HAS_PRICE.test(s) && (onlyCount(s) || !HAS_AMOUNT.test(s.replace(NTHS, " ")));

// "How long?" is a length of time or a last date. Not "594 km", "First installment" or "₹1,500 every month" (that is how often);
// "a 100-year-old bridge" is an age, "3 years in jail in a 10-year-old case" is both
const TIME =
  `${SPAN}|${MONTH}|${DAY_RE.source}|(?:19|20)\\d\\d|fy ?\\d+|nights?|mornings?|evenings?|noon|midnight|weekends?|daily|weekly|monthly|quarterly|overnight|tomorrow|now|since|until|till|by|from|before|after|during|within|over the|ago|` +
  "long-term|short-term|permanent(?:ly)?|temporar(?:y|ily)|indefinite(?:ly)?|immediate(?:ly)?|ongoing|continu\\p{L}*|life(?:time|long)?|forever|always|season|" +
  "(?:साल|दिन|सप्ताह|उम्र)भर|रात(?:ों)?|सुबह|शाम|दोपहर|तक|पहले|बाद|दौरान|अब|अभी|आज|कल|हमेशा|स्थायी|अस्थायी|अनिश्चित(?:काल|कालीन)?|आजीवन|जारी|लगातार|तुरंत|जल्द|छमाही|मासिक|समय|अवधि|मौसम|सीजन|सदी|सदियों";
const NO_TIME = any("%", MONEY, word(`percent|प्रतिशत|फीसदी|install?ments?|किस्त(?:ें|ों)?|${MEASURE}`));
const REGULARLY = each(`${word("every|each|per|हर|प्रति|प्रत्येक")} (?:${SUM} )?(?:${SPAN})(?![\\p{L}\\p{M}])`);
const AGE = `${word("years?[- ]old")}|(?:साल|वर्ष|बरस) (?:की |से (?:ज्यादा|अधिक) )?(?:पुरान|उम्र)`;
const [HAS_TIME, HAS_AGE, AGES] = [any(word(TIME)), any(AGE), each(AGE)];
const onlyAge = (s) => HAS_AGE.test(s) && !HAS_LENGTH.test(s.replace(AGES, " "));
const noTime = (s) => onlyAge(s) || (NO_TIME.test(s) && !HAS_TIME.test(s.replace(REGULARLY, " ")));

// "How often?" asks for something that repeats. Not "Two days", "This week", "In 2027" or "Starting 28 December": a time, no word
// for a repetition, and nothing else that is counted ("Two major updates in two days" stays)
const AGAIN =
  "every(?:day)?|each|an? (?:hour|day|week|month|year)|daily|weekly|monthly|yearly|annual(?:ly)?|hourly|quarterly|once|twice|thrice|times?|often|regular(?:ly)?|frequent(?:ly)?|continu\\p{L}*|consistently|periodically|repeated(?:ly)?|always|again|constant(?:ly)?|consecutive|straight|row|first|second|third|last|next|past|previous|per|after|throughout|all|whole|ongoing|daylong|(?:sun|mon|tues|wednes|thurs|fri|satur)days|" +
  "हर|रोज|रोजाना|प्रति|प्रत्येक|बार|बार-बार|दैनिक|सालाना|वार्षिक|मासिक|साप्ताहिक|नियमित|लगातार|निरंतर|अक्सर|कभी|कभी-कभी|दोबारा|फिर|पहल[ाीे]|दूसर[ाीे]|तीसर[ाीे]|आखिरी|अंतिम|अगल[ाीे]|पिछल[ाीे]|दफा|भर|पूर[ाीे]|भी|बाद|अंतराल|(?:दिन|हफ्ते|सप्ताह|महीने|साल) में";
const HAS_AGAIN = any(word(AGAIN), "(?:24|365)[ -]?(?:hours?|days?|घंटे|दिन)");
const MOMENTS = each(LENGTH, word("today|tomorrow|recently|this (?:week|month|year)|indefinite(?:ly)?|(?:19|20)\\d\\d(?:-\\d\\d)?|आज|कल|हाल ही में|इस (?:हफ्ते|सप्ताह|महीने|माह|साल|वर्ष)|अनिश्चित(?:काल|कालीन)"));
function noRepetition(s) {
  const rest = s.replace(DATES, " ").replace(MOMENTS, " ");
  return rest !== s && !HAS_AMOUNT.test(rest) && !HAS_AGAIN.test(s);
}

// "How far?" is a distance, or how much of a job is done ("70 percent", "1.59 lakh verifications done"). Not "45 HP" or "16 acres of
// land". An answer without a number stays: it is a way or a place ("From Jhansi to Lalitpur")
const FAR =
  "kms?|kilomet(?:re|er)s?|m|met(?:re|er)s?|miles?|feet|foot|ft|inch(?:es)?|cm|mm|yards?|nautical|light.years?|percent|half|halfway|thirds?|quarters?|stages?|phases?|rounds?|ready|done|pending|target|out of|behind|ahead|near|nearing|from|spread|travel|journey|trip|\\p{L}{3,}ed|sown|built|laid|" +
  "किमी|कि\\.? ?मी\\.?|किलोमीटर|मीटर|मील|फीट|फुट|इंच|सेमी|सेंटीमीटर|गज|नॉटिकल|समुद्री|प्रकाश.वर्ष|प्रतिशत|फीसदी|आध[ाीे]|तिहाई|चौथाई|चरण(?:ों)?|दौर|में से|पूर[ाीे]|तैयार|संपन्न|बाकी|लक्ष्य|पीछे|आगे|दूर|दूरी|के करीब|के पास|फैल[ाीे]|सफर|यात्रा";
const HAS_FAR = any("%", word(FAR));
const noDistance = (s) => HAS_DIGIT.test(s) && !HAS_FAR.test(s);

const MISFIT = { how_many: noCount, how_much: noPrice, how_long: noTime, how_often: noRepetition, how_far: noDistance };
// Does the answer to question i not fit, in every language that has one? (A bare "0" is no answer to any question)
export function misfits(i, hi, en) {
  const said = [hi, en].filter((x) => !isNotSaid(x)).map(bare);
  return said.length > 0 && said.every((x) => /^[0०]$/.test(x) || !!MISFIT[QUESTIONS[i]]?.(x));
}

// Puts the answers of one text right, those of both languages together, because both must say the same.
// a: { hi: { h, q }, en: { h, q } }, one of them may be missing; published: when it came out (ms); own: the newspaper's words
const [HOW_LONG, HOW_OLD] = [QUESTIONS.indexOf("how_long"), QUESTIONS.indexOf("how_old")];
export function rightAnswers(a, published, own) {
  const sides = [a.hi, a.en].filter(Boolean);
  const said = (i) => sides.some(({ q }) => !isNotSaid(q[i]));
  const fails = (i) => misfits(i, a.hi?.q[i], a.en?.q[i]);
  const put = (i, answers) => ["hi", "en"].forEach((l) => a[l] && (a[l].q[i] = answers[l]));
  for (const { q } of sides) q[WHEN] = rightDate(q[WHEN], published, own);
  // (an age belongs under "How old?", not "How long?")
  if (fails(HOW_LONG)) for (const { q } of sides) if (onlyAge(bare(q[HOW_LONG])) && isNotSaid(q[HOW_OLD])) q[HOW_OLD] = q[HOW_LONG];
  QUESTIONS.forEach((_, i) => fails(i) && put(i, NOT_SAID));
  const plain = (x) => bare(x).replace(/[.।]$/, "");
  if (said(HOW_OLD) && sides.every(({ q }) => plain(q[HOW_OLD]) === plain(q[HOW_LONG]))) put(HOW_OLD, NOT_SAID); // ("30 years" for both: a length of time)
  // "Tribal groups to protest on 19 Jan" is no news of "Sunday, 27 December", the day on which they said so. (With "until" it is:
  // "SpiceJet extends flight suspension until 21 January")
  const day = headlineDay({ hi: a.hi?.h, en: a.en?.h }, published);
  if (day && (!said(WHEN) || (day.coming && sides.every(({ q }) => isPast(q[WHEN], published))))) put(WHEN, day);
}

// The same for a saved story, and for the answers that other newspapers filled in (fillGaps in join.mjs): one goes when it doesn't
// fit, or when the story has an answer of its own now. Returns whether something changed. A second time, nothing changes
export function repairAnswers(story, own) {
  const { a, fill, p } = story;
  if (!a) return false;
  const texts = () => JSON.stringify([a.hi.q, a.en.q, story.fill]);
  const before = texts();
  rightAnswers(a, p, own);
  const when = fill?.q?.[WHEN];
  if (when) for (const l of ["hi", "en"]) when[l] = rightDate(when[l], p);
  for (const [i, x] of Object.entries(fill?.q || {})) if (misfits(i, x.hi, x.en) || [a.hi, a.en].some(({ q }) => !isNotSaid(q[i]))) delete fill.q[i];
  if (fill?.q && !Object.keys(fill.q).length) delete fill.q;
  if (fill && !Object.keys(fill).length) delete story.fill;
  return texts() !== before;
}

const DEVA = /[ऀ-ॿ]/;
// Letters of two languages in one word ("रामayan", "विदisha"), letters of a third one ("गैپ"), or stray signs
const GLUED = /\p{Script=Devanagari}\p{Script=Latin}|\p{Script=Latin}\p{Script=Devanagari}/u;
const FOREIGN = /[^\p{Script=Latin}\p{Script=Devanagari}\p{Script=Greek}\p{Script=Common}\p{Script=Inherited}]/u;
const ODD = /[\u3000-\u303f\uff00-\uffef\u2060-\u206f\ufffd<>{}\\]/u;
export const mixedUp = (s) => GLUED.test(s) || FOREIGN.test(s) || ODD.test(s);
const said = (x) => (isNotSaid(x) ? "" : String(x).trim()); // a name, or "" when it says nothing
const inEnglish = (x) => (DEVA.test(x || "") || mixedUp(x || "") ? "" : said(x)); // (each language in its own letters)
export const inHindi = (x) => (DEVA.test(x || "") && !mixedUp(x) ? said(x) : ""); // a Hindi name must be in Hindi letters
const tokens = (x) => foldText(x || "").trim().split(" ").filter(Boolean); // spellings folded: Billari = Bilari
const joined = (x) => tokens(String(x || "").replace(/[\s-]+/g, "")).join(""); // a name as one word: "Bihar Sharif" = "Biharsharif"
const same = (a, b) => !!a && !!b && joined(a) === joined(b);
// "kanpur-nagar" -> "Kanpur Nagar" (the news feed's district; "" for a district once saved as "not-mentioned")
const titleCase = (slug) => said(String(slug || "").split("-").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" "));
const cap = (x) => (x ? x[0].toUpperCase() + x.slice(1) : x);
// "In Kochi, Kerala." -> "Kochi, Kerala"
const tidy = (x) => cap(String(x || "").trim().replace(/[.।\s]+$/, "").replace(/^(?:in|at)\s+/i, ""));

// Words that say nothing new next to the place names ("Mauganj district" is just Mauganj)
const GENERIC = new Set(
  tokens(
    "district tehsil taluk taluka block mandal subdivision division state region area village town city in at of the near and or new old north south east west central " +
      "जिला ज़िला जिले तहसील ब्लॉक प्रखंड राज्य गांव गाँव शहर कस्बा क्षेत्र इलाका में के का की पास और तथा एवं व या नई नया पुराना उत्तर दक्षिण पूर्व पश्चिम मध्य",
  ),
);
const AND = { en: /(?:^|\s)(?:and|or)(?=\s|$)|&|\//i, hi: /(?:^|\s)(?:और|तथा|एवं|व|या)(?=\s|$)|\// };
// An exact spot: one building, office, road, market… ("schools" or "prisons" are many places, not a spot; इरोड = the town Erode)
const SPOT = {
  en: /\b(?:hospital|college|school|university|institute|temple|mandir|mosque|masjid|church|gurdwara|court|station|thana|chowk|chauraha|market|bazaa?r|mandi|office|bhawan|bhavan|ground|stadium|airport|centre|center|hall|auditorium|park|sector|colony|road|marg|highway|expressway|nh-?\s?\d+|bridge|flyover|ghat|collectorate|secretariat|mantralaya|assembly|vidhan sabha|parliament|jail|fort|museum|hotel|mall|campus|aiims|bank|depot|bus stand|terminal|dam|canal|plant|factory|mine)\b/i,
  hi: /अस्पताल|कॉलेज|कालेज|स्कूल|विद्यालय|यूनिवर्सिटी|संस्थान|मंदिर|मस्जिद|गुरुद्वारा|चर्च|कोर्ट|न्यायालय|स्टेशन|थाना|थाने|चौक|चौराहा|तिराहा|बाजार|बाज़ार|मार्केट|मंडी|कार्यालय|ऑफिस|भवन|मैदान|स्टेडियम|एयरपोर्ट|हवाई अड्डा|केंद्र|सेंटर|सभागार|ऑडिटोरियम|हॉल|पार्क|सेक्टर|कॉलोनी|(?<!इ)रोड|मार्ग|हाईवे|एक्सप्रेसवे|पुल|फ्लाईओवर|घाट|कलेक्ट्रेट|सचिवालय|मंत्रालय|विधानसभा|संसद|जेल|किला|संग्रहालय|होटल|मॉल|कैंपस|परिसर|एम्स|बैंक|डिपो|बस स्टैंड|बांध|नहर|प्लांट|फैक्ट्री|खदान/,
};

// A country's Hindi name: from config/countries.json, else Gemini's
const countryIndex = new WeakMap();
function countryHi(name, given, countries = {}) {
  if (!countryIndex.has(countries)) countryIndex.set(countries, new Map(Object.entries(countries).map(([en, hi]) => [joined(en), hi])));
  return countryIndex.get(countries).get(joined(name)) || inHindi(given);
}

// The names of a story's place, from the smallest to the biggest, in one language ("" = not known)
function partsOf({ place: p = {}, loc = {}, lang, states = {}, names = {}, countries }) {
  const en = lang === "en";
  const learned = (key) => inHindi(names[key]);
  const countryEn = said(p.country);
  let out;
  if (loc.c === "world") {
    out = { world: true, place: en ? inEnglish(p.local) : inHindi(p.local_hi), tehsil: "", district: en ? said(p.district) : inHindi(p.district_hi), state: en ? said(p.state) : inHindi(p.state_hi), country: en ? countryEn : countryHi(countryEn, p.country_hi, countries) };
  } else {
    const key = loc.s && loc.d ? `${loc.s}/${loc.d}` : "";
    const districtEn = said(p.district) || districtName(loc.s, loc.d, "en") || titleCase(loc.d);
    const district = en ? districtEn : inHindi(p.district_hi) || (key && learned(key));
    const tehsilEn = said(p.tehsil) || titleCase(loc.t);
    // a town that the AI named only in Hindi (बैरिया): its key. But "बाराबंकी" with the tehsil Haidergarh is only the district's name
    const town = loc.t && loc.t !== loc.l && loc.l === loc.d ? "" : titleCase(loc.l);
    const place = en ? inEnglish(p.local) || inEnglish(town) : inHindi(p.local_hi) || (key && loc.l && learned(`${key}/${loc.l}`));
    // a tehsil's Hindi name: Gemini's, or the place's or district's when it has the same name, or one learned earlier
    const tehsil = en ? tehsilEn : inHindi(p.tehsil_hi) || (same(tehsilEn, p.local) && place) || (same(tehsilEn, districtEn) && district) || (key && loc.t && learned(`${key}/${loc.t}`));
    const state = states[loc.s]?.[lang] || (en ? said(p.state) : inHindi(p.state_hi));
    // India for sure: Gemini said so, or the story's state is known
    out = { world: false, place: place || "", tehsil: tehsil || "", district: district || "", state: state || "", country: countryEn || loc.s ? INDIA[lang] : "" };
  }
  if (same(out.place, out.country)) out.place = ""; // "India" is not a place in India
  return out;
}
// The town and the district, each name once: not "Eco Garden, Lucknow, Lucknow", and of "Nalgonda" and "Nalgonda, Suryapet" the second
const namesIn = (x) => String(x || "").split(/[,/&]|\s(?:and|और|व)\s/).map(joined).filter(Boolean);
function townAndDistrict(town, district) {
  const [T, D] = [namesIn(town), namesIn(district)];
  return D.some((x) => T.includes(x)) ? [D.length > T.length ? district : town] : [town, district].filter(Boolean);
}
const smallOf = (p) => [p.place, p.tehsil, p.district].filter(Boolean);
const knownOf = (p) => new Set([...smallOf(p), p.state, p.country].filter(Boolean).flatMap(tokens));

// Gemini's own words, unless they say nothing or (in Hindi) are written in English letters
const ownWords = (answer, lang) => (isNotSaid(answer) || (lang === "hi" && !DEVA.test(answer)) ? "" : tidy(answer));
// two spellings of one name: "Badaun" = "Budaun", "Keralam" = "Kerala" (one letter apart; two for long names)
function near(a, b) {
  if (a === b) return true;
  const max = Math.min(a.length, b.length) >= 9 ? 2 : 1;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length] <= max;
}
const has = (T, t) => T.some((x) => near(x, t)); // a word of the text is this word, or nearly
// is the name x in the text, written as one word or as several? ("Biharsharif" / "Bihar Sharif")
function hasJoined(text, x) {
  const j = joined(x);
  if (j.length < 5) return false;
  const w = String(text).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  for (let i = 0; i < w.length; i++) for (let n = 1; n <= 3 && i + n <= w.length; n++) if (joined(w.slice(i, i + n).join("")) === j) return true;
  return false;
}
// does the text name x in full?
const namesAll = (text, x) => !!text && !!x && (tokens(x).every((t) => has(tokens(text), t)) || hasJoined(text, x));
// does the text mention the town x? A word that is also in the state's or country's name (`wider`) is no proof:
// "Bihar" does not mention "Bihar Sharif"
function mentions(text, x, wider) {
  if (!text || !x) return false;
  const T = tokens(text);
  const nx = tokens(x).filter((t) => !GENERIC.has(t));
  if (nx.length && (nx.every((t) => has(T, t)) || nx.some((t) => !wider.has(t) && has(T, t)))) return true;
  return hasJoined(text, x);
}

// Does the answer name a country (any, India too)? "USA", "the UK", "अमेरिका"
const COUNTRY_WORDS = { en: ["usa", "us", "uk", "uae", "america", "britain", "england"], hi: [] };
function namesCountry(text, lang, countries = {}) {
  if (!text) return false;
  const names = lang === "hi" ? Object.values(countries) : [...Object.keys(countries), ...COUNTRY_WORDS.en];
  const T = tokens(text);
  return names.some((n) => {
    const x = tokens(n);
    if (!x.length) return false;
    if (x.length === 1) return T.includes(x[0]);
    for (let i = 0; i + x.length <= T.length; i++) if (x.every((w, k) => T[i + k] === w)) return true;
    return false;
  });
}

// The exact spot: the one Gemini gives with the place details, or (older stories) one inside its own answer:
// "Gorakhnath Temple, Gorakhpur" -> "Gorakhnath Temple"
function spotOf({ place, loc }, own, p, lang) {
  const known = knownOf(p);
  const given = lang === "en" ? (DEVA.test(place.spot || "") ? "" : said(place.spot)) : inHindi(place.spot_hi); // (each language in its own letters)
  if (given && !isElsewhere(given, loc) && !tokens(given).every((t) => known.has(t) || GENERIC.has(t))) return tidy(given);
  const extra = new Set(tokens(own).filter((t) => !known.has(t) && !GENERIC.has(t)));
  if (!extra.size) return "";
  return own
    .split(/[,،]/)
    .map((s) => s.trim())
    .filter((s) => s && s.split(/\s+/).length <= 6 && SPOT[lang].test(s) && tokens(s).some((t) => extra.has(t)) && !smallOf(p).some((x) => near(joined(s), joined(x))) && !isElsewhere(s, loc))
    .join(", ");
}

// What Gemini's own (English) answer is, next to the story's place details:
//   bare  — nothing smaller than the country is known: its own words stay ("India", "Worldwide")
//   multi — it names several places: its words, plus the country
//   wide  — it is about a wider area than the story's town, or about another place ("Bihar"): its words stay
//   full  — the complete location is built from the place details
// Gemini put several places into one place detail ("Bengaluru and Shimla"): no labels then
const listed = (x) => !!x && AND.en.test(x);
function decide(own, p, spot) {
  const small = smallOf(p);
  if (!small.length && !p.state) return "bare";
  if (small.some(listed)) return "multi";
  if (!own) return "full";
  const known = knownOf(p);
  if (AND.en.test(own) && tokens(own).some((t) => !known.has(t) && !GENERIC.has(t))) return "multi";
  const wider = new Set([p.state, p.country].filter(Boolean).flatMap(tokens));
  if (small.length && !spot && !small.some((x) => mentions(own, x, wider))) return "wide";
  return "full";
}

// place (tehsil X, district Y), state, country — outside India: place, region, country
function compose(p, spot, lang) {
  const town = (x) => String(x || "").replace(/,.*|\s+(?:D\.?\s?C|डी\.?\s?सी)\.?$/, ""); // "Washington, D.C." and "Washington" are one name
  let list;
  if (p.world) {
    list = [];
    // each name once, the longer one of two
    for (const x of [p.place, p.district, p.state, p.country].filter(Boolean)) {
      const i = list.findIndex((y) => same(town(x), town(y)));
      if (i < 0) list.push(x);
      else if (x.length > list[i].length) list[i] = x;
    }
  } else {
    const L = LABEL[lang];
    const inner = [p.tehsil && `${L.tehsil} ${p.tehsil}`, p.district && `${L.district} ${p.district}`].filter(Boolean).join(", ");
    // several places need no labels: "Gaya, Vaishali, Jamui, Bodhgaya", without "(district Gaya, Vaishali, Jamui)"
    const several = namesIn(p.district).length > 1 ? townAndDistrict(p.place, p.district) : [];
    const head = several.length === 1 ? several[0] : p.place ? (inner ? `${p.place} (${inner})` : p.place) : cap(inner);
    // a state with the same name as the place (Delhi, Chandigarh) is written once
    const state = same(p.state, p.place || p.district) || same(p.state, p.country) ? "" : p.state;
    list = [head, state, p.country].filter(Boolean);
  }
  // The spot without the names that follow it: "Cyber Police Station, Unnao" in "Unnao (district Unnao)", and "Patna (Beur Jail)" in
  // "Patna (district Patna)". But "Ara (Parliament in Delhi)" stays: that is no spot in Ara
  const place = town(p.place || p.tehsil || p.district);
  const [, name, inside] = /^([^()]+) \(([^()]+)\)$/.exec(spot) || [];
  const elsewhere = Object.values(STATES).some((s) => namesAll(inside, s[lang]));
  const parts = (same(name, place) && !elsewhere ? (lang === "hi" ? inHindi(inside) : cap(inside)) : spot).split(", ");
  while ([place, p.state, p.country].some((x) => same(parts.at(-1), x))) parts.pop();
  return [...parts, ...list].filter(Boolean).join(", ");
}

// answer: Gemini's own "where" answer in this language (answerEn: its English one); place: the story's place
// details from Gemini (a.place); loc: where the story was filed (story.loc); states: config/places.json states;
// names: Hindi place names learned so far; countries: config/countries.json (Hindi names of countries)
export function fullWhere({ answer, answerEn = answer, place = {}, loc = {}, lang, states, names, countries }) {
  const opt = { ...shownPlace(place, loc, answerEn), states, names, countries };
  // English decides what kind of answer it is (the English place details are the most complete)
  const pEn = partsOf({ ...opt, lang: "en" });
  const ownEn = ownWords(answerEn, "en");
  const mode = decide(ownEn, pEn, spotOf(opt, ownEn, pEn, "en"));
  // (the story's own state: the answer "Uttar Pradesh" stays, also when the town in the place details is New Delhi)
  const stateNamed = namesAll(ownEn, states?.[loc.s]?.en || pEn.state);

  const p = lang === "en" ? pEn : partsOf({ ...opt, lang });
  const own = lang === "en" ? ownEn : ownWords(answer, lang);
  const nothing = () => (isNotSaid(answer) ? NOT_SAID[lang] : tidy(answer));
  // the country is added only when the answer names no country itself ("Bakhorapur, Bihar and USA" stays as it is)
  const withCountry = () => (p.country && !namesAll(own, p.country) && !namesCountry(own, lang, countries) ? `${own}, ${p.country}` : own);

  if (mode === "bare") return own || p.country || nothing();
  if (mode === "multi" && own) return withCountry();
  if (mode === "multi") {
    // no answer of its own: the place details without labels, each name once
    const seen = townAndDistrict(p.place, p.district);
    for (const x of [p.state, p.country]) if (x && !seen.some((y) => same(x, y))) seen.push(x);
    return seen.join(", ") || nothing();
  }
  if (mode === "wide") {
    const state = states?.[loc.s]?.[lang] || p.state;
    if (own) return stateNamed || namesAll(own, state) ? withCountry() : own;
    // (Hindi answer missing) the same area as the English answer, when its Hindi name is known
    if (stateNamed && state) return [state, p.country].filter(Boolean).join(", ");
    if (namesAll(ownEn, pEn.country) && p.country) return p.country;
  }
  // the complete location; in Hindi, when no Hindi name of the place is known: Gemini's own Hindi words + the country
  if (!smallOf(p).length && !p.state) return own ? withCountry() : p.country || nothing();
  return compose(p, spotOf(opt, own, p, lang), lang);
}

// A story's answers for the website: "not mentioned" in the reader's language, and the complete "Where?"
export function siteAnswers(story, lang, { states, names, countries }) {
  const q = fixNotSaid(story.a[lang].q, lang);
  q[WHERE] = fullWhere({ answer: q[WHERE], answerEn: story.a.en.q[WHERE], place: story.a.place, loc: story.loc, lang, states, names, countries });
  return q;
}

// The small place under a headline: the town and the district, "Pachore, Rajgarh"; for news from abroad the country.
// (story: also another newspaper's report of join.mjs, which has no place details, only its loc)
export function placeName({ a, loc: filed = {} }, lang, { names, countries }) {
  const given = a?.place || {};
  const { place, loc } = shownPlace(given, filed, a?.en?.q?.[WHERE] || "");
  const p = partsOf({ place, loc, lang, states: STATES, names, countries });
  if (p.world) return p.country;
  const [town, district] = [loc.l && p.place, loc.d && p.district];
  // two spellings of one name, which the other language writes alike: "Salumbar, Salumber" (सलूम्बर), "अनाकापल्ली, अनकापल्ली" (Anakapalli)
  const once = town && [["local", "district"], ["local_hi", "district_hi"]].some(([x, y]) => same(place[x], place[y])) && near(joined(town), joined(district));
  const list = once ? [town] : townAndDistrict(town, district);
  // only the state is known, or the AI gave the state as the town: "Patna, Bihar"
  const wide = !list.length || ((given.local || given.local_hi) && !place.local && !place.local_hi);
  return [...list, wide && STATES[filed.s]?.[lang]].filter(Boolean).join(", ");
}
