// The names of tehsils and towns: cleaned, with their Hindi name and their district.
import fs from "node:fs";
import { slug } from "../../lib/util.mjs";
import { sound } from "../../../src/assets/js/place.js";

// ---------- cleaning ----------
const OFFICE = "(?:City |Municipal )?Corporation|Municipal (?:Council|Committee|Board)|Municipality|Nagar ?(?:Panchayat|Palika Parishad|Palika|Parishad|Nigam)|Municipal Co-Operation|Town (?:Panchayat|Committee|Council)|Notified Area(?: Committee)?|Cantonment Board";
const BEFORE = new RegExp(`^(?:${OFFICE})[\\s,]+`, "i");
const AFTER = new RegExp(`\\s+(?:${OFFICE}|St|S\\.?T\\.?|NP|NPP|M\\.?C\\.?|M Corp\\.?|MB|TP|CT)$`, "i");
// offices of the government, not names: "Barasat-I" and "Barasat-II" (two blocks), "Bomdila Hq", "Bagra Circle", "Lakhipur Tc"
const PARTS = /[- ](?:I{1,3}|IV|V|Hq|Pt|Tc|(?:Revenue )?Circle|P\.S|C\.D\.Block)$/i;
const small = (w) => (w.length > 2 && w !== "SAS" && /[A-Z]{3}/.test(w) && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w);
// "Nagar Palika, Nainpur" -> "Nainpur", "BHOPALSAGAR" -> "Bhopalsagar", "Babain St" (sub-tehsil) -> "Babain",
// "Mirzapur-Cum-Vindhyachal" -> "Mirzapur"
export const nice = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[*`"\u0300-\u036f]/g, "")
    .replace(/\s*\([^)]*\)?/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(BEFORE, "")
    .replace(AFTER, "")
    .replace(PARTS, "")
    .replace(/^(Tribal Taluk Office|.* Industries Ltd\.?)\s*/, "")
    .replace(/\s*-\s*/g, "-")
    .replace(/(\s+H\/O\b|[- ]Cum[- ]|[,/]).*$/i, "")
    .replace(/^.*\sUrf\s+/i, "") // ("Bishunpur Urf Maharajganj": everybody says Maharajganj)
    .replace(/^[\s.,-]+|[\s,-]+$|(?<=[a-z])\.$/g, "")
    .replace(/\S+/g, small)
    .replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase())
    .replace(/(?<=\s)(And|Of|Da)(?=\s)/g, (w) => w.toLowerCase());

const OFFICE_HI = "नगर (?:पंचायत|पालिका परिषद|पालिका|परिषद|निगम)|नगरपालिका|नगरपरिषद|तहसील|उप ?तहसील|जिला|जिले|जनपद|ज़िला";
const NASAL = { "ङ": "कखगघ", "ञ": "चछजझ", "ण": "टठडढ", "न": "तथदधटठडढचछजझ", "म": "पफबभ" };
// the way newspapers write: "सम्भल" -> "संभल", no dots under letters except ड़ and ढ़; "" when it is no Hindi name
export function hindi(s) {
  const t = String(s || "")
    .normalize("NFC")
    .replace(/सादर$/, "सदर")
    .replace(/[*"'`\u200b-\u200f\ufeff]/g, "")
    .replace(/\s*\([^)]*\)?/g, " ")
    .replace(/ाै/g, "ौ")
    .replace(/([क-ह])\u093c/g, (m, c) => (c === "ड" || c === "ढ" ? m : c))
    .replace(/\u0901/g, "\u0902")
    .replace(/([ङञणनम])्([क-ह])/g, (m, a, b) => (NASAL[a].includes(b) ? "\u0902" + b : m))
    .replace(/([\u093e-\u094c])\1+/g, "$1")
    .replace(/ळ/g, "ल") // Marathi -> Hindi: "जळगाव" -> "जलगांव", "कोल्हापूर" -> "कोल्हापुर"
    .replace(/गाव(?= |$)/g, "गांव")
    .replace(/पूर(?= |$)/g, "पुर")
    .replace(/\s+/g, " ")
    .trim()
    .replace(new RegExp(`^(?:${OFFICE_HI})\\s+`), "")
    .replace(new RegExp(`\\s+(?:${OFFICE_HI}|\\d+)$`), "")
    .replace(/\s+सह\s.*$|^.*\sउर्फ\s+/g, "")
    .replace(/्(?=[ -]|$)/g, "")
    // the government's lists often have no dot: "रतनगढ" -> "रतनगढ़", "नलखेडा" -> "नलखेड़ा", "बडौदा" -> "बड़ौदा" (see dots)
    .replace(/गढ(?!\u093c)/g, "गढ\u093c")
    .replace(/(खे|वा|पा)ड(?=[ाी](?:[ -]|$))/g, "$1ड\u093c")
    .replace(/बड(?=[ाीौो]|वा|गां)/g, "बड\u093c")
    .replace(/\s*-\s*/g, "-")
    .trim();
  return /^[\u0900-\u097f .-]+$/.test(t) && /[क-ह]/.test(t) ? t : "";
}

export function letters(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}
// Does the Hindi name belong to the English one? (the same consonants, or nearly; "West Delhi" = "पश्चिमी दिल्ली")
const SIDE = /\b(north|south|east|west|central|new)\b/gi;
const SIDE_HI = /(?<=^| |-)(उत्तरी?|दक्षिणी?|पूर्वी?|पश्चिमी?|मध्य|नई|नया|न्यू)(?= |-|$)/g;
export function belongs(en, hi) {
  const [a, b] = hi.search(SIDE_HI) >= 0 ? [sound(en.replace(SIDE, "")), sound(hi.replace(SIDE_HI, ""))] : [sound(en), sound(hi)];
  return letters(a, b) <= Math.max(1, Math.floor(Math.max(a.length, b.length) / 4));
}

// The dot that the English name shows with an "r": "केकडी" is Kekri, so it is "केकड़ी"; "डीडवाना" (Didwana) stays
export function dots(hi, en) {
  for (const { index } of [...hi.matchAll(/(?<=[^ ं्-])[डढ](?![\u093c्])/g)].reverse()) {
    const t = `${hi.slice(0, index + 1)}\u093c${hi.slice(index + 1)}`;
    if (letters(sound(t), sound(en)) < letters(sound(hi), sound(en))) hi = t;
  }
  return hi;
}

// "Srinagar South" when only "Srinagar" is known in Hindi
const LAST = { north: "उत्तर", south: "दक्षिण", east: "पूर्व", west: "पश्चिम", rural: "ग्रामीण", urban: "शहरी", city: "सिटी", sadar: "सदर", town: "टाउन", road: "रोड", kalan: "कलां", khurd: "खुर्द" };
export function withLast(en, hindiOf) {
  const [, first, last] = /^(.+) (\w+)$/.exec(en) || [];
  const hi = LAST[last?.toLowerCase()] && hindiOf(first);
  return hi ? `${hi} ${LAST[last.toLowerCase()]}` : "";
}

// Several sources write a Hindi name in different ways: the one with the most weight behind it wins.
// offers = [[weight, name, it stands beside the English name in the official list], …], the most trusted source first
export const looseHindi = (s) => s.normalize("NFD").replace(/[\u093c\s-]/g, "").replace(/ी/g, "ि").replace(/ू/g, "ु").replace(/ई/g, "इ").replace(/ऊ/g, "उ");
export function bestHindi(en, offers) {
  const votes = new Map();
  for (const [weight, name, sure] of offers) {
    if (!name || !(sure || belongs(en, name))) continue;
    const k = looseHindi(name);
    const v = votes.get(k) || { name, sum: sound(name) === sound(en) ? 1 : 0 };
    v.sum += weight;
    votes.set(k, v);
  }
  return [...votes.values()].sort((a, b) => b.sum - a.sum)[0]?.name || "";
}

// ---------- by hand ----------
const HAND = JSON.parse(fs.readFileSync(new URL("by-hand.json", import.meta.url), "utf8"));
const byHand = Object.fromEntries(["hindi", "districts", "km"].map((what) => [what, new Map(Object.entries(HAND[what]).flatMap(([s, o]) => Object.entries(o).map(([en, x]) => [`${s}/${slug(en)}`, x])))]));
export const hindiByHand = (s, en) => byHand.hindi.get(`${s}/${slug(en)}`) || "";
export const townByHand = (s, en) => (byHand.districts.has(`${s}/${slug(en)}`) ? `${s}/${byHand.districts.get(`${s}/${slug(en)}`)}` : "");
export const newName = (s, en) => HAND.names[s]?.[en] || en;
export const townSize = (s, en) => byHand.km.get(`${s}/${slug(en)}`) || 0;
export const townsByHand = Object.entries(HAND.districts).flatMap(([s, o]) => Object.entries(o).map(([en, d]) => ({ en, key: `${s}/${d}` })));

// ---------- one list of tehsils and towns ----------
// (a place = { s, d, en, hi, kind: 1 tehsil + 2 town, people, lat, lon })
export class Places {
  constructor() {
    this.list = [];
    this.byName = new Map(); // "rj/jaipur/sanganer"
  }
  add(p) {
    const k = slug(p.en);
    if (!k || !p.s || !p.d) return null;
    const key = `${p.s}/${p.d}/${k}`;
    const old = this.byName.get(key) || this.like(p);
    if (!old) {
      this.byName.set(key, p);
      this.list.push(p);
      return p;
    }
    old.kind |= p.kind;
    old.people = Math.max(old.people || 0, p.people || 0);
    old.lat ??= p.lat;
    old.lon ??= p.lon;
    old.offers.push(...p.offers);
    return old;
  }
  // the same place in another spelling ("Sangariya" / "Sangaria"): the same sound in the same district
  like(p) {
    this.bySound ||= new Map();
    const k = `${p.s}/${p.d}/${sound(p.en)}`;
    const old = this.bySound.get(k);
    if (!old) this.bySound.set(k, p);
    return old && sound(p.en).length > 3 ? old : undefined;
  }
}
