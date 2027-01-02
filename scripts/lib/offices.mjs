// Who holds which office? The AI learned it long ago, and its memory slips into the stories: "Bihar Deputy CM Samrat
// Choudhary", although the newspaper itself writes "CM सम्राट चौधरी". Nobody has to keep a list of ministers for this: the
// headlines and summaries of the newspapers in the database name the office themselves (in the week before 2 January
// 2027 he is "CM" 92 times and never anything else). When they agree, our texts get the newspapers' office.
//
// Only what is sure is changed: the same person (first and last name, compared by their sound), an office that excludes
// the other one (Chief Minister / Deputy Chief Minister / a minister / former Chief Minister …), and only by what the
// newspapers wrote in the days around the story, because offices change.
import { sound } from "../../src/assets/js/place.js";
import { STATES } from "./places.mjs";
import { plain } from "./util.mjs";

const AROUND = 72 * 3600e3; // the newspapers' words up to 3 days before and after the story
const [ENOUGH, PAPERS, AGREE] = [5, 2, 0.9]; // at least 5 of their texts, from 2 newspapers, and 9 of 10 say the same …
const ODD = 1; // … and at most one says what our text says (a new Chief Minister has the new office only in a few texts at first)

// ("president" only in Hindi, where a राष्ट्रपति is no president of a party or a temple board)
const OFFICES = {
  cm: { en: "chief minister|cm", hi: "मुख्य ?मंत्री|सी ?एम|CM" },
  pm: { en: "prime minister|pm", hi: "प्रधान ?मंत्री|पी ?एम|PM" },
  president: { hi: "राष्ट्रपति" },
  minister: { en: "minister", hi: "मंत्री" },
};
// What our texts write > what the newspapers write: only these mistakes are put right. ("RLD president" and "minister" can
// be the same person, "CM Awas Yojana" and "PM Awas Yojana" are two schemes)
const MISTAKES = new Set(
  ["minister>cm", "minister>deputy cm", "deputy cm>cm", "cm>deputy cm", "cm>former cm", "former cm>cm", "pm>former pm", "former pm>pm", "president>former president", "former president>president"],
);
const FORMER = { en: "former|ex", hi: "पूर्व" };
const DEPUTY = { en: "deputy|dy\\.?", hi: "उप|डिप्टी" };
// (the text tells the time already: "ousted PM Sheikh Hasina", "long-serving Chief Minister Nitish Kumar stepped down")
const THEN = { en: /\b(?:then|late|ousted|deposed|removed|long-serving|erstwhile|outgoing|toppled|first)\s(?:[\w.]+\s){0,2}$/i, hi: /(?:तत्कालीन|दिवंगत|अपदस्थ|अपदस्त|हटाई गई|हटाए गए|निवर्तमान|पहले|पहली)\s(?:[\u0900-\u0963]+\s){0,2}$/ };
const LANGS = ["en", "hi"];
const WORD = { en: "\\p{Lu}[\\p{L}.'’-]*", hi: "[\\u0900-\\u0963]+\\.?(?:[\\u0900-\\u0963]+\\.?)?" };
const TITLE = { en: "(?:(?:Dr|Shri|Smt|Mr|Ms|Mrs|Prof)\\.? )?", hi: "(?:(?:डॉ|डॉक्टर|श्री|श्रीमती|सुश्री|प्रो)\\.? )?" };
const anyCase = (words) => words.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`); // (a name begins with a capital letter, so the "i" flag is no use)
// "former Bihar CM **Nitish Kumar**": former, up to two words, deputy, the office; behind it perhaps a first and a last name
const MENTION = Object.fromEntries(
  LANGS.map((l) => {
    const words = (w) => (l === "en" ? anyCase(w) : w);
    const offices = Object.entries(OFFICES).flatMap(([k, o]) => (o[l] ? [`(?<${k}>${words(o[l])})`] : []));
    const between = l === "en" ? "(?:(?!Former|Ex|Deputy|Dy|Chief|Prime|Vice)\\p{Lu}[\\p{L}]+ ){0,2}" : "(?:(?!(?:ने|के|की|का|को|से|और|में|पूर्व|उप|डिप्टी) )[\\u0900-\\u0963]+ )?";
    return [l, new RegExp(
      `(?<![\\p{L}\\p{M}-])(?<former>(?:${words(FORMER[l])})[- ])?(?<between>${between})(?<deputy>(?:${words(DEPUTY[l])})[- ]?)?(?<office>${offices.join("|")})(?![\\p{L}\\p{M}])` +
        `(?:(?=,?\\*{0,2} \\*{0,2}(?<name>${TITLE[l]}${WORD[l]} ${WORD[l]}))|)`,
      "gu",
    )];
  }),
);
// One sound for a name in both languages: "सम्राट चौधरी" = "Samrat Chaudhary", "शुभेंदु" = "Suvendu"
const heard = (w) => sound(w.replace(/सिंह/g, "सिंघ").replace(/c(?=[eiy])/gi, "s")).replace(/v/g, "b");
const personOf = (name, l) => name.replace(new RegExp(`^${TITLE[l]}`), "").replace(/\*/g, "").split(" ").map(heard).join(" ");
const langOf = (t) => (/[\u0900-\u097f]/.test(t) ? "hi" : "en");

// The offices in a text: [{ office: "deputy cm", who: "smrt cdr" ("" = no name behind it), at, length, … }]
const offices = (text, l) =>
  [...text.matchAll(MENTION[l])].map((m) => {
    const g = m.groups;
    const office = Object.keys(OFFICES).find((k) => g[k] !== undefined);
    return { office: `${g.former ? "former " : ""}${g.deputy ? "deputy " : ""}${office}`, who: g.name ? personOf(g.name, l) : "", at: m.index, length: m[0].length, g };
  });

// … in any text: [{ office: "deputy cm", who }]
export function officesIn(text) {
  const list = LANGS.flatMap((l) => offices(plain(text), l));
  // ("CM Samrat Choudhary" is found by the Hindi rules, too, but without the name: that is the same mention)
  const isPart = (x) => !x.who && list.some((y) => y.who && y.at <= x.at && x.at < y.at + y.length);
  return list.filter((x) => !isPart(x)).map(({ office, who }) => ({ office, who }));
}

// What the newspapers wrote: person -> [{ office, at (time), paper }], once for each text
export function learnOffices(stories) {
  const learned = new Map();
  const seen = new Set();
  for (const s of stories) {
    for (const t of [s.t, s.x]) {
      if (!t || seen.has(t)) continue;
      seen.add(t);
      const said = new Map(offices(plain(t), langOf(t)).map((x) => [`${x.who}|${x.office}`, x]));
      for (const { who, office } of said.values()) if (who) (learned.get(who) || learned.set(who, []).get(who)).push({ office, at: s.p, paper: s.pub?.en });
    }
  }
  return learned;
}
// The office that the newspapers agree on in the days around `at`, when our text has a wrong one ("" = nothing is sure)
function rightOffice(learned, { who, office: ours }, at) {
  const said = (learned.get(who) || []).filter((x) => Math.abs(x.at - at) <= AROUND);
  if (!said.length) return "";
  const count = new Map();
  for (const x of said) count.set(x.office, (count.get(x.office) || 0) + 1);
  const [office, n] = [...count].sort((a, b) => b[1] - a[1])[0];
  const sure = n >= ENOUGH && n >= AGREE * said.length && (count.get(ours) || 0) <= ODD && new Set(said.map((x) => x.paper)).size >= PAPERS;
  return sure && MISTAKES.has(`${ours}>${office}`) ? office : "";
}

const STATE_NAMES = Object.values(STATES);
const ofState = (words, l) => STATE_NAMES.some((s) => words.endsWith(l === "en" ? s.en : `${s.hi} के`) || words === s.hi);
const SMALL = new Set("state by and of with for to that from as while when after where के और में व कि से ने तथा पर राज्य".split(" "));
// May this office be changed? "Health Minister Brajesh Pathak" can be Deputy Chief Minister, too: only "Bihar minister" and a
// bare "Minister" say that somebody is no more than that. And "then CM" is right as it is
function isOpen(x, text, l) {
  const before = text.slice(0, x.at).replace(/\*/g, "") + x.g.between;
  if (THEN[l].test(before)) return false;
  if (x.office !== "minister") return true;
  const words = before.trimEnd();
  if (!x.who) return ofState(words, l) || /(?:^|[^\p{L}])the$/iu.test(words) || (l === "hi" && !words && /^ (?:ने|का|की|के|को)(?![\p{L}\p{M}])/u.test(text.slice(x.at + x.length)));
  return !words || /[.,;:।!?()'"‘’“”]$/.test(words) || SMALL.has(words.split(" ").at(-1).toLowerCase()) || ofState(words, l);
}

// "Deputy CM" -> "CM", "Bihar minister" -> "Bihar Chief Minister", "Bihar CM" -> "former Bihar CM"
function write(office, { g, office: ours }, l) {
  const en = l === "en";
  const word = ours === "minister" ? (en ? "Chief Minister" : "मुख्यमंत्री") : g.office;
  const deputy = !office.startsWith("deputy") ? "" : en ? "Deputy " : /मंत्री/.test(word) ? "उप" : "डिप्टी ";
  const former = !office.startsWith("former") ? "" : en ? "former " : "पूर्व ";
  return STATE_NAMES.some((s) => s[l] === g.between.trim()) ? former + g.between + deputy + word : g.between + former + deputy + word;
}

const textsOf = (v) => [v.h, ...v.q, ...(v.p || []).map(([, t]) => t)];
const NAME = new RegExp(`(?<![\\p{L}\\p{M}.])(?=(${WORD.en} ${WORD.en}))`, "gu");

// Puts the offices in a story's texts right. Returns the changes: [["Bihar Deputy CM", "Bihar CM"], …]
export function fixOffices(s, learned) {
  const wrong = new Map(); // "smrt cdr|deputy cm" -> "cm"
  const found = LANGS.flatMap((l) => textsOf(s.a[l]).flatMap((t) => offices(t, l).map((x) => ({ ...x, open: isOpen(x, t, l) }))));
  for (const x of found) {
    const right = x.who && x.open && rightOffice(learned, x, s.p);
    if (right) wrong.set(`${x.who}|${x.office}`, right);
  }
  if (!wrong.size) return [];
  // (a person has a name in the English version, too: "मंत्री बनने के बाद" is nobody; and what the newspaper says itself stays)
  const names = new Set(textsOf(s.a.en).flatMap((t) => [...t.replace(/\*/g, "").matchAll(NAME)].map((m) => personOf(m[1], "en"))));
  const own = new Set([s.t, s.x].filter(Boolean).flatMap((t) => offices(plain(t), langOf(t)).map((x) => `${x.who}|${x.office}`)));
  for (const k of wrong.keys()) if (own.has(k)) wrong.delete(k);
  // "Bihar minister warns criminals": the same person without the name, when the story names nobody else with this office
  for (const office of ["minister", "deputy cm"]) {
    const holders = new Set(found.filter((x) => x.office === office && names.has(x.who)).map((x) => wrong.get(`${x.who}|${office}`) || ""));
    if (holders.size === 1 && !holders.has("")) wrong.set(`|${office}`, [...holders][0]);
  }
  const changes = new Map();
  for (const l of LANGS) {
    const put = (t) => {
      let out = "";
      let from = 0;
      for (const x of offices(t, l)) {
        const right = wrong.get(`${names.has(x.who) ? x.who : ""}|${x.office}`);
        if (!right || !isOpen(names.has(x.who) ? x : { ...x, who: "" }, t, l)) continue;
        const old = t.slice(x.at, x.at + x.length);
        const words = write(right, x, l);
        changes.set(old, words);
        out += t.slice(from, x.at) + (x.at ? words : words[0].toUpperCase() + words.slice(1));
        from = x.at + x.length;
      }
      return out + t.slice(from);
    };
    const v = s.a[l];
    v.h = put(v.h);
    v.q = v.q.map(put);
    if (v.p) v.p = v.p.map(([label, t]) => [label, put(t)]);
  }
  return [...changes];
}
