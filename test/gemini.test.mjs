// Gemini requests: a model that refuses a setting (HTTP 400) gets a simpler request,
// and Google being busy (503) never counts against the stories.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EXAMPLE_GROUP, KINDS, REPLY, RULES } from "../scripts/lib/same.mjs";

process.env.GEMINI_API_KEY = "test-key";
process.env.GEMINI_MODEL = "lite-model,big-model";
const { requestBody, sortBody, parseAnswer, readWrite, summarize, sortHeadlines, requestShapes, quotaOf, QUESTIONS, QuotaError, VARIANTS } = await import("../scripts/lib/gemini.mjs");

const story = { sourceName: "Amar Ujala", stateHint: "Uttar Pradesh", districtHint: "barabanki", tehsilHint: "", publishedIST: "3 Nov 2026, 1:42 am", title: "Pond auctioned", text: "The pond was auctioned for 1.53 crore. ".repeat(12) };
const side = (h) => ({ h, what: "a", who: "b", whom: "c", whose: "d", where: "e", when: "f", why: "g", which: "h", how: "i" });
const answer = { stories: [{ n: 1, hi: side("तालाब नीलाम"), en: side("Pond auctioned"), groups: ["business"], good: false, importance: 3, scope: "local", country: "India", state: "Uttar Pradesh", district: "Barabanki", tehsil: "", place: "Zaidpur", place_hi: "जैदपुर", district_hi: "बाराबंकी", same_as: 0 }] };
const ok = (obj) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }), { status: 200 });
const err = (status, message) => new Response(JSON.stringify({ error: { code: status, message } }), { status });

test("request shapes get simpler step by step", () => {
  assert.equal(VARIANTS, 3);
  const [v0, v1, v2] = [0, 1, 2].map((v) => requestBody([story], v));
  assert.ok(v0.generationConfig.thinkingConfig && v0.generationConfig.responseSchema);
  assert.ok(!v1.generationConfig.thinkingConfig && v1.generationConfig.responseSchema);
  assert.ok(!v2.generationConfig.thinkingConfig && !v2.generationConfig.responseSchema);
  assert.match(v2.systemInstruction.parts[0].text, /Reply with JSON only/);
  assert.match(v0.contents[0].parts[0].text, /Story 1[\s\S]*Pond auctioned/);
});

test("answers wrapped in ``` or with extra words are still read", () => {
  assert.deepEqual(parseAnswer('```json\n{"stories":[]}\n```'), { stories: [] });
  assert.deepEqual(parseAnswer('Here it is: {"stories":[1]} Thanks'), { stories: [1] });
  assert.throws(() => parseAnswer("no json here"));
});

test("400 'invalid argument' -> the same model is asked again with a simpler request", async () => {
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push({ model: url.match(/models\/([^:]+)/)[1], thinking: !!body.generationConfig.thinkingConfig });
    return calls.length === 1 ? err(400, "Request contains an invalid argument.") : ok(answer);
  };
  const out = await summarize([story]);
  assert.equal(out.model, "lite-model");
  assert.equal(out.variant, 1);
  assert.equal(out.results[0].en.h, "Pond auctioned");
  assert.deepEqual(calls.map((c) => [c.model, c.thinking]), [["lite-model", true], ["lite-model", false]]);
  assert.deepEqual(out.usage, { in: 0, out: 0, think: 0 }, "no token counts in this answer");
});

test("the tokens of every request are counted (what a paid plan bills)", async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }], usageMetadata: { promptTokenCount: 1480, candidatesTokenCount: 390, thoughtsTokenCount: 120, totalTokenCount: 1990 } }), { status: 200 });
  const out = await summarize([story]);
  assert.deepEqual(out.usage, { in: 1480, out: 390, think: 120 });
});

test("only the site's groups: 'other' means not news for this site", async () => {
  const body = requestBody([story], 1);
  const choices = body.generationConfig.responseSchema.properties.stories.items.properties.groups.items.enum;
  assert.ok(choices.includes("politics") && choices.includes("scams") && choices.includes("other"));
  assert.ok(!choices.includes("cricket") && !choices.includes("movies") && !choices.includes("local"));
  assert.match(body.systemInstruction.parts[0].text, /none of the groups[\s\S]*gets \["other"\]/);
  globalThis.fetch = async () => ok({ stories: [{ ...answer.stories[0], groups: ["other"] }] });
  assert.deepEqual((await summarize([story])).results[0].groups, [], "a story Gemini calls 'other' has none of the site's groups");
});

test("place details for the complete 'Where?' answer: the spot and Hindi names; 'Not mentioned' is no name", async () => {
  const body = requestBody([story], 1);
  const fields = body.generationConfig.responseSchema.properties.stories.items;
  for (const k of ["spot", "spot_hi", "tehsil_hi", "state_hi", "country_hi"]) assert.ok(fields.properties[k] && fields.required.includes(k), k);
  assert.match(body.systemInstruction.parts[0].text, /ONLY when the story names it or you are certain[^.]*never guess/, "the tehsil is never guessed");
  assert.match(requestBody([story], 2).systemInstruction.parts[0].text, /"spot":"","place_hi":""/, "the plain-JSON request names the new fields too");
  const s = answer.stories[0];
  globalThis.fetch = async () =>
    ok({ stories: [{ ...s, hi: { ...s.hi, whose: "Not mentioned" }, tehsil: "Not mentioned", spot: "Sadar Hospital", spot_hi: "सदर अस्पताल", tehsil_hi: "जानकारी नहीं", state_hi: "Uttar Pradesh", country_hi: "भारत" }] });
  const r = (await summarize([story])).results[0];
  assert.equal(r.place.spot, "Sadar Hospital");
  assert.equal(r.place.spot_hi, "सदर अस्पताल");
  assert.equal(r.place.tehsil, "", "'Not mentioned' is not a tehsil's name");
  assert.equal(r.place.tehsil_hi, "");
  assert.equal(r.place.state_hi, "", "a Hindi name must be in Hindi letters");
  assert.equal(r.place.country_hi, "भारत");
  assert.equal(r.hi.q[3], "जानकारी नहीं", "the English 'Not mentioned' inside the Hindi answers is put right");
});

test("sorting: many headlines in one request, each into the site's groups or 'other'", async () => {
  const items = [{ text: "सेंसेक्स 800 अंक चढ़ा" }, { text: "कोहली का शतक, भारत जीता" }, { text: "PM Kisan की नई किस्त" }, { text: "skipped one" }];
  const b = sortBody(items, 1);
  assert.match(b.contents[0].parts[0].text, /^1\. सेंसेक्स 800 अंक चढ़ा\n2\. कोहली/);
  assert.match(b.systemInstruction.parts[0].text, /- stock-market: Stock Market/);
  globalThis.fetch = async () => ok({ items: [{ n: 1, g: ["stock-market", "business"] }, { n: 2, g: ["other"] }, { n: 3, g: ["govt-schemes", "farming", "cricket"] }] });
  const r = await sortHeadlines(items);
  assert.deepEqual(r.groups, [["stock-market", "business"], [], ["govt-schemes", "farming"], null], "'other' -> [], unknown groups dropped, a skipped item -> null");
});

test("a per-minute 429 is not the daily free limit", () => {
  const body = (quotaId, quotaValue) => JSON.stringify({ error: { code: 429, message: "You exceeded your current quota", details: [{ "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId, quotaValue }] }] } });
  assert.deepEqual(quotaOf(body("GenerateRequestsPerDayPerProjectPerModel-FreeTier", "500")), { id: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", value: "500" });
  assert.deepEqual(quotaOf(body("GenerateContentInputTokensPerModelPerMinute-FreeTier", "250000")).id, "GenerateContentInputTokensPerModelPerMinute-FreeTier");
  assert.deepEqual(quotaOf("not json"), { id: "", value: "" });
});

test("the request shape a model accepts is remembered between runs", () => {
  assert.equal(requestShapes.get()["stories:lite-model"], 1, "lite-model refused shape 0 for writing earlier in this file");
  requestShapes.set({ "stories:big-model": 2, "items:other-model": 1, "groups:other-model": 1, "stories:bad-model": 9, "big-model": 1 });
  assert.equal(requestShapes.get()["stories:big-model"], 2);
  assert.deepEqual(["items:other-model", "groups:other-model"].map((job) => requestShapes.get()[job]), [1, 1], "for sorting headlines and for the same news, too");
  assert.equal(requestShapes.get()["stories:bad-model"], undefined, "a shape that doesn't exist is ignored");
  assert.equal(requestShapes.get()["big-model"], undefined, "so is one from before writing and sorting had their own");
  requestShapes.set({ "stories:big-model": 0 });
});

test("busy (503) -> waits, retries once, then the next model; free limit (429) -> QuotaError", async () => {
  const seen = [];
  globalThis.fetch = async (url) => {
    const model = url.match(/models\/([^:]+)/)[1];
    seen.push(model);
    return model === "lite-model" ? err(429, "quota") : ok(answer);
  };
  const out = await summarize([story]);
  assert.equal(out.model, "big-model");
  globalThis.fetch = async () => err(429, "quota");
  await assert.rejects(() => summarize([story]), QuotaError);
});

test("sorting by another AI (Cloudflare's, when Gemini is busy): one plain text, and its answer read", async () => {
  const { sortPrompt, readSort } = await import("../scripts/lib/gemini.mjs");
  const p = sortPrompt([{ text: "Sensex jumps 800 points" }, { text: "Cricket: India win" }]);
  assert.match(p, /1\. Sensex jumps 800 points\n2\. Cricket: India win$/);
  assert.match(p, /"g" may only use: .*stock-market.*other/);
  const g = readSort('Sure!\n```json\n{"items":[{"n":2,"g":["other"]},{"n":1,"g":["stock-market","business","made-up"]}]}\n```', 3);
  assert.deepEqual(g, [["stock-market", "business"], [], null], "by number; unknown groups dropped; 'other' = no group; missing = sorted again later");
  assert.deepEqual(readSort("not json", 2), [null, null]);
});

test("writing by another AI (Cloudflare's, when Gemini can't): one plain text, and its answer read like Gemini's", async () => {
  const { writePrompt, readWrite } = await import("../scripts/lib/gemini.mjs");
  const p = writePrompt([story, { ...story, title: "Second story" }]);
  assert.match(p, /editor of "The Simplest News"/, "the same instructions as Gemini gets");
  assert.match(p, /Reply with JSON only, with the same fields as the answer of the example/, "the answer's shape is the example's (no answer format setting)");
  assert.match(p, /Now the real stories\.[\s\S]*### Story 1\nSource: Amar Ujala[\s\S]*### Story 2[\s\S]*Title: Second story/);
  const half = { ...answer.stories[0], n: 2, en: { h: "" } }; // the English side missing: not usable
  const r = readWrite(`Here it is:\n\`\`\`json\n${JSON.stringify({ stories: [half, answer.stories[0]] })}\n\`\`\``, [story, story, story]);
  assert.equal(r.length, 3);
  assert.equal(r[0].en.h, "Pond auctioned");
  assert.equal(r[0].hi.q.length, 15);
  assert.deepEqual(r[0].groups, ["business"]);
  assert.equal(r[0].place.district, "Barabanki");
  assert.equal(r[1], null, "a half answer is not used (written again later)");
  assert.equal(r[2], null, "a story it skipped");
  assert.deepEqual(readWrite("no json here", [story, story]), [null, null]);
});

// ---------- the story in 3-4 sentences (the site prints them as one paragraph), and 15 questions ----------
// (a fresh copy of the module: the tests above have used up the pretend free limit of this one)
const fresh = await import("../scripts/lib/gemini.mjs?fresh");
const pt = (label, text) => ({ label, text });
const one = async (s) => {
  globalThis.fetch = async () => ok({ stories: [s] });
  return (await fresh.summarize([story])).results[0];
};

test("Gemini is asked for the group first, then the points, the headline and the 15 answers in the reader's order", () => {
  const { properties, propertyOrdering, required } = requestBody([story], 1).generationConfig.responseSchema.properties.stories.items;
  assert.deepEqual(propertyOrdering.slice(0, 6), ["n", "title", "groups", "day_said", "hi", "en"], "which story it is; the group decides whether anything is written; then the day, before the text");
  assert.deepEqual([...required].sort(), Object.keys(properties).sort(), "every field is asked for");
  const asked = ["what", "who", "whom", "whose", "when", "why", "which", "where", "how", "how_many", "how_much", "how_long", "how_often", "how_far", "how_old"];
  for (const l of ["hi", "en"]) assert.deepEqual(properties[l].propertyOrdering, ["easy", "points", "h", ...asked], "the hard words right before the text they are kept out of");
  assert.deepEqual(properties.en.properties.points.items.propertyOrdering, ["text", "label"], "the sentence first, then a label that fits it");
});

test("the instructions' examples are complete, clean answers in the exact shape that is asked for", () => {
  for (const v of [0, 1, 2]) assert.match(requestBody([story], v).systemInstruction.parts[0].text, /An example with 4 invented stories[\s\S]*Answer:\n\{"stories"/);
  const text = requestBody([story], 2).systemInstruction.parts[0].text;
  const examples = JSON.parse(text.slice(text.lastIndexOf('{"stories"'))).stories;
  // (its own facts are right: 40,000 is the number of pumps, not of farmers)
  assert.deepEqual([examples[0].en.h, examples[0].hi.h], ["Farmers to get 40,000 cheap solar pumps", "किसानों को मिलेंगे 40,000 सस्ते सोलर पंप"]);
  assert.match(requestBody([story]).systemInstruction.parts[0].text, /2 when the text is just a sentence or two, 1 when only the headline is known\)/);
  const shape = requestBody([story], 1).generationConfig.responseSchema.properties.stories.items;
  assert.equal(examples.length, 4, "two from English newspapers, two from Hindi ones");
  // Cloudflare's AI gets two of them: every word of the request counts against its free daily allowance
  const short = fresh.writePrompt([story]);
  const two = JSON.parse(/^Answer:\n(\{"stories".*)$/m.exec(short)[1]).stories;
  assert.deepEqual([two.map((s) => s.n), two.map((s) => s.en.h)], [[1, 2], [examples[1].en.h, examples[2].en.h]]);
  assert.match(short, /Now the real stories\. [\s\S]*Now write its entry \("n": 1, "left": 0\)/);
  assert.deepEqual([examples.map((s) => s.left), two.map((s) => s.left)], [[3, 2, 1, 0], [1, 0]], "the countdown");
  const labels = [];
  const question = { en: /^(?:What|Who|Whom|Whose|When|Why|Which|Where|How)\b/, hi: /क्या|कौन|किस|क्यों|कैसे|कितन|कब|कहां/ };
  for (const example of examples) {
    assert.deepEqual(Object.keys(example), shape.propertyOrdering);
    for (const l of ["hi", "en"]) assert.deepEqual(Object.keys(example[l]), shape.properties[l].propertyOrdering);
    const names = { title: "Ratanvan रतनवन Tejvan तेजवन", text: "Tarulata Bijlani तरुलता बिजलानी, Damyanti Kolhatkar दमयंती कोल्हटकर. ".repeat(6) };
    const r = fresh.clean(example, { ...names, published: Date.parse("2026-03-05T03:40:00Z") }); // the checks for Gemini's answers change nothing in it
    if (/Ratanvan|Tejvan/.test(JSON.stringify(example.en))) assert.equal(fresh.clean(example, { title: "Cheats in Indore", text: names.text.replace(/[A-Z]\S+|[त-ब]\S+/g, "") }), null, "the example's names belong to no other story");
    assert.deepEqual(r.groups, example.groups);
    for (const l of ["hi", "en"]) {
      assert.deepEqual(r[l].p, example[l].points.map((x) => [x.label, x.text]));
      assert.equal(r[l].h, example[l].h);
      assert.ok(r[l].h.split(/\s+/).length <= (l === "hi" ? 10 : 8), "it keeps to the rules itself: the headline");
      for (const [, t] of r[l].p) assert.ok(t.split(/\s+/).length >= 10 && t.split(/\s+/).length <= 25, `one sentence of 10 to 25 words: ${t}`);
      for (const k of QUESTIONS) assert.ok(String(example[l][k]).split(/\s+/).length <= 12, "at most 12 words an answer");
      assert.equal(r[l].q[QUESTIONS.indexOf("when")], example[l].when || (l === "hi" ? "जानकारी नहीं" : "Not mentioned"));
      labels.push(...r[l].p.slice(1).map(([a]) => a));
      for (const [a] of r[l].p) assert.match(a, question[l], "a label is the reader's question");
      // the hard words of its own list do not come back in the text
      const written = [...r[l].p.flat(), r[l].h, ...r[l].q].join(" ").toLowerCase();
      for (const e of example[l].easy) assert.ok(!written.includes(e.split(" = ")[0].toLowerCase()) || /अध्यादेश/.test(e), `${e}: only the right side is used`);
    }
  }
  assert.equal(new Set(labels).size, labels.length, "only the first label repeats: a small AI copies labels it sees twice");
});

test("a real person who has a name from the examples is no copy of the example", () => {
  const s = answer.stories[0];
  const a = { ...s, hi: { ...s.hi, h: "संगीता बिजलानी से 40 लाख की ठगी" }, en: { ...s.en, h: "Cheats take ₹40 lakh from Sangeeta Bijlani" } };
  assert.equal(fresh.clean(a, { ...story, title: "Actor Sangeeta Bijlani loses Rs 40 lakh to cyber cheats", published: Date.now() })?.en.h, a.en.h);
});

test("each entry repeats its story's title: an entry with another story's title is not used for this one", async () => {
  const titles = ["Pond auctioned in Ahmadpur", "Bridge opens in Barabanki", "Two held for bank fraud", "Ponds of the state are counted"];
  const stories = titles.map((title) => ({ ...story, title }));
  const entry = (n, title, h) => ({ ...answer.stories[0], n, ...(title === undefined ? {} : { title }), en: side(`text ${h}`) });
  const heads = async (list) => {
    globalThis.fetch = async () => ok({ stories: list });
    return (await fresh.summarize(stories)).results.map((r) => r?.en.h.slice(5));
  };
  assert.deepEqual(await heads([entry(1, "Pond auctioned in Ahmadpur", "one"), entry(2, "“Bridge opens in", "two"), entry(3, undefined, "three"), entry(4, "Something else", "four")]), ["one", "two", "three", "four"], "right, without a title, or with one that nobody has: the number counts");
  // the second and the third entry have changed their places, and the first story has none
  assert.deepEqual(await heads([entry(1, "Bridge opens in Barabanki", "two"), entry(2, "Two held for bank", "three"), entry(3, "Bridge opens in Barabanki", "again")]), [undefined, "two", "three", undefined]);
  assert.match(requestBody(stories).systemInstruction.parts[0].text, /"title" = the first 4 words of the story's line "Title", copied exactly/);
});

test("'When?' is answered only when the text itself tells the day, and always with the date", async () => {
  const s = answer.stories[0];
  const published = Date.parse("2026-12-24T20:12:00Z"); // Friday 25 December, 1:42 am in India
  const when = async (o) => {
    globalThis.fetch = async () => ok({ stories: [{ ...s, ...o }] });
    const r = (await fresh.summarize([{ ...story, published }])).results[0];
    return [r.hi.q[QUESTIONS.indexOf("when")], r.en.q[QUESTIONS.indexOf("when")]];
  };
  const say = (hi, en) => ({ hi: { ...s.hi, when: hi }, en: { ...s.en, when: en } });
  assert.deepEqual(await when({ ...say("गुरुवार को", "On Thursday"), day_said: "गुरुवार को" }), ["गुरुवार, 24 दिसंबर को", "On Thursday, 24 December"]);
  assert.deepEqual(await when({ ...say("बुधवार, 24 दिसंबर को", "On Wednesday, 24 December"), day_said: "बुधवार को" }), ["बुधवार, 23 दिसंबर को", "On Wednesday, 23 December"], "the article's weekday is right, not the AI's sum");
  assert.deepEqual(await when({ ...say("24 दिसंबर 2026", "Thursday, 24 December 2026"), day_said: "" }), ["जानकारी नहीं", "Not mentioned"], "the website's own date is not the day of the event");
  assert.deepEqual(await when({ ...say("24 दिसंबर", "24 December"), day_said: "Updated Thu, 24 Dec 2026 10:42 PM IST" }), ["जानकारी नहीं", "Not mentioned"], "nor is its time stamp");
  assert.deepEqual(await when(say("24 दिसंबर", "24 December")), ["24 दिसंबर", "24 December"], "without the field the answer stays");
});

test("the days around the stories are given, so 'on Tuesday' gets its right date", () => {
  const text = (list) => requestBody(list, 1).contents[0].parts[0].text;
  const at = Date.parse("2026-12-24T20:12:00Z"); // 25 December, 1:42 am in India
  assert.match(text([{ ...story, published: at - 86400e3 }, { ...story, published: at }]), /^Calendar: Thu 17 Dec, Fri 18 Dec, [\s\S]*Tue 22 Dec, Wed 23 Dec, Thu 24 Dec, Fri 25 Dec, [\s\S]*Fri 1 Jan\n\n### Story 1/);
  assert.match(text([story]), /^### Story 1/, "without the time there is no calendar");
});

test("Hindi answers: '₹5 crore' in Hindi words, and an age stands under 'How old?'", async () => {
  const s = answer.stories[0];
  const r = await one({ ...s, hi: { ...s.hi, h: "5 crore का तालाब", points: [pt("पैसा", "तालाब **₹1.53 crore** में बिका, 20 percent ज़्यादा।")], how_much: "₹2.5 lakh", how_long: "100 साल पुराना" }, en: { ...s.en, how_much: "₹2.5 lakh", how_long: "a 100-year-old pond", how_old: "100 years" } });
  const at = (k) => QUESTIONS.indexOf(k);
  assert.equal(r.hi.h, "5 करोड़ का तालाब");
  assert.deepEqual(r.hi.p, [["पैसा", "तालाब **₹1.53 करोड़** में बिका, 20 प्रतिशत ज़्यादा।"]]);
  assert.equal(r.hi.q[at("how_much")], "₹2.5 लाख");
  assert.equal(r.en.q[at("how_much")], "₹2.5 lakh", "English stays as it is");
  assert.deepEqual([r.hi.q[at("how_long")], r.hi.q[at("how_old")]], ["जानकारी नहीं", "100 साल पुराना"]);
  assert.deepEqual([r.en.q[at("how_long")], r.en.q[at("how_old")]], ["Not mentioned", "100 years"], "an answer that is there stays");
});

test("answers in the wrong language: one is left out, a side full of them is written again", async () => {
  const s = answer.stories[0];
  const hi = { ...s.hi, which: "The town council's own fish pond", who: "OpenAI", how_many: "39" };
  const r = await one({ ...s, hi });
  assert.equal(r.hi.q[QUESTIONS.indexOf("which")], "जानकारी नहीं");
  assert.equal(r.hi.q[1], "OpenAI", "a name may stay in English letters");
  assert.equal(r.hi.q[QUESTIONS.indexOf("how_many")], "39");
  assert.equal(await one({ ...s, hi: { ...hi, what: "The pond was sold at an auction", why: "To pay for the new roads" } }), null);
  assert.equal((await one({ ...s, en: { ...s.en, why: "सड़कों के लिए" } })).en.q[QUESTIONS.indexOf("why")], "Not mentioned");
});

test("small slips in an answer cost no facts", async () => {
  const s = answer.stories[0];
  const at = (k) => QUESTIONS.indexOf(k);
  const label = async (l, lang = "en") => (await one({ ...s, [lang]: { ...s[lang], points: [pt("x".repeat(3), lang === "hi" ? "यह पहली बात है, जो हुई।" : "This is the first point of it."), pt(l, lang === "hi" ? "यह दूसरी बात है, जो हुई।" : "This is the second point of it.")] } }))[lang].p[1][0];
  assert.equal(await label("5G in villages"), "5G in villages", "a number that belongs to the label stays");
  assert.equal(await label("2) What next"), "What next");
  assert.equal(await label("Apply until when", "hi"), "खास बात", "a Hindi sentence under an English label is kept");
  assert.equal(await label("UPI", "hi"), "UPI");
  const h = async (x) => (await one({ ...s, en: { ...s.en, h: x } })).en.h;
  assert.equal(await h("'Traitor' word: Rahul stands firm"), "'Traitor' word: Rahul stands firm");
  assert.equal(await h('"Pond auctioned"'), "Pond auctioned");
  const r = await one({ ...s, groups: "business", en: { ...s.en, points: [pt("What happened", "The plot of 30*40 feet was sold for *Rs 5 lakh*."), pt("Odd", { en: "no text" })], how_long: "3 years in jail in a 10-year-old case", how_old: "52 years old" } });
  assert.deepEqual(r.groups, ["business"], "one group without its list");
  assert.deepEqual(r.en.p, [["What happened", "The plot of 30*40 feet was sold for Rs 5 lakh."]]);
  assert.deepEqual([r.en.q[at("how_long")], r.en.q[at("how_old")]], ["3 years in jail in a 10-year-old case", "52 years old"]);
});

test("an answer without any news in it is not a story", async () => {
  const s = answer.stories[0];
  const nothing = (h, no) => ({ points: [], h, ...Object.fromEntries(QUESTIONS.map((k) => [k, no])) });
  assert.equal(await one({ ...s, hi: nothing("जानकारी नहीं", "जानकारी नहीं"), en: nothing("Not mentioned", "Not mentioned") }), null);
  assert.equal(await one({ ...s, hi: nothing("तालाब नीलाम", ""), en: nothing("Pond auctioned", "No information") }), null, "a headline alone is none either");
  assert.deepEqual(await one({ ...s, groups: ["other"], hi: nothing("जानकारी नहीं", ""), en: nothing("No information", "") }), { other: true });
});

test("Google refuses a request, or the answer is broken: the robot is told, and no other try is spent on the same request", async () => {
  const load = async (name) => import(`../scripts/lib/gemini.mjs?${name}`);
  const count = (reply) => {
    let n = 0;
    globalThis.fetch = async () => (n++, new Response(JSON.stringify(reply), { status: 200 }));
    return () => n;
  };
  const a = await load("refused");
  let n = count({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } });
  const refused = await a.summarize([story, story]).catch((e) => e);
  assert.match(refused.message, /refused this request \(PROHIBITED_CONTENT\)/);
  assert.equal(refused.unreadable, true);
  assert.equal(n(), 1);
  const b = await load("late");
  n = count({});
  b.setDeadline(Date.now() + 5000);
  await assert.rejects(() => b.summarize([story]), /no time left/);
  assert.equal(n(), 0, "no request that could not end in time");
});

test("the points are tidied: labels, bold marks, language, repeats, at most 4", async () => {
  const s = answer.stories[0];
  const en = {
    ...s.en,
    points: [
      pt("1. **What happened:**", "The pond in **Zaidpur** was sold for ** ₹1.53 crore**."),
      pt("The money", "**The money:** It goes to the *town council* for new **roads."), // the label again, a single *, a ** without its partner
      pt("The money", "A second point with the same label is still news."),
      pt("Hindi", "यह अंग्रेज़ी में नहीं है, इसलिए नहीं दिखेगा।"),
      pt("Why now", "Not mentioned"),
      pt("Who gains", "Fish farmers get the pond for ten years."),
      pt("Too many", "A fifth good point is one too many for a short story."),
    ],
    h: "**Pond** auctioned",
    who: "**Town** council",
    how_much: "₹1.53 crore",
    how_old: "",
  };
  const hi = { ...s.hi, points: [pt("क्या हुआ:", "**जैदपुर** का तालाब 1.53 करोड़ में नीलाम हुआ।"), pt("What happened", "This one is not in Hindi at all.")] };
  const r = await one({ ...s, hi, en });
  assert.deepEqual(r.en.p, [
    ["What happened", "The pond in **Zaidpur** was sold for **₹1.53 crore**."],
    ["The money", "It goes to the town council for new roads."],
    ["Also", "A second point with the same label is still news."],
    ["Who gains", "Fish farmers get the pond for ten years."],
  ]);
  assert.deepEqual(r.hi.p, [["क्या हुआ", "**जैदपुर** का तालाब 1.53 करोड़ में नीलाम हुआ।"]]);
  assert.equal(r.en.h, "Pond auctioned", "no bold marks in the headline…");
  assert.equal(r.en.q[1], "Town council", "…or in the answers");
  assert.equal(r.en.q[QUESTIONS.indexOf("how_much")], "₹1.53 crore");
  assert.equal(r.en.q[QUESTIONS.indexOf("how_old")], "Not mentioned", "an empty answer");
  assert.equal(r.hi.q[QUESTIONS.indexOf("how_old")], "जानकारी नहीं");
  const spaces = await one({ ...s, en: { ...s.en, points: [pt("What happened", "The **Sonapur **government will give** 40,000 farmers** a pump for **₹20,000 **.")] } });
  assert.equal(spaces.en.p[0][1], "The **Sonapur** government will give **40,000 farmers** a pump for **₹20,000**.", "a space inside a mark is not lost");
  const bare = await one({ ...s, en: { ...s.en, points: [pt("", "The pond was sold."), { text: "The town council gets the money." }, pt("Not mentioned", "The text tells nothing more about it.")] } });
  assert.deepEqual(bare.en.p, [["What happened", "The pond was sold."], ["Good to know", "The town council gets the money."]], "readers don't see the labels: a sentence without one stays");
  const without = await one({ ...s, en: { ...s.en, points: "none" } });
  assert.ok(without.en.q.length === 15 && !("p" in without.en), "a story without points is still a story");
});

const reply = (stories) => async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ stories }) }] } }] }), { status: 200 });
test("a story of which only the headline or a sentence or two is known gets no invented points", async () => {
  const s = { ...answer.stories[0], en: { ...answer.stories[0].en, points: [1, 2, 3, 4].map((n) => pt("The money", `Sentence number ${n} about the pond in Zaidpur.`)) } };
  const points = async (text) => {
    globalThis.fetch = reply([s]);
    return (await fresh.summarize([{ ...story, text }])).results[0].en.p.map(([label]) => label);
  };
  for (const text of ["", story.title, `${story.title}. ${story.title}`]) {
    assert.deepEqual(await points(text), ["The money"], "only the headline: one sentence");
    assert.match(JSON.stringify(requestBody([{ ...story, text }]).contents), /Text: \(only the headline is known\)/);
  }
  assert.deepEqual(await points(`${story.title}. A farmer from the village paid the highest price.`), ["The money", "Also"]);
  assert.doesNotMatch(JSON.stringify(requestBody([story]).contents), /only the headline/);
  assert.equal((await points("The pond in Zaidpur was auctioned for 1.53 crore. ".repeat(5))).length, 3);
  assert.deepEqual(await points("The pond in Zaidpur was auctioned for 1.53 crore. ".repeat(12)), ["The money", "Also", "Good to know", "And"], "the same label again and again: every sentence stays");
});

test("How many? counts people or things, never days or a 216th meeting; How old? is not How long? once more", async () => {
  const s = answer.stories[0];
  const of = async (k, en, hi = "", more = {}) => {
    const r = await one({ ...s, en: { ...s.en, ...more, [k]: en }, hi: { ...s.hi, [k]: hi } });
    return [r.en.q[QUESTIONS.indexOf(k)], r.hi.q[QUESTIONS.indexOf(k)]];
  };
  assert.deepEqual(await of("how_many", "5 days remand", "5 दिन की रिमांड"), ["Not mentioned", "जानकारी नहीं"]);
  assert.deepEqual(await of("how_many", "216th Board meeting", "216वीं बोर्ड बैठक"), ["Not mentioned", "जानकारी नहीं"]);
  assert.deepEqual(await of("how_many", "3 people for 5 days", "2 लोग पकड़े गए"), ["3 people for 5 days", "2 लोग पकड़े गए"]);
  assert.deepEqual(await of("how_many", "Dozens of villages", "दर्जनों गांव"), ["Dozens of villages", "दर्जनों गांव"], "a count in words stays");
  assert.equal((await of("how_old", "30 years", "", { how_long: "30 years" }))[0], "Not mentioned");
  assert.equal((await of("how_old", "68 years old", "", { how_long: "3 days" }))[0], "68 years old");
});

test("the answers of both languages are put right together: other kinds of words, wrong weekdays, the day in the headline", async () => {
  const s = answer.stories[0];
  const published = Date.parse("2027-01-01T21:47:00Z"); // Saturday 2 January, 3:17 am in India
  const read = async (k, en, hi, { h = [s.en.h, s.hi.h], ...more } = {}) => {
    globalThis.fetch = async () => ok({ stories: [{ ...s, en: { ...s.en, h: h[0], [k]: en }, hi: { ...s.hi, h: h[1], [k]: hi }, ...more }] });
    const r = (await fresh.summarize([{ ...story, published }])).results[0];
    return [r.en.q[QUESTIONS.indexOf(k)], r.hi.q[QUESTIONS.indexOf(k)]];
  };
  const nothing = ["Not mentioned", "जानकारी नहीं"];
  assert.deepEqual(await read("how_far", "45 HP", "45 एचपी"), nothing);
  assert.deepEqual(await read("how_many", "₹10,000 fine amount", "10,000 रुपये जुर्माना"), nothing);
  const taken = ["₹75,000 taken, ₹65,000 saved", "75,000 ठगे, 65,000 रुपये रुके"];
  assert.deepEqual(await read("how_many", ...taken), taken, "one language doesn't fail: both stay");
  assert.deepEqual(await read("when", "Wednesday, 31 December", "बुधवार, 31 दिसंबर 2026"), ["31 December", "31 दिसंबर 2026"], "(a Thursday)");
  const h = ["Delhi census starts Jan 10 with caste count", "दिल्ली में 10 जनवरी से जनगणना, पहली बार जातिगत गिनती"];
  assert.deepEqual(await read("when", "10 January 2027", "10 जनवरी 2027", { h, day_said: "" }), ["From Sunday, 10 January", "रविवार, 10 जनवरी से"]);
  assert.deepEqual(await read("when", "Tuesday, 5 January", "मंगलवार, 5 जनवरी", { h, day_said: "Tuesday" }), ["Tuesday, 5 January", "मंगलवार, 5 जनवरी"]);
});

test("a place in English is in English letters, or left out", async () => {
  const r = await one({ ...answer.stories[0], spot: "सदर अस्पताल", spot_hi: "सदर अस्पताल", place: "Zaidpur" });
  assert.deepEqual([r.place.spot, r.place.spot_hi, r.place.local], ["", "सदर अस्पताल", "Zaidpur"]);
});

test("an answer that stops too early: the robot is told how many stories got no entry", async () => {
  const s = answer.stories[0];
  const asked = async (list, n) => {
    globalThis.fetch = reply(list);
    const r = await fresh.summarize(Array(n).fill(story));
    return [r.results.map(Boolean), r.unwritten];
  };
  assert.deepEqual(await asked([s], 4), [[true, false, false, false], 3]);
  assert.deepEqual(await asked([s, { ...s, n: 3 }], 3), [[true, false, true], 0], "one left out in the middle is that story's own fault");
});

test("news for none of the site's groups: Gemini writes nothing, and the robot is told so", async () => {
  const none = { points: [], ...Object.fromEntries(["h", ...QUESTIONS].map((k) => [k, ""])) };
  const empty = { ...answer.stories[0], hi: none, en: none, importance: 0 };
  assert.deepEqual(await one({ ...empty, groups: ["other"] }), { other: true });
  assert.equal(await one({ ...empty, groups: ["politics"] }), null, "a story of ours without its text is written again later");
  assert.equal(await one({ ...empty, groups: [] }), null);
  // a story that is on the site already stays there in any case, so it is always written
  const user = (s) => requestBody([s], 1).contents[0].parts[0].text;
  assert.match(user({ ...story, always: true }), /Always write: yes/);
  assert.doesNotMatch(user(story), /Always write/);
});

test("slips of Cloudflare's AI cost no story and no sentence", () => {
  const s = answer.stories[0];
  const texts = ["The pond was sold.", 'He said, "text", "label" and left.', "The council gets the money.", "It is spent on roads."];
  const good = JSON.stringify({ stories: [{ ...s, en: { easy: ["pond = small lake"], ...s.en, points: texts.map((x, i) => ({ text: x, label: `Label, ${i}` })) } }] });
  const read = (raw) => readWrite(raw, [{ title: "Pond", text: "The pond in Zaidpur was auctioned. ".repeat(20) }])[0]?.en.p.map(([, x]) => x);
  assert.deepEqual(read(good), texts);
  const comma = good.replaceAll('{"text":', '{"text",').replace('"label":"Label, 1"', '"label", "Label, 1"'); // {"text","The pond …"}
  assert.throws(() => JSON.parse(comma));
  assert.deepEqual(read(comma), texts);
  const joined = good.replaceAll('"},{"text":', '","text":'); // one object for all sentences: JSON.parse keeps only the last
  assert.equal(JSON.parse(joined).stories[0].en.points.length, 1);
  assert.deepEqual(read(joined), texts);
  assert.deepEqual(read(`\`\`\`json\n${good.replaceAll('"},{"text":', '", "text", ')}\n\`\`\``), texts, "both at once");
  const braces = good.replace(/"easy":\[[^\]]*\]/, '"easy": {\n "pond = small lake",\n "auction = sale" }'); // {"a = b", "c = d"}
  assert.notEqual(braces, good);
  assert.throws(() => JSON.parse(braces));
  assert.deepEqual(read(braces), texts);
  const first = '{"stories":[{"points":[{"label":"A","text":"x"},{"label":"B","text":"y"}]}]}'; // (the label first is no slip)
  assert.deepEqual(parseAnswer(first), JSON.parse(first));
});

test("an answer cut off in the middle: the complete stories are used, the rest is written later", async () => {
  const s = answer.stories[0];
  const whole = JSON.stringify({ stories: [{ ...s, en: { ...s.en, h: 'A "quoted" {headline}' } }, { ...s, n: 2 }, { ...s, n: 3 }] });
  const cut = whole.slice(0, whole.indexOf('{"n":3') + 60);
  assert.deepEqual(parseAnswer(cut).stories.map((x) => x.n), [1, 2]);
  globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: cut }] }, finishReason: "MAX_TOKENS" }] }), { status: 200 });
  const r = await fresh.summarize([story, story, story]);
  assert.deepEqual(r.results.map((x) => x?.en.h || null), ['A "quoted" {headline}', "Pond auctioned", null]);
  assert.throws(() => parseAnswer('{"stories":[{"n":1,"hi"'), "nothing complete in it");
});

test("which reports tell the same news? A question with a fixed form, after thinking; a cut answer counts as far as it goes", async () => {
  const told = (h, p) => ({ p, pub: { en: "Mint" }, a: { en: { h, p: [["", `${h}. ${"The first lines of a report. ".repeat(20)}`]], q: QUESTIONS.map(() => "Not mentioned") }, place: { country: "India" } } });
  const groups = [1, 2].map((n) => [told(`Old ${n}`, 0), told(`New ${n}`, n * 3600e3)]);
  const reports = (first) => [0, 1].map((i) => ({ n: first + i, news: "Rain stops the match", kind: "event", as: first }));
  const text = JSON.stringify({ groups: [{ g: 1, reports: reports(1) }, { g: 2, reports: reports(3) }] });
  let sent;
  const reply = (t, more) => async (url, opts) => {
    sent = JSON.parse(opts.body);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ thought: true, text: '{"groups":[]} perhaps' }, { text: t }] }, ...more }] }), { status: 200 });
  };
  globalThis.fetch = reply(text, { finishReason: "STOP" });
  const { timeout } = AbortSignal;
  let waits;
  AbortSignal.timeout = (ms) => timeout.call(AbortSignal, (waits = ms));
  const r = await fresh.sortReports(groups, ["judge"]);
  AbortSignal.timeout = timeout;
  assert.deepEqual([r.model, r.answers, waits], ["judge", [[0, 0], [0, 0]], 60e3]);
  const asked = sent.contents[0].parts[0].text;
  for (const part of [RULES, EXAMPLE_GROUP, REPLY]) assert.ok(asked.includes(part), part.slice(0, 60));
  assert.ok(asked.includes("The first lines of a report. ".repeat(10).trim()), "enough of every report");
  assert.match(asked, /=== GROUP 1 \(2 reports\)\n1\. .* · Old 1\n[^=]*\n2\. .* · New 1\n[^=]*=== GROUP 2 \(2 reports\)\n3\. /);
  // the example has the form of the question and of its answer
  const example = asked.slice(asked.indexOf("=== EXAMPLE GROUP"), asked.indexOf("Now the groups of the question"));
  const { groups: [{ reports: shown }] } = JSON.parse(example.slice(example.indexOf("{")));
  assert.deepEqual(shown.map((x) => x.n), [...example.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1])));
  assert.ok(shown.every((x) => shown[x.as - 1].as === x.as && shown[x.as - 1].kind === x.kind && x.as <= x.n), "every report names the first one with its news");
  const { thinkingConfig, responseSchema, temperature, maxOutputTokens } = sent.generationConfig;
  assert.deepEqual([thinkingConfig, responseSchema?.required, Object.keys(responseSchema.properties.groups.items.properties), temperature], [{ thinkingLevel: "low" }, ["groups"], ["g", "reports"], undefined]);
  // first the news in Gemini's own words and its kind, and only then which report has told it before
  const { propertyOrdering, required, properties } = responseSchema.properties.groups.items.properties.reports.items;
  assert.deepEqual([propertyOrdering, required, properties.kind.enum], [["n", "news", "kind", "as"], ["n", "news", "kind", "as"], KINDS]);
  assert.ok(maxOutputTokens >= 20000, "for the answer, and for what Gemini thinks before it");
  assert.deepEqual(Object.keys(shown[0]), Object.keys(responseSchema.properties.groups.items.properties.reports.items.properties));
  // cut in the second group
  globalThis.fetch = reply(text.slice(0, text.indexOf('{"n":4')), { finishReason: "MAX_TOKENS" });
  assert.deepEqual((await fresh.sortReports(groups, ["judge"])).answers, [[0, 0], null]);
  // nothing that can be read
  globalThis.fetch = reply('{"groups":[]}', { finishReason: "STOP" });
  await assert.rejects(fresh.sortReports(groups, ["judge"]), (err) => err.unreadable === true);
  // a model that hangs is asked three times, then never again in this run: the next one answers at once
  const { setTimeout: later } = globalThis;
  globalThis.setTimeout = (f, ms, ...more) => later(f, ms > 1000 ? 0 : ms, ...more); // (the robot's pauses take no time here)
  const list = [];
  const hangs = (models) => async (url, opts) => {
    list.push(url.match(/models\/([^:]+)/)[1]);
    if (models.includes(list.at(-1))) throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    return reply(text, { finishReason: "STOP" })(url, opts);
  };
  const askBoth = async () => ((list.length = 0), (await fresh.sortReports(groups, ["slow", "judge"])).model, list.join());
  globalThis.fetch = hangs(["slow"]);
  assert.deepEqual([await askBoth(), await askBoth(), await askBoth()], ["slow,slow,judge", "slow,judge", "judge"]);
  // (an answer in between: it doesn't hang always, so it starts from the beginning)
  globalThis.fetch = hangs(["odd"]);
  await assert.rejects(fresh.sortReports(groups, ["odd"]), (err) => err.name === "TimeoutError" && !err.late);
  globalThis.fetch = hangs([]);
  await fresh.sortReports(groups, ["odd"]);
  globalThis.fetch = hangs(["odd"]);
  await assert.rejects(fresh.sortReports(groups, ["odd"]), (err) => !err.late);
  // (nor does one hang that is only busy)
  globalThis.fetch = async () => err(503, "The model is overloaded.");
  for (let i = 0; i < 4; i++) await assert.rejects(fresh.sortReports(groups, ["judge"]), (e) => e.status === 503 && !e.late);
  globalThis.fetch = hangs(["odd"]);
  // no other model is left: the robot need not wait for another try
  await assert.rejects(fresh.sortReports(groups, ["odd"]), (err) => err.name === "TimeoutError" && err.late);
  globalThis.fetch = async () => assert.fail("nobody is asked");
  await assert.rejects(fresh.sortReports(groups, ["slow", "odd"]), (err) => err.late && /\(slow: timeout, odd: timeout\)/.test(err.message));
  // (one is out, and the other one is only busy: another try may help)
  globalThis.fetch = async () => err(503, "The model is overloaded.");
  await assert.rejects(fresh.sortReports(groups, ["slow", "judge"]), (e) => e.status === 503 && !e.late);
  // … nor when Google doesn't have the model any more
  globalThis.fetch = async () => err(404, "models/old is not found");
  await assert.rejects(fresh.sortReports(groups, ["old"]), (e) => e.status === 404 && e.late);
  // (only at this question: a text that takes too long to write says nothing about the next one)
  list.length = 0;
  globalThis.fetch = hangs(["lite-model"]);
  for (let i = 0; i < 3; i++) await fresh.summarize([story]).catch(() => {});
  assert.equal(list.filter((m) => m === "lite-model").length, 6);
  globalThis.setTimeout = later;
});
