// One standard spelling for every state and district, so news and the reader's place match; and where a story happened:
// in which lists it is (locate), and what the website says about it (shownPlace).
import path from "node:path";
import { foldText } from "../../src/assets/js/search.js";
import { ROOT, config, readJSON, slug } from "./util.mjs";

const places = config("places.json");
export const STATES = places.states;
export const DISTRICTS = places.districts; // { up: { agra: { en, hi } } }: the one list of districts, key = part of the page address
export const ALIASES = places.districtAlias; // other spellings: { up: { allahabad: "prayagraj" } }
export const COVERED = places.covered;
const MOVED = places.moved;

const stateByKey = new Map();
for (const [code, s] of Object.entries(STATES)) {
  stateByKey.set(code, code);
  stateByKey.set(slug(s.en), code);
  stateByKey.set(slug(s.hi), code);
  for (const iso of s.iso || []) stateByKey.set(iso.toLowerCase(), code);
  for (const a of s.aliases || []) stateByKey.set(a, code);
}
stateByKey.set("uttaranchal", "uk");
stateByKey.set("orissa", "od");

// "Uttar Pradesh" / "IN-UP" / "up" -> "up"
export function stateCode(s) {
  if (!s) return "";
  const k = String(s).trim().toLowerCase();
  return stateByKey.get(k) || stateByKey.get(slug(s)) || "";
}

// "जयपुर" -> "jaipur", for every state
const byHindi = Object.fromEntries(Object.entries(DISTRICTS).map(([s, list]) => [s, Object.fromEntries(Object.entries(list).map(([k, d]) => [slug(d.hi), k]))]));
// one spelling -> the district's key, "" when it is no district of this state
function oneDistrict(state, k) {
  const alias = ALIASES[state] || {};
  if (alias["*"]) return alias["*"];
  const d = alias[k] || byHindi[state]?.[k] || k;
  return DISTRICTS[state]?.[d] ? d : "";
}

// District in a state -> its key ("Kanpur" in UP -> "kanpur-nagar"; any Delhi district -> "delhi").
// "" for a name that is no district of this state ("New Delhi" in UP): such news stays news of the state.
export const districtSlug = (state, name) => districtsIn(state, name)[0] || "";
// All districts in a name: "Jaipur and Kota", "Churu, Deeg, Karauli", "साहिबगंज और पाकुड़"
function districtsIn(state, name) {
  const whole = slug(name);
  if (!whole) return [];
  const one = oneDistrict(state, whole); // first the whole name: "Lahaul and Spiti" is one district
  if (one) return [one];
  const w = whole.split("-");
  const found = [];
  for (let i = 0; i < w.length; ) {
    let j = w.length;
    while (j > i && !oneDistrict(state, w.slice(i, j).join("-"))) j--;
    if (j > i) found.push(oneDistrict(state, w.slice(i, j).join("-")));
    i = Math.max(j, i + 1);
  }
  return found.length > 1 || w.includes("and") ? [...new Set(found)] : [];
}

export const districtName = (state, d, lang) => DISTRICTS[state]?.[d]?.[lang] || "";

// ---------- the site's own lists of towns ----------
// src/assets/geo/names has the towns and tehsils of every district (no villages), most of them with a Hindi name. They are
// found by both names, and spellings are folded as in the search ("Billari" = "Bilari", "Bihar Sharif" = "Biharsharif").
const fold = (name) => foldText(name).replace(/ /g, "");
const lists = {}; // state -> Map(name -> [{ d: "khordha", en: "Bhubaneswar", hi: "भुवनेश्वर" }]), read when it is needed first
function placesNamed(s, name) {
  if (!lists[s]) {
    const list = (lists[s] = new Map());
    const towns = readJSON(path.join(ROOT, `src/assets/geo/names/state-${s}.json`), {});
    for (const [d, n] of Object.entries(DISTRICTS[s] || {}))
      for (const [en, hi] of [[n.en, n.hi], ...(towns[d] || [])])
        for (const k of new Set([fold(en), fold(hi)])) if (k) (list.get(k) || list.set(k, []).get(k)).push({ d, en, hi });
  }
  return lists[s].get(fold(name)) || [];
}

// Tehsils and towns that belong to another district today: "hisar/hansi" -> "hansi" (d for all others). Hisar itself stays in its
// district, also when the AI names the tehsil Hansi with it; so do "Shajapur and Susner", and the village Piprarhi in the tehsil Sitamarhi
const MOVED_TO = new Map(Object.entries(MOVED).flatMap(([s, list]) => Object.entries(list).map(([k, d]) => [[s, k.split("/")[0], fold(k.split("/")[1])].join("/"), d])));
function districtNow(s, d, town, tehsil) {
  if (districtsIn(s, town).includes(d) || [town, tehsil].some((x) => x && placesNamed(s, x).some((p) => p.d === d))) return d;
  return [town, tehsil].map((x) => x && MOVED_TO.get(`${s}/${d}/${fold(x)}`)).find(Boolean) || d;
}

// ---------- in which lists a story is ----------
const isIndia = (c) => !c || /^(india|bharat|भारत|इंडिया|in)$/i.test(c.trim());
// The key of a tehsil or town, in English letters. When the AI gave its name only in Hindi, the lists know the English one
// ("बैरिया" in Ballia -> "bairia"); "" for a village that is not in them
const placeKey = (s, d, en, hi) => slug(en || (hi && placesNamed(s, hi).find((p) => districtNow(s, d, p.en) === p.d)?.en));

// Where a story happened: { c: "in" or "world", s: state, d: district, t: tehsil, l: town }, from the AI's place details and
// the news feed's own state and district. more: the other districts it is about ("Sahibganj and Pakur", two at most): it is
// in their lists, too.
export function locate(story) {
  const a = story.a;
  const pl = a?.place || {};
  const world = a ? !isIndia(pl.country) : story.lv === "world";
  if (world) return { c: "world" };
  const state = stateCode(pl.state) || stateCode(pl.state_hi); // (the AI gives some names only in Hindi)
  const st = state || story.st || "";
  const named = [...new Set([pl.district, pl.district_hi].flatMap((name) => districtsIn(st, name)))];
  let d = named[0] || "";
  if (!d && story.d && (state ? state === story.st : !pl.state)) d = story.d;
  let t = placeKey(st, d, pl.tehsil, pl.tehsil_hi);
  if (!t && story.th && d === story.d) t = story.th;
  const l = placeKey(st, d, pl.local, pl.local_hi);
  const was = d;
  d = d && districtNow(st, d, l, t);
  // (a headline that names the old district: the news is for its readers, too)
  const both = d !== was && ["en", "hi"].some((lang) => says(a?.[lang]?.h || "", districtName(st, was, lang)));
  const more = [...(both ? [was] : []), ...named.slice(1)].filter((x) => x !== d).slice(0, 2);
  const loc = { c: "in" };
  if (st) loc.s = st;
  if (st && d) loc.d = d;
  if (loc.d && t) loc.t = t;
  if (loc.d && l) loc.l = l;
  if (more.length) loc.more = more;
  return loc;
}

export function scopeOf(story, loc) {
  if (loc.c === "world") return "world";
  const sc = story.a?.scope;
  if (sc === "world") return "country"; // Gemini said world but the place is in India
  if (sc) {
    // never claim a smaller area than we know
    const order = ["local", "tehsil", "district", "state", "country"];
    const known = loc.l ? 0 : loc.t ? 1 : loc.d ? 2 : loc.s ? 3 : 4;
    return order[Math.max(order.indexOf(sc), known)] || "country";
  }
  if (story.lv === "district") return loc.t ? "tehsil" : "district";
  if (story.lv === "state") return "state";
  return "country";
}

// ---------- what the website says about a place ----------
const COUNTRIES = new Set(Object.entries(config("countries.json").hi).flat().map(fold));
// Lucknow, लखनऊ -> up (only the capitals that no village is called like: config/places.json)
const CAPITALS = new Map(Object.entries(places.capitals).flatMap(([s, names]) => names.map((name) => [fold(name), s])));
// Parliament and the Supreme Court are in New Delhi, not in the town that the MP or the case is from: "Lok Sabha, Saharanpur"
const IN_DELHI = /^(?:parliament(?: house| building| complex| premises)?|lok sabha|rajya sabha|supreme court(?: of india)?|संसद(?: भवन| परिसर)?|लोक ?सभा|राज्य ?सभा|सुप्रीम कोर्ट)$/i;
// "New Delhi", "Lok Sabha" -> dl, "Chandigarh" -> ch, "Lucknow" -> up; "" for all other names
const cityOf = (name) => (IN_DELHI.test(name) ? "dl" : ["dl", "ch"].find((s) => stateCode(name) === s) || CAPITALS.get(fold(name)) || "");
const says = (text, name) => !!name && foldText(text).includes(foldText(name)); // (foldText puts a space around every word)

const isHead = (s, { d, en }) => fold(en) === fold(DISTRICTS[s][d].en); // the town with the name of its district
const isState = (s, name) => stateCode(name) === s && !oneDistrict(s, slug(name)); // (Delhi and Chandigarh are both: state and district)

// The AI often joins the town where something happened with the district where its people are from: "New Delhi (district
// Lucknow), Uttar Pradesh". homeOf gives the state of the town when it is surely not in the story's district, else "".
// where: the AI's own English answer to "Where?"
function homeOf({ local, local_hi, tehsil, district, district_hi }, { s, d, l }, where) {
  const town = local || local_hi || l;
  if (!town || !s) return "";
  const capital = cityOf(town);
  if (capital === "dl" || capital === "ch") return capital === s ? "" : capital; // (no village is called like them)
  const here = placesNamed(s, town);
  if (here.some((p) => p.d === d || districtsIn(s, district || district_hi).includes(p.d))) return ""; // ("Rohtak" in "Rewari and Rohtak")
  const parts = where.split(/\band\b|[&/;]/i); // "Firozabad, Uttar Pradesh", "Ranchi and Dhanbad, Jharkhand"
  const part = parts.find((x) => says(x, town)) || "";
  // Villages have the names of big towns, too: "Raipur, Barkhera, Pilibhit". So a district named by the AI counts, unless it is
  // the town's own one (Hapur in "Amroha/हापुड़"), or the answer says the opposite (or nothing about the town, the state's capital)
  const behind = ` ${foldText(part).split(foldText(town))[1] || ""}`;
  const its = [[district, local], [district_hi, local_hi]].some(([x, y]) => x && y && fold(x) === fold(y));
  if ((district || district_hi) && !its && (part ? [tehsil, district].some((x) => says(behind, x)) : capital !== s || [tehsil, district].some((x) => says(where, x)))) return "";
  const other = Object.keys(STATES).find((c) => c !== s && says(part, STATES[c].en) && placesNamed(c, town).length);
  if (other) return other;
  if (!here.length && capital && capital !== s && fold(where) === fold(town)) return capital;
  const big = Object.keys(DISTRICTS).filter((c) => DISTRICTS[c][slug(town)]);
  if (!here.length && big.length === 1 && district && !tehsil && [`${town} and ${district}`, `${district} and ${town}`].some((x) => fold(x) === fold(where))) return big[0];
  // The state's capital, or another district's head town. Only where the site knows the towns well, or when the answer names both
  // places ("Bengaluru and Hiriyur"): Kolkata, Hyderabad and Mumbai reach into the districts around them
  const head = capital === s || (here.length > 0 && !tehsil && here.every((p) => p.d === here[0].d && isHead(s, p)));
  return head && (COVERED.includes(s) || parts.some((x) => x !== part && (says(x, district) || says(x, tehsil)))) ? s : "";
}

// The AI also gives the Hindi name of another place: मुरैना for Madurai, रायगढ़ for Rayagada, संतकबीरनगर for the town Khalilabad. Then
// the lists' Hindi name of the English place counts. जयपुर for the village Jayapur, which no list has, is left out.
// d: the district of the town or tehsil ("" = nobody knows it). isDistrict: the two names are a district's own
function hindiName(s, d, en, hi, isDistrict) {
  const own = placesNamed(s, en).filter((p) => p.hi && (!d || p.d === d));
  if (!own.length) {
    const capital = CAPITALS.get(fold(hi));
    return capital && capital !== s && capital !== CAPITALS.get(fold(en)) ? "" : hi;
  }
  // (the two names are two places of the same district, or two districts of the state: nobody knows which one is right. सदर = the head tehsil)
  const near = !isState(s, hi) && (isDistrict ? districtSlug(s, hi) : placesNamed(s, hi).some((p) => !d || (p.d === d && p.hi !== districtName(s, d, "hi"))));
  if (near || hi.trim() === "सदर") return hi;
  const others = Object.keys(STATES).flatMap((x) => placesNamed(x, hi));
  return stateCode(hi) || (others.length && others.every((p) => fold(p.en) !== fold(en))) ? own[0].hi : hi;
}

// The Hindi name that the robot may learn for a town or tehsil; "" when repairPlaces() would take it away again
export const learnedName = (s, d, place, hi) => (districtNow(s, d, place) === d ? hindiName(s, d, place, hi) : "");

// Is an exact spot in another town than the story's place? "Lok Sabha" is not in Saharanpur, "CCS HAU, Hisar" not in the
// district Sirsa. But "IIA Office, Surajpur" may be in Greater Noida: only a state's capital or a head town of the same state counts
export function isElsewhere(spot, { s, d }) {
  if (!s) return false; // (news of the whole country: every spot is right)
  const at = spot.split(", ").at(-1);
  const city = cityOf(at);
  if (city && city !== s) return true;
  const there = placesNamed(s, at);
  return !!d && COVERED.includes(s) && there.length > 0 && there.every((p) => p.d !== d && isHead(s, p));
}

// A story's place as the website says it: { place: like the AI's details (a.place), loc: like story.loc }. Only for the
// texts: the saved details stay as they are, and the story stays in the lists of the district that the AI sorted it to.
export function shownPlace(saved = {}, filed = {}, where = "") {
  const place = { ...saved };
  const loc = { ...filed };
  const forget = (...names) => names.forEach((k) => [delete place[k], delete place[`${k}_hi`], delete loc[k[0]]]);
  const set = (k, en, hi) => Object.assign(place, { [k]: en, [`${k}_hi`]: hi });

  // a town that is in a new district now (Makrana: not Nagaur, but Didwana-Kuchaman)
  const [inEn, inHi] = [place.district, place.district_hi].map((name) => districtsIn(loc.s, name)[0]);
  const said = inEn || inHi;
  if (said && said !== loc.d && DISTRICTS[loc.s]?.[loc.d]) set("district", districtName(loc.s, loc.d, "en"), districtName(loc.s, loc.d, "hi"));
  // "Hisar (tehsil Hansi)": Hansi is a district of its own now; and Ani, which is in Kullu, has no tehsil of the district Shimla
  const tehsil = place.tehsil || place.tehsil_hi;
  if (loc.d && tehsil && !placesNamed(loc.s, tehsil).some((p) => p.d === loc.d) && districtNow(loc.s, said || loc.d, tehsil) !== loc.d) forget("tehsil");

  // no town in the details, but the AI's answer is one: "New Delhi" or "New Delhi (Lok Sabha)" for news of Rajasthan
  const only = where.replace(/^in |\s*\([^()]*\)$/gi, "");
  if (loc.s && cityOf(only) && !place.local && !place.local_hi && !loc.l) {
    const city = placesNamed(cityOf(only), IN_DELHI.test(only) ? "New Delhi" : only).find((p) => p.hi) || { en: only };
    set("local", city.en, city.hi);
    if (loc.d) loc.l = slug(city.en); // (like locate(): a town's key goes with its district)
  }
  const town = place.local || place.local_hi || loc.l;
  const district = place.district || place.district_hi;
  // "Bihar" (district Patna); "Nepal", and the news feed is that of Siddharthnagar; "Cuba" (USA): a state or country is no town
  if (isState(loc.s, town) || (!district && COUNTRIES.has(fold(town)))) forget("local");
  const home = homeOf(place, loc, where);
  if (home) {
    forget("tehsil");
    if (home === loc.s || !placesNamed(home, district).length) forget("district");
    delete loc.d;
    loc.s = home;
    const known = placesNamed(home, town).find((p) => p.hi) || {};
    set("local", place.local || known.en, place.local_hi || known.hi);
    if (filed.d) loc.l ||= slug(place.local); // ("नई दिल्ली", without an English name, is in no list of Dehradun)
  } else if (inHi && (!inEn || /[ऀ-ॿ]/.test(place.district))) {
    place.district = districtName(loc.s, loc.d || inHi, "en"); // a slip in the English name only: "Lucknow Nagar/लखनऊ", "Supoul/सुपौल", "जयपुर/जयपुर"
  }
  for (const [k, d] of [["local", loc.d], ["tehsil", loc.d], ["district", ""]]) {
    const hi = place[`${k}_hi`];
    if (hi) place[`${k}_hi`] = place[k] ? hindiName(loc.s, d, place[k], hi, k === "district") : isState(loc.s, hi) ? "" : hi; // (no "ज़िला बिहार" in Bihar)
  }
  return { place, loc };
}

// Puts right what was saved before with another spelling of a district, or with a district that is not in that state:
// the stories, the news feeds' hints (s.d) and the learned Hindi names. Runs whenever the database is loaded.
export function repairPlaces(db) {
  let stories = 0;
  for (const s of db.stories) {
    if (s.d && !DISTRICTS[s.st]?.[s.d]) {
      s.d = districtSlug(s.st, s.d);
      if (!s.d) delete s.d;
    }
    // a written story has the AI's place details: today's rules for new stories count for it, too (but what is known stays)
    const now = s.a?.place && s.loc && locate(s);
    if (now && ["s", "d"].every((k) => now[k] || !s.loc[k]) && JSON.stringify(now) !== JSON.stringify(s.loc)) {
      Object.assign(s, { loc: now, sc: scopeOf(s, now) });
      stories++;
    }
    // its own place, and those in the reports of other newspapers with the same news (join.mjs)
    for (const x of [s, ...(s.also || [])]) {
      const l = x.loc;
      if (!l?.d) continue;
      const before = l.d;
      if (!DISTRICTS[l.s]?.[l.d]) l.d = districtSlug(l.s, l.d);
      l.d = districtNow(l.s, l.d, l.l, l.t);
      if (l.d !== before) stories++;
      if (l.d) continue;
      for (const k of ["d", "t", "l"]) delete l[k];
      if (/^(local|tehsil|district)$/.test(x.sc)) x.sc = "state";
    }
  }
  // such a report has the place of its own story, when that one is still here (hidden behind the shown one)
  const own = new Map(db.stories.map((s) => [s.u, s]));
  for (const r of db.stories.flatMap((s) => s.also || [])) {
    const { a, loc, sc } = own.get(r.u) || {};
    if (!a?.place || !loc || JSON.stringify([loc, sc]) === JSON.stringify([r.loc, r.sc])) continue;
    Object.assign(r, { loc, sc });
    stories++;
  }
  const names = {};
  for (const [k, v] of Object.entries(db.names)) {
    const [st, d, place] = k.split("/");
    const now = districtNow(st, oneDistrict(st, d), place);
    if (!now) continue;
    // a district's own name comes from the list; the name of a town or tehsil saved with today's spelling goes first
    const key = [st, now, ...(place ? [place] : [])].join("/");
    if (!place) names[key] = districtName(st, now, "hi");
    else if (now === d || !db.names[key]) {
      const hi = hindiName(st, now, place, v);
      if (hi) names[key] = hi;
    }
  }
  db.names = names;
  return stories;
}

// The list with all Hindi names that the robot has learned (written to /data/places.json for pages from before)
export function placesForBrowser(names = {}) {
  const iso = {};
  const st = {};
  for (const [code, s] of Object.entries(STATES)) {
    st[code] = { en: s.en, hi: s.hi };
    for (const i of s.iso || []) iso[i] = code;
  }
  return { states: st, iso, alias: ALIASES, covered: COVERED, names };
}

// The small file for the start of every page and for assets/js/place.js (written to /data/districts.json): the same
// fields as places.json, but only the names of the districts and of the biggest towns.
// en: only where a district's name is not simply its key ("Rae Bareli").
export function districtsForBrowser() {
  const names = {};
  const en = {};
  for (const [s, list] of Object.entries(DISTRICTS))
    for (const [d, n] of Object.entries(list)) {
      names[`${s}/${d}`] = n.hi;
      if (n.en !== titleCase(d)) en[`${s}/${d}`] = n.en;
    }
  return { ...placesForBrowser({ ...names, ...places.towns }), en, moved: MOVED };
}
const titleCase = (k) => k.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
