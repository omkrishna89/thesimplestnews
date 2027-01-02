// "Trending now": what people in India search on Google right now, from Google Trends' public feed
// (trends.google.com/trending/rss?geo=IN, allowed for robots). Each topic comes with up to 3 news links.
// Only topics in English or Hindi letters are kept (the feed also has Telugu, Tamil, … topics).
import { XMLParser } from "fast-xml-parser";
import { STOP, parseQuery, rank } from "../../src/assets/js/search.js";
import { allowedByRobots } from "./article.mjs";
import { cleanUrl, config, get, plain } from "./util.mjs";

export const TRENDS_URL = process.env.TRENDS_URL || "https://trends.google.com/trending/rss?geo=IN"; // (another address for testing)
const KEEP_MS = 8 * 3600e3; // topics of the last 8 hours
const MAX = 15;

const parser = new XMLParser({ ignoreAttributes: true, processEntities: true, htmlEntities: true, trimValues: true, parseTagValue: false, isArray: (n) => n === "item" || n === "ht:news_item" });
// Latin or Devanagari letters only (numbers and signs are fine)
const READABLE = /^[\p{Script=Latin}\p{Script=Devanagari}\p{M}\p{N}\p{P}\p{S}\p{Zs}]+$/u;
const readable = (s) => !!s && READABLE.test(s) && /[\p{Script=Latin}\p{Script=Devanagari}]/u.test(s);

// "1000+" -> 1000, "20K+" -> 20000
export function traffic(s) {
  const m = /([\d.,]+)\s*([KkMm]?)/.exec(String(s || ""));
  if (!m) return 0;
  return Math.round(parseFloat(m[1].replace(/,/g, "")) * (/k/i.test(m[2]) ? 1e3 : /m/i.test(m[2]) ? 1e6 : 1));
}

// The topic as the news writes it:
//   "bengal vs maharashtra" -> "Bengal vs Maharashtra", "gta vi ps5" -> "GTA VI PS5" (as a headline writes it)
//   "ben vs mah" -> "Bengal vs Maharashtra"  (a headline writes the short words in full)
//   "im game" -> "I'm Game"                   (apostrophes left out by the searchers)
//   "rajat patidar" -> "Rajat Patidar"        (no headline has it: every word with a capital letter)
const SMALL = new Set(["vs", "v", "and", "or", "of", "the", "in", "on", "at", "to", "for", "by", "from", "with", "a", "an"]);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const APOS = "['’ʼ]?"; // an apostrophe may be left out
const LETTER = "[\\p{L}\\p{M}\\p{N}]";
// Short forms, when no headline writes them: "upi" -> "UPI" (its headlines were in Hindi letters), "nse" -> "NSE". A headline that
// has the word knows better: "Ed Miliband". (Not those that are a word, too: up, it, pan, sir, aap)
const SHORT = new Set(
  (
    "AI ATM BJP BSE BSNL BSP CBI CBSE CM CNG CPI DA DMK ED EMI EPF EPFO ETF EV FD FIR GDP GST HDFC ICICI IDBI IPO IRCTC ISRO ITR JDU KYC LIC LPG " +
    "MCX MLA MLC MP MSP NASA NDA NEET NIA NPCI NPS NSE OTP PF PM PNB RBI RJD RRB RSS SBI SEBI SIM SIP SSC TCS TDS TMC TRAI UAE UCC UGC UK UPI UPSC US"
  ).split(" "),
);
// the words, letter by letter with an optional apostrophe between, and spaces or dashes between words
const pattern = (words) => words.map((w) => [...w].map(esc).join(APOS)).join("[\\s-]+");
export function display(topic, titles = []) {
  const words = topic.trim().split(/\s+/).filter(Boolean).map((w) => (SHORT.has(w.toUpperCase()) ? w.toUpperCase() : w));
  if (!words.length) return topic;
  const find = (re) => {
    for (const t of titles) {
      const m = re.exec(t);
      if (m) return m[1];
    }
    return null;
  };
  const whole = (ws) => find(new RegExp(`(?<!${LETTER})(${pattern(ws)})(?!${LETTER})`, "iu"));
  // 1. the whole topic, as a headline writes it
  let out = whole(words);
  // 2. short words a headline writes in full: every word starts a word of the headline, in the same order
  if (!out && words.length > 1 && words.some((w) => !SMALL.has(w.toLowerCase()))) {
    const re = new RegExp(`(?<!${LETTER})(${words.map((w) => (SMALL.has(w.toLowerCase()) ? esc(w) : `${esc(w)}${LETTER}*`)).join("[\\s-]+")})(?!${LETTER})`, "iu");
    out = find(re);
  }
  // 3. word by word: as a headline writes the word, else with a capital letter (small words stay small).
  //    All capitals only for short words (BGMI, CJI, ICICI): a longer word in capitals is a brand's styling ("PUBG MOBILE").
  if (!out) {
    const forms = (w) => {
      const re = new RegExp(`(?<!${LETTER})(${pattern([w])})(?!${LETTER})`, "giu");
      return titles.flatMap((h) => [...h.matchAll(re)].map((m) => m[1])).filter((s) => s !== s.toLowerCase());
    };
    const letters = (s) => s.replace(/[^\p{L}]/gu, "").length;
    out = words
      .map((w, i) => {
        const seen = forms(w);
        const mixed = seen.find((s) => s !== s.toUpperCase()); // "Mobile", "iPhone"
        if (mixed) return mixed;
        const caps = seen.find((s) => letters(s) <= 5);
        if (caps) return caps;
        if (/\p{Script=Devanagari}/u.test(w) || (i > 0 && SMALL.has(w.toLowerCase()))) return w;
        return w[0].toUpperCase() + w.slice(1);
      })
      .join(" ");
  }
  return out[0].toUpperCase() + out.slice(1);
}

// Searches that are no news. Somebody looks for
//   - a newspaper, or the news in a language: "आज तक", "bbc news", "tamil", "latest news". Nothing is left of them without the
//     names of our newspapers, the languages, and the words that our own search leaves out ("news", "today", "की")
//   - a website: "cmkamal up gov in portal", "cm kamal.up" (Google gives the words of an address, with or without its dots)
// Google's news links about such a search have little to do with each other: the ones of "tamil" on 2 January 2027 were about a
// drought, and the same three stood under "latest news"
const NEWS_WORDS =
  "aaj breaking headlines top लाइव ब्रेकिंग समाचार " +
  "hindi english urdu tamil telugu malayalam kannada marathi gujarati bengali bangla punjabi odia assamese bhojpuri nepali " +
  "हिंदी हिन्दी अंग्रेजी अंग्रेज़ी उर्दू तमिल तेलुगु तेलुगू मलयालम कन्नड़ मराठी गुजराती बंगाली बांग्ला पंजाबी ओडिया उड़िया असमिया भोजपुरी नेपाली";
const nfc = (s) => s.normalize("NFC"); // (ज़ can be one letter or two)
const EMPTY = new Set([...STOP, ...NEWS_WORDS.split(" ")].map(nfc));
const PAPERS = [...new Set(config("sources.json").feeds.flatMap((f) => [f.source?.en, f.source?.hi]).filter(Boolean))].sort((a, b) => b.length - a.length); // ("NDTV India" before "NDTV")
const PAPER = new RegExp(`(?<!${LETTER})(?:${PAPERS.map((name) => nfc(name).split(" ").map(esc).join("\\s*")).join("|")})(?!${LETTER})`, "giu"); // ("aajtak", too)
const ADDRESS = new RegExp(`(?<!${LETTER})(?:www|gov|nic in|com|login|portal)(?!${LETTER})|[a-z]{3}\\.[a-z]{2}`, "iu"); // ("telecom" and "dr.reddy" are none)
export const isNoNews = (q) =>
  ADDRESS.test(q) ||
  nfc(q)
    .toLowerCase()
    .replace(PAPER, " ")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .every((w) => !w || EMPTY.has(w));

export function parseTrends(xml) {
  const items = parser.parse(String(xml || ""))?.rss?.channel?.item || [];
  const out = [];
  for (const it of items) {
    const q = plain(String(it.title ?? "")).replace(/\s+/g, " ").trim();
    if (!readable(q) || q.length > 60) continue;
    const news = (it["ht:news_item"] || [])
      .map((n) => ({ h: plain(String(n["ht:news_item_title"] ?? "")).trim(), u: cleanUrl(String(n["ht:news_item_url"] ?? "")), src: plain(String(n["ht:news_item_source"] ?? "")).trim() }))
      .filter((n) => n.h && /^https?:\/\//.test(n.u) && readable(n.h))
      .slice(0, 3);
    if (!news.length) continue; // e.g. "eenadu news" with only Telugu headlines
    const p = Date.parse(it.pubDate);
    out.push({ q: q.toLowerCase(), t: display(q, news.map((n) => n.h)), n: traffic(it["ht:approx_traffic"]), p: Number.isFinite(p) ? p : Date.now(), news });
  }
  return out;
}

// New topics join the ones of the last hours; the most searched first. A topic keeps the groups Gemini sorted it into (g).
export function mergeTrends(old = [], fresh = [], now = Date.now()) {
  const by = new Map();
  for (const t of [...old, ...fresh]) {
    if (now - t.p > KEEP_MS || isNoNews(t.q)) continue;
    const had = by.get(t.q);
    const g = t.g ?? had?.g;
    by.set(t.q, had ? { ...t, n: Math.max(had.n, t.n), p: Math.max(had.p, t.p), news: t.p >= had.p ? t.news : had.news, ...(g ? { g } : {}) } : t);
  }
  return [...by.values()].sort((a, b) => b.n - a.n || b.p - a.p).slice(0, MAX);
}

export async function updateTrends(old = []) {
  if (!(await allowedByRobots(TRENDS_URL))) throw new Error("robots.txt says no");
  const res = await get(TRENDS_URL, { timeout: 20000, maxBytes: 1_000_000 });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const fresh = parseTrends(res.text);
  return { list: mergeTrends(old, fresh), fresh: fresh.length };
}

// The topics for the website (data/trends.json).
//   reports: all records of the news database; stories: { hi, en }: every story of the website, as its search has them
// A news link gets
//   t: when the news came out, if the robot has read it, too. (Google doesn't say when: "PF Rule Change: …" was 69 hours old
//      when the website showed it with "just now")
//   our: { hi, en }: the story of our website with this news, from this newspaper or another one. The website shows it
//      instead of the link (9 of 30 links on 2 January 2027; some of them stood in the list twice until then)
// A topic that finds fewer than 3 stories of ours, in Hindi or in English, is left out: "aot" (a game), "अवकाळी" (Marathi) and
// "kia seltos hybrid india" found none
const FEWEST = 3;
// The BBC, Al Jazeera and DW write more behind the addresses in their feeds, and the BBC has two names. In its feed:
// https://www.bbc.co.uk/news/articles/c6dj1vp210eeo?at_medium=RSS&at_campaign=rss, Google's link: https://www.bbc.com/news/articles/c6dj1vp210eeo
const address = (u) => u.replace(/\?(?:at_medium|traffic_source|maca)=.*/, "").replace("//www.bbc.co.uk/", "//www.bbc.com/");
export function siteTopics(topics, reports, stories) {
  const known = new Map();
  for (const s of reports) for (const r of [s, ...(s.also || [])]) known.set(address(r.u), { t: Math.round(r.p / 1000), id: s.s === "dup" ? s.dup : s.id });
  const langs = Object.keys(stories);
  const byId = Object.fromEntries(langs.map((l) => [l, new Map(stories[l].map((it) => [it.i, it]))]));
  const withOurs = (link) => {
    const { t, id } = known.get(address(link.u)) || {};
    const our = langs.filter((l) => byId[l].has(id)).map((l) => {
      const { s, ...story } = byId[l].get(id); // (s: the words for the search)
      return [l, story];
    });
    return { ...link, ...(t ? { t } : {}), ...(our.length ? { our: Object.fromEntries(our) } : {}) };
  };
  const found = ({ q, news }, l) => new Set([...[...rank(stories[l], parseQuery(q)).tiers.keys()].map((it) => it.i), ...news.flatMap((n) => n.our?.[l]?.i || [])]);
  return topics
    .map(({ q, n, news }) => ({ q, t: display(q, news.map((x) => x.h)), n, news: news.map(withOurs) }))
    .filter((topic) => langs.every((l) => found(topic, l).size >= FEWEST));
}
