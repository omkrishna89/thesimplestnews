// Reading a newspaper's page (scripts/lib/article.mjs): a text that is about something else than the headline is not used
import assert from "node:assert/strict";
import http from "node:http";
import { after, test } from "node:test";
import { readArticle } from "../scripts/lib/article.mjs";

const headline = "Fraud and digital disruptions spotlight rising cybersecurity risks in Indian banks";
const ours = `Frauds and digital disruptions in Indian banks have put a spotlight on rising cybersecurity risks. ${"Banks reported more frauds this year, the report says. ".repeat(6)}`;
// (the words of another video, as on India Today's video pages)
const other = `Seven state Assembly elections are scheduled for 2027. ${"Journalist Ashutosh calls it a make-or-break moment for the Opposition. ".repeat(6)}`;
const ld = (...bodies) => `<script type="application/ld+json">${JSON.stringify({ "@graph": bodies.map((articleBody) => ({ "@type": "NewsArticle", articleBody })) })}</script>`;
const page = (head, body) => `<html><head><title>News</title>${head}</head><body><article><h1>Video</h1><p>${body}</p></article></body></html>`;
const PAGES = {
  "/right": page(ld(other), ours),
  "/in-data": page(ld(other, ours), other),
  "/in-description": page(`<meta property="og:description" content="Rising cybersecurity risks in Indian banks: frauds and digital disruptions, explained">${ld(other)}`, other),
  "/captcha": page("", `${ours} The cheats even got round the captcha of two banks.`),
  "/short": page("", "Indian banks: frauds and digital disruptions spotlight rising cybersecurity risks."),
  "/wall": page("", "Checking your browser. This is a one-time security check."),
  "/nowhere": page(`<meta property="og:description" content="Watch the latest videos">${ld(other)}`, other),
};
const server = http.createServer((q, r) => (PAGES[q.url] ? r.writeHead(200, { "content-type": "text/html" }).end(PAGES[q.url]) : r.writeHead(404).end()));
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
after(() => server.close());
const read = (path, options) => readArticle(`http://127.0.0.1:${server.address().port}${path}`, options);

test("the page's text, when it is about the headline", async () => {
  const a = await read("/right", { headline });
  assert.deepEqual([a.ok, /^(?:Video )?Frauds and digital/.test(a.text), a.text.includes("Ashutosh")], [true, true, false], JSON.stringify(a));
  const [long, short] = [await read("/captcha", { headline }), await read("/short", { headline })];
  assert.deepEqual([long.ok, long.text.includes("captcha")], [true, true], "a long text is an article, whatever it tells about");
  assert.deepEqual([short.ok, short.text.endsWith("cybersecurity risks.")], [true, true], "a short text, when the page has nothing else");
});

test("else the page's data or its description, when they are about it", async () => {
  const a = await read("/in-data", { headline });
  assert.deepEqual([a.ok, a.text.startsWith("Frauds and digital")], [true, true], JSON.stringify(a));
  const b = await read("/in-description", { headline });
  assert.deepEqual([b.ok, b.text], [true, "Rising cybersecurity risks in Indian banks: frauds and digital disruptions, explained"]);
});

test("else none: the story is written from the newspaper's headline and summary", async () => {
  const a = await read("/nowhere", { headline });
  assert.deepEqual([a.ok, a.reason], [false, "a text about something else"]);
  assert.equal((await read("/nowhere")).ok, true, "(without a headline it can't be told)");
  for (const h of [headline, "बैंकों में साइबर ठगी के मामले बढ़े", ""]) assert.deepEqual(await read("/wall", { headline: h }), { ok: false, reason: "no text", image: "", title: "" }, "a website that checks for robots");
});
