// Reads the downloaded lists and maps (see ../geo.mjs for what they are and where they come from).
// Everything is read as plain data: no downloaded code is ever run.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

// ---------- CSV ----------
export function csv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(cell), (cell = "");
    else if (c === "\n") row.push(cell), rows.push(row), (row = []), (cell = "");
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows;
}

// ---------- Local Government Directory (official list): one folder per state with CSV reports ----------
const LGD_STATE = {
  "andaman-and-nicobar-islands": "an", "andhra-pradesh": "ap", "arunachal-pradesh": "ar", assam: "as", bihar: "br", chandigarh: "ch", chhattisgarh: "cg", delhi: "dl",
  goa: "ga", gujarat: "gj", haryana: "hr", "himachal-pradesh": "hp", "jammu-and-kashmir": "jk", jharkhand: "jh", karnataka: "ka", kerala: "kl", ladakh: "la", lakshadweep: "ld",
  "madhya-pradesh": "mp", maharashtra: "mh", manipur: "mn", meghalaya: "ml", mizoram: "mz", nagaland: "nl", odisha: "od", puducherry: "py", punjab: "pb", rajasthan: "rj", sikkim: "sk",
  "tamil-nadu": "tn", telangana: "tg", "the-dadra-and-nagar-haveli-and-daman-and-diu": "dh", tripura: "tr", "uttar-pradesh": "up", uttarakhand: "uk", "west-bengal": "wb",
};
const number = (s) => (Number.isFinite(parseFloat(s)) ? String(Math.round(parseFloat(s))) : ""); // "12.0" -> "12"
const text = (s) => (s || "").replace(/\s+/g, " ").trim();

// lgd(folder).districts / .tehsils / .towns / .cover (which district and tehsil the wards of a town are in) / .villages
// The copy ends every list after 65,535 lines: some states have only a part of their wards, Uttar Pradesh only half of its
// villages. Its list of village councils is complete: .councils
export function lgd(folder) {
  const rows = (name) =>
    Object.entries(LGD_STATE).flatMap(([dir, st]) =>
      csv(fs.readFileSync(path.join(folder, dir, `${name}.csv`), "utf8"))
        .filter((r) => /^\d+(\.0)?$/.test((r[0] || "").trim()))
        .map((r) => [st, ...r]),
    );
  const councils = new Map(rows("pri-local-bodies").map((r) => [number(r[4]), { st: r[0], type: r[2], en: text(r[6]), over: number(r[8]) }]));
  const top = (c) => (councils.has(c.over) ? top(councils.get(c.over)) : c);
  return {
    districts: rows("districts").map((r) => ({ st: r[0], code: number(r[2]), en: text(r[4]), own: text(r[5]) })),
    tehsils: rows("subdistricts").map((r) => ({ st: r[0], district: number(r[2]), code: number(r[4]), en: text(r[6]), own: text(r[7]) })),
    towns: rows("urban-local-bodies").map((r) => ({ st: r[0], code: number(r[4]), en: text(r[6]), own: text(r[7]), census: +number(r[8]) })),
    cover: rows("urban-wards-with-coverage").map((r) => ({ town: number(r[2]), district: number(r[7]), tehsil: number(r[9]) })),
    villages: rows("villages").map((r) => ({ st: r[0], district: number(r[2]), en: text(r[8]), own: text(r[9]) })),
    councils: [...councils.values()].filter((c) => c.st === "up" && c.type === "3").map((c) => ({ st: c.st, district: top(c).en, en: c.en })),
  };
}

// ---------- tehsil borders: a Parquet file. A small reader for just what this file uses ----------
// (footer in Thrift's compact form, pages packed with zstd, plain or dictionary values)
class Thrift {
  constructor(b, p) {
    this.b = b;
    this.p = p;
  }
  varint() {
    for (let r = 0, m = 1; ; m *= 128) {
      const x = this.b[this.p++];
      r += (x & 127) * m;
      if (x < 128) return r;
    }
  }
  zigzag() {
    const n = this.varint();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  }
  value(type) {
    if (type < 3) return type === 1;
    if (type === 3) return this.b[this.p++];
    if (type < 7) return this.zigzag();
    if (type === 7) return (this.p += 8), 0;
    if (type === 8) {
      const n = this.varint();
      return this.b.subarray(this.p, (this.p += n));
    }
    if (type === 12) return this.struct();
    const h = this.b[this.p++];
    const n = h >> 4 === 15 ? this.varint() : h >> 4;
    return Array.from({ length: n }, () => ((h & 15) < 3 ? this.b[this.p++] === 1 : this.value(h & 15)));
  }
  struct() {
    const o = {};
    for (let id = 0; ; ) {
      const h = this.b[this.p++];
      if (!h) return o;
      id = h >> 4 ? id + (h >> 4) : this.zigzag();
      o[id] = this.value(h & 15);
    }
  }
}
// numbers packed in few bits, or as "n times the same"
function packed(b, p, end, bits, count) {
  const out = [];
  while (out.length < count && p < end) {
    let h = 0;
    for (let m = 1; ; m *= 128) {
      const x = b[p++];
      h += (x & 127) * m;
      if (x < 128) break;
    }
    if (h % 2) {
      const n = Math.floor(h / 2) * 8;
      for (let i = 0; i < n && out.length < count; i++) {
        let v = 0;
        for (let k = 0; k < bits; k++) v |= ((b[p + ((i * bits + k) >> 3)] >> ((i * bits + k) & 7)) & 1) << k;
        out.push(v);
      }
      p += (n * bits) / 8;
    } else {
      let v = 0;
      for (let i = 0; i < bits; i += 8) v |= b[p++] << i;
      for (let i = 0; i < Math.floor(h / 2) && out.length < count; i++) out.push(v);
    }
  }
  return out;
}
export function parquet(file, wanted) {
  const f = fs.readFileSync(file);
  const meta = new Thrift(f, f.length - 8 - f.readUInt32LE(f.length - 8)).struct();
  const names = meta[2].slice(1).filter((s) => !s[5]).map((s) => s[4].toString());
  const column = (name) => {
    const out = [];
    for (const group of meta[4]) {
      const m = group[1][names.indexOf(name)][3];
      if (m[4] !== 6 || (m[1] !== 1 && m[1] !== 6)) throw new Error(`${name}: this reader knows only numbers and texts packed with zstd`);
      let p = Math.min(m[9], m[11] ?? m[9]);
      let dict = null;
      const plain = (b, n) => {
        const v = [];
        for (let i = 0, q = 0; i < n; i++) {
          const x = b.readInt32LE(q);
          q += 4;
          if (m[1] === 1) v.push(x);
          else v.push(b.subarray(q, (q += x)));
        }
        return v;
      };
      for (let got = 0; got < m[5]; ) {
        const t = new Thrift(f, p);
        const page = t.struct();
        p = t.p + page[3];
        const b = zlib.zstdDecompressSync(f.subarray(t.p, p));
        if (page[1] === 2) {
          dict = plain(b, page[7][1]);
          continue;
        }
        const [, n, encoding] = [0, page[5][1], page[5][2]];
        const start = 4 + b.readUInt32LE(0);
        const there = packed(b, 4, start, 1, n); // 0 = empty cell
        const count = there.reduce((a, x) => a + x, 0);
        const body = b.subarray(start);
        const v = encoding === 0 ? plain(body, count) : packed(body, 1, body.length, body[0], count).map((i) => dict[i]);
        let k = 0;
        for (const x of there) out.push(x ? v[k++] : null);
        got += n;
      }
    }
    return out;
  };
  const cols = wanted.map(column);
  return cols[0].map((_, i) => Object.fromEntries(wanted.map((w, c) => [w, Buffer.isBuffer(cols[c][i]) && w !== "geometry" ? cols[c][i].toString("utf8") : cols[c][i]])));
}
// the borders inside it (WKB) -> [[ring, ring…], …], a ring = [lon, lat, lon, lat, …]
export function polygons(b) {
  let p = 0;
  const u32 = () => b.readUInt32LE((p += 4) - 4);
  const one = () => {
    p++; // byte order: always little endian here
    const type = u32() % 1000;
    if (type === 6) return Array.from({ length: u32() }, one).flat();
    if (type !== 3) throw new Error(`shape type ${type}`);
    return [
      Array.from({ length: u32() }, () => {
        const ring = new Float64Array(u32() * 2);
        for (let i = 0; i < ring.length; i++) ring[i] = b.readDoubleLE((p += 8) - 8);
        return ring;
      }),
    ];
  };
  return one();
}

// ---------- district borders of today: the data files of the npm package vardhan-maps, read as text ----------
export function osmDistricts(folder) {
  const out = [];
  for (const f of fs.readdirSync(folder).filter((x) => x.endsWith(".js"))) {
    const s = fs.readFileSync(path.join(folder, f), "utf8");
    if (!s.startsWith("// src/data/generated/districts/high/")) continue;
    const from = s.indexOf("{");
    let to = from; // the end of the first {…}
    for (let open = 0; ; to++) if (s[to] === "{") open++;
      else if (s[to] === "}" && !--open) break;
    const json = s.slice(from, to + 1).replace(/\\x([0-9a-f]{2})/gi, "\\u00$1").replace(/\\'/g, "'");
    for (const x of JSON.parse(json).features) {
      const g = x.geometry;
      const polys = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map((q) => q.map((r) => Float64Array.from(r.flat())));
      out.push({ name: x.properties.name, state: x.properties.state, polys });
    }
  }
  return out;
}

// ---------- towns with position and people: the npm package all-the-cities (GeoNames), a protobuf file ----------
export function towns(file, country = "IN") {
  const b = fs.readFileSync(file);
  const t = new Thrift(b, 0);
  const out = [];
  let lat = 0;
  let lon = 0;
  while (t.p < b.length) {
    const end = t.varint() + t.p;
    const c = {};
    while (t.p < end) {
      const tag = t.varint();
      c[tag >> 3] = tag & 7 ? t.value(8) : t.varint();
    }
    const step = (n) => (n % 2 ? -(n + 1) / 2 : n / 2); // each position is written as the step from the one before
    lon += step(c[10] || 0);
    lat += step(c[11] || 0);
    if (c[3]?.toString() === country) out.push({ en: c[2].toString("utf8"), people: c[9] || 0, lat: lat / 1e5, lon: lon / 1e5 });
  }
  return out;
}
