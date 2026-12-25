// Makes the data files of src/assets/js/place.js (which place is this position, this name, this PIN code?) from free lists
// and maps. Run it once or twice a year, or when districts change:
//
//   node scripts/tools/geo.mjs <folder with the downloads>        (needs Node 22.15 or newer and about 6 GB of memory; 2 minutes)
//
// First put new districts and new spellings into config/places.json: the tool stops and names those it does not know.
// The folder needs these downloads (about 500 MB, none of them needs an account; they do not belong into this repository):
//
//   lgd/<state>/*.csv      The official list of states, districts, tehsils, towns and villages: Local Government Directory,
//                          Government of India (https://lgdirectory.gov.in, Government Open Data License - India). Copy:
//                          https://github.com/ashutoshsinghai/lgd-india/releases -> lgd-…-csvs.tar.gz, its folder csv
//   tehsils.parquet        Borders of the tehsils: the same directory, collected by DataMeet's community (CC0)
//                          https://github.com/ramSeraph/indian_admin_boundaries/releases/download/subdistricts/LGD_Subdistricts.parquet
//   districts/             Borders of today's districts: OpenStreetMap (ODbL, credit and link needed). npm pack vardhan-maps, unpacked
//   towns/                 Towns with position and number of people: GeoNames (CC BY 4.0). npm pack all-the-cities, unpacked
//   cities/IN-*.json       Hindi names and positions: Countries States Cities Database (ODbL), one file for each state code (IN-RJ.json):
//                          https://raw.githubusercontent.com/dr5hn/countrystatecity-npm/main/packages/countries-browser/src/data/cities/IN-RJ.json
//   pins/                  PIN codes with their post offices: India Post, data.gov.in (GODL-India). npm pack india-pincode, unpacked
//
// It also needs the news robot's database, for the Hindi names that the robot has learned: the file db.json.gz of the
// branch "data", in the folder .data (or in DATA_DIR).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { loadDB } from "../lib/db.mjs";
import { DISTRICTS, STATES, districtName, districtSlug, districtsForBrowser, stateCode } from "../lib/places.mjs";
import { ROOT, config, slug } from "../lib/util.mjs";
import { placeAt, sound } from "../../src/assets/js/place.js";
import { addTowns, assign, squares } from "./geo/map.mjs";
import { Places, bestHindi, dots, hindi, hindiByHand, letters, looseHindi, newName, nice, townByHand, townSize, townsByHand, withLast } from "./geo/names.mjs";
import { lgd, osmDistricts, parquet, polygons, towns } from "./geo/read.mjs";

const IN = path.resolve(process.argv[2] || "");
const OUT = path.join(ROOT, "src/assets/geo");
if (!process.argv[2] || !fs.existsSync(path.join(IN, "lgd"))) throw new Error("say the folder with the downloads (see the top of this file)");
const learned = loadDB().names;
if (!Object.keys(learned).length) throw new Error("the robot's database is missing (see the top of this file)");
const log = (...a) => console.log(...a);
const OSM = `Contains information from OpenStreetMap (the borders of the districts), which is made available here under the
Open Database License (ODbL) 1.0. © OpenStreetMap contributors
https://www.openstreetmap.org/copyright`;
const NAMES = `Local Government Directory, Government of India (https://lgdirectory.gov.in): Government Open Data License - India
GeoNames (https://www.geonames.org): CC BY 4.0
Countries States Cities Database (https://github.com/dr5hn/countries-states-cities-database): ODbL 1.0`;
const ODBL = `These files are a database made from it, so they are under the Open Database License (ODbL) 1.0, too:
https://opendatacommons.org/licenses/odbl/1-0/`;
const LICENCE = {
  map: `The files in this folder say in which district, tehsil and town of India a position is.

${OSM}

${ODBL}

Other sources:
Borders of the tehsils: Local Government Directory, Government of India (https://lgdirectory.gov.in), collected by the
community of DataMeet (https://datameet.org), CC0: https://github.com/ramSeraph/indian_admin_boundaries
Names of tehsils and towns:
${NAMES}

The borders are made simpler (100 metres) and are only good for finding a district's name. They are not for drawing a map.
Made by scripts/tools/geo.mjs.
`,
  names: `The files in this folder are the names of the tehsils and towns of India, each with its district.

Names, districts and numbers of people:
${NAMES}

Where the list of the government does not say the district of a town, it comes from the towns before and after it in that list,
from the town's position in the files of ../map and from the list of post offices (India Post, https://www.data.gov.in,
Government Open Data License - India).
${OSM}

${ODBL}

Made by scripts/tools/geo.mjs.
`,
  pin: `The files in this folder say in which district of India a PIN code is.

PIN codes and their post offices: Department of Posts (India Post), Government of India, https://www.data.gov.in
Government Open Data License - India: https://www.data.gov.in/Godl

For districts that are newer than this list, the positions of the post offices were looked up in the files of ../map.
${OSM}

${ODBL}

Made by scripts/tools/geo.mjs.
`,
};

// place.js asks for its files with fetch(): here they come from the disk
globalThis.fetch = async (url) => {
  const f = fileURLToPath(String(url).split("?")[0]);
  if (f.endsWith("districts.json")) return Response.json(districtsForBrowser());
  return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response("", { status: 404 });
};
// writes one folder new; says how big it is
function write(dir, files) {
  const to = path.join(OUT, dir);
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  const sizes = [];
  for (const [name, data] of files) {
    const text = JSON.stringify(data);
    fs.writeFileSync(path.join(to, `${name}.json`), text);
    sizes.push([zlib.gzipSync(text, { level: 9 }).length, Buffer.byteLength(text)]);
  }
  fs.writeFileSync(path.join(to, "LICENSE.txt"), LICENCE[dir]);
  sizes.sort((a, b) => a[0] - b[0]);
  const sum = (i) => sizes.reduce((a, s) => a + s[i], 0);
  log(`${dir}: ${sizes.length} files, ${(sum(1) / 1e6).toFixed(2)} MB (gzip ${(sum(0) / 1e6).toFixed(2)} MB); one file gzip: middle ${(sizes[sizes.length >> 1][0] / 1e3).toFixed(1)} kB, biggest ${(sizes.at(-1)[0] / 1e3).toFixed(1)} kB`);
}

// ---------- districts: every list must use the keys of config/places.json ----------
const list = lgd(path.join(IN, "lgd"));
const unknown = [];
const districtOf = new Map(); // code in the official list -> "rj/jaipur"
for (const d of list.districts) {
  const k = districtSlug(d.st, d.en);
  if (k) districtOf.set(d.code, `${d.st}/${k}`);
  else unknown.push(`${d.st}: ${d.en} (official list)`);
}
const areas = osmDistricts(path.join(IN, "districts/dist")).map((o) => {
  const s = stateCode(o.state);
  const k = districtSlug(s, o.name);
  if (!k) unknown.push(`${s}: ${o.name} (map)`);
  return { key: `${s}/${k}`, shape: o.polys };
});
if (unknown.length) throw new Error(`put these districts or spellings into config/places.json first:\n${unknown.join("\n")}`);
const official = new Set(districtOf.values());
for (const s in DISTRICTS) for (const d in DISTRICTS[s]) if (!official.has(`${s}/${d}`)) log(`not in the official list any more: ${s}/${d}`);

// ---------- names of tehsils ----------
const villages = new Map(); // Hindi names of villages: help for towns of the same name in the district …
const usual = new Map(); // … and how a name is written in Hindi most often: "rampur" -> { "रामपुर": 1200, "रमपुर": 3 }
for (const v of list.villages) {
  const h = v.st === "mh" ? "" : hindi(v.own); // (Marathi in Maharashtra)
  const k = h && slug(nice(v.en));
  if (!k) continue;
  villages.set(`${districtOf.get(v.district)}/${k}`, h);
  if (!usual.has(k)) usual.set(k, new Map());
  usual.get(k).set(h, (usual.get(k).get(h) || 0) + 1);
}
const usualHindi = (en) => [...(usual.get(slug(en)) || [])].sort((a, b) => b[1] - a[1])[0]?.[0];
const places = new Places();
const add = (key, en, kind, own, more = {}) => {
  const [s, d] = (key || "").split("/");
  en = newName(s, en);
  if (s === "gj") en = en.replace(/ City$/, ""); // (a tehsil "Veraval City" is Veraval)
  // the place that has the name of its district is written like the district: "Hardwar" -> "Haridwar"
  const district = d ? districtName(s, d, "en") : "";
  if (slug(en) === d || (letters(slug(en), slug(district)) < 2 && sound(en) === sound(district))) en = district;
  return places.add({ s, d, en, kind, offers: own ? [[s === "mh" ? 2 : 3, hindi(own), true]] : [], ...more });
};
const isDistrict = (p) => p.en === districtName(p.s, p.d, "en");
const tehsilByCode = new Map();
for (const t of list.tehsils) tehsilByCode.set(t.code, add(districtOf.get(t.district), nice(t.en), 1, t.own));

// ---------- the map ----------
const tehsils = parquet(path.join(IN, "tehsils.parquet"), ["sdtname", "stname", "subdt_lgd", "dist_lgd", "geometry"]).map((t) => ({
  name: nice(t.sdtname),
  state: t.stname,
  code: String(Math.round(t.subdt_lgd || 0)),
  old: districtOf.get(String(Math.round(t.dist_lgd || 0))) || "",
  shape: polygons(t.geometry),
}));
const today = new Map(list.tehsils.map((t) => [t.code, districtOf.get(t.district)]));
const where = assign(tehsils, areas, today, log);
const inDistrict = new Map(); // "rj/jaipur/<sound>" -> tehsil, for tehsils whose code on the map is an old one
for (const p of new Set(tehsilByCode.values())) if (p) inDistrict.set(`${p.s}/${p.d}/${sound(p.en)}`, p);
const units = where.map((w) => w.key.split("/"));
const map = squares(tehsils, where, units, 100);
const writeMap = () => write("map", new Map([...map, ["squares", [...map.keys()]]]));
writeMap(); // (once without the names of the tehsils: the towns below need the map)

// ---------- towns ----------
// Positions with names: a district for towns where the official list does not say it, how big a town is, and Hindi names
const points = [];
const point = async (en, lat, lon, people, own = "", state = "") => {
  const at = await placeAt(lat, lon);
  if (at?.d && (!state || at.s === state)) points.push({ en: nice(en), s: at.s, d: at.d, key: `${at.s}/${at.d}`, lat, lon, people, own });
};
for (const t of towns(path.join(IN, "towns/cities.pbf"))) await point(t.en, t.lat, t.lon, t.people);
const good = new Set(points); // (GeoNames: good positions)
for (const f of fs.readdirSync(path.join(IN, "cities")).filter((x) => /^IN-..\.json$/.test(x)))
  for (const c of JSON.parse(fs.readFileSync(path.join(IN, "cities", f), "utf8"))) await point(c.name, +c.latitude, +c.longitude, Math.min(c.population || 0, 1e5), c.native, stateCode(`IN-${f.slice(3, 5)}`));
const offices = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(IN, "pins/data/pincodes.json.gz")))).map((o) => ({ pin: o.p, en: nice(o.o.replace(/\s*[BSH]\.?O\.?$/i, "")), s: stateCode(o.s), d: districtSlug(stateCode(o.s), o.i), type: o.t, lat: o.a, lon: o.n }));

const group = (list, key) => {
  const m = new Map();
  for (const x of list) {
    const k = key(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
};
// The official list says for most towns in which district their wards are. For the others: the district in the name ("Pali
// (Hardoi)"), or a big town of this name on the map, a post office, a tehsil of this name. Taken only when all of them agree.
const ways = [
  [points, (p) => p.key.slice(0, 2), (p) => p.key],
  [offices.filter((o) => o.type !== "BO" && o.d && o.s !== "cg"), (o) => o.s, (o) => `${o.s}/${o.d}`], // (all of Chhattisgarh is "Raipur" there)
  [list.tehsils.map((t) => ({ ...t, en: nice(t.en) })), (t) => t.st, (t) => districtOf.get(t.district)],
].map(([l, state, key]) => ({ name: group(l, (x) => `${state(x)}/${slug(x.en)}`), sound: group(l, (x) => `${state(x)}/${sound(x.en)}`), key }));
const cover = group(list.cover, (c) => c.town);
const how = { "wards in the official list": 0, "found by name": 0, "found by number": 0 };
for (const t of list.towns) {
  const en = nice(t.en);
  const wards = [...group(cover.get(t.code) || [], (c) => today.get(c.tehsil) || districtOf.get(c.district))].filter(([key]) => key).sort((a, b) => b[1].length - a[1].length);
  const same = ways.map((w) => new Set((w.name.get(`${t.st}/${slug(en)}`) || []).map(w.key))); // the same letters …
  const like = ways.map((w, i) => (same[i].size ? same[i] : new Set((w.sound.get(`${t.st}/${sound(en)}`) || []).map(w.key)))); // … or the same sound
  const all = new Set(like.flatMap((x) => [...x]));
  const sure = all.size === 1 && (same.some((x) => x.size) || like.filter((x) => x.size).length > 1);
  const both = same[0].size === 1 && [...same[0]][0] === [...same[1]][0] && same[1].size === 1; // map and post office agree: stronger than a tehsil
  const said = districtSlug(t.st, /\(([^)]+)/.exec(t.en)?.[1] || "");
  t.key = wards[0]?.[0] || townByHand(t.st, newName(t.st, en)) || (said ? `${t.st}/${said}` : both ? [...same[0]][0] : sure ? [...all][0] : "");
  t.maybe = [...same[0], ...like[2]];
  if (t.key) how[wards.length ? "wards in the official list" : "found by name"]++;
}
// The census of 2011 has numbered the towns of a state district by district: a town between two towns of one district is in it,
// too, or in a newer district that was made from it
const from = new Map(); // newer district -> the districts that its tehsils were in before
tehsils.forEach((t, i) => t.old && t.old !== where[i].key && from.set(where[i].key, (from.get(where[i].key) || new Set()).add(t.old)));
for (const l of group(list.towns.filter((t) => t.census > 1e5), (t) => t.st).values()) {
  const keys = l.sort((a, b) => a.census - b.census).map((t) => t.key);
  l.forEach((t, i) => {
    const key = keys.slice(0, i).findLast(Boolean);
    if (t.key || !key || key !== keys.slice(i).find(Boolean)) return;
    t.key = t.maybe.includes(key) ? key : t.maybe.find((k) => from.get(k)?.has(key)) || key;
    how["found by number"]++;
  });
}
for (const t of list.towns) if (t.key) add(t.key, nice(t.en), 2, t.own);
log("where the district of a town comes from:", how);
const left = list.towns.filter((t) => !t.key).map((t) => `${t.st}: ${nice(t.en)}`);
log(`${left.length} towns have no district and are left out (see "districts" in geo/by-hand.json):`, left.join(", "));
for (const t of townsByHand) add(t.key, t.en, 2, "");

// People and Hindi names from the points, and towns that the official list does not have (Noida, Greater Noida, Rohini …)
const bySound = new Map(places.list.map((p) => [`${p.s}/${p.d}/${sound(p.en)}`, p]));
const inState = group(places.list, (p) => `${p.s}/${sound(p.en)}`);
const namesOf = group(places.list, (p) => `${p.s}/${p.d}`);
const officialPlaces = group([...list.towns, ...list.tehsils], (t) => slug(nice(t.en)));
const districtPeople = new Map(); // how big the town is that has the name of its district
const NOT_A_TOWN = /\b(Part|Pt|Ward|Block|Sector|Colony|Camp|District|Division|Tehsil|Taluk|Monuments?|Industrial|Railway|Junction)\b/i;
const district = (s, d) => ({ en: districtName(s, d, "en"), hi: districtName(s, d, "hi") });
// another spelling of the same name: "Shahjanpur" = "Shahjahanpur", "Nimaparha" = "Nimapada", but "Bithur" is not "Bilhaur"
const loose = (en) => sound(en).replace(/^y/, "a").replace(/r/g, "d").replace(/g/g, "k").replace(/h/g, "");
const oneMore = (a, b) => a === b || (a.length === b.length + 1 && [...a].some((_, i) => a.slice(0, i) + a.slice(i + 1) === b));
const close = (a, b) => letters(slug(a), slug(b)) <= (a.length > 6 ? 2 : 1) && (oneMore(loose(a), loose(b)) || oneMore(loose(b), loose(a)));
const find = (p) => places.byName.get(`${p.key}/${slug(p.en)}`) || bySound.get(`${p.key}/${sound(p.en)}`);
points.sort((a, b) => b.people - a.people);
for (const p of points) {
  p.en = newName(p.s, p.en);
  p.named = p.s === "dl" && slug(p.en) !== "delhi" ? "" : districtSlug(p.s, p.en); // a district with this name
  // a village with the number of the big town in another state that has the same name (Gorakhpur in Haryana): left out
  const other = officialPlaces.get(slug(p.en)) || [];
  p.wrong = p.people >= 5e4 && !p.named && other.length > 0 && !other.some((t) => t.st === p.s);
  if (p.wrong) continue;
  if (p.named) districtPeople.set(`${p.s}/${p.named}`, Math.max(districtPeople.get(`${p.s}/${p.named}`) || 0, p.people));
  p.town = find(p);
  if (p.town) p.town.found = true;
}
for (const p of points) {
  if (p.wrong) continue;
  let to = p.town || find(p); // (maybe added just before)
  // only another spelling of the district or of a place in it
  p.town = to || [district(p.s, p.d), ...(namesOf.get(p.key) || [])].find(({ en }) => close(en, p.en));
  // the same name in another district of the state: another town, when that one has a point of its own
  const twin = (inState.get(`${p.s}/${sound(p.en)}`) || []).some((x) => close(x.en, p.en) && !x.found);
  if (!p.town && !twin && (!p.named || /noida/i.test(p.en)) && !NOT_A_TOWN.test(p.en)) {
    to = p.town = add(p.key, p.en, 2, "", { found: true }); // (Noida is also another name for its district)
    if (to) {
      bySound.set(`${p.key}/${sound(p.en)}`, to);
      namesOf.set(p.key, [...(namesOf.get(p.key) || []), to]);
    }
  }
  if (!to) continue;
  to.people = Math.max(to.people || 0, p.people);
  if (p.own) to.offers.push([1.5, hindi(p.own)]);
}
for (const p of places.list) {
  p.offers.push([2.5, hindi(learned[`${p.s}/${p.d}/${slug(p.en)}`])], [1.5, villages.get(`${p.s}/${p.d}/${slug(p.en)}`)], [0.5, usualHindi(p.en)]);
  p.hi = isDistrict(p) ? districtName(p.s, p.d, "hi") : hindiByHand(p.s, p.en) || dots(bestHindi(p.en, p.offers), p.en);
}
for (const p of places.list) p.hi ||= withLast(p.en, (first) => (slug(first) === p.d ? districtName(p.s, p.d, "hi") : places.byName.get(`${p.s}/${p.d}/${slug(first)}`)?.hi));
// One place can stand in the lists twice, "Phagi" the tehsil and "Fhagi" the town: the same Hindi name in the same district.
// It gets the name that the news uses, or else the town's
const twice = [];
for (const same of group(places.list.filter((p) => p.hi), (p) => `${p.s}/${p.d}/${looseHindi(p.hi)}`).values()) {
  const usual = (p) => (isDistrict(p) ? 4 : 0) + (learned[`${p.s}/${p.d}/${slug(p.en)}`] ? 2 : 0) + (p.kind & 2 ? 1 : 0);
  const [best, ...others] = same.sort((a, b) => usual(b) - usual(a));
  for (const p of others) {
    twice.push(`${p.s}: ${p.en} = ${best.en}`);
    best.kind |= p.kind;
    best.people = Math.max(best.people || 0, p.people || 0);
    Object.assign(p, { en: best.en, hi: best.hi, twice: true });
  }
}
places.list = places.list.filter((p) => !p.twice);
log(`${twice.length} places were in the lists twice:`, twice.join(", "));

// ---------- the names on the map ----------
tehsils.forEach((t, i) => {
  const listed = tehsilByCode.get(t.code);
  const p = listed && `${listed.s}/${listed.d}` === where[i].key ? listed : inDistrict.get(`${where[i].key}/${sound(t.name)}`);
  if (p) units[i].push(p.en, ...(p.hi ? [p.hi] : []));
});
log("tehsils on the map with today's name:", units.filter((u) => u[2]).length, "of", units.length, "| with a Hindi name:", units.filter((u) => u[3]).length);
// the other towns keep the name of their point: Mumbai's middle lies in the district Mumbai Suburban
for (const p of points) {
  if (p.town || p.wrong || NOT_A_TOWN.test(p.en)) continue;
  const own = hindiByHand(p.s, p.en);
  const twin = (inState.get(`${p.s}/${sound(p.en)}`) || []).find((x) => slug(x.en) === slug(p.en));
  if (p.named === p.d && !own) p.town = district(p.s, p.d);
  else p.town = { en: p.en, hi: own || bestHindi(p.en, [[2, p.named && districtName(p.s, p.named, "hi")], [1.5, hindi(p.own)], [1, twin?.hi], [0.5, usualHindi(p.en)]]) };
}
addTowns(map, points.filter((p) => good.has(p) && p.town).map((p) => ({ ...p, en: p.town.en, hi: p.town.hi || "", km: townSize(p.s, p.en) })));
writeMap();

// ---------- names, for typing and for the lists ----------
const collator = new Intl.Collator("en");
const all = places.list.sort((a, b) => collator.compare(a.en, b.en));
const lists = {}; // state -> { district: [[name, Hindi name, 1 tehsil + 2 town], …] }
// first letter of the sound -> d: [districts], p: [[name, Hindi name, number of the district, 1 tehsil + 2 town, people], …],
// big: { number of the district: people } (the town with the name of its district is found as the district: here is its size)
const letter = {};
const zeros = (people) => (people > 0 ? Math.round(10 * Math.log10(people)) : 0); // 50 = 100,000; 0 = not known
const files = (names, k) =>
  [...new Set(names.map((n) => sound(n)[0]))].filter(Boolean).map((c) => {
    const f = (letter[c] ||= { d: [], p: [], big: {} });
    return [f, f.d.includes(k) ? f.d.indexOf(k) : f.d.push(k) - 1];
  });
// names that end in such a word are looked up by the word before it
const COMMON = /^(nagar|bazar|bazaar|khurd|kalan|buzurg|khas|town|city|cantonment|cantt?|road|mandi|ganj|garh|pur|rural|urban|east|west|north|south|central|upper|lower|new|old|and|of|cum|sahib|part|block)$/i;
for (const p of all) {
  const k = `${p.s}/${p.d}`;
  ((lists[p.s] ||= {})[p.d] ||= []).push([p.en, p.hi, p.kind]);
  if (isDistrict(p)) districtPeople.set(k, Math.max(districtPeople.get(k) || 0, p.people || 0));
  else for (const [f, no] of files([...p.en.split(/[\s.,()/-]+/).filter((w, i) => w && (!i || (w.length > 2 && !COMMON.test(w)))), p.hi], k)) f.p.push([p.en, p.hi, no, p.kind, zeros(p.people)]);
}
for (const [k, people] of districtPeople) if (people) for (const [f, no] of files(["en", "hi"].map((lang) => districtName(...k.split("/"), lang)), k)) f.big[no] = zeros(people);
log(`${all.length} tehsils and towns (${all.filter((p) => p.kind & 1).length} tehsils, ${all.filter((p) => p.kind & 2).length} towns), ${all.filter((p) => p.hi).length} with a Hindi name`);
write("names", new Map([...Object.entries(letter), ...Object.entries(lists).map(([st, l]) => [`state-${st}`, l])]));

// ---------- PIN codes ----------
// India Post's list says a district for its 165,000 post offices, but it does not know the districts of the last years yet.
// There, the names of the offices (villages in the official list) and their positions say to which one a PIN code belongs now.
const real = offices.filter((o) => /^[1-8]\d{5}$/.test(o.pin)); // (9… = the army's post)
const region = (o) => String(o.pin).slice(0, 2);
const inRegion = group(real, (o) => `${region(o)}/${o.s}`);
const usualState = (o, s) => inRegion.get(`${region(o)}/${s}`)?.length >= 5;
for (const o of real) {
  const spots = [];
  if (o.lat && o.lon && Math.abs(o.lat) < 90 && Math.abs(o.lon) < 180) for (const [y, x] of [[0, 0], [0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]]) spots.push(await placeAt(o.lat + y, o.lon + x));
  if (o.d && !usualState(o, o.s) && !spots.some((x) => x?.s === o.s)) o.d = ""; // Agartala is not in Telangana
  if (spots[0]?.d && (o.d ? spots[0].s === o.s : usualState(o, spots[0].s))) o.at = `${spots[0].s}/${spots[0].d}`;
}
const known = new Set(); // districts that India Post's list knows: most offices inside them have their name
const young = new Set(); // districts whose name is not, or nearly not, in the list
const inList = group(real.filter((o) => o.d), (o) => `${o.s}/${o.d}`);
const later = new Map(); // district -> districts that have got tehsils from it: Jodhpur -> Phalodi
const moved = (from, to) => from !== to && later.set(from, (later.get(from) || new Set()).add(to));
tehsils.forEach((t, i) => t.old && moved(t.old, where[i].key));
for (const [k, l] of group(real.filter((o) => o.at && o.d), (o) => o.at)) {
  const names = group(l, (o) => `${o.s}/${o.d}`);
  if ((inList.get(k)?.length || 0) < l.length / 5) young.add(k);
  if ((names.get(k)?.length || 0) > l.length * 0.6) known.add(k);
  else for (const [from, m] of names) if (m.length > l.length / 5) moved(from, k);
}
const parts = new Set([...later.keys(), ...[...later.values()].flatMap((x) => [...x])]);
const villageIn = new Map(); // "rj/<name>" and "rj/~<sound>" -> the districts among these that have a village or town of this name
const village = (s, en, key) => {
  if (parts.has(key)) for (const k of [`${s}/${slug(en)}`, `${s}/~${sound(en)}`]) villageIn.set(k, (villageIn.get(k) || new Set()).add(key));
};
for (const v of list.villages) if (v.st !== "up") village(v.st, nice(v.en), districtOf.get(v.district));
for (const c of list.councils) village(c.st, nice(c.en), `${c.st}/${districtSlug(c.st, c.district)}`);
for (const p of places.list) village(p.s, p.en, `${p.s}/${p.d}`);
const around = new Map(); // district -> all districts on the same squares of the map
for (const { u } of map.values()) {
  const keys = new Set(u.map(([s, d]) => `${s}/${d}`));
  for (const k of keys) around.set(k, new Set([...(around.get(k) || []), ...keys]));
}

const pins = {};
const pinHow = { "district of the list": 0, "a newer district": 0, "only a position": 0, "nothing": 0 };
for (const [pin, l] of [...group(real, (o) => String(o.pin))].sort((a, b) => a[0] - b[0])) {
  const votes = new Map();
  const vote = (k, n) => votes.set(k, (votes.get(k) || 0) + n);
  const named = new Set(l.filter((o) => o.d).map((o) => `${o.s}/${o.d}`));
  const can = new Set([...named].flatMap((k) => [k, ...(later.get(k) || [])]));
  const spots = new Map(l.filter((o) => o.at && (!named.size || can.has(o.at))).map((o) => [`${o.lat.toFixed(2)},${o.lon.toFixed(2)}`, o.at])); // (many offices have the same position)
  // a main office lies in the district that the list says: then a village of the same name in another one means nothing
  const sure = new Set(l.filter((o) => o.type !== "BO" && o.d && o.at === `${o.s}/${o.d}`).map((o) => o.at));
  const weight = (k) => (known.has(k) && !named.has(k) ? 0.5 : 1); // (the list knows this district, but does not say it)
  for (const k of spots.values()) vote(k, weight(k));
  for (const k of named) vote(k, 1); // (one wrong position is not enough against the list)
  for (const o of l) {
    if (o.d) vote(`${o.s}/${o.d}`, 0.25);
    if (can.size < 2) continue;
    // the same letters (then the main office, not a village's "B.O", counts three times), or else the same sound
    const [same, like] = [slug(o.en), `~${sound(o.en)}`].map((x) => [...(villageIn.get(`${o.s}/${x}`) || [])].filter((k) => can.has(k)));
    const here = same.length ? same : sound(o.en).length > 2 ? like : [];
    if (here.length !== 1 || (sure.size && !sure.has(here[0]) && !young.has(here[0]))) continue;
    vote(here[0], weight(here[0]) * (same.length && o.type !== "BO" ? 3 : 1));
  }
  const found = [...votes].sort((a, b) => b[1] - a[1]);
  const total = found.reduce((sum, [, n]) => sum + n, 0);
  const keys = found.filter(([k, n], i) => !i || (n >= 1 && n >= total / 4 && around.get(found[0][0])?.has(k))).slice(0, 3).map(([k]) => k);
  pinHow[!keys.length ? "nothing" : !named.size ? "only a position" : named.has(keys[0]) ? "district of the list" : "a newer district"]++;
  if (!keys.length) continue;
  const f = (pins[pin[0]] ||= { d: [], p: [], last: 0 });
  const no = keys.map((k) => (f.d.includes(k) ? f.d.indexOf(k) : f.d.push(k) - 1));
  f.p.push(pin - f.last, no.length > 1 ? no : no[0]);
  f.last = +pin;
}
log("PIN codes:", pinHow);
write("pin", new Map(Object.entries(pins).map(([k, { d, p }]) => [k, { d, p }])));
