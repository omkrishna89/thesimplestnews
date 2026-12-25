// Unpacks a gzip file, for browsers that can't do it themselves (iPhones before iOS 16.4, Firefox before 113).
// old.js loads it only there. After RFC 1951 and 1952; the files have no name or comment in their first 10 bytes.
const order = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
// length and distance codes: the first value of each, and how many more bits follow
const table = (next, bits) => bits.map((b) => [(next += 1 << b) - (1 << b), b]);
const LENGTHS = [...table(3, [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5]), [258, 0]];
const DISTANCES = table(1, [0, 0, 0, 0, ...Array.from({ length: 26 }, (_, i) => (i >> 1) + 1)]);

// code lengths -> how many codes have each length, and the symbols in the order of their codes
function huffman(lens) {
  const count = new Array(16).fill(0);
  lens.forEach((l) => l && count[l]++);
  return { count, symbols: lens.map((l, s) => [l, s]).filter(([l]) => l).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, s]) => s) };
}
const FIXED = [huffman([...Array(144).fill(8), ...Array(112).fill(9), ...Array(24).fill(7), ...Array(8).fill(8)]), huffman(Array(30).fill(5))];

export function gunzip(data) {
  const end = data.length;
  const out = new Uint8Array((data[end - 4] | (data[end - 3] << 8) | (data[end - 2] << 16) | (data[end - 1] << 24)) >>> 0);
  let at = 10; // the next byte to read …
  let bit = 0; // … and the next bit in it
  let n = 0; // how much is written
  const bits = (count) => {
    let v = 0;
    for (let i = 0; i < count; i++) {
      if (at >= end) throw new Error("the file is cut off");
      v |= ((data[at] >> bit) & 1) << i;
      if (++bit === 8) (bit = 0), at++;
    }
    return v;
  };
  const symbol = ({ count, symbols }) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      if (code - count[len] < first) return symbols[index + code - first];
      index += count[len];
      first = (first + count[len]) << 1;
      code <<= 1;
    }
    throw new Error("not a gzip file");
  };
  for (let last = 0; !last; ) {
    last = bits(1);
    const kind = bits(2);
    if (kind === 0) {
      if (bit) (bit = 0), at++;
      const len = data[at] | (data[at + 1] << 8);
      out.set(data.subarray(at + 4, at + 4 + len), n);
      at += 4 + len;
      n += len;
      continue;
    }
    let [lits, dists] = FIXED;
    if (kind === 2) {
      const [hlit, hdist, hclen] = [bits(5) + 257, bits(5) + 1, bits(4) + 4];
      const small = new Array(19).fill(0);
      for (let i = 0; i < hclen; i++) small[order[i]] = bits(3);
      const code = huffman(small);
      const lens = [];
      while (lens.length < hlit + hdist) {
        const s = symbol(code);
        if (s < 16) lens.push(s);
        else {
          const [v, times] = s === 16 ? [lens[lens.length - 1], 3 + bits(2)] : [0, s === 17 ? 3 + bits(3) : 11 + bits(7)];
          for (let i = 0; i < times; i++) lens.push(v);
        }
      }
      [lits, dists] = [huffman(lens.slice(0, hlit)), huffman(lens.slice(hlit))];
    }
    for (let s = symbol(lits); s !== 256; s = symbol(lits)) {
      if (s < 256) {
        out[n++] = s;
        continue;
      }
      const [len, more] = LENGTHS[s - 257];
      const long = len + bits(more);
      const [dist, far] = DISTANCES[symbol(dists)];
      const from = n - dist - bits(far);
      for (let i = 0; i < long; i++) out[n + i] = out[from + i];
      n += long;
    }
  }
  return out;
}
