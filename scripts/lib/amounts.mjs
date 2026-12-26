// Big amounts. In about 1 of 100 stories with lakhs, crores or millions the AI makes one of them 10 or 100 times too big or
// too small in one of its two languages: "30 लाख नौकरियां" became "30 million jobs", "$16.8 billion" became "1.68 अरब डॉलर".
// The same sentence in the other language and the article have the right amount, so no AI is needed to put it right.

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
// a longer number in words, which can't be read: "सवा दो करोड़", "दो सौ पचास करोड़", "twenty-five lakh"
const LONGER = new RegExp(`(?<!${DEVA})(?:${any(HI_NUMBERS)}|साढ़े|पौने) $|\\b(?:(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|hundred and)[ -]$`, "i");
// the first number of "12,000 से 15,000 करोड़", "between 10 and 15 lakh", "एक-एक लाख": the unit belongs to it, too
const FIRST = new RegExp(`(${HI_NUMBER}|${START}${DIGITS}|${EN_NUMBER})\\**\\s*(?:[-–—]|से|to|और|and|या|or)\\s*(?:₹|Rs\\.?|[$€£])?\\s*\\**$`, "i");

const numberOf = (s) => {
  const half = s.startsWith("साढ़े ") ? 0.5 : 0;
  const w = s.toLowerCase().replace(/^साढ़े /, "");
  if (/^\d/.test(w)) return Number(w.replace(/,/g, "")) + half;
  if (w in EN_NUMBERS) return EN_NUMBERS[w];
  return w.endsWith(" सौ") ? (HI_NUMBERS[w.slice(0, -3)] + half) * 100 : HI_NUMBERS[w] + half;
};
const unitOf = (s) => s.toLowerCase().split(/[ -]/).reduce((v, u) => v * (HI[u] || EN_SHORT[u] || EN_LETTER[u] || EN[u.replace(/s$/, "")]), 1);
// All amounts of a text: [{ v: its value, at, as: how it is written, n: its number, unit, range }]. Without a unit: amounts in
// digits only ("36,95,000"), the first number of a range, and "1 लाख 20 हजार" (its two parts and the sum). The first number
// of a range is in the list twice when it is a big one: "15,000 और 25,000 करोड़" can mean 15,000 crore or just 15,000
export function amounts(text) {
  const s = String(text ?? "").normalize("NFC");
  const out = [];
  for (const re of AMOUNT) for (const m of s.matchAll(re)) out.push({ v: numberOf(m[1]) * unitOf(m[2] || m[3]), at: m.index, as: m[0], n: m[1], unit: m[2] || m[3] });
  out.sort((x, y) => x.at - y.at);
  const all = [];
  for (const [i, x] of out.entries()) {
    const before = s.slice(Math.max(0, x.at - 40), x.at);
    if (LONGER.test(before)) continue;
    // "1 लाख 20 हजार", "1 crore 82 lakh": one amount
    const y = out[i + 1];
    if (y && /^\**\s+\**$/.test(s.slice(x.at + x.as.length, y.at)) && y.v < unitOf(x.unit)) {
      all.push({ v: x.v + y.v, at: x.at, as: s.slice(x.at, y.at + y.as.length) });
      x.part = y.part = true;
    }
    const m = FIRST.exec(before);
    x.range = !!m && numberOf(m[1]) <= numberOf(x.n);
    if (x.range) all.push({ v: numberOf(m[1]) * unitOf(x.unit), at: x.at - before.length + m.index, as: m[1], first: true });
    all.push(x);
  }
  for (const x of all) if (x.part) delete x.unit;
  for (const m of s.matchAll(PLAIN)) {
    const v = Number(m[0].replace(/,/g, ""));
    const x = all.find((y) => m.index >= y.at && m.index < y.at + y.as.length);
    if (v >= 1e4 && (!x || x.first)) all.push({ v, at: m.index, as: m[0] });
  }
  return all;
}

// ---------- one of two is wrong ----------
const near = (a, b) => Math.abs(a - b) <= 0.06 * Math.max(a, b); // ("37 लाख" for 36.95 lakh)
const digits = (v) => Number(v.toPrecision(6)).toExponential().replace(/e.*/, "");
const tenfold = (a, b) => digits(a) === digits(b) && !near(a, b); // the same digits, but 10, 100, … times as much
// what is never changed: small amounts (they are mostly written in digits, and those are not read: "₹5,000"), and one
// letter that can mean something else ("H-1B visa", "22K gold", "400m-deep gorge")
const canBeWrong = (x) => x.unit?.length > 1 && x.v >= 1e4;
const short = (v, unit) => Number((v / unit).toPrecision(6)).toLocaleString("en-IN", { maximumFractionDigits: 4 });
const inHindi = (v, unit) => (/^(?:billion|bn|b|अरब|बिलियन)$/i.test(unit || "") && v >= 1e9 ? [short(v, 1e9), "अरब"] : v >= 1e12 ? [short(v, 1e12), "लाख करोड़"] : v >= 1e7 ? [short(v, 1e7), "करोड़"] : v >= 1e5 ? [short(v, 1e5), "लाख"] : [short(v, 1e3), "हजार"]);
const inEnglish = (v, unit, foreign) =>
  foreign || /million|billion|trillion|^[mb]n?$|^tn$|मिलियन|बिलियन|ट्रिलियन|अरब/i.test(unit || "")
    ? v >= 1e12 ? [short(v, 1e12), "trillion"] : v >= 1e9 ? [short(v, 1e9), "billion"] : v >= 1e6 ? [short(v, 1e6), "million"] : [short(v, 1e3), "thousand"]
    : v >= 1e12 ? [short(v, 1e12), "lakh crore"] : v >= 1e7 ? [short(v, 1e7), "crore"] : v >= 1e5 ? [short(v, 1e5), "lakh"] : [short(v, 1e3), "thousand"];

// "32.13 million (32.13 lakh) voters": the same amount twice, one of them in brackets
const SIGN = "(?:₹|Rs\\.? ?|[$€£])?";
const inBrackets = (x, y, text) => new RegExp(`^\\** ?\\(\\**${SIGN}$`).test(x.at < y.at ? text.slice(x.at + x.as.length, y.at) : text.slice(y.at + y.as.length, x.at));
// the texts by their places, so that the two languages can be compared: { h, "p0.1": the first point, q3: the fourth answer }
const placesOf = (side) => [["h", side.h], ...(side.p || []).flatMap((point, i) => point.map((t, j) => [`p${i}.${j}`, t])), ...(side.q || []).map((t, i) => [`q${i}`, t])];

// Puts wrong amounts of a story right (a is changed). own: the article, in the source's own words. An amount is wrong when
// the same sentence of the other language has it 10, 100, … times bigger or smaller, and the article agrees with that one
// only. Returns the changes: [[wrong, right], …]
export function fixAmounts(a, own) {
  if (!a?.hi || !a.en) return [];
  const source = amounts(own);
  if (!source.length) return [];
  const known = (v) => source.some((x) => near(x.v, v));
  const read = (side) => placesOf(side).map(([place, t]) => ({ place, text: String(t ?? "").normalize("NFC"), list: amounts(t) }));
  const found = { hi: read(a.hi), en: read(a.en) };
  const wrong = { hi: [], en: [] }; // [{ v: the wrong value, right: the other language's amount }]
  for (const [lang, other] of [["hi", "en"], ["en", "hi"]]) {
    const twins = Object.fromEntries(found[other].map((x) => [x.place, x.list]));
    for (const { place, text, list } of found[lang]) {
      const there = twins[place] || [];
      for (const x of list) {
        // (the other language can say it in round figures: "1 लाख से ज्यादा", "1.2 lakh")
        if (!canBeWrong(x) || known(x.v) || there.some((y) => y.v < 2 * x.v && x.v < 2 * y.v)) continue;
        // ("1 लाख से 5 लाख करोड़" and "₹1 lakh crore to ₹5 lakh crore": the crore stands only once)
        const right = there.find((y) => tenfold(x.v, y.v) && !near(x.v, y.v * 1e7) && known(y.v));
        if (!right) continue;
        // "2 लाख लोगों को 2 करोड़ रुपये": the right one stands here, too, so this is another amount
        if (list.some((y) => near(y.v, right.v) && !inBrackets(x, y, text))) continue;
        wrong[lang].push({ v: x.v, right });
      }
    }
  }
  const changes = [];
  for (const lang of ["hi", "en"]) {
    if (!wrong[lang].length) continue;
    // the same wrong amount can stand in other sentences, too
    const fix = (text) => {
      let s = String(text ?? "").normalize("NFC");
      let changed = false;
      for (const x of amounts(s).sort((p, q) => q.at - p.at)) {
        const w = canBeWrong(x) && wrong[lang].find((y) => y.v === x.v);
        if (!w) continue;
        const after = s.slice(x.at + x.as.length);
        const foreign = /[$€£]\s*$/.test(s.slice(0, x.at)) || /^\**\s*(?:US )?(?:dollar|euro|pound)/i.test(after);
        const [n, unit] = lang === "hi" ? inHindi(w.right.v, w.right.unit) : inEnglish(w.right.v, w.right.unit, foreign);
        if (x.range && n !== x.n) continue; // ("3 से 3.5 करोड़" can't become "3 से 35 लाख")
        const now = `${n}${x.as.split("**").length % 2 ? "" : "**"} ${unit}`;
        s = s.slice(0, x.at) + now + after;
        const same = `${n.replace(".", "\\.")} ${unit}`;
        s = s.replace(new RegExp(`(${same}\\**) ?\\(\\**(?:${SIGN}${same}|${unit})\\**\\)`), "$1"); // (the bracket says the same now)
        changes.push([x.as.replace(/\*/g, ""), now.replace(/\*/g, "")]);
        changed = true;
      }
      return changed ? s : text;
    };
    const side = a[lang];
    side.h = fix(side.h);
    if (side.p) side.p = side.p.map((point) => point.map(fix));
    if (side.q) side.q = side.q.map(fix);
  }
  return changes;
}
