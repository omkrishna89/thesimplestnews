// TEMPORARY, removed before this branch is merged: our own texts that the test run has written, next to the newspaper's headline
// (the same as in the public branch "data")
import fs from "node:fs";
import zlib from "node:zlib";

const [before, after] = process.argv.slice(2).map((f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f))));
const old = new Map(before.stories.map((s) => [s.id, s]));
for (const s of after.stories) {
  if (!s.a || old.get(s.id)?.s === s.s) continue; // (only those that were not written before)
  const side = ({ h, p, q }) => ({ h, p: p?.map((x) => x[1]), q });
  console.log(`NEW ${JSON.stringify({ id: s.id, s: s.s, dup: s.dup, pub: s.pub.en, p: s.p, t: s.t, gh: s.gh, sg: s.sg, g: s.a.g, imp: s.a.imp, scope: s.a.scope, rd: s.rd, place: s.a.place, loc: s.loc, en: side(s.a.en), hi: side(s.a.hi) })}`);
}
const last = after.runLog.at(-1);
console.log(`RUN ${JSON.stringify(last)}`);
