// Which district does every tehsil on the map belong to today? And the map squares made from that.
import { stateCode } from "../../lib/places.mjs";
import { GRID, PAD, STEP, apart, boxOf, cellArea, cells, clip, pack, shortenAll, shortenRing, squareBox, thickness } from "./shapes.mjs";

// ---------- decided by hand ----------
// Tehsils that came to another district after the map was drawn. (Without a line here the map is believed, not the list,
// when both disagree: many codes on the map are simply wrong. The tool prints every case.)
const MOVED = {
  581: "rj/balotra", // Gudha Malani and Dhorimanna: from Barmer to Balotra, end of 2025
  6050: "rj/balotra",
  396: "hr/hansi", // Hansi and Narnaund: from Hisar to the new district Hansi, end of 2025
  395: "hr/hansi",
  1820: "nl/shamator", // Sotokur, Chessore and Mangko: from Tuensang to the new district Shamator
  1827: "nl/shamator",
  1828: "nl/shamator",
  2044: "as/sonitpur", // Na-Duar: back from Biswanath to Sonitpur
};
// Districts so new that no free map has their border: offered as "or here?"
const NO_BORDER = { 14: ["la/sankoo"], 10: ["la/changthang"], 12: ["la/sham"] };
// The official map gives Noida's Sector 62 to Ghaziabad. Inside this box the newer map is right.
const EXTRA = { 739: { key: "up/gautam-buddh-nagar", box: [77.3565, 28.6, 77.4, 28.64] } };

const THICK = 1.2; // km: thinner strips along a border are only two different drawings of the same border
const STATES = { "ANDAMAN & NICOBAR": "an", "DADRA,NAGAR HAVELI,DAMAN & DIU": "dh", "JAMMU & KASHMIR": "jk" };

// tehsils = [{ shape, code, name, state, old: district on the map }], areas = [{ key, shape }] today's districts,
// list = Map(code -> today's district in the official list). -> for each tehsil { key, parts: [[key, shape or null]…] }
export function assign(tehsils, areas, list, say = () => {}) {
  const used = {};
  for (const t of tehsils) used[t.code] = (used[t.code] || 0) + 1;
  for (const a of areas) a.box = boxOf(a.shape);
  return tehsils.map((t) => {
    const box = boxOf(t.shape);
    const mine = cells(t.shape, box);
    const total = mine.reduce((a, x) => a + x, 0) || 1;
    const share = new Map();
    for (const a of areas) {
      if (apart(a.box, box)) continue;
      const both = cells(a.shape, box).map((x, i) => x & mine[i]);
      const n = both.reduce((s, x) => s + x, 0);
      if (!n) continue;
      const old = share.get(a.key);
      share.set(a.key, { n: n + (old?.n || 0), area: old ? old.area.map((x, i) => x | both[i]) : both, shape: [...(old?.shape || []), ...a.shape] });
    }
    const by = [...share].sort((a, b) => b[1].n - a[1].n);
    const covered = by.reduce((s, [, x]) => s + x.n, 0);
    const listed = used[t.code] === 1 ? list.get(t.code) || "" : "";
    const sure = listed === t.old ? listed : ""; // the official list, where the code on the map can be trusted
    if (MOVED[t.code]) return { key: MOVED[t.code], parts: [] };
    const extra = (NO_BORDER[t.code] || []).map((k) => [k, null]);
    if (!sure && covered < total / 2) return { key: `${STATES[t.state] || stateCode(t.state)}/`, parts: [] };
    if (!by.length) return { key: sure, parts: [] };
    const mixed = by[0][1].n / covered < 0.95 || by.slice(1).some(([k]) => k === listed);
    const thick = mixed ? by.slice(1).filter(([, x]) => thickness(x.area, box) >= THICK) : [];
    if (!thick.length || (by[0][1].n / covered >= 0.95 && !thick.some(([k]) => k === listed))) {
      const key = sure || by[0][0];
      if (EXTRA[t.code]) extra.push([EXTRA[t.code].key, areas.filter((a) => a.key === EXTRA[t.code].key).flatMap((a) => a.shape), EXTRA[t.code].box]);
      if (listed && listed !== by[0][0]) say(`${t.name} [${t.code}]: list ${listed}, map ${by[0][0]} -> ${key}`);
      return { key, parts: extra };
    }
    const here = [by[0], ...thick];
    const base = here.find(([k]) => k === listed) || by[0];
    say(`${t.name} [${t.code}] is cut: ${here.map(([k, x]) => `${k} ${((100 * x.n) / covered).toFixed(0)} % = ${Math.round(x.n * cellArea(box, GRID))} km2`).join(", ")}; the name stays with ${base[0]}`);
    return { key: base[0], parts: [...here.filter((x) => x !== base).map(([k, x]) => [k, x.shape]), ...extra] };
  });
}

// units = for each tehsil its line in the files: [state, district, tehsil, tehsil in Hindi] (the names can be added later)
// -> Map("<lon>_<lat>" -> { u, p, x }) (and t, see addTowns), the form that src/assets/js/place.js reads
export function squares(tehsils, places, units, metres) {
  const out = new Map();
  const shapes = shortenAll(tehsils.map((t) => t.shape), metres);
  shapes.forEach((shape, i) => {
    if (!shape.length) return;
    const b = boxOf(shape);
    // the other district's area, only as far as this tehsil goes
    const parts = places[i].parts.map(([key, area, box = b]) => [...key.split("/"), area && area.flat().map((r) => clip(r, box)).filter((r) => r.length > 5).map((r) => shortenRing(r, metres / 2))]);
    for (let tx = Math.floor(b[0] - PAD); tx <= Math.floor(b[2] + PAD); tx++)
      for (let ty = Math.floor(b[1] - PAD); ty <= Math.floor(b[3] + PAD); ty++) {
        const inSquare = (rings) => rings.map((r) => clip(r, squareBox(tx, ty))).map((r) => pack(r, tx, ty)).filter(Boolean);
        const rings = inSquare(shape.flat());
        if (!rings.length) continue;
        const k = `${tx}_${ty}`;
        if (!out.has(k)) out.set(k, { u: [], p: [], x: {} });
        const q = out.get(k);
        q.u.push(units[i]);
        q.p.push(rings);
        const x = parts.map(([ps, pd, area]) => (area ? [ps, pd, inSquare(area)] : [ps, pd])).filter((p) => !p[2] || p[2].length);
        if (x.length) q.x[q.u.length - 1] = x;
      }
  });
  return out;
}

// Towns in the squares: t = [name, Hindi name, number of a tehsil in the same district, x, y, how far the town goes (x 100 m)]
export function addTowns(map, towns) {
  for (const q of map.values()) q.t = [];
  for (const p of towns) {
    // from the middle to the edge of an Indian town: 20,000 people 1.5 km, 100,000 3 km, 1 million 8 km, 10 million 20 km
    const km = p.km || 1.5 * (Math.max(p.people, 1000) / 20000) ** 0.42;
    const [dy, dx] = [km / 111, km / 111 / Math.cos((p.lat * Math.PI) / 180)];
    for (let tx = Math.floor(p.lon - dx); tx <= Math.floor(p.lon + dx); tx++)
      for (let ty = Math.floor(p.lat - dy); ty <= Math.floor(p.lat + dy); ty++) {
        const q = map.get(`${tx}_${ty}`);
        const no = q ? q.u.findIndex((u) => u[0] === p.s && u[1] === p.d) : -1;
        if (no >= 0) q.t.push([p.en, p.hi, no, Math.round((p.lon - tx) / STEP), Math.round((p.lat - ty) / STEP), Math.max(5, Math.round(km * 10))]);
      }
  }
}
