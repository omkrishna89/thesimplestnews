// Reads the full text of a news article from its own website, so the AI can explain it in a short paragraph and answer the questions.
// - Every website's robots.txt is respected: if it says our robot may not read a page, we don't.
// - The text is only used to write our own short summary. It is never saved or published.
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import robotsParser from "robots-parser";
import { isAbout } from "./mixed.mjs";
import { BOT_NAME, clip, get, plain } from "./util.mjs";

const robotsCache = new Map();

async function robotsFor(url) {
  const origin = new URL(url).origin;
  if (!robotsCache.has(origin)) {
    robotsCache.set(
      origin,
      (async () => {
        try {
          const res = await get(`${origin}/robots.txt`, { timeout: 10000, accept: "text/plain", maxBytes: 500_000 });
          // No robots.txt (404) means everything is allowed; a server error means "try again later".
          if (res.status >= 500) return { blockedAll: true };
          if (!res.ok) return robotsParser(`${origin}/robots.txt`, "");
          return robotsParser(`${origin}/robots.txt`, res.text);
        } catch {
          return { blockedAll: true };
        }
      })(),
    );
  }
  return robotsCache.get(origin);
}

export async function allowedByRobots(url) {
  const r = await robotsFor(url);
  if (r.blockedAll) return false;
  return r.isAllowed(url, BOT_NAME) !== false;
}

const meta = (doc, ...names) => {
  for (const n of names) {
    const el = doc.querySelector(`meta[property="${n}"], meta[name="${n}"]`);
    const v = el?.getAttribute("content");
    if (v) return v.trim();
  }
  return "";
};

// A website that lets only people in says so in a few words: that is no article ("Checking your browser. This is a one-time
// security check.", ThePrint, half of its pages on 2 January 2027)
const WALL = /checking your browser|security check|enable (?:java ?script|cookies)|access (?:is )?denied|verify (?:that )?you are (?:a )?human|captcha/i;
const isWall = (text) => text.length < 400 && WALL.test(text);

// Returns { ok, text, image, title, reason }. headline: the one of the news feed; a text about something else is not used
export async function readArticle(url, { maxChars = 6000, headline = "" } = {}) {
  if (!(await allowedByRobots(url))) return { ok: false, reason: "robots" };
  let res;
  try {
    res = await get(url, { timeout: 20000, accept: "text/html,application/xhtml+xml", maxBytes: 2_500_000 });
  } catch (err) {
    return { ok: false, reason: `fetch: ${err.message}` };
  }
  if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
  if (!/<html|<body|<article/i.test(res.text)) return { ok: false, reason: "not html" };

  let doc;
  try {
    // (a space behind each block: "…Lok Sabha battle?With seven states" are two paragraphs)
    ({ document: doc } = parseHTML(res.text.replace(/<\/(?:p|h[1-6]|li|div|td|th|blockquote|figcaption|section)>|<br\s*\/?>/gi, "$& ")));
  } catch (err) {
    return { ok: false, reason: `parse: ${err.message}` };
  }
  // A page can ask robots not to use it ("noindex"/"noarchive"/"none"): respect it.
  const robotsMeta = `${meta(doc, "robots")} ${meta(doc, BOT_NAME.toLowerCase())}`.toLowerCase();
  if (/\b(none|noarchive|nosnippet)\b/.test(robotsMeta)) return { ok: false, reason: "meta robots" };

  const image = meta(doc, "og:image", "twitter:image", "og:image:url");
  const title = meta(doc, "og:title", "twitter:title");
  const data = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent); // (Readability takes all scripts out of the page)
  let text = "";
  try {
    const parsed = new Readability(doc, { charThreshold: 200 }).parse();
    text = plain(parsed?.textContent || "");
  } catch {
    text = "";
  }
  if (isWall(text)) text = "";
  const isOurs = (t) => !headline || isAbout(headline, t);
  if (text.length < 200 || !isOurs(text)) {
    // Some sites keep the article in JSON-LD
    for (const json of data) {
      try {
        const x = JSON.parse(json);
        const list = Array.isArray(x) ? x : x["@graph"] || [x];
        const art = list.find((d) => d && d.articleBody && isOurs(plain(d.articleBody)));
        if (art) {
          text = plain(art.articleBody);
          break;
        }
      } catch {}
    }
  }
  if (text.length < 200 || !isOurs(text)) text = plain(meta(doc, "og:description", "description")) || (isOurs(text) ? text : "");
  // ad labels that some sites leave inside the article text
  text = text.replace(/(^|\s)(विज्ञापन|Advertisement|ADVERTISEMENT|Also Read|यह भी पढ़ें)(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
  if (!text || !isOurs(text)) return { ok: false, reason: text ? "a text about something else" : "no text", image, title };
  return { ok: true, text: clip(text, maxChars), image: /^https?:\/\//.test(image) ? image : "", title };
}
