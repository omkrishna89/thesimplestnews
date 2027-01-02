// The Simplest News — the "On other news websites" headlines in the shortest, simplest words.
//
// A free Cloudflare Worker (workers.dev). When a reader searches, the website sends the other websites' headlines
// here, and Google's free Gemma model writes each one again: about 8 words in English, 10 in Hindi.
// Gemma has its own free limit (about 14,400 requests a day), so the website's Gemini limit is not touched.
//
// Setup (once, all free): README, Step 10.
//   1. dash.cloudflare.com > Workers & Pages > Create > Worker > Deploy, then "Edit code": paste this file, Deploy.
//   2. Settings > Variables and Secrets > Add > Secret: GEMINI_API_KEY = the same Gemini key as on GitHub.
//   3. Put the Worker's address (https://<name>.<you>.workers.dev) in config/site.json > "rewrite" > "url".
// Cloudflare's own free AI is asked first: Settings > Bindings > Add > Workers AI, variable name AI (README, Step 10).
// Optional plain-text variables: AI_MODEL = Cloudflare models to use, in order (e.g. @cf/mistralai/mistral-small-3.1-24b-instruct).
// GEMMA_MODEL = Google models to use, in order (e.g. gemma-4-26b-a4b-it,gemma-3-27b-it).
// Empty = the Worker lists Google's Gemma models itself: the fast new ones first.
// A model that is busy, fails or takes more than 12 seconds rests for 10 minutes, and the next one is asked. (For headlines
// and search words: after 7 seconds, and a late model rests only after its second late answer in a row.)
//
// Three jobs (POST, JSON):
//   {"lang": "en" | "hi", "items": ["headline", ...]}  -> {"items": ["simple headline" | null, ...]}  (at most 40)
//   {"mode": "story", "v": 2, "lang", "url", "title", "t"} -> {"story": {"h": "shortest headline", "p": [["label",
//                                                         "text"], … 3-4 points], "q": [15 short answers]}}
//                                                         (reads the article where its robots.txt allows; t: when it came
//                                                         out, in seconds; without "v": 2 — a page opened before the
//                                                         points came — only "h" and 9 answers)
//   {"mode": "query", "q": "Hindi search words"}       -> {"q": "the English words news headlines use"}
// The website sends:  POST {"lang": "en" | "hi", "items": ["headline", ...]}   (at most 40 headlines)
// The Worker answers: {"items": ["simple headline" | null, ...], "model": "…"} (null = keep the website's own headline)
// Opening the Worker's address in a browser shows whether it works.

const API = "https://generativelanguage.googleapis.com/v1beta";
// only these websites may use the Worker (and a copy of the site on this computer, for testing)
const SITES = ["https://thesimplestnews.com", "https://www.thesimplestnews.com", "https://omkrishna89.github.io"];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
const MAX_ITEMS = 40;
const MAX_LEN = 220; // characters in one headline sent
const MAX_BODY = 64000;
const DAY = 86400e3;
const TRY_MS = 12000; // one model gets 12 seconds; then the next one is asked
const SHORT_MS = 7000; // … and 7 seconds for ten headlines or some search words: normally that takes 1 to 3, and a reader is waiting
const TOTAL_MS = 22000; // all of them together about 22 seconds (the website waits 25)
const REST_MS = 10 * 60e3; // a busy, failing or slow model rests 10 minutes
const FIRST_MS = 9000; // a story that is shown while it is written: its first word must come in 9 seconds
const MAX_TRIES = 3; // models asked for one question at most (each try uses the free limit; 30 headlines are 3 questions)
const PART = 10; // headlines in one question to the AI: quicker than 30 at once, and it mixes up less
const WORDS = { en: 8, hi: 10 }; // what Gemma is asked for
const MOST = { en: 12, hi: 15 }; // longer answers are thrown away

const memo = new Map(); // "lang|headline" -> simple headline (kept while this copy of the Worker runs)
const resting = new Map(); // model -> until when it is not asked
const late = new Map(); // model of Cloudflare -> how many short questions in a row it did not answer in time
let known = { list: [], at: 0 }; // Google's Gemma models, best first (read again every day)

const okOrigin = (o) => SITES.includes(o) || LOCAL.test(o || "");
function cors(origin) {
  return okOrigin(origin)
    ? { "access-control-allow-origin": origin, "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400", vary: "Origin" }
    : { vary: "Origin" };
}
const json = (data, status, headers) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });

// ---------- which Gemma models, in which order ----------
// First the fast ones of the newest Gemma ("26b-a4b": 26 billion parameters, but only 4 billion work on each word),
// then the others by size, a newer Gemma counting a little bigger:
// gemma-4-26b-a4b-it, gemma-4-31b-it, gemma-3-27b-it, gemma-3-12b-it, gemma-4-e4b-it, gemma-3n-e4b-it, …
function score(name) {
  const m = /^gemma-(\d+(?:\.\d+)?)(n?)-(e?)(\d+(?:\.\d+)?)b(?:-a(\d+(?:\.\d+)?)b)?/.exec(name);
  if (!m) return -1e6;
  const version = Number(m[1]);
  const size = Math.min(Number(m[4]), 900) * (version >= 4 ? 1.3 : 1) * (m[2] ? 0.9 : 1);
  const fast = m[5] ? 1e5 + version * 1e3 : 0; // a "mixture of experts" model: big but quick
  return fast + size - (/-it$/.test(name) ? 0 : 5e5); // only instruction-tuned ("-it") models follow instructions well
}
async function models(env, fresh = false) {
  if (env.GEMMA_MODEL) return String(env.GEMMA_MODEL).split(",").map((s) => s.replace(/^\s*models\//, "").trim()).filter(Boolean);
  if (!fresh && known.list.length && Date.now() - known.at < DAY) return known.list;
  const r = await fetch(`${API}/models?pageSize=1000`, { headers: { "x-goog-api-key": env.GEMINI_API_KEY } });
  if (!r.ok) throw new Error(`Google answered ${r.status} for the list of models${r.status === 400 || r.status === 403 ? " (is GEMINI_API_KEY right?)" : ""}`);
  const list = ((await r.json()).models || [])
    .filter((m) => /^models\/gemma-/.test(m.name || "") && (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m) => m.name.slice("models/".length))
    .sort((a, b) => score(b) - score(a));
  if (!list.length) throw new Error("Google has no Gemma model for this key");
  known = { list, at: Date.now() };
  return list;
}

// ---------- what Gemma is asked ----------
// (The rules name what went wrong. On 2 January 2027, with the rules until then, Mistral changed the meaning of 18 of 100
// headlines, or broke the sentence: "Left leaders condemn ban on Reporter TV" became "leaders on the left side supported
// Reporter TV", and "Are banks open or closed on January 1?" became "Banks closed January 1". Gemma with these rules: 4 of 100)
export function prompt(lang, items) {
  const en = lang !== "hi";
  const most = WORDS[en ? "en" : "hi"];
  return `You make news headlines short and simple for "The Simplest News", an Indian news website read on phones.
Write each headline below again as a short, simple ${en ? "English" : "Hindi"} headline that says the same:
- at most ${most} words (${most + 2} if it would be wrong or unclear otherwise), very simple everyday words that a 10-year-old understands
- ${en ? "plain simple English" : "simple spoken Hindi in Devanagari letters (common English words like IPL, UPI, GST, AI are fine)"}; a headline in another language: write it in ${en ? "English" : "Hindi"}
- a correct sentence that can be understood alone: who does what. ${en ? "" : "Keep the verb and the small words (ने, को, के, से, पर, में). "}Never turn it round: who says, asks or attacks, and who is told, asked or attacked, stay the same${en ? "" : ' (somebody\'s words: "… ने … से कहा: …")'}
- what is only planned, demanded, possible or asked stays so (${en ? '"prepares to …", "may …", "wants …", "will … ?"' : '"… की तैयारी", "… हो सकता है", "… की मांग", "क्या … ?"'}): don't write that it has happened. And what the headline calls a fact stays one: no "${en ? "may" : "सकता है"}" of your own
- names, numbers and places exactly right, and what a number is about: "₹15,000 help for a first job", not only "15,000"
- parties and offices: ${en ? '"Left" = the Left parties, "Centre" = the Indian government' : '"Left" = वाम दल, "Centre" = केंद्र सरकार, "Congress" in news about the USA = अमेरिकी संसद'}
- a headline with several pieces of news: only the first one
- add nothing that the headline does not say, also no office or state that you remember: ${en ? '"Vijayan" stays "Vijayan"' : '"Vijayan" = विजयन, not केरल के मुख्यमंत्री'}; no opinions, no clickbait, no "BREAKING"
- no quote marks, no emojis, no website names, no full stop at the end
- a headline that is already short and simple, or that you don't understand: the same words again${en ? "" : ", in Hindi"}
Answer with ONLY a JSON array of exactly ${items.length} strings, in the same order as the headlines. Nothing else.

Headlines:
${items.map((h, i) => `${i + 1}. ${h}`).join("\n")}`;
}

// ---------- reading Gemma's answer (it may wrap the list in ``` or write numbered lines) ----------
const DEVANAGARI = /\p{Script=Devanagari}/u;
const LATIN = /\p{Script=Latin}/u;
function tidy(s, lang) {
  if (s && typeof s === "object") s = Object.values(s).find((v) => typeof v === "string");
  if (typeof s !== "string") return null;
  s = s
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["'“”‘’«»`*]+|["'“”‘’«»`*]+$/g, "")
    .replace(/(?<!\p{Lu})[\s.।|]+$/u, "") // no full stop at the end ("U.S." keeps its own)
    .trim();
  if (!s || s.length > 140) return null;
  const words = s.split(" ").length;
  if (words > MOST[lang === "hi" ? "hi" : "en"]) return null;
  if (lang === "hi" ? !DEVANAGARI.test(s) : !LATIN.test(s) || DEVANAGARI.test(s)) return null; // the wrong language
  return s;
}
function lastList(t) {
  const end = t.lastIndexOf("]");
  for (let i = t.lastIndexOf("[", end); end > 0 && i >= 0; i = i > 0 ? t.lastIndexOf("[", i - 1) : -1) {
    try {
      const v = JSON.parse(t.slice(i, end + 1));
      if (Array.isArray(v)) return v;
    } catch {}
  }
  return null;
}
function readList(text, n, lang) {
  const t = String(text || "").replace(/```(?:json)?/gi, "");
  // the last JSON list: a model that "thinks" first may write other brackets before its answer
  let list = lastList(t);
  if (!Array.isArray(list)) {
    // numbered lines: "1. ...", "2) ..."
    const lines = [...t.matchAll(/^\s*(\d{1,2})[.):]\s+(.+?)\s*$/gm)];
    if (lines.length !== n || lines.some((m, i) => Number(m[1]) !== i + 1)) return Array(n).fill(null);
    list = lines.map((m) => m[2]);
  }
  if (list.length !== n) return Array(n).fill(null); // the wrong number: the order can't be trusted
  return list.map((s) => tidy(s, lang));
}

// ---------- Cloudflare's own AI (Workers AI): asked first when the Worker has the "AI" binding ----------
// Free: a daily allowance of "neurons" (a few hundred requests). Models that Cloudflare has removed, or that this
// account may not use, are skipped. These ones sort headlines for the robot. Measured on 17 Nov 2026: Mistral Small 3.1
// answered in 0.6–1.8 s; Llama 4 Scout in 2–5 s, but its Hindi could not be used; Gemma 3 12B: "not allowed" for this account.
const AI_MODELS = ["@cf/mistralai/mistral-small-3.1-24b-instruct", "@cf/meta/llama-4-scout-17b-16e-instruct", "@cf/meta/llama-3.1-8b-instruct-fast", "@cf/google/gemma-3-12b-it"];
// What readers see (stories, headlines, English search words) is asked from these first. Measured on 25 Dec 2026 with real stories: Gemma 4 26B writes
// the simplest and most natural Hindi and English, in 4–11 s, for a third of Mistral's part of the free allowance
// (without its "thinking", which would use up the whole answer); SEA-LION (Gemma 3 for Asian languages) is as good in
// Hindi as Mistral.
const GEMMA4 = "@cf/google/gemma-4-26b-a4b-it";
const STORY_MODELS = [GEMMA4, "@cf/mistralai/mistral-small-3.1-24b-instruct", "@cf/aisingapore/gemma-sea-lion-v4-27b-it"];
const storyModels = (env) => (env.AI_MODEL ? aiModels(env) : STORY_MODELS);
const aiModels = (env) => (env.AI_MODEL ? String(env.AI_MODEL).split(",").map((s) => s.trim()).filter(Boolean) : AI_MODELS);
// meta (optional) gets the tokens the answer used, so the robot can count its part of the free daily allowance.
// onText(text so far): called for every piece while the answer is being written
async function askAI(env, name, text, maxTokens = 1024, meta, onText) {
  let r;
  try {
    r = await env.AI.run(name, { messages: [{ role: "user", content: text }], max_tokens: maxTokens, temperature: 0.2, ...(name === GEMMA4 ? { chat_template_kwargs: { enable_thinking: false } } : {}), ...(onText ? { stream: true } : {}) });
    if (onText && r?.getReader) r = await readPieces(r, onText);
  } catch (e) {
    const m = String(e?.message || e);
    // a model Cloudflare doesn't have (any more) / the free daily allowance used up / anything else
    const usedUp = /4006|daily free allocation/i.test(m); // Cloudflare's free allowance for today: the same for all its models
    const status = /5007|5018|5028|deprecated|no such model|not found|unknown model|not allowed to access/i.test(m) ? 404 : usedUp || /neuron|allocation|limit/i.test(m) ? 429 : 502;
    throw Object.assign(new Error(`${name}: ${m.slice(0, 120)}`), { status, usedUp });
  }
  if (meta && r?.usage) meta.usage = r.usage;
  const out = typeof r === "string" ? r : (r?.response ?? r?.choices?.[0]?.message?.content ?? r?.result?.response);
  if (typeof out === "string") return out;
  if (out && typeof out === "object") return JSON.stringify(out); // some models hand back the list already read
  throw Object.assign(new Error(`${name} gave no text`), { status: 502 });
}

// An answer that comes in pieces: lines "data: {…}" with the next few letters each
async function readPieces(stream, onText) {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let rest = "";
  let text = "";
  let usage;
  for (;;) {
    const { done, value } = await reader.read();
    if (value) rest += typeof value === "string" ? value : dec.decode(value, { stream: true });
    const lines = rest.split("\n");
    rest = done ? "" : lines.pop();
    let more = "";
    for (const line of lines) {
      if (!line.startsWith("data:") || line.includes("[DONE]")) continue;
      try {
        const d = JSON.parse(line.slice(5));
        if (d.error || d.errors) throw Object.assign(new Error(JSON.stringify(d.error || d.errors)), { stop: true });
        more += (d.choices ? d.choices[0]?.delta?.content : d.response) || "";
        if (d.usage && !d.choices) usage = d.usage;
      } catch (e) {
        if (e.stop) throw e;
      }
    }
    if (more) onText((text += more));
    if (done) return { response: text, usage };
  }
}
// run(onText) must give its first word within ms milliseconds, otherwise "504" (then the next model is asked)
function firstWord(run, ms, onText) {
  let timer;
  let over = false;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => {
      over = true;
      reject(Object.assign(new Error(`no word in ${Math.round(ms / 1000)} seconds`), { status: 504 }));
    }, ms);
  });
  const each = (text) => {
    clearTimeout(timer);
    if (!over) onText(text);
  };
  return Promise.race([run(each), late]).finally(() => {
    clearTimeout(timer);
    over = true;
  });
}

// ---------- Google's Gemma (the backup) ----------
async function askGemma(env, name, text, signal, maxTokens = 4096) {
  const r = await fetch(`${API}/models/${encodeURIComponent(name)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text }] }], generationConfig: { temperature: 0.2, maxOutputTokens: Math.max(maxTokens, 2048) } }),
    signal,
  });
  if (r.status === 404 && !env.GEMMA_MODEL) known.at = 0; // a model is gone: read Google's list again next time
  if (!r.ok) throw Object.assign(new Error(`${name} answered ${r.status}`), { status: r.status });
  const data = await r.json();
  return (data.candidates?.[0]?.content?.parts || [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
}

// an answer within ms milliseconds, or a "504"
function inTime(run, ms) {
  const ctrl = new AbortController();
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      reject(Object.assign(new Error(`no answer in ${Math.round(ms / 1000)} seconds`), { status: 504 }));
    }, ms);
  });
  return Promise.race([run(ctrl.signal), late]).finally(() => clearTimeout(timer));
}

// One model after the other: Cloudflare's AI first, then Google's Gemma, the best first. A model that is busy,
// fails or is slow rests 10 minutes and the next one is asked; a model that doesn't exist doesn't count as a try.
// opts.short: a question about headlines or search words. Of 25 such questions Gemma 4 answered 23 in 1 to 3 seconds and
// two in 15 (2 January 2027): it rests only after the second late answer in a row, or all readers would lose the best model
// read(answer) turns a model's answer into the result, or null when it can't be used (then the next model is asked).
async function ask(env, text, read, maxTokens = 1024, opts = {}) {
  const start = Date.now();
  const tryMs = opts.tryMs || Number(env.TRY_MS) || (opts.short ? SHORT_MS : TRY_MS);
  const totalMs = opts.totalMs || Number(env.TOTAL_MS) || TOTAL_MS;
  const rest = (name, ms = REST_MS) => resting.set(name, Date.now() + ms);
  const helpers = async function* () {
    if (env.AI?.run) for (const name of opts.models || aiModels(env)) yield { name, run: () => (opts.onText ? firstWord((each) => askAI(env, name, text, maxTokens, opts.meta, each), Number(env.FIRST_MS) || FIRST_MS, opts.onText) : askAI(env, name, text, maxTokens, opts.meta)) };
    if (env.GEMINI_API_KEY) {
      let list = [];
      try {
        list = await models(env);
      } catch {}
      for (const name of list) yield { name, run: (signal) => askGemma(env, name, text, signal, maxTokens) };
    }
  };
  // the resting ones last (they are asked only when no other one is left)
  const all = [];
  for await (const h of helpers()) all.push(h);
  const now = Date.now();
  const order = [...all.filter((h) => !(resting.get(h.name) > now)), ...all.filter((h) => resting.get(h.name) > now)];
  const isCF = (h) => h.name.startsWith("@cf/");
  const backup = all.some((h) => !isCF(h) && !(resting.get(h.name) > now)); // Google's Gemma keeps the last try
  let usedUp = false;
  let tries = 0;
  let failed = null;
  let unreadable = null;
  const tried = []; // which models were asked, how long each took, and why one failed (shown in the answer, for checking)
  for (const h of order) {
    if (tries >= MAX_TRIES) break;
    if (isCF(h) && (usedUp || (backup && tries >= MAX_TRIES - 1))) continue;
    const left = totalMs - (Date.now() - start);
    if (left < Math.min(1500, tryMs)) break;
    let out;
    const t0 = Date.now();
    try {
      out = await inTime(h.run, Math.min(tryMs, left));
      tried.push({ m: h.name, ms: Date.now() - t0 });
    } catch (e) {
      tried.push({ m: h.name, ms: Date.now() - t0, e: String(e.message || e).slice(0, 100) });
      failed = Object.assign(new Error(e.status === 504 ? `${h.name}: ${e.message}` : String(e.message || e)), { status: e.status || 502 });
      late.set(h.name, opts.short && isCF(h) && e.status === 504 ? (late.get(h.name) || 0) + 1 : 0);
      if (late.get(h.name) !== 1) rest(h.name, e.status === 404 ? DAY : REST_MS);
      if (e.usedUp) {
        usedUp = true;
        for (const x of all) if (isCF(x)) rest(x.name);
      } else if (e.status !== 404) tries++;
      continue;
    }
    tries++;
    late.delete(h.name);
    const value = read(out);
    if (value) {
      resting.delete(h.name);
      return { model: h.name, value, tried };
    }
    rest(h.name); // an answer that can't be read: the next model
    tried[tried.length - 1].e = "answer could not be read";
    unreadable = { model: h.name, value: null, tried };
  }
  if (unreadable) return unreadable;
  throw Object.assign(failed || Object.assign(new Error("no model could be asked"), { status: 502 }), { tried });
}

// ---------- one news story from the internet: its points, its shortest headline and its short answers ----------
const UA = "Mozilla/5.0 (compatible; TheSimplestNewsBot/1.0; +https://thesimplestnews.com/about/)";
const BOT = "thesimplestnewsbot";
const NOT_SAID = { en: "Not mentioned", hi: "जानकारी नहीं" };
const STORY_MAX = 6000; // characters of the article the AI reads
const robotsMemo = new Map(); // website -> its robots.txt rules (read again every day)

// robots.txt: the rules for our robot (or for every robot), the longest matching rule wins, Allow wins a tie
function robotsRules(txt) {
  const groups = [];
  let cur = null;
  let lastWasAgent = false;
  for (const raw of String(txt || "").split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase();
    const v = m[2].trim();
    if (k === "user-agent") {
      if (!lastWasAgent) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(v.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && (k === "allow" || k === "disallow") && v) cur.rules.push({ allow: k === "allow", path: v });
    }
  }
  const ours = groups.filter((g) => g.agents.some((a) => a !== "*" && BOT.includes(a)));
  return (ours.length ? ours : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
}
function robotsAllow(rules, path) {
  let best = null;
  for (const r of rules) {
    const re = new RegExp(`^${r.path.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")}`);
    if (!re.test(path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return !best || best.allow;
}
async function allowed(url) {
  const u = new URL(url);
  let r = robotsMemo.get(u.origin);
  if (!r || Date.now() - r.at > DAY) {
    let txt = "";
    try {
      const res = await fetch(`${u.origin}/robots.txt`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(4000) });
      if (res.ok) txt = (await res.text()).slice(0, 200000);
    } catch {}
    r = { at: Date.now(), rules: robotsRules(txt) };
    if (robotsMemo.size > 500) robotsMemo.delete(robotsMemo.keys().next().value);
    robotsMemo.set(u.origin, r);
  }
  return robotsAllow(r.rules, u.pathname + u.search);
}

// The article's text: its paragraphs (Cloudflare's own fast HTML reader; plain text search where it isn't there)
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
const unescape = (s) => s.replace(/&(#\d+|#x[\da-f]+|[a-z]+\d*);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m));
const clean = (s) => unescape(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
// The story's text that many news sites keep for search engines ("articleBody" in their JSON-LD data)
function ldBody(blocks) {
  let best = "";
  const walk = (v, depth = 0) => {
    if (!v || typeof v !== "object" || depth > 6) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (typeof v.articleBody === "string" && v.articleBody.length > best.length) best = v.articleBody;
    for (const k of ["@graph", "mainEntity", "mainEntityOfPage"]) walk(v[k], depth + 1);
  };
  for (const b of blocks) {
    try {
      walk(JSON.parse(b));
    } catch {}
  }
  return clean(best);
}
// When the article came out, as the website itself tells search engines (ms; 0 = not told). Without a time zone it is India time
function timeOf(meta, blocks) {
  const read = (v) => {
    const s = String(v || "").trim();
    const t = Date.parse(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s) ? `${s.replace(" ", "T")}+05:30` : s);
    return t > Date.now() - 400 * DAY && t < Date.now() + DAY ? t : 0;
  };
  let found = 0;
  const walk = (v, depth = 0) => {
    if (found || !v || typeof v !== "object" || depth > 6) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (/Article|Posting/.test(String(v["@type"]))) found = read(v.datePublished);
    for (const k of ["@graph", "mainEntity", "mainEntityOfPage"]) walk(v[k], depth + 1);
  };
  found = read(meta);
  for (const b of blocks) {
    try {
      walk(JSON.parse(b));
    } catch {}
  }
  return found;
}
function textOf(paras, desc, title, body = "") {
  let text = "";
  for (const p of paras) {
    if (p.length < 40) continue; // menus, captions, buttons
    if (text.length + p.length > STORY_MAX) break;
    text += `${p}\n`;
  }
  if (text.length < 300 && body.length > text.length) text = body.slice(0, STORY_MAX); // the story's text is not in paragraphs
  if (text.length < 300 && desc) text = `${desc}\n${text}`;
  return { text: text.trim(), title };
}
function pageText(html) {
  const lds = [...String(html || "").matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const h = String(html || "").replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, " ");
  const body = /<article\b[\s\S]*?<\/article>/i.exec(h)?.[0] || h;
  const paras = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => clean(m[1]));
  const desc = clean(/<meta[^>]+(?:property|name)=["'](?:og:)?description["'][^>]*content=["']([^"']*)["']/i.exec(h)?.[1] || "");
  const title = clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h)?.[1] || "");
  const time = /<meta[^>]+(?:property|name|itemprop)=["'](?:article:published_time|datePublished)["'][^>]*content=["']([^"']*)["']/i.exec(h)?.[1];
  return { ...textOf(paras, desc, title, ldBody(lds)), at: timeOf(time, lds) };
}
async function readPage(url) {
  if (!(await allowed(url))) return { blocked: true };
  const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
  if (!res.ok || !/html/i.test(res.headers.get("content-type") || "")) return { status: res.status, text: "" };
  if (typeof HTMLRewriter === "undefined") return pageText((await res.text()).slice(0, 1_500_000));
  const paras = [];
  const lds = [];
  let cur = null;
  let desc = "";
  let title = "";
  let time = "";
  await new HTMLRewriter()
    .on('script[type="application/ld+json"]', {
      element: () => lds.push(""),
      text: (x) => (lds[lds.length - 1] += x.text),
    })
    .on("p", {
      element(e) {
        cur = [];
        e.onEndTag(() => {
          paras.push(clean(cur.join("")));
          cur = null;
        });
      },
      text(x) {
        if (cur) cur.push(x.text);
      },
    })
    .on('meta[property="og:description"], meta[name="description"]', { element: (e) => (desc ||= clean(e.getAttribute("content") || "")) })
    .on('meta[property="article:published_time"], meta[itemprop="datePublished"]', { element: (e) => (time ||= e.getAttribute("content") || "") })
    .on("title", { text: (x) => (title += x.text) })
    .transform(res)
    .arrayBuffer();
  return { ...textOf(paras, desc, clean(title), ldBody(lds)), at: timeOf(time, lds) };
}

function storyPrompt(lang, title, text) {
  const en = lang !== "hi";
  return `You make news simple for "The Simplest News", an Indian news website read on phones.
Read the news article below and write, in ${en ? "plain simple English" : "simple spoken Hindi in Devanagari letters (common English words like IPL, UPI, GST, AI are fine)"}:
1. "h": the shortest possible headline: at most ${WORDS[en ? "en" : "hi"]} words, very simple everyday words that a 10-year-old understands. No clickbait.
2. "q": short answers to these 9 questions, in this order: what = what happened; who = who did it or who is involved; whom = to whom it happened or who is affected; whose = whose thing, money, land, team or responsibility it is; where = the place in a few words; when = the day or time; why = the reason; which = which exact thing (scheme, team, vehicle, company, department...); how = how it happened or how to do it.
Each answer is ONE short simple sentence (at most 15 words). Use only facts from the article. Never guess or add facts. If the article does not say it, write exactly "${NOT_SAID[en ? "en" : "hi"]}".
Answer with ONLY a JSON object, nothing else: {"h": "...", "q": ["what", "who", "whom", "whose", "where", "when", "why", "which", "how"]}

Headline: ${title}
Article:
${text}`;
}
// The same story in 3-4 points with their own labels and the answers to 15 questions, like the site's own stories
// (the robot's instructions: scripts/lib/gemini.mjs). The answers come back in the database's order (QUESTIONS in
// scripts/lib/answers.mjs), which the website turns into its own.
const QUESTIONS = ["what", "who", "whom", "whose", "where", "when", "why", "which", "how", "how_many", "how_much", "how_long", "how_often", "how_far", "how_old"];
const ASKED = ["what", "who", "whom", "whose", "when", "why", "which", "where", "how", "how_many", "how_much", "how_long", "how_often", "how_far", "how_old"];
const QUESTION_RULES = {
  what: "what happened",
  who: "the people, party, company or office that did it",
  whom: "the people it was done to, or who gain or lose by it",
  whose: 'what belongs to whom here, always as "owner + thing": "the farmers\' land", "the widow\'s money" (never just a topic)',
  when: 'the day in "day_said", with its date if the calendar shows it: "Tuesday, 22 December". When the headline names a day ("from 10 January"), it is that day. "" when "day_said" is ""',
  why: "the reason",
  which: "the exact name of the scheme, law, party, company, product or office",
  where: 'the place in a few words (several places: name them all, "Bihar and Jharkhand")',
  how: "the way it happened or the way it works",
  how_many: 'a count of people or things: "39 village heads, 35 of them Gen Z" (never days, years, money or a number like "216th")',
  how_much: 'money, a price, a share or a percentage: "₹1,500 crore", "up 3%"',
  how_long: 'a length of time or a last date: "3 years", "until 31 March" (never the age of something)',
  how_often: 'only for something that repeats: "every year", "for the third time this month"',
  how_far: 'a distance, or how much of a job is done: "12 km from Jaipur", "60% of the bridge is ready"',
  how_old: 'the age of a person or a thing: "24 years old", "a 100-year-old bridge"',
};
// One invented article with its complete answer: it shows the style, and the exact shape of the answer
const EXAMPLE_ARTICLE = `Headline: Ratanvan cabinet clears 40,000 solar irrigation pumps at 90% subsidy
Article:
The Ratanvan cabinet on Wednesday accorded approval to the installation of 40,000 solar-powered irrigation pumps under its Solar Pump Scheme with a view to ending cultivators' dependence on diesel. The unit cost is ₹2.04 lakh, of which the beneficiary will remit ₹20,400, the remainder being borne by the exchequer. Priority will be accorded to cultivators holding less than five acres; the application window closes on 31 March. Leader of Opposition Tarulata Bijlani alleged that merely 6,000 of the 25,000 pumps sanctioned last year have been installed.`;
const EXAMPLE_ANSWER = {
  en: {
    easy: ["accorded approval = said yes", "cultivator = farmer", "beneficiary = the farmer who gets one", "remit = pay", "exchequer = the government"],
    day_said: "on Wednesday",
    points: [
      { text: "The **Ratanvan** government will put in **40,000 solar pumps** to water the fields, so that farmers no longer need diesel.", label: "What happened" },
      { text: "A pump costs about ₹2 lakh, but the farmer pays only **₹20,000**, because the rest comes as a subsidy (help from the government).", label: "What a farmer pays" },
      { text: "Farmers with less than 5 acres of land come first, and the last day to apply is **31 March**.", label: "Who gets a pump first" },
      { text: "But opposition leader **Tarulata Bijlani** says only 6,000 of the 25,000 pumps promised last year have been put in.", label: "How it went last year" },
    ],
    h: "Farmers to get 40,000 cheap solar pumps",
    what: "Farmers will get solar pumps at a low price",
    who: "The Ratanvan government",
    whom: "Farmers, those with less than 5 acres first",
    whose: "The Ratanvan government's scheme",
    when: "Approved on Wednesday",
    why: "So that farmers no longer have to buy diesel",
    which: "Solar Pump Scheme",
    where: "Ratanvan",
    how: "The farmer applies and pays a tenth of the price",
    how_many: "40,000 pumps",
    how_much: "₹20,000 for a pump that costs ₹2 lakh",
    how_long: "Farmers can apply until 31 March",
    how_often: "",
    how_far: "",
    how_old: "",
  },
  hi: {
    easy: ["accorded approval = मंज़ूरी दी", "cultivator = किसान", "beneficiary = जिसे पंप मिलेगा", "remit = देना", "exchequer = सरकार"],
    day_said: "on Wednesday",
    points: [
      { text: "**रतनवन** सरकार खेत सींचने के लिए **40,000 सोलर पंप** लगवाएगी, ताकि किसानों को डीज़ल न खरीदना पड़े।", label: "क्या हुआ" },
      { text: "एक पंप करीब 2 लाख रुपये का है, लेकिन किसान को सिर्फ **20,000 रुपये** देने होंगे, क्योंकि बाकी पैसा सब्सिडी (सरकारी मदद) से आएगा।", label: "किसान कितना देगा" },
      { text: "पहले उन किसानों की बारी आएगी जिनके पास 5 एकड़ से कम ज़मीन है, और फॉर्म **31 मार्च** तक भरे जा सकते हैं।", label: "पंप पहले किसे मिलेगा" },
      { text: "पर विपक्ष की नेता **तरुलता बिजलानी** कहती हैं कि पिछले साल के 25,000 पंपों में से सिर्फ 6,000 ही लगे हैं।", label: "पिछले साल क्या हुआ था" },
    ],
    h: "किसानों को मिलेंगे 40,000 सस्ते सोलर पंप",
    what: "किसानों को कम दाम में सोलर पंप मिलेंगे",
    who: "रतनवन सरकार",
    whom: "किसान, पहले 5 एकड़ से कम ज़मीन वाले",
    whose: "रतनवन सरकार की योजना",
    when: "बुधवार को मंज़ूरी मिली",
    why: "ताकि किसानों को डीज़ल न खरीदना पड़े",
    which: "सोलर पंप योजना",
    where: "रतनवन",
    how: "किसान फॉर्म भरेगा और दसवां हिस्सा देगा",
    how_many: "40,000 पंप",
    how_much: "2 लाख रुपये का पंप 20,000 रुपये में",
    how_long: "31 मार्च तक फॉर्म भर सकते हैं",
    how_often: "",
    how_far: "",
    how_old: "",
  },
};
// published: when the story came out (ms, 0 = not known): with it the AI can tell the date of "on Tuesday"
const IST_DAY = { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" };
function daysOf(published) {
  if (!published) return "";
  const day = (t, more) => new Intl.DateTimeFormat("en-GB", { ...IST_DAY, ...more }).format(t).replace(",", "");
  return `Published: ${day(published, { year: "numeric" })}
Calendar: ${Array.from({ length: 16 }, (_, i) => day(published + (i - 8) * 86400e3)).join(", ")}
`;
}
function storyPrompt2(lang, title, text, published = 0) {
  const en = lang !== "hi";
  return `You are the editor of "The Simplest News", an Indian news website for people who read on their phones. You explain every story in the simplest and shortest words, the way you would tell it to a friend who has heard nothing about it.
Read the news article below and write, in ${en ? "plain simple English" : "simple spoken Hindi, written fresh and not translated word for word, everything in Hindi letters, places and amounts too (only short forms like IPL, UPI, GST, AI stay as they are; names spelled as Hindi newspapers spell them)"}:

Before you write:
   "easy" = the 3 to 5 hardest words, phrases and short forms of the article: the ones a 10-year-old would ask about (newspaper, office, court, money and technical language), never words that everybody knows. Copy each one from the article and add the everyday ${en ? "English" : "Hindi"} words you will use instead: ${en ? '"liquidity deficit = shortage of cash", "mulling = thinking about"' : '"liquidity deficit = पैसे की कमी", "अर्थदंड = जुर्माना"'}. After that, only the everyday words may appear in anything you write.
   "day_said" = the exact words of the article that tell on which day or date the event happens, copied from it ("on Tuesday", "गुरुवार को", "in 2017"), or "" when it does not tell it. Website stamps ("Published", "Updated") do not count.
Then:
1. "points": the whole story in 4 points (3 when there is no more to tell, 2 when the article is just a sentence or two). Together they tell what happened, how it came to this, why it matters to people, and what is still open or comes next. No point says again what another one says.
   "text" = ONE sentence of 10 to 25 words, the way you would say it aloud to a friend, with the real names, numbers and places. Put ** around the one or two most important names or numbers in it. The website prints the sentences one after the other as ONE paragraph, without the labels. So each one goes on from the one before, the way people talk: ${en ? '"he", "she", "they", "it" or "the company" for what was just named, and a "but" or "now" where it fits. Say "because", "so" or "after that"' : '"उन्होंने", "वह" for what was just named, and a "लेकिन" or "अब" where it fits. Say "क्योंकि", "इसलिए", "इससे" or "इसके बाद"'} only when the article itself says that one thing led to the other: never make up a reason, a result or a closing thought to tie two facts together.
   "label" = the question in the reader's head that this sentence answers, in 2 to 6 words made for this story and always with a question word. Write the sentence first, read it again, and name what it really tells: ${en ? 'a sentence about the reason gets "Why banks are short of cash", one about the money "What a pump costs", one about a reply "What China says", one about a trick "How they fooled her". Only the first label is the same in every story: "What happened". A label is wrong when its sentence does not answer it, or when it could stand in any story ("Key points", "Details", "Significance", "The reaction")' : 'a sentence about the reason gets "बैंकों में पैसा क्यों घटा", one about the money "पंप कितने का है", one about a reply "चीन ने क्या कहा", one about a trick "कैसे ठगा". Only the first label is the same in every story: "क्या हुआ". A label is wrong when its sentence does not answer it, or when it could stand in any story ("मुख्य बातें", "महत्व", "विवरण")'}.
2. "h": the shortest possible headline: at most ${WORDS[en ? "en" : "hi"]} words. It says what happened. No clickbait, no question.
3. Short answers to these 15 questions, each in as few words as possible (at most 12), with the exact names and numbers:
${ASKED.map((q) => `   ${q} = ${QUESTION_RULES[q]}`).join("\n")}
   When the article does not say it, or the question does not fit the story, write "": an empty answer is right, a guessed or forced one is wrong.
Never shorten the newspaper's sentences. Understand the story first, then tell it as you would tell a 10-year-old: short words, and who does what: ${en ? '"The company earned less than last year", not "revenue declined year-on-year"; "The police are still looking for him", not "efforts are underway to nab the accused"' : '"कंपनी की कमाई घटी", not "राजस्व में गिरावट दर्ज की गई"; "पुलिस उसे ढूंढ रही है", not "गिरफ्तारी के प्रयास जारी हैं"'}. Turn newspaper and office language into everyday words${en ? ': "strict", not "stringent"; "made in India", not "indigenous"; "court case", not "prosecution"; "law", not "legislation"; "strongly criticised", not "denounced"; "thinking about", not "mulling"; "expect it to rise", not "bullish"; "limit", not "curb"; "stopped", not "halted"' : ': "जुर्माना", not "अर्थदंड"; "कमाई", not "राजस्व"; "बढ़त", not "ग्रोथ"; "बाकी", not "लंबित"; "मुकदमा", not "अभियोजन"; "मंज़ूरी", not "स्वीकृति"; "बदलाव", not "संशोधन"; "नियम", not "प्रावधान"; "मकसद", not "उद्देश्य"; "की ओर से", not "के तत्वावधान में"'}. A name of an office or scheme, a money or science word or a short form that has to stay is explained in brackets the first time, in 2 to 5 everyday words: ${en ? '"sarpanches (village heads)", "FPIs (foreign investors)"' : '"FPI (विदेशी निवेशक)", "DDC (जिले का बड़ा अफसर)"'}; what everybody knows (PM, MLA, UPI, GST) needs no brackets. Round long numbers.
Use only facts from the article: never guess, and never add names, numbers or background that you know from elsewhere (only what a word or a short form means may come from you). What somebody claims stays their claim, and nobody speaks who does not speak in the article (no "experts say" of your own). What is only planned or possible stays so. A number keeps what it counts: "Bihar's share of the cost" is not "the cost", "500 payments" are not "500 accounts". Write in your own words: never copy a sentence from the article.
Last check, before you answer: would a 10-year-old ask "what does that word mean?" Then say it in other words, or explain it in brackets. Does each label ask exactly what its own sentence answers? Do the sentences, one after the other, sound like one person telling one story? Is every number, reason and speaker in the article?
Answer with ONLY a JSON object with the same fields as the answer of this example (an invented story: its facts belong to no other story).

${EXAMPLE_ARTICLE}
Answer:
${JSON.stringify(EXAMPLE_ANSWER[en ? "en" : "hi"])}

Now the real article.
${daysOf(published)}Headline: ${title}
Article:
${text}`;
}
function lastObject(t) {
  const end = t.lastIndexOf("}");
  for (let i = t.lastIndexOf("{", end); end > 0 && i >= 0; i = i > 0 ? t.lastIndexOf("{", i - 1) : -1) {
    try {
      const v = JSON.parse(t.slice(i, end + 1));
      if (v && typeof v === "object" && !Array.isArray(v)) return v;
    } catch {}
  }
  return null;
}
function readStory(text, lang) {
  const o = lastObject(String(text || "").replace(/```(?:json)?/gi, ""));
  if (!o || !Array.isArray(o.q) || o.q.length !== 9) return null;
  const NOT = NOT_SAID[lang === "hi" ? "hi" : "en"];
  const q = o.q.map((a) => {
    const s = typeof a === "string" ? a.replace(/\s+/g, " ").trim().replace(/^["'“”]+|["'“”]+$/g, "") : "";
    if (!s || s.length > 220) return NOT;
    if (lang === "hi" ? !DEVANAGARI.test(s) && s.length > 24 : DEVANAGARI.test(s)) return NOT; // the wrong language
    return s;
  });
  if (q.every((a) => a === NOT)) return null;
  return { h: tidy(o.h, lang), q };
}
const say = (s) => (typeof s === "string" || typeof s === "number" ? String(s).replace(/\s+/g, " ").trim() : "");
const NOT_RE = /^(?:not (?:mentioned|specified|stated|given|available|known|applicable|disclosed|clear|reported|provided)(?: in the (?:story|text|article|news))?|no (?:information|details?)(?: (?:given|available))?|information (?:is )?not available|n\/?a|none|unknown|unclear|[-–—]+|(?:कोई |कुछ |इसकी )?जानका?री (?:उपलब्ध )?नहीं(?: है| दी गई(?: है)?| मिली)?|(?:ज्ञात |पता |स्पष्ट |लागू |उपलब्ध )?नहीं(?: है)?|अज्ञात|उल्लेख नहीं(?: है| किया गया(?: है)?)?|(?:बताया नहीं|नहीं बताया) गया(?: है)?)[.।!]*$/i; // (as in scripts/lib/answers.mjs)
// quote marks around a whole answer say nothing; one that belongs to a word in it stays
const unquoted = (s) => s.replace(/^["'“‘](.*)["'”’]$/, (m, x) => (/["'“”‘’]/.test(x) ? m : x));
const inLang = (s, lang) => (lang === "hi" ? DEVANAGARI.test(s) : !DEVANAGARI.test(s));
// Text with **…** around its key words: only whole pairs stay, spaces inside a mark move outside, single stars go
function marked(s) {
  const parts = s.split("**");
  if (parts.length % 2 === 0) parts.splice(-2, 2, parts.slice(-2).join(" "));
  return parts
    .map((x, i) => (i % 2 && x.trim() ? x.replace(/^(\s*)([\s\S]*?)(\s*)$/, "$1**$2**$3") : x))
    .join("")
    .replace(/(?<!\*)\*(?!\*)/g, (m, i, x) => (/\d/.test(x[i - 1] || "") && /\d/.test(x[i + 1] || "") ? m : "")) // ("30*40 feet" stays)
    .replace(/\s+/g, " ")
    .replace(/ ([,;:!?।]|\.(?!\d))/g, "$1")
    .trim();
}
// names and short forms may stand in English letters in Hindi, a phrase may not
const wrongLang = (s, lang) => (lang === "hi" ? !DEVANAGARI.test(s) && (s.match(/\b[a-z]{2,}\b/g) || []).length >= 2 : DEVANAGARI.test(s));
const SPARE = { en: ["Also", "Good to know", "And"], hi: ["यह भी", "खास बात", "और"] }; // instead of a label used before
const FIRST = { en: "What happened", hi: "क्या हुआ" };
const NOTE = { en: "Good to know", hi: "खास बात" };
// a label in the wrong language ("Apply until when" over a Hindi sentence); a short form ("UPI") may stay
const wrongLabel = (s, lang) => (lang === "hi" ? !DEVANAGARI.test(s) && /[a-z]{3,}/.test(s) : DEVANAGARI.test(s));
// "a 100-year-old bridge" is an age and no length of time; "3 years in jail in a 10-year-old case" is both
const AGE = /\b(?:an? )?(?:[\d,.]+|[a-z]+)[- ]years?[- ]old\b|(?:[\d०-९,.]+\s*)?(?:साल|वर्ष|बरस)\s+(?:पुरान[^\s]*|की उम्र)/i;
const TIME = /[\d०-९]\s*-?\s*(?:minutes?|hours?|days?|weeks?|months?|years?|मिनट|घंट|दिन|हफ्त|सप्ताह|महीन|साल|वर्ष|बरस)/i;
const onlyAge = (s) => AGE.test(s) && !TIME.test(s.replace(AGE, " "));
// "How many?" counts people or things: "5 days" is a length of time, "216th meeting" no count
const ORDINAL = /^(?:st|nd|rd|th)\b|^\s?(?:वां|वीं|वें|वाँ)/i;
const UNIT = /^\s*-?\s*(?:minutes?|hours?|days?|weeks?|months?|years?|मिनट|घंट|दिन|हफ्त|सप्ताह|महीन|साल|वर्ष|बरस)/i;
const noCount = (s) => {
  const after = [...s.matchAll(/\d[\d,.]*|[०-९][०-९,.]*/g)].map((m) => s.slice(m.index + m[0].length));
  return after.length > 0 && after.every((x) => ORDINAL.test(x) || UNIT.test(x));
};
// "On Thursday" -> "On Thursday, 24 December", counted from the day the story came out (as in scripts/lib/answers.mjs)
const WEEKDAY_NAMES = { en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], hi: ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"] };
const MONTH_NAMES = { en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], hi: ["जनवरी", "फरवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"] };
// "Friday, 25 December" inside a Hindi text -> "शुक्रवार, 25 दिसंबर"; "₹5 crore" -> "₹5 करोड़"
const EN_MONTH = MONTH_NAMES.en.join("|");
const UNITS_HI = { crore: "करोड़", crores: "करोड़", cr: "करोड़", lakh: "लाख", lakhs: "लाख", billion: "अरब", percent: "प्रतिशत", km: "किमी", kg: "किलो" };
function inHindi(s) {
  const month = (m) => MONTH_NAMES.hi[MONTH_NAMES.en.findIndex((x) => x.toLowerCase() === m.toLowerCase())];
  return s
    .replace(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)? (${EN_MONTH})\\b`, "gi"), (_, d, m) => `${d} ${month(m)}`)
    .replace(new RegExp(`\\b(${EN_MONTH}) (\\d{1,2})(?:st|nd|rd|th)?(?!\\d)`, "gi"), (_, m, d) => `${d} ${month(m)}`)
    .replace(new RegExp(`\\b(${EN_MONTH})(?=,? \\d{4}(?!\\d))`, "gi"), (m) => month(m))
    .replace(/\b(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day\b/g, (d) => WEEKDAY_NAMES.hi[WEEKDAY_NAMES.en.indexOf(d)])
    .replace(/(\d)\s*(crores?|cr|lakhs?|billion|percent|km|kg)\b\.?/gi, (_, d, u) => `${d} ${UNITS_HI[u.toLowerCase()]}`);
}
function withDate(s, lang, published, own = "") {
  const L = lang === "hi" ? "hi" : "en";
  if (!published) return s;
  const ist = (ms) => new Date(ms + 5.5 * 3600e3);
  const out = ist(published);
  const month = MONTH_NAMES[L].find((m) => s.includes(m));
  // "Wednesday, 31 December" -> "31 December" when that day was a Thursday: the AI knows last year's calendar best. (The day
  // of that name which is nearest to the one on which the story came out)
  const near = (d, m) => [-1, 0, 1].map((y) => Date.UTC(out.getUTCFullYear() + y, m, d)).sort((a, b) => Math.abs(a - published) - Math.abs(b - published))[0];
  const DATED = new RegExp(`(${WEEKDAY_NAMES[L].join("|")}),? (\\d{1,2} (${MONTH_NAMES[L].join("|")}))(?!,? \\d{4})`, "g");
  // The article names this weekday and no date: then the date is the AI's own sum, and the day is counted again: the last day
  // of that name or one of the next two, whichever is nearest to the AI's date
  const named = ["en", "hi"].flatMap((l) => WEEKDAY_NAMES[l].flatMap((d, i) => (own.toLowerCase().includes(d.toLowerCase()) ? [i] : [])));
  const rightDays = (t) => t.replace(DATED, (all, w, date, m) => {
    const sum = near(parseInt(date), MONTH_NAMES[L].indexOf(m));
    const no = WEEKDAY_NAMES[L].indexOf(w);
    if (new Date(sum).getUTCDay() === no) return all;
    if (named.join() !== `${no}` || /\d/.test(own)) return date;
    const last = published - ((out.getUTCDay() - no + 7) % 7) * 86400e3;
    const d = [0, 7, 14].map((n) => ist(last + n * 86400e3)).sort((a, b) => Math.abs(a - sum) - Math.abs(b - sum))[0];
    return `${w}, ${d.getUTCDate()} ${MONTH_NAMES[L][d.getUTCMonth()]}`;
  });
  if (month) return rightDays(s.replace(new RegExp(`(\\d ${month}),? ${out.getUTCFullYear()}(?!\\d)`), "$1"));
  const day = WEEKDAY_NAMES[L].findIndex((d) => s.includes(d) && !s.includes(`${d}s`));
  const back = (out.getUTCDay() - day + 7) % 7;
  if (day < 0 || back > 1 || /every|each|हर |प्रत्येक/i.test(s)) return s; // (only today and yesterday are sure)
  const d = ist(published - back * 86400e3);
  return s.replace(WEEKDAY_NAMES[L][day], `${WEEKDAY_NAMES[L][day]}, ${d.getUTCDate()} ${MONTH_NAMES[L][d.getUTCMonth()]}`);
}
const readStory2 = (text, lang, published = 0, most = 4) => checked(firstObject(fixSlips(String(text || "").replace(/```(?:json)?/gi, ""))), lang, published, false, most);
// Three slips the AI makes now and then: {"text","A sentence"} instead of {"text":"A sentence"}; no "},{" between two points
// (the later one would then silently take the place of the first); the list "easy" in { } instead of [ ]
const QUOTED = '"(?:[^"\\\\]|\\\\.)*"';
const NEXT_POINT = new RegExp(`("text"\\s*:\\s*${QUOTED}\\s*,\\s*"label"\\s*:\\s*${QUOTED})\\s*,\\s*(?="text"\\s*:)`, "g");
const fixSlips = (s) =>
  s
    .replace(/"easy"\s*:\s*\{[^{}]*\}/g, '"easy":[]')
    .replace(/([{,]\s*"(?:text|label)")\s*,(?=\s*")/g, "$1:")
    .replace(NEXT_POINT, "$1},{");
// What is complete in an answer that is still being written: everything before its last comma, with its brackets closed
function soFar(text) {
  text = fixSlips(text);
  const from = text.indexOf("{");
  if (from < 0) return null;
  const open = [];
  let inText = false;
  let cut = 0;
  let end = "";
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (inText) {
      if (c === "\\") i++;
      else if (c === '"') inText = false;
    } else if (c === '"') inText = true;
    else if (c === "{" || c === "[") open.push(c === "{" ? "}" : "]");
    else if (c === "}" || c === "]") open.pop();
    else if (c === ",") {
      cut = i;
      end = [...open].reverse().join("");
    }
  }
  try {
    return cut ? JSON.parse(text.slice(from, cut) + end) : null;
  } catch {
    return null;
  }
}
// The answer's points, headline and answers, checked. part: it is still being written (an answer that is not there yet
// is null). most: how many points it may have (a very short article has no more to tell: the rest would be invented)
const mostPoints = (page) => (page.text.length < 350 ? 3 : 4);
function checked(o, lang, published = 0, part = false, most = 4) {
  if (!o) return null;
  const NOT = NOT_SAID[lang === "hi" ? "hi" : "en"];
  const own = (s) => (lang === "hi" ? inHindi(s) : s);
  const p = [];
  for (const x of Array.isArray(o.points) ? o.points : []) {
    let label = say(x?.label).replace(/\*/g, "").replace(/^[\s•–—-]*(?:\d{1,2}[.)](?!\d)\s*)?/, "").replace(/[\s:.।]+$/, "");
    let line = marked(own(say(x?.text)));
    const again = /^(?:\*\*)?([^:*]{2,45}):(?:\*\*)?\s+/.exec(line); // "**What happened:** Two men …": the label once more
    if (again && again[1].trim().toLowerCase() === label.toLowerCase()) line = marked(line.slice(again[0].length));
    if (!label || label.length > 45 || wrongLabel(label, lang)) label = (p.length ? NOTE : FIRST)[lang === "hi" ? "hi" : "en"]; // its sentence is fine
    if (line.length < 12 || line.length > 400 || !inLang(line, lang)) continue;
    if (p.some(([, t]) => t === line)) continue;
    const used = (x) => p.some(([l]) => l.toLowerCase() === x.toLowerCase());
    if (used(label)) label = SPARE[lang === "hi" ? "hi" : "en"].find((x) => !used(x)); // the same label twice: its sentence is still news
    p.push([label, line]);
    if (p.length === most) break;
  }
  const said = QUESTIONS.map((k) => own(unquoted(say(o[k]).replace(/\*\*/g, ""))));
  if (said.filter((s) => wrongLang(s, lang)).length > 2) return null; // written in the wrong language: the next model is asked
  const q = said.map((s, i) => (part && !(QUESTIONS[i] in o) ? null : !s || s.length > 220 || NOT_RE.test(s) || wrongLang(s, lang) ? NOT : s));
  const many = QUESTIONS.indexOf("how_many");
  if (noCount((q[many] || "").replace(/\baged (\d+)/gi, "$1 years"))) q[many] = NOT;
  if (!p.length && q.every((a) => a === NOT || a === null)) return null;
  if (part && q[QUESTIONS.indexOf("when")] === null) return { h: tidy(own(say(o.h)), lang), p, q };
  // the article does not tell the day (or only the website's stamp does): then "When?" is not answered
  const when = QUESTIONS.indexOf("when");
  if (typeof o.day_said === "string" && (!o.day_said.trim() || /\b(?:published|updated|posted|IST)\b|अपडेट|प्रकाशित/i.test(o.day_said))) q[when] = NOT;
  else if (q[when] !== NOT) q[when] = withDate(q[when], lang, published, String(o.day_said ?? ""));
  // an age belongs under "How old?", not "How long?"
  const long = QUESTIONS.indexOf("how_long");
  const old = QUESTIONS.indexOf("how_old");
  if (onlyAge(q[long] || "")) {
    if (q[old] === NOT || q[old] === null) q[old] = q[long];
    q[long] = NOT;
  }
  if (q[old] && q[old] === q[long]) q[old] = NOT; // ("30 years" for both: a length of time; null = not written yet)
  return { h: tidy(own(say(o.h)), lang), p, q };
}
// The answer's JSON object in a text (it has smaller objects inside it, the points; and there may be braces in front of it)
function firstObject(t) {
  let from = 0;
  for (let n = 0; n < 5; n++) {
    const a = t.indexOf("{", from);
    if (a < 0) return null;
    for (let b = t.lastIndexOf("}"), m = 0; b > a && m < 40; b = t.lastIndexOf("}", b - 1), m++) {
      try {
        const o = JSON.parse(t.slice(a, b + 1));
        if (o && (o.points || o.what || o.h)) return o;
        break;
      } catch {}
    }
    from = a + 1;
  }
  return null;
}
async function story(env, body) {
  const began = Date.now();
  const lang = body?.lang === "hi" ? "hi" : "en";
  const v2 = Number(body?.v) >= 2;
  const url = String(body?.url || "").trim();
  const title = String(body?.title || "").replace(/\s+/g, " ").trim().slice(0, MAX_LEN);
  if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(url) || url.length > 2000) return { status: 400, data: { error: "send the story's url" } };
  const told = Number(body?.t) * 1000; // when the story came out, as the page knows it (seconds)
  const at = told > Date.now() - 400 * DAY && told < Date.now() + DAY ? told : 0;
  const key = `story${v2 ? 2 : ""}|${lang}|${v2 && at ? new Date(at + 5.5 * 3600e3).toISOString().slice(0, 10) : ""}|${url}`;
  if (memo.has(key)) return { status: 200, data: { story: memo.get(key), model: "memory" } };
  if (!env.AI?.run && !env.GEMINI_API_KEY) return { status: 500, data: { error: "the Worker has neither the AI binding nor the GEMINI_API_KEY secret" } };
  let page = null;
  try {
    page = await readPage(url);
  } catch (e) {
    page = { status: 0, text: "", err: String(e?.message || e).slice(0, 80) };
  }
  if (page?.blocked) return { status: 403, data: { error: "the website asks robots not to read this page" } };
  if (!page?.text || page.text.length < 200) {
    const why = !page ? "no answer" : page.status ? `HTTP ${page.status}` : `only ${page.text.length} characters of text`;
    return { status: 422, data: { error: `the article could not be read (${why})` } };
  }
  const published = page.at || at; // the website's own time comes first
  if (v2 && body?.s) {
    // the page shows the story while it is written: one line of JSON for each part, { part: { h, p, q } }, and the
    // finished one as the last line, { story } or { error }
    const { readable, writable } = new TransformStream();
    const out = writable.getWriter();
    const send = (o) => out.write(new TextEncoder().encode(`${JSON.stringify(o)}\n`)).catch(() => {});
    let last = "";
    let at = 0;
    const onText = (text) => {
      if (Date.now() - at < 250) return;
      const part = checked(soFar(text), lang, published, true, mostPoints(page));
      const line = part && JSON.stringify(part);
      if (!part?.p.length || line === last) return;
      last = line;
      at = Date.now();
      send({ part });
    };
    writeStory(env, { lang, v2, title, page, published, key, began, onText })
      .then((r) => send(r.data))
      .finally(() => out.close().catch(() => {}));
    return { status: 200, stream: readable };
  }
  return writeStory(env, { lang, v2, title, page, published, key, began });
}
async function writeStory(env, { lang, v2, title, page, published, key, began, onText }) {
  try {
    // (the page waits 45 seconds for all of it, reading the article included)
    const totalMs = Math.max(8000, Math.min(36000, 42000 - (Date.now() - began)));
    const r = v2
      ? await ask(env, storyPrompt2(lang, page.title || title, page.text, published), (out) => readStory2(out, lang, published, mostPoints(page)), 2800, { tryMs: onText ? totalMs : 24000, totalMs, models: storyModels(env), onText })
      : await ask(env, storyPrompt(lang, title || page.title, page.text), (out) => readStory(out, lang), 1200);
    if (!r.value) return { status: 502, data: { error: "the answer could not be read", tried: r.tried } };
    if (memo.size > 5000) memo.delete(memo.keys().next().value);
    memo.set(key, r.value);
    return { status: 200, data: { story: r.value, model: r.model, tried: r.tried } };
  } catch (e) {
    return { status: e.status === 429 ? 429 : e.status === 504 ? 504 : 502, data: { error: String(e.message || e), tried: e.tried } };
  }
}

// ---------- a search typed in Hindi letters: the English words news headlines use ----------
function readEnglish(text) {
  for (const raw of String(text || "").split("\n")) {
    const s = raw.replace(/^\s*(english|search|answer)\s*:\s*/i, "").replace(/^["'`*]+|["'`*.?!]+$/g, "").trim();
    if (s && s.length <= 80 && /^[\p{Script=Latin}\d\s'&.,-]+$/u.test(s) && /\p{Script=Latin}/u.test(s)) return s;
  }
  return null;
}
export const queryPrompt = (q) => `Turn this Indian news search, typed in Hindi, into the few English words that Indian English newspapers use for its topic (वेतन आयोग = pay commission, किसान सम्मान निधि = PM Kisan). Never a question, and no short forms of two letters: "महंगाई भत्ता कब बढ़ेगा" = dearness allowance hike. Write names of people, places, parties and companies in their usual English spelling. Answer with ONLY the English words (at most 6), nothing else.

Search: ${q}`;
async function query(env, body) {
  const q = String(body?.q || "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (!q) return { status: 400, data: { error: "send the search words" } };
  const key = `query|${q}`;
  if (memo.has(key)) return { status: 200, data: { q: memo.get(key), model: "memory" } };
  if (!env.AI?.run && !env.GEMINI_API_KEY) return { status: 500, data: { error: "the Worker has neither the AI binding nor the GEMINI_API_KEY secret" } };
  try {
    const r = await ask(env, queryPrompt(q), readEnglish, 64, { models: storyModels(env), short: true });
    if (!r.value) return { status: 502, data: { error: "the answer could not be read", tried: r.tried } };
    memo.set(key, r.value);
    return { status: 200, data: { q: r.value, model: r.model, tried: r.tried } };
  } catch (e) {
    return { status: e.status === 429 ? 429 : 502, data: { error: String(e.message || e), tried: e.tried } };
  }
}

// ---------- job "ai": Cloudflare's AI for the site's own news robot, when Google's Gemini is busy ----------
// Only for the robot: it signs the request with the Gemini key both have (HMAC-SHA256 of "ai|<time>", 10 minutes valid).
async function hmacHex(key, msg) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function aiJob(env, body) {
  const ts = Number(body?.ts);
  if (!env.GEMINI_API_KEY || !ts || Math.abs(Date.now() - ts) > 10 * 60e3) return { status: 401, data: { error: "not signed" } };
  if (!sameText(await hmacHex(env.GEMINI_API_KEY, `ai|${ts}`), String(body?.proof || ""))) return { status: 401, data: { error: "not signed" } };
  if (!env.AI?.run) return { status: 503, data: { error: "the Worker has no AI binding" } };
  const prompt = String(body?.prompt || "").slice(0, 60000);
  if (!prompt) return { status: 400, data: { error: "send the prompt" } };
  const max = Math.min(Math.max(Number(body?.max) || 2000, 64), 8000);
  // the robot may ask for some of Cloudflare's models only (stories: the one that writes them best)
  const known = [...new Set([...AI_MODELS, ...STORY_MODELS])];
  const only = Array.isArray(body?.models) ? known.filter((m) => body.models.includes(m)) : null;
  if (only && !only.length) return { status: 400, data: { error: `unknown models; these can be asked: ${known.join(", ")}` } };
  const meta = {};
  try {
    // Cloudflare's models only (the robot comes here because Google is busy)
    const r = await ask({ ...env, GEMINI_API_KEY: "" }, prompt, (out) => (typeof out === "string" && out.trim() ? out : null), max, { tryMs: only?.length === 1 ? 75000 : 45000, totalMs: 80000, meta, ...(only ? { models: only } : {}) });
    if (!r.value) return { status: 502, data: { error: "no answer", tried: r.tried } };
    return { status: 200, data: { text: r.value, model: r.model, tried: r.tried, ...(meta.usage ? { usage: meta.usage } : {}) } };
  } catch (e) {
    return { status: e.status === 429 ? 429 : 502, data: { error: String(e.message || e), tried: e.tried } };
  }
}

// ---------- the Worker ----------
async function rewrite(request, env, origin = "") {
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY) return { status: 413, data: { error: "too big" } };
  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return { status: 413, data: { error: "too big" } };
    body = JSON.parse(text);
  } catch {
    return { status: 400, data: { error: "send JSON" } };
  }
  if (body?.mode === "ai") return aiJob(env, body); // signed by the site's robot: no browser, no Origin
  if (!okOrigin(origin)) return { status: 403, data: { error: "only for thesimplestnews.com" } };
  if (body?.mode === "story") return story(env, body);
  if (body?.mode === "query") return query(env, body);
  const lang = body?.lang === "hi" ? "hi" : "en";
  const items = Array.isArray(body?.items) ? body.items : null;
  if (!items || !items.length || items.length > MAX_ITEMS || items.some((h) => typeof h !== "string")) return { status: 400, data: { error: `send 1 to ${MAX_ITEMS} headlines` } };
  const heads = items.map((h) => h.replace(/\s+/g, " ").trim().slice(0, MAX_LEN));
  const key = (h) => `${lang}|${h}`;
  const out = heads.map((h) => memo.get(key(h)) ?? null);
  const todo = [...new Set(heads.filter((h, i) => h && out[i] === null && !memo.has(key(h))))];
  if (todo.length) {
    if (!env.AI?.run && !env.GEMINI_API_KEY) return { status: 500, data: { error: "the Worker has neither the AI binding nor the GEMINI_API_KEY secret" } };
    const parts = Array.from({ length: Math.ceil(todo.length / PART) }, (_, i) => todo.slice(i * PART, (i + 1) * PART));
    const write = (part) =>
      ask(env, prompt(lang, part), (text) => {
        const list = readList(text, part.length, lang);
        return list.some(Boolean) ? list : null;
      }, 1024, { models: storyModels(env), short: true });
    const answers = await Promise.all(parts.map((part) => write(part).catch((error) => ({ error }))));
    const tried = answers.flatMap((a) => a.tried || a.error?.tried || []);
    if (answers.every((a) => a.error)) {
      const { status, message } = answers[0].error;
      return { status: [429, 504].includes(status) ? status : 502, data: { error: message, items: out, tried } };
    }
    // a headline Gemma could not write is not asked again (unless its whole answer was unreadable)
    answers.forEach(({ value }, n) =>
      value?.forEach((simple, i) => {
        if (memo.size > 5000) memo.delete(memo.keys().next().value); // the oldest first
        memo.set(key(parts[n][i]), simple);
      }),
    );
    // null: no AI can write this one. false: nobody answered, and the page asks for it once more in a minute
    const again = new Set(answers.flatMap((a, n) => (a.error ? parts[n] : [])));
    heads.forEach((h, i) => (out[i] = memo.get(key(h)) ?? (again.has(h) ? false : null)));
    return { status: 200, data: { items: out, model: answers.find((a) => a.model)?.model, tried } };
  }
  return { status: 200, data: { items: out, model: "memory" } };
}

async function status(env) {
  const now = Date.now();
  const show = (list) => list.map((m) => (resting.get(m) > now ? `${m} (resting)` : m)).join(", ");
  const ai = env.AI?.run ? `on — models, in order: ${show(storyModels(env))}` : 'off (add a "Workers AI" binding named AI: Settings > Bindings)';
  let gemma = "off (no GEMINI_API_KEY secret)";
  if (env.GEMINI_API_KEY) {
    try {
      gemma = `on — models, in order: ${show(await models(env))}`;
    } catch (e) {
      gemma = `❌ ${e.message || e}`;
    }
  }
  const ok = !!env.AI?.run || /^on/.test(gemma);
  return `${ok ? "✅ The Simplest News headline writer works." : "❌ Not ready: add the AI binding or the GEMINI_API_KEY secret, then open this page again."}
Cloudflare AI (first): ${ai}.
Google Gemma (backup): ${gemma}.
Put this page's address in config/site.json > "rewrite" > "url".`;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin") || "";
    const headers = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: okOrigin(origin) ? 204 : 403, headers });
    if (request.method === "GET") return new Response(await status(env), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    if (request.method !== "POST") return json({ error: "use POST" }, 405, headers);
    const { status: code, data, stream } = await rewrite(request, env, origin);
    if (stream) return new Response(stream, { status: code, headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform", ...headers } });
    return json(data, code, headers);
  },
};
