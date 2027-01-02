// Whole runs of the robot (scripts/update.mjs) with pretend newspapers on this computer: which news feeds does it ask for, how
// often and how many at once, when a newspaper's server refuses requests?
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { after, test } from "node:test";
import { ROOT, sleep } from "../scripts/lib/util.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsn-feeds-"));
const file = path.join(tmp, "db.json.gz");
const sources = path.join(tmp, "sources.json");
let answers = {}; // what a feed answers, request by request: [403, 200]. Not named: 200
let asked = []; // the requests for feeds: { id, host, open: how many of this host are open at this moment }
const open = { "127.0.0.1": 0, localhost: 0 }; // (two newspapers)
const server = http.createServer(async (q, r) => {
  const id = /^\/feed\/(.+)$/.exec(q.url)?.[1];
  if (!id) return r.writeHead(404).end(); // (no robots.txt: everything is allowed; and no Google Trends)
  const host = q.headers.host.split(":")[0];
  asked.push({ id, host, open: ++open[host] });
  await sleep(50);
  open[host]--;
  const code = answers[id]?.shift() || 200;
  if (code === "never") return;
  const item = `<item><title>${id}: the news of this feed</title><link>http://${q.headers.host}/news/${id}</link><pubDate>${new Date().toUTCString()}</pubDate></item>`;
  r.writeHead(code).end(code === 200 ? `<rss version="2.0"><channel>${item}</channel></rss>` : "");
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
after(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const ago = (hours) => Date.now() - hours * 3600e3;
// list: { id: [what the database knows about the feed, more of config/sources.json] }
async function run(list, env = {}) {
  asked = [];
  const { port } = server.address();
  const feeds = Object.entries(list).map(([id, [, more]]) => ({ id, url: `http://127.0.0.1:${port}/feed/${id}`, source: { en: "Paper", hi: "अखबार" }, lang: "en", level: "country", ...more }));
  fs.writeFileSync(sources, JSON.stringify({ feeds: feeds.map(({ host = "127.0.0.1", ...f }) => ({ ...f, url: f.url.replace("127.0.0.1", host) })) }));
  fs.writeFileSync(file, zlib.gzipSync(JSON.stringify({ stories: [], seen: {}, feeds: Object.fromEntries(Object.entries(list).filter(([, [known]]) => known).map(([id, [known]]) => [id, known])) })));
  const all = { ...process.env, RUN_EVENT: "", DATA_DIR: tmp, OLD_DIR: path.join(tmp, "old"), SOURCES_FILE: path.relative(path.join(ROOT, "config"), sources), TRENDS_URL: `http://127.0.0.1:${port}/trends`, FEED_PAUSE_MS: "300", HTTPS_PROXY: "", HTTP_PROXY: "", ...env };
  const robot = spawn(process.execPath, ["scripts/update.mjs", "--no-ai"], { cwd: ROOT, env: all });
  let out = "";
  for (const s of [robot.stdout, robot.stderr]) s.on("data", (d) => (out += d));
  assert.equal(await new Promise((ok) => robot.on("close", ok)), 0, out);
  const db = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
  return { feeds: db.feeds, stories: db.stories.map((s) => s.src), out, times: (id) => asked.filter((a) => a.id === id).length };
}

test("a refused feed that answered during the last day is asked again in the next run, and twice when it is silent for over an hour", async () => {
  const started = Date.now();
  answers = { silent: [403, 200], longer: [403, 403], once: [403], lost: [403], same: [304], hourly2: [403, 403] };
  const r = await run({
    fine: [{ last: ago(0.3), ok: ago(0.3) }],
    silent: [{ last: ago(0.5), ok: ago(3), fail: 5 }], // (this one waited 6 hours until 2 January 2027)
    longer: [{ last: ago(0.5), ok: ago(20), fail: 9 }],
    once: [{ last: ago(0.5), ok: ago(1), fail: 1 }],
    lost: [{ last: ago(6), ok: ago(30), fail: 12 }],
    waits: [{ last: ago(5), ok: ago(30), fail: 12 }],
    never: [{ last: ago(0.8), fail: 1 }],
    before: [{ last: ago(0.5), newest: ago(62), fail: 12 }], // (from before the time of the last answer was kept: it gets a day)
    same: [{ last: ago(0.5), ok: ago(2), fail: 2, etag: "x" }], // (nothing new: an answer, too)
    hourly: [{ last: ago(0.5), ok: ago(1.5), fail: 1 }, { every: 60 }], // (never more often than when it answers)
    hourly2: [{ last: ago(1), ok: ago(2), fail: 1 }, { every: 60 }],
    often: [{ last: ago(1), ok: ago(2), fail: 2, err: "HTTP 429" }], // ("too many requests" is an answer: less and less often)
    wrong: [null, { url: "news.example.com/rss.xml" }], // (a mistake in config/sources.json: only this feed fails)
    quiet: [{ last: ago(0.5), ok: ago(0.5) }, { every: 60 }],
  });
  const first = ["silent", "longer", "once", "lost", "before", "same", "hourly2"];
  assert.deepEqual(asked.slice(0, 7).map((a) => a.id).sort(), first.sort(), r.out);
  assert.deepEqual(asked.slice(7), ["longer", "silent", "hourly2"].map((id) => ({ id, host: "127.0.0.1", open: 1 })), "the one that is silent for the longest time first, one after the other");
  assert.deepEqual(r.stories.sort(), ["before", "silent"]);
  for (const id of ["before", "silent", "same"]) assert.ok(r.feeds[id].fail === 0 && r.feeds[id].ok >= started, id);
  assert.deepEqual(["longer", "once", "lost", "hourly2", "wrong"].map((id) => r.feeds[id].fail), [11, 2, 13, 3, 1]);
  assert.ok(r.feeds.longer.ok < ago(19), "a refusal is no answer");
  assert.match(r.out, /3 feeds asked once more, 1 answered/);
  assert.match(r.out, /2 new stories, 5 feeds failed/);
});

test("the requests to one newspaper's server are spread, and the second ones take no more than a minute", async () => {
  // two newspapers, one after the other in the list, like Dainik Bhaskar's feeds; the second one refuses everything
  const list = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`f${i}`, [{ last: ago(1), ok: ago(2) }, { host: i < 20 ? "127.0.0.1" : "localhost" }]]));
  answers = Object.fromEntries(Object.keys(list).slice(20).map((id) => [id, Array(9).fill(403)]));
  const r = await run(list, { FEED_PAUSE_MS: "100" });
  assert.equal(r.stories.length, 20, r.out);
  const most = Math.max(...asked.slice(0, 40).map((a) => a.open));
  assert.ok(most <= 9, `12 requests at once, but not all to one server: ${most}`);
  assert.ok(asked.length > 40 && asked.length <= 52, `${asked.length - 40} of the 20 refused feeds were asked once more: no more than fit into 12 pauses`);
});

test("a server that accepts the requests and never answers doesn't hold the run back: after 12 of them it is left in peace", async () => {
  const list = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`f${i}`, [{ last: ago(1), ok: ago(i < 20 ? 1 : 2) }, { host: i < 20 ? "127.0.0.1" : "localhost" }]]));
  answers = Object.fromEntries(Object.keys(list).slice(20).map((id) => [id, Array(9).fill("never")]));
  const r = await run(list, { FEED_PAUSE_MS: "100", FEED_WAIT_MS: "800" });
  const silent = asked.filter((a) => a.host === "localhost").length;
  assert.equal(r.stories.length, 20, r.out);
  assert.ok(silent >= 12 && silent < 24, `${silent} of its 40 feeds were asked for`);
  assert.equal(Object.values(r.feeds).filter((f) => f.fail === 1).length, 40, "the others count as failed, too");
  assert.doesNotMatch(r.out, /asked once more/, "(each second request would only wait)");
  // one that answers every second time is slow, but all its feeds are asked for
  const many = Object.fromEntries(Array.from({ length: 90 }, (_, i) => [`m${i}`, [{ last: ago(1), ok: ago(1) }]]));
  answers = Object.fromEntries(Object.keys(many).filter((_, i) => i % 2).map((id) => [id, ["never"]]));
  const slow = await run(many, { FEED_WAIT_MS: "400" });
  assert.deepEqual([Object.keys(many).filter((id) => !slow.times(id)), slow.stories.length], [[], 45], slow.out);
});
