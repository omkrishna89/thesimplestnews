// One standard spelling for every state and district, so news and the reader's place match.
import { config, slug } from "./util.mjs";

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
// News about several districts ("Jaipur and Kota", "Churu, Deeg, Karauli") belongs to the first of them.
// "" for a name that is no district of this state ("New Delhi" in UP): such news stays news of the state.
export function districtSlug(state, name) {
  const whole = slug(name);
  if (!whole) return "";
  const one = oneDistrict(state, whole); // first the whole name: "Lahaul and Spiti" is one district
  if (one) return one;
  const w = whole.split("-");
  const found = [];
  for (let i = 0; i < w.length; ) {
    let j = w.length;
    while (j > i && !oneDistrict(state, w.slice(i, j).join("-"))) j--;
    if (j > i) found.push(oneDistrict(state, w.slice(i, j).join("-")));
    i = Math.max(j, i + 1);
  }
  return found.length > 1 || w.includes("and") ? found[0] || "" : "";
}

export const districtName = (state, d, lang) => DISTRICTS[state]?.[d]?.[lang] || "";
export const placeSlug = (name) => slug(name);

// Tehsils that belong to a new district now: "hisar/hansi" -> "hansi" (d for all others)
const districtNow = (state, d, ...places) => places.map((p) => MOVED[state]?.[`${d}/${p}`]).find(Boolean) || d;

// Puts right what was saved before with another spelling of a district, or with a district that is not in that state:
// the stories, the news feeds' hints (s.d) and the learned Hindi names. Runs whenever the database is loaded.
export function repairPlaces(db) {
  let stories = 0;
  for (const s of db.stories) {
    if (s.d && !DISTRICTS[s.st]?.[s.d]) {
      s.d = districtSlug(s.st, s.d);
      if (!s.d) delete s.d;
    }
    // its own place, and those in the reports of other newspapers with the same news (join.mjs)
    for (const x of [s, ...(s.also || [])]) {
      const l = x.loc;
      if (!l?.d) continue;
      const before = l.d;
      if (!DISTRICTS[l.s]?.[l.d]) l.d = districtSlug(l.s, l.d);
      l.d = districtNow(l.s, l.d, l.t, l.l);
      if (l.d !== before) stories++;
      if (l.d) continue;
      for (const k of ["d", "t", "l"]) delete l[k];
      if (/^(local|tehsil|district)$/.test(x.sc)) x.sc = "state";
    }
  }
  const names = {};
  for (const [k, v] of Object.entries(db.names)) {
    const [st, d, place] = k.split("/");
    const now = districtNow(st, oneDistrict(st, d), place);
    if (!now) continue;
    // a district's own name comes from the list; the name of a town or tehsil saved with today's spelling goes first
    const key = [st, now, ...(place ? [place] : [])].join("/");
    if (!place) names[key] = districtName(st, now, "hi");
    else if (now === d || !db.names[key]) names[key] = v;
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
