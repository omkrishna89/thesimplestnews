// Big amounts. In about 1 of 100 stories with lakhs, crores or millions the AI makes one of them 10 or 100 times too big or
// too small in one of its two languages: "30 लाख नौकरियां" became "30 million jobs", "$16.8 billion" became "1.68 अरब डॉलर".
// The same sentence in the other language, the other sentences and the article have the right amount, so no AI is needed to put
// it right (fixAmounts). What they don't settle is only reported (contradictions). Two more mistakes with money are put right:
// a Hindi amount that lost its currency ("4 करोड़ का फंड" for "$40M fund"), and rupees that the AI worked out itself with the
// dollar price that it remembers: "100 अरब डॉलर (करीब 8.3 लाख करोड़ रुपये)" is 83 rupees for a dollar that costs 93.6.

// ---------- reading amounts ----------
const HI = { "हज़ार": 1e3, "हजार": 1e3, "लाख": 1e5, "करोड़": 1e7, "करोड": 1e7, "अरब": 1e9, "खरब": 1e11, "मिलियन": 1e6, "बिलियन": 1e9, "ट्रिलियन": 1e12 };
const EN = { thousand: 1e3, lakh: 1e5, lac: 1e5, crore: 1e7, million: 1e6, billion: 1e9, trillion: 1e12 };
const EN_SHORT = { cr: 1e7, mn: 1e6, bn: 1e9, tn: 1e12 }; // (only after digits: "₹82 cr")
const EN_LETTER = { k: 1e3, l: 1e5, m: 1e6, b: 1e9 }; // (only right after them: "$1.5m", "₹15k-cr", but not "100 m race")
const HI_WORDS = "एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस".split(" ").map((w, i) => [w, i + 1]);
const HI_NUMBERS = Object.fromEntries([...HI_WORDS, ["पाँच", 5], ["छः", 6], ["पच्चीस", 25], ["तीस", 30], ["चालीस", 40], ["पचास", 50], ["साठ", 60], ["सत्तर", 70], ["पचहत्तर", 75], ["अस्सी", 80], ["नब्बे", 90], ["सौ", 100], ["डेढ़", 1.5], ["ढाई", 2.5], ["सवा", 1.25], ["पौने दो", 1.75]]);
const EN_NUMBERS = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, "half a": 0.5 };
const any = (o) => Object.keys(o).sort((a, b) => b.length - a.length).join("|");
const DEVA = "[\\u0900-\\u0963]";
const DIGITS = "\\d[\\d,]*(?:\\.\\d+)?";
const START = "(?<!\\d|\\d[.,])(?:(?<![A-Za-z])|(?<=\\bRs))"; // not inside a number or a word, but "Rs15 lakh"
const HI_NUMBER = `(?:(?<!${DEVA})साढ़े )?(?:${START}${DIGITS}|(?<!${DEVA})(?:${any(HI_NUMBERS)})(?: सौ)?)`;
const EN_NUMBER = `(?<!\\w)(?:${any(EN_NUMBERS)})`;
const GAP = "\\**[\\s\\u00a0-]*"; // ("**30** लाख", "₹30-lakh")
const CRORE = "(?:[ -](?:lakhs?|crores?|cr))?"; // ("8 lakh crore")
const AMOUNT = [
  new RegExp(`(${HI_NUMBER})${GAP}((?!अरब (?:देश|मुल्क|लीग))(?:${any(HI)})(?:[ -](?:${any(HI)}))?)(?!${DEVA})`, "g"), // ("6 अरब देश": six Arab countries)
  new RegExp(`(${START}${DIGITS})(?:${GAP}((?:(?:${any(EN)})s?|${any(EN_SHORT)})${CRORE})|\\**((?:${any(EN_LETTER)})${CRORE}))(?!\\w)`, "gi"),
  new RegExp(`(${EN_NUMBER})${GAP}((?:${any(EN)})${CRORE})(?!\\w)`, "gi"),
];
const PLAIN = new RegExp(`(?<![\\d.,])${DIGITS}`, "g");
const MAYBE = new RegExp(`\\d|${any(HI)}|${any(EN)}`, "i"); // (82 of 100 texts have neither: a week of stories takes 4 seconds, not 9)
// "iron ore output rose to 44 MT": million tonnes. (From 1,000 on they are metric tonnes: "76,004 MT")
const TONNES = new RegExp(`(?<![\\d.,])(\\d{1,3}(?:\\.\\d+)?) ?(MT|एमटी)(?!\\w|${DEVA})`, "g");
// a longer number in words, which can't be read: "सवा दो करोड़", "दो सौ पचास करोड़", "twenty-five lakh"
const LONGER = new RegExp(`(?<!${DEVA})(?:${any(HI_NUMBERS)}|साढ़े|पौने) $|\\b(?:(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|hundred and)[ -]$`, "i");
// the first number of "12,000 से 15,000 करोड़", "between 10 and 15 lakh", "एक-एक लाख": the unit belongs to it, too
const FIRST = new RegExp(`(${HI_NUMBER}|${START}${DIGITS}|${EN_NUMBER})\\**\\s*(?:[-–—]|से|to|और|and|या|or)\\s*(?:₹|Rs\\.?|[$€£])?\\s*\\**$`, "i");

// The currencies: the sign before an amount, the word behind it, and the lowest and the highest price in rupees that can be true.
// (A dollar cost 92.2 to 93.9 rupees from 21 December 2026 to 1 January 2027, and 88.9 to 95 where the newspapers round it. For the
// others only the size is checked: a euro costs 1.06 to 1.16 dollars there, a won 0.00075, and nobody tells it for the pound)
const CURRENCIES = [
  { name: "रुपये", sign: "₹|\\bRs\\.?|\\bINR", word: "र[ुू]प(?:य[ेा]|ए|यों)|रु|rupees?" }, // ("132.93 करोड़ रु.")
  { name: "डॉलर", sign: "(?<![A-Z])(?:US)?\\$|\\bUSD", word: "(?:अमेरिकी )?डॉलर|(?:US )?dollars?", price: [88, 97] }, // (not "S$227,000", "Aus$1 billion")
  { name: "यूरो", sign: "€", word: "यूरो|euros?", price: [50, 200] },
  { name: "पाउंड", sign: "£", word: "पाउंड|pounds?", price: [50, 250] },
  { name: "वॉन", sign: "₩", word: "वॉन|won", price: [0.03, 0.15] },
].map((c) => ({ ...c, before: new RegExp(`(?:${c.sign}) ?\\**$`, "i"), behind: new RegExp(`^\\**[ -]?\\**(?:${c.word})(?!\\w|${DEVA})`, "i") }));
const [RUPEES, DOLLARS] = CURRENCIES;
// where the amount at..to of a text stands with its currency: { currency, from, to }
function withCurrency(s, at, to) {
  const before = s.slice(Math.max(0, at - 6), at);
  const after = s.slice(to, to + 20);
  const currency = CURRENCIES.find((c) => c.before.test(before)) || CURRENCIES.find((c) => c.behind.test(after));
  return { currency, from: at - (currency?.before.exec(before)?.[0].length || 0), to: to + (currency?.behind.exec(after)?.[0].length || 0) };
}

const nfc = (t) => String(t ?? "").normalize("NFC");
const plain = (s) => s.replace(/\*/g, "");
const numberOf = (s) => {
  const half = s.startsWith("साढ़े ") ? 0.5 : 0;
  const w = s.toLowerCase().replace(/^साढ़े /, "");
  if (/^\d/.test(w)) return Number(w.replace(/,/g, "")) + half;
  if (w in EN_NUMBERS) return EN_NUMBERS[w];
  return w.endsWith(" सौ") ? (HI_NUMBERS[w.slice(0, -3)] + half) * 100 : HI_NUMBERS[w] + half;
};
const unitOf = (s) => s.toLowerCase().split(/[ -]/).reduce((v, u) => v * (HI[u] || EN_SHORT[u] || EN_LETTER[u] || EN[u.replace(/s$/, "")] || 1), 1);
// All amounts of a text: [{ v: its value, at, as: how it is written, n: its number, unit, range: the first number when it is the
// second one of a range, currency, from, to: where it stands with its currency }]. Without a unit: amounts in digits only
// ("36,95,000", "1,000 tons", "₹500"), the first number of a range, and "1 लाख 20 हजार" (its two parts and the sum). The first number of a
// range can be in the list twice: "15,000 और 25,000 करोड़" can mean 15,000 crore or just 15,000
export function amounts(text) {
  const s = nfc(text);
  const out = [];
  if (!MAYBE.test(s)) return out;
  for (const re of AMOUNT) for (const m of s.matchAll(re)) out.push({ v: numberOf(m[1]) * unitOf(m[2] || m[3]), at: m.index, as: m[0], n: m[1], unit: m[2] || m[3] });
  for (const m of s.matchAll(TONNES)) out.push({ v: Number(m[1]) * 1e6, at: m.index, as: m[0], n: m[1], unit: m[2] });
  out.sort((x, y) => x.at - y.at);
  const all = [];
  for (const [i, x] of out.entries()) {
    const before = s.slice(Math.max(0, x.at - 40), x.at);
    if (LONGER.test(before)) continue;
    // "1 लाख 20 हजार", "1 crore 82 lakh": one amount ("1 लाख 11 हजार करोड़": the करोड़ belongs to both parts)
    const y = out[i + 1];
    const crore = y && !/[ -]/.test(x.unit) ? unitOf(y.unit.split(/[ -]/)[1] || "") : 1;
    if (y && /^\**\s+\**$/.test(s.slice(x.at + x.as.length, y.at)) && y.v / crore < unitOf(x.unit)) {
      all.push({ v: x.v * crore + y.v, at: x.at, as: s.slice(x.at, y.at + y.as.length) });
      x.part = y.part = true;
    }
    const m = FIRST.exec(before);
    if (m && numberOf(m[1]) <= numberOf(x.n)) {
      x.range = { v: numberOf(m[1]) * unitOf(x.unit), at: x.at - before.length + m.index, as: m[1], first: true };
      all.push(x.range);
    }
    all.push(x);
  }
  for (const x of all) if (x.part) delete x.unit;
  for (const m of s.matchAll(PLAIN)) {
    const x = all.find((y) => m.index >= y.at && m.index < y.at + y.as.length);
    if (x && !x.first) continue;
    const v = Number(m[0].replace(/,/g, ""));
    if (v >= 1e4 || /\d,\d/.test(m[0]) || withCurrency(s, m.index, m.index + m[0].length).currency) all.push({ v, at: m.index, as: m[0] });
  }
  for (const x of all) {
    Object.assign(x, withCurrency(s, x.at, x.at + x.as.length));
    x.said = plain(s.slice(x.from, x.to));
  }
  // "$3 to 3.5 million", "3 से 3.5 करोड़ डॉलर": the currency stands only once
  for (const x of all) if (x.range) x.currency = x.range.currency = x.currency || x.range.currency;
  return all;
}

// ---------- comparing amounts ----------
const figures = (v) => Number(v.toPrecision(6)).toExponential().replace(/e.*|\D/g, "").length; // (34.18 lakh has 4, 50 lakh has 1)
// one amount, perhaps in round figures: "37 लाख" is 36.95 lakh, but 341.8 lakh is not 335.90 lakh
const same = (a, b) => Math.abs(a - b) <= (Math.min(figures(a), figures(b)) > 2 ? 0.01 : 0.06) * Math.max(a, b);
const says = (list, v) => list.some((x) => same(x.v, v));
// the same figures, but 10, 100, … times as much: "74.4 million" and "74,49,957" (1 per cent, because one of them can be rounded)
const power = (a, b) => Math.round(Math.log10(b / a));
const tenfold = (a, b) => power(a, b) !== 0 && Math.abs(b / a / 10 ** power(a, b) - 1) <= 0.01;
const sameMoney = (x, y) => !x.currency || !y.currency || x.currency === y.currency;
// "74.4" and "74.5" are both short for 74.49957 (cut or rounded)
const isShort = (a, v) => { const step = 10 ** (Math.floor(Math.log10(v)) + 1 - figures(a)); return v - a < step && a - v <= step / 2; };
// who tells that y is right has to say exactly this: "$200 Mn" is no proof for 190 million dollars, "82.2 MT" none for 81.5 million tonnes
const proves = (list, y) => list.some((z) => sameMoney(y, z) && Math.abs(y.v - z.v) <= 0.01 * y.v && (isShort(z.v, y.v) || isShort(y.v, z.v)));
// only amounts with a unit are checked, but not "29 MT" (it can be 29 metric tonnes), and one letter can mean something else
// ("H-1B visa", "22K gold", "400m-deep gorge", but not "$30m" and "74.4M voters")
const canBeWrong = (x) => !!x.unit && !/^(?:MT|एमटी)$/.test(x.unit) && (x.unit.length > 1 || !!x.currency || (/[MB]/.test(x.unit) && figures(x.v) > 1));
// y stands alone in the bracket behind x: "32.13 million (32.13 lakh) voters", "55 million women (55 lakh)", "7.2 करोड़ पाउंड (₹72 करोड़ से ज्यादा)"
const OPENS = /^\**(?: [^\s()]+){0,2} ?\(\**(?:(?:करीब|लगभग|about|around|over|approx\.?|approximately|roughly|nearly|~) ?)?\**$/i;
const CLOSES = /^(?: से (?:ज्यादा|ज़्यादा|अधिक))?\**\)/;
const inBracket = (x, y, text) => y.from > x.to && OPENS.test(text.slice(x.to, y.from)) && CLOSES.test(text.slice(y.to));
// what one of a foreign currency costs when a story writes both: "7.2 करोड़ पाउंड (₹72 करोड़ से ज्यादा)" makes 10 rupees for a pound
const conversions = (text, list) => list.filter((x) => x.currency?.price).flatMap((x) => {
  const rupees = list.find((y) => y.currency === RUPEES && (inBracket(x, y, text) || inBracket(y, x, text)));
  return rupees ? [{ x, rupees, price: rupees.v / x.v }] : [];
});
const possible = ({ price: [low, high] }, price) => price >= low && price <= high;

// the texts by their places, so that the two languages can be compared: { h, "p0.1": the first point, q3: the fourth answer }
const placesOf = (side) => [["h", side.h], ...(side.p || []).flatMap((point, i) => point.map((t, j) => [`p${i}.${j}`, t])), ...(side.q || []).map((t, i) => [`q${i}`, t])];
const amountsByPlace = (side) => Object.fromEntries(placesOf(side).map(([place, t]) => [place, amounts(t)]));
const textsOf = (a) => ["hi", "en"].flatMap((lang) => placesOf(a[lang]).map(([place, t]) => ({ lang, place, text: nfc(t), list: amounts(t) })));

// The amounts that stand in a story with two sizes: [{ lang, x, y, sure }]. The article doesn't have x. y has the same figures and
// another size, and it is the same amount: it stands in the bracket next to x, or in the same sentence of the other language
// (or x is a headline's amount that stands nowhere in the story, and y the only one with its figures there).
// Five can tell that y is right: the article, the other language, the bracket, another sentence of the same language, and the
// price of the currency. Two of them have to agree, and when the article isn't one of them, x must stand in the story only once
// (or make a price that can't be true)
function conflicts(texts, source) {
  const out = [];
  for (const t of texts) for (const x of t.list) {
    const twin = texts.find((u) => u.lang !== t.lang && u.place === t.place)?.list || [];
    if (!canBeWrong(x) || says(source, x.v) || says(twin, x.v)) continue;
    const mine = texts.filter((u) => u.lang === t.lang && u !== t).flatMap((u) => u.list);
    const theirs = texts.filter((u) => u.lang !== t.lang).flatMap((u) => u.list);
    const alone = !says(theirs, x.v);
    // "एक करोड़ महिलाओं के खातों में पैसे", "Rs 10,000 sent to women's accounts": two amounts, because "1 crore women" stands in another sentence
    if (!alone && figures(x.v) < 2) continue;
    const once = alone && !says(mine, x.v) && t.list.filter((z) => !z.first && same(z.v, x.v)).length === 1;
    // (a small amount only with a unit or as money: "1,000 tons of fertilizer" tells nothing about a turnover of ₹1 crore)
    const isAmount = (y) => !y.first && !y.part && (y.v >= 1e4 || (y.v >= 1e3 && (y.unit || (x.currency && y.currency))));
    const fits = (y) => isAmount(y) && tenfold(x.v, y.v) && sameMoney(x, y);
    const bracket = t.list.find((y) => fits(y) && (inBracket(x, y, t.text) || inBracket(y, x, t.text)));
    // "2 लाख लोगों को 2 करोड़ रुपये": what stands here, too, is another amount. The other language can also say x in round figures
    // ("1 लाख से ज्यादा", "1.2 lakh"), or the crore only once ("1 लाख से 5 लाख करोड़", "₹1 lakh crore to ₹5 lakh crore")
    const rest = twin.filter((y) => !t.list.some((z) => z !== bracket && same(z.v, y.v)));
    const partners = rest.some((y) => y.v < 2 * x.v && x.v < 2 * y.v) ? [] : rest.filter((y) => fits(y) && !same(x.v, y.v * 1e7));
    const inStory = t.place === "h" && once && figures(x.v) > 1 && mine.some(fits) ? [...mine, ...theirs, ...source].filter(fits) : [];
    const [y, ...more] = bracket ? [bracket] : partners.length ? partners : inStory;
    if (!y || more.some((z) => !same(z.v, y.v))) continue;
    const article = proves(source, y);
    const other = proves(t.place === "h" ? theirs : twin, y);
    // "2.25 लाख वॉन (करीब 1.5 लाख रुपये)" makes 0.67 rupees for a won, 2.25 million make 0.067
    const priced = conversions(t.text, t.list).some((c) => c.x === x && !possible(x.currency, c.price) && possible(x.currency, c.rupees.v / y.v));
    const votes = [article, other, !!bracket, figures(y.v) > 1 && proves(mine, y), priced].filter(Boolean).length;
    out.push({ lang: t.lang, x, y, other: other && once, sure: votes > 1 && (article || once || (alone && priced)) });
  }
  // who wrote "44 लाख टन" for 44.07 million tonnes also wrote "5.7 लाख टन" for 5.74 million
  const mistake = (c) => [c.lang, c.x.unit, c.y.unit, power(c.x.v, c.y.v)].join();
  for (const c of out) c.sure ||= c.other && out.some((d) => d.sure && mistake(d) === mistake(c));
  return out;
}

// ---------- putting them right ----------
const short = (v, unit) => Number((v / unit).toPrecision(6)).toLocaleString("en-IN", { maximumFractionDigits: 4 });
const inHindi = (v, unit) => (/^(?:billion|bn|b|अरब|बिलियन)$/i.test(unit || "") && v >= 1e9 ? [short(v, 1e9), "अरब"] : v >= 1e12 ? [short(v, 1e12), "लाख करोड़"] : v >= 1e7 ? [short(v, 1e7), "करोड़"] : v >= 1e5 ? [short(v, 1e5), "लाख"] : [short(v, 1e3), "हजार"]);
const inEnglish = (v, unit, foreign) =>
  foreign || /million|billion|trillion|^[mb]n?$|^tn$|मिलियन|बिलियन|ट्रिलियन|अरब/i.test(unit || "")
    ? v >= 1e12 ? [short(v, 1e12), "trillion"] : v >= 1e9 ? [short(v, 1e9), "billion"] : v >= 1e6 ? [short(v, 1e6), "million"] : [short(v, 1e3), "thousand"]
    : v >= 1e12 ? [short(v, 1e12), "lakh crore"] : v >= 1e7 ? [short(v, 1e7), "crore"] : v >= 1e5 ? [short(v, 1e5), "lakh"] : [short(v, 1e3), "thousand"];
// all texts of one language, changed by fix(text, place)
function edit(side, fix) {
  const change = (t, place) => { const now = fix(nfc(t), place); return now === nfc(t) ? t : now; };
  side.h = change(side.h, "h");
  if (side.p) side.p = side.p.map((point, i) => point.map((t, j) => change(t, `p${i}.${j}`)));
  if (side.q) side.q = side.q.map((t, i) => change(t, `q${i}`));
}
const cut = (s, from, to, now = "") => s.slice(0, from) + now + s.slice(to);
const withoutBracket = (s, y) => cut(s, s.slice(0, s.lastIndexOf("(", y.from)).trimEnd().length, s.indexOf(")", y.to) + 1);
const fromTheEnd = (list) => [...list].sort((x, y) => y.at - x.at); // (so that the places of the others stay right)

// 1. "30 million jobs" → "30 lakh jobs"
function fixSizes(a, source) {
  const wrong = conflicts(textsOf(a), source).filter((c) => c.sure);
  if (!wrong.length) return [];
  const changes = [];
  const twins = { hi: amountsByPlace(a.en), en: amountsByPlace(a.hi) };
  for (const lang of new Set(wrong.map((c) => c.lang))) edit(a[lang], (text, place) => {
    let s = text;
    for (const x of fromTheEnd(amounts(text))) {
      // the same wrong amount can stand in other sentences, too, also without its currency (but "First installment of ₹10k" is right, also
      // when "10 thousand women" is wrong)
      const y = canBeWrong(x) && wrong.find((c) => c.lang === lang && c.x.v === x.v && (c.x.currency === x.currency || (figures(x.v) > 1 && sameMoney(c.x, x))))?.y;
      if (!y || says(twins[lang][place] || [], x.v)) continue;
      // the writer's own figures stay when they are the right amount, cut short or rounded: "74.4 million" for 74,49,957 becomes
      // "74.4 lakh", but "1.14 अरब" for 11.34 billion becomes "11.34 अरब"
      const moved = Number((x.v * 10 ** power(x.v, y.v)).toPrecision(6));
      const v = [y, ...source].some((z) => isShort(moved, z.v)) ? moved : y.v;
      const [n, unit] = lang === "hi" ? inHindi(v, y.unit) : inEnglish(v, y.unit, x.currency && x.currency !== RUPEES);
      // "6 से 7 करोड़ साल" → "60 से 70 लाख साल": both numbers change, when the other language has both ("6 to 7 million"). It is no range in
      // "fell in 2026 to $91 mn". Without the other one only the word can change: "10-15 million" → "10-15 lakh"
      const from = x.range && y.range && tenfold(x.range.v, y.range.v) ? short(x.range.v * 10 ** power(x.v, v), unitOf(unit)) : undefined;
      if (x.range && !from && n !== x.n) continue;
      const now = `${n}${x.as.split("**").length % 2 ? "" : "**"} ${unit}`;
      s = cut(s, x.at, x.at + x.as.length, now);
      if (from) s = cut(s, x.range.at, x.range.at + x.range.as.length, from);
      changes.push([plain(x.as), plain(now)]);
    }
    if (s === text) return text;
    // the bracket says the same again now: "32.13 lakh (32.13 lakh) voters", "34.18 lakh (lakh) hectares"
    const list = amounts(s);
    for (const y of fromTheEnd(list)) if (list.some((x) => x.v === y.v && sameMoney(x, y) && inBracket(x, y, s))) s = withoutBracket(s, y);
    return s.replace(new RegExp(`(${any(HI)}|${any(EN)})(\\**) ?\\(\\1\\)`, "gi"), "$1$2");
  });
  return changes;
}

// 2. Rupees that the AI worked out itself: "100 अरब डॉलर (करीब 8.3 लाख करोड़ रुपये)". It remembers a dollar of 80 to 85 rupees, and no
// newspaper of these days writes that (25 of their own 29 conversions have 90 to 95). Also an impossible price that only one
// language has: "7.2 करोड़ पाउंड (₹72 करोड़ से ज्यादा)". Rupees that the article has itself stay
function dropPrices(a, source) {
  const changes = [];
  for (const [lang, other] of [["hi", "en"], ["en", "hi"]]) {
    const twins = amountsByPlace(a[other]);
    const dropped = [];
    edit(a[lang], (text, place) => {
      let s = text;
      for (const { x, rupees, price } of conversions(text, amounts(text)).sort((c, d) => d.x.at - c.x.at)) {
        const remembered = x.currency === DOLLARS && price >= 79 && price < 88;
        const translated = says((twins[place] || []).filter((y) => sameMoney(y, rupees)), rupees.v);
        // (rupees that stand first are no conversion: "हर महीने ₹2,500 ($30)")
        if (rupees.at < x.at || says(source, rupees.v) || (!remembered && (translated || possible(x.currency, price)))) continue;
        const foreign = plain(s.slice(x.from, x.to));
        changes.push([plain(s.slice(x.from, s.indexOf(")", rupees.to) + 1)), foreign]);
        dropped.push({ x, rupees, foreign });
        s = withoutBracket(s, rupees);
      }
      return s;
    });
    // the same rupees in the headline: "4.7 करोड़ का फर्जीवाड़ा" → "56.4 लाख डॉलर का फर्जीवाड़ा" (the English headline says $5.6M)
    for (const { x, rupees, foreign } of dropped) {
      const text = nfc(a[lang].h);
      const z = amounts(text).find((y) => y.v === rupees.v && sameMoney(y, rupees));
      if (!z || !says(twins.h, x.v)) continue;
      a[lang].h = cut(text, z.from, z.to, foreign);
      changes.push([plain(text.slice(z.from, z.to)), foreign]);
    }
  }
  return changes;
}

// 3. A Hindi amount that lost its currency: "4 करोड़ का फंड बंद" for "$40M fund", or has a wrong one: "1 करोड़ रुपये के मुकदमे" for "$10 million
// lawsuit". Sure when the English sentence has this amount in dollars only, and so has the article or another Hindi sentence
const NAMED = new RegExp(CURRENCIES.map((c) => `${c.sign}|(?<!${DEVA})(?:${c.word})(?!${DEVA})`).join("|"), "i");
const currenciesOf = (list, v) => [...new Set(list.filter((x) => same(x.v, v)).map((x) => x.currency))];
function nameCurrencies(a, source) {
  const changes = [];
  const twins = amountsByPlace(a.en);
  const hindi = placesOf(a.hi).map(([place, t]) => ({ place, list: amounts(t) }));
  edit(a.hi, (text, place) => {
    let s = text;
    for (const x of fromTheEnd(amounts(text))) {
      const [currency, ...more] = currenciesOf(twins[place] || [], x.v);
      if (!currency?.price || more.length || x.first || x.part) continue;
      const article = currenciesOf(source, x.v);
      const elsewhere = currenciesOf(hindi.filter((t) => t.place !== place).flatMap((t) => t.list), x.v);
      if (article.some((c) => c !== currency) || ![...article, ...elsewhere].includes(currency)) continue;
      // (only when the sentence names no currency at all: in "20,000 से 30,000 डॉलर" nothing is missing)
      if (x.currency !== RUPEES && NAMED.test(s)) continue;
      const to = x.to + (currency.behind.exec(s.slice(x.to))?.[0].length || 0); // ("₹3.43 अरब डॉलर")
      const marks = (part) => (part.includes("**") ? "**" : ""); // (they stay: "**1 करोड़** रुपये")
      const amount = x.unit?.length === 1 ? inHindi(x.v).join(" ") : x.as; // ("30M ठुकराकर" → "3 करोड़ डॉलर ठुकराकर")
      const now = `${marks(s.slice(x.from, x.at))}${amount} ${currency.name}${marks(s.slice(x.at + x.as.length, to))}`;
      changes.push([plain(s.slice(x.from, to)), plain(now)]);
      s = cut(s, x.from, to, now);
    }
    return s;
  });
  return changes;
}

// Puts wrong amounts of a story right (a is changed). own: the article, in the source's own words; for a saved story the headline
// and the summary. Returns the changes: [[wrong, right], …]
export function fixAmounts(a, own) {
  if (!a?.hi || !a.en) return [];
  const source = amounts(own);
  return [...fixSizes(a, source), ...dropPrices(a, source), ...nameCurrencies(a, source)];
}

// What a story says about one amount in two ways, when nothing tells which one is right: [["7 करोड़", "7 million"], …]. Such a story has to
// be written again. (To be called after fixAmounts: that leaves only what can't be decided)
export function contradictions(a, own) {
  if (!a?.hi || !a.en) return [];
  const texts = textsOf(a);
  const out = conflicts(texts, amounts(own)).map((c) => [c.x, c.y]);
  for (const t of texts) {
    // "निर्यात 5 लाख करोड़ रुपये (860 अरब डॉलर)": 5.8 rupees for a dollar
    for (const { x, rupees, price } of conversions(t.text, t.list)) if (price < x.currency.price[0] / 3 || price > x.currency.price[1] * 3) out.push([x, rupees]);
    // "₹123,543" and "£123,543"
    const twin = t.lang === "hi" ? texts.find((u) => u.lang === "en" && u.place === t.place)?.list || [] : [];
    for (const x of t.list) { const y = twin.find((z) => z.v === x.v); if (y && !sameMoney(x, y) && currenciesOf(twin, x.v).length === 1) out.push([x, y]); }
  }
  const seen = new Set();
  return out.filter(([x, y]) => !seen.has(`${x.v} ${y.v}`) && seen.add(`${x.v} ${y.v}`) && seen.add(`${y.v} ${x.v}`)).map(([x, y]) => [x.said, y.said]);
}
