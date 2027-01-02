// The free Cloudflare Worker that writes other websites' headlines in simple words (worker/rewrite.js),
// with a pretend Google: which Gemma model it picks, what it asks, how it reads the answer, and who may use it.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import worker from "../worker/rewrite.js";

const SITE = "https://thesimplestnews.com";
const env = { GEMINI_API_KEY: "test-key" };
const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

const gen = ["generateContent"];
const MODELS = {
  models: [
    { name: "models/gemini-flash-lite-latest", supportedGenerationMethods: gen },
    { name: "models/gemma-3-4b-it", supportedGenerationMethods: gen },
    { name: "models/gemma-4-e4b-it", supportedGenerationMethods: gen },
    { name: "models/gemma-3n-e4b-it", supportedGenerationMethods: gen },
    { name: "models/gemma-4-31b-it", supportedGenerationMethods: gen },
    { name: "models/gemma-3-27b-it", supportedGenerationMethods: ["generateContent", "countTokens"] },
    { name: "models/gemma-4-26b-a4b-it", supportedGenerationMethods: gen },
    { name: "models/gemma-3-12b-it", supportedGenerationMethods: gen },
    { name: "models/embedding-001", supportedGenerationMethods: ["embedContent"] },
  ],
};
const asked = (calls) => calls.filter((c) => c.url.includes(":generateContent")).map((c) => /models\/([^:]+):/.exec(c.url)[1]);
// a pretend Google: answers the list of models, and every headline request with answer(prompt).
// per: how one model behaves instead (a status number, or "hang" = never answers)
function google(answer, { status = 200, per = {} } = {}) {
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    calls.push({ url: u, opts });
    assert.equal(opts.headers?.["x-goog-api-key"], "test-key", "the key goes in a header, never in the address");
    if (u.includes("/models?")) return new Response(JSON.stringify(MODELS));
    const how = per[/models\/([^:]+):/.exec(u)?.[1]] ?? status;
    if (how === "hang") {
      // like a real request that never answers: it keeps Node running until the Worker gives up on it
      const alive = setInterval(() => {}, 1000);
      return new Promise((_, reject) => opts.signal?.addEventListener("abort", () => (clearInterval(alive), reject(opts.signal.reason))));
    }
    if (how !== 200) return new Response("{}", { status: how });
    const body = JSON.parse(opts.body);
    const text = answer(body.contents[0].parts[0].text, body);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
  };
  return calls;
}
const post = (body, origin = SITE) => new Request("https://simple.example.workers.dev/", { method: "POST", headers: { origin, "content-type": "text/plain" }, body: JSON.stringify(body) });
const run = async (req, e = env) => {
  const r = await worker.fetch(req, e);
  return { status: r.status, headers: r.headers, data: r.headers.get("content-type")?.includes("json") ? await r.json() : await r.text() };
};

test("Worker: the fast new Gemma writes the headlines; Gemini's own limit is not used", async () => {
  const calls = google((p) => {
    assert.match(p, /at most 8 words/);
    assert.match(p, /1\. Sensex tanks 800 points as FIIs pull out amid global sell-off/);
    assert.match(p, /2\. RBI keeps repo rate unchanged at 5\.5%, says inflation under control/);
    return '```json\n["Sensex falls 800 points", "RBI keeps loan rate same."]\n```';
  });
  const r = await run(post({ lang: "en", items: ["Sensex tanks 800 points as FIIs pull out amid global sell-off", "RBI keeps repo rate unchanged at 5.5%, says inflation under control"] }));
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.items, ["Sensex falls 800 points", "RBI keeps loan rate same"], "no full stop at the end");
  assert.equal(r.headers.get("access-control-allow-origin"), SITE);
  const ask = calls.find((c) => c.url.includes(":generateContent"));
  assert.match(ask.url, /models\/gemma-4-26b-a4b-it:generateContent$/, "26b-a4b: big, but only 4b work on each word, so it is quick");
  assert.equal(r.data.model, "gemma-4-26b-a4b-it");
  const body = JSON.parse(ask.opts.body);
  assert.equal(body.systemInstruction, undefined, "Gemma takes no system instruction: everything is in the message");
  assert.equal(body.generationConfig.responseMimeType, undefined, "and no JSON mode");

  // the same headline again: from memory, Google is not asked again
  const again = google(() => assert.fail("asked again"));
  const r2 = await run(post({ lang: "en", items: ["Sensex tanks 800 points as FIIs pull out amid global sell-off"] }));
  assert.deepEqual(r2.data.items, ["Sensex falls 800 points"]);
  assert.equal(again.length, 0);
});

test("Worker: Hindi headlines in Hindi letters; an answer in the wrong language, or too long, is not used", async () => {
  google(() => '1. सेंसेक्स 800 अंक गिरा\n2. RBI keeps rate same\n3. ' + "बहुत ".repeat(20).trim());
  const r = await run(post({ lang: "hi", items: ["Sensex crashes 800 pts", "RBI holds repo rate", "A very long headline about many things"] }));
  assert.deepEqual(r.data.items, ["सेंसेक्स 800 अंक गिरा", null, null]);
});

test("Worker: a busy model or one that doesn't answer in time rests, and the next one writes", async () => {
  const calls = google(() => 'Thinking: [a] or [b]? Keep it short.\n["Sensex falls", "RBI holds rate"]', { per: { "gemma-4-26b-a4b-it": 503, "gemma-4-31b-it": "hang" } });
  const fast = { ...env, TRY_MS: 50 };
  const r = await run(post({ lang: "en", items: ["Sensex tanks on heavy selling", "RBI holds repo rate steady"] }), fast);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.items, ["Sensex falls", "RBI holds rate"], "the last list in the answer, after the model's thinking");
  assert.deepEqual(asked(calls), ["gemma-4-26b-a4b-it", "gemma-4-31b-it", "gemma-3-27b-it"]);
  assert.equal(r.data.model, "gemma-3-27b-it");
  // the next reader: the resting models are not asked
  const next = google(() => '["Gold up"]');
  await run(post({ lang: "en", items: ["Gold price rises sharply today"] }), fast);
  assert.deepEqual(asked(next), ["gemma-3-27b-it"]);
});

test("Worker: when the answer has the wrong number of headlines, the website's own headlines stay", async () => {
  google(() => '["Only one"]');
  const r = await run(post({ lang: "en", items: ["First odd headline here", "Second odd headline here"] }));
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.items, [null, null]);
  // an unreadable answer is not remembered: the next reader's request asks again
  google(() => '["First simple", "Second simple"]');
  const r2 = await run(post({ lang: "en", items: ["First odd headline here", "Second odd headline here"] }));
  assert.deepEqual(r2.data.items, ["First simple", "Second simple"]);
});

test("Worker: Google's free limit reached = 429 and the website's own headlines", async () => {
  google(() => "", { status: 429 });
  const r = await run(post({ lang: "en", items: ["A headline when Google is busy"] }));
  assert.equal(r.status, 429);
  assert.deepEqual(r.data.items, [null]);
});

test("Worker: only for thesimplestnews.com, and only small requests", async () => {
  google(() => assert.fail("not asked"));
  assert.equal((await run(post({ lang: "en", items: ["x"] }, "https://other.example"))).status, 403);
  assert.equal((await run(post({ lang: "en", items: ["x"] }, ""))).status, 403, "no Origin (not a browser on the site)");
  assert.equal((await run(post({ lang: "en", items: Array(41).fill("x") }))).status, 400);
  assert.equal((await run(post({ lang: "en", items: [] }))).status, 400);
  assert.equal((await run(post({ lang: "en", items: [42] }))).status, 400);
  const pre = await worker.fetch(new Request("https://simple.example.workers.dev/", { method: "OPTIONS", headers: { origin: "https://www.thesimplestnews.com" } }), env);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "https://www.thesimplestnews.com");
  const local = await run(post({ lang: "en", items: [] }, "http://localhost:8091"));
  assert.equal(local.headers.get("access-control-allow-origin"), "http://localhost:8091", "a copy of the site on this computer, for testing");
});

test("Worker: opening its address in a browser says whether it works", async () => {
  google(() => "");
  const ok = await run(new Request("https://simple.example.workers.dev/"));
  assert.match(ok.data, /✅/);
  assert.match(ok.data, /Cloudflare AI \(first\): off/);
  assert.match(ok.data, /Google Gemma \(backup\): on — models, in order: gemma-4-26b-a4b-it( \(resting\))?, gemma-4-31b-it( \(resting\))?, gemma-3-27b-it/);
  const no = await run(new Request("https://simple.example.workers.dev/"), {});
  assert.match(no.data, /❌ Not ready: add the AI binding or the GEMINI_API_KEY secret/);
  assert.equal((await run(post({ lang: "en", items: ["Nothing to ask"] }), {})).status, 500, "neither Cloudflare's AI nor a Gemini key");
  // a model named in GEMMA_MODEL is used as it is
  const calls = google(() => '["Simple"]');
  await run(post({ lang: "en", items: ["A headline for the chosen model"] }), { ...env, GEMMA_MODEL: "gemma-3-1b-it, gemma-2-9b-it" });
  assert.deepEqual(asked(calls), ["gemma-3-1b-it"], "models named in GEMMA_MODEL, in that order");
});

// a pretend Cloudflare AI (the Worker's "AI" binding): how each model answers, and what it was asked
function cloudflare(how) {
  const asked = [];
  return { asked, run: async (model, input) => (asked.push({ model, input }), how(model, input)) };
}
const noGoogle = () => (globalThis.fetch = async () => assert.fail("Google is not asked when Cloudflare's AI answers"));

test("Worker: Cloudflare's own AI writes first (when the Worker has the AI binding)", async () => {
  noGoogle();
  const AI = cloudflare(() => ({ response: '["Gold price rises", "Petrol cheaper"]' }));
  const r = await run(post({ lang: "en", items: ["Gold prices surge to record high amid global uncertainty", "Petrol, diesel prices cut by Rs 2 per litre"] }), { ...env, AI });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.items, ["Gold price rises", "Petrol cheaper"]);
  assert.equal(r.data.model, "@cf/google/gemma-4-26b-a4b-it", "the one that writes the stories, too");
  assert.equal(AI.asked[0].input.messages[0].role, "user");
  assert.match(AI.asked[0].input.messages[0].content, /1\. Gold prices surge to record high/);
  const page = await run(new Request("https://simple.example.workers.dev/"), { ...env, AI });
  assert.match(page.data, /Cloudflare AI \(first\): on — models, in order: @cf\/google\/gemma-4-26b-a4b-it, @cf\/mistralai\//);
});

test("Worker: many headlines go in questions of 10, all at the same time; when one gets no answer, the others show", async () => {
  noGoogle();
  const heads = Array.from({ length: 24 }, (_, i) => `The long headline number ${i + 1} of many`);
  let open = 0;
  let most = 0;
  const answer = (fails) => async (model, { messages: [{ content }] }) => {
    most = Math.max(most, ++open);
    await new Promise((done) => setTimeout(done, 10));
    open--;
    const list = [...content.matchAll(/^\d+\. The long headline number (\d+) of many$/gm)].map((m) => `Short ${m[1]}`);
    if (fails(list)) throw new Error("busy");
    return { response: JSON.stringify(list) };
  };
  const first = cloudflare(answer((list) => list.includes("Short 11")));
  const r = await run(post({ lang: "en", items: heads }), { AI: first });
  assert.deepEqual([r.status, r.data.items], [200, heads.map((_, i) => (i >= 10 && i < 20 ? false : `Short ${i + 1}`))], "false: nobody answered, the page asks again");
  assert.equal(most, 3);
  // the next reader: only those without an answer are asked about once more
  const next = cloudflare(answer(() => false));
  const again = await run(post({ lang: "en", items: heads }), { AI: next });
  assert.deepEqual([next.asked.length, again.data.items], [1, heads.map((_, i) => `Short ${i + 1}`)]);
});

test("Worker: one late answer about headlines takes the best model away from nobody, the second in a row lets it rest", async () => {
  noGoogle();
  const fresh = (await import("../worker/rewrite.js?late")).default; // (with no resting models)
  let slow = true;
  const ai = cloudflare(async (model, { messages: [{ content }] }) => {
    if (slow && /gemma-4/.test(model)) await new Promise((done) => setTimeout(done, 200));
    return { response: JSON.stringify([...content.matchAll(/^\d+\. The long title number (\d+) of many$/gm)].map((m) => `Short ${m[1]}`)) };
  });
  let n = 0;
  const who = async () => (await (await fresh.fetch(post({ lang: "en", items: [`The long title number ${++n} of many`] }), { AI: ai, TRY_MS: 50 })).json()).model;
  assert.match(await who(), /mistral/, "the next model writes this one");
  slow = false;
  assert.match(await who(), /gemma-4/);
  slow = true;
  assert.match(await who(), /mistral/, "late once, in time, late: that is not twice in a row");
  slow = false;
  assert.match(await who(), /gemma-4/);
  slow = true;
  await who();
  await who();
  slow = false;
  assert.match(await who(), /mistral/, "now it rests");
});

test("Worker: a Cloudflare model that is gone is skipped; an answer already read as a list is fine", async () => {
  noGoogle();
  const AI = cloudflare((model) => {
    if (model === "@cf/x/gone") throw new Error("AiError: 5007: No such model @cf/x/gone");
    if (model === "@cf/x/locked") throw new Error("AiError: 5018: This account is not allowed to access @cf/x/locked.");
    return { response: ["सोना महंगा हुआ"] };
  });
  const r = await run(post({ lang: "hi", items: ["Gold rates jump again today in Delhi"] }), { ...env, AI, AI_MODEL: "@cf/x/gone, @cf/x/locked, @cf/x/works" });
  assert.deepEqual(r.data.items, ["सोना महंगा हुआ"]);
  assert.equal(r.data.model, "@cf/x/works");
  assert.deepEqual(AI.asked.map((a) => a.model), ["@cf/x/gone", "@cf/x/locked", "@cf/x/works"], "models this account can't use don't count as tries");
});

test("Worker: when Cloudflare's free allowance is used up, Google's Gemma is the backup", async () => {
  const AI = cloudflare(() => {
    throw new Error("AiError: 4006: you have used up your daily free allocation of 10,000 neurons");
  });
  const calls = google(() => '["Rupee gains"]');
  const r = await run(post({ lang: "en", items: ["Rupee rises 20 paise against US dollar in early trade"] }), { ...env, AI, AI_MODEL: "@cf/x/full" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.items, ["Rupee gains"]);
  assert.match(r.data.model, /^gemma-/);
  assert.ok(asked(calls).length >= 1);
});

// ---------- internet news: one story's answers, and Hindi search words in English ----------
const ARTICLE = `<html><head><title>Bank fraud | News</title><meta property="og:description" content="Police arrest two men."></head><body>
<nav><p>Home Business Politics Sports and many other menu words here</p></nav>
<article><h1>Two held for Rs 4 lakh bank fraud in Lucknow</h1>
<p>Lucknow police on Monday arrested two men who posed as bank officials and cheated a retired teacher of Rs 4 lakh.</p>
<p>The men called the teacher, Ram Prasad, saying his account would be blocked and asked for the OTP sent to his phone.</p>
<p>Police said the money was moved to accounts in Jharkhand and that &quot;digital arrest&quot; calls are rising in the city.</p>
</article><script>var ads = "<p>not this</p>";</script></body></html>`;
function internet(pages) {
  const asked = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    asked.push(u);
    if (u in pages) return new Response(pages[u], { headers: { "content-type": u.endsWith("robots.txt") ? "text/plain" : "text/html; charset=utf-8" } });
    return new Response("not found", { status: 404 });
  };
  return asked;
}
const NINE = ["Two men cheated a teacher of Rs 4 lakh", "Two men posing as bank officials", "A retired teacher", "The teacher's bank money", "Lucknow", "Monday", "To steal money", "Bank fraud by phone", "They asked for the OTP"];

test("Worker: a story from the internet gets its shortest headline and the 9 short answers", async () => {
  const site = "https://news.example.com";
  const asked = internet({ [`${site}/robots.txt`]: "User-agent: *\nDisallow: /private/\n", [`${site}/city/fraud-1`]: ARTICLE });
  const AI = cloudflare((model, input) => {
    const p = input.messages[0].content;
    assert.match(p, /9 questions/);
    assert.match(p, /cheated a retired teacher of Rs 4 lakh/, "the article's own paragraphs");
    assert.match(p, /"digital arrest"/, "with its HTML entities read");
    assert.doesNotMatch(p, /menu words|not this/, "no menus or scripts");
    return { response: "Here you go:\n" + JSON.stringify({ h: "Two men cheat teacher of Rs 4 lakh.", q: NINE }) };
  });
  const r = await run(post({ mode: "story", lang: "en", url: `${site}/city/fraud-1`, title: "Two held for Rs 4 lakh bank fraud in Lucknow" }), { ...env, AI });
  assert.equal(r.status, 200);
  assert.equal(r.data.story.h, "Two men cheat teacher of Rs 4 lakh");
  assert.deepEqual(r.data.story.q, NINE);
  assert.deepEqual(asked, [`${site}/robots.txt`, `${site}/city/fraud-1`]);
  // asked again: from memory, nothing is read or asked again
  const again = internet({});
  const r2 = await run(post({ mode: "story", lang: "en", url: `${site}/city/fraud-1`, title: "x" }), { ...env, AI: cloudflare(() => assert.fail("asked again")) });
  assert.deepEqual(r2.data.story.q, NINE);
  assert.equal(again.length, 0);
});

test("Worker: the same story in points and 15 answers (v 2), for the pages that show them", async () => {
  const site = "https://points.example.com";
  internet({ [`${site}/robots.txt`]: "", [`${site}/fraud-2`]: ARTICLE });
  const answers = { what: "Two men cheated a teacher", who: "Two men", whom: "A retired teacher", where: "Lucknow", when: "Monday", how: "They asked for the **OTP**", how_many: "2 men", how_much: "Rs 4 lakh", how_old: "Not mentioned" };
  const points = [
    { label: "**What happened:**", text: "Two men posing as bank officials took **Rs 4 lakh** from a retired teacher." },
    { label: "How it worked", text: "They asked for the **OTP and moved the money to Jharkhand." }, // a mark without its partner
    { label: "How it worked", text: "The same label again, but its sentence is news." },
    { label: "Hindi", text: "यह अंग्रेज़ी में नहीं है, इसलिए नहीं दिखेगा।" },
  ];
  const AI = cloudflare((model, input) => {
    const p = input.messages[0].content;
    assert.match(p, /in 4 points[\s\S]*15 questions/);
    assert.match(p, /cheated a retired teacher of Rs 4 lakh/);
    assert.ok(input.max_tokens >= 2000, "room for the longer answer");
    return { response: "```json\n" + JSON.stringify({ points, h: "Two men cheat teacher of Rs 4 lakh", ...answers }) + "\n```" };
  });
  const ask = (more) => run(post({ mode: "story", lang: "en", url: `${site}/fraud-2`, title: "Two held", ...more }), { ...env, AI });
  const r = await ask({ v: 2 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.story.p, [["What happened", "Two men posing as bank officials took **Rs 4 lakh** from a retired teacher."], ["How it worked", "They asked for the OTP and moved the money to Jharkhand."], ["Also", "The same label again, but its sentence is news."]]);
  assert.equal(r.data.story.h, "Two men cheat teacher of Rs 4 lakh");
  // the answers come in the database's order, the same as the site's own stories
  const { QUESTIONS } = await import("../scripts/lib/answers.mjs");
  assert.deepEqual(r.data.story.q, QUESTIONS.map((k) => (k === "how" ? "They asked for the OTP" : answers[k] || "Not mentioned")));
  // a page opened before the points came asks without v: it gets its 9 answers, not this one from memory
  const old = await run(post({ mode: "story", lang: "en", url: `${site}/fraud-2`, title: "Two held" }), { ...env, AI: cloudflare(() => ({ response: JSON.stringify({ h: "Old form", q: NINE }) })) });
  assert.deepEqual(old.data.story, { h: "Old form", q: NINE });
});

test("Worker: a count is no length of time, and a very short article gets no fourth point", async () => {
  const { QUESTIONS } = await import("../scripts/lib/answers.mjs");
  const site = "https://count.example.com";
  const text = (n) => `<html><body><p>${"Two men cheated a retired teacher of Rs 4 lakh in Lucknow on Monday. ".repeat(n)}</p></body></html>`;
  const points = [1, 2, 3, 4].map((n) => ({ label: "The money", text: `Sentence number ${n} about the money of the teacher.` }));
  const ask = async (page, html, o) => {
    internet({ [`${site}/robots.txt`]: "", [`${site}/${page}`]: html });
    const AI = cloudflare(() => ({ response: JSON.stringify({ points, h: "Teacher cheated", what: "Two men cheated a teacher", ...o }) }));
    return (await run(post({ mode: "story", v: 2, lang: "en", url: `${site}/${page}`, title: "Two held" }), { ...env, AI })).data.story;
  };
  const a = await ask("a", text(8), { how_many: "5 days remand", how_long: "30 years", how_old: "30 years" });
  assert.deepEqual(a.p.map(([l]) => l), ["The money", "Also", "Good to know", "And"], "the same label again and again: every sentence stays");
  assert.deepEqual(["how_many", "how_long", "how_old"].map((k) => a.q[QUESTIONS.indexOf(k)]), ["Not mentioned", "30 years", "Not mentioned"]);
  const b = await ask("b", text(4), { how_many: "2 men for 5 days", how_long: "5 days", how_old: "68 years old" });
  assert.equal(b.p.length, 3);
  assert.deepEqual(["how_many", "how_long", "how_old"].map((k) => b.q[QUESTIONS.indexOf(k)]), ["2 men for 5 days", "5 days", "68 years old"]);
  const c = await ask("c", text(4), { how_many: "Queen Camilla aged 79", how_old: "79 years old" }); // an age is no count
  assert.deepEqual(["how_many", "how_old"].map((k) => c.q[QUESTIONS.indexOf(k)]), ["Not mentioned", "79 years old"]);
});

test("Worker: 'When?' is answered only when the article itself tells the day, and with the date", async () => {
  const { QUESTIONS } = await import("../scripts/lib/answers.mjs");
  const site = "https://days.example.com";
  const now = Date.now();
  const f = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", ...o }).format(now);
  const [weekday, date] = [f({ weekday: "long" }), `${f({ day: "numeric" })} ${f({ month: "long" })}`];
  const when = async (page, o, at = now) => {
    internet({ [`${site}/robots.txt`]: "", [`${site}/${page}`]: ARTICLE });
    const AI = cloudflare(() => ({ response: JSON.stringify({ easy: ["defraud = cheat"], points: [{ text: "Two men took money from a teacher.", label: "What happened" }], h: "Teacher cheated", ...o }) }));
    const r = await run(post({ mode: "story", v: 2, t: Math.floor(at / 1000), lang: "en", url: `${site}/${page}`, title: "Two held" }), { ...env, AI });
    return r.data.story.q[QUESTIONS.indexOf("when")];
  };
  assert.equal(await when("a", { when: `On ${weekday}`, day_said: `on ${weekday}` }), `On ${weekday}, ${date}`);
  assert.equal(await when("b", { when: `${weekday}, ${date} ${f({ year: "numeric" })}`, day_said: `on ${weekday}` }), `${weekday}, ${date}`, "without the year");
  assert.equal(await when("c", { when: date, day_said: "" }), "Not mentioned", "the website's date is not the day of the event");
  assert.equal(await when("d", { when: date, day_said: "Updated: 10:42 PM IST" }), "Not mentioned");
  assert.equal(await when("e", { when: "In 2017", day_said: "in 2017" }), "In 2017");
  // a weekday that doesn't belong to its date goes, one that does stays, also at the turn of the year
  const day = (n, hi) => {
    const at = new Date(now + n * 86400e3);
    const g = (o) => new Intl.DateTimeFormat(hi ? "hi-IN-u-nu-latn" : "en-GB", { timeZone: "Asia/Kolkata", ...o }).format(at);
    return [g({ weekday: "long" }), `${g({ day: "numeric" })} ${g({ month: "long" })}`];
  };
  const [name, its] = day(4);
  const wrong = day(5)[0];
  assert.equal(await when("f", { when: `From ${wrong}, ${its}`, day_said: `from ${its}` }), `From ${its}`);
  assert.equal(await when("g", { when: `From ${name}, ${its} to ${wrong}, ${day(5)[1]}`, day_said: `from ${its}` }), `From ${name}, ${its} to ${wrong}, ${day(5)[1]}`);
  assert.equal(await when("h", { when: `${wrong}, ${its} 1992`, day_said: `${its} 1992` }), `${wrong}, ${its} 1992`, "(a day of long ago is not checked)");
  const december = Date.parse("2026-12-30T10:00:00+05:30"); // (the last Wednesday of the year)
  assert.equal(await when("k", { when: "Friday, 1 January", day_said: "1 January" }, december), "Friday, 1 January", "(of the next year)");
  assert.equal(await when("l", { when: "Thursday, 1 January", day_said: "1 January" }, december), "1 January", "(it was one in the year that ends)");
  // the article names only the weekday: that one is right, and the day is counted again
  const [yesterday, its2] = day(-1);
  assert.equal(await when("i", { when: `${yesterday}, ${day(0)[1]}`, day_said: `on ${yesterday}` }), `${yesterday}, ${its2}`);
  assert.equal(await when("j", { when: `${yesterday}, ${day(0)[1]}`, day_said: `on ${day(0)[1]}` }), day(0)[1]);
});

test("Worker: the date comes from the article's own page first", async () => {
  const { QUESTIONS } = await import("../scripts/lib/answers.mjs");
  const site = "https://dated.example.com";
  const day = new Date(Date.now() - 3 * 86400e3 + 5.5 * 3600e3).toISOString().slice(0, 10); // 3 days ago in India
  const f = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", ...o }).format(new Date(`${day}T10:00:00+05:30`));
  const heads = {
    meta: `<meta property="article:published_time" content="${day}T10:00:00+05:30">`,
    data: `<script type="application/ld+json">${JSON.stringify({ "@graph": [{ "@type": "WebPage", datePublished: "2020-01-01" }, { "@type": "NewsArticle", datePublished: `${day} 23:30:00` }] })}</script>`,
  };
  for (const [name, head] of Object.entries(heads)) {
    internet({ [`${site}/robots.txt`]: "", [`${site}/${name}`]: ARTICLE.replace("<head>", `<head>${head}`) });
    const AI = cloudflare((model, input) => {
      assert.ok(input.messages[0].content.includes(`Published: ${f({ weekday: "short" })} ${f({ day: "numeric" })} ${f({ month: "short" })}`), `${name}: the AI is told the day the website itself gives`);
      return { response: JSON.stringify({ points: [{ label: "What happened", text: "Two men took money from a teacher." }], h: "Teacher cheated", when: `On ${f({ weekday: "long" })}`, day_said: `on ${f({ weekday: "long" })}` }) };
    });
    const r = await run(post({ mode: "story", v: 2, t: Math.floor(Date.now() / 1000), lang: "en", url: `${site}/${name}`, title: "Two held" }), { ...env, AI });
    assert.equal(r.data.story.q[QUESTIONS.indexOf("when")], `On ${f({ weekday: "long" })}, ${f({ day: "numeric" })} ${f({ month: "long" })}`);
  }
});

test("Worker: Cloudflare's free allowance is used up: Google's Gemma writes the story at once", async () => {
  const site = "https://allowance.example.com";
  const good = JSON.stringify({ points: [{ label: "What happened", text: "Two men took money from a teacher." }], h: "Teacher cheated", what: "Two men cheated a teacher" });
  const web = { [`${site}/robots.txt`]: "", [`${site}/a`]: ARTICLE, [`${site}/b`]: ARTICLE, [`${site}/c`]: ARTICLE };
  const both = () => {
    const pages = internet(web);
    const news = globalThis.fetch;
    const google = [];
    globalThis.fetch = async (url, opt) => {
      if (!/generativelanguage/.test(String(url))) return news(url, opt);
      if (/models\?/.test(String(url))) return new Response(JSON.stringify(MODELS), { status: 200 });
      google.push(String(url));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: good }] } }] }), { status: 200 });
    };
    return { pages, google };
  };
  const fresh = (await import("../worker/rewrite.js?allowance")).default; // (with no resting models)
  const ask = async (page, AI, w = fresh) => (await w.fetch(post({ mode: "story", v: 2, lang: "en", url: `${site}/${page}`, title: "Two held" }), { ...env, AI })).json();
  let g = both();
  const empty = cloudflare(() => { throw new Error("AiError: 4006: you have used up your daily free allocation of 10,000 neurons"); });
  const r = await ask("a", empty);
  assert.equal(r.story?.h, "Teacher cheated");
  assert.equal(empty.asked.length, 1, "one model says so for all of Cloudflare's models");
  assert.equal(g.google.length, 1);
  // two of Cloudflare's models fail in another way: the last try is kept for Google's Gemma
  g = both();
  const broken = cloudflare(() => { throw new Error("AiError: 3043: Internal server error"); });
  const again = await ask("b", broken, (await import("../worker/rewrite.js?broken")).default);
  assert.equal(again.story?.h, "Teacher cheated");
  assert.deepEqual([broken.asked.length, g.google.length], [2, 1]);
  // a model that Cloudflare has taken away costs no try
  g = both();
  const gone = cloudflare((model) => { if (/gemma-4/.test(model)) throw new Error("AiError: 5028: this model was deprecated on 2026-11-20"); return { response: good }; });
  const next = await ask("c", gone, (await import("../worker/rewrite.js?gone")).default);
  assert.equal(next.story?.h, "Teacher cheated");
  assert.deepEqual([gone.asked.length, g.google.length], [2, 0]);
});

test("Worker: small slips in the AI's answer are put right", async () => {
  const { QUESTIONS } = await import("../scripts/lib/answers.mjs");
  const site = "https://slips.example.com";
  internet({ [`${site}/robots.txt`]: "", [`${site}/a`]: ARTICLE, [`${site}/b`]: ARTICLE });
  const points = [{ label: "What happened", text: "**What happened:** The **Ratanvan **government will give *40,000* farmers a pump." }];
  const o = { points, h: "x y z", what: "He used the word 'traitor'", who: '"Tarulata Bijlani"', which: "'Digital arrest' scam", how_many: 39, how_old: 24, whom: "NA", whose: "Not applicable", why: "Not available." };
  const ask = async (page, text, lang = "en") => run(post({ mode: "story", v: 2, lang, url: `${site}/${page}`, title: "Two held" }), { ...env, AI: cloudflare(() => ({ response: text })) });
  const { story } = (await ask("a", `Here is the JSON object {"points", "h", ...} you asked for:\n${JSON.stringify(o)}\nI hope {this} helps.`)).data;
  const at = (k) => story.q[QUESTIONS.indexOf(k)];
  assert.deepEqual(story.p, [["What happened", "The **Ratanvan** government will give 40,000 farmers a pump."]]);
  assert.deepEqual([at("what"), at("who"), at("which")], ["He used the word 'traitor'", "Tarulata Bijlani", "'Digital arrest' scam"]);
  assert.deepEqual([at("how_many"), at("how_old")], ["39", "24"]);
  assert.deepEqual([at("whom"), at("whose"), at("why")], ["Not mentioned", "Not mentioned", "Not mentioned"]);
  // labels: a number that belongs to it stays, one in the wrong language gets a neutral one; ages and lengths of time
  internet({ [`${site}/robots.txt`]: "", [`${site}/d`]: ARTICLE, [`${site}/e`]: ARTICLE });
  const d = (await ask("d", JSON.stringify({ ...o, points: [{ label: "1. What happened", text: "The plot of 30*40 feet was sold." }, { label: "5G in villages", text: "Phones there get fast internet now." }], how_long: "3 years in jail in a 10-year-old case", how_old: "52 years old" }))).data.story;
  assert.deepEqual(d.p, [["What happened", "The plot of 30*40 feet was sold."], ["5G in villages", "Phones there get fast internet now."]]);
  assert.deepEqual([d.q[QUESTIONS.indexOf("how_long")], d.q[QUESTIONS.indexOf("how_old")]], ["3 years in jail in a 10-year-old case", "52 years old"]);
  const e = (await ask("e", JSON.stringify({ points: [{ label: "क्या हुआ", text: "सरकार किसानों को पंप देगी।" }, { label: "Apply until when", text: "किसान 31 मार्च तक फॉर्म भर सकते हैं।" }], h: "किसानों को पंप", how_long: "100 साल पुराना" }), "hi")).data.story;
  assert.deepEqual(e.p[1], ["खास बात", "किसान 31 मार्च तक फॉर्म भर सकते हैं।"]);
  assert.deepEqual([e.q[QUESTIONS.indexOf("how_long")], e.q[QUESTIONS.indexOf("how_old")]], ["जानकारी नहीं", "100 साल पुराना"]);
  // a date and an amount in English inside Hindi answers are written in Hindi
  internet({ [`${site}/robots.txt`]: "", [`${site}/b`]: ARTICLE, [`${site}/c`]: ARTICLE });
  const c = (await ask("c", JSON.stringify({ points: [{ label: "क्या हुआ", text: "सरकार 25 December से **₹5 crore** देगी।" }], h: "किसानों को पंप", what: "किसानों को पंप मिलेंगे", when: "Friday, 25 December", day_said: "शुक्रवार को", how_much: "₹5 crore" }), "hi")).data.story;
  assert.deepEqual(c.p, [["क्या हुआ", "सरकार 25 दिसंबर से **₹5 करोड़** देगी।"]]);
  assert.deepEqual([c.q[QUESTIONS.indexOf("when")], c.q[QUESTIONS.indexOf("how_much")]], ["शुक्रवार, 25 दिसंबर", "₹5 करोड़"]);
  // Hindi was asked for, but the answers came in English: not used, the next model is asked
  const hi = await ask("b", JSON.stringify({ ...o, points: [{ label: "क्या हुआ", text: "सरकार 40,000 किसानों को पंप देगी।" }], h: "किसानों को पंप", why: "to help the farmers", how: "by filling a form online", where: "in the state of Ratanvan" }), "hi");
  assert.equal(hi.status, 502);
});

// ---------- a story shown while it is written ----------
// Cloudflare's stream: "data: {…}" lines, here cut at odd places (also inside a Hindi letter)
function pieces(text, { size = 5, cut = 97, gap = 0, usage = { prompt_tokens: 10, completion_tokens: 20 } } = {}) {
  const words = text.match(new RegExp(`[\\s\\S]{1,${size}}`, "g"));
  const lines = [...words.map((w) => ({ choices: [{ delta: { content: w } }], response: "" })), { choices: [] }, { response: "", usage }].map((d) => `data: ${JSON.stringify(d)}\n\n`);
  const bytes = new TextEncoder().encode(`${lines.join("")}data: [DONE]\n\n`);
  return new ReadableStream({
    async start(c) {
      for (let i = 0; i < bytes.length; i += cut) {
        c.enqueue(bytes.slice(i, i + cut));
        if (gap) await new Promise((f) => setTimeout(f, gap));
      }
      c.close();
    },
  });
}
const LIVE = {
  easy: ["defraud = ठगना"],
  day_said: "Monday",
  points: [
    { text: "दो आदमियों ने एक टीचर से **4 लाख रुपये** ठग लिए, वे बैंक के अफसर बने थे।", label: "क्या हुआ" },
    { text: "उन्होंने फोन पर OTP मांगा, और पैसा तुरंत निकाल लिया।", label: "कैसे ठगा" },
  ],
  h: "टीचर से 4 लाख की ठगी",
  what: "टीचर से 4 लाख रुपये ठगे गए",
  who: "दो आदमी, जो अफसर बने थे",
  how_many: "2 आदमी",
};
const readLive = async (body, e, w = worker) => {
  const r = await w.fetch(post({ mode: "story", v: 2, s: 1, lang: "hi", title: "Two held", ...body }), e);
  const text = await r.text();
  return { status: r.status, type: r.headers.get("content-type"), origin: r.headers.get("access-control-allow-origin"), lines: text.trim().split("\n").map((l) => JSON.parse(l)) };
};

test("Worker: a story is sent part by part while the AI writes it, and whole at the end", async () => {
  const { QUESTIONS } = await import("../scripts/lib/answers.mjs");
  const site = "https://live.example.com";
  internet({ [`${site}/robots.txt`]: "", [`${site}/a`]: ARTICLE, [`${site}/b`]: ARTICLE });
  const AI = cloudflare((model, input) => {
    assert.equal(input.stream, true);
    return pieces(`\`\`\`json\n${JSON.stringify(LIVE)}\n\`\`\``, { gap: 12 });
  });
  const r = await readLive({ url: `${site}/a` }, { ...env, AI });
  assert.equal(r.status, 200);
  assert.match(r.type, /^application\/x-ndjson/);
  assert.equal(r.origin, SITE, "the page may read it");
  const parts = r.lines.slice(0, -1).map((l) => l.part);
  assert.ok(parts.length >= 2, `shown in several steps (${parts.length})`);
  assert.deepEqual(parts[0], { h: null, p: [["क्या हुआ", LIVE.points[0].text]], q: QUESTIONS.map(() => null) }, "the first point alone, long before the rest is written");
  assert.ok(parts.every((p) => p.q.every((a) => a !== "जानकारी नहीं" || p.h)), "an answer that is not written yet is not called 'not mentioned'");
  const { story } = r.lines.at(-1);
  assert.deepEqual(story.p, LIVE.points.map((x) => [x.label, x.text]));
  assert.equal(story.h, LIVE.h);
  assert.equal(story.q[QUESTIONS.indexOf("who")], LIVE.who);
  assert.equal(story.q[QUESTIONS.indexOf("whom")], "जानकारी नहीं");
  // the next reader gets the finished story at once, as before
  const again = await run(post({ mode: "story", v: 2, s: 1, lang: "hi", url: `${site}/a`, title: "x" }), { ...env, AI: cloudflare(() => assert.fail("not asked again")) });
  assert.deepEqual(again.data, { story, model: "memory" });
  // a page that does not ask for the parts gets the whole story, as before
  const plain = await run(post({ mode: "story", v: 2, lang: "hi", url: `${site}/b`, title: "x" }), { ...env, AI: cloudflare((m, input) => (assert.equal(input.stream, undefined), { response: JSON.stringify(LIVE) })) });
  assert.deepEqual(plain.data.story, story);
});

test("Worker: slips of the AI cost no sentence and no second request, also while the story is still being written", async () => {
  const site = "https://typing.example.com";
  internet({ [`${site}/robots.txt`]: "", [`${site}/a`]: ARTICLE, [`${site}/b`]: ARTICLE, [`${site}/c`]: ARTICLE });
  const points = [...LIVE.points, { text: "पुलिस ने दोनों को पकड़ लिया है।", label: "अब क्या हुआ" }];
  const good = JSON.stringify({ ...LIVE, points });
  const slips = { a: good.replaceAll('{"text":', '{"text",'), b: good.replaceAll('"},{"text":', '","text":'), c: good.replace(/"easy":\[([^\]]*)\]/, '"easy":{$1,"OTP = पासवर्ड"}') };
  for (const [page, text] of Object.entries(slips)) {
    assert.notEqual(text, good);
    const AI = cloudflare(() => pieces(text, { gap: 12 }));
    const r = await readLive({ url: `${site}/${page}` }, { ...env, AI });
    assert.equal(AI.asked.length, 1, "the next model is not needed");
    assert.deepEqual(r.lines.at(-1).story.p, points.map((x) => [x.label, x.text]));
    const parts = r.lines.slice(0, -1).map((l) => l.part.p.map(([, s]) => s));
    assert.equal(parts[0].length, 1, "the first sentence shows as soon as it is written");
    for (const p of parts) assert.deepEqual(p, points.slice(0, p.length).map((x) => x.text), "and none ever changes");
  }
});

test("Worker: a sentence without its (hidden) label stays; words in brackets in front of the answer change nothing", async () => {
  const site = "https://nolabel.example.com";
  internet({ [`${site}/robots.txt`]: "", [`${site}/a`]: ARTICLE, [`${site}/b`]: ARTICLE });
  const [first, second] = LIVE.points;
  const p = async (page, text) => (await readLive({ url: `${site}/${page}` }, { ...env, AI: cloudflare(() => pieces(text, { gap: 1 })) })).lines.at(-1).story?.p;
  assert.deepEqual(await p("a", JSON.stringify({ ...LIVE, points: [{ text: first.text }, { text: second.text, label: "x".repeat(60) }] })), [["क्या हुआ", first.text], ["खास बात", second.text]]);
  assert.deepEqual(await p("b", `Each has {"points", "h"}. ${JSON.stringify(LIVE)}`), LIVE.points.map((x) => [x.label, x.text]));
});

test("Worker: a model that says nothing for too long, or breaks off, is replaced by the next one; an error comes as the last line", async () => {
  const site = "https://slow.example.com";
  internet({ [`${site}/robots.txt`]: "", [`${site}/a`]: ARTICLE, [`${site}/b`]: ARTICLE, [`${site}/c`]: ARTICLE });
  const good = JSON.stringify(LIVE);
  const load = async (name) => (await import(`../worker/rewrite.js?${name}`)).default;
  const noKey = { AI: null }; // (no Google key: only Cloudflare's models)
  const silent = cloudflare((model) => (/gemma-4/.test(model) ? new Promise(() => {}) : pieces(good)));
  const a = await readLive({ url: `${site}/a` }, { ...noKey, FIRST_MS: 60, AI: silent }, await load("silent"));
  assert.equal(a.lines.at(-1).story.h, LIVE.h);
  assert.equal(silent.asked.length, 2);
  const broken = cloudflare((model) => (/gemma-4/.test(model) ? pieces(good.slice(0, 260), { gap: 5 }) : pieces(good)));
  const b = await readLive({ url: `${site}/b` }, { ...noKey, AI: broken }, await load("cut"));
  assert.equal(b.lines.at(-1).story.h, LIVE.h, "half an answer is not taken for a whole one");
  const c = await readLive({ url: `${site}/c` }, { ...noKey, AI: cloudflare(() => { throw new Error("AiError: 3043: Internal server error"); }) }, await load("none"));
  assert.equal(c.status, 200);
  assert.match(c.lines.at(-1).error, /3043/);
});

test("Worker: a page the website's robots.txt keeps from robots is not read", async () => {
  const site = "https://closed.example.com";
  const asked = internet({ [`${site}/robots.txt`]: "User-agent: *\nAllow: /\n\nUser-agent: TheSimplestNewsBot\nDisallow: /news/\n", [`${site}/news/a`]: ARTICLE });
  const r = await run(post({ mode: "story", lang: "hi", url: `${site}/news/a`, title: "x" }), { ...env, AI: cloudflare(() => assert.fail("not asked")) });
  assert.equal(r.status, 403);
  assert.deepEqual(asked, [`${site}/robots.txt`], "only robots.txt");
});

test("Worker: a Hindi search becomes the English words of news headlines", async () => {
  noGoogle();
  const AI = cloudflare(() => ({ response: "English: Cockroach Janta Party\n" }));
  const r = await run(post({ mode: "query", q: "कॉकरोच जनता पार्टी" }), { ...env, AI });
  assert.equal(r.status, 200);
  assert.deepEqual([r.data.q, r.data.model], ["Cockroach Janta Party", "@cf/google/gemma-4-26b-a4b-it"]);
  const asks = await run(post({ mode: "query", q: "महंगाई भत्ता कब बढ़ेगा" }), { ...env, AI: cloudflare(() => ({ response: "When will dearness allowance increase?" })) });
  assert.equal(asks.data.q, "When will dearness allowance increase", "a question mark costs no second request");
  const bad = await run(post({ mode: "query", q: "कुछ और" }), { ...env, AI: cloudflare(() => ({ response: "कुछ और" })) });
  assert.equal(bad.status, 502, "an answer in Hindi letters is no English search");
});

test("Worker: a story whose text is only in the page's JSON-LD (articleBody) is read too", async () => {
  const site = "https://jsonld.example.com";
  const body = "The Krafton company on Monday released the BGMI 4.7 update for phones in India. It adds a yearly popularity contest with new rewards for players. Players can download it from the Play Store and the App Store from today, the company said.";
  const page = `<html><head><title>BGMI 4.7</title><script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": [{ "@type": "NewsArticle", headline: "Krafton unveils BGMI 4.7", articleBody: body }] })}</script></head><body><div class="story">${body}</div><p>Short.</p></body></html>`;
  internet({ [`${site}/robots.txt`]: "", [`${site}/bgmi`]: page });
  const AI = cloudflare((model, input) => {
    assert.match(input.messages[0].content, /yearly popularity contest/);
    return { response: JSON.stringify({ h: "New BGMI update is out", q: NINE }) };
  });
  const r = await run(post({ mode: "story", lang: "en", url: `${site}/bgmi`, title: "Krafton unveils BGMI 4.7" }), { ...env, AI });
  assert.equal(r.status, 200);
  assert.equal(r.data.story.h, "New BGMI update is out");
});

// ---------- job "ai": Cloudflare's AI for the site's own news robot, signed with the Gemini key ----------
import { sign } from "../scripts/lib/worker-ai.mjs";
const aiPost = (body) => new Request("https://simple.example.workers.dev/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("Worker: the robot's signed request gets Cloudflare's AI (no browser, no Origin needed)", async () => {
  globalThis.fetch = async () => assert.fail("Google is not asked: the robot comes here because Google is busy");
  const AI = cloudflare((model, input) => ({ response: `{"items":[{"n":1,"g":["politics"]}]} for: ${input.messages[0].content.slice(-12)}` }));
  const ts = Date.now();
  const r = await run(aiPost({ mode: "ai", prompt: "Sort these items: 1. Rally in Patna", max: 500, ts, proof: sign(env.GEMINI_API_KEY, ts) }), { ...env, AI });
  assert.equal(r.status, 200);
  assert.match(r.data.text, /"politics"/);
  assert.match(r.data.model, /^@cf\//, "one of Cloudflare's models (earlier tests leave the first ones resting)");
  assert.equal(AI.asked.at(-1).input.max_tokens, 500);
});

test("Worker: job 'ai' refuses a wrong or old signature", async () => {
  const AI = cloudflare(() => assert.fail("not asked"));
  const ts = Date.now();
  assert.equal((await run(aiPost({ mode: "ai", prompt: "x", ts, proof: sign("another key", ts) }), { ...env, AI })).status, 401);
  const old = ts - 11 * 60e3;
  assert.equal((await run(aiPost({ mode: "ai", prompt: "x", ts: old, proof: sign(env.GEMINI_API_KEY, old) }), { ...env, AI })).status, 401, "older than 10 minutes");
  assert.equal((await run(aiPost({ mode: "ai", prompt: "x", ts }), { ...env, AI })).status, 401, "no signature");
  // the other jobs still need the site's own address (Origin)
  assert.equal((await run(aiPost({ lang: "en", items: ["x"] }), { ...env, AI })).status, 403);
});

test("Worker: job 'ai' can ask one model only (stories: Mistral), and says the tokens it used", async () => {
  globalThis.fetch = async () => assert.fail("Google is not asked");
  const mistral = "@cf/mistralai/mistral-small-3.1-24b-instruct";
  const AI = cloudflare(() => ({ response: '{"stories":[]}', usage: { prompt_tokens: 1200, completion_tokens: 800, total_tokens: 2000 } }));
  const ts = Date.now();
  const r = await run(aiPost({ mode: "ai", prompt: "Write these stories", max: 5000, models: [mistral], ts, proof: sign(env.GEMINI_API_KEY, ts) }), { ...env, AI });
  assert.equal(r.status, 200);
  assert.equal(r.data.model, mistral);
  assert.deepEqual(r.data.usage, { prompt_tokens: 1200, completion_tokens: 800, total_tokens: 2000 });
  assert.deepEqual([...new Set(AI.asked.map((a) => a.model))], [mistral], "no other model");
  // Mistral fails: no other model writes instead
  const down = cloudflare(() => {
    throw new Error("busy");
  });
  const r2 = await run(aiPost({ mode: "ai", prompt: "Write", models: [mistral], ts, proof: sign(env.GEMINI_API_KEY, ts) }), { ...env, AI: down });
  assert.equal(r2.status, 502);
  assert.deepEqual([...new Set(down.asked.map((a) => a.model))], [mistral]);
  // a model the Worker doesn't know: refused (not some other model instead)
  const r3 = await run(aiPost({ mode: "ai", prompt: "Write", models: ["@cf/made/up"], ts, proof: sign(env.GEMINI_API_KEY, ts) }), { ...env, AI });
  assert.equal(r3.status, 400);
});

test("the robot's part of Cloudflare's free daily allowance: half of it, and sorting at most a fifth of that", async () => {
  const { cfLeft, cfUse, neuronsOf } = await import("../scripts/lib/worker-ai.mjs");
  const mistral = "@cf/mistralai/mistral-small-3.1-24b-instruct";
  // 1,000,000 tokens sent + 1,000,000 answered = 31,876 + 50,488 neurons (Cloudflare's price list)
  assert.equal(Math.round(neuronsOf({ model: mistral, usage: { prompt_tokens: 1e6, completion_tokens: 1e6 } })), 82364);
  // without Cloudflare's numbers: about one token per 2.5 letters
  assert.equal(Math.round(neuronsOf({ model: mistral, text: "x".repeat(2500) }, "y".repeat(2500))), Math.round((1000 * 31876 + 1000 * 50488) / 1e6));
  const db = {};
  const day1 = Date.parse("2026-11-18T10:00:00Z");
  assert.equal(cfLeft(db, "write", day1), 5000);
  assert.equal(cfLeft(db, "sort", day1), 1000);
  cfUse(db, day1).sort += 900;
  assert.equal(cfLeft(db, "sort", day1), 100);
  assert.equal(cfLeft(db, "write", day1), 4100, "writing gets the rest");
  cfUse(db, day1).write += 4500;
  assert.equal(cfLeft(db, "sort", day1), 0, "nothing left for anything");
  assert.equal(cfLeft(db, "write", day1), 0);
  // Cloudflare's day starts at midnight UTC
  assert.equal(cfLeft(db, "write", Date.parse("2026-11-19T00:01:00Z")), 5000);
  assert.equal(db.cfUse.day, "2026-11-19");
});
