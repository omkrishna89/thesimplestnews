// Where is the reader? Found with GPS, by typing a name or a PIN code, or by choosing from lists.
// Loaded by app.js only when it is needed. No texts for readers in here and nothing of the page is touched.
// The exact position never leaves the phone: it is looked up in the site's own small map files.
// The data files are made by scripts/tools/geo.mjs.
import { districtKey, slug } from "./ui.js";

// build.mjs writes the version of each data set in here, so that a phone never keeps old files
const VERSION = { map: "", names: "", pin: "" };

// ---------- data files ----------
const files = new Map();
// One of the site's own files, loaded once. When it can't be loaded, the next call tries again.
function get(path) {
  if (!files.has(path)) {
    const v = VERSION[path.split("/")[2]];
    const loading = fetch(new URL(path + (v ? `?v=${v}` : ""), import.meta.url), { signal: AbortSignal.timeout?.(20000) }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${path}: ${r.status}`))));
    files.set(path, loading);
    loading.catch(() => files.delete(path));
  }
  return files.get(path);
}
// states, districts, other spellings of districts (the page loads the same file at its start)
const base = () => get("../../data/districts.json");

const words = (k) => k.split("-").map((w) => w && w[0].toUpperCase() + w.slice(1)).join(" ");
function districtName(P, s, d, lang) {
  const k = `${s}/${d}`;
  return (lang === "hi" && P.names[k]) || P.en[k] || words(d);
}
// ["up/agra", …] (names has some big towns, too: "up/kanpur-nagar/kanpur")
const allDistricts = (P) => Object.keys(P.names).filter((k) => k.split("/").length === 2);

// The reader's place as the page keeps it (localStorage "loc"): s, d, t, l = keys of state, district, tehsil, town;
// names = the same in English, names.hi = in Hindi. tehsil, town = [English name, Hindi name] or null
function locOf(P, s, d = "", tehsil = null, town = null, by = "hand") {
  const name = (place, lang) => (place && ((lang === "hi" && place[1]) || place[0])) || "";
  const names = (lang) => ({ d: d && districtName(P, s, d, lang), t: name(tehsil, lang), l: name(town, lang) });
  return { c: "in", s, d, t: slug(name(tehsil)), l: slug(name(town)), approx: false, names: { ...names("en"), hi: names("hi") }, at: Date.now(), by };
}
// A place from the lists: [English name, Hindi name, 1 tehsil + 2 town]. It is always shown as "the town", also when it is a tehsil
const chosen = (P, s, d, place) => locOf(P, s, d, place[2] & 1 ? place : null, place);

// Repairs a place that was saved before: another spelling of the district -> today's key, a district that is not in the state
// -> none. Its town and tehsil had only English names: they get their Hindi ones
export async function fixLoc(loc) {
  if (loc?.c !== "in" || !loc.d) return loc;
  const P = await base();
  const key = districtKey(P, loc.s, loc.d);
  const d = P.moved[loc.s]?.[`${key}/${loc.t || loc.l}`] || key; // (Hansi was a tehsil of Hisar, now it is a district)
  const list = (d && !loc.names?.hi && (loc.t || loc.l) && (await placeList(loc.s))[d]) || [];
  const hindi = (k) => (k && list.find(([en]) => slug(en) === k)?.[1]) || "";
  const [t, l] = [hindi(loc.t), hindi(loc.l)];
  if (d === loc.d && !t && !l) return loc;
  const names = { ...loc.names, d: d && districtName(P, loc.s, d, "en") };
  names.hi = { t, l, ...names.hi, d: d && districtName(P, loc.s, d, "hi") };
  return { ...loc, d, names };
}

// ---------- position -> place ----------
// geo/map/<lon>_<lat>.json = one square of 1 degree: u = [state, district, tehsil, tehsil in Hindi], p = its borders in steps
// of 0.0005 degree, x = parts of a tehsil that lie in another district: { number of the tehsil: [[state, district, borders]…] },
// t = towns: [name, name in Hindi, number of a tehsil in its district, x, y, how far the town goes (x 100 m)]
const SQUARES = "../geo/map/squares.json"; // the names of all of them: there are none for the sea and other countries
const STEP = 0.0005;
const DEGREE = 111195; // metres in one degree
function inside(x, y, rings) {
  let yes = false;
  for (const r of rings) {
    let ax = 0;
    let ay = 0;
    for (let i = 0; i < r.length; i += 2) {
      ax += r[i];
      ay += r[i + 1]; // (the last point is "the one before" the first)
    }
    let bx = 0;
    let by = 0;
    for (let i = 0; i < r.length; i += 2) {
      bx += r[i];
      by += r[i + 1];
      if (by > y !== ay > y && x < ((ax - bx) * (y - by)) / (ay - by) + bx) yes = !yes;
      ax = bx;
      ay = by;
    }
  }
  return yes;
}
// -> { s, d, place: the tehsil, town, or: [other districts that are possible at this point] } or null (not in India)
export async function placeAt(lat, lon, acc = 0) {
  const tx = Math.floor(lon);
  const ty = Math.floor(lat);
  if (!(await get(SQUARES)).includes(`${tx}_${ty}`)) return null;
  const map = await get(`../geo/map/${tx}_${ty}.json`);
  const x = (lon - tx) / STEP;
  const y = (lat - ty) / STEP;
  const i = map.p.findIndex((r) => inside(x, y, r));
  if (i < 0) return null;
  const parts = map.x[i] || [];
  const part = parts.find((p) => p[2] && inside(x, y, p[2]));
  const [s, d, en, hi] = part || map.u[i];
  // the town whose middle is the nearest, for its size
  let town = null;
  let near = 1;
  for (const [name, own, no, px, py, size] of map.t || []) {
    if (map.u[no][0] !== s || map.u[no][1] !== d || acc > size * 100) continue;
    const far = (Math.hypot((px - x) * Math.cos((lat * Math.PI) / 180), py - y) * STEP * DEGREE) / (size * 100);
    if (far < near) [near, town] = [far, [name, own, 2]];
  }
  return { s, d, town, place: en && !part ? [en, hi, 1] : null, or: part ? [] : parts.filter((p) => !p[2]).map((p) => ({ s: p[0], d: p[1] })) };
}
// The place for a position that may be wrong by "acc" metres, and the other districts it can be
async function whereIs(lat, lon, acc) {
  const P = await base();
  const key = (o) => `${o.s}/${o.d}`;
  const round = async (metres) => {
    const found = [];
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      const o = await placeAt(lat + (metres * Math.sin(a)) / DEGREE, lon + (metres * Math.cos(a)) / (DEGREE * Math.cos((lat * Math.PI) / 180)), acc);
      if (o) found.push(o);
    }
    return found;
  };
  const r = Math.min(Math.max(acc, 250), 30000); // the borders are not exact either: look at least 250 m around
  let here = await placeAt(lat, lon, acc);
  const around = [...(await round(r / 2)), ...(await round(r))];
  // on a bridge, a pier or a river bank: the nearest place within 1 km
  if (!here) here = around[0] || (await round(1000))[0];
  if (!here) return { loc: { c: "world", approx: false, names: { d: "", t: "", l: "" }, at: Date.now(), by: "gps" }, near: [] };
  const seen = new Map();
  for (const o of [...here.or, ...around]) if (o.d) seen.set(key(o), { ...o, n: (seen.get(key(o))?.n || 0) + 1 });
  seen.delete(key(here));
  const near = [...seen.values()].sort((a, b) => b.n - a.n).slice(0, 3).map((o) => locOf(P, o.s, o.d, null, null, "gps"));
  // a rough position is good enough for a district (up to 20 km) or only for the state
  if (acc > 20000 && here.d) return { loc: locOf(P, here.s, "", null, null, "gps"), near: [locOf(P, here.s, here.d, null, null, "gps"), ...near].slice(0, 3) };
  return { loc: locOf(P, here.s, here.d, acc > 1000 ? null : here.place, here.town, "gps"), near };
}

const SLOW = 10000; // after permission: "still searching"
const GIVE_UP = 40000; // after permission: the phone does not find a position
const NO_ANSWER = 120000; // the question was never answered, or never shown
// Asks the browser for the position: once for each tap, and without a time limit, because Chrome would count the time in
// which its question is open. Our own clock starts when the reader has allowed it. -> { coords } or { why }
function askPosition(onStep, signal) {
  return new Promise((done) => {
    let over = false;
    let slow = 0;
    let stop = setTimeout(() => end({ why: "noanswer" }), NO_ANSWER);
    const abort = () => end({ why: "aborted" });
    const end = (x) => {
      if (over) return;
      over = true;
      clearTimeout(slow);
      clearTimeout(stop);
      signal?.removeEventListener("abort", abort);
      done(x);
    };
    const allowed = () => {
      if (over || slow) return;
      onStep("find");
      clearTimeout(stop);
      slow = setTimeout(() => onStep("slow"), SLOW);
      stop = setTimeout(() => end({ why: "nopos" }), GIVE_UP);
    };
    const permission = async () => (await navigator.permissions?.query({ name: "geolocation" }).catch(() => null)) || null;
    signal?.addEventListener("abort", abort);
    navigator.geolocation.getCurrentPosition(
      (p) => end(p),
      async (e) => {
        if (e.code !== 1) return end({ why: "nopos" });
        // Only Chrome on a computer tells for sure that the question was just closed and that asking again works. Everywhere
        // else (iPhone, location switched off on an Android phone) the answer looks the same as "not allowed".
        const sure = navigator.userAgentData && !/Android/i.test(navigator.userAgent) && !navigator.maxTouchPoints;
        end({ why: sure && (await permission())?.state === "prompt" ? "dismissed" : "off" });
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    permission().then((st) => {
      if (over) return;
      if (st?.state === "granted") return allowed();
      if (st?.state !== "denied") onStep("ask");
      st?.addEventListener?.("change", () => st.state === "granted" && allowed());
    });
  });
}

// The GPS button. onStep: "ask" the browser's question is open, "find" the reader has allowed it, "slow" still searching,
// "place" position found, asking the map.
// -> { ok: true, loc, near: [other districts it can be], acc } or { ok: false, why }:
//    off       location is off on the phone, or not allowed for this browser or site
//    dismissed the question was closed without an answer; asking again works
//    nopos     the phone could not find a position
//    noanswer  nothing came back (for example inside another app)
//    none      this browser has no location, or the page is not secure
//    nomap     the map file could not be loaded
//    aborted   the page used its signal
export async function findMe({ onStep = () => {}, signal } = {}) {
  if (signal?.aborted) return { ok: false, why: "aborted" };
  if (!globalThis.navigator?.geolocation || globalThis.isSecureContext === false) return { ok: false, why: "none" };
  get(SQUARES).catch(() => {}); // (it loads while the phone looks for the position)
  const { coords, why } = await askPosition(onStep, signal);
  if (why) return { ok: false, why };
  onStep("place");
  const acc = Math.round(coords.accuracy) || 0;
  const found = await whereIs(coords.latitude, coords.longitude, acc).catch(() => null);
  if (signal?.aborted) return { ok: false, why: "aborted" };
  return found ? { ok: true, ...found, acc } : { ok: false, why: "nomap" };
}

// ---------- names: Hindi and English, also misspelled ----------
const DEVA = /[\u0900-\u097f]/;
const SAME = { "ी": "ि", "ू": "ु", "ई": "इ", "ऊ": "उ", "ै": "े", "ौ": "ो", "ऐ": "ए", "औ": "ओ", "ँ": "ं" }; // written in both ways very often
// A name in its simplest writing (no accents, no dots, "सम्भल" = "संभल"), and where each of its letters stands in the name
function fold(name) {
  const n = String(name).normalize("NFC");
  const at = [];
  let t = "";
  for (let i = 0; i < n.length; i++) {
    let c = n[i];
    if (/[\u093c\u200b-\u200f]/.test(c)) continue;
    if (/[ङञणनम]्[क-ह]/.test(n.slice(i, i + 3))) {
      t += "ं";
      at.push(i++);
      continue;
    }
    c = SAME[c] || c.normalize("NFD")[0].toLowerCase();
    if (!/[\p{L}\p{M}\p{N}]/u.test(c)) c = " ";
    if (c === " " && (!t || t.endsWith(" "))) continue;
    t += c;
    at.push(i);
  }
  return { t: t.trimEnd(), at };
}
const plain = (name) => fold(name).t;

// Only the consonants, the same for both scripts: "जलेसर", "Jalesar" and "Jallessar" -> "jlsr"
const CONSONANT = { क: "k", ख: "k", ग: "g", घ: "g", ङ: "n", च: "c", छ: "c", ज: "j", झ: "j", ञ: "n", ट: "t", ठ: "t", ड: "d", ढ: "d", ण: "n", त: "t", थ: "t", द: "d", ध: "d", न: "n", प: "p", फ: "p", ब: "b", भ: "b", म: "m", य: "y", र: "r", ल: "l", ळ: "l", व: "v", श: "s", ष: "s", स: "s", ह: "h", "ं": "n", "ँ": "n", ऋ: "r", "ृ": "r" };
function soundHindi(w) {
  let t = "";
  for (const c of w.replace(/[डढ]\u093c/g, "र").replace(/क्ष/g, "क्स").replace(/ज्ञ/g, "ग्य")) {
    if (CONSONANT[c]) t += CONSONANT[c] === "y" && t ? "" : CONSONANT[c];
    else if (!t && /[\u0904-\u0914]/.test(c)) t = "a";
  }
  return t;
}
const sameLetters = (t) => t.replace(/x/g, "ks").replace(/q/g, "k").replace(/ck/g, "k").replace(/tch/g, "ch").replace(/c(?!h)/g, "k").replace(/z/g, "j").replace(/w/g, "v").replace(/f/g, "p").replace(/([bcdgjkprst])h+/g, "$1");
function soundEnglish(w) {
  let t = sameLetters(w);
  if (t.length > 4) t = t.replace(/h$/, ""); // "Howrah"
  return (/^[aeiou]/.test(t) ? "a" : t.slice(0, 1)) + t.slice(1).replace(/[aeiouy]/g, "");
}
export const sound = (name) =>
  (String(name).normalize("NFC").normalize("NFKD").replace(/[\u0300-\u036f\u200b-\u200f]/g, "").toLowerCase().match(/[a-z]+|[\u0900-\u097f]+/g) || [])
    .map((w) => (DEVA.test(w) ? soundHindi(w) : soundEnglish(w)))
    .join("")
    .replace(/m(?=[pb])/g, "n")
    .replace(/(.)\1+/g, "$1");
// The sound without what is often left out or mixed up: "राची" = "रांची", "Bhadoi" = "Bhadohi", "Chhindwada" = "Chhindwara"
const loose = (t) => sound(t.replace(/ं|n(?=[bcdfgjkpqstz])|m(?=[bp])/g, "")).replace(/\Bh/g, "").replace(/\Bd/g, "r").replace(/(.)\1+/g, "$1");
// The simplest spelling: "Roorkee" and "Rurki" -> "rurki", "Indore" and "Indaur" -> "indor". Here the wrong letters are counted
const SIGN = { आ: "ा", इ: "ि", उ: "ु", ए: "े", ओ: "ो" };
const easy = (t) =>
  DEVA.test(t)
    ? t.replace(/[ ंअ]/g, "").replace(/(.)्\1/g, "$1").replace(/[आइउएओ]/g, (c) => SIGN[c])
    : sameLetters(t.replace(/ /g, "")).replace(/a[eiy]|e[iy]/g, "e").replace(/au|ou/g, "o").replace(/ee/g, "i").replace(/oo/g, "u").replace(/(.)\1+/g, "$1").replace(/(..)[eh]$/, "$1");
// how many letters are different
function letters(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

// ---------- typing ----------
const WORDS = { en: { district: "district", state: "state" }, hi: { district: "जिला", state: "राज्य" } };
const covered = (P, s) => (P.covered.includes(s) ? 0.8 : 0); // (these states' places go first: most readers live there)
// One line of a list: the name, what it is, the place to save, and the letters to colour
const line = (name, sub, loc, q) => ({ name, sub, loc, hit: q ? colour(name, q) : [0, 0] });
const stateLine = (P, s, lang, q) => line(P.states[s][lang] || P.states[s].en, WORDS[lang].state, locOf(P, s), q);
function districtLine(P, s, d, lang, q) {
  const name = districtName(P, s, d, lang);
  const state = P.states[s][lang];
  // Delhi, Chandigarh: the state is one district
  return line(name, name === state ? WORDS[lang].state : `${WORDS[lang].district}, ${state}`, locOf(P, s, d), q);
}
function placeLine(P, s, d, place, lang, q) {
  const [district, state] = [districtName(P, s, d, lang), P.states[s][lang]];
  return line((lang === "hi" && place[1]) || place[0], district === state ? state : `${district} ${WORDS[lang].district}, ${state}`, chosen(P, s, d, place), q);
}

// A name made ready to be compared. old = another or an older name of a district ("allahabad")
function ready(name, old = false) {
  const f = fold(name);
  return { ...f, sound: sound(name), loose: loose(f.t), easy: easy(f.t), hindi: DEVA.test(name), old };
}
const SHORT = { यूपी: "up", एमपी: "mp", orissa: "od", uttaranchal: "uk" };
// All states and districts: { s, d, names, size }
function areas(P) {
  if (P.areas) return P.areas;
  const old = {};
  for (const [s, list] of Object.entries(P.alias)) for (const [k, d] of Object.entries(list)) if (k !== "*") (old[`${s}/${d}`] ||= []).push(ready(k.replace(/-/g, " "), true));
  const districts = allDistricts(P).map((k) => {
    const [s, d] = k.split("/");
    return { s, d, names: [ready(districtName(P, s, d, "en")), ready(P.names[k]), ready(words(d)), ...(old[k] || [])], size: 5.8 + covered(P, s) };
  });
  // (Delhi and Chandigarh are found as the district)
  const states = Object.entries(P.states).filter(([s, n]) => !districts.some((x) => x.s === s && P.names[`${s}/${x.d}`] === n.hi));
  P.areas = [
    ...states.map(([s, n]) => ({ s, d: "", names: [ready(n.en), ready(n.hi), ...Object.keys(SHORT).filter((k) => SHORT[k] === s).map((k) => ready(k)), ready(s)], size: 6.5 + covered(P, s) })),
    ...districts,
  ];
  return P.areas;
}
// The tehsils and towns of one letter: { s, d, place, names, size }; size = zeros of the number of people (5 = 100,000)
// size = the same for districts: a town with the name of its district is not in the list, it is found as the district
async function townsOf(P, letter) {
  const f = await get(`../geo/names/${letter}.json`);
  if (f.list) return f;
  const zeros = (people, no) => (people ? people / 10 : 4) + covered(P, f.d[no].slice(0, 2));
  f.size = Object.fromEntries(Object.entries(f.big).map(([no, people]) => [f.d[no], zeros(people, no)]));
  f.list = f.p.map(([en, hi, no, kind, people]) => {
    const [s, d] = f.d[no].split("/");
    return { s, d, place: [en, hi, kind], names: [ready(en), ...(hi ? [ready(hi)] : [])], size: zeros(people, no) };
  });
  return f;
}

// How well does a place fit to the typed text q? The smaller, the better: 0 the same name, 1 it begins so, 2 a word in its middle
// begins so, 3 and more: it only sounds so. near = not even that: the sound goes on, or one letter of it is different.
// like = the name that was typed may be another one, which is not in the lists
function fit(q, x) {
  let best = null;
  const take = (n, near = false, like = n >= 3) => {
    if (!best || n < best.n) best = { n, near, like };
  };
  const len = q.t.length;
  const own = x.names.filter((n) => n.hindi === q.hindi && !n.old); // the names in the letters that were typed
  for (const n of x.names) {
    const old = n.old ? 0.4 : 0; // (an old name comes after today's names)
    const begins = q.sound.length > (n.old ? 3 : 1) && n.sound.startsWith(q.sound);
    if (n.hindi !== q.hindi) {
      // typed in Hindi, and this is the English name (or the other way round): only the sound can be compared
      if (own.length && !n.old) {
        // "devriya" sounds like "देवरिया", but it is written "Deoria"
        const wrong = q.sound.length > 2 && n.sound === q.sound ? Math.min(...own.map((o) => letters(o.easy, q.easy))) : 99;
        if (wrong <= 1 + len / 4) take(3.2 + wrong / 2);
      } else if (n.sound === q.sound) take(3.7 + old, false, q.sound.length < 3);
      else if (begins) take(4.2 + old, true);
      else if (!n.old && q.sound.length > 3 && letters(n.sound, q.sound) === 1) take(4.7, true);
    } else if (n.t === q.t) take(old);
    else if (n.t.startsWith(q.t)) take(1 + old);
    else if (!n.old && n.t.includes(` ${q.t}`)) take(2);
    else if (len < 3) continue;
    else if (n.sound === q.sound || n.loose === q.loose) {
      const wrong = letters(n.easy, q.easy);
      const other = letters(n.sound, q.sound);
      if (wrong <= 1 + len / (other ? 6 : 3)) take(3 + wrong / 2 + other / 5 + old);
    } else if (n.old) continue;
    else if (begins || (q.loose.length > 2 && n.loose.startsWith(q.loose))) {
      const end = q.easy.length;
      const wrong = Math.min(letters(n.easy.slice(0, end), q.easy), letters(n.easy.slice(0, end + 1), q.easy));
      if (wrong <= 1 + len / 4) take((begins ? 3.5 : 3.9) + wrong / 2, true);
    } else if (!x.place && n.t.includes(q.t)) take(3.2, true);
    else if (q.sound.length > 2 && Math.abs(n.t.length - len) < 3 && letters(n.sound, q.sound) === 1) {
      const wrong = letters(n.easy, q.easy);
      if (wrong < 3) take(4.2 + wrong / 2, true);
    }
  }
  return best;
}
// The letters of a name that were typed: "sang" -> [0, 4] of "Sanganer"; typed in the other script: the same sounds
function colour(name, q) {
  const n = fold(name);
  const from = DEVA.test(name) !== q.hindi ? -1 : n.t.startsWith(q.t) ? 0 : n.t.includes(` ${q.t}`) ? n.t.indexOf(` ${q.t}`) + 1 : n.t.indexOf(q.t);
  let [a, b] = [0, 0];
  if (from >= 0) [a, b] = [n.at[from], n.at[from + q.t.length - 1] + 1];
  else for (let i = 1; i <= name.length && !b; i++) if (sound(name.slice(0, i)) === q.sound) b = i;
  // a Hindi letter keeps its signs
  while (b && b < name.length && (/\p{M}/u.test(name[b]) || name[b - 1] === "्")) b++;
  return [a, b];
}

// words that only say what kind of place it is: "जयपुर जिला", "Sanganer tehsil"
const KIND = /^(जिला|जिले|तहसील|शहर|राज्य|district|distt?|zil+a|jil+a|tehsil|tahsil|taluka?|state)$/;
// "Andheri West": a side of the town. (Sikkim's districts had only such names before)
const SIDE = /^(north|south|east|west|नॉर्थ|साउथ|ईस्ट|वेस्ट|उत्तर|दक्षिण|पूर्व|पश्चिम)$/;
const noSide = (w) => w.filter((x) => !SIDE.test(x));
const AGAIN = { b: "v", v: "b", j: "y", y: "j" }; // first letters that are mixed up: Vrindavan / Brindavan
// Up to 8 places for a typed name in Hindi or English, also misspelled, the best first. like: true = it only sounds like it,
// or it has only some of the words
export async function suggest(text, lang = "en") {
  const P = await base();
  const all = String(text).normalize("NFC").toLowerCase().replace(/[\u200b-\u200f]/g, "").match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const w = all.some((x) => !KIND.test(x)) ? all.filter((x) => !KIND.test(x)) : all;
  if (!w.length) return [];
  let found = await find(P, w);
  if (!found.length) {
    // "Patna Sahib", "sector 5 Bhilai", "Malad West": only the first or the last words are a name that we know
    const rest = noSide(w);
    for (let n = Math.min(3, rest.length, w.length - 1); n > 0; n--)
      for (const part of [rest.slice(0, n), rest.slice(-n)]) {
        const f = rank(found) < 1 ? [] : await search(P, part.join(" "));
        if (rank(f) < rank(found)) found = f;
      }
    found = found.map((f) => ({ ...f, like: true }));
  }
  return found.slice(0, 8).map(({ x, q, like }) => {
    const e = x.place ? placeLine(P, x.s, x.d, x.place, lang, q) : x.d ? districtLine(P, x.s, x.d, lang, q) : stateLine(P, x.s, lang, q);
    return like ? { ...e, like } : e;
  });
}
const rank = (found) => (found.length ? found[0].cost : 9);
// The last words can say where: "aurangabad bihar", "vaishali nagar, jaipur, rajasthan"
async function find(P, w, only = null) {
  let found = await search(P, w.join(" "), only);
  for (let i = w.length - 1; i > 0 && rank(found) >= 1; i--) {
    const last = w.slice(i).join(" ");
    const name = plain(last);
    const where = SIDE.test(last) ? [] : areas(P).filter((x) => (!only || only(x)) && x.names.some((n) => n.t === name));
    if (!where.length) continue;
    const inside = await find(P, w.slice(0, i), (x) => where.some((a) => a.s === x.s && (!a.d || a.d === x.d)));
    if (rank(inside) < rank(found)) found = inside;
    else if (!found.length) {
      // the name before it is not known there. But perhaps in a district next to it: "Andheri West, Mumbai"
      const near = await search(P, noSide(w.slice(0, i)).join(" ") || last, (x) => where.some((a) => a.s === x.s));
      found = [...near.filter((f) => f.n < 1), ...(await search(P, last, only))];
    }
  }
  return found;
}
async function search(P, typed, only = null) {
  const q = ready(typed);
  const found = [];
  const look = (list) => {
    for (const x of list) {
      const f = (!only || only(x)) && fit(q, x);
      if (f) found.push({ x, q, ...f });
    }
  };
  look(areas(P));
  const size = {}; // how big the town is that has the name of its district
  let lost = null;
  for (const c of [q.sound[0], AGAIN[q.sound[0]]]) {
    if (!c || (c !== q.sound[0] && (typed.length < 4 || found.some((f) => !f.near)))) continue;
    const f = await townsOf(P, c).catch((e) => void (lost = e));
    if (!f) continue;
    look(f.list);
    Object.assign(size, f.size);
  }
  if (lost && !found.some((f) => f.n < 3)) throw lost; // (no internet: "not found" would be wrong)
  for (const f of found) {
    f.big = Math.max(f.x.size, (!f.x.place && size[`${f.x.s}/${f.x.d}`]) || 0);
    // of the names that only sound so, a big town is meant more often: "indaur" is Indore, not Andar
    f.cost = f.n < 3 ? f.n : Math.max(2.1, f.n - 0.3 * (f.big - 4));
  }
  // "jaypur", "bareli": another spelling of a big city comes before much smaller places that have exactly this name
  const same = found.filter((f) => !f.n);
  const spelling = (f) => f.n === 0.4 && f.x.names.some((n) => !n.old && n.sound === q.sound);
  for (const f of found) if (spelling(f) && same.every((o) => o.x.place && o.x.d !== f.x.d && o.big < f.big - 1)) f.cost = 0;
  const good = found.some((f) => f.n < 2); // (then nobody needs the "near" ones)
  return found.filter((f) => !good || !f.near).sort((a, b) => a.cost - b.cost || b.big - a.big || a.x.names[0].t.length - b.x.names[0].t.length);
}

// ---------- PIN codes ----------
// geo/pin/<first digit>.json: d = districts, p = [steps from one PIN code to the next, number of its district (or several), …]
// guess: this PIN code is not in India Post's list, these are the districts of the PIN codes next to it
export async function byPin(pin, lang = "en") {
  const n = String(pin).replace(/[०-९]/g, (c) => c.charCodeAt(0) - 0x966).replace(/\D/g, "");
  if (!/^[1-8]\d{5}$/.test(n)) return { entries: [], guess: false }; // (9… is the army's post)
  const [P, file] = await Promise.all([base(), get(`../geo/pin/${n[0]}.json`)]);
  const lines = (list) => list.slice(0, 3).map((no) => districtLine(P, ...file.d[no].split("/"), lang));
  const near = [new Map(), new Map(), new Map()]; // districts of the PIN codes with the same first 5, 4, 3 digits
  for (let i = 0, at = 0; i < file.p.length; i += 2) {
    at += file.p[i];
    const nos = [file.p[i + 1]].flat();
    if (at === +n) return { entries: lines(nos), guess: false };
    near.forEach((m, k) => Math.floor(at / 10 ** (k + 1)) === Math.floor(n / 10 ** (k + 1)) && m.set(nos[0], (m.get(nos[0]) || 0) + 1));
  }
  const nearest = near.find((m) => m.size);
  return { entries: nearest ? lines([...nearest].sort((a, b) => b[1] - a[1]).map(([no]) => no)) : [], guess: !!nearest };
}

// ---------- lists, for choosing without typing ----------
// The tehsils and towns of a state: { district: [[English name, Hindi name, 1 tehsil + 2 town], …] }
const placeList = (s) => get(`../geo/names/state-${s}.json`);
// sorted by name; in Hindi the names that are only known in English come last
const sorted = (list, lang) => {
  const c = new Intl.Collator(lang);
  const english = (x) => (lang === "hi" && !DEVA.test(x.name) ? 1 : 0);
  return list.sort((a, b) => english(a) - english(b) || c.compare(a.name, b.name));
};
export async function states(lang = "en") {
  const P = await base();
  return sorted(Object.entries(P.states).map(([s, n]) => ({ s, name: n[lang] || n.en })), lang);
}
export async function districts(s, lang = "en") {
  const P = await base();
  const keys = allDistricts(P).filter((k) => k.startsWith(`${s}/`)).map((k) => k.split("/")[1]);
  return sorted(keys.map((d) => ({ d, name: districtName(P, s, d, lang), loc: locOf(P, s, d) })), lang);
}
export async function places(s, d, lang = "en") {
  const [P, list] = await Promise.all([base(), placeList(s)]);
  return sorted((list[d] || []).map((p) => ({ name: (lang === "hi" && p[1]) || p[0], loc: chosen(P, s, d, p) })), lang);
}
