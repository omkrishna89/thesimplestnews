// Texts with letters of the wrong language. The AI sometimes leaves an answer of the Hindi version in English
// ("Congress leader Rahul Gandhi"), an English word in a Hindi sentence ("bus मालिकों"), or mixes two alphabets inside a
// word ("रामayan", "Bिक्सल"). At the end of a run Cloudflare's free AI writes these few texts again, all in one small
// request; what comes back is checked, and a text that fails the check stays as it was. (What needs no AI is put right
// first: fixSmall. That is code, stray and doubled words, "Rs 100", "a" or "an", the end of an answer, and a name in an
// English text, which gets the spelling that the same story uses elsewhere: "Shashi थरूर".)
import { sound } from "../../src/assets/js/place.js";
import { englishDates, hindiDates, isNotSaid, mixedUp, MONTHS, QUESTIONS, WEEKDAYS, WHERE } from "./answers.mjs";
import { sureForm } from "./spelling.mjs";

const DEVA = /\p{Script=Devanagari}/u;
// Hindi words that the site's own code puts into a text ("effective 1 जनवरी 2027", "of 15 लाख rupees") don't make it Hindi
const OURS = new RegExp(`(?:${[...MONTHS.hi, ...WEEKDAYS.hi, "करोड", "लाख", "अरब", "मिलियन", "ट्रिलियन", "प्रतिशत", "किमी", "किलो"].join("|")})\\u093c?(?![\\u0900-\\u097f])`, "g");
// (short forms stay in English letters in Hindi too: "NASA", "UPI", "GST 2.0")
export const badHindi = (s) => mixedUp(s) || (!DEVA.test(String(s).normalize("NFC").replace(OURS, "")) && /[a-z]{2}|(?:^| )(?:By|On|In|At|To) /.test(s));
export const badEnglish = (s) => mixedUp(s) || DEVA.test(s);
// English words between Hindi ones: "यात्रियों से खिड़की और aisle सीट के लिए", "अरब nomads", "लाइसेंस renew कराने". Names with a capital
// letter stay ("SK hynix", "Bank of India"), and so do web addresses, units, small brands, and words in quotes or brackets
const SMALL_TOO = /^(?:..?|km\w*|mph|fps|bps|rpm|mbps|kwh|tmc\w*|realme|ixigo|vivo|itel|boltt|curl)$/;
const BESIDE = /\S*(?:\/\/|@|\.[a-z]{2})\S*|\([^()]*\)|"[^"]*"|“[^”]*”|(?<!\p{L})['‘](?:[^'’]|(?<=\p{L})['’](?=\p{L}))*['’]/gu;
const LATIN_WORDS = /(?<![\p{L}\p{N}#_])[A-Za-z][A-Za-z'’-]*(?: [A-Za-z][A-Za-z'’-]*)*(?![\p{L}\p{N}_])/gu;
function englishIn(s) {
  if (!/[a-z]{3}/.test(s)) return [];
  return (s.replace(BESIDE, " ; ").match(LATIN_WORDS) || []).filter((words) => !/[A-Z]/.test(words) && words.split(" ").some((w) => !SMALL_TOO.test(w)));
}

// What needs no AI (fixSmall). Parts of a web page first: ">& उन्होंने", "<i>suo motu</i>", ");</text> इन पैसों से महिलाओं ने",
// "स्थिति क्या है}],"
const noCode = (v) =>
  String(v ?? "")
    .replace(/<\/?(?:[bipu]|br|em|h\d?|span|strong|text)(?=[\s/>])[^<>]*>|[\u200b\u2060-\u2064]/gi, "")
    .replace(/^(?:[\s,;|)]|&(?=\s)|>(?!\s*(?:[\p{N}₹$]|Rs)))+(?=.)/u, "") // (">5 km", "<U-19>" and "&TV" stay)
    .replace(/\}[\]},]*$/, "");
const each = (rules, s) => rules.reduce((x, [wrong, right]) => x.replace(wrong, right), s);

// ---------- Hindi texts ----------
const HINDI = [
  // a sign of another language behind the sentence: "है。", "किया।्"
  [/。/g, "।"],
  [/(?<=[।!?])\p{M}+/gu, ""],
  // The AI began a word and then wrote all of it: "ब बजट में", "मु मुलायम के गढ़", "अ Ankara", "और ब बयानों" (but "दो दोस्तों" and
  // "लोकसभा व विधानसभा" are right, and "कि" and "न" are words: "न नए रूटों पर" is wrong only without a second "न")
  [/(?<=^\**)(?!(?:कि|न) )([अआइउऐऔक-थध-ह][िु]?|सू|मा|शे) (?=\**\1[\u0900-\u097f]{2})/u, ""],
  [/(?<=^\**)(?:न (?=नए )(?!.* ना? )|[अए] (?=\**A)|ब (?=\**B)|म (?=\**M)|लोक (?=लोकसभा)|सुन (?=सुनवाई)|कवर (?=कवरेज)|फर (?=फर्म)|न्यू (?=न्यूयॉर्क))/, ""],
  [/(?<=[\u0900-\u097f] )([जझटठडढतथधपफबभमयरलशषसह]) (?=\1[\u0900-\u097f]{2})/gu, ""],
  // … or a word twice: little words, and the others that were seen (many are right: "कंपनी के शेयर शेयर बाजार में", "पूर्व मंत्री
  // मंत्री प्रसाद नैथानी", "शादी के लिए लिए गए कर्ज")
  [/(?<![\u0900-\u097f-])(में|ने|से|का|सामने|बुनियादी|इंजीनियर|पेशेवर|गगनयान|अखंडनगर|व्हाइट) (\**)\1(?![\u0900-\u097f-])/g, "$2$1"],
  // "पीएम मोदी ने … चिल्जो की की तारीफ": the second "की" is the verb, and it stands at the end
  [/(?<= ने .+ की) की ([\u0900-\u097f]+)$/, " $1 की"],
];
// ---------- English texts ----------
// Web addresses and files end like this: "pmsuryaghar.gov.in", "Character.ai", "Happy New Year.apk" (and "11 a.m"). The last ones are
// for stories about fake websites
const ADDRESS =
  "(?:[ap]?m|com|org|net|gov|nic|edu|ac|co|in|ai|io|uk|us|eu|it|de|fr|jp|cn|ru|ca|au|ae|sg|my|tv|me|ly|gg|fm|to|bd|np|pk|lk|app|apk|exe|pdf|zip|js|jpg|png|doc|xls|" +
  "online|site|shop|store|live|news|info|xyz|top|vip|pro|biz|icu|fun|cc|tk|ml|pw)$";
const ENGLISH = [
  // a sign of another language or a piece of a word behind the sentence: "camp.ﺔ", "water**.ot", "developments.es", "**Ratlam**.ecosystem"
  [/(?<=[.!?])(?:[^\p{Script=Latin}\p{Script=Common}]+|\s+[^\p{Script=Latin}\p{Script=Common}\p{Script=Devanagari}]+)$/u, ""],
  [new RegExp(`(?:(?<=\\*\\*[.!?])(?!${ADDRESS})[a-z]+|(?<=(?:\\p{L}{3}|\\d|\\))[.!?])(?!${ADDRESS})[a-z]{1,3})$`, "u"), ""],
  // a word twice: "officially officially", and the others that were seen: "White White Marriage Hall", "Voter voter lists" ("Dum Dum
  // airport" and "sets up UP panel" are right)
  [/\b([a-z]{3,}ly) \1\b/g, "$1"],
  [/\b(White|Voter) \1\b/gi, "$1"],
  // the AI corrects itself: "in **Saharsisganj**... sorry, **Sahibganj** district" (but "Papa... sorry, Papa" is somebody's letter)
  [/(?<!\p{Lu}\p{L}* )(\**)((\p{Lu})\p{L}+)\1(?:\.{3}|…) sorry,? (?=\1(?!\2)\3)/gu, ""],
];
const tidy = { hi: (v) => each(HINDI, sureForm(noCode(v))), en: (v) => each(ENGLISH, noCode(v)) };
// "The minimum charge is set at –500 per month": a dash instead of the currency. The story's Hindi texts have it: "500 रुपये".
// (A real minus stays: "–5 degrees", "–2%", and "–25 crore" when the Hindi text says "-25 करोड़ रुपये")
const MONEY = { "₹": "रुप(?:ये|ए|यों|या)", $: "डॉलर", "£": "पाउंड", "€": "यूरो" };
const withCurrency = (v, hindi) =>
  v.replace(/(?<=(?:^|[^\d\s] |\()\**)–(?=(\d(?:[\d,.]*\d)?)(.*))/g, (dash, n, behind) => {
    if (/^\**(?:[%°]| ?(?:[CF]\b|Celsius|degree|per ?cent|point|mark))/.test(behind)) return dash;
    const same = (sign) => new RegExp(`(?<![\\d,.–-]|माइनस )(?:\\${sign}${n}(?![\\d,.]*\\d)|${n}\\**(?: [\\u0900-\\u097f]+)?\\** \\**${MONEY[sign]})`).test(allTexts(hindi).join("\n"));
    return Object.keys(MONEY).find(same) || dash;
  });
// "Rs 100" and "Re 1" are "₹100" and "₹1", but not in other countries: "fake Nepali currency worth Rs 3.62 lakh"
const inRupees = (v, place) => (/Pakistan|Nepal|Lanka|Mauriti/.test(`${place?.country} ${v}`) ? v : v.replace(/(?<![\p{L}\p{N}])(?:Rs\.? ?|Re\.? )(?=\d)/gu, "₹"));
// "a" or "an"? That is the first sound of what follows. A number is read: "an ₹8 crore", "an 11-year-old", "a ₹3,436 crore". What
// can be read in two ways stays as it is: "1,100", "1857", "an SIT", "an Uzbek"
const SPELLED = "(?:F(?:IR|DI|TA|PO|BI)|L(?:ED|PG|IC|LB|oC)|M(?:LA|LC|P|oU|OU|BA|BBS|SME|RI|NC)|N(?:GO|DA|RI|IA|CB|CR|CP|BFC|PA|GT|SE|SG)|R(?:TI|BI|JD|LD|SS|PF|TO)|S(?:P|SP|BI|MS|UV|OP|DM|HO|SC|SB)|X)(?![A-Za-z])";
const AN = [
  /^(?:8|1[18](?!\d))/, // 8, 800, 11, 18,000
  new RegExp(`^${SPELLED}`),
  /^(?!AAA|AA\b|EUR|ONE)[AEIO][A-Z]/, // AI, EV, IT, OBC
  /^(?:[Aa][a-z]|[Ii][A-Za-z]|[Ee](?![uw])[a-z-]|[Oo](?!n(?:e|ce)|ui)[a-z]|[Hh](?:our|onou?r|onest|eir))/, // accused, iPhone, e-bus, hour
  /^[Uu](?:n(?!i(?!de|m|n)|ani|esc)[a-z]|p(?![A-Z])|r[bdg]|t[tm]|l[tc]|m[bp]|gl)/, // unknown, upcoming, urgent, Uttar, umbrella
];
const A = [
  /^(?!0|1,[18]\d\d(?!,)|1[18]\d\d)\d/, // 2, 50, 110, 1,18,000
  /^[BCDGJKPQTVWYZbcdgjkpqtvwyz](?:[A-Z]|[a-z]{2})/, // BJP, woman
  /^(?:[Ff][aeioulr]|[LlMmNn][aeiouy]|[Rr][aeiouhy]|[Ss][aceh-qtuwy])[a-z]{2,}(?![A-Za-z])/, // final, major, state
  /^(?:[Uu](?:n(?:i(?!de|m|n)|ani|esc)|s[eu]|kr|r[ae]|t[ia]|ga)|[Ee](?:u(?!ler)|w)|[Oo]n(?:e|ce)(?![a-z]))/, // union, urea, European (not Euler), one-day
];
const begins = (list, word) => list.some((start) => start.test(word));
// (the letter A is no article in "A and B")
const SMALL = /^(?:a|an|and|any|are|as|at|if|in|is|it|of|on|or)$/;
const NO_NAME = new RegExp(`^(?:[a-z\\d]|${SPELLED})`);
const rightArticle = (v) =>
  v.replace(/(?<![\p{L}\p{N}&-])([Aa])n?(?= [*"'‘“(]*[₹$£€]?([\p{L}\p{N}][\p{L}\p{N},'’-]*))/gu, (was, a, word, at) => {
    // (a capital letter can belong to a name: "A Raja", "Series A")
    if (SMALL.test(word) || (a === "A" && (!/(?:^|[.!?:] )[*"'‘“(]*$/.test(v.slice(0, at)) || !NO_NAME.test(word)))) return was;
    return begins(AN, word) ? `${a}n` : begins(A, word) ? a : was;
  });
// ---------- the end of a text ----------
// "… जांच कर रही है। आरोपी पक्ष क्या कहता है": the sentence's own hidden label, written once more behind it
const noLabel = (s, label) => {
  const bare = s.replace(/[\s.!?।]+$/, "");
  const rest = bare.slice(0, bare.length - label.length);
  return label && bare.endsWith(label) && /[.!?।]\s*$/.test(rest) ? rest.trim() : s;
};
// The paragraph's topic behind a sentence: "… trade on Friday. stock market". A whole sentence has a full stop at its end
const noTopic = (s) => s.replace(/(?<=(?:\*\*|\p{L}{3}|\d|\))[.!?]) +[a-z]+(?: [a-z]+){0,2}$/u, "");
// An answer of a few words is no sentence and has no full stop: "साइबर पुलिस ने।", "By issuing an advisory.". Short forms keep
// their dot: "रिवीलक्स रिक्रिएशन प्रा. लि.", "सरकारी कर्मचारी नागेश सी.एल.", "Washington, D.C." (and "देखते रहिए..." all three)
const DOT = /\.\.$|(?:^|[\s(.,&*])(?:\p{L}|लि|प्रा|डॉ|ए|बी|सी|डी|ई|एफ|जी|एच|आई|जे|(?<!साल )के|एल|एम|एन|ओ|पी|क्यू|आर|एस|टी|यू|वी|डब्ल्यू|एक्स|वाई|जेड|Ltd|Inc|Co|Corp|Pvt|Bros|Jr|Sr|Dr|St|No|etc|ft|sq|km|kg|Cr|vs)\.$/u;
const noStop = {
  hi: (v) => (DOT.test(v) || (v.endsWith("।") && (v.split(" ").length > 6 || /[।?!]./.test(v))) ? v : v.replace(/[।.]$/, "")),
  en: (v) => (DOT.test(v) || v.split(" ").length > (/^(?:By|In|At|On|To|For|From|Through|With|After|During|Over|Under|Due to|Because of) /.test(v) ? 6 : 3) ? v : v.replace(/\.$/, "")),
};
// ---------- names in English texts ----------
const lettersOf = (t) => String(t ?? "").normalize("NFC").match(/[\p{L}\p{M}]+/gu) || [];
const allTexts = (v) => [v.h, ...v.q, ...(v.p || []).flat()];
// (सिंह is "Singh"; "c" is an s in "Police" and "Vance", and "sch" is sk in "School")
const heard = (w) => sound(String(w).replace(/सिंह/g, "सिंघ").replace(/sch(?=[aeiou])/gi, "sk").replace(/c(?=[eiy])/gi, "s"));
// One letter is different or missing, or two have changed places, in names with at least `from` letters
function isClose(a, b, from) {
  if (a[0] !== b[0] || Math.max(a.length, b.length) < from) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x, n) => x.slice(i + n);
  return rest(a, 1) === rest(b, 1) || rest(a, 1) === rest(b, 0) || rest(a, 0) === rest(b, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, 2) === rest(b, 2));
}
// Two sounds of the same name: only one soft letter may be different ("दिल्ली" - "Delhi", "उन्नाव" - "Unnao", "तोगड़िया" -
// "Togadia"), because "थरूर" is not "Thackeray". In a long name it can be any letter ("शुभेंदु" - "Suvendu")
const soft = (x) => (x.slice(0, 1) + x.slice(1).replace(/[hv]/g, "").replace(/d/g, "r")).replace(/(.)\1+/g, "$1");
const isSame = (a, b) => a === b || (soft(a) === soft(b) && isClose(a, b, 2));
const isNearly = (a, b) => isSame(a, b) || isClose(a, b, 4);
// The story's own English spelling of a Hindi word: one of its texts has the name in both versions ("शशि थरूर", "Shashi
// Tharoor"). "" when none has it, or when it is spelled in two ways
function ownSpelling({ hi, en }, word) {
  const same = /[a-z]/i.test(word) ? (w) => heard(w) === heard(word) : (w) => w === word;
  const both = hi.p?.length === en.p?.length ? [allTexts(hi), allTexts(en)] : [[hi.h, ...hi.q], [en.h, ...en.q]];
  const names = both[0].flatMap((t, i) => {
    const all = lettersOf(t);
    const said = all.filter(same).map(heard);
    const fits = (w) => said.some((x) => isSame(x, heard(w)));
    // (another word of this text sounds like it: "राजनाथ सिंह, संघ प्रमुख". Whose spelling is "Singh"?)
    if (!said.length || all.some((w) => !same(w) && fits(w))) return [];
    return lettersOf(both[1][i]).filter((w) => /^[A-Z][A-Za-z]{2,}$/.test(w) && fits(w));
  });
  return new Set(names).size === 1 ? names[0] : "";
}
// An English text with a name in Hindi letters ("Shashi थरूर praises …") gets the story's own spelling of it
const LITTLE = new Set("और में पर हैं कर तक बाद साथ बार दिन गया रहा रहे रही पूर्व".split(" ")); // (no names: "पर" is not "FIR")
const ownNames = (t, a) =>
  t.normalize("NFC").replace(/[\p{L}\p{M}]+/gu, (w) => {
    if (!DEVA.test(w) || LITTLE.has(w) || heard(w).length < 2 || !w.replace(OURS, "")) return w;
    const name = ownSpelling(a, w);
    return name && /^[a-z]/.test(w) ? name[0].toLowerCase() + name.slice(1) : name || w;
  });
// The English headline has another name than the Hindi one: "Shashi Thackeray" (शशि थरूर), "Giridih Singh" (गिरिराज सिंह). It
// stands nowhere else in the story, sounds nearly like the right one, and the name beside it is the same in both headlines
function rightName(a) {
  const { hi, en } = a;
  const rest = new Set([...en.q, ...(en.p || []).flat()].flatMap(lettersOf));
  const words = lettersOf(en.h);
  // ("Minister" and "British" are no names: "Mantri" and "Britain" would be other words)
  const odd = new Set(words.filter((w) => /^[A-Z][a-z]{3,}$/.test(w) && !/^Minist(?:er|ry)$|ish$/.test(w) && !rest.has(w)));
  if (!odd.size) return en.h;
  const [E, hindi] = [words.map(heard), lettersOf(hi.h)];
  const H = hindi.map(heard);
  const known = new Set([...rest, ...allTexts(hi).flatMap(lettersOf)].map(heard));
  const beside = (i, k) => [-1, 1].some((d) => words[i + d]?.match(/^[A-Z]/) && H[k + d] && isNearly(E[i + d], H[k + d]));
  let head = en.h;
  for (const w of odd) {
    const i = words.indexOf(w);
    if (known.has(E[i])) continue;
    const k = hindi.findIndex((_, n) => !E.includes(H[n]) && isClose(E[i], H[n], 3) && beside(i, n));
    const name = k < 0 ? "" : ownSpelling(a, hindi[k]);
    // ("Democrats" and "Democratic", "Japanese" and "Japan" are forms of one word)
    const begin = [...w].findIndex((c, n) => c !== name[n]);
    if (name && begin >= 0 && begin < (2 / 3) * Math.min(w.length, name.length)) head = head.replace(new RegExp(`\\b${w}\\b`, "g"), name);
  }
  return head;
}
export function fixSmall(a) {
  for (const lang of ["hi", "en"]) {
    const x = a?.[lang];
    if (x?.h) x.h = tidy[lang](x.h);
    if (x?.p) x.p = x.p.map((point) => point.map(tidy[lang])).map(([label, s]) => [label, lang === "hi" ? noLabel(s, label).replace(/(?<!\.)।?\.$/, "।") : noTopic(noLabel(s, label))]);
    // (a sentence that was begun and then written whole: "पुणे रिंग रोड का नाम", "पुणे रिंग रोड का नाम अजितदादा पवार के नाम पर …")
    if (x?.p) x.p = x.p.filter(([, s], i) => !x.p[i + 1]?.[1].startsWith(s));
    if (x?.q) x.q = x.q.map(tidy[lang]).map((v) => (lang === "hi" ? noStop.hi((badHindi(v) && hindiDates(v)) || v) : (badEnglish(v) && englishDates(v)) || v));
  }
  const { hi, en, place } = a || {};
  for (const k in place) if (typeof place[k] === "string") place[k] = tidy[k.endsWith("_hi") ? "hi" : "en"](place[k]);
  if (!hi?.h || !hi.q || !en?.h || !en.q) return;
  const own = (v) => (typeof v === "string" ? rightArticle(inRupees(withCurrency(DEVA.test(v) ? ownNames(v, a) : v, hi), place)) : v);
  Object.assign(en, { h: own(en.h), q: en.q.map(own).map(noStop.en), ...(en.p ? { p: en.p.map((point) => point.map(own)) } : {}) });
  en.h = rightName(a);
}

// Did the AI's answer stop in the middle of a sentence? "… calling these allegations an example of the Left party's": that
// happens where a quotation mark had to follow. Such a story is better written again. Asked behind fixSmall, it is so in 6 of
// 26,600 stories; all other sentences of the paragraphs end with a full stop, "?", "!" or a quotation mark
export const isCut = (a) => [a?.hi, a?.en].some((x) => x?.p?.some(([, s]) => !/[.।?!…"'”’][)\]"'”’*]*$/.test(s)));

const ASK = { what: "What?", who: "Who?", whom: "Whom?", whose: "Whose?", where: "Where?", when: "When?", why: "Why?", which: "Which?", how: "How?", how_many: "How many?", how_much: "How much?", how_long: "How long?", how_often: "How often?", how_far: "How far?", how_old: "How old?" };

// The texts of one story (its `a`: { hi, en }) that have to be written again: [{ lang, at, kind, text, twin }].
// at: where the text stands (["h"], ["q", 3] or ["p", 0, 1]); twin: the same text in the other language, when that is fine
export function wrongTexts(a) {
  const out = [];
  const { hi, en } = a || {};
  if (!hi?.q || !en?.q) return out;
  const look = (at, h = "", e = "", kind) => {
    const [hSaid, eSaid] = [!isNotSaid(h), !isNotSaid(e)];
    // (the short headings are hidden: an English word there is not worth a request)
    const [hBad, eBad] = [hSaid && (badHindi(h) || (kind !== "short heading" && englishIn(h).length > 0)), eSaid && badEnglish(e)];
    // (an answer that only the English version has: the Hindi one was in English and had to be left out)
    if (hBad || (!hSaid && eSaid && !eBad)) out.push({ lang: "hi", at, kind, text: hBad ? h : e, twin: hBad && eSaid && !eBad ? e : "" });
    if (eBad) out.push({ lang: "en", at, kind, text: e, twin: hSaid && !hBad ? h : "" });
  };
  look(["h"], hi.h, en.h, "headline");
  // ("Where?" is mostly put together from the names of the places when the website is built, in the right letters)
  hi.q.forEach((h, i) => (i !== WHERE || mixedUp(h) || mixedUp(en.q[i])) && i < en.q.length && look(["q", i], h, en.q[i], `answer to "${ASK[QUESTIONS[i]]}"`));
  // (one version can have a point less: then each is looked at alone, without the other language as a help)
  const both = hi.p?.length === en.p?.length;
  hi.p?.forEach(([label, text], i) => {
    look(["p", i, 0], label, both ? en.p[i][0] : "", "short heading");
    look(["p", i, 1], text, both ? en.p[i][1] : "", "sentence");
  });
  if (!both) en.p?.forEach((point, i) => point.forEach((t, k) => badEnglish(t) && out.push({ lang: "en", at: ["p", i, k], kind: k ? "sentence" : "short heading", text: t, twin: "" })));
  return out;
}

const one = (s) => String(s).replace(/\s+/g, " ").trim();
export const lettersPrompt = (items) => `Some short texts of an Indian news website have letters of the wrong language in them. Write each one again, correctly, in the language that is named in front of it.
- Hindi: everything in Devanagari letters. Names of people, places, parties, companies, products and schemes are written as Hindi newspapers write them: "Bharatiya Janata Party (BJP)" = "भारतीय जनता पार्टी (BJP)", "OpenAI" = "ओपनएआई", "Delhi Fire Services" = "दिल्ली फायर सर्विस". All other words are translated into simple spoken Hindi, not just spelled in Hindi letters: "Constitution of India" = "भारत का संविधान", "Working professionals" = "नौकरी करने वाले लोग", "AI generated photo" = "AI से बनी फोटो", "MLA Sanjay Singh" = "विधायक संजय सिंह", "under Rs 200" = "200 रुपये से कम". Only short forms in capital letters stay as they are: BJP, UPI, NASA.
- English: plain English, only English letters; Indian names in their usual spelling: "ठाकरे" = "Thackeray", "जूली" = "Jully".
- A Hindi text with a few English words in it: change only these words, all others stay: "ट्रक और bus मालिकों में गुस्सा" = "ट्रक और बस मालिकों में गुस्सा", "हजारों अरब nomads" = "हजारों अरब खानाबदोश".
- A word with two kinds of letters in it is broken. Write the whole word: "रामayan" = "रामायण", "Aatmनिर्भर" = "Aatmanirbhar", "इंडियाAI" = "इंडिया एआई".
- Say exactly the same: nothing more, nothing less, the same names and the same numbers. No explanations. Marks like ** stay.
- "Same text in the other language" is there to help you with names and broken words.

Answer with one line for each text: its number, a full stop, and the text in the right language. Nothing else.

${items.map((x, i) => `${i + 1}. ${x.lang === "hi" ? "Hindi" : "English"}, ${x.kind}: ${one(x.text)}${x.twin ? ` | Same text in the other language: ${one(x.twin)}` : ""}`).join("\n")}`;

// The numbers of a text, each with the word behind it ("5 lakh" is "5 लाख" and not "5 करोड़")
const UNIT = /(\d)[ -]?(?:(crore|cr\b|करोड\u093c?)|(lakh|lacs?\b|लाख)|(million|mn\b|मिलियन)|(billion|bn\b|अरब|बिलियन)|(trillion|ट्रिलियन))/gi;
const numbers = (s) =>
  (String(s).normalize("NFC").replace(/[०-९]/g, (d) => "०१२३४५६७८९".indexOf(d)).replace(UNIT, (_, d, ...unit) => `${d}~${unit.findIndex(Boolean)}`).match(/\d[\d,.]*(?:~\d)?/g) || [])
    .map((n) => n.replace(/[,.]+$/, "").replace(/,/g, ""))
    .sort()
    .join(" ");
const signs = (s) => (s.match(/[*=:#`~|]/g) || []).length; // ("OpenAI = ओपनएआई", "Hindi: …")
const NO = { en: /\b(?:not|never|cannot)\b|n['’]t\b/i, hi: /नहीं|नही|(?:^|\s)(?:न|ना|मत|बिना|बगैर|गैर)(?=\s|$)|इनकार|इन्कार|मना/ };
// An English text: a new word with a capital letter must sound like a word that stood there, or in the Hindi text
// ("जूली" -> "Jully", not "Juhi"): a wrong name would be worse than wrong letters
function namesFit(s, x) {
  const parts = (t) => String(t).normalize("NFC").match(/[\p{L}\p{M}\p{N}&]+/gu) || [];
  const old = new Set(parts(x.text));
  const sounds = [...old, ...parts(x.twin)].map(heard);
  return parts(s).every((w) => old.has(w) || !/^[A-Z]/.test(w) || sounds.some((t) => isNearly(heard(w), t)));
}
// A Hindi text with a few English words ("ट्रक और bus मालिकों में"): all its other words must be the same as before. (A dash may go:
// "सब-registrar" - "सब रजिस्ट्रार")
function othersSame(s, x) {
  const words = badHindi(x.text) ? [] : englishIn(x.text);
  let from = 0;
  return !words.length || one(x.text).split(new RegExp(words.join("|"))).every((part) => {
    const same = part.replace(/^[\s-]+|[\s-]+$/g, "");
    const at = s.indexOf(same, from);
    from = at + same.length;
    return at >= 0;
  });
}
// Is `s` a good new version of the text? (right letters, about as long, the same names and numbers)
export function goodText(s, x) {
  if (!s || isNotSaid(s)) return false;
  if (x.lang === "hi" ? !DEVA.test(s) || mixedUp(s) || englishIn(s).length || !othersSame(s, x) : badEnglish(s) || !/[A-Za-z]/.test(s) || !namesFit(s, x)) return false;
  const [was, now] = [Math.max(one(x.text).length, one(x.twin || "").length), s.length];
  if (now > was * 1.8 + 15 || now < was * 0.3 || signs(s) > signs(x.text)) return false;
  if (x.lang === "hi" && NO.en.test(x.text) && !NO.hi.test(s)) return false; // a lost "not"
  return numbers(s) === numbers(x.text) || (!!x.twin && numbers(s) === numbers(x.twin));
}

// The AI's lines, in the order of `items`: the new text, or null where it is missing or no good
export function readLetters(text, items) {
  const lines = new Map();
  for (const l of String(text || "").split("\n")) {
    const m = /^\s*(\d{1,3})\s*[.):]\s*(.+?)\s*$/.exec(l);
    if (m && !lines.has(Number(m[1]))) lines.set(Number(m[1]), one(m[2]));
  }
  // a text left out or written twice, and the numbers go on: every text behind it would get its neighbour's words
  if (!lines.has(items.length) || lines.has(items.length + 1)) return items.map(() => null);
  return items.map((x, i) => {
    let s = lines.get(i + 1) || "";
    // (the words in front of the text, or the help behind it, written again)
    s = s.replace(/^(?:Hindi|English), (?:headline|short heading|sentence|answer to "[^"]*"): */i, "").replace(/ *\| *Same text in the other language:.*$/i, "").replace(/^["“]([^"“”]*)["”]$/, "$1");
    if (!x.text.includes("*")) s = s.replace(/\*\*/g, "");
    if (x.lang === "hi" && !x.text.includes("(")) s = s.replace(/\s*\([^()]*[a-z]{2}[^()]*\)$/, ""); // "यस बैंक (Yes Bank)"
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
