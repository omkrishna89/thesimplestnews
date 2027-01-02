// "Where?" is always the complete location: [exact spot,] place (tehsil X, district Y), state, country.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { NOT_SAID, QUESTIONS, WHERE, fixNotSaid, fullWhere, headlineDay, hindiDates, inHindi, isNotSaid, misfits, repairAnswers, rightAnswers, siteAnswers, withDate } from "../scripts/lib/answers.mjs";

const states = JSON.parse(fs.readFileSync(new URL("../config/places.json", import.meta.url))).states;
const countries = JSON.parse(fs.readFileSync(new URL("../config/countries.json", import.meta.url))).hi;
const names = { "up/barabanki": "बाराबंकी", "hr/yamunanagar": "यमुनानगर", "hr/yamunanagar/chhachhrauli": "छछरौली" };
// Gemini's own answers (English, Hindi) + the story's place details -> the answers the website shows
const where = (en, hi, place, loc) => {
  const opt = { answerEn: en, place, loc, states, names, countries };
  return [fullWhere({ ...opt, answer: en, lang: "en" }), fullWhere({ ...opt, answer: hi, lang: "hi" })];
};
const IN = (s, d, t, l) => ({ c: "in", ...(s && { s }), ...(d && { d }), ...(t && { t }), ...(l && { l }) });

test("place (tehsil, district), state, country — in English and Hindi", () => {
  assert.equal(QUESTIONS[WHERE], "where");
  const zaidpur = { country: "India", state: "Uttar Pradesh", district: "Barabanki", tehsil: "Nawabganj", local: "Zaidpur", local_hi: "जैदपुर", tehsil_hi: "नवाबगंज", district_hi: "बाराबंकी" };
  assert.deepEqual(where("Zaidpur", "जैदपुर", zaidpur, IN("up", "barabanki", "nawabganj", "zaidpur")), [
    "Zaidpur (tehsil Nawabganj, district Barabanki), Uttar Pradesh, India",
    "जैदपुर (तहसील नवाबगंज, ज़िला बाराबंकी), उत्तर प्रदेश, भारत",
  ]);
  // the same name at every level is still written with its label (an old story's tehsil gets the place's Hindi name)
  const hamirpur = { country: "India", state: "Uttar Pradesh", district: "Hamirpur", tehsil: "Hamirpur", local: "Hamirpur", local_hi: "हमीरपुर", district_hi: "हमीरपुर" };
  assert.deepEqual(where("Hamirpur", "हमीरपुर", hamirpur, IN("up", "hamirpur", "hamirpur", "hamirpur")), [
    "Hamirpur (tehsil Hamirpur, district Hamirpur), Uttar Pradesh, India",
    "हमीरपुर (तहसील हमीरपुर, ज़िला हमीरपुर), उत्तर प्रदेश, भारत",
  ]);
  // "Bihar Sharif" and "Biharsharif" are the same place
  const bs = { country: "India", state: "Bihar", district: "Nalanda", tehsil: "", local: "Bihar Sharif", local_hi: "बिहार शरीफ", district_hi: "नालंदा" };
  assert.deepEqual(where("Biharsharif", "बिहारशरीफ", bs, IN("br", "nalanda", "", "bihar-sharif")), ["Bihar Sharif (district Nalanda), Bihar, India", "बिहार शरीफ (ज़िला नालंदा), बिहार, भारत"]);
});

test("a part that is not known is left out", () => {
  const dhakwala = { country: "India", state: "Haryana", district: "Yamunanagar", tehsil: "", local: "Dhakwala", local_hi: "ढाकवाला", district_hi: "यमुनानगर" };
  assert.deepEqual(where("Dhakwala", "ढाकवाला", dhakwala, IN("hr", "yamunanagar", "", "dhakwala")), ["Dhakwala (district Yamunanagar), Haryana, India", "ढाकवाला (ज़िला यमुनानगर), हरियाणा, भारत"]);
  assert.deepEqual(where("Bhubaneswar, Odisha.", "भुवनेश्वर, ओडिशा।", { country: "India", state: "Odisha", local: "Bhubaneswar", local_hi: "भुवनेश्वर" }, IN("od")), ["Bhubaneswar, Odisha, India", "भुवनेश्वर, ओडिशा, भारत"]);
  // no place, only the news feed's district
  assert.deepEqual(where("Not mentioned", "जानकारी नहीं", { country: "India" }, IN("up", "barabanki")), ["District Barabanki, Uttar Pradesh, India", "ज़िला बाराबंकी, उत्तर प्रदेश, भारत"]);
  assert.deepEqual(where("Koriya district", "कोरिया जिला", { country: "India", state: "Chhattisgarh", district: "Koriya", district_hi: "कोरिया" }, IN("cg", "koriya")), ["District Koriya, Chhattisgarh, India", "ज़िला कोरिया, छत्तीसगढ़, भारत"]);
  // an old story's tehsil without a Hindi name is left out of the Hindi answer; a name learned earlier is used
  const old = { country: "India", state: "Haryana", district: "Yamunanagar", tehsil: "Jagadhri", local: "Dhakwala", local_hi: "ढाकवाला", district_hi: "यमुनानगर" };
  assert.equal(where("Dhakwala", "ढाकवाला", old, IN("hr", "yamunanagar", "jagadhri", "dhakwala"))[1], "ढाकवाला (ज़िला यमुनानगर), हरियाणा, भारत");
  assert.equal(where("Dhakwala", "ढाकवाला", { ...old, tehsil: "Chhachhrauli" }, IN("hr", "yamunanagar", "chhachhrauli", "dhakwala"))[1], "ढाकवाला (तहसील छछरौली, ज़िला यमुनानगर), हरियाणा, भारत");
  // Gemini wrote "Not mentioned" where a name should be: that is no name
  const none = { country: "India", state: "Not mentioned", district: "Not mentioned", tehsil: "", local: "", local_hi: "जानकारी नहीं", district_hi: "जानकारी नहीं" };
  assert.deepEqual(where("Not mentioned", "Not mentioned", none, IN()), ["India", "भारत"]);
  assert.equal(inHindi("जानकारी नहीं"), "");
});

test("the exact spot comes first", () => {
  const supaul = { country: "India", state: "Bihar", district: "Supaul", tehsil: "", local: "Supaul", local_hi: "सुपौल", district_hi: "सुपौल", spot: "Sadar Hospital", spot_hi: "सदर अस्पताल" };
  const loc = IN("br", "supaul", "", "supaul");
  assert.deepEqual(where("Supaul", "सुपौल", supaul, loc), ["Sadar Hospital, Supaul (district Supaul), Bihar, India", "सदर अस्पताल, सुपौल (ज़िला सुपौल), बिहार, भारत"]);
  assert.equal(where("Supaul", "सुपौल", { ...supaul, spot: "Supaul", spot_hi: "" }, loc)[0], "Supaul (district Supaul), Bihar, India", "a 'spot' that is only the place's name adds nothing");
  assert.equal(where("Supaul", "सुपौल", { ...supaul, spot: "सदर अस्पताल" }, loc)[0], "Supaul (district Supaul), Bihar, India", "no Hindi letters in the English answer");
  // older stories: the spot is taken from Gemini's own answer
  const gorakhpur = { country: "India", state: "Uttar Pradesh", district: "Gorakhpur", tehsil: "Gorakhpur", local: "Gorakhpur", local_hi: "गोरखपुर", district_hi: "गोरखपुर" };
  assert.deepEqual(where("Gorakhnath Temple, Gorakhpur, Uttar Pradesh.", "गोरखनाथ मंदिर, गोरखपुर, उत्तर प्रदेश।", gorakhpur, IN("up", "gorakhpur", "gorakhpur", "gorakhpur")), [
    "Gorakhnath Temple, Gorakhpur (tehsil Gorakhpur, district Gorakhpur), Uttar Pradesh, India",
    "गोरखनाथ मंदिर, गोरखपुर (तहसील गोरखपुर, ज़िला गोरखपुर), उत्तर प्रदेश, भारत",
  ]);
  const mirzapur = { country: "India", state: "Uttar Pradesh", district: "Mirzapur", tehsil: "", local: "Mirzapur" };
  assert.equal(where("City block auditorium", "", mirzapur, IN("up", "mirzapur", "", "mirzapur"))[0], "City block auditorium, Mirzapur (district Mirzapur), Uttar Pradesh, India");
  // …but a whole sentence is not a spot
  const jodhpur = { country: "India", state: "Rajasthan", district: "Jodhpur", tehsil: "", local: "Jodhpur" };
  assert.equal(where("The recruitment is for Jodhpur.", "", jodhpur, IN("rj", "jodhpur", "", "jodhpur"))[0], "Jodhpur (district Jodhpur), Rajasthan, India");
});

test("several places in the place details, or another country in the answer", () => {
  const two = { country: "India", state: "Karnataka and Himachal Pradesh", district: "Bengaluru Urban and Shimla", local: "Bengaluru and Shimla", local_hi: "बेंगलुरु और शिमला" };
  assert.deepEqual(where("Bengaluru and Shimla", "बेंगलुरु और शिमला", two, IN("ka", "bengaluru-urban", "", "bengaluru")), ["Bengaluru and Shimla, India", "बेंगलुरु और शिमला, भारत"], "no tehsil/district labels on a list of places");
  const p = { country: "India", state: "Bihar", district: "Begusarai", local: "Bakhorapur", local_hi: "बखोरापुर", district_hi: "बेगूसराय" };
  assert.deepEqual(where("Bakhorapur, Bihar and USA", "बखोरापुर, बिहार और अमेरिका", p, IN("br", "begusarai", "", "bakhorapur")), ["Bakhorapur, Bihar and USA", "बखोरापुर, बिहार और अमेरिका"], "no ', India' after another country");
});

test("several places: Gemini's own words, plus the country", () => {
  assert.deepEqual(where("Bihar and Jharkhand", "बिहार और झारखंड", { country: "India", state: "Bihar" }, IN("br")), ["Bihar and Jharkhand, India", "बिहार और झारखंड, भारत"]);
  assert.equal(where("Delhi, Mumbai and Bengaluru, India.", "", { country: "India", state: "Delhi", local: "Delhi" }, IN("dl"))[0], "Delhi, Mumbai and Bengaluru, India");
});

test("an answer about a wider area than the story's town keeps Gemini's words", () => {
  const patna = { country: "India", state: "Bihar", district: "Patna", tehsil: "Patna", local: "Patna", local_hi: "पटना", district_hi: "पटना" };
  const loc = IN("br", "patna", "patna", "patna");
  assert.deepEqual(where("Bihar", "बिहार", patna, loc), ["Bihar, India", "बिहार, भारत"], "news about all of Bihar is not narrowed to Patna");
  assert.deepEqual(where("Patna", "पटना", patna, loc), ["Patna (tehsil Patna, district Patna), Bihar, India", "पटना (तहसील पटना, ज़िला पटना), बिहार, भारत"]);
  assert.deepEqual(where("India", "भारत", patna, loc), ["India", "भारत"]);
  // Gemini wrote the Hindi answer in English letters: Hindi follows the English answer
  assert.deepEqual(where("Bihar", "Bihar", patna, loc), ["Bihar, India", "बिहार, भारत"]);
  assert.deepEqual(where("India", "India", patna, loc), ["India", "भारत"]);
  // "Jammu and Kashmir" is one place, not several
  const srinagar = { country: "India", state: "Jammu and Kashmir", district: "Srinagar", tehsil: "", local: "Srinagar" };
  assert.equal(where("Jammu and Kashmir", "", srinagar, IN("jk", "srinagar", "", "srinagar"))[0], "Jammu and Kashmir, India");
  assert.equal(where("Srinagar", "", srinagar, IN("jk", "srinagar", "", "srinagar"))[0], "Srinagar (district Srinagar), Jammu & Kashmir, India");
  // many places of one kind are not one spot
  const hyd = { country: "India", state: "Telangana", district: "Hyderabad", tehsil: "", local: "Hyderabad", local_hi: "हैदराबाद", district_hi: "हैदराबाद" };
  assert.deepEqual(where("In Telangana prisons.", "तेलंगाना की जेलों में।", hyd, IN("tg", "hyderabad", "", "hyderabad")), ["Telangana prisons, India", "तेलंगाना की जेलों में, भारत"]);
  // Gemini's answer names another place than its place details: its own words stay, nothing is added
  const jodhpur = { country: "India", state: "Rajasthan", district: "Jodhpur", tehsil: "", local: "Jodhpur" };
  assert.equal(where("Ludhiana", "", jodhpur, IN("rj", "jodhpur", "", "jodhpur"))[0], "Ludhiana");
  // outside India
  const tokyo = { country: "Japan", state: "Tokyo", district: "", tehsil: "", local: "Tokyo", local_hi: "टोक्यो" };
  assert.deepEqual(where("Asia", "एशिया", tokyo, { c: "world" }), ["Asia", "एशिया"]);
  assert.deepEqual(where("Tokyo", "टोक्यो", tokyo, { c: "world" }), ["Tokyo, Japan", "टोक्यो, जापान"], "the country's Hindi name comes from config/countries.json");
});

test("only the country is known, or nothing", () => {
  assert.deepEqual(where("Worldwide", "दुनियाभर", { country: "United States" }, { c: "world" }), ["Worldwide", "दुनियाभर"]);
  assert.deepEqual(where("India.", "भारत।", { country: "India", local: "India" }, IN()), ["India", "भारत"]);
  assert.deepEqual(where("Not mentioned", "Not mentioned", { country: "India" }, IN()), ["India", "भारत"]);
  assert.deepEqual(where("United States", "United States", { country: "United States" }, { c: "world" }), ["United States", "अमेरिका"], "a Hindi answer in English letters gets the country's Hindi name");
  assert.deepEqual(where("Not mentioned", "", {}, IN()), [NOT_SAID.en, NOT_SAID.hi], "nothing known: the row stays hidden");
  assert.deepEqual(where("Not mentioned", "जानकारी नहीं", { country: "Not mentioned" }, IN()), [NOT_SAID.en, NOT_SAID.hi]);
});

test("news from outside India: place, region, country — no tehsil or district labels", () => {
  const md = { country: "United States", state: "Maryland", district: "Prince George's", tehsil: "Temple Hills", local: "Temple Hills", local_hi: "टेम्पल हिल्स", district_hi: "प्रिंस जॉर्ज", state_hi: "मैरीलैंड", country_hi: "संयुक्त राज्य अमेरिका" };
  assert.deepEqual(where("Temple Hills Maryland", "टेम्पल हिल्स मैरीलैंड", md, { c: "world" }), ["Temple Hills, Prince George's, Maryland, United States", "टेम्पल हिल्स, प्रिंस जॉर्ज, मैरीलैंड, अमेरिका"]);
  const asuncion = { country: "Paraguay", state: "Capital District", district: "Asuncion", tehsil: "Asuncion", local: "Asuncion" };
  assert.equal(where("Asuncion, Paraguay.", "", asuncion, { c: "world" })[0], "Asuncion, Capital District, Paraguay", "each name once");
  assert.equal(where("Nasdaq Global Select Market", "", { country: "United States", local: "New York" }, { c: "world" })[0], "Nasdaq Global Select Market, New York, United States");
  // an old story: only the state is known, and it has no Hindi name -> Gemini's own Hindi words + the country
  assert.deepEqual(where("Florida", "फ्लोरिडा", { country: "United States", state: "Florida" }, { c: "world" }), ["Florida, United States", "फ्लोरिडा, अमेरिका"]);
  // a country that is not in config/countries.json: Gemini's Hindi name
  assert.equal(where("Tarawa", "तरावा", { country: "Kiribati", local: "Tarawa", local_hi: "तरावा", country_hi: "किरिबाती" }, { c: "world" })[1], "तरावा, किरिबाती");
});

test("special cases: a state named like its city, and Hindi answers written in English letters", () => {
  const delhi = { country: "India", state: "Delhi", district: "Central Delhi", tehsil: "", local: "Delhi", local_hi: "दिल्ली", district_hi: "मध्य दिल्ली" };
  // Gemini wrote the Hindi answer in English letters: the Hindi names of the place are used
  assert.deepEqual(where("Delhi.", "New Delhi", delhi, IN("dl", "delhi", "", "delhi")), ["Delhi (district Central Delhi), India", "दिल्ली (ज़िला मध्य दिल्ली), भारत"]);
  assert.ok(isNotSaid("Not mentioned.") && isNotSaid("जानकारी नहीं।") && isNotSaid("") && !isNotSaid("Delhi"));
  assert.deepEqual(fixNotSaid(["Not mentioned", "दिल्ली", "जानकारी नहीं"], "hi"), ["जानकारी नहीं", "दिल्ली", "जानकारी नहीं"]);
  assert.deepEqual(fixNotSaid(["जानकारी नहीं", "Delhi"], "en"), ["Not mentioned", "Delhi"]);
});

test("a story's answers for the website", () => {
  const q = (w) => QUESTIONS.map((k) => (k === "where" ? w : k === "whose" ? "Not mentioned" : `${k}…`));
  const place = { country: "India", state: "Uttar Pradesh", district: "Barabanki", tehsil: "Nawabganj", local: "Zaidpur", local_hi: "जैदपुर", tehsil_hi: "नवाबगंज", district_hi: "बाराबंकी" };
  const story = { a: { hi: { q: q("जैदपुर") }, en: { q: q("Zaidpur") }, place }, loc: IN("up", "barabanki", "nawabganj", "zaidpur") };
  const hi = siteAnswers(story, "hi", { states, names, countries });
  assert.equal(hi[WHERE], "जैदपुर (तहसील नवाबगंज, ज़िला बाराबंकी), उत्तर प्रदेश, भारत");
  assert.equal(hi[3], "जानकारी नहीं", "the English 'Not mentioned' inside Hindi answers is put right");
  assert.equal(siteAnswers(story, "en", { states, names, countries })[WHERE], "Zaidpur (tehsil Nawabganj, district Barabanki), Uttar Pradesh, India");
  assert.equal(story.a.hi.q[WHERE], "जैदपुर", "the stored answers are not changed");
});

test("every country in config/countries.json has a Hindi name in Hindi letters", () => {
  for (const [en, hi] of Object.entries(countries)) assert.match(hi, /[ऀ-ॿ]/, en);
  assert.equal(countries["United States"], "अमेरिका");
});

test("'When?' always names the date, counted from the day the story came out", () => {
  const at = Date.parse("2026-12-24T20:12:00Z"); // Friday 25 December, 1:42 am in India
  const en = (a, what) => withDate(a, "en", at, what);
  const hi = (a, what) => withDate(a, "hi", at, what);
  assert.equal(en("On Thursday"), "On Thursday, 24 December");
  assert.equal(hi("गुरुवार को"), "गुरुवार, 24 दिसंबर को");
  assert.equal(hi("बृहस्पतिवार को"), "गुरुवार, 24 दिसंबर को");
  assert.equal(en("Late Wednesday night"), "Late Wednesday night, 23 December");
  assert.equal(en("Today"), "Friday, 25 December");
  assert.equal(hi("आज"), "शुक्रवार, 25 दिसंबर");
  assert.equal(en("Thursday, December 24, 2026"), "Thursday, 24 December", "one way to write a date, without the year of the story");
  assert.equal(hi("24 दिसंबर 2026"), "24 दिसंबर");
  assert.equal(en("In 2017"), "In 2017");
  assert.equal(en("On 3 May 2027"), "On 3 May 2027", "another year stays");
  assert.equal(en("On Tuesday"), "On Tuesday, 22 December");
  assert.equal(en("On Tuesday", "The minister will visit Patna"), "On Tuesday", "it may be next Tuesday: nothing is guessed");
  assert.equal(hi("सोमवार को सुनवाई होगी"), "सोमवार को सुनवाई होगी");
  assert.equal(en("On Thursday", "Trump will sign the bill"), "On Thursday, 24 December", "yesterday is sure");
  assert.equal(en("Every Thursday"), "Every Thursday");
  assert.equal(en("Not mentioned"), "Not mentioned");
  assert.equal(withDate("On Thursday", "en", undefined), "On Thursday", "without the time of the story nothing changes");
});

// The real answers of the website (English, Hindi) and the day on which the story came out
const noon = (day) => Date.parse(`${day}T12:00:00+05:30`);
const when = (day, en, hi) => [withDate(en, "en", noon(day)), withDate(hi, "hi", noon(day))];
const q = (name) => QUESTIONS.indexOf(name);
// A saved story with some answers: { question: [English, Hindi] }, and the answers that it shows
const story = (day, answers, { h = ["", ""], ...more } = {}) => {
  const side = (i, l) => ({ h: h[i], q: QUESTIONS.map((name) => answers[name]?.[i] || NOT_SAID[l]) });
  return { p: noon(day), a: { en: side(0, "en"), hi: side(1, "hi") }, ...more };
};
const answersTo = (s, name) => [s.a.en.q[q(name)], s.a.hi.q[q(name)]];
const NOTHING = [NOT_SAID.en, NOT_SAID.hi];

test("'When?': a weekday that doesn't belong to its date is left out, in every form", () => {
  for (const [day, en, hi, ...right] of [
    ["2026-12-28", "Wednesday, 31 December", "बुधवार, 31 दिसंबर", "31 December", "31 दिसंबर"], // (a Thursday; in 2025 it was a Wednesday)
    ["2026-12-30", "Thursday, 30 December, rule starts 1 January", "गुरुवार, 30 दिसंबर, नियम 1 जनवरी से लागू", "30 December, rule starts 1 January", "30 दिसंबर, नियम 1 जनवरी से लागू"],
    ["2026-12-26", "Cheque handed over on Friday, 26 December", "शुक्रवार, 26 दिसंबर को चेक सौंपा", "Cheque handed over on 26 December", "26 दिसंबर को चेक सौंपा"],
    ["2026-12-29", "Tuesday, 29 November", "29 नवंबर, मंगलवार", "29 November", "29 नवंबर"],
    ["2026-12-19", "Friday (19 December 2026)", "शुक्रवार (19 दिसंबर 2026)", "19 December", "19 दिसंबर"],
    ["2026-12-20", "20 December 2026 (Saturday)", "20 दिसंबर 2026 (शनिवार)", "20 December", "20 दिसंबर"],
    ["2026-12-22", "Sunday, December 22, 2026.", "रविवार, 22 दिसंबर 2026।", "22 December.", "22 दिसंबर।"],
    ["2026-12-25", "Thursday morning, Dec 25, 2026", "बृहस्पतिवार सुबह, 25 दिसंबर 2026", "Dec 25, 2026 morning", "25 दिसंबर सुबह"],
    ["2027-01-02", "Monday, 2 February visit", "सोमवार, 2 फ़रवरी 2027 को दौरा", "2 February visit", "2 फ़रवरी 2027 को दौरा"],
    // the other forms that occur, with the weekday of the year before
    ["2026-12-30", "Monday late evening, 29 December", "सोमवार देर रात, 29 दिसंबर", "29 December late evening", "29 दिसंबर देर रात"],
    ["2026-12-27", "Friday night, 26 December", "शुक्रवार की शाम, 26 दिसंबर", "26 December night", "26 दिसंबर की शाम"],
    ["2026-12-28", "Friday and Saturday, 26-27 December", "शुक्रवार और शनिवार, 26-27 दिसंबर", "26-27 December", "26-27 दिसंबर"],
    ["2026-12-22", "Sunday, 21-22 December 2026", "शनिवार 20 दिसंबर", "21-22 December", "20 दिसंबर"],
    ["2026-12-30", "Friday, 26 December to Sunday, 28 December", "30 दिसंबर, मंगलवार को", "26 December to 28 December", "30 दिसंबर को"],
    ["2026-12-20", "19 December, Friday.", "19 दिसंबर, शुक्रवार।", "19 December.", "19 दिसंबर।"],
    // the weekday is right, the year is last year's
    ["2026-12-31", "Thursday, 31 December 2025", "गुरुवार, 31 दिसंबर 2025", "Thursday, 31 December", "गुरुवार, 31 दिसंबर"],
  ]) {
    assert.deepEqual(when(day, en, hi), right, en);
    assert.deepEqual(when(day, ...right), right, `${en}: once more`);
  }
});

test("'When?': a weekday that fits stays, also in the next year, in an old year and next to another day", () => {
  for (const [day, en, hi] of [
    ["2026-12-27", "Friday, 1 January", "शुक्रवार, 1 जनवरी"],
    ["2026-12-27", "Tuesday, 2 February", "मंगलवार, 2 फ़रवरी"],
    ["2026-12-29", "Sunday, 29 November", "रविवार, 29 नवम्बर"],
    ["2026-12-31", "Saturday, 13 June 2020", "शनिवार, 13 जून 2020"],
    ["2026-12-28", "Saturday and Sunday, 26-27 December", "शनिवार और रविवार, 26-27 दिसंबर"],
    ["2026-12-22", "Monday, 21-22 December", "सोमवार 21-22 दिसंबर"],
    ["2026-12-25", "Thursday-Friday night, 25 Dec 2026", "बृहस्पतिवार-शुक्रवार की रात, 25 Dec 2026"],
    ["2026-12-27", "Saturday, 26 December and Sunday", "शनिवार, 26 दिसंबर और रविवार"],
    ["2026-12-26", "Saturday, 26 and Sunday, 27 December", "शनिवार, 26 और रविवार, 27 दिसंबर"],
    ["2026-12-28", "Voting on 23 December, results on Sunday", "23 दिसंबर को वोटिंग, परिणाम रविवार को"],
    ["2026-12-31", "Thursday, 31 December on Friday", "गुरुवार, 31 दिसंबर शुक्रवार को"],
    ["2026-12-26", "Saturday, 26 December, 4:30 pm", "शनिवार, 26 दिसंबर, शाम 4:30 बजे"],
    ["2026-12-30", "Wednesday, 30 December", "30 दिसंबर, बुधवार को"],
    ["2026-12-30", "Voting on 30 December, Friday the results", "30 दिसंबर को वोटिंग"], // (the weekday behind a date may be another matter's)
    ["2026-12-20", "Friday, December 2026", "शुक्रवार, दिसंबर 2026"],
  ]) assert.deepEqual(when(day, en, hi), [en, hi]);
});

test("'When?': both numbers of a span stand before the month", () => {
  const en = (day, a) => withDate(a, "en", noon(day));
  assert.equal(en("2026-12-30", "January 3 to 4"), "3 to 4 January");
  assert.equal(en("2026-12-28", "December 27-28"), "27-28 December");
  assert.equal(en("2026-12-19", "August 26 and 27 (FIR registered)"), "26 and 27 August (FIR registered)");
  assert.equal(en("2026-12-23", "September 25 or 26"), "25 or 26 September");
  assert.equal(en("2026-12-27", "December 28 to 30, 2026"), "28 to 30 December");
  assert.equal(en("2026-12-27", "December 28 to 30."), "28 to 30 December.");
  for (const whole of ["28 December to 30 December", "27 December to 3 January", "1 January, New Year's first day", "30 December to 2"]) assert.equal(en("2026-12-27", whole), whole);
  // the broken ones that were saved
  for (const [broken, whole] of [
    ["28 December to 30", "28 to 30 December"],
    ["28 December to 30, 2026", "28 to 30 December 2026"],
    ["3 February-4, 2027", "3-4 February 2027"],
    ["29 December–31, 2026", "29–31 December 2026"],
    ["29 December and 30", "29 and 30 December"],
    ["Between 8 December and 30", "Between 8 and 30 December"],
    ["Night of 3 January to 4, 2027", "Night of 3 to 4 January 2027"],
    ["Saturday, 2 January, Saturday", "Saturday, 2 January"], // (made from "Today, Saturday")
  ]) {
    const s = story("2027-01-02", { when: [broken, "3 से 4 तक"] });
    assert.ok(repairAnswers(s));
    assert.deepEqual(answersTo(s, "when"), [whole, "3 से 4 तक"]);
  }
});

test("'When?': the year goes only where the date is understood without it", () => {
  assert.deepEqual(when("2026-12-18", "January 27, 2026", "27 जनवरी 2026"), ["27 January, 2026", "27 जनवरी 2026"], "without the year it would be the next January");
  assert.deepEqual(when("2026-12-18", "27 January, 2026", "27 जनवरी 2026"), ["27 January, 2026", "27 जनवरी 2026"]);
  assert.deepEqual(when("2026-12-19", "Saturday, 19 December 2026.", "शनिवार, 19 दिसंबर 2026।"), ["Saturday, 19 December.", "शनिवार, 19 दिसंबर।"], "a full stop behind the month");
});

test("'When?' is empty: the day that the headlines name, with what they say about it", () => {
  const day = (out, hi, en) => { const x = headlineDay({ hi, en }, noon(out)); return x && [x.en, x.hi]; };
  for (const [out, hi, en, ...answers] of [
    ["2026-12-29", "भारत में 11 जनवरी को आएगा सस्ता रेडमी 5G फोन", "Xiaomi to launch REDMI A8 Pro 5G in India on Jan 11", "Monday, 11 January", "सोमवार, 11 जनवरी"],
    ["2027-01-01", "DMart के नतीजे 9 जनवरी को, शेयर भाव में गिरावट", "DMart Q3 results on Jan 9, stock down", "Saturday, 9 January", "शनिवार, 9 जनवरी"],
    ["2027-01-02", "दिल्ली में 10 जनवरी से जनगणना, पहली बार जातिगत गिनती", "Delhi census starts Jan 10 with caste count", "From Sunday, 10 January", "रविवार, 10 जनवरी से"],
    ["2026-12-29", "सरकार ने 31 मार्च तक बढ़ाई चीनी स्टॉक की सीमा", "Govt extends sugar stock limits till March 31", "Until Wednesday, 31 March", "बुधवार, 31 मार्च तक"],
    ["2026-12-29", "टाटा ट्रस्ट्स को 15 जनवरी तक विवाद सुलझाने का निर्देश", "Tata Trusts told to settle disputes by Jan 15", "By Friday, 15 January", "शुक्रवार, 15 जनवरी तक"],
    ["2026-12-27", "बिहार में 1 मई 2027 से हट सकती है शराबबंदी: सुधाकर सिंह", "Bihar liquor ban may end on May 1, 2027: MP", "From Saturday, 1 May 2027", "शनिवार, 1 मई 2027 से"],
    // the day on which the story came out is not over yet
    ["2027-01-02", "PM मोदी 2 जनवरी को बांटेंगे 71 हजार नियुक्ति पत्र", "PM Modi to give appointment letters on Jan 2", "Saturday, 2 January", "शनिवार, 2 जनवरी"],
    // only the English headline names it
    ["2026-12-30", "Oppo Reno 17c और iQOO 16s इस दिन होंगे लॉन्च", "Oppo Reno 17c and iQOO 16s launching on Jan 7", "Thursday, 7 January", "गुरुवार, 7 जनवरी"],
    ["2026-12-25", "IBM का अल्टीमेटम, H-1B वीजा धारकों पर संकट", "IBM gives final warning to H-1B visa holders by Dec 31", "By Thursday, 31 December", "गुरुवार, 31 दिसंबर तक"],
    ["2026-12-19", "आरटीई के तहत निजी स्कूलों में दाखिला एक जनवरी से", "RTE admissions in private schools to begin from January 1", "From Friday, 1 January", "शुक्रवार, 1 जनवरी से"],
    ["2026-12-29", "कंपनियों के लिए चीनी रखने की सीमा बढ़ाई गई", "Sugar stock limits relaxed until March 31", "Until Wednesday, 31 March", "बुधवार, 31 मार्च तक"],
    ["2026-12-19", "दमोह के खमरगोर में सरपंच उपचुनाव", "Khamargor Village To Hold By-Election On January 6", "Wednesday, 6 January", "बुधवार, 6 जनवरी"],
    // the Hindi headline says what the day is, when the two differ; the story's own year is not said
    ["2026-12-26", "बिहार में 1 मई से खत्म हो सकती है शराबबंदी: सांसद सुधाकर सिंह", "Liquor ban in Bihar may end by May 1: MP Sudhakar Singh", "From Saturday, 1 May", "शनिवार, 1 मई से"],
    ["2027-01-01", "2 अगस्त 2027 को लगेगा पूर्ण सूर्य ग्रहण", "Total solar eclipse to occur on August 2, 2027", "Monday, 2 August", "सोमवार, 2 अगस्त"],
    // a comma inside a number, and "75,000 Jan Dhan accounts" is no "00 Jan"
    ["2026-12-31", "अमित शाह 3 जनवरी को 32 हजार पुलिसकर्मियों को देंगे नियुक्तिपत्र", "Amit Shah to give jobs to 32,000 recruits on Jan 3", "Sunday, 3 January", "रविवार, 3 जनवरी"],
    ["2026-12-24", "बांदा में जनधन खाते 15 जनवरी तक होंगे सक्रिय", "75,000 Jan Dhan accounts to be activated in Banda by Jan 15", "By Friday, 15 January", "शुक्रवार, 15 जनवरी तक"],
  ]) assert.deepEqual(day(out, hi, en), answers, en);
  for (const [out, hi, en] of [
    ["2026-12-28", "गढ़वा में 5 दिसंबर के बाद KYC कराने वाले किसानों की बढ़ी चिंता", "Worry in Garhwa for farmers who did KYC after Dec 5"],
    ["2027-01-01", "सीएम योगी के 4 जनवरी के अलीगढ़ दौरे की तैयारियां शुरू", "Preparations going on for CM Yogi's Aligarh visit on Jan 4"],
    ["2026-12-30", "31 दिसंबर से पहले निपटा लें ITR और बैंक से जुड़े काम", "Finish tax and bank tasks before 31 December"],
    ["2027-01-15", "26 जनवरी कोलकाता में परेड", "Parade in Kolkata"], // (the word behind the day only begins like को)
    // two days
    ["2026-12-26", "मध्य प्रदेश में 5 और 6 जनवरी को होगी बीजेपी कार्यसमिति बैठक", "MP BJP state committee meeting likely on Jan 5-6"],
    ["2026-12-26", "मध्य प्रदेश में 5 या 6 जनवरी को होगी बीजेपी कार्यसमिति बैठक", "MP BJP state committee to meet in January"],
    ["2026-12-27", "मेरठ में 6 से 8 जनवरी तक होंगे युवा सम्मेलन", "Youth conventions in Meerut from 6 to 8 January"],
    ["2026-12-28", "बेंगलुरु में 13-14 मई को होगा डेटा इंजीनियरिंग समिट", "Data Engineering Summit 2027 to be held in Bengaluru"],
    ["2026-12-27", "महंगाई के खिलाफ 3 से 10 जनवरी तक सभाएं करेगी CPI(M)", "CPI(M) to hold street meetings against inflation from 3 Jan"],
    // a day that is over, and one of long ago
    ["2027-01-01", "आधार में ईमेल फ्री अपडेट करने की तारीख 31 दिसंबर तक बढ़ी", "Aadhaar free email update deadline extended to Dec 31"],
    ["2026-12-28", "संविधान की याद में कार्यक्रम", "Event about the Constitution that started on 26 January 1950"],
    // behind a comma: of another matter
    ["2027-01-01", "आरा में राजद जिलाध्यक्ष का स्वागत, 10 जनवरी को सम्मेलन", "RJD holds welcome meet for Arrah district chief, plans meet on Jan 10"],
    ["2026-12-30", "यूपी में जुड़े 1.14 करोड़ नए वोटर, 4 जनवरी को सूची", "UP adds 1.14 crore voters ahead of Jan 4 roll"],
    ["2026-12-26", "ग्रेटर नोएडा में किसानों को रोका, 28 को होगी बातचीत", "Farmers stopped in Greater Noida, talks on 28 Dec"],
    // claimed or put off; prices and the market
    ["2026-12-21", "एनसीपी (SP) 5 जनवरी को NDA में शामिल होगी: कांग्रेस नेता", "NCP (SP) to join NDA on January 5, claims Congress leader"],
    ["2026-12-25", "लाडवा में 27 दिसंबर से होने वाला कृषि मेला स्थगित", "Agriculture fair scheduled for Dec 27 in Ladwa postponed"],
    ["2026-12-30", "1 जनवरी से एलपीजी सिलेंडर महंगा होने की खबर झूठी है", "Rumours of costlier cylinders from 1 January are false"],
    ["2026-12-31", "1 जनवरी को नए साल पर खुला रहेगा शेयर बाजार", "Stock market to remain open on January 1 for New Year"],
    ["2026-12-28", "29 दिसंबर को इन शेयरों पर रहेगी निवेशकों की नजर", "Stocks to watch: NSE announces new F&O contracts"],
    ["2026-12-26", "iPhone 18 जल्द", "iPhone 18 may launch soon"],
  ]) assert.equal(day(out, hi, en), null, en);
  assert.equal(headlineDay({ hi: "दिल्ली में 10 जनवरी से जनगणना" }, undefined), null, "without the time of the story there is no year");
});

// Real answers of each question: of another kind than it asks for (no), of the right kind (yes), and those that fail in one
// language alone (one)
const KINDS = {
  how_many: {
    no: [
      ["Extra troops", "अतिरिक्त जवान"], ["Employees across the state", "प्रदेशभर के अधिकारी-कर्मचारी"], ["Second rank", "दूसरा स्थान"], ["216th Board meeting", "216वीं बोर्ड बैठक"],
      ["₹10,000 fine amount", "10,000 रुपये जुर्माना"], ["Contracts worth Rs 12 crore", "12 करोड़ रुपये के ठेके"], ["Thousands of crores worth of projects", "हजारों करोड़ रुपये के प्रोजेक्ट"],
      ["Two-day visit", "दो दिन का दौरा"], ["Children aged 5 to 17", "5 से 17 साल के बच्चे"], ["Queen Camilla aged 79", "रानी कैमिला की उम्र 79 साल"], ["2-3 quarters", "2-3 तिमाहियां"],
      ["1 January deadline", "1 जनवरी की समयसीमा"], ["3 days (Dec 28-30)", "3 दिन (28-30 दिसंबर)"], ["4 days passed, session ends on 30 December", "4 दिन बीते, 30 दिसंबर को सत्र खत्म"],
    ],
    yes: [
      ["Scores of villagers", "दर्जनों ग्रामीण"], ["Dozens of villages", "दर्जनों गांव"], ["2 people caught", "2 लोग पकड़े गए"], ["Multiple villages affected", "18 गांव / हजारों परिवार"], ["2 ministers", "2 मंत्री"],
      ["2,11,360 women (1st phase), 7,35,403 total registrations", "2,11,360 महिलाएं (प्रथम चरण), 7,35,403 कुल रजिस्ट्रेशन"],
    ],
    one: [["₹75,000 taken, ₹65,000 saved", "75,000 ठगे, 65,000 रुपये रुके"], ["Several major firms", "प्रमुख कंपनियां"], ["Dropped from 135 to 55 days", "135 से घटकर 55 दिन हो गए"]],
  },
  how_much: {
    no: [
      ["Won by 92 votes in Tamnar", "92 वोटों से जीत (तमनार में)"], ["18 seats", "18 सीटें"], ["15 tractors", "15 ट्रैक्टर"], ["8,936 complaints", "8,936 शिकायतें"],
      ["1,810 domestic and 1,020 farm applications", "1,810 घरेलू और 1,020 कृषि आवेदन"], ["Total 27,43,338 cars in 2026", "2026 में कुल 27,43,338 गाड़ियां"],
      ["Over 1,500 pension beneficiaries identified", "1500 से ज्यादा पेंशन लाभार्थी पहचाने गए"], ["First installment", "पहली किस्त"], ["68th rank", "68वां स्थान"], ["Earrings and mangalsutra", "कान के कुंडल और मंगलसूत्र"],
    ],
    yes: [
      ["Crores of rupees", "करोड़ रुपये"], ["Free", "मुफ्त"], ["Steep rise in airfares", "किराए में भारी बढ़ोतरी"], ["Sensex fell 786 points", "सेंसेक्स 786 अंक गिरा"], ["Two trucks of urea", "दो ट्रक यूरिया"],
      ["₹50,000 for women and ₹25,000 for men", "महिलाओं को ₹50,000 और पुरुषों को ₹25,000 अनुदान"],
    ],
    // (the last one without its currency: a sum that people get is no count of them)
    one: [["127 votes lowest margin", "127 वोट सबसे कम अंतर"], ["5.85 lakh increase", "5.85 लाख सदस्य बढ़े"], ["10 lakh to families of deceased protesters", "मरने वालों के परिवारों को 10 लाख दिए"]],
  },
  how_long: {
    no: [
      ["594 km", "594 किमी"], ["Nearly two kilometres long", "पौने दो किलोमीटर लंबा"], ["Total financial help of ₹20,000", "कुल 20,000 रुपये की मदद"], ["₹1,500 every month", "हर महीने 1,500 रुपये"],
      ["44th installment", "44वीं किस्त"], ["Installment every four months", "हर चार महीने पर किस्त"], ["Udaipur airport 97% ready", "उदयपुर एयरपोर्ट 97% तैयार"], ["Must spend at least 3 percent every year", "हर साल कम से कम 3 प्रतिशत खर्च करना"],
      ["100-year-old canal", "100 साल पुरानी नहर"], ["", "42 साल की पुरानी दोस्ती"], ["", "3 साल उम्र"], ["", "30 करोड़ साल से ज्यादा पुराना"],
    ],
    yes: [["Loan repayment in 84 monthly installments", "लोन वापसी 84 मासिक किस्तों में"], ["First installment from Monday", "सोमवार से पहली किस्त"], ["Until 31 March", "31 मार्च तक"], ["3 years in jail in a 10-year-old case", "1 साल की सजा, मामला 13 साल पुराना"]],
    one: [["₹5,500 crore annual expense", "1 साल में 5,500 करोड़ रुपये का खर्चा"], ["Lifelong after turning 60", "60 साल की उम्र के बाद जीवनभर"], ["96 years of life", "96 साल की उम्र"]],
  },
  how_often: {
    no: [["Two days", "दो दिन"], ["One-day strike", "एक दिन की बंदी"], ["Today", "आज"], ["This week", "इस हफ्ते"], ["In 2027", "2027 में"], ["Starting 28 December", "शुरुआत 28 दिसंबर से"], ["Indefinite", "अनिश्चितकालीन"], ["recently", "हाल ही में"]],
    yes: [
      ["Every year", "हर साल"], ["15 hours daily", "रोज 15 घंटे"], ["Two days a month", "महीने में दो दिन"], ["24-hour supply", "24 घंटे जलापूर्ति"], ["365 days among people", "365 दिन जनता के बीच"], ["In phases", "चरणों में"],
      ["Two major updates in two days", "दो दिन में दो बड़े अपडेट"], ["several banks attacked recently", "हाल ही में कई बैंकों पर हमले हुए"],
    ],
    one: [["Happened in 2021 as well", "2021 में भी ऐसा हुआ था"], ["Orbits Earth every 90 mins", "90 मिनट में धरती का चक्कर"]],
  },
  how_far: {
    no: [["45 HP", "45 एचपी"], ["16 acres of land", "16 एकड़ ज़मीन"], ["110 and 90 cusecs water", "110 और 90 क्यूसेक पानी"], ["7 months of rule", "शासन के 7 महीने."]],
    yes: [
      ["130 km link expressway", "130 किमी लिंक एक्सप्रेसवे"], ["71 percent of the work is done", "71 प्रतिशत काम पूरा"], ["1.59 lakh verifications done", "1.59 लाख सत्यापन पूरे"], ["0 complete works out of 524", "524 में से 0 काम पूरे."],
      ["More than 60% brought back", "60% से ज़्यादा सेवाएं ठीक हुईं"], ["From Jhansi to Lalitpur", "झांसी से ललितपुर तक"], ["Within 100 yards of schools", "स्कूल के 100 गज के दायरे में"],
    ],
    one: [["Over 3 lakh verified", "3 लाख आवेदन सत्यापित"], ["Shipping time 80-90 days", "जहाज यात्रा 80-90 दिन लंबी हुई"]],
  },
};

test("an answer of another kind than its question asks for is none; one language with a fitting one is enough", () => {
  for (const [name, { no, yes, one }] of Object.entries(KINDS)) {
    const alone = ([en, hi]) => [misfits(q(name), "", en), misfits(q(name), hi, NOT_SAID.en)];
    for (const [en, hi] of no) assert.deepEqual([misfits(q(name), hi, en), ...alone([en, hi])], [true, en !== "", true], `${name} ${en} | ${hi}`);
    for (const [en, hi] of yes) assert.deepEqual([misfits(q(name), hi, en), ...alone([en, hi])], [false, false, false], `${name} ${en} | ${hi}`);
    for (const [en, hi] of one) assert.deepEqual([misfits(q(name), hi, en), alone([en, hi]).sort()], [false, [false, true]], `${name} ${en} | ${hi}`);
  }
  for (const name of QUESTIONS) {
    assert.ok(misfits(q(name), "०", "0"), `${name}: a bare 0`);
    assert.ok(!misfits(q(name), ...NOTHING), `${name}: nothing said`);
  }
  assert.ok(!misfits(q("how_many"), "0", "3 people"));
  assert.ok(!misfits(q("whose"), "₹10,000", "₹10,000"), "the other questions take every kind of words");
});

test("the answers of both languages are put right together", () => {
  const right = (answers, more, day = "2026-12-29") => {
    const { a, p } = story(day, answers, more);
    rightAnswers(a, p);
    return Object.fromEntries(QUESTIONS.map((name) => [name, [a.en.q[q(name)], a.hi.q[q(name)]]]).filter(([, x]) => String(x) !== String(NOTHING)));
  };
  assert.deepEqual(right({ how_many: ["₹10,000", "10,000 रुपये"], how_much: ["₹10,000", "10,000 रुपये"] }), { how_much: ["₹10,000", "10,000 रुपये"] });
  assert.deepEqual(right({ how_many: [, "18 से 60 साल की उम्र वाली महिलाएं"], how_long: ["594 km", "594 किमी"] }), {}, "also when only the Hindi side has an answer");
  // an age belongs under "How old?", also when only one language says it there already; "30 years" for both is a length of time
  assert.deepEqual(right({ how_long: ["100-year-old canal", "100 साल पुरानी नहर"] }), { how_old: ["100-year-old canal", "100 साल पुरानी नहर"] });
  assert.deepEqual(right({ how_long: ["100-year-old canal", "100 साल पुरानी नहर"], how_old: ["100 years"] }), { how_old: ["100 years", "100 साल पुरानी नहर"] });
  assert.deepEqual(right({ how_long: [, "42 साल की पुरानी दोस्ती"] }), { how_old: [NOT_SAID.en, "42 साल की पुरानी दोस्ती"] });
  const life = ["96 years of life", "96 साल की उम्र"]; // (the English side is a length of time: both stay there)
  assert.deepEqual([right({ how_long: life }), right({ how_long: life, how_old: ["96 years"] })], [{ how_long: life }, { how_long: life, how_old: ["96 years", NOT_SAID.hi] }]);
  assert.deepEqual(right({ how_long: ["30 years", "30 साल"], how_old: ["30 years.", "30 साल।"] }), { how_long: ["30 years", "30 साल"] });
  assert.deepEqual(right({ how_long: ["30 years", "30 साल"], how_old: ["30 years old", "30 साल"] }), { how_long: ["30 years", "30 साल"], how_old: ["30 years old", "30 साल"] });
  // "When?" is filled from the headlines only when neither language has an answer
  const h = ["Xiaomi to launch REDMI A8 Pro 5G in India on Jan 11", "भारत में 11 जनवरी को आएगा सस्ता रेडमी 5G फोन"];
  assert.deepEqual(right({}, { h }), { when: ["Monday, 11 January", "सोमवार, 11 जनवरी"] });
  assert.deepEqual(right({ when: ["Tuesday, 29 December"] }, { h }), { when: ["Tuesday, 29 December", NOT_SAID.hi] });
  // … or when it names only the day on which the coming one was announced, in both languages
  const protest = ["Tribal groups to protest on 19 Jan", "चतरा में आदिवासी संगठनों का 19 जनवरी को प्रदर्शन"];
  const when = (answers, heads = protest, day = "2026-12-29") => right({ when: answers }, { h: heads }, day).when;
  const [its, said] = [["Tuesday, 19 January", "मंगलवार, 19 जनवरी"], ["Monday, 28 December", "सोमवार, 28 दिसंबर"]];
  for (const x of [said, ["Announced on Tuesday, 29 December", "29 दिसंबर को"], ["On 21 December 2026.", "21 दिसंबर 2026।"]]) assert.deepEqual(when(x), its, x[0]);
  for (const x of [its, ["Monday, 18 January", "सोमवार, 18 जनवरी"], ["Meeting held on Monday, 28 December", "सोमवार, 28 दिसंबर"], ["Monday, 28 December", "सोमवार, 28 दिसंबर (बैठक)"], ["28 December to 19 January", "28 दिसंबर से 19 जनवरी"]]) assert.deepEqual(when(x), x, x[0]);
  assert.deepEqual(when(said, ["Delhi census starts Jan 10 with caste count", "दिल्ली में 10 जनवरी से जनगणना"]), ["From Sunday, 10 January", "रविवार, 10 जनवरी से"]);
  for (const heads of [
    ["SpiceJet extends flight suspension until January 21", "स्पाइसजेट की उड़ानें 21 जनवरी तक रद्द"], // the decision is the news
    ["Tata Trusts given Jan 15 deadline to settle", "टाटा ट्रस्ट्स को 15 जनवरी तक विवाद सुलझाने की चेतावनी"],
    ["Rajasthan to hold complaint camps, clear 20,000 jobs", "राजस्थान में 7 जनवरी से समाधान शिविर"], // (one headline alone names the day)
    ["PM Modi to give letters on Dec 29", "PM मोदी 29 दिसंबर को बांटेंगे नियुक्ति पत्र"], // the day itself was there already
  ]) assert.deepEqual(when(said, heads), said, heads[0]);
  // one language alone (the other side of Gemini's reply was broken)
  const alone = (answers) => {
    const a = { hi: null, en: story("2026-12-29", answers, { h }).a.en };
    rightAnswers(a, noon("2026-12-29"));
    return [a.hi, a.en.q[q("how_many")], a.en.q[q("when")]];
  };
  assert.deepEqual([alone({ how_many: ["₹10,000"], when: ["Monday, 29 December"] }), alone({})], [[null, NOT_SAID.en, "29 December"], [null, NOT_SAID.en, "Monday, 11 January"]]);
  const { a } = story("2026-12-29", { when: ["Monday, 29 December", "सोमवार, 29 दिसंबर"] });
  rightAnswers(a, undefined);
  assert.equal(a.en.q[q("when")], "Monday, 29 December", "without the time of the story no year is known");
});

test("a saved story is put right once, with the answers that other newspapers filled in", () => {
  const pub = { en: "Mint", hi: "मिंट" };
  const photo = { u: "https://mint.example/a.jpg", pub };
  const fill = (answers, img) => ({ fill: { q: Object.fromEntries(Object.entries(answers).map(([name, [en, hi]]) => [q(name), { hi, en, pub }])), ...(img && { img }) } });
  const repaired = (...args) => {
    const s = story(...args);
    const changed = repairAnswers(s);
    const once = structuredClone(s);
    assert.equal(repairAnswers(s), false, "nothing more changes");
    assert.deepEqual(s, once);
    return [s, changed];
  };
  const [both, changed] = repaired("2026-12-29", { when: ["Monday, 29 December", "सोमवार, 29 दिसंबर"], how_far: ["45 HP", "45 एचपी"], how_much: ["₹6 lakh", "6 लाख रुपये"] });
  assert.deepEqual([changed, answersTo(both, "when"), answersTo(both, "how_far"), answersTo(both, "how_much")], [true, ["29 December", "29 दिसंबर"], NOTHING, ["₹6 lakh", "6 लाख रुपये"]]);
  assert.equal(repaired("2026-12-29", { when: ["31 December", "बुधवार, 31 दिसंबर"] })[1], true, "one language is enough");
  // the older days keep the year and a weekday without a date: both are right
  const old = { when: ["25 December 2026", "शुक्रवार को"], how_long: ["Two days", "दो दिन"] };
  assert.equal(repaired("2026-12-25", old)[1], false);
  // a story from before the last 6 questions were asked has 9 answers
  const nine = story("2026-12-24", { when: ["Wednesday, 24 December", "बुधवार, 24 दिसंबर"] });
  for (const l of ["en", "hi"]) nine.a[l].q.length = 9;
  assert.deepEqual([repairAnswers(nine), answersTo(nine, "when"), nine.a.en.q.length, nine.a.hi.q.length], [true, ["24 December", "24 दिसंबर"], 9, 9]);
  // filled in: of the wrong kind, with a wrong weekday, and one that the story doesn't need any more
  const [filled, more] = repaired("2026-12-27", { how_old: ["79 years old", "79 साल"] }, fill({ how_many: ["Contracts worth Rs 12 crore", "12 करोड़ रुपये के ठेके"], when: ["Saturday, 27 December", "शनिवार, 27 दिसंबर"], how_old: ["60 years old", "60 साल"], how_much: ["₹6 crore", "₹6 करोड़"] }));
  assert.deepEqual([more, filled.fill], [true, fill({ when: ["27 December", "27 दिसंबर"], how_much: ["₹6 crore", "₹6 करोड़"] }).fill]);
  assert.deepEqual(answersTo(filled, "how_many"), NOTHING);
  const [onlyPhoto] = repaired("2026-12-27", {}, fill({ how_far: ["45 HP", "45 एचपी"] }, photo));
  assert.deepEqual(onlyPhoto.fill, { img: photo });
  assert.equal("fill" in repaired("2026-12-27", {}, fill({ how_far: ["45 HP", "45 एचपी"] }))[0], false);
  assert.equal(repaired("2026-12-27", {}, { fill: { img: photo } })[1], false);
  assert.equal(repairAnswers({ p: noon("2026-12-27") }), false, "not written yet");
});

test("English dates inside Hindi texts are written in Hindi", () => {
  assert.equal(hindiDates("Friday, 25 December"), "शुक्रवार, 25 दिसंबर");
  assert.equal(hindiDates("March 3 को"), "3 मार्च को");
  assert.equal(hindiDates("1st April 2027 से"), "1 अप्रैल 2027 से");
  assert.equal(hindiDates("December 2027 तक"), "दिसंबर 2027 तक");
  assert.equal(hindiDates("Theresa May और March for Science"), "Theresa May और March for Science", "a name is no date");
});
