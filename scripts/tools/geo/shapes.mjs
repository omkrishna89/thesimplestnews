// Geometry for the map squares. A shape = [[ring, ring…], …], a ring = [lon, lat, lon, lat, …], in degrees.
const KM = 111.195; // one degree of latitude

export function boxOf(shape) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [outer] of shape)
    for (let i = 0; i < outer.length; i += 2) {
      b[0] = Math.min(b[0], outer[i]);
      b[1] = Math.min(b[1], outer[i + 1]);
      b[2] = Math.max(b[2], outer[i]);
      b[3] = Math.max(b[3], outer[i + 1]);
    }
  return b;
}
export const apart = (a, b) => a[0] > b[2] || a[2] < b[0] || a[1] > b[3] || a[3] < b[1];

// ---------- a shape as little cells: which cells of a grid over the box lie inside ----------
export const GRID = 240;
export function cells(shape, [x0, y0, x1, y1], n = GRID) {
  const inside = new Uint8Array(n * n);
  const dx = (x1 - x0) / n;
  const dy = (y1 - y0) / n;
  const rows = Array.from({ length: n }, () => []); // where the borders cross the middle of each row
  for (const r of shape.flat())
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const [ax, ay, bx, by] = [r[j], r[j + 1], r[i], r[i + 1]];
      if (ay === by) continue;
      const first = Math.max(0, Math.ceil((Math.min(ay, by) - y0) / dy - 0.5));
      const last = Math.min(n - 1, Math.ceil((Math.max(ay, by) - y0) / dy - 0.5) - 1);
      for (let q = first; q <= last; q++) rows[q].push(ax + ((y0 + (q + 0.5) * dy - ay) * (bx - ax)) / (by - ay));
    }
  rows.forEach((xs, q) => {
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil((xs[k] - x0) / dx - 0.5));
      const to = Math.min(n - 1, Math.ceil((xs[k + 1] - x0) / dx - 0.5) - 1);
      for (let c = from; c <= to; c++) inside[q * n + c] = 1;
    }
  });
  return inside;
}

// How thick is an area at its thickest place? (km from its edge to its middle.) Two maps never draw a border in exactly
// the same way: a long thin strip along it means nothing, a thick piece is really another district.
export function thickness(area, [x0, y0, x1, y1], n = GRID) {
  const kx = ((x1 - x0) / n) * KM * Math.cos((y0 * Math.PI) / 180);
  const ky = ((y1 - y0) / n) * KM;
  const far = new Float64Array(n * n);
  const at = (x, y) => (x < 0 || y < 0 || x >= n || y >= n ? 0 : far[y * n + x]);
  for (let i = 0; i < far.length; i++) far[i] = area[i] ? Infinity : 0;
  const pass = (s) => {
    for (let q = 0; q < n; q++)
      for (let c = 0; c < n; c++) {
        const [x, y] = s > 0 ? [c, q] : [n - 1 - c, n - 1 - q];
        const i = y * n + x;
        if (area[i]) far[i] = Math.min(far[i], at(x - s, y) + kx, at(x, y - s) + ky, Math.min(at(x - s, y - s), at(x + s, y - s)) + Math.hypot(kx, ky));
      }
  };
  pass(1);
  pass(-1);
  return far.reduce((a, x) => Math.max(a, x), 0);
}
export const cellArea = ([x0, y0, x1, y1], n = GRID) => (((x1 - x0) * KM * Math.cos((y0 * Math.PI) / 180)) / n) * (((y1 - y0) * KM) / n);

// ---------- shorter borders ----------
// Leaves out the points of a line that lie less than "metres" beside it (Douglas-Peucker); the two ends stay.
function shorten(line, metres) {
  const n = line.length / 2;
  const cos = Math.cos((line[1] * Math.PI) / 180);
  const limit = metres / (KM * 1000);
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const todo = [[0, n - 1]];
  while (todo.length) {
    const [i, j] = todo.pop();
    const [ax, ay] = [line[2 * i] * cos, line[2 * i + 1]];
    const [dx, dy] = [line[2 * j] * cos - ax, line[2 * j + 1] - ay];
    const len = dx * dx + dy * dy;
    let worst = limit * limit;
    let at = -1;
    for (let k = i + 1; k < j; k++) {
      const [px, py] = [line[2 * k] * cos - ax, line[2 * k + 1] - ay];
      const t = len ? Math.min(1, Math.max(0, (px * dx + py * dy) / len)) : 0;
      const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d > worst) [worst, at] = [d, k];
    }
    if (at < 0) continue;
    keep[at] = 1;
    todo.push([i, at], [at, j]);
  }
  return line.filter((_, i) => keep[i >> 1]);
}
// one ring alone
export function shortenRing(ring, metres) {
  let far = 0;
  for (let i = 2, best = 0; i < ring.length; i += 2) {
    const d = (ring[i] - ring[0]) ** 2 + (ring[i + 1] - ring[1]) ** 2;
    if (d > best) [best, far] = [d, i];
  }
  const closed = [...ring, ring[0], ring[1]];
  return [...shorten(closed.slice(0, far + 2), metres).slice(0, -2), ...shorten(closed.slice(far), metres).slice(0, -2)];
}
// Many shapes that touch each other: a border that two of them share must be shortened in the same way for both, or there
// would be holes between them. So all rings are cut into lines at the points where borders meet, and each line is shortened once.
export function shortenAll(shapes, metres) {
  const E = 1e6;
  const key = (x, y) => Math.round(x * E) * 2 ** 27 + Math.round((y + 10) * E);
  const ids = new Map();
  const X = [];
  const Y = [];
  const id = (x, y) => {
    const k = key(x, y);
    let i = ids.get(k);
    if (i === undefined) ids.set(k, (i = X.push(Math.round(x * E) / E) - 1)), Y.push(Math.round(y * E) / E);
    return i;
  };
  const toIds = (ring) => {
    const v = [];
    for (let i = 0; i < ring.length; i += 2) {
      const p = id(ring[i], ring[i + 1]);
      if (p !== v.at(-1)) v.push(p);
    }
    if (v.length > 1 && v[0] === v.at(-1)) v.pop();
    return v;
  };
  const all = shapes.map((shape) => shape.map((rings) => rings.map(toIds).filter((v) => v.length > 2)));
  // a point is a meeting point when it does not have the same two neighbours in every ring
  const n1 = new Int32Array(X.length).fill(-1);
  const n2 = new Int32Array(X.length).fill(-1);
  const meets = new Uint8Array(X.length);
  for (const v of all.flat(2))
    v.forEach((c, i) => {
      const a = v[(i + v.length - 1) % v.length];
      const b = v[(i + 1) % v.length];
      const [lo, hi] = a < b ? [a, b] : [b, a];
      if (n1[c] < 0) [n1[c], n2[c]] = [lo, hi];
      else if (n1[c] !== lo || n2[c] !== hi) meets[c] = 1;
    });
  const done = new Map(); // line -> its short form, always kept in the same direction
  const short = (line) => {
    const back = line[0] > line.at(-1) || (line[0] === line.at(-1) && line[1] > line.at(-2));
    const v = back ? line.slice().reverse() : line;
    const k = `${v[0]},${v[1]},${v.at(-2)},${v.at(-1)},${v.length}`;
    if (!done.has(k)) done.set(k, []);
    let hit = done.get(k).find((o) => o.v.every((p, i) => p === v[i]));
    if (!hit) {
      const flat = v.flatMap((p) => [X[p], Y[p]]);
      const loop = v[0] === v.at(-1);
      const s = loop ? shortenRing(flat.slice(0, -2), metres) : shorten(flat, metres);
      done.get(k).push((hit = { v, s: loop ? [...s, s[0], s[1]] : s }));
    }
    if (!back) return hit.s;
    const r = [];
    for (let i = hit.s.length - 2; i >= 0; i -= 2) r.push(hit.s[i], hit.s[i + 1]);
    return r;
  };
  const ringOf = (v) => {
    let start = v.findIndex((p) => meets[p]);
    if (start < 0) start = v.indexOf(Math.min(...v));
    const out = [];
    let line = [v[start]];
    for (let i = 1; i <= v.length; i++) {
      const p = v[(start + i) % v.length];
      line.push(p);
      if (!meets[p] && i < v.length) continue;
      out.push(...short(line).slice(0, -2));
      line = [p];
    }
    return out;
  };
  return all.map((shape) => shape.map((rings) => rings.map(ringOf).filter((r) => r.length > 5)).filter((rings) => rings.length));
}

// ---------- map squares ----------
// the part of a ring that lies in a box
export function clip(ring, [x0, y0, x1, y1]) {
  const cut = (r, axis, limit, below) => {
    const out = [];
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      const [a, b] = [r[i + axis], r[j + axis]];
      const [ina, inb] = below ? [a <= limit, b <= limit] : [a >= limit, b >= limit];
      if (ina) out.push(r[i], r[i + 1]);
      if (ina === inb) continue;
      const other = r[i + 1 - axis] + ((limit - a) / (b - a)) * (r[j + 1 - axis] - r[i + 1 - axis]);
      out.push(...(axis ? [other, limit] : [limit, other]));
    }
    return out;
  };
  let r = cut(ring, 0, x0, false);
  r = cut(r, 0, x1, true);
  r = cut(r, 1, y0, false);
  return cut(r, 1, y1, true);
}
export const PAD = 0.01; // the squares overlap a little
export const STEP = 0.0005; // borders are written in steps of this many degrees (about 50 m)
export const squareBox = (tx, ty) => [tx - PAD, ty - PAD, tx + 1 + PAD, ty + 1 + PAD];
// A ring as whole numbers: the first point from the square's corner, every other one from the point before it
export function pack(ring, tx, ty) {
  const out = [];
  let px = 0;
  let py = 0;
  for (let i = 0; i < ring.length; i += 2) {
    const x = Math.round((ring[i] - tx) / STEP);
    const y = Math.round((ring[i + 1] - ty) / STEP);
    if (out.length && x === px && y === py) continue;
    out.push(x - px, y - py);
    [px, py] = [x, y];
  }
  return out.length > 5 ? out : null;
}
